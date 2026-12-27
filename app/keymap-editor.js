/* KurzFiler for macOS — editor for keymaps. GPL v3 or later. */
(function () {
  'use strict';
  const K = window.KRZ, P = window.K2P, M = window.K2M;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PLAIN = 'plain', KEYBOARD = 34, LETTERS = 16;           // the graph: heights of the keyboard and of the names of the octaves
  const isBlack = key => [1, 3, 6, 8, 10].includes(key % 12);
  const signed = v => (v > 0 ? '+' : '') + v;

  /** the values of a key range that have a slider. read and write use the entry { tuning, vol }. */
  const FIELDS = [
    { id: 'coarse', label: 'Coarse tune', min: M.COARSE[0], max: M.COARSE[1], big: 12, unit: 'ST', of: 'tuning', read: e => M.coarse(e.tuning), write: (e, v) => 100 * v + M.fine(e.tuning) },
    { id: 'fine', label: 'Fine tune', min: M.FINE[0], max: M.FINE[1], big: 10, unit: 'ct', of: 'tuning', read: e => M.fine(e.tuning), write: (e, v) => 100 * M.coarse(e.tuning) + v },
    { id: 'volume', label: 'Volume', min: M.VOLUME[0], max: M.VOLUME[1], big: 12, unit: 'dB', scale: 0.5, of: 'vol', read: e => e.vol, write: (e, v) => v }
  ];
  const show = (f, v) => f.scale ? (v * f.scale).toFixed(1) + f.unit : v + f.unit;
  const parse = (f, t) => { const m = /^\s*([+-]?\d*\.?\d+)\s*[a-z]*\s*$/i.exec(t.replace(',', '.').replace('−', '-')); return m ? Math.max(f.min, Math.min(f.max, Math.round(+m[1] / (f.scale || 1)))) : null; };

  /**
   * host: { head: the part of the top bar with the number and the name, objects(): Map, change(label, fn, mergeKey), dialog, toast,
   *   rename(hash, name), play(entry, key, level), importSample(fn), removeSample(sid, places), copyFor(program, keymap), editSample(hash, sound), closed() }
   */
  window.createKeymapEditor = function (el, host) {
    let hash = null, from = null;       // from: the program that the user came from
    let range = 0, lo = 0, hi = 0;      // the selected velocity range and keys
    let hearIn = PLAIN, plain = null, shown = null, layout = null, gesture = 0;

    const keymap = () => host.objects().get(hash), isOpen = () => hash !== null;
    const ranges = () => M.ranges(keymap()), keys = () => ranges()[range].keys, entry = () => keys()[lo];
    const nameField = $('#ke-name', host.head), mine = n => !!n && (el.contains(n) || n === nameField);
    const sampleOf = e => M.sample(host.objects(), e.sid);
    const nothing = e => !e.sid || !e.ss;
    const sampleName = e => { if (nothing(e)) return 'Nothing'; const s = sampleOf(e), r = s && s.roots.find(x => x.ss === e.ss); return !s ? 'Sample ' + e.sid : (r && r.name) || s.name.trim() || 'Sample ' + e.sid; };
    const users = () => K.users(host.objects(), hash).map(h => host.objects().get(h)).filter(p => p instanceof K.KProgram);

    // ---------------------------------------------------------------- changes
    function apply(label, fn, mergeKey) {
      try {
        const next = fn(keymap()); if (next === keymap()) return render();
        shown = next; // keeps the selection, see render
        host.change(label, m => { m.set(hash, next); }, mergeKey);
      } catch (e) { host.toast(e.message, true); render(); }
    }
    const setValue = (f, v, merge) => apply('Change ' + f.label, k => M.shift(k, range, lo, hi, f.of, f.write(entry(), v)), merge ? f.id + '#' + gesture : null);
    function select(r, a, b) { range = r; lo = Math.min(a, b); hi = Math.max(a, b); render(); }
    function selectZone(r, key) { const z = M.zoneAt(ranges()[r].keys, key); select(r, z.lo, z.hi); }
    const zones = () => M.zones(keys());
    /** the key ranges of all velocity ranges */
    const list = () => ranges().flatMap(r => M.zones(r.keys));
    /** the key ranges that the selection touches */
    const touched = () => zones().filter(z => z.hi >= lo && z.lo <= hi);
    const isZone = () => { const t = touched(); return t.length === 1 && t[0].lo === lo && t[0].hi === hi; };
    function resize(a, b) {
      if (!isZone()) return select(range, a, b);
      const l = lo, h = hi; lo = a; hi = b;
      apply('Change Key Range', k => M.resize(k, range, l, h, a, b));
    }
    function step(by) { const l = zones(), i = by < 0 ? l.findIndex(z => z.hi >= lo) : l.findIndex(z => z.hi >= hi), z = l[Math.max(0, Math.min(l.length - 1, i + by))]; select(range, z.lo, z.hi); }

    // ---------------------------------------------------------------- samples
    function sampleOptions(sid) {
      const own = [...host.objects().values()].filter(o => o instanceof K.KSample).sort((a, b) => a.id - b.id).map(o => [o.id, o.id + ' ' + o.name]), have = new Set(own.map(x => x[0]));
      const rom = M.romSamples.filter(x => !have.has(x[0])).map(([i, n]) => [i, i + ' ' + n]);
      const opt = ([v, t]) => `<option value="${v}" ${v === sid ? 'selected' : ''}>${esc(t)}</option>`, known = have.has(sid) || rom.some(x => x[0] === sid);
      return (known ? '' : opt([sid, sid ? sid + ' not in this file' : 'Nothing'])) + [['In this file', own], ['Built into the K2000', rom]].filter(g => g[1].length).map(([g, l]) => `<optgroup label="${g}">${l.map(opt).join('')}</optgroup>`).join('');
    }
    /** puts a sample on the selected keys. If it has more than one sound, the one for these keys is chosen. */
    function setSample(sid) {
      if (!Number.isInteger(sid) || sid < 1 || sid > 999) { host.toast('A sample has a number from 1 to 999.', true); return render(); }
      if (sid === entry().sid && touched().length === 1) return render();
      const s = M.sample(host.objects(), sid), ss = s && s.roots.length ? M.nearest(s.roots, Math.round((lo + hi) / 2)).ss : 1;
      apply('Change Sample', k => M.assign(k, range, lo, hi, sid, ss));
    }
    const roots = () => { const s = nothing(entry()) ? null : sampleOf(entry()); return s ? s.roots : []; };
    const rootText = r => `${K.noteName(r.root)} · sound ${r.ss}${r.name ? ' ' + r.name : ''}`;

    // ---------------------------------------------------------------- the graph: keys to the right, loud notes at the top
    const rowTop = r => layout.top + (ranges().length - 1 - r) * layout.row;
    const x = key => key * layout.w / M.KEYS;
    function drawMap() {
      const svg = $('#ke-map', el); if (!svg || !svg.clientWidth) return;
      const list = ranges(), row = Math.max(30, Math.min(130, Math.floor(250 / list.length))), height = list.length * row + KEYBOARD + LETTERS;
      layout = { w: svg.clientWidth, row, top: 0, keyboard: list.length * row }; svg.style.height = height + 'px';
      const cut = (t, w) => { const n = Math.floor((w - 12) / 6.7); return n < 3 ? '' : t.length > n ? t.slice(0, n - 1) + '…' : t; };
      let html = '', edges = '';
      list.forEach((r, i) => {
        const y = rowTop(i), l = M.zones(r.keys);
        l.forEach((z, n) => {
          const w = x(z.hi + 1) - x(z.lo), name = sampleName(z.entry), quiet = nothing(z.entry) || z.entry.sid === M.SILENCE;
          html += `<g class="zone ${quiet ? 'quiet' : n % 2 ? 'odd' : ''} ${i === range ? 'here' : ''}"><title>${esc(`${M.keyName(z.lo)} – ${M.keyName(z.hi)}: ${name}`)}</title><rect x="${(x(z.lo) + .5).toFixed(1)}" y="${y + 1}" width="${Math.max(1, w - 1).toFixed(1)}" height="${row - 3}" rx="${w > 12 ? 4 : 1}"/><text x="${(x(z.lo) + 7).toFixed(1)}" y="${y + (row > 44 ? 20 : row / 2 + 4)}">${esc(cut(name, w))}</text>${row > 44 ? `<text class="sub" x="${(x(z.lo) + 7).toFixed(1)}" y="${y + 38}">${cut([M.keyName(z.lo) + '–' + M.keyName(z.hi), z.entry.tuning ? signed(z.entry.tuning) + 'ct' : ''].filter(Boolean).join('  '), w)}</text>` : ''}</g>`;
          if (n) { const left = l[n - 1], half = Math.min(4, w / 3, (x(left.hi + 1) - x(left.lo)) / 3); edges += `<rect class="edge" data-edge="${z.lo}" data-range="${i}" x="${(x(z.lo) - half).toFixed(1)}" y="${y}" width="${(2 * half).toFixed(1)}" height="${row}"/>`; }
        });
      });
      const y = rowTop(range); let board = '';
      for (let i = 0; i < M.KEYS; i++) board += `<rect class="${isBlack(i) ? 'black' : 'white'} ${i >= lo && i <= hi ? 'on' : ''}" x="${x(i).toFixed(2)}" y="${layout.keyboard}" width="${(layout.w / M.KEYS).toFixed(2)}" height="${KEYBOARD}"/>`;
      for (let i = 0; i < M.KEYS; i += 12) board += `<text x="${(x(i) + 1).toFixed(1)}" y="${layout.keyboard + KEYBOARD + 13}">${M.keyName(i)}</text>`;
      svg.innerHTML = html + `<rect class="chosen" x="${(x(lo) + 1).toFixed(1)}" y="${y + 1.5}" width="${Math.max(2, x(hi + 1) - x(lo) - 2).toFixed(1)}" height="${row - 4}" rx="4"/>` + edges + board;
    }

    // ---------------------------------------------------------------- render
    const card = (title, body, side) => `<section class="pe-card"><div class="pe-title"><h4>${title}</h4>${side || ''}</div>${body}</section>`;
    const row = (label, control) => `<div class="pe-row"><span class="pe-label">${label}</span>${control}</div>`;
    const box = (id, label) => `<input type="text" class="pe-val" id="${id}" aria-label="${label}" spellcheck="false" autocomplete="off">`;
    const levelText = r => K.LEVEL_NAMES[r.lo] + (r.lo === r.hi ? '' : ' – ' + K.LEVEL_NAMES[r.hi]);
    function build() {
      el.innerHTML = `<div class="pe-body"><aside class="pe-rail"><div class="pe-rail-title">Velocity ranges</div><div id="ke-ranges"></div>
          <div class="pe-tools"><button class="btn small" type="button" data-do="add" title="Split this velocity range into two">Add</button><button class="btn small" type="button" data-do="del">Delete</button></div>
          <div class="pe-rail-title">Used by</div><div id="ke-users"></div>
          <div class="pe-rail-title" id="ke-hear-title">Hear it in</div><select id="ke-hear" aria-labelledby="ke-hear-title"></select></aside>
        <div class="pe-main"><div class="pe-page" id="ke-page">
          <div class="pe-title"><h4 id="ke-title"></h4><button class="btn small" type="button" data-do="prev" aria-label="Key range to the left">‹</button><button class="btn small" type="button" data-do="next" aria-label="Key range to the right">›</button><span class="hint" id="ke-hint"></span></div>
          <svg id="ke-map" class="ke-map" tabindex="0" role="application" aria-label="Key ranges and velocity ranges. Push the arrow keys to select another range."></svg>
          <div class="pe-grid">${card('Keys and sample', row('Low key', box('ke-lo', 'Low key')) + row('High key', box('ke-hi', 'High key'))
            + row('Sample', `<span class="pe-pick num">${box('ke-sid', 'Sample number')}<select id="ke-sample" aria-label="Sample"></select></span>`)
            + `<div id="ke-root-row">${row('Root key', '<select id="ke-root" aria-label="Root key"></select>')}</div>`
            + '<div class="ke-buttons"><button class="btn small" type="button" data-do="import">Import Audio File…</button><button class="btn small" type="button" data-do="remove" title="Takes this sample out of the keymap">Remove Sample…</button><button class="btn small" type="button" data-do="edit" title="Changes the start, the loop and the end of this sample">Edit Sample</button><button class="btn small" type="button" data-do="spread" title="Each key plays the sound whose root key is nearest">Use All Root Keys</button></div>')}
          ${card('Tuning and volume', FIELDS.map(f => row(f.label, `<span class="pe-num"><input type="range" id="ke-r-${f.id}" min="${f.min}" max="${f.max}" aria-label="${f.label}" tabindex="-1">${box('ke-' + f.id, f.label)}</span>`)).join('')
            + '<div class="ke-buttons"><button class="btn small" type="button" data-do="pitch"></button></div>')}
          <div id="ke-velocity">${card('Velocity range', row('Softest', '<select id="ke-soft" aria-label="Softest level"></select>') + row('Loudest', '<select id="ke-loud" aria-label="Loudest level"></select>') + '<p class="hint" id="ke-many">The K2000 plays all these ranges, but its own keymap editor is made for 3 at most.</p>')}</div>
          </div></div></div></div>`;
    }
    function render() {
      if (!isOpen()) return;
      const k = keymap(); if (!k || M.whyNotEditable(k)) return close();
      const list = ranges();
      if (range >= list.length) range = list.length - 1;
      // after an undo, the selection goes to a key range that is there
      if (shown && shown !== k && !isZone()) { const z = M.zoneAt(list[range].keys, lo); lo = z.lo; hi = z.hi; }
      shown = k;
      const active = document.activeElement, put = (id, v) => { const n = $(id, el); if (n !== active || n.dataset.typing !== '1') n.value = n.dataset.shown = v; };
      const e = entry(), t = touched(), partly = !isZone(), rs = roots(), r = list[range];
      $('.ke-id', host.head).textContent = k.id; if (nameField !== active) nameField.value = k.name;
      $('#ke-back', host.head).textContent = from === null ? '‹ Objects' : '‹ Program';
      $('#ke-ranges', el).innerHTML = list.map((x, i) => { const n = M.zones(x.keys).length; return `<button type="button" class="pe-item ${i === range ? 'on' : ''}" data-range="${i}"><b>${levelText(x)}</b><small>${n} key range${n === 1 ? '' : 's'}</small></button>`; }).reverse().join('');
      $('[data-do=add]', el).disabled = r.lo === r.hi; $('[data-do=del]', el).disabled = list.length < 2;
      const u = users(), other = from !== null && u.some(p => p.hash !== from);
      $('#ke-users', el).innerHTML = u.length ? `<p class="ke-users">${u.slice(0, 4).map(p => esc(p.id + ' ' + p.name)).join('<br>')}${u.length > 4 ? '<br>and ' + (u.length - 4) + ' more' : ''}</p>${u.length > 1 ? `<p class="hint">A change is heard in ${u.length === 2 ? 'both' : 'all ' + u.length} programs.</p>` : ''}${other ? '<button class="btn small" type="button" data-do="copy" title="Makes a copy of the keymap. The other programs keep this one.">Use a Copy Here</button>' : ''}` : '<p class="ke-users hint">No program in this file</p>';
      const playable = u.filter(p => !P.whyNotEditable(p)); if (hearIn !== PLAIN && !playable.some(p => p.hash === hearIn)) hearIn = playable.length ? playable[0].hash : PLAIN;
      $('#ke-hear', el).innerHTML = playable.map(p => `<option value="${p.hash}">${esc(p.id + ' ' + p.name)}</option>`).join('') + `<option value="${PLAIN}">A plain program</option>`; $('#ke-hear', el).value = hearIn;

      $('#ke-title', el).textContent = M.keyName(lo) + (lo === hi ? '' : ' – ' + M.keyName(hi));
      $('#ke-hint', el).textContent = t.length > 1 ? `${t.length} key ranges are selected. A new tuning or volume changes all of them by the same amount.` : partly ? 'This is a part of a key range. It gets its own range when you change it.' : 'Drag an edge to move it. To make a new range, drag across the keys.';
      put('#ke-lo', M.keyName(lo)); put('#ke-hi', M.keyName(hi)); put('#ke-sid', String(e.sid));
      const pick = $('#ke-sample', el); if (pick !== active || +pick.value !== e.sid) pick.innerHTML = sampleOptions(e.sid);
      const known = rs.some(x => x.ss === e.ss), rootPick = $('#ke-root', el);
      $('#ke-root-row', el).hidden = rs.length < 2 && (known || !rs.length);
      rootPick.innerHTML = (known ? '' : `<option value="${e.ss}">${e.ss} not in this sample</option>`) + rs.map(x => `<option value="${x.ss}">${esc(rootText(x))}</option>`).join(''); rootPick.value = String(e.ss);
      $('[data-do=remove]', el).disabled = nothing(e) || e.sid === M.SILENCE;
      $('[data-do=edit]', el).disabled = nothing(e) || !(sampleOf(e) && sampleOf(e).object);
      $('[data-do=spread]', el).hidden = new Set(rs.map(x => x.root)).size < 2; $('[data-do=spread]', el).disabled = lo === hi;
      for (const f of FIELDS) { const v = f.read(e), s = $('#ke-r-' + f.id, el); s.value = v; s.style.setProperty('--filled', ((v - f.min) / (f.max - f.min)).toFixed(4)); put('#ke-' + f.id, show(f, v)); }
      const root = rs.find(x => x.ss === e.ss), pitch = $('[data-do=pitch]', el); pitch.textContent = 'Original Pitch at ' + M.keyName(lo); pitch.disabled = !root;
      pitch.title = root ? `The sample was recorded at ${K.noteName(root.root)}. This tunes it so that ${M.keyName(lo)} plays it at that pitch.` : 'The root key of this sample is not known.';
      $('#ke-velocity', el).hidden = list.length < 2; $('#ke-many', el).hidden = list.length < 4;
      const levels = (id, a, b, v) => { const n = $(id, el); n.innerHTML = K.LEVEL_NAMES.map((t, i) => i >= a && i <= b ? `<option value="${i}">${t}</option>` : '').join(''); n.value = v; n.disabled = a === b; };
      levels('#ke-soft', range ? list[range - 1].lo + 1 : 0, range ? r.hi : 0, r.lo); levels('#ke-loud', range < list.length - 1 ? r.lo : M.LEVELS - 1, range < list.length - 1 ? list[range + 1].hi - 1 : M.LEVELS - 1, r.hi);
      drawMap();
    }

    // ---------------------------------------------------------------- events
    function commitText(n) {
      n.dataset.typing = ''; if (n.value === n.dataset.shown) return;
      const f = FIELDS.find(f => 'ke-' + f.id === n.id), bad = t => { host.toast('"' + n.value + '" is not ' + t + '.', true); render(); };
      if (n.id === 'ke-lo' || n.id === 'ke-hi') {
        const key = M.parseKey(n.value), low = n.id === 'ke-lo'; if (key === null) return bad('a key from C0 to G10');
        if (low ? key > hi : key < lo) { host.toast('The low key cannot be higher than the high key.', true); return render(); }
        return low ? resize(key, hi) : resize(lo, key);
      }
      if (n.id === 'ke-sid') return setSample(+n.value);
      const v = f && parse(f, n.value); if (v === null) return bad('a value for ' + f.label); setValue(f, v);
    }
    el.addEventListener('input', e => { const n = e.target; if (n.matches('.pe-val')) n.dataset.typing = '1'; else if (n.type === 'range') setValue(FIELDS.find(f => 'ke-r-' + f.id === n.id), +n.value, true); });
    el.addEventListener('change', e => {
      const n = e.target;
      if (n.matches('.pe-val')) return commitText(n);
      if (n.id === 'ke-sample') return setSample(+n.value);
      if (n.id === 'ke-root') return apply('Change Root Key', k => M.change(k, range, lo, hi, () => ({ sid: entry().sid, ss: +n.value })));
      if (n.id === 'ke-soft') return apply('Change Velocity Range', k => M.setCrossover(k, range, +n.value));
      if (n.id === 'ke-loud') return apply('Change Velocity Range', k => M.setCrossover(k, range + 1, +n.value + 1));
      if (n.id === 'ke-hear') { hearIn = n.value === PLAIN ? PLAIN : +n.value; host.hearIn(); }
    });
    nameField.addEventListener('change', () => { if (isOpen()) { host.rename(hash, nameField.value); render(); } });
    el.addEventListener('focusin', e => { if (e.target.matches('.pe-val')) e.target.select(); });
    const onKey = e => {
      const n = e.target;
      if (n === nameField || n.matches('.pe-val')) {
        if (e.key === 'Enter') { e.preventDefault(); n.blur(); return; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); n.value = n === nameField ? keymap().name : n.dataset.shown; n.dataset.typing = ''; n.blur(); return; }
      }
      const by = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
      if (n.matches('.pe-val') && by) {
        e.preventDefault(); if (n.dataset.typing === '1') commitText(n);
        const f = FIELDS.find(f => 'ke-' + f.id === n.id);
        if (f) setValue(f, Math.max(f.min, Math.min(f.max, f.read(entry()) + by * (e.shiftKey ? f.big : 1))), true);
        else if (n.id === 'ke-sid') setSample(entry().sid + by);
        else { const d = by * (e.shiftKey ? 12 : 1); if (n.id === 'ke-lo') resize(Math.max(0, Math.min(hi, lo + d)), hi); else resize(lo, Math.max(lo, Math.min(M.KEYS - 1, hi + d))); }
        n.dataset.shown = n.value; n.select();
      }
      if (n.id === 'ke-map') {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1); }
        if (by) { e.preventDefault(); selectZone(Math.max(0, Math.min(ranges().length - 1, range + by)), lo); }
        if (e.key === ' ') { e.preventDefault(); play(lo); }
      }
    };
    el.addEventListener('keydown', onKey); nameField.addEventListener('keydown', onKey);
    el.addEventListener('focusout', () => { gesture++; }); el.addEventListener('pointerup', () => { gesture++; });
    const play = key => host.play(keys()[key], key, ranges()[range].hi);
    el.addEventListener('click', e => {
      const r = e.target.closest('.pe-item[data-range]'); if (r) return selectZone(+r.dataset.range, lo);
      const d = e.target.closest('[data-do]'); if (!d) return;
      const at = range, l = lo, h = hi, now = entry();
      switch (d.dataset.do) {
        case 'prev': return step(-1);
        case 'next': return step(1);
        case 'add': range = at + 1; return apply('Add Velocity Range', k => M.addVelocity(k, at));
        case 'del': range = Math.max(0, at - 1); return apply('Delete Velocity Range', k => M.deleteVelocity(k, at));
        case 'pitch': { const root = roots().find(x => x.ss === now.ss); return root && apply('Original Pitch', k => M.originalPitch(k, at, l, h, root.root)); }
        case 'spread': return apply('Use All Root Keys', k => M.spread(k, at, l, h, now.sid, roots()));
        case 'edit': { const o = sampleOf(now).object; return host.editSample(o.hash, Math.max(0, o.soundIndexes().indexOf(now.ss - 1))); }
        case 'copy': return host.copyFor(from, hash);
        case 'remove': return host.removeSample(now.sid, sampleName(now), list().filter(z => z.entry.sid === now.sid).map(z => M.keyName(z.lo) + (z.lo === z.hi ? '' : ' – ' + M.keyName(z.hi))));
        case 'import': return host.importSample((sid, ss) => { const next = M.assign(keymap(), at, l, h, sid, ss); shown = next; return next; });
      }
    });
    el.addEventListener('pointerdown', e => {
      const svg = e.target.closest('#ke-map'); if (!svg || e.button) return;
      e.preventDefault(); gesture++; if (document.activeElement && mine(document.activeElement)) document.activeElement.blur(); svg.focus();
      const area = svg.getBoundingClientRect(), position = ev => (ev.clientX - area.left) * M.KEYS / area.width, keyAt = ev => Math.max(0, Math.min(M.KEYS - 1, Math.floor(position(ev)))), y = e.clientY - area.top;
      let move;
      if (e.target.dataset.edge) {
        // every step starts from the keymap at the start of the drag, so that a range which gives keys away gets them back
        const r = +e.target.dataset.range, start = keymap(), all = M.ranges(start)[r].keys, b = M.zoneAt(all, +e.target.dataset.edge), a = M.zoneAt(all, b.lo - 1), left = !(r === range && lo === b.lo), merge = 'edge#' + gesture;
        select(r, ...(left ? [a.lo, a.hi] : [b.lo, b.hi]));
        move = ev => {
          const at = Math.max(a.lo + 1, Math.min(b.hi, Math.round(position(ev))));
          if (left) { lo = a.lo; hi = at - 1; } else { lo = at; hi = b.hi; }
          apply('Change Key Range', () => at >= b.lo ? M.resize(start, r, a.lo, a.hi, a.lo, at - 1) : M.resize(start, r, b.lo, b.hi, at, b.hi), merge);
        };
      } else {
        const first = keyAt(e), onKeys = y >= layout.keyboard, r = onKeys ? range : Math.max(0, Math.min(ranges().length - 1, ranges().length - 1 - Math.floor(y / layout.row)));
        selectZone(r, first); if (onKeys) play(first);
        let dragging = false;
        move = ev => { const key = keyAt(ev); if (key !== first && Math.abs(ev.clientX - e.clientX) > 5) dragging = true; if (dragging) select(r, first, key); };
      }
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); gesture++; };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    });
    new ResizeObserver(() => { if (isOpen()) drawMap(); }).observe(el);

    // ---------------------------------------------------------------- open and close
    /** program: the hash of the program that the user comes from, or nothing */
    function open(h, program) {
      const k = host.objects().get(h), why = M.whyNotEditable(k);
      if (why) { host.dialog('This keymap cannot be edited', `<p><b>${esc(k ? k.name : '')}</b></p><p>${esc(why)}</p><p class="hint">KurzFiler keeps it exactly as it is when you save.</p>`, [{ label: 'OK', primary: true }]); return false; }
      hash = h; from = program === undefined ? null : program; range = 0; shown = null; plain = null; hearIn = from === null ? -1 : from;
      const z = M.zoneAt(M.ranges(k)[0].keys, 48); lo = z.lo; hi = z.hi; // the range of C4
      el.hidden = false; document.body.classList.add('editing', 'keymapping');
      build(); render(); return true;
    }
    function close() {
      if (!isOpen()) return;
      const n = document.activeElement; if (mine(n)) n.blur();
      hash = null; from = null; el.hidden = true; el.innerHTML = ''; document.body.classList.remove('editing', 'keymapping');
      host.closed();
    }
    /** the program that plays the keymap on the K2000 */
    function program() {
      if (!isOpen()) return null;
      const p = hearIn === PLAIN ? null : host.objects().get(hearIn); if (p instanceof K.KProgram) return p;
      const id = K.hashID(hash);
      if (!plain) plain = P.set(P.newProgram(999, 'Keymap ' + id), 0, P.LAYER_FIELDS.keymap[0], id);
      return plain;
    }
    /** a note that plays the selected range */
    const note = () => isOpen() ? { lo: M.noteOf(lo), hi: Math.min(127, M.noteOf(hi)), velocity: 16 * ranges()[range].hi + 8 } : null;
    const typing = () => { const n = document.activeElement; return isOpen() && mine(n) && (n.dataset.typing === '1' || (n === nameField && n.value !== keymap().name)); };
    const commit = () => { const n = document.activeElement; if (typing()) n.blur(); };
    return { open, close, render, isOpen, typing, commit, program, note, hash: () => hash, show: select };
  };
})();
