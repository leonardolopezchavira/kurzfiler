/* KurzFiler for macOS — editor for the start, the loop and the end of samples. GPL v3 or later. */
(function () {
  'use strict';
  const K = window.KRZ, S = window.K2S;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NAMES = { start: 'Start', alt: 'Alt start', loop: 'Loop start', end: 'End' }, LETTERS = { start: 'S', alt: 'A', loop: 'L', end: 'E' };
  const TITLES = { start: 'The sample starts here', alt: 'The start when the Alt Switch of the layer is on', loop: 'The sample goes back to this point', end: 'The sample ends here, or goes back to the loop start' };
  const CLOSEST = 32;             // the smallest part of a sound that fills the graph
  const JOINT = 160;              // the loop graph shows this many values on each side
  const number = n => n.toLocaleString('en-US');
  const time = (frames, rate) => { const s = frames / rate; return s < 1 ? (s * 1000).toFixed(1) + ' ms' : s.toFixed(3) + ' s'; };
  /** a place from text such as 1200, 250ms or 1.5s; null if it is not one */
  const parse = (t, rate) => { const m = /^([\d.]+)\s*(ms|s)?$/i.exec(t.replace(/[,\s]/g, '')), v = m ? +m[1] : NaN; return !Number.isFinite(v) ? null : m[2] ? Math.round(v * rate / (m[2].toLowerCase() === 'ms' ? 1000 : 1)) : Number.isInteger(v) ? v : null; };

  /**
   * host: { head: the part of the top bar with the number and the name, objects(): Map, change(label, fn, mergeKey), dialog, toast, rename(hash, name), back(): the text of the back button,
   *   play(view, from), adjust(view), stop(), playing(): true or false, outside(): { possible, name, open(hash, sound): true if the audio editor has the sound }, editOutside(hash, sound), showFile(hash, sound): shows the file that the audio editor has, closed() }
   */
  window.createSampleEditor = function (el, host) {
    let hash = null, sound = 0, gesture = 0, snap = true;
    let from = 0, span = 1;       // the part of the sound that the graph shows

    const sample = () => host.objects().get(hash), isOpen = () => hash !== null, view = () => S.view(sample(), sound);
    const nameField = $('#se-name', host.head), mine = n => !!n && (el.contains(n) || n === nameField);

    // ---------------------------------------------------------------- changes
    function apply(label, fn, mergeKey) {
      try { const now = sample(), next = fn(now); if (next === now) return render(); host.change(label, m => { m.set(hash, next); }, mergeKey); }
      catch (e) { host.toast(e.message, true); render(); }
    }
    const move = (point, to, merge, start) => apply('Move ' + NAMES[point], s => S.move(start || s, sound, point, to), merge ? point + '#' + gesture : null);
    function step(point, by) { move(point, view()[point] + by, true); }
    function toZero(point, dir) { const v = view(), to = S.nextZero(v.channels[0], point, v[point], dir); if (to === null) return host.toast('There is no zero crossing in this direction.'); move(point, to); reveal(point); }

    // ---------------------------------------------------------------- the part that is shown
    function show(a, n) { const { frames } = view(); span = Math.max(Math.min(CLOSEST, frames), Math.min(frames, n)); from = Math.max(0, Math.min(frames - span, a)); draw(); }
    const zoom = (by, at = from + span / 2) => { const n = Math.max(Math.min(CLOSEST, view().frames), Math.min(view().frames, span * by)); show(at - (at - from) * n / span, n); };
    /** moves the graph only if a point is not in it */
    function reveal(point) { const p = view()[point]; if (p < from || p > from + span) show(p - span / 2, span); }

    // ---------------------------------------------------------------- graphs
    function canvas(id) {
      const c = $(id, el), w = c ? c.clientWidth : 0, h = c ? c.clientHeight : 0; if (!w) return null;
      const r = window.devicePixelRatio || 1; if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
      const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); return { g, w, h };
    }
    const color = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    /** draws the values from a place on, n of them across the width */
    function wave({ g, w, h }, channels, a, n, x0 = 0, width = w, gain = 1) {
      const band = h / channels.length;
      channels.forEach((d, c) => {
        const mid = band * (c + .5), y = v => mid - v * gain / 32768 * band / 2 * .94, frames = d.length >> 1, per = n / width;
        g.fillStyle = color('--line'); g.fillRect(x0, Math.round(mid), width, 1); g.fillStyle = g.strokeStyle = color('--wave');
        if (per < 2) {
          g.lineWidth = 1.5; g.beginPath(); let first = true;
          for (let i = Math.max(0, Math.floor(a)); i <= Math.min(frames - 1, Math.ceil(a + n)); i++) { const px = x0 + (i - a) / per, py = y(S.value(d, i)); if (first) g.moveTo(px, py); else g.lineTo(px, py); first = false; if (per < .15) g.fillRect(px - 2, py - 2, 4, 4); }
          g.stroke();
        } else for (let x = 0; x < width; x++) { const p = a + x * per; if (p < 0 || p >= frames) continue; const [lo, hi] = S.range(d, p, p + per), top = y(hi); g.fillRect(x0 + x, top, 1, Math.max(1, y(lo) - top)); }
      });
    }
    function draw() {
      if (!isOpen()) return;
      const v = view(), main = canvas('#se-wave'); if (!main) return;
      const x = p => (p - from) * main.w / span, { g } = main;
      const shade = (a, b, fill) => { const l = Math.max(0, a), r = Math.min(main.w, b); if (r > l) { g.fillStyle = fill; g.fillRect(l, 0, r - l, main.h); } };
      if (S.loops(v)) shade(x(v.loop), x(v.end + 1), color('--loop'));
      wave(main, v.channels, from, span);
      g.globalAlpha = .72; shade(-1, x(v.start), color('--bg')); shade(x(v.end + 1), main.w + 1, color('--bg')); g.globalAlpha = 1;
      for (const m of $$('.se-mark', el)) {
        const p = m.dataset.point, px = x(p === 'end' ? v.end + 1 : v[p]); m.hidden = px < -1 || px > main.w + 1 || (p === 'loop' && !v.looped); m.style.left = Math.max(0, Math.min(main.w, px)) + 'px';
        m.classList.toggle('left', p === 'end' ? px > 60 : px > main.w - 60);
        m.setAttribute('aria-valuenow', v[p]); m.setAttribute('aria-valuemax', v.frames - 1); m.setAttribute('aria-valuetext', number(v[p]) + ', ' + time(v[p], v.rate));
      }
      const all = canvas('#se-all');
      if (all) { wave(all, v.channels.slice(0, 1), 0, v.frames); const a = from / v.frames * all.w, b = Math.max(3, span / v.frames * all.w); all.g.fillStyle = color('--loop'); all.g.fillRect(a, 0, b, all.h); all.g.strokeStyle = color('--accent-line'); all.g.lineWidth = 1; all.g.strokeRect(a + .5, .5, b - 1, all.h - 1); }
      const joint = S.loops(v) && canvas('#se-joint');
      if (joint) {
        const half = joint.w / 2, { g: j } = joint, d = v.channels[0], gain = 26000 / Math.max(500, ...S.range(d, v.end + 1 - JOINT, v.end + 1).map(Math.abs), ...S.range(d, v.loop, v.loop + JOINT).map(Math.abs)); // quiet loops are shown larger
        j.save(); j.beginPath(); j.rect(0, 0, half, joint.h); j.clip(); wave(joint, v.channels.slice(0, 1), v.end + 1 - JOINT, JOINT, 0, half, gain); j.restore();
        j.save(); j.beginPath(); j.rect(half, 0, half, joint.h); j.clip(); wave(joint, v.channels.slice(0, 1), v.loop, JOINT, half, half, gain); j.restore();
        j.fillStyle = color('--accent-line'); j.fillRect(Math.round(half) - .5, 0, 1, joint.h);
      }
    }

    // ---------------------------------------------------------------- render
    const card = (title, body, side) => `<section class="pe-card"><div class="pe-title"><h4>${title}</h4>${side || ''}</div>${body}</section>`;
    const zero = (p, d, t) => `<button class="btn small" type="button" data-zero="${p}" data-dir="${d}" title="${t} zero crossing" aria-label="${NAMES[p]}: ${t} zero crossing">${d < 0 ? '‹' : '›'}</button>`;
    const row = p => `<div class="pe-row se-row" id="se-row-${p}" title="${TITLES[p]}"><span class="pe-label">${NAMES[p]}</span><input type="text" class="pe-val" id="se-${p}" data-point="${p}" aria-label="${NAMES[p]}" spellcheck="false" autocomplete="off"><span class="se-time" id="se-time-${p}"></span><span class="se-zero">${zero(p, -1, 'Previous')}${zero(p, 1, 'Next')}</span></div>`;
    function build() {
      el.innerHTML = `<div class="pe-body"><aside class="pe-rail"><div class="pe-rail-title" id="se-sounds-title">Root keys</div><div id="se-sounds"></div>
          <div class="pe-rail-title">Used by</div><div id="se-users"></div></aside>
        <div class="pe-main"><div class="pe-page">
          <div class="pe-title"><button class="btn small" type="button" data-do="play" id="se-play"></button><span class="hint" id="se-size"></span><span class="tb-flex"></span>
            <button class="btn small" type="button" data-do="all">Show All</button><button class="btn small" type="button" data-do="showloop" id="se-showloop">Show Loop</button><button class="btn small" type="button" data-do="out" aria-label="Zoom out" title="Zoom out">−</button><button class="btn small" type="button" data-do="in" aria-label="Zoom in" title="Zoom in">+</button></div>
          <div class="se-graph" id="se-graph"><canvas id="se-wave"></canvas>${S.POINTS.map(p => `<div class="se-mark ${p}" data-point="${p}" role="slider" tabindex="0" aria-label="${NAMES[p]}" aria-valuemin="0" title="${TITLES[p]}"><b>${LETTERS[p]}</b></div>`).join('')}</div>
          <canvas id="se-all" class="se-all" title="Drag to move the part that is shown above"></canvas>
          <div class="pe-grid">${card('Start, loop and end', S.POINTS.map(row).join('')
            + `<div class="pe-row se-row"><span class="pe-label">Loop</span><label class="pe-switch"><input type="checkbox" id="se-looped" aria-label="Loop"><i></i></label></div>`
            + `<label class="lv-check se-snap"><input type="checkbox" id="se-snap"><span>Snap to zero crossings<small>While you drag a point. This prevents clicks.</small></span></label>`)}
          <div>${card('Loop joint', '<div id="se-has-loop"><canvas id="se-joint" class="se-joint"></canvas><div class="se-ends"><span>End</span><span>Loop start</span></div><p class="hint" id="se-length"></p></div><p class="hint" id="se-no-loop">The sample plays to its end one time. To make a loop, set Loop to on and move the loop start.</p>')}
          ${card('Sound', '<div class="ke-buttons"><button class="btn small" type="button" data-do="outside" id="se-outside"></button><button class="btn small" type="button" data-cmd="chooseAudioEditor" id="se-choose">Choose Audio Editor…</button><button class="btn small" type="button" data-do="file" id="se-file" title="Shows the WAV file in the Finder, so that you can drag it to an application">Show WAV File</button><button class="btn small" type="button" data-cmd="replaceSound">Replace Sound…</button></div><p class="hint" id="se-outside-text"></p>')}</div>
          </div></div></div></div>`;
      $('#se-snap', el).checked = snap;
      new ResizeObserver(draw).observe($('#se-graph', el));
    }
    function render() {
      if (!isOpen()) return;
      const s = sample(); if (!s || S.whyNotEditable(s, sound)) return close();
      const v = view(), active = document.activeElement, put = (n, t) => { if (n !== active || n.dataset.typing !== '1') n.value = n.dataset.shown = t; };
      if (span > v.frames || from + span > v.frames) { span = Math.min(span, v.frames); from = Math.max(0, Math.min(from, v.frames - span)); }
      $('.se-id', host.head).textContent = s.id; if (nameField !== active) nameField.value = s.name; $('#se-back', host.head).textContent = host.back();
      const list = s.soundIndexes(); $('#se-sounds', el).innerHTML = list.map((h, i) => `<button type="button" class="pe-item ${i === sound ? 'on' : ''}" data-sound="${i}"><b>${K.noteName(s.headers[h].rootkey)}</b><small>${time(s.headers[h].frames, s.headers[h].sampleRate)} · ${s.stereo ? 'Stereo' : 'Mono'}</small></button>`).join('');
      const u = K.users(host.objects(), hash).map(h => host.objects().get(h));
      $('#se-users', el).innerHTML = u.length ? `<p class="ke-users">${u.slice(0, 6).map(o => esc(o.id + ' ' + o.name)).join('<br>')}${u.length > 6 ? '<br>and ' + (u.length - 6) + ' more' : ''}</p>${u.length > 1 ? `<p class="hint">A change is heard in ${u.length === 2 ? 'both' : 'all ' + u.length} keymaps.</p>` : ''}` : '<p class="ke-users hint">No keymap in this file</p>';
      for (const p of S.POINTS) { put($('#se-' + p, el), number(v[p])); $('#se-time-' + p, el).textContent = time(v[p], v.rate); }
      $('#se-row-loop', el).classList.toggle('off', !v.looped); $('#se-loop', el).disabled = !v.looped; for (const b of $$('[data-zero=loop]', el)) b.disabled = !v.looped;
      const n = v.end - v.start + 1, cut = v.frames - n, looping = S.loops(v); $('#se-looped', el).checked = v.looped;
      $('#se-size', el).textContent = `${number(n)} samples · ${time(n, v.rate)} · ${Math.round(v.rate).toLocaleString('en-US')} Hz` + (cut ? `. The file keeps only the part from Start to End.` : '');
      $('#se-has-loop', el).hidden = !looping; $('#se-no-loop', el).hidden = looping; $('#se-showloop', el).disabled = !looping;
      $('#se-length', el).textContent = `The loop has ${number(v.end - v.loop + 1)} samples (${time(v.end - v.loop + 1, v.rate)}). If the line has a step in the middle, you can hear a click.`;
      const out = host.outside(), open = out.possible && out.open(hash, sound); $('#se-outside', el).hidden = $('#se-choose', el).hidden = !out.possible; $('#se-file', el).hidden = !open;
      $('#se-outside', el).textContent = 'Edit in ' + (out.name || 'Audio Editor') + (out.name ? '' : '…');
      $('#se-outside-text', el).textContent = open ? `${out.name || 'The audio editor'} has this sound. Save the WAV file there with the same name. KurzFiler then gets the changes. If ${out.name || 'the editor'} makes a new file, click Replace Sound and select that file.` : 'Replace Sound gets the sound from an audio file. The name, the root key and the keymaps stay the same.';
      played(); draw();
      if (host.playing()) host.adjust(v);
    }
    /** the text of the button after the sound starts or stops */
    function played() { const b = $('#se-play', el); if (b) b.textContent = host.playing() ? '■ Stop' : '▶ Play'; }
    const togglePlay = () => { if (host.playing()) host.stop(); else host.play(view()); played(); };

    // ---------------------------------------------------------------- events
    function commitText(n) {
      n.dataset.typing = ''; if (n.value === n.dataset.shown) return;
      const to = parse(n.value, view().rate); if (to === null) { host.toast('"' + n.value + '" is not a place in the sound. Type a number, or a time such as 250ms or 1.5s.', true); return render(); }
      const p = n.dataset.point; move(p, to); reveal(p);
    }
    el.addEventListener('input', e => { if (e.target.matches('.pe-val')) e.target.dataset.typing = '1'; });
    el.addEventListener('change', e => {
      const n = e.target;
      if (n.matches('.pe-val')) return commitText(n);
      if (n.id === 'se-looped') return apply('Loop ' + (n.checked ? 'On' : 'Off'), s => { const v = S.view(s, sound), l = S.setLooped(s, sound, n.checked); return n.checked && v.loop >= v.end ? S.move(l, sound, 'loop', v.start) : l; });
      if (n.id === 'se-snap') snap = n.checked;
    });
    nameField.addEventListener('change', () => { if (isOpen()) { host.rename(hash, nameField.value); render(); } });
    el.addEventListener('focusin', e => { if (e.target.matches('.pe-val')) e.target.select(); });
    const onKey = e => {
      const n = e.target;
      if (n === nameField || n.matches('.pe-val')) {
        if (e.key === 'Enter') { e.preventDefault(); n.blur(); return; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); n.value = n === nameField ? sample().name : n.dataset.shown; n.dataset.typing = ''; n.blur(); return; }
      }
      const p = n.dataset.point; if (!p) return;
      const by = e.key === 'ArrowUp' || (e.key === 'ArrowRight' && n.matches('.se-mark')) ? 1 : e.key === 'ArrowDown' || (e.key === 'ArrowLeft' && n.matches('.se-mark')) ? -1 : 0; if (!by) return;
      e.preventDefault(); if (n.dataset.typing === '1') commitText(n);
      step(p, by * (e.shiftKey ? 10 : 1)); if (n.matches('.pe-val')) { n.value = n.dataset.shown = number(view()[p]); n.select(); } reveal(p);
    };
    el.addEventListener('keydown', onKey); nameField.addEventListener('keydown', onKey);
    el.addEventListener('focusout', () => { gesture++; }); el.addEventListener('pointerup', () => { gesture++; });
    el.addEventListener('click', e => {
      const l = e.target.closest('[data-sound]'); if (l) { host.stop(); sound = +l.dataset.sound; show(0, Infinity); return render(); }
      const z = e.target.closest('[data-zero]'); if (z) return toZero(z.dataset.zero, +z.dataset.dir);
      const d = e.target.closest('[data-do]'); if (!d) return;
      const v = view();
      switch (d.dataset.do) {
        case 'play': return togglePlay();
        case 'all': return show(0, v.frames);
        case 'showloop': { const n = v.end - v.loop + 1; return show(v.loop - n * .1, n * 1.2); }
        case 'in': return zoom(.5);
        case 'out': return zoom(2);
        case 'file': return host.showFile(hash, sound);
        case 'outside': return host.editOutside(hash, sound);
      }
    });
    el.addEventListener('wheel', e => {
      const g = e.target.closest('#se-graph'); if (!g) return;
      const r = g.getBoundingClientRect(), at = from + (e.clientX - r.left) * span / r.width;
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .01), at); } // two fingers on a trackpad: ctrlKey is on
      else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); show(from + e.deltaX * span / r.width, span); }
    }, { passive: false });
    el.addEventListener('pointerdown', e => {
      const g = e.target.closest('#se-graph'), all = e.target.closest('#se-all'); if ((!g && !all) || e.button) return;
      e.preventDefault(); gesture++; if (document.activeElement && mine(document.activeElement)) document.activeElement.blur();
      const r = (g || all).getBoundingClientRect(), mark = e.target.closest('.se-mark'); let go;
      if (all) { const { frames } = view(), at = ev => (ev.clientX - r.left) * frames / r.width, p = at(e), off = p >= from && p <= from + span ? p - from : span / 2; go = ev => show(at(ev) - off, span); go(e); }
      else if (mark) {
        // every step starts from the sample at the start of the drag, so that a point which was pushed goes back
        const p = mark.dataset.point, start = sample(), v = view(), off = e.clientX - (r.left + ((p === 'end' ? v.end + 1 : v[p]) - from) * r.width / span); mark.focus();
        go = ev => { let to = Math.round(from + (ev.clientX - off - r.left) * span / r.width) - (p === 'end' ? 1 : 0); to = Math.max(0, Math.min(v.frames - 1, to)); move(p, snap && !ev.altKey ? S.snap(v.channels[0], p, to) : to, true, start); };
      } else { const f = from, x = e.clientX; go = ev => show(f - (ev.clientX - x) * span / r.width, span); }
      const up = () => { window.removeEventListener('pointermove', go); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); gesture++; };
      window.addEventListener('pointermove', go); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);

    // ---------------------------------------------------------------- open and close
    function open(h, n = 0) {
      const s = host.objects().get(h), why = S.whyNotEditable(s, n);
      if (why) { host.dialog('This sample cannot be edited', `<p><b>${esc(s ? s.name : '')}</b></p><p>${esc(why)}</p><p class="hint">KurzFiler keeps it exactly as it is when you save.</p>`, [{ label: 'OK', primary: true }]); return false; }
      hash = h; sound = n; from = 0; span = view().frames;
      el.hidden = false; document.body.classList.add('editing', 'sampling');
      build(); render(); return true;
    }
    function close() {
      if (!isOpen()) return;
      const n = document.activeElement; if (mine(n)) n.blur();
      host.stop(); hash = null; el.hidden = true; el.innerHTML = ''; document.body.classList.remove('editing', 'sampling');
      host.closed();
    }
    const typing = () => { const n = document.activeElement; return isOpen() && mine(n) && (n.dataset.typing === '1' || (n === nameField && n.value !== sample().name)); };
    const commit = () => { const n = document.activeElement; if (typing()) n.blur(); };
    return { open, close, render, isOpen, typing, commit, played, togglePlay, hash: () => hash, sound: () => sound, show };
  };
})();
