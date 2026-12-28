/* KurzFiler for macOS — editor for K2000 setups. GPL v3 or later. */
(function () {
  'use strict';
  const K = window.KRZ, P = window.K2P, U = window.K2U;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEYS = 128, KEYBOARD = 34, LETTERS = 16, ROW = 58;     // the graph: number of keys, and the heights of the keyboard, of the names of the octaves and of a zone
  const isBlack = key => [1, 3, 6, 8, 10].includes(key % 12);
  const MODE_TEXT = ['Both: K2000 and MIDI Out', 'MIDI: only MIDI Out', 'Local: only the K2000', 'Off'];

  /**
   * host: { head: the part of the top bar with the number and the name, objects(): Map, change(label, fn, mergeKey), dialog, toast,
   *   rename(hash, name), editProgram(hash), closed() }
   */
  window.createSetupEditor = function (el, host) {
    let hash = null, zone = 0, layout = null, gesture = 0;

    const setup = () => host.objects().get(hash), isOpen = () => hash !== null, get = (id, z = zone) => U.get(setup(), z, id);
    const nameField = $('#ue-name', host.head), mine = n => !!n && (el.contains(n) || n === nameField);
    const programOf = id => host.objects().get(K.makeHash(id, K.T_PROGRAM));
    /** a program that is in the file takes the place of the built-in one */
    const programName = id => { const p = id ? programOf(id) : null; return !id ? 'No program' : p ? p.name.trim() || 'Program ' + id : U.romProgramName(id) || 'Program ' + id; };
    /** what a zone that is on plays. A zone that is only for MIDI plays a program of another instrument. */
    const plays = z => { const id = get('program', z); return U.isLocal(setup(), z) || !id ? programName(id) : 'MIDI Out: program ' + id; };
    const isKnown = id => !!programOf(id) || !!U.romProgramName(id);

    // ---------------------------------------------------------------- changes
    function apply(label, fn, mergeKey) {
      try {
        const now = setup(), next = fn(now); if (next === now) return render();
        host.change(label, m => { m.set(hash, next); }, mergeKey);
      } catch (e) { host.toast(e.message, true); render(); }
    }
    const setValue = (id, v, merge) => apply('Change ' + U.FIELDS[id].label, s => id === 'program' ? U.setProgram(s, zone, v) : U.set(s, zone, id, v), merge ? id + '#' + gesture : null);
    function setKey(id, key, merge) {
      const lo = id === 'low' ? key : get('low'), hi = id === 'high' ? key : get('high');
      if (lo > hi) { host.toast('The low key cannot be higher than the high key.', true); return render(); }
      setValue(id, key, merge);
    }
    function select(z) { zone = z; render(); }

    // ---------------------------------------------------------------- lists
    const option = v => ([x, t]) => `<option value="${x}" ${x === v ? 'selected' : ''}>${esc(t)}</option>`;
    const groups = (list, v, other) => (list.some(g => g[1].some(x => x[0] === v)) ? '' : option(v)([v, other])) + list.filter(g => g[1].length).map(([g, l]) => `<optgroup label="${g}">${l.map(option(v)).join('')}</optgroup>`).join('');
    const inFile = (type, value) => [...host.objects().values()].filter(o => o.type === type).sort((a, b) => a.id - b.id).map(o => [value(o), o.id + ' ' + o.name]);
    const without = (list, own) => { const have = new Set(own.map(x => x[0])); return list.filter(x => !have.has(x[0])); };
    function programOptions(v) {
      const own = inFile(K.T_PROGRAM, o => o.id);
      return groups([['In this file', own], ['Built into the K2000', without(U.ROM_PROGRAMS.map((n, i) => [i + 1, i + 1 + ' ' + n]), own)]], v, v ? v + ' not in this file' : 'No program');
    }
    function effectOptions(v) {
      const own = inFile(K.T_EFFECT, o => o.hash & 255);
      return groups([['In this file', own], ['Built into the K2000', without(P.romList(P.ROM_EFFECTS).map(([b, n]) => [b, P.effectID(b) + ' ' + n]), own)]], v, v ? P.effectID(v) + ' not in this file' : 'No effect');
    }
    const controlOptions = v => groups(U.CONTROLS.map(([g, l]) => [g, l.map(c => { const n = U.controlName(c); return [c, c && c < 128 && !n.startsWith('MIDI') ? `${n} (${c})` : n]; })]), v, U.controlName(v));

    // ---------------------------------------------------------------- the graph: keys to the right, one line for each zone
    const x = key => key * layout.w / KEYS;
    function drawMap() {
      const svg = $('#ue-map', el); if (!svg || !svg.clientWidth) return;
      const bottom = U.ZONES * ROW; layout = { w: svg.clientWidth, bottom }; svg.style.height = bottom + KEYBOARD + LETTERS + 'px';
      let html = '';
      for (const z of U.zones) {
        const lo = get('low', z), hi = get('high', z), y = z * ROW, off = !U.isOn(setup(), z), w = Math.max(3, x(hi + 1) - x(lo) - 1), left = x(lo) + .5, transpose = get('transpose', z);
        const name = off ? 'Zone ' + (z + 1) + ' is off' : plays(z), info = off ? '' : [K.noteName(lo) + ' – ' + K.noteName(hi), transpose ? U.text('transpose', transpose).replace(/^(\d)/, '+$1') : '', 'Channel ' + (get('channel', z) || 'Off')].filter(Boolean).join(' · ');
        // the text of a narrow zone goes beside it, where there is space
        const long = Math.max(name.length, info.length) * 6.9 + 20, inside = w > long, right = left + w + long < layout.w, tx = inside ? left + 9 : right ? left + w + 9 : left - 9, anchor = inside || right ? 'start' : 'end';
        html += `<g class="zone ${off ? 'quiet' : z % 2 ? 'odd' : ''} ${z === zone ? 'here' : ''}" data-zone="${z}"><rect class="row" x="0" y="${y}" width="${layout.w}" height="${ROW}"/><rect class="bar" x="${left.toFixed(1)}" y="${y + 4}" width="${w.toFixed(1)}" height="${ROW - 8}" rx="4"/>
          <text x="${tx.toFixed(1)}" y="${y + (info ? 25 : 33)}" text-anchor="${anchor}">${esc(name)}</text>${info ? `<text class="sub" x="${tx.toFixed(1)}" y="${y + 43}" text-anchor="${anchor}">${esc(info)}</text>` : ''}</g>`;
        if (z === zone) html += `<rect class="chosen" x="${(left + .5).toFixed(1)}" y="${y + 4.5}" width="${Math.max(2, w - 1).toFixed(1)}" height="${ROW - 9}" rx="4"/>`;
        const half = Math.min(5, w / 3);
        for (const [side, at] of [['low', x(lo)], ['high', x(hi + 1)]]) html += `<rect class="edge" data-edge="${side}" data-zone="${z}" x="${Math.max(0, Math.min(layout.w - 5, at - half)).toFixed(1)}" y="${y + 4}" width="${Math.max(5, 2 * half).toFixed(1)}" height="${ROW - 8}"/>`;
      }
      const lo = get('low'), hi = get('high'), on = U.isOn(setup(), zone);
      for (let i = 0; i < KEYS; i++) html += `<rect class="${isBlack(i) ? 'black' : 'white'} ${on && i >= lo && i <= hi ? 'on' : ''}" x="${x(i).toFixed(2)}" y="${bottom}" width="${(layout.w / KEYS).toFixed(2)}" height="${KEYBOARD}"/>`;
      for (let i = 0; i < KEYS; i += 12) html += `<text x="${(x(i) + 1).toFixed(1)}" y="${bottom + KEYBOARD + 13}">${K.noteName(i)}</text>`;
      svg.innerHTML = html;
    }

    // ---------------------------------------------------------------- render
    const label = id => U.FIELDS[id].label;
    const card = (title, body, side) => `<section class="pe-card"><div class="pe-title"><h4>${title}</h4>${side || ''}</div>${body}</section>`;
    const row = (text, control) => `<div class="pe-row"><span class="pe-label">${text}</span>${control}</div>`;
    const box = (id, text) => `<input type="text" class="pe-val" data-f="${id}" id="ue-${id}" aria-label="${text || label(id)}" spellcheck="false" autocomplete="off">`;
    const list = id => `<select data-f="${id}" id="ue-${id}" aria-label="${label(id)}"></select>`;
    const pick = id => `<span class="pe-pick num">${box(id, label(id) + ' number')}<select data-f="${id}" id="ue-${id}-list" aria-label="${label(id)}"></select></span>`;
    const slider = id => `<span class="pe-num"><input type="range" data-f="${id}" id="ue-r-${id}" min="${U.FIELDS[id].min}" max="${U.FIELDS[id].max}" aria-label="${label(id)}" tabindex="-1">${box(id)}</span>`;
    const check = id => `<label class="pe-switch"><input type="checkbox" data-f="${id}" id="ue-${id}" aria-label="${label(id)}"><i></i></label>`;
    const line = (id, make) => row(label(id), make(id));
    function build() {
      el.innerHTML = `<div class="pe-body"><aside class="pe-rail"><div class="pe-rail-title">Zones</div><div id="ue-zones"></div></aside>
        <div class="pe-main"><div class="pe-page" id="ue-page">
          <div class="pe-title"><h4 id="ue-title"></h4><span class="hint">Drag an edge to change the keys of a zone. Or drag across the keyboard.</span></div>
          <svg id="ue-map" class="ke-map ue-map" tabindex="0" role="application" aria-label="Keys of the three zones. Push the up and down arrow keys to select a zone."></svg>
          <div class="ue-warning" id="ue-warning" role="status" hidden><span></span><button class="btn small" type="button" data-do="channel"></button></div>
          <div class="pe-grid">${card('Program', line('program', pick) + line('mode', list) + line('channel', list) + line('volume', slider) + line('transpose', slider), '<span class="tb-flex"></span><button class="btn small" type="button" data-do="edit">Edit Program</button>')}
          ${card('Keys and MIDI', line('low', box) + line('high', box) + line('pitchBend', check) + line('programChange', check), '<span class="tb-flex"></span><button class="btn small" type="button" data-do="full">Full Keyboard</button>')}
          ${card('Controllers', U.CONTROLLERS.map(id => line(id, list)).join('') + '<p class="hint">These are the messages that the zone gets when you move each control.</p>')}
          ${card('Effect', line('effect', pick) + line('mix', slider) + '<p class="hint">The effect is for all three zones.</p>')}
          </div></div></div></div>`;
    }
    function render() {
      if (!isOpen()) return;
      const s = setup(); if (!s || U.whyNotEditable(s)) return close();
      const active = document.activeElement, put = (id, v) => { const n = $('#ue-' + id, el); if (n !== active || n.dataset.typing !== '1') n.value = n.dataset.shown = v; };
      const fill = (id, html, v) => { const n = $('#ue-' + id, el); if (n !== active || n.value !== String(v)) { n.innerHTML = html; n.value = String(v); } };
      $('.ue-id', host.head).textContent = s.id; if (nameField !== active) nameField.value = s.name;
      $('#ue-zones', el).innerHTML = U.zones.map(z => {
        const on = U.isOn(s, z), lo = get('low', z), hi = get('high', z);
        return `<button type="button" class="pe-item ${z === zone ? 'on' : ''} ${on ? '' : 'off'}" data-zone="${z}"><b><span>${z + 1}</span> ${esc(on ? plays(z) : 'Off')}</b><small>${on ? `${K.noteName(lo)} – ${K.noteName(hi)} · ${get('channel', z) ? 'Channel ' + get('channel', z) : 'No channel'}` : 'Select a program'}</small>${on ? `<i class="pe-keys"><i style="left:${lo / 1.28}%;width:${Math.max(1, (hi - lo + 1) / 1.28)}%"></i></i>` : ''}</button>`;
      }).join('');
      $('#ue-title', el).textContent = 'Zone ' + (zone + 1);
      const program = get('program'), effect = get('effect');
      put('program', String(program)); fill('program-list', programOptions(program), program);
      put('effect', String(effect ? P.effectID(effect) : 0)); fill('effect-list', effectOptions(effect), effect);
      fill('mode', MODE_TEXT.map((t, i) => option(get('mode'))([i, t])).join(''), get('mode'));
      const channel = get('channel'); fill('channel', (channel ? '' : option(0)([0, 'Off'])) + Array.from({ length: 16 }, (_, i) => option(channel)([i + 1, String(i + 1)])).join(''), channel);
      for (const id of U.CONTROLLERS) fill(id, controlOptions(get(id)), get(id));
      for (const id of ['volume', 'transpose', 'mix']) { const f = U.FIELDS[id], v = get(id), n = $('#ue-r-' + id, el); n.value = v; n.style.setProperty('--filled', Math.max(0, Math.min(1, (v - f.min) / (f.max - f.min))).toFixed(4)); put(id, U.text(id, v)); }
      for (const id of ['low', 'high']) put(id, U.text(id, get(id)));
      for (const id of ['pitchBend', 'programChange']) $('#ue-' + id, el).checked = !!get(id);
      const p = programOf(program), edit = $('[data-do=edit]', el); edit.disabled = !p;
      edit.title = p ? 'Opens this program. Then you go back to the setup.' : 'This program is not in the file.';
      $('[data-do=full]', el).disabled = get('low') === 0 && get('high') === KEYS - 1;
      showWarning(s); drawMap();
    }
    /** what is wrong with the zones, if there is something */
    function showWarning(s) {
      const n = $('#ue-warning', el), button = $('button', n), clash = U.conflicts(s), c = clash.find(x => x.includes(zone)) || clash[0], program = get('program');
      const lost = U.isLocal(s, zone) && program && !isKnown(program);
      const text = c ? `Zones ${c[0] + 1} and ${c[1] + 1} have different programs on channel ${get('channel', c[0])}. The K2000 plays only one program on each channel.`
        : lost ? `Program ${program} is not in this file. The K2000 must have it.` : U.isOn(s, zone) && U.isLocal(s, zone) && !program ? 'This zone has no program.' : '';
      n.hidden = !text; $('span', n).textContent = text; button.hidden = !c; n.classList.toggle('bad', !!c);
      if (c) { const z = c.includes(zone) ? zone : c[1]; button.dataset.zone = z; button.textContent = `Use Channel ${U.freeChannel(s, z)} for Zone ${z + 1}`; }
    }

    // ---------------------------------------------------------------- events
    const effectByte = id => { for (let b = 1; b < 128; b++) if (P.effectID(b) === id) return b; return null; };
    function commitText(n) {
      n.dataset.typing = ''; if (n.value === n.dataset.shown) return;
      const id = n.dataset.f, wrong = t => { host.toast(t, true); render(); }, number = /^\s*\d+\s*$/.test(n.value) ? +n.value : null;
      if (id === 'program') return number === null || number > U.FIELDS.program.max ? wrong('A program has a number from 1 to 999.') : setValue(id, number);
      if (id === 'effect') { const b = number === null ? null : effectByte(number); return b === null ? wrong('There is no effect with this number.') : setValue(id, b); }
      const v = U.parse(id, n.value); if (v === null) return wrong(`"${n.value}" is not ${id === 'low' || id === 'high' ? 'a key from C-1 to G9' : 'a value for ' + label(id)}.`);
      if (id === 'low' || id === 'high') setKey(id, v); else setValue(id, v);
    }
    el.addEventListener('input', e => { const n = e.target; if (n.matches('.pe-val')) n.dataset.typing = '1'; else if (n.type === 'range') setValue(n.dataset.f, +n.value, true); });
    el.addEventListener('change', e => {
      const n = e.target; if (!n.dataset.f || n.type === 'range') return;
      if (n.matches('.pe-val')) commitText(n); else setValue(n.dataset.f, n.type === 'checkbox' ? +n.checked : +n.value);
    });
    nameField.addEventListener('change', () => { if (isOpen()) { host.rename(hash, nameField.value); render(); } });
    el.addEventListener('focusin', e => { if (e.target.matches('.pe-val')) e.target.select(); });
    const onKey = e => {
      const n = e.target, field = n.matches('.pe-val');
      if (n === nameField || field) {
        if (e.key === 'Enter') { e.preventDefault(); n.blur(); return; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); n.value = n === nameField ? setup().name : n.dataset.shown; n.dataset.typing = ''; n.blur(); return; }
      }
      const by = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0; if (!by) return;
      if (field) {
        e.preventDefault(); if (n.dataset.typing === '1') commitText(n);
        const id = n.dataset.f, f = U.FIELDS[id], big = id === 'low' || id === 'high' ? 12 : f.big || 10, v = Math.max(f.min, Math.min(f.max, get(id) + by * (e.shiftKey ? big : 1)));
        if (id === 'low') setKey(id, Math.min(v, get('high')), true); else if (id === 'high') setKey(id, Math.max(v, get('low')), true); else setValue(id, id === 'program' ? Math.max(1, v) : v, true);
        n.dataset.shown = n.value; n.select();
      } else if (n.id === 'ue-map') { e.preventDefault(); select(Math.max(0, Math.min(U.ZONES - 1, zone - by))); }
    };
    el.addEventListener('keydown', onKey); nameField.addEventListener('keydown', onKey);
    el.addEventListener('focusout', () => { gesture++; }); el.addEventListener('pointerup', () => { gesture++; });
    el.addEventListener('click', e => {
      const z = e.target.closest('.pe-item[data-zone]'); if (z) return select(+z.dataset.zone);
      const d = e.target.closest('[data-do]'); if (!d) return;
      if (d.dataset.do === 'edit') return host.editProgram(K.makeHash(get('program'), K.T_PROGRAM));
      if (d.dataset.do === 'full') return apply('Full Keyboard', s => U.setKeys(s, zone, 0, KEYS - 1));
      if (d.dataset.do === 'channel') { const at = +d.dataset.zone; return apply('Change MIDI channel', s => U.set(s, at, 'channel', U.freeChannel(s, at))); }
    });
    el.addEventListener('pointerdown', e => {
      const svg = e.target.closest('#ue-map'); if (!svg || e.button) return;
      e.preventDefault(); gesture++; if (mine(document.activeElement)) document.activeElement.blur(); svg.focus();
      const area = svg.getBoundingClientRect(), position = ev => (ev.clientX - area.left) * KEYS / area.width, keyAt = ev => Math.max(0, Math.min(KEYS - 1, Math.floor(position(ev)))), merge = 'keys#' + gesture;
      const y = e.clientY - area.top, side = e.target.dataset.edge; let move;
      if (y < layout.bottom) select(Math.floor(Math.max(0, y) / ROW));
      const lo = get('low'), hi = get('high');
      if (side) move = ev => {
        const at = Math.round(position(ev));
        apply('Change Keys', s => side === 'low' ? U.set(s, zone, 'low', Math.max(0, Math.min(hi, at))) : U.set(s, zone, 'high', Math.max(lo, Math.min(KEYS - 1, at - 1))), merge);
      };
      else if (y >= layout.bottom && y < layout.bottom + KEYBOARD) {
        const first = keyAt(e); let dragging = false;
        move = ev => { const key = keyAt(ev); if (key !== first && Math.abs(ev.clientX - e.clientX) > 5) dragging = true; if (dragging) apply('Change Keys', s => U.setKeys(s, zone, first, key), merge); };
      } else return;
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); gesture++; };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    });
    new ResizeObserver(() => { if (isOpen()) drawMap(); }).observe(el);

    // ---------------------------------------------------------------- open and close
    function open(h) {
      const s = host.objects().get(h), why = U.whyNotEditable(s);
      if (why) { host.dialog('This setup cannot be edited', `<p><b>${esc(s ? s.name : '')}</b></p><p>${esc(why)}</p><p class="hint">KurzFiler keeps it exactly as it is when you save.</p>`, [{ label: 'OK', primary: true }]); return false; }
      hash = h; zone = Math.max(0, U.zones.findIndex(z => U.isOn(s, z)));
      el.hidden = false; document.body.classList.add('editing', 'setting');
      build(); render(); return true;
    }
    function close() {
      if (!isOpen()) return;
      const n = document.activeElement; if (mine(n)) n.blur();
      hash = null; el.hidden = true; el.innerHTML = ''; document.body.classList.remove('editing', 'setting');
      host.closed();
    }
    const typing = () => { const n = document.activeElement; return isOpen() && mine(n) && (n.dataset.typing === '1' || (n === nameField && n.value !== setup().name)); };
    const commit = () => { const n = document.activeElement; if (typing()) n.blur(); };
    return { open, close, render, isOpen, typing, commit, hash: () => hash, select };
  };
})();
