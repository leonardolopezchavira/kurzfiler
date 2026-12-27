/* KurzFiler for macOS — the bar that connects the program editor to a K2000 through MIDI. GPL v3 or later. */
(function () {
  'use strict';
  const K = window.KRZ, P = window.K2P, X = window.K2X;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'kf-midi';
  const LIKELY = /um-?one/i;      // chosen without a question if it is there

  /** host: { program(): the program in the editor or null, objects(): Map, dialog, toast } */
  window.createLivePanel = function (el, host) {
    const cfg = { out: null, in: null, channel: 1, dev: 0, reselect: true, note: 'C4', repeat: false, accepted: false, saved: null };
    try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { }
    const store = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { } };

    let midi = null, out = null, input = null, session = null, starting = false;
    let state = 'off', detail = '', last = null, missing = [], checked = null, finding = false;
    let places = new Map();         // "type.id" in the file -> the id in the K2000, if it is another one
    let sounding = null, held = false, noteTimer = null, repeatTimer = null;
    const log = [];
    const addLog = t => { log.push(new Date().toLocaleTimeString('en-GB') + '  ' + t); if (log.length > 400) log.shift(); };
    const isOn = () => !!session;

    // ---------------------------------------------------------------- MIDI ports
    const ports = map => [...map.values()].filter(p => p.state !== 'disconnected');
    async function access() {
      if (midi) return midi;
      if (!navigator.requestMIDIAccess) throw new Error('This browser cannot use MIDI. Use the KurzFiler application or Google Chrome.');
      try { midi = await navigator.requestMIDIAccess({ sysex: true }); }
      catch (e) { throw new Error('KurzFiler cannot use MIDI: ' + e.message); }
      midi.addEventListener('statechange', e => {
        if (session && e.port.state === 'disconnected' && (e.port.id === out.id || e.port.id === input.id)) { stop(); state = 'stopped'; detail = 'The MIDI interface was disconnected.'; render(); }
      });
      return midi;
    }
    /** the port of the settings, or the only one that is likely; null if the user must choose */
    function pick(map, wanted) {
      const all = ports(map), um = all.filter(p => LIKELY.test(p.name));
      return all.find(p => p.name === wanted) || (um.length === 1 ? um[0] : all.length === 1 ? all[0] : null);
    }

    // ---------------------------------------------------------------- start and stop
    async function toggle() {
      if (session) return stop();
      if (starting) return;
      starting = true;
      try { await start(); } catch (e) { state = 'stopped'; detail = e.message; } finally { starting = false; render(); }
    }
    async function start() {
      if (!host.program()) return;
      if (!cfg.accepted) {
        const r = await host.dialog('Hear Changes on the K2000', `<p>KurzFiler copies the program that you edit to a free program number in your K2000, from 999 down. Each change goes to that copy, so you can play it while you edit.</p>
          <p>Your other programs are not changed. The copy stays in the K2000 when you stop.</p>
          <p><b>Before the first time, save the memory of your K2000 to a disk.</b></p>
          <p class="hint">On the K2000, go to Program mode and stay out of its program editor. The samples and keymaps of the program must already be loaded there.</p>`,
          [{ label: 'Cancel', cancel: true }, { label: 'Start', primary: true }]);
        if (!r) return;
        cfg.accepted = true; store();
      }
      await access();
      if (!ports(midi.outputs).length || !ports(midi.inputs).length) throw new Error('No MIDI interface was found. Connect it, and then start again.');
      out = pick(midi.outputs, cfg.out); input = pick(midi.inputs, cfg.in);
      if (!out || !input) { if (!await settings()) return; out = pick(midi.outputs, cfg.out); input = pick(midi.inputs, cfg.in); if (!out || !input) return; }
      await Promise.all([out.open(), input.open()]);
      if (!host.program()) return; // the editor was closed in the meantime
      addLog('Start: out "' + out.name + '", in "' + input.name + '", channel ' + cfg.channel + ', SysEx ID ' + cfg.dev + (cfg.reselect ? ', selects again after each change' : ''));
      const s = session = new X.Session({
        send: b => out.send(b), dev: cfg.dev, channel: cfg.channel - 1, reselect: cfg.reselect, saved: cfg.saved, log: addLog,
        status: (st, d) => { state = st; detail = d || ''; if (st === 'stopped' && session === s) { session = null; release(); } render(); },
        sent: () => { if (cfg.repeat) { clearTimeout(repeatTimer); repeatTimer = setTimeout(playAgain, 250); } },
        store: v => { cfg.saved = v; store(); }
      });
      input.onmidimessage = e => { if (e.data[0] === 0xf0) s.receive(e.data); };
      last = null; checked = null; missing = []; places = new Map(); state = 'searching'; detail = '';
      follow();
    }
    function stop() {
      if (!session) return;
      const slot = session.slot, kept = session.have;
      session.stop(); session = null; release();
      state = 'off'; detail = kept ? 'The copy is still in the K2000 as program ' + slot + '.' : ''; missing = [];
      addLog('Stopped');
      render();
    }
    function release() { noteOff(); held = false; if (input) input.onmidimessage = null; }

    /** called after each change of the document: sends the program of the editor if it is a new one */
    function follow() {
      const p = host.program();
      el.hidden = !p;
      if (!p) { if (held) { noteOff(); held = false; } last = null; render(); return; }
      if (p === last) return;
      last = p;
      if (session) send(p);
      render();
    }

    // ---------------------------------------------------------------- objects that the program needs
    /** [[type, id, kind, name in this file or null], ...] */
    function needs(p) {
      const need = new Map(), [k1, stereo, k2] = P.LAYER_FIELDS.keymap;
      const add = (type, id, kind, hash) => { if (id) { const o = host.objects().get(hash); need.set(type + '.' + id, [type, id, kind, o ? X.asciiName(o.name) : null]); } };
      for (let l = 0; l < p.numLayers(); l++) {
        if (!P.usesKeymap(P.get(p, l, P.ALGORITHM))) continue;
        for (const fd of P.get(p, l, stereo) ? [k1, k2] : [k1]) { const id = P.get(p, l, fd); add(X.TYPE.KEYMAP, id, 'Keymap', K.makeHash(id, K.T_KEYMAP)); }
      }
      const b = P.get(p, P.PROGRAM, P.PROGRAM_FIELDS.effect[0]);
      if (b) add(X.TYPE.EFFECT, P.effectID(b), 'Effect', P.effectHash(b));
      return [...need.values()];
    }
    /**
     * Finds the objects of the file in the K2000. A file can be loaded into another bank than its own, for example
     * keymap 200 as 300, so an object of the file is also looked for by its name at the same place in the other banks.
     */
    async function find(list, s) {
      const found = new Map(), problems = []; let bank = null;
      for (const [type, id, kind, name] of list) {
        const here = await s.describe(type, id), is = i => i.size > 0 && i.name.trimEnd() === name;
        if (name === null) { if (!here.size) problems.push(`${kind} ${id} is not in the K2000.`); continue; }
        if (is(here)) continue;
        const banks = [2, 3, 4, 5, 6, 7, 8, 9, 1, 0]; if (bank !== null) banks.unshift(bank);
        let at = null;
        for (const b of banks) {
          const other = b * 100 + id % 100; if (!other || other === id) continue;
          const i = await s.describe(type, other);
          if (is(i) && i.inRam) { at = other; bank = b; break; }
        }
        if (at !== null) found.set(type + '.' + id, at);
        else problems.push(here.size ? `${kind} ${id} is "${here.name.trimEnd()}" in the K2000, but "${name}" in this file.` : `${kind} ${id} (${name}) is not in the K2000.`);
      }
      return { found, problems };
    }
    /** the program with the numbers that its keymaps and effect have in the K2000; the file is not changed */
    function moved(p) {
      if (!places.size) return p;
      const [k1, , k2] = P.LAYER_FIELDS.keymap, fx = P.PROGRAM_FIELDS.effect[0];
      const put = (l, fd, id, value) => { if (id !== undefined && value !== undefined) p = P.set(p, l, fd, value); };
      for (let l = 0; l < p.numLayers(); l++) for (const fd of [k1, k2]) { const to = places.get(X.TYPE.KEYMAP + '.' + P.get(p, l, fd)); put(l, fd, to, to); }
      const to = places.get(X.TYPE.EFFECT + '.' + P.effectID(P.get(p, P.PROGRAM, fx)));
      if (to !== undefined) { let raw; for (let b = 1; b < 128; b++) if (P.effectID(b) === to) { raw = b; break; } put(P.PROGRAM, fx, to, raw); }
      return p;
    }
    /** finds what the program needs, if that is not known yet, and then sends the program */
    async function send(p) {
      const s = session, list = needs(p), key = JSON.stringify(list);
      if (key !== checked) {
        checked = key; finding = true;
        let r; try { r = await find(list, s); } catch (e) { if (session === s && checked === key) { finding = false; stop(); state = 'stopped'; detail = e.message; render(); } return; }
        if (session !== s || checked !== key) return; // stopped, or a newer program needs other objects
        finding = false; places = r.found; missing = r.problems;
        if (!last) return;
        p = last; render();
      } else if (finding) return; // the newest program is sent when the objects are found
      let data; try { data = X.programBytes(moved(p)); } catch (e) { stop(); state = 'stopped'; detail = e.message; render(); return; }
      s.follow(p.name, data);
    }

    // ---------------------------------------------------------------- notes
    function noteNumber() { try { const n = K.parseNote(cfg.note); return n >= 0 && n <= 127 ? n : 60; } catch (e) { return 60; } }
    function noteOff() {
      clearTimeout(noteTimer); clearTimeout(repeatTimer);
      if (sounding) { try { sounding.port.send([0x80 | sounding.channel, sounding.note, 64]); } catch (e) { } sounding = null; }
    }
    function noteOn() {
      noteOff();
      sounding = { port: out, channel: cfg.channel - 1, note: noteNumber() };
      out.send([0x90 | sounding.channel, sounding.note, 100]);
    }
    function playAgain() { if (!session) return; noteOn(); if (!held) noteTimer = setTimeout(noteOff, 800); }
    function hold() { if (!session) return; held = !held; if (held) noteOn(); else noteOff(); render(); }

    // ---------------------------------------------------------------- settings
    async function settings() {
      try { await access(); } catch (e) { state = 'stopped'; detail = e.message; render(); return false; }
      const list = (map, name, now) => { const all = ports(map), p = pick(map, now); return `<select class="tf" id="${name}">${p ? '' : '<option value="">Choose…</option>'}${all.map(x => `<option ${x === p ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`; };
      const r = await host.dialog('MIDI Settings', `
        <div class="field"><label>MIDI output<small>to MIDI In of the K2000</small></label>${list(midi.outputs, 'lv-out', cfg.out)}</div>
        <div class="field"><label>MIDI input<small>from MIDI Out of the K2000</small></label>${list(midi.inputs, 'lv-in', cfg.in)}</div>
        <div class="field"><label>MIDI channel<small>the current channel in Program mode</small></label><select class="tf" id="lv-ch">${Array.from({ length: 16 }, (_, i) => `<option ${i + 1 === cfg.channel ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></div>
        <div class="field"><label>SysEx ID<small>SysExID on the MIDI RECV page</small></label><input class="tf" id="lv-dev" type="number" min="0" max="127" value="${cfg.dev}"></div>
        <label class="lv-check"><input type="checkbox" id="lv-sel" ${cfg.reselect ? 'checked' : ''}><span>Select the program again after each change<small>If you hear changes without this, turn it off.</small></span></label>
        <details class="lv-log"><summary>MIDI log</summary><textarea readonly rows="9" aria-label="MIDI log">${esc(log.join('\n') || 'Nothing was sent yet.')}</textarea></details>`,
        [{ label: 'Cancel', cancel: true }, { label: 'OK', primary: true, collect: b => ({ out: $('#lv-out', b).value, in: $('#lv-in', b).value, channel: +$('#lv-ch', b).value, dev: +$('#lv-dev', b).value, reselect: $('#lv-sel', b).checked }) }]);
      if (!r) return false;
      if (!(Number.isInteger(r.dev) && r.dev >= 0 && r.dev <= 127)) { host.toast('The SysEx ID must be 0 to 127.', true); return false; }
      const changed = Object.keys(r).some(k => r[k] !== cfg[k]);
      Object.assign(cfg, r); store();
      if (changed && session) { stop(); await toggle(); }
      return true;
    }

    // ---------------------------------------------------------------- the bar
    function otherBank() {
      if (!places.size) return '';
      const banks = new Set([...places.values()].map(id => Math.floor(id / 100)));
      return banks.size === 1 ? `. It uses the objects that are loaded in bank ${[...banks][0] * 100}.` : '. It uses objects that are loaded in other banks.';
    }
    function statusText() {
      const n = session && session.slot;
      switch (state) {
        case 'searching': return 'Looking for a free program number and the keymaps in the K2000…';
        case 'sending': case 'ready': return n ? `Program ${n} in the K2000, channel ${cfg.channel}` + otherBank() : 'Connecting…';
        case 'blocked': return 'The K2000 has this program open in its own editor. Push EXIT there until you see Program mode.';
        case 'stopped': return detail;
      }
      return detail || 'Play the program on your K2000 while you edit it.';
    }
    el.innerHTML = `<button class="btn small" type="button" data-cmd="live" id="lv-main"></button><i class="lv-dot"></i><span id="lv-text" role="status"></span><span id="lv-missing"></span><span class="tb-flex"></span>
      <button class="btn small" type="button" id="lv-hold"></button><input type="text" class="pe-val" id="lv-note" aria-label="Note" spellcheck="false" autocomplete="off">
      <label class="lv-repeat"><input type="checkbox" id="lv-repeat"> Play after each change</label><button class="btn small" type="button" data-cmd="midiSettings">MIDI Settings…</button>`;
    function render() {
      const on = isOn();
      el.dataset.state = on ? state : state === 'stopped' ? 'stopped' : 'off';
      $('#lv-main', el).textContent = on ? 'Stop' : 'Hear on K2000';
      $('#lv-main', el).classList.toggle('primary', !on);
      const t = $('#lv-text', el), text = statusText(); if (t.textContent !== text) { t.textContent = text; t.title = text; }
      const m = $('#lv-missing', el); m.hidden = !missing.length;
      m.innerHTML = missing.length ? `<button class="btn small" type="button" id="lv-why">${missing.length === 1 ? '1 object does' : missing.length + ' objects do'} not match…</button>` : '';
      const h = $('#lv-hold', el); h.textContent = held ? '■ Stop Note' : '▶ Hold Note'; h.disabled = !on;
      if (document.activeElement !== $('#lv-note', el)) $('#lv-note', el).value = cfg.note;
      $('#lv-repeat', el).checked = cfg.repeat;
    }
    async function explain() {
      const r = await host.dialog('Objects That Do Not Match', `<p>The program plays objects that are different or missing in the K2000, so it can sound wrong or be silent there:</p><ul>${missing.map(x => '<li>' + esc(x) + '</li>').join('')}</ul>
        <p class="hint">Load this file into the K2000 one time, into any bank. Then check again.</p>`, [{ label: 'Close', cancel: true }, { label: 'Check Again', primary: true }]);
      if (r && session && last) { checked = null; send(last); }
    }
    el.addEventListener('click', e => { if (e.target.id === 'lv-hold') hold(); else if (e.target.id === 'lv-why') explain(); });
    el.addEventListener('change', e => {
      if (e.target.id === 'lv-repeat') { cfg.repeat = e.target.checked; store(); }
      if (e.target.id === 'lv-note') {
        try { const n = K.parseNote(e.target.value); if (!(n >= 0 && n <= 127)) throw 0; cfg.note = K.noteName(n); store(); if (held) noteOn(); }
        catch (x) { host.toast('"' + e.target.value + '" is not a note.', true); }
        e.target.value = cfg.note;
      }
    });
    el.addEventListener('keydown', e => {
      if (e.target.id !== 'lv-note') return;
      if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.target.value = cfg.note; e.target.blur(); }
    });
    window.addEventListener('pagehide', () => { if (session) stop(); });

    return { follow, toggle, settings, isOn, render, log: () => log.slice() };
  };
})();
