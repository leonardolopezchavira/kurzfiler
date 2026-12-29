/* KurzFiler for macOS — the bar that plays the program or keymap of the editor, on a K2000 through MIDI or with the sound engine. GPL v3 or later. */
(function () {
  'use strict';
  const K = window.KRZ, P = window.K2P, M = window.K2M, U = window.K2U, X = window.K2X, O = window.K2O, F = window.KFP;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KEY = 'kf-midi';
  const LIKELY = /um-?one/i;      // chosen without a question if it is there

  /** host: { program(): the program in the editor (or the one that plays the keymap in the keymap editor) or null, keymap(): the keymap in the keymap editor or null, setup(): the setup in the setup editor or null,
   *   note(): { lo, hi, velocity } of its selected keys or null, changed(hash): true if the user made or changed this object, original(hash): the object before that, waits(): true while nothing must be sent, objects(): Map, dialog, toast, openPrograms(list), openFile(), saveFile(program, related), savedToSynth(), opened(), sync(), label(): the name of a program from the library or from the list of objects that plays, or '', quiet(): true if the user only moves through the library or the list, so that no question must open, engine: the sound engine (engine-player.js) or null } */
  window.createLivePanel = function (el, host) {
    const cfg = { out: null, in: null, channel: 1, dev: 0, reselect: true, note: 'C4', repeat: false, selectNote: false, accepted: false, saved: null, savedKeymap: null };
    try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { }
    const store = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { } };

    let midi = null, out = null, input = null, session = null, starting = false;
    let state = 'off', detail = '', last = null, missing = [], lacks = [], checked = null, finding = false;
    let places = new Map();         // "type.id" in the file -> the id in the K2000, if it is another one
    const sentTo = new Map();       // "type.id" in the file -> { id, name } of the object that KurzFiler made of it in the K2000
    const heard = new Map();        // "type.id" in the file and id in the K2000 -> false if the sound is not there any more
    const sentSounds = new Map();   // hash of a sample -> [[version of the file, id in the K2000], …]
    const declined = new Set();     // the same keys, of objects that the user did not want to send
    let edited = null, lastKeymap, lastSamples = '';  // hash of the keymap of the keymap editor, which has a copy of its own in the K2000
    let placed = new Map();         // sample of the file -> its number in the K2000, for the time of one connection
    let sounding = null, held = false, noteTimer = null, repeatTimer = null;
    let busy = '';                  // what is going on with the K2000 besides the live connection
    let origins = new Map();        // hash of a program in this document -> what the K2000 has: { id, name, inRam, data }
    let setups = new Map();         // hash of a setup in this document -> what the K2000 has, if KurzFiler read it or saved it there: { id, name, data, read }
    let names = new Map();          // "type.id" -> name of a keymap or effect in the K2000 that this document uses
    const log = [];
    const addLog = t => { log.push(new Date().toLocaleTimeString('en-GB') + '  ' + t); if (log.length > 400) log.shift(); };
    const E = host.engine || null;
    let here = false;               // the sound engine plays, not the K2000
    let wanted = null, loading = false;   // for the sound engine: the program to load next, and if one loads now
    const isOn = () => !!session || here, where = () => here ? 'here' : session ? 'synth' : null;

    // ---------------------------------------------------------------- MIDI ports
    const ports = map => [...map.values()].filter(p => p.state !== 'disconnected');
    async function access() {
      if (midi) return midi;
      if (!navigator.requestMIDIAccess) throw new Error('This browser cannot use MIDI. Use the KurzFiler application or Google Chrome.');
      try { midi = await navigator.requestMIDIAccess({ sysex: true }); }
      catch (e) { throw new Error('KurzFiler cannot use MIDI: ' + e.message); }
      midi.addEventListener('statechange', e => {
        if (here) listen();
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
    /** starts to play on the K2000 ('synth') or with the sound engine ('here'), or stops if it plays there */
    async function toggle(to) {
      const was = where(); if (was) stop();
      if ((was && (!to || was === to)) || starting || busy) return;
      starting = true;
      try { await (to === 'here' ? startHere() : start()); } catch (e) { state = 'stopped'; detail = e.message; } finally { starting = false; render(); }
    }
    async function start() {
      if (!host.program()) return;
      if (!cfg.accepted) {
        const r = await host.dialog('Hear Changes on the K2000', `<p>KurzFiler copies the program that you edit to a free program number in your K2000. It does not use a number that has a program, also not a built-in one. Each change goes to that copy, so you can play it while you edit.</p>
          <p>Your other programs are not changed. The copy stays in the K2000 when you stop.</p>
          <p><b>Before the first time, save the memory of your K2000 to a disk.</b></p>
          <p class="hint">On the K2000, go to Program mode and stay out of its program editor. If your K2000 does not have the keymaps, samples and effect of the program, KurzFiler can send them.</p>`,
          [{ label: 'Cancel', cancel: true }, { label: 'Start', primary: true }]);
        if (!r) return;
        cfg.accepted = true; store();
      }
      if (!await connect() || !host.program()) return; // the editor was closed in the meantime
      addLog('Start: out "' + out.name + '", in "' + input.name + '", channel ' + cfg.channel + ', SysEx ID ' + cfg.dev + (cfg.reselect ? ', selects again after each change' : ''));
      const s = session = newSession({
        status: (st, d) => { state = st; detail = d || ''; if (st === 'stopped' && session === s) { session = null; release(); } render(); },
        sent: () => { if (host.label() ? cfg.selectNote || !host.quiet() : cfg.repeat) { clearTimeout(repeatTimer); repeatTimer = setTimeout(playAgain, 250); } }
      });
      last = null; lastKeymap = null; edited = null; placed = new Map(); checked = null; missing = []; lacks = []; declined.clear(); heard.clear(); places = new Map(); state = 'searching'; detail = '';
      follow();
    }
    // ---------------------------------------------------------------- the sound engine
    const keyboards = new Map();    // the MIDI inputs that play the sound engine: id -> port
    /** The notes, wheels and pedals of all MIDI inputs go to the sound engine, from each channel. A program change does not, because the bar selects the program. */
    const fromKeyboard = e => {
      const [status, a, b = 0] = e.data, type = status & 0xf0; if (!here || status < 0x80 || type === 0xc0 || type === 0xf0 || (type === 0xb0 && (a === 0 || a === 32))) return;
      E.send(type === 0xd0 ? [type, a] : [type, a, b]);
    };
    async function listen() {
      try { await access(); } catch (e) { addLog(e.message); return; }
      if (!here) return;
      const now = ports(midi.inputs); for (const [id, p] of keyboards) if (!now.includes(p)) { p.removeEventListener('midimessage', fromKeyboard); keyboards.delete(id); }
      await Promise.all(now.filter(p => !keyboards.has(p.id)).map(async p => {
        keyboards.set(p.id, p); p.addEventListener('midimessage', fromKeyboard);
        try { await p.open(); } catch (e) { p.removeEventListener('midimessage', fromKeyboard); keyboards.delete(p.id); addLog(`"${p.name}" is not available: ${e.message}`); }
      }));
      if (here) render(); else deaf();
    }
    function deaf() { for (const p of keyboards.values()) p.removeEventListener('midimessage', fromKeyboard); keyboards.clear(); }
    const listening = () => { const l = [...keyboards.values()]; return !l.length ? '' : ' · MIDI from ' + (l.length < 3 ? l.map(p => p.name).join(' and ') : l.length + ' inputs'); };
    /** the object that the bar plays: a program, or for the sound engine also a setup */
    const current = () => host.program() || (E && !session && host.setup ? host.setup() : null);
    const usesOf = o => o instanceof K.KSetup ? [...U.programs(o).map(id => K.makeHash(id, K.T_PROGRAM)), ...(U.get(o, U.ALL, 'effect') ? [P.effectHash(U.get(o, U.ALL, 'effect'))] : [])] : P.whyNotEditable(o) ? o.dependants() : needs(o).map(n => hashOf(n[0], n[1]));
    async function startHere() {
      if (!current()) return;
      state = 'searching'; if (!await startEngine(false)) { state = 'off'; detail = ''; return; }
      if (!current()) { state = 'off'; detail = ''; return; }
      here = true; last = null; lastKeymap = null; edited = null; missing = []; lacks = []; wanted = null; state = 'sending'; detail = '';
      follow(); listen();
    }
    /** starts the engine, and asks for the folder with the ROM files if that is necessary; false after Cancel */
    async function startEngine(select) {
      const say = t => { detail = t; render(); };
      for (let r = await E.start(select, say); ; r = await E.start(true, say)) {
        if (r && !r.missing.length) return true;
        say('The sound engine needs the ROM files of a K2000.');
        if (!await askForFolder(r)) return false;
      }
    }
    const askForFolder = r => host.dialog('Sound Engine', `<p>The sound engine of KurzFiler plays programs, keymaps and setups on this ${F.computer}, without a K2000. It is the engine of K2000 Reborn, and it operates as a K2000 with 64 MB of sample memory.</p>
      ${r ? `<p class="ks-error">The folder does not have these ROM files:</p>${list(r.missing)}` : `<p>It operates only with these ROM files of a K2000. You can use the folder that you use for K2000 Reborn.</p>${list(E.needed)}`}
      <p class="hint">These are the usual names. A file with a different name also operates. KurzFiler only reads the files. It does not come with ROM files.</p>`, [{ label: 'Cancel', cancel: true }, { label: 'Select Folder…', primary: true }]);
    /** the user selects the ROM files again */
    async function engineSettings() {
      if (starting || !await askForFolder(null)) return;
      if (here) stop();
      starting = true; state = 'searching';
      try { if (await startEngine(true)) host.toast('The sound engine is ready'); state = 'off'; detail = ''; } catch (e) { state = 'stopped'; detail = e.message; } finally { starting = false; render(); }
    }
    if (E) E.onFail(e => { if (here) { stop(); state = 'stopped'; detail = e.message; render(); } });
    /** loads the newest program. A change that comes while the engine loads waits, and only the last one goes. */
    async function sendHere(p) {
      wanted = p; if (loading) return; loading = true;
      try {
        while (here && wanted) {
          const q = wanted; wanted = null; state = 'sending'; render();
          const problems = await E.load(q, host.objects(), usesOf);
          if (!here) return;
          if (!wanted) { missing = problems; state = 'ready'; render(); if (host.label() ? cfg.selectNote || !host.quiet() : cfg.repeat) { clearTimeout(repeatTimer); repeatTimer = setTimeout(playAgain, 60); } }
        }
      } catch (e) { if (here) { stop(); state = 'stopped'; detail = e.message; render(); } }
      finally { loading = false; if (here && wanted) sendHere(wanted); }
    }
    /** opens the ports; false if the user did not choose them */
    async function connect() {
      await access();
      if (!ports(midi.outputs).length || !ports(midi.inputs).length) throw new Error('No MIDI interface was found. Connect it, and then start again.' + (F.windows ? ' In Windows, only one program at a time can use a MIDI interface. If a different program uses it, close that program. Then close KurzFiler and open it again.' : ''));
      out = pick(midi.outputs, cfg.out); input = pick(midi.inputs, cfg.in);
      if (!out || !input) { if (!await settings()) return false; out = pick(midi.outputs, cfg.out); input = pick(midi.inputs, cfg.in); if (!out || !input) return false; }
      await Promise.all([out.open(), input.open()]);
      return true;
    }
    function newSession(more) {
      // a program that is open here as an original must not be used as the copy
      const mine = cfg.saved && [...origins.values()].some(o => o.id === cfg.saved.id);
      const s = new X.Session(Object.assign({
        send: b => out.send(b), dev: cfg.dev, channel: cfg.channel - 1, reselect: cfg.reselect, saved: mine ? null : cfg.saved, savedKeymap: cfg.savedKeymap, log: addLog,
        status() { }, store: v => { cfg.saved = v; store(); }, storeKeymap: v => { cfg.savedKeymap = v; store(); }
      }, more));
      input.onmidimessage = e => { if (e.data[0] === 0xf0) s.receive(e.data); };
      return s;
    }
    /** runs a job with the live connection, or with one that lasts only for this job */
    async function withSession(text, fn) {
      if (busy || starting) return;
      busy = text; render(); host.sync();
      let s = session;
      try {
        if (!s) { if (!await connect()) return; addLog('Start: out "' + out.name + '", in "' + input.name + '", SysEx ID ' + cfg.dev); s = newSession(); }
        return await fn(s);
      } finally {
        if (s && s !== session) { s.stop(); if (!session && input) input.onmidimessage = null; }
        busy = ''; render(); host.sync();
      }
    }
    const message = e => e.message === 'stopped' ? 'The connection to the K2000 stopped.' : e.message;

    // ---------------------------------------------------------------- programs that are in the K2000
    const FIRST_BANK = 2, LAST_BANK = 9;
    const layersOf = i => Math.max(1, Math.round((i.size - 48) / 224));
    /** shows the programs in 200 to 999 or the setups, and gives the chosen ones to the host */
    async function openFromSynth() {
      let got = null;
      try {
        got = await withSession('Reading from the K2000…', async s => {
          const c = await choose(s); if (!c || !c.ids.length) return null;
          if (c.what === 'setups') return progress('Reading from the K2000', (show, wanted) => readSetups(c.ids, c.all, s, show, wanted));
          const list = [];
          for (const id of c.ids) {
            busy = `Reading program ${id} (${list.length + 1} of ${c.ids.length})…`; render(); if (!host.program()) host.toast(busy);
            list.push(await readProgram(id, s));
          }
          return { programs: list, setups: [], effects: [], left: [] };
        });
      } catch (e) { addLog(message(e)); return host.dialog('Could not read from the K2000', `<p>${esc(message(e))}</p>`, [{ label: 'OK', primary: true }]); }
      if (!got || !await host.openPrograms([...got.programs.map(c => c.program), ...got.setups.map(c => c.setup), ...got.effects])) return;
      if (session && got.programs.some(c => c.origin.id === session.slot)) stop(); // this copy is an original now
      origins = new Map(got.programs.map(c => [c.program.hash, c.origin])); names = new Map(got.programs.flatMap(c => c.objects)); setups = new Map(got.setups.map(c => [c.setup.hash, c.origin]));
      host.opened();
      if (got.left.length) await host.dialog('Some objects were not read', `<p>The setups are open, but the file does not have these objects:</p>${list(got.left)}`, [{ label: 'OK', primary: true }]);
    }
    /** { program, origin, objects: the names of the keymaps and the effect that it uses there } */
    async function readProgram(id, s) {
      const r = await s.loadProgram(id), p = new K.KProgram(K.makeHash(id, K.T_PROGRAM), r.name, null);
      p.segs = r.segs;
      if (!X.same(X.programBytes(p), r.data)) { addLog('Program ' + id + ' cannot be written back the same'); throw new Error('Program ' + id + ' has data that KurzFiler does not know, so it was not opened.'); }
      const objects = [];
      if (!P.whyNotEditable(p)) for (const [type, n] of needs(p, new Map())) { const i = await s.describe(type, n); if (i.size) objects.push([type + '.' + n, i.name.trimEnd()]); }
      return { program: p, origin: { id, name: r.name, inRam: r.inRam, data: r.data }, objects };
    }
    /** reads setups; with all, also their programs and effects from the memory. left: what could not be read. null after Cancel. */
    async function readSetups(ids, all, s, show, wanted) {
      const got = { programs: [], setups: [], effects: [], left: [] }, programs = new Set(), effects = new Set();
      for (const id of ids) {
        if (!wanted()) return null;
        show(`Reading setup ${id} (${got.setups.length + 1} of ${ids.length})…`, got.setups.length / ids.length);
        const o = await s.loadObject(X.TYPE.SETUP, id, true); if (!o) throw new Error('Setup ' + id + ' is not in the K2000 any more.');
        const u = new K.KSetup(K.makeHash(id, K.T_SETUP), o.name, o.data);
        got.setups.push({ setup: u, origin: { id, name: o.name, data: o.data, read: true } });
        if (u.problem) continue;
        for (const h of u.dependants()) programs.add(K.hashID(h));
        const b = U.get(u, U.ALL, 'effect'); if (b) effects.add(b);
      }
      if (!all) return wanted() ? got : null;
      const list = [...programs].sort((a, b) => a - b);
      for (const [n, id] of list.entries()) {
        if (!wanted()) return null;
        show(`Reading program ${id} (${n + 1} of ${list.length})…`, n / list.length);
        const i = await s.describe(X.TYPE.PROGRAM, id); if (i.size && !i.inRam) continue;
        if (!i.size) { got.left.push(`Program ${id} is not in the K2000.`); continue; }
        try { got.programs.push(await readProgram(id, s)); } catch (e) { if (s.stopped) throw e; addLog(message(e)); got.left.push(message(e)); }
      }
      for (const b of effects) {
        if (!wanted()) return null;
        const id = P.effectID(b); show(`Reading effect ${id}…`);
        const o = await s.loadObject(X.TYPE.EFFECT, id); if (o && o.inRam) got.effects.push(O.effect(P.effectHash(b), o.name, o.data)); else if (!o) got.left.push(`Effect ${id} is not in the K2000.`);
      }
      return wanted() ? got : null;
    }
    /** the list of programs or setups; it fills while the banks are read. Returns { what, ids, all: true to read the programs of the setups too }. */
    async function choose(s) {
      const lists = { programs: [], setups: [] }, started = {}, status = {}; let gone = false, what = 'programs';
      const answer = host.dialog('Open from K2000', `<div class="ks-what"><label><input type="radio" name="ks-what" value="programs" checked> Programs</label><label><input type="radio" name="ks-what" value="setups"> Setups</label><span class="tb-flex"></span><button class="btn small" type="button" id="ks-all">Select All</button></div>
        <input class="tf" type="search" id="ks-find" placeholder="Search by name or number" spellcheck="false" autocomplete="off" aria-label="Search">
        <select multiple size="16" id="ks-list" aria-label="Objects in the K2000"></select><p class="hint" id="ks-state" role="status"></p>
        <label class="lv-check" id="ks-with" hidden><input type="checkbox" id="ks-programs" checked><span>Also read the programs and effects of these setups<small>Only those in the memory of the K2000. The built-in ones are always there.</small></span></label>
        <p class="hint">Hold ${F.keys('⌘')} to choose more than one. They open as a new document. Nothing changes in the K2000.</p>`,
        [{ label: 'Cancel', cancel: true }, { label: 'Open', primary: true, collect: b => ({ what, ids: [...$('#ks-list', b).selectedOptions].map(o => +o.value), all: $('#ks-programs', b).checked }) }], (b, d) => {
          const list = $('#ks-list', b), find = $('#ks-find', b), open = $('#dlg-buttons .primary', d), text = $('#ks-state', b);
          const sync = () => { open.disabled = !list.selectedOptions.length; $('#ks-all', b).disabled = !list.options.length; };
          const note = i => {
            if (what === 'setups') return i.inRam ? '' : '\u00a0\u00a0built in';
            const n = layersOf(i), copy = cfg.saved && cfg.saved.id === i.id && cfg.saved.name === i.name;
            return `\u00a0\u00a0${n} layer${n === 1 ? '' : 's'}${copy ? ' · copy made by KurzFiler' : i.inRam ? '' : ' · built in'}`;
          };
          const show = () => {
            const q = find.value.trim().toLowerCase(), was = new Set([...list.selectedOptions].map(o => o.value)), top = list.scrollTop, banks = new Map();
            for (const i of lists[what]) if (!q || i.name.toLowerCase().includes(q) || String(i.id).startsWith(q)) { const k = Math.floor(i.id / 100) * 100; banks.set(k, (banks.get(k) || []).concat(i)); }
            list.innerHTML = [...banks].map(([k, l]) => `<optgroup label="${k || 1} to ${k + 99}">${l.map(i => `<option value="${i.id}">${i.id}  ${esc(i.name.padEnd(16)).replace(/ /g, '\u00a0')}${note(i)}</option>`).join('')}</optgroup>`).join('');
            for (const o of list.options) o.selected = was.has(o.value);
            list.scrollTop = top; sync();
            const [t, bad] = status[what] || ['', false]; text.textContent = t; text.classList.toggle('ks-error', bad);
          };
          /** reads the numbers and names of one kind, one time */
          const read = async kind => {
            if (started[kind]) return; started[kind] = true;
            const all = lists[kind], isSetups = kind === 'setups', say = (t, bad) => { status[kind] = [t, !!bad]; if (kind === what) show(); };
            try {
              for (let bank = isSetups ? 0 : FIRST_BANK; bank <= LAST_BANK && !gone; bank++) {
                say(`Reading ${bank * 100 || 1} to ${bank * 100 + 99}…`);
                const more = await s.list(isSetups ? X.TYPE.SETUP : X.TYPE.PROGRAM, bank); if (gone) return;
                all.push(...more);
              }
              if (gone) return;
              const own = all.filter(i => i.inRam).length;
              say(isSetups ? `${all.length} setups: ${own} in the memory and ${all.length - own} built in.` : all.length ? all.length + ' programs in 200 to 999.' : 'The K2000 has no programs in 200 to 999.');
            } catch (e) { if (!gone) say(message(e), true); }
          };
          for (const n of b.querySelectorAll('input[name=ks-what]')) n.addEventListener('change', () => { what = n.value; list.innerHTML = ''; $('#ks-with', b).hidden = what !== 'setups'; show(); read(what); });
          $('#ks-all', b).addEventListener('click', () => { for (const o of list.options) o.selected = true; sync(); list.focus(); });
          find.addEventListener('input', show); list.addEventListener('change', sync);
          list.addEventListener('dblclick', e => { if (e.target.tagName === 'OPTION') open.click(); });
          list.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!open.disabled) open.click(); } });
          sync(); read(what);
        });
      const r = await answer; gone = true;
      return r && Array.isArray(r.ids) ? r : null;
    }
    /** asks where the program of the editor must go, and saves it there; true if it was saved */
    async function saveToSynth(p) {
      p = p || host.program(); if (!p) return false;
      const known = origins, origin = known.get(p.hash);
      try {
        return !!await withSession('Looking for a free program number…', async s => {
          const list = needs(p); let r = await find(list, s), data = X.programBytes(moved(p, r.found)); const free = await s.firstFree(Math.max(200, origin ? origin.id : 200)) || await s.firstFree(200);
          const banks = new Map(), bankOf = b => { if (!banks.has(b)) banks.set(b, s.list(X.TYPE.PROGRAM, b)); return banks.get(b); };
          if (free === null && !origin) throw new Error('The K2000 has no free program number from 200 to 999.');
          // the program may have been deleted in the K2000 since it was read
          const gone = !!origin && !(await bankOf(Math.floor(origin.id / 100))).some(i => i.id === origin.id);
          const radio = (v, on, label, note) => `<label class="radio"><input type="radio" name="ks-to" value="${v}" ${on ? 'checked' : ''}><span><b>${label}</b><small>${note}</small></span></label>`;
          const replace = origin && origin.inRam && !gone;
          const to = await host.dialog(known.size ? 'Save Program' : 'Save to K2000', `<p>Where do you want to save <b>${esc(p.name)}</b>?</p>
            ${free === null ? '' : radio('new', true, `To a new program number <input class="tf" type="number" id="ks-id" min="200" max="999" value="${free}" aria-label="Program number">`, `<span id="ks-free" role="status">Program ${free} is free.</span> ` + (gone ? `Program ${origin.id}, where this program was, is not in the K2000 any more.` : origin ? `Program ${origin.id} stays as it is.` : 'Your other programs stay as they are.'))}
            ${replace ? radio('replace', free === null, `Replace program ${origin.id} “${esc(origin.name)}”`, 'The version that is in the K2000 now is lost. KurzFiler first sends a test copy to a free number from 999 down, and that copy stays there.') : ''}
            ${known.size ? radio('file', free === null && !replace, 'To a .KRZ file on this ' + F.computer, 'The file has the program and its keymaps, samples and effect. You can use it on its own.') : ''}
            ${r.lacks.length ? '<p>The K2000 does not have all the keymaps, samples and effects of this program. KurzFiler can send them in the next step.</p>' : r.problems.length ? `<p class="ks-error">The program can sound wrong in the K2000:</p><ul>${r.problems.map(x => '<li>' + esc(x) + '</li>').join('')}</ul>` : ''}
            <p class="hint">The K2000 keeps programs in its battery memory. Save them to a disk there as a backup.</p>`,
            [{ label: 'Cancel', cancel: true }, { label: 'Save', primary: true, collect: b => { const c = $('input[name=ks-to]:checked', b).value; return { to: c, id: c === 'new' ? +$('#ks-id', b).value : 0 }; } }],
            (b, d) => {
              const n = $('#ks-id', b), save = $('#dlg-buttons .primary', d);
              /** Save is off while the chosen number is not free */
              const check = async () => {
                const id = +n.value, isNew = $('input[value=new]', b).checked, t = $('#ks-free', b), valid = Number.isInteger(id) && id >= 200 && id <= 999;
                let used = null;
                save.disabled = isNew;
                if (valid) { t.textContent = `Checking ${id}…`; try { used = (await bankOf(Math.floor(id / 100))).find(i => i.id === id); } catch (e) { return; } }
                if (!t.isConnected || +n.value !== id) return; // a newer check is on its way
                t.textContent = !valid ? 'Type a number from 200 to 999.' : used ? `Program ${id} is in use: “${used.name}”. Choose another number.` : `Program ${id} is free.`;
                t.classList.toggle('ks-error', !valid || !!used);
                save.disabled = $('input[value=new]', b).checked && (!valid || !!used);
              };
              if (n) { n.addEventListener('focus', () => { $('input[value=new]', b).checked = true; }); n.addEventListener('input', check); n.addEventListener('focus', check); for (const x of b.querySelectorAll('input[name=ks-to]')) x.addEventListener('change', check); }
              const c = $('input[name=ks-to]:checked', b); if (c) c.focus();
            });
          if (!to) return false;
          if (to.to === 'file') { const more = await related([p], s); return !!more && host.saveFile(p, more); }
          const id = to.to === 'replace' ? origin.id : to.id;
          if (!(Number.isInteger(id) && id >= 200 && id <= 999)) throw new Error('The program number must be 200 to 999.');
          if (r.lacks.length) {
            const sent = await sendLacks(r.lacks, s); if (sent === null) return false;
            if (sent) { r = await find(list, s); data = X.programBytes(moved(p, r.found)); }
          }
          busy = `Saving program ${id} in the K2000. Do not switch it off…`; render();
          await s.saveProgram(id, p.name, data, to.to === 'replace' ? origin : null);
          if (cfg.saved && cfg.saved.id === id) { cfg.saved = null; store(); } // this number belongs to the user now
          known.set(p.hash, { id, name: X.asciiName(p.name) || 'KurzFiler', inRam: true, data, from: p, keymaps: withSamples(p) });
          if (s !== session) for (const m of X.selectProgram(cfg.channel - 1, id)) out.send(m);
          host.toast('Saved as program ' + id + ' in the K2000');
          host.savedToSynth();
          return true;
        });
      } catch (e) {
        addLog(message(e));
        const r = await host.dialog('Not saved in the K2000', `<p>${esc(message(e))}</p>`, [...(known.size ? [{ label: 'Save to a .KRZ File…', value: 'file', left: true }] : []), { label: 'OK', cancel: true, primary: true }]);
        if (r !== 'file') return false;
        const more = await gather([p]); return !!more && host.saveFile(p, more);
      }
    }
    // ---------------------------------------------------------------- setups
    const LAST_USER = 999;
    /**
     * Finds the programs and the effect of a setup in the K2000: { places: "type.id" -> id there, send: the programs of the file
     * that are not there, lacks: the keymaps and effects that must be sent before them, problems }. A program is only the same if
     * all its data is the same, apart from the numbers of its keymaps and its effect.
     */
    async function findForSetup(u, s, show) {
      const at = new Map(), send = [], lacks = new Map(), problems = [], lists = new Map(), objects = host.objects();
      for (const id of U.programs(u)) {
        const p = objects.get(K.makeHash(id, K.T_PROGRAM)); show(`Looking for program ${id}…`);
        if (!p) { if (!(await s.describe(X.TYPE.PROGRAM, id)).size) problems.push(`Program ${id} is not in this file and not in the K2000.`); continue; }
        const why = P.whyNotEditable(p); if (why) { problems.push(`KurzFiler cannot send program ${id} (${p.name}). ${why}`); continue; }
        const r = await find(needs(p), s), data = X.programBytes(moved(p, r.found)), name = X.asciiName(p.name) || 'KurzFiler'; let there = null;
        if (!r.lacks.length) {
          const all = (await everywhere(X.TYPE.PROGRAM, s, lists)).filter(i => i.inRam && i.name === name && Math.abs(i.size - data.length) <= 2);
          all.sort((a, b) => (b.id === id) - (a.id === id) || a.id - b.id);
          for (const i of all) if (!isScratch(i, s) && X.same((await s.loadProgram(i.id)).data, data)) { there = i.id; break; }
        }
        if (there !== null) { at.set(X.TYPE.PROGRAM + '.' + id, there); continue; }
        send.push(p); for (const o of r.lacks) lacks.set(o.hash, o);
        if (!r.lacks.length) problems.push(...r.problems);
      }
      const b = U.get(u, U.ALL, 'effect'), own = b ? objects.get(P.effectHash(b)) : null;
      const r = await find(b ? [[X.TYPE.EFFECT, P.effectID(b), 'Effect', own ? X.asciiName(own.name) : null]] : [], s); for (const [k, v] of r.found) at.set(k, v);
      for (const o of r.lacks) lacks.set(o.hash, o); if (!r.lacks.length) problems.push(...r.problems);
      return { at, send, lacks: [...lacks.values()], problems: [...new Set(problems)] };
    }
    /** true for the copy that KurzFiler changes while the user edits. A setup must not use it. */
    const isScratch = (i, s) => i.id === s.slot || (!!cfg.saved && cfg.saved.id === i.id && cfg.saved.name === i.name);
    /** the setup with the numbers that its programs and its effect have in the K2000. The file keeps its own numbers. */
    function setupFor(u, at) {
      for (const z of U.zones) { const to = U.isLocal(u, z) && at.get(X.TYPE.PROGRAM + '.' + U.get(u, z, 'program')); if (to) u = U.set(u, z, 'program', to); }
      const b = U.get(u, U.ALL, 'effect'), to = b && at.get(X.TYPE.EFFECT + '.' + P.effectID(b));
      return to ? U.set(u, U.ALL, 'effect', effectByte(to)) : u;
    }
    /** asks for the number of a setup, and saves it there with the programs that the K2000 does not have; true if it was saved */
    async function saveSetup(u) {
      const type = X.TYPE.SETUP;
      try {
        return !!await withSession('Looking for the programs of the setup…', async s => {
          let r = await progress('Reading from the K2000', async (show, wanted) => { const x = await findForSetup(u, s, show); return wanted() ? x : null; }); if (!r) return false;
          const banks = new Map(), bankOf = b => { if (!banks.has(b)) banks.set(b, s.list(type, b)); return banks.get(b); };
          const free = await s.firstFree(Math.max(200, u.id), type) ?? await s.firstFree(200, type), last = setups.get(u.hash);
          const there = !!last && last.id >= 200 && (await bankOf(Math.floor(last.id / 100))).some(i => i.id === last.id && i.name === last.name && i.inRam);
          if (free === null && !there) throw new Error('The K2000 has no free setup number from 200 to 999.');
          const radio = (v, on, label, note) => `<label class="radio"><input type="radio" name="ks-to" value="${v}" ${on ? 'checked' : ''}><span><b>${label}</b><small>${note}</small></span></label>`;
          const to = await host.dialog('Save Setup to K2000', `<p>Where do you want to save <b>${esc(u.name)}</b>?</p>
            ${there ? radio('replace', true, `Replace setup ${last.id} “${esc(last.name)}”`, last.read ? 'The version that is in the K2000 now is lost.' : 'KurzFiler saved this setup there before.') : ''}
            ${free === null ? '' : radio('new', !there, `To a new setup number <input class="tf" type="number" id="ks-id" min="200" max="${LAST_USER}" value="${free}" aria-label="Setup number">`, `<span id="ks-free" role="status">Setup ${free} is free.</span>`)}
            ${r.send.length ? `<p>The K2000 does not have ${r.send.length === 1 ? 'this program' : 'these programs'}. KurzFiler sends ${r.send.length === 1 ? 'it' : 'them'} to free numbers:</p>${list(r.send.map(p => p.id + ' ' + p.name))}` : ''}
            ${r.lacks.length ? '<p>The K2000 also needs keymaps, samples or effects. KurzFiler can send them in the next step.</p>' : ''}
            ${r.problems.length ? `<p class="ks-error">The setup can sound wrong in the K2000:</p>${list(r.problems)}` : ''}
            <p class="hint">Your other setups and programs in the K2000 stay as they are.</p>`,
            [{ label: 'Cancel', cancel: true }, { label: 'Save', primary: true, collect: b => { const c = $('input[name=ks-to]:checked', b).value; return { to: c, id: c === 'new' ? +$('#ks-id', b).value : last.id }; } }],
            (b, d) => {
              const n = $('#ks-id', b), save = $('#dlg-buttons .primary', d);
              /** Save is off while the chosen number is not free */
              const check = async () => {
                const id = +n.value, isNew = () => $('input[value=new]', b).checked, t = $('#ks-free', b), valid = Number.isInteger(id) && id >= 200 && id <= LAST_USER; let used = null;
                save.disabled = isNew();
                if (valid) { t.textContent = `Checking ${id}…`; try { used = (await bankOf(Math.floor(id / 100))).find(i => i.id === id); } catch (e) { return; } }
                if (!t.isConnected || +n.value !== id) return; // a newer check is on its way
                t.textContent = !valid ? 'Type a number from 200 to 999.' : used ? `Setup ${id} is in use: “${used.name}”. Choose another number.` : `Setup ${id} is free.`;
                t.classList.toggle('ks-error', !valid || !!used); save.disabled = isNew() && (!valid || !!used);
              };
              if (n) { n.addEventListener('focus', () => { $('input[value=new]', b).checked = true; }); n.addEventListener('input', check); n.addEventListener('focus', check); for (const x of b.querySelectorAll('input[name=ks-to]')) x.addEventListener('change', check); }
              const c = $('input[name=ks-to]:checked', b); if (c) c.focus();
            });
          if (!to) return false;
          if (!(Number.isInteger(to.id) && to.id >= 200 && to.id <= LAST_USER)) throw new Error('The setup number must be 200 to 999.');
          if (r.lacks.length && await sendLacks(r.lacks, s) === null) return false;
          for (const p of r.send) {
            busy = `Saving program ${p.id} in the K2000. Do not switch it off…`; render();
            const x = await find(needs(p), s), data = X.programBytes(moved(p, x.found)), id = await s.firstFree(Math.max(200, p.id)) ?? await s.firstFree(200);
            if (id === null) throw new Error('The K2000 has no free program number from 200 to 999.');
            await s.saveProgram(id, p.name, data, null);
            r.at.set(X.TYPE.PROGRAM + '.' + p.id, id); addLog(`Program ${p.id} of the file is ${id} in the K2000`);
          }
          if (r.lacks.some(o => typeOf(o) === X.TYPE.EFFECT)) { const b = U.get(u, U.ALL, 'effect'), own = host.objects().get(P.effectHash(b)); if (own) for (const [k, v] of (await find([[X.TYPE.EFFECT, P.effectID(b), 'Effect', X.asciiName(own.name)]], s)).found) r.at.set(k, v); }
          busy = `Saving setup ${to.id} in the K2000. Do not switch it off…`; render();
          const data = setupFor(u, r.at).data.slice(), name = X.asciiName(u.name) || 'KurzFiler';
          if (to.to === 'replace') await s.replaceObject(type, to.id, name, data, last); else await s.sendObject(type, to.id, name, data);
          setups.set(u.hash, { id: to.id, name, data });
          host.toast(`Saved as setup ${to.id}. On the K2000, push SETUP and select ${to.id}.`);
          return true;
        });
      } catch (e) { addLog(message(e)); await host.dialog('Not saved in the K2000', `<p>${esc(message(e))}</p>`, [{ label: 'OK', cancel: true, primary: true }]); return false; }
    }

    // ---------------------------------------------------------------- what a file needs besides the programs
    /** a window that stays open while something runs. fn(show) can change its text; wanted() is false after Cancel. */
    async function progress(title, fn) {
      let open = true, d = null;
      const closed = host.dialog(title, '<p id="ks-now" role="status"></p><progress id="ks-bar" max="1"></progress>', [{ label: 'Cancel', cancel: true }], (b, dlg) => { d = dlg; }).then(() => { open = false; });
      const show = (text, part) => { if (!open) return; $('#ks-now').textContent = text; if (part === undefined) $('#ks-bar').removeAttribute('value'); else $('#ks-bar').value = part; };
      try { return await fn(show, () => open); } finally { if (open) d.close(); await closed; }
    }
    const minutes = seconds => seconds < 45 ? 'less than a minute' : seconds < 90 ? 'about 1 minute' : 'about ' + Math.round(seconds / 60) + ' minutes';
    const bytesText = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
    const list = items => `<ul class="ks-items">${items.map(x => '<li>' + esc(x) + '</li>').join('')}</ul>`;
    const framesOf = part => part.sounds.reduce((n, x) => n + x.frames, 0);

    /** the keymaps, samples and effects that these programs use in the K2000, for a file; null if the user stops */
    async function gather(programs) {
      try { return await withSession('Reading related objects from the K2000…', s => related(programs, s)) || null; }
      catch (e) { return withoutRelated(e); }
    }
    async function withoutRelated(e) {
      addLog(message(e));
      const r = await host.dialog('Could not read the related objects', `<p>${esc(message(e))}</p><p>The file needs the keymaps, samples and effects from the K2000. Without them, the program can be silent or sound wrong.</p>`,
        [{ label: 'Save Only the Program', value: 'only', left: true }, { label: 'Cancel', cancel: true, primary: true }]);
      return r === 'only' ? [] : null;
    }
    async function related(programs, s) {
      try {
        busy = 'Reading related objects from the K2000…'; render();
        const found = await progress('Reading from the K2000', (show, wanted) => readRelated(programs, s, show, wanted)); if (!found) return null;
        const { objects, parts, problems } = found, left = await getSounds(parts, s); if (!left) return null;
        if (problems.length && !await host.dialog('The file will not be complete', `<p>These objects cannot be saved with the program:</p>${list(problems)}<p>The program can be silent or sound wrong when you load the file.</p>`,
          [{ label: 'Cancel', cancel: true }, { label: 'Save Anyway', primary: true }])) return null;
        return [...objects, ...parts.filter(x => !left.includes(x)).map(x => x.sample)];
      } catch (e) { return withoutRelated(e); }
    }
    /** { objects, parts, problems }: parts are the samples, which may still need their sound. Built-in objects are left out. */
    async function readRelated(programs, s, show, wanted) {
      const need = new Map(), objects = [], parts = [], problems = [], samples = new Map(), mine = host.objects();
      for (const p of programs) for (const n of needs(p, new Map())) need.set(n[0] + '.' + n[1], n);
      /** the object, or null if the file must do without it */
      const read = async (type, id, kind, hash, user) => {
        show(`Reading ${kind.toLowerCase()} ${id}…`);
        const o = await s.loadObject(type, id), other = mine.get(hash);
        if (!o) { problems.push(`${kind} ${id} is not in the K2000.${user}`); return null; }
        if (!o.inRam) return null;
        if (other) { if (other.name.trimEnd() !== o.name) problems.push(`${kind} ${id} is “${o.name}” in the K2000, but “${other.name}” in this document.`); return null; }
        return o;
      };
      for (const [type, id, kind] of need.values()) {
        if (!wanted()) return null;
        const own = type === X.TYPE.KEYMAP && mine.get(K.makeHash(id, K.T_KEYMAP));
        // a keymap of this document goes into the file as it is here. Its samples can still be in the K2000 only.
        if (own instanceof K.KKeymap) { for (const h of own.dependants()) if (!mine.has(h) && !samples.has(h)) samples.set(h, own); continue; }
        const hash = type === X.TYPE.EFFECT ? P.effectHash(effectByte(id)) : K.makeHash(id, K.T_KEYMAP), o = await read(type, id, kind, hash, ''); if (!o) continue;
        if (type === X.TYPE.EFFECT) { objects.push(O.effect(hash, o.name, o.data)); continue; }
        const k = O.keymap(hash, o.name, o.data); objects.push(k);
        for (const h of k.dependants()) if (!samples.has(h)) samples.set(h, k);
      }
      for (const [hash, k] of [...samples].sort((a, b) => a[0] - b[0])) {
        if (!wanted()) return null;
        const o = await read(X.TYPE.SAMPLE, K.hashID(hash), 'Sample', hash, ` Keymap ${k.id} (${k.name}) uses it.`);
        if (o) parts.push(O.sample(hash, o.name, o.data));
      }
      return wanted() ? { objects, parts, problems } : null;
    }
    /** gets the sound of the samples from where the user wants; returns the ones that stay without it, or null */
    async function getSounds(parts, s) {
      let left = parts.filter(x => x.sounds.length), note = '';
      while (left.length) {
        const dumpable = left.filter(x => x.sounds.every(y => y.canDump)), seconds = dumpable.reduce((n, x) => n + x.sounds.reduce((m, y) => m + X.dumpSeconds(y.frames), 0), 0);
        const them = left.length === 1 ? 'it' : 'them', first = note ? 'synth' : seconds < 60 && dumpable.length === left.length ? 'synth' : 'file', on = !dumpable.length && note ? 'none' : first;
        const radio = (v, label, text) => `<label class="radio"><input type="radio" name="ks-from" value="${v}" ${v === on ? 'checked' : ''}><span><b>${label}</b><small>${text}</small></span></label>`;
        const from = await host.dialog('Where Are the Samples?', `${note ? `<p class="ks-error">${esc(note)}</p>` : ''}<p>The program uses ${left.length === 1 ? 'a sample' : left.length + ' samples'} (${bytesText(left.reduce((n, x) => n + 2 * framesOf(x), 0))}) from the sample memory of the K2000:</p>
          ${list(left.map(x => x.sample.id + ' ' + x.sample.name + ' · ' + bytesText(2 * framesOf(x))))}
          ${radio('file', `Get ${them} from a .KRZ file on this ${F.computer}`, 'Select the file that you loaded into the K2000. This is quick, and the sound is exactly the same.')}
          ${dumpable.length ? radio('synth', `Read ${them} from the K2000 through MIDI`, `This takes ${minutes(seconds)}. MIDI is slow, and the K2000 loses a very small part of the sound.${dumpable.length < left.length ? ` The K2000 cannot send ${left.length - dumpable.length} of them.` : ''}`) : ''}
          ${radio('none', left.length === 1 ? 'Save without this sample' : 'Save without these samples', `The parts of the program that use ${them} are silent if the K2000 does not have ${them} when you load the file.`)}`,
          [{ label: 'Cancel', cancel: true }, { label: 'Continue', primary: true, collect: b => $('input[name=ks-from]:checked', b).value }], b => $('input[name=ks-from]:checked', b).focus());
        if (!from) return null;
        if (from === 'none') return left;
        if (from === 'file') {
          const f = await host.openFile(); if (!f) continue;
          let objects; try { objects = K.parseKRZ(f.data).objects; } catch (e) { note = 'KurzFiler could not read ' + f.name + ': ' + e.message; continue; }
          left = left.filter(x => !O.takeSound(x, objects.values()));
          note = left.length ? `${f.name} does not have ${left.length === 1 ? 'this sample' : 'these samples'}, or has a different version.` : '';
        } else {
          let done = 0; const all = dumpable.reduce((n, x) => n + framesOf(x), 0);
          try {
            await progress('Reading Samples from the K2000', async (show, wanted) => {
              for (const x of dumpable) {
                for (const y of x.sounds) {
                  const start = done, data = await s.loadSound(x.sample.id, y.index, y.frames, y.period, n => { done = start + n; show(`Sample ${x.sample.id} ${x.sample.name}: ${minutes(X.dumpSeconds(all - done))} left. Do not switch off the K2000.`, done / all); return wanted(); });
                  if (!data) return;
                  x.sample.headers[y.index].data = data;
                }
                left = left.filter(z => z !== x);
              }
            });
            note = left.length ? (left.some(x => dumpable.includes(x)) ? 'You stopped before all the samples were read.' : 'The K2000 cannot send these samples.') : '';
          } catch (e) { if (s.stopped) throw e; addLog(message(e)); note = message(e); }
        }
      }
      return [];
    }

    /** true if the K2000 has this version of the program */
    function isInSynth(p) {
      const o = origins.get(p.hash); if (!o || o.name !== p.name || P.whyNotEditable(p)) return false;
      // a saved program can have other numbers for its keymaps there, so it is compared with the version that was saved
      return X.same(o.from ? X.programBytes(o.from) : o.data, X.programBytes(p)) && withSamples(p).every(k => o.keymaps ? o.keymaps.includes(k) : !host.changed(k.hash));
    }
    const onlyRenamed = new WeakMap();
    /** true if the user made a sample or changed more than its name */
    function isNewSample(o) {
      if (!(o instanceof K.KSample) || !host.changed(o.hash)) return false;
      if (!onlyRenamed.has(o)) { const x = host.original(o.hash); onlyRenamed.set(o, x instanceof K.KSample && O.sameHeaders(x, o) && O.sameSound(x, o)); }
      return !onlyRenamed.get(o);
    }
    const newSamples = k => k.dependants().map(h => host.objects().get(h)).filter(isNewSample);
    /** the keymaps of a program, and the samples of these keymaps that the user made or changed */
    const withSamples = p => { const l = keymapsOf(p); return [...l, ...l.flatMap(newSamples)]; };
    const keymapsOf = p => p.dependants().map(h => host.objects().get(h)).filter(k => k instanceof K.KKeymap);
    /** reads a keymap for this document: { keymap, inRam }, or null */
    async function readKeymap(id) {
      try {
        return await withSession(`Reading keymap ${id} from the K2000…`, async s => {
          const o = await s.loadObject(X.TYPE.KEYMAP, id, true); if (!o) throw new Error('Keymap ' + id + ' is not in the K2000.');
          return { keymap: O.keymap(K.makeHash(id, K.T_KEYMAP), o.name, o.data), inRam: o.inRam };
        }) || null;
      } catch (e) { addLog(message(e)); await host.dialog('Could not read from the K2000', `<p>${esc(message(e))}</p>`, [{ label: 'OK', primary: true }]); return null; }
    }
    /** another document was opened, or its objects got other numbers */
    function forget() { checked = null; origins = new Map(); setups = new Map(); names = new Map(); sentTo.clear(); sentSounds.clear(); declined.clear(); heard.clear(); edited = null; placed = new Map(); }

    /** what belongs to this document, for the time when another document is the active one */
    const keep = () => ({ origins, setups, names, sentTo: [...sentTo], sentSounds: [...sentSounds] });
    function use(kept) { forget(); if (kept) { origins = kept.origins; setups = kept.setups; names = kept.names; for (const [k, v] of kept.sentTo) sentTo.set(k, v); for (const [k, v] of kept.sentSounds) sentSounds.set(k, v); } }

    function stop() {
      if (here) { noteOff(); E.up(); deaf(); held = false; here = false; wanted = null; state = 'off'; detail = ''; missing = []; edited = null; render(); return; }
      if (!session) return;
      const slot = session.slot, kept = session.have;
      session.stop(); session = null; release();
      state = 'off'; detail = kept ? 'The copy is still in the K2000 as program ' + slot + '.' : ''; missing = []; lacks = []; edited = null;
      addLog('Stopped');
      render();
    }
    function release() { noteOff(); held = false; if (input) input.onmidimessage = null; }

    /** called after each change of the document: sends the program of the editor if it is a new one */
    function follow() {
      if (host.waits()) { el.hidden = true; return; } // the sample editor is open: a sample is too slow to follow each change
      const p = current(), open = host.keymap(); if (open) edited = open.hash;
      const k = edited === null ? null : host.objects().get(edited) || null;
      el.hidden = !p;
      if (!p) { if (held) { noteOff(); held = false; } last = null; render(); return; }
      const samples = isOn() ? samplesKey(p) : '';
      if (p === last && k === lastKeymap && samples === lastSamples) { if (!busy) render(); return; }
      last = p; lastKeymap = k; lastSamples = samples;
      if (here) sendHere(p); else if (session) send(p);
      render();
    }

    // ---------------------------------------------------------------- objects that the program needs
    /** [[type, id, kind, name in this file or null], ...] */
    function needs(p, objects) {
      objects = objects || host.objects();
      const need = new Map(), [k1, stereo, k2] = P.LAYER_FIELDS.keymap;
      const add = (type, id, kind, hash) => { if (id) { const o = objects.get(hash); need.set(type + '.' + id, [type, id, kind, o ? X.asciiName(o.name) : null]); } };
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
     * keymap 200 as 300, so an object of the file is also looked for by its name at the same place in the other banks,
     * and then by its name and size at every number. lacks has the ones that are not there, but are in the file.
     */
    async function find(list, s) {
      const found = new Map(), problems = [], lacks = [], lists = new Map(); let bank = null;
      for (const [type, id, kind, name] of list) {
        const o = name === null ? null : host.objects().get(hashOf(type, id)), here = await s.describe(type, id); let silent = false, older = false;
        const is = async i => {
          if (!i.size || i.name.trimEnd() !== name) return false;
          if (i.inRam && o instanceof K.KKeymap && (host.changed(o.hash) || newSamples(o).length) && !await sameVersion(o, i.id, s)) { older = true; return false; }
          if (!i.inRam || !(o instanceof K.KKeymap) || await keymapSounds(o, i.id, s)) return true;
          silent = true; return false;
        };
        if (name === null) { if (!here.size) problems.push(`${kind} ${id} is not in the K2000.`); continue; }
        if (await is(here)) continue;
        const made = sentTo.get(type + '.' + id);
        if (made && await is(await s.describe(type, made.id))) { found.set(type + '.' + id, made.id); continue; }
        const banks = [2, 3, 4, 5, 6, 7, 8, 9, 1, 0]; if (bank !== null) banks.unshift(bank);
        let at = null;
        for (const b of banks) {
          const other = b * 100 + id % 100; if (!other || other === id) continue;
          const i = await s.describe(type, other);
          if (i.inRam && await is(i)) { at = other; bank = b; break; }
        }
        if (at === null && o) for (const i of await everywhere(type, s, lists)) if (i.inRam && Math.abs(i.size - o.body().length) <= 1 && await is(i)) { at = i.id; break; }
        if (at !== null) { found.set(type + '.' + id, at); continue; }
        if (o && (type === X.TYPE.EFFECT || o instanceof K.KKeymap)) lacks.push(o);
        problems.push(older && !silent ? `${kind} ${id} (${name}) in the K2000 is not the version of this file.` : silent ? `${kind} ${id} (${name}) is in the K2000, but the sound of its samples is not. The K2000 loses it when you switch it off.` : here.size ? `${kind} ${id} is "${here.name.trimEnd()}" in the K2000, but "${name}" in this file.` : `${kind} ${id} (${name}) is not in the K2000.`);
      }
      return { found, problems, lacks };
    }
    /** true if the K2000 has this version of a keymap, with samples of the same names. Samples that the user changed must be the same too. */
    async function sameVersion(k, id, s) {
      const there = await s.loadObject(X.TYPE.KEYMAP, id), pairs = there && there.data && O.sameWithSamples(k, there.data); if (!pairs) return false;
      for (const [from, to] of pairs) {
        const o = host.objects().get(K.makeHash(from & 1023, K.T_SAMPLE));
        if (!o) { if (from !== to) return false; } else { const i = await s.describe(X.TYPE.SAMPLE, to); if (i.name.trimEnd() !== nameIn(o) || (isNewSample(o) && i.inRam && !await isSample(o, i, s))) return false; }
      }
      return true;
    }
    /**
     * true if an object in the K2000 is this version of a sample. The same name is not enough: the headers must be the
     * same too. If only the sound is different from an older version, nothing but the number of a sent sample can tell.
     */
    async function isSample(o, i, s) {
      if (!i.size || i.name.trimEnd() !== nameIn(o) || !i.inRam || !O.sameSample(o, (await s.loadObject(X.TYPE.SAMPLE, i.id)).data)) return false;
      const sent = sentSounds.get(o.hash) || [], older = x => x instanceof K.KSample && x !== o && O.sameHeaders(x, o) && !O.sameSound(x, o);
      if ((older(host.original(o.hash)) || sent.some(([x]) => older(x))) && !sent.some(([x, id]) => x === o && id === i.id)) return false;
      return sounds(o, i.id, s);
    }
    /**
     * The K2000 keeps the headers of its samples when it is switched off, but not their sound. This reads the start of a
     * sample and compares it with the file; false only if it is clearly something else.
     */
    async function sounds(o, id, s) {
      const key = X.TYPE.SAMPLE + '.' + o.id + '.' + id + '.' + number(o); if (heard.has(key)) return heard.get(key);
      const index = o.headers.findIndex(h => h.needsLoad && h.data), h = o.headers[index], PARTS = 25, QUIET = 256; let good = true;
      if (h) {
        const at = (d, i) => (d[2 * i] << 8 | d[2 * i + 1]) << 16 >> 16;
        try {
          await s.loadSound(id, index, h.frames, h.samplePeriod, (n, data) => {
            const from = Math.floor((n - 1) / 40) * 40; let loud = 0, wrong = 0;
            for (let i = from; i < n; i++) { const x = at(h.data, i), y = at(data, i); if (Math.max(Math.abs(x), Math.abs(y)) > QUIET) { loud++; if (Math.abs(x - y) > 32) wrong++; } }
            if (loud > 4) { good = wrong * 2 < loud; return false; }
            return n < 40 * PARTS; // a quiet start tells nothing
          });
        } catch (e) { if (s.stopped) throw e; addLog(message(e)); } // the K2000 does not send protected samples
      }
      addLog(`Sound of sample ${o.id} of the file in sample ${id} of the K2000: ${good ? 'there or not known' : 'not there'}`);
      heard.set(key, good); return good;
    }
    /** looks at the first samples of a keymap in the K2000. If the sample memory was lost, none of them has its sound. */
    async function keymapSounds(k, id, s) {
      const key = X.TYPE.KEYMAP + '.' + k.id + '.' + id; if (heard.has(key)) return heard.get(key);
      let good = true;
      const mine = k.dependants().map(h => host.objects().get(h)).filter(o => o instanceof K.KSample && O.hasSound(o) && O.framesOf(o));
      if (mine.length) {
        const there = await s.loadObject(X.TYPE.KEYMAP, id), pairs = there && there.data ? O.samePlaces(k, there.data) : null;
        for (const o of mine.slice(0, 3)) if (good && pairs && pairs.has(o.id)) {
          const to = pairs.get(o.id), i = await s.describe(X.TYPE.SAMPLE, to);
          good = i.size > 0 && (!i.inRam || await sounds(o, to, s));
        }
      }
      heard.set(key, good); return good;
    }
    const hashOf = (type, id) => type === X.TYPE.EFFECT ? P.effectHash(effectByte(id)) : K.makeHash(id, type === X.TYPE.KEYMAP ? K.T_KEYMAP : K.T_SAMPLE);
    /** all objects of a type from 200 to 999; lists keeps them */
    async function everywhere(type, s, lists) {
      if (!lists.has(type)) { const all = []; for (let b = FIRST_BANK; b <= LAST_BANK; b++) all.push(...await s.list(type, b)); lists.set(type, all); }
      return lists.get(type);
    }

    // ---------------------------------------------------------------- sending objects of the file to the K2000
    const typeOf = o => o instanceof K.KKeymap ? X.TYPE.KEYMAP : o instanceof K.KSample ? X.TYPE.SAMPLE : X.TYPE.EFFECT;
    const kindOf = o => o instanceof K.KKeymap ? 'Keymap' : o instanceof K.KSample ? 'Sample' : 'Effect';
    const nameIn = o => X.asciiName(o.name) || kindOf(o);
    /** the samples of these keymaps: { samples: the ones to send, there: Map id -> id in the K2000, problems } */
    async function samplesFor(keymaps, s, show, wanted) {
      const samples = [], there = new Map(), problems = [], lists = new Map(), users = new Map();
      for (const k of keymaps) for (const h of k.dependants()) if (!users.has(h)) users.set(h, k);
      for (const [hash, k] of [...users].sort((a, b) => a[0] - b[0])) {
        if (!wanted()) return null;
        const id = K.hashID(hash), o = host.objects().get(hash), type = X.TYPE.SAMPLE;
        if (o && s === session && placed.has(o)) { there.set(id, placed.get(o)); continue; }
        const here = await s.describe(type, id);
        show(`Looking for sample ${id}…`);
        if (!o) { if (!here.size) problems.push(`Sample ${id} is not in this file and not in the K2000. Keymap ${k.id} (${k.name}) uses it.`); continue; }
        const is = i => isSample(o, i, s);
        const made = sentTo.get(type + '.' + id); let at = null;
        if (await is(here)) at = id;
        else if (made && await is(await s.describe(type, made.id))) at = made.id;
        else for (const i of await everywhere(type, s, lists)) if (await is(i)) { at = i.id; break; }
        if (at !== null) { there.set(id, at); placed.set(o, at); }
        else if (O.hasSound(o) && O.framesOf(o) <= X.MAX_DUMP) samples.push(o);
        else problems.push(O.hasSound(o) ? `Sample ${id} (${o.name}) is too large for MIDI.` : `This file does not have the sound of sample ${id} (${o.name}).`);
      }
      return wanted() ? { samples, there, problems } : null;
    }
    /** offers to send these keymaps and effects, with their samples, and the samples of the keymap that is edited: true if they were sent, false to go on without them, null after Cancel */
    async function sendLacks(objects, s, open) {
      const effects = objects.filter(o => typeOf(o) === X.TYPE.EFFECT), keymaps = objects.filter(o => typeOf(o) === X.TYPE.KEYMAP), stopped = [];
      const need = await progress('Reading from the K2000', (show, wanted) => samplesFor(open ? [...keymaps, open] : keymaps, s, show, wanted)); if (!need) return null;
      const skip = () => { for (const o of [...objects, ...need.samples]) declined.add(typeOf(o) + '.' + o.id); return false; };
      const { samples, there, problems } = need, all = samples.reduce((n, o) => n + O.framesOf(o), 0), seconds = X.dumpSeconds(all), free = await s.memory();
      const bytes = [...effects, ...keymaps, ...samples].reduce((n, o) => n + o.body().length + 64, 0), full = !free ? '' : all > free.words ? `The samples need ${bytesText(2 * all)}, but the K2000 has only ${bytesText(2 * free.words)} of free sample memory.` : bytes + 8192 > free.objects ? 'The K2000 has not enough free program memory for these objects.' : '';
      const line = o => `${kindOf(o)} ${o.id} ${o.name}` + (o instanceof K.KSample && O.framesOf(o) ? ' · ' + bytesText(2 * O.framesOf(o)) : '');
      const go = await host.dialog('Send Objects to the K2000', `<p>The program uses these objects, but the K2000 does not have them, has another version, or lost their sound:</p>${list([...keymaps, ...samples, ...effects].map(line))}
        ${problems.length ? `<p class="ks-error">KurzFiler cannot send these samples, so parts of the program can be silent:</p>${list(problems)}` : ''}
        ${full ? `<p class="ks-error">${esc(full)} Delete objects there that you do not need, and then try again.</p>` : `<p>KurzFiler sends them to free numbers and does not change other objects.${all ? ` This takes ${minutes(seconds)}${seconds < 45 ? '' : ', because MIDI is slow'}.` : ''}</p>`}
        ${all ? '<p class="hint">The K2000 loses its samples when you switch it off. For large samples, it is quicker to load the file from the disk of the K2000.</p>' : ''}`,
        [{ label: 'Continue Without Them', value: 'skip', left: true }, { label: 'Cancel', cancel: true }, ...(full ? [] : [{ label: 'Send', primary: true, value: 'send' }])]);
      if (go === 'skip') return skip();
      if (go !== 'send') return null;
      let done = 0;
      try {
        const complete = await progress('Sending to the K2000', async (show, wanted) => {
          /** the number of the file if it is free, or else the next free one */
          const number = async o => {
            const type = typeOf(o), allowed = id => type !== X.TYPE.EFFECT || effectByte(id) !== undefined, id = await s.firstFree(Math.max(200, o.id), type, allowed) ?? await s.firstFree(200, type, allowed);
            if (id === null) throw new Error(`The K2000 has no free ${kindOf(o).toLowerCase()} number from 200 to 999.`);
            return id;
          };
          const sent = (o, id) => { sentTo.set(typeOf(o) + '.' + o.id, { id, name: nameIn(o) }); addLog(`${kindOf(o)} ${o.id} of the file is ${id} in the K2000`); };
          for (const o of effects) { if (!wanted()) return false; show(line(o)); const id = await number(o); await s.sendObject(X.TYPE.EFFECT, id, nameIn(o), o.body()); sent(o, id); }
          for (const o of samples) {
            if (!wanted()) return false;
            show(line(o)); const id = await number(o), start = done, first = o.headers.find(h => h.needsLoad);
            if (!await s.sendSample(id, nameIn(o), O.soundOf(o), first ? first.samplePeriod : 0, at => O.sampleBody(o, at), n => { done = start + n; show(`Sample ${id} ${o.name}: ${minutes(X.dumpSeconds(all - done))} left. Do not switch off the K2000.`, done / all); return wanted(); })) { stopped.push(id); return false; }
            sent(o, id); there.set(o.id, id); placed.set(o, id); sentSounds.set(o.hash, [...(sentSounds.get(o.hash) || []), [o, id]]);
          }
          // a keymap comes after its samples, so that the K2000 never has one without them
          for (const o of keymaps) { if (!wanted()) return false; show(line(o)); const id = await number(o), k = O.moveKeymap(o, there); await s.sendObject(X.TYPE.KEYMAP, id, nameIn(o), k.body(), back => O.sameKeymap(k, back)); sent(o, id); }
          return true;
        });
        if (complete) { host.toast('The K2000 has the objects of the program now'); return true; }
        const r = await host.dialog('You stopped the transfer', `<p>The K2000 does not have all the objects of the program.</p>${stopped.length ? `<p>Sample ${stopped[0]} “New Sample” there is not complete. Delete it on the K2000.</p>` : ''}`, [{ label: 'Continue Without Them', value: 'skip', left: true }, { label: 'OK', cancel: true, primary: true }]);
        return r === 'skip' ? skip() : null;
      } catch (e) {
        if (s.stopped) throw e;
        addLog(message(e));
        const r = await host.dialog('Could not send the objects', `<p>${esc(message(e))}</p>`, [{ label: 'Continue Without Them', value: 'skip', left: true }, { label: 'OK', cancel: true, primary: true }]);
        return r === 'skip' ? skip() : null;
      }
    }
    /** the byte that a program has for an effect number */
    function effectByte(id) { for (let b = 1; b < 128; b++) if (P.effectID(b) === id) return b; }
    /** the program with the numbers that its keymaps and effect have in the K2000; the file is not changed */
    function moved(p, places) {
      if (!places.size) return p;
      const [k1, , k2] = P.LAYER_FIELDS.keymap, fx = P.PROGRAM_FIELDS.effect[0];
      const put = (l, fd, id, value) => { if (id !== undefined && value !== undefined) p = P.set(p, l, fd, value); };
      for (let l = 0; l < p.numLayers(); l++) for (const fd of [k1, k2]) { const to = places.get(X.TYPE.KEYMAP + '.' + P.get(p, l, fd)); put(l, fd, to, to); }
      const to = places.get(X.TYPE.EFFECT + '.' + P.effectID(P.get(p, P.PROGRAM, fx)));
      if (to !== undefined) put(P.PROGRAM, fx, to, effectByte(to));
      return p;
    }
    let asked = false;              // the user wants to send the missing objects
    let samplePlaces = null;        // sample id in the file -> id in the K2000, for the keymap that is edited
    const uses = (p, k) => needs(p).some(n => n[0] === X.TYPE.KEYMAP && n[1] === k.id);
    const numbers = new WeakMap(); let lastNumber = 0;
    /** a number for each version of an object */
    const number = o => { if (!numbers.has(o)) numbers.set(o, ++lastNumber); return numbers.get(o); };
    /** changes when the user changes a sample that the program plays */
    const samplesKey = p => withSamples(p).filter(o => o instanceof K.KSample).map(number).join();
    /** finds what the program needs, if that is not known yet, and then sends the program */
    async function send(p) {
      const s = session, open = lastKeymap && uses(p, lastKeymap) && !M.whyNotEditable(lastKeymap) ? lastKeymap : null;
      const list = needs(p).filter(n => !(open && n[0] === X.TYPE.KEYMAP && n[1] === open.id));
      // the search is done again if the program needs other objects, or if the user changed one of them
      const key = JSON.stringify([list, keymapsOf(p).filter(k => k !== open && host.changed(k.hash)).map(number), samplesKey(p), open && [open.hash, ...open.dependants()]]);
      if (key !== checked) {
        checked = key; finding = true;
        /** what the program needs, and the samples and the number of the keymap that is edited */
        const look = async () => {
          const r = await find(list, s); r.own = null; if (!open) return r;
          r.own = await samplesFor([open], s, () => { }, () => true);
          r.problems.push(...r.own.problems, ...r.own.samples.map(o => `Sample ${o.id} (${o.name}) is not in the K2000.`));
          r.found.set(X.TYPE.KEYMAP + '.' + open.id, await s.findKeymapSlot());
          return r;
        };
        let r; try { r = await look(); } catch (e) { if (session === s && checked === key) { finding = false; stop(); state = 'stopped'; detail = e.message; render(); } return; }
        if (session !== s || checked !== key) return; // stopped, or a newer program needs other objects
        const isNew = o => !declined.has(typeOf(o) + '.' + o.id);
        const toSend = [...r.lacks, ...(r.own ? r.own.samples : [])];
        if (toSend.some(isNew) && !busy && (asked || !host.quiet())) {
          asked = false;
          let sent = false; busy = 'Sending objects to the K2000…'; render(); host.sync();
          try { sent = await sendLacks(r.lacks, s, open); if (sent && session === s) r = await look(); }
          catch (e) { if (session === s) { stop(); state = 'stopped'; detail = message(e); } }
          finally { busy = ''; if (session === s && sent === null) stop(); render(); host.sync(); }
          if (session !== s) { finding = false; return; }
          if (checked !== key) return;
        }
        finding = false; places = r.found; missing = r.problems; lacks = [...r.lacks, ...(r.own ? r.own.samples : [])]; samplePlaces = r.own ? r.own.there : null;
        if (!last) return;
        p = last; render();
      } else if (finding) return; // the newest program is sent when the objects are found
      let data, keymap = null; try { data = X.programBytes(moved(p, places)); if (samplePlaces && lastKeymap) keymap = O.moveKeymap(lastKeymap, samplePlaces).body(); } catch (e) { stop(); state = 'stopped'; detail = e.message; render(); return; }
      s.follow(p.name, data, keymap);
    }

    // ---------------------------------------------------------------- notes
    function noteNumber() { try { const n = K.parseNote(cfg.note); return n >= 0 && n <= 127 ? n : 60; } catch (e) { return 60; } }
    function noteOff() { clearTimeout(repeatTimer); noteEnd(); }
    /** ends a short note. The next note can be on its way already, so its timer stays. */
    function noteEnd() {
      clearTimeout(noteTimer);
      if (sounding) { try { sounding.port.send([0x80 | sounding.channel, sounding.note, 64]); } catch (e) { } sounding = null; }
    }
    function noteOn(note, velocity) {
      noteOff();
      sounding = { port: here ? E : out, channel: here ? 0 : cfg.channel - 1, note: note ?? noteNumber() };
      sounding.port.send([0x90 | sounding.channel, sounding.note, velocity || 100]);
    }
    /** plays a short note; false if there is no connection */
    function play(note, velocity) { if (!isOn()) return false; held = false; noteOn(note, velocity); noteTimer = setTimeout(noteEnd, 800); render(); return true; }
    /** In the keymap editor, the note must be one of the selected keys. Otherwise the change would not be heard. */
    function playAgain() { if (!isOn()) return; const k = host.note(), n = noteNumber(); if (k && !held) noteOn(n >= k.lo && n <= k.hi ? n : Math.floor((k.lo + k.hi) / 2), k.velocity); else noteOn(); if (!held) noteTimer = setTimeout(noteEnd, 800); }
    function hold() { if (!isOn()) return; held = !held; if (held) noteOn(); else noteOff(); render(); }

    /** ends a note that the user holds */
    function letGo() { if (held) { held = false; noteOff(); render(); } }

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
      if (changed && session) { stop(); await toggle('synth'); }
      return true;
    }

    // ---------------------------------------------------------------- the bar
    function otherBank() {
      const slot = samplePlaces && session.keymapSlot, others = [...places.values()].filter(id => id !== slot);
      if (slot) return `, with a copy of the keymap (${slot})` + (others.length ? '. It uses objects that have other numbers there.' : '');
      if (!others.length) return '';
      const banks = new Set(others.map(id => Math.floor(id / 100)));
      return banks.size === 1 ? `. It uses the objects that are loaded in bank ${[...banks][0] * 100}.` : '. It uses objects that are loaded in other banks.';
    }
    function statusText() {
      if (busy) return busy;
      const n = session && session.slot;
      const what = host.label() || (host.keymap() ? 'the keymap' : current() instanceof K.KSetup ? 'the setup' : 'the program');
      if (here || (starting && detail)) return detail || (state === 'sending' ? 'Loading' : 'Playing') + ' ' + what + ` on this ${F.computer}` + (state === 'sending' ? '…' : listening());
      switch (state) {
        case 'searching': return 'Looking for a free program number and the keymaps in the K2000…';
        case 'sending': case 'ready': return n ? (host.label() ? host.label() + ': program' : 'Program') + ` ${n} in the K2000, channel ${cfg.channel}` + otherBank() : 'Connecting…';
        case 'blocked': return 'The K2000 has this program open in its own editor. Push EXIT there until you see Program mode.';
        case 'stopped': return detail;
      }
      if (E) return detail || 'Play ' + what + ` on this ${F.computer}` + (current() instanceof K.KSetup ? '' : ' or on your K2000') + (host.label() ? '.' : ' while you edit it.');
      return detail || (host.label() ? 'Play ' + host.label() + ' on your K2000.' : host.keymap() ? 'Play the keymap on your K2000 while you edit it.' : 'Play the program on your K2000 while you edit it.');
    }
    el.innerHTML = `<i class="lv-dot"></i><span id="lv-text" role="status"></span>${E ? '<button class="btn small" type="button" data-cmd="hearHere" id="lv-here"></button>' : ''}<button class="btn small" type="button" data-cmd="live" id="lv-main"></button><span id="lv-missing"></span><span class="tb-flex"></span>
      <button class="btn small" type="button" id="lv-hold"></button><input type="text" class="pe-val" id="lv-note" aria-label="Note" spellcheck="false" autocomplete="off">
      <label class="lv-repeat"><input type="checkbox" id="lv-repeat"> <span></span></label><button class="btn small" type="button" data-cmd="midiSettings">MIDI Settings…</button>`;
    function render() {
      const on = isOn();
      el.dataset.state = on || (starting && state === 'searching') ? state : state === 'stopped' ? 'stopped' : 'off';
      $('#lv-main', el).textContent = session ? 'Stop' : 'Hear on K2000'; $('#lv-main', el).hidden = here || (!session && current() instanceof K.KSetup);
      $('#lv-main', el).classList.toggle('primary', !on && !E);
      $('#lv-main', el).disabled = !!busy || starting;
      if (E) { const b = $('#lv-here', el); b.textContent = here ? 'Stop' : F.hear; b.hidden = !!session; b.classList.toggle('primary', !on); b.disabled = !!busy || starting; }
      const t = $('#lv-text', el), text = statusText(); if (t.textContent !== text) { t.textContent = text; t.title = text; }
      const m = $('#lv-missing', el); m.hidden = !missing.length;
      m.innerHTML = missing.length ? `<button class="btn small" type="button" id="lv-why">${missing.length === 1 ? '1 object' + (here ? ' is' : ' does') : missing.length + ' objects' + (here ? ' are' : ' do')} ${here ? 'missing' : 'not match'}…</button>` : '';
      const h = $('#lv-hold', el); h.textContent = held ? '■ Stop Note' : '▶ Hold Note'; h.disabled = !on;
      if (document.activeElement !== $('#lv-note', el)) $('#lv-note', el).value = cfg.note;
      $('#lv-repeat', el).checked = host.label() ? cfg.selectNote : cfg.repeat; $('.lv-repeat span', el).textContent = host.label() ? 'Play a note when you select' : 'Play after each change';
    }
    async function explain() {
      if (here) { await host.dialog('Missing Objects', `<p>The ${current() instanceof K.KSetup ? 'setup' : 'program'} uses these objects, but the sound engine does not have them. Some parts can be silent:</p>${list(missing)}`, [{ label: 'OK', cancel: true, primary: true }]); return; }
      const r = await host.dialog('Objects That Do Not Match', `<p>The program plays objects that are different or missing in the K2000, so it can sound wrong or be silent there:</p><ul>${missing.map(x => '<li>' + esc(x) + '</li>').join('')}</ul>
        <p class="hint">${lacks.length ? 'KurzFiler can send the objects of this file to the K2000. You can also load this file from the disk of the K2000, into any bank, and then check again.' : 'Load the file that has these objects into the K2000 one time, into any bank. Then check again.'}</p>`,
        [{ label: 'Close', cancel: true }, { label: 'Check Again', value: 'check', primary: !lacks.length }, ...(lacks.length ? [{ label: 'Send to K2000…', value: 'send', primary: true }] : [])]);
      if (r === 'send') { declined.clear(); asked = true; }
      if (r && session && last) { checked = null; send(last); }
    }
    el.addEventListener('click', e => { if (e.target.id === 'lv-hold') hold(); else if (e.target.id === 'lv-why') explain(); });
    el.addEventListener('change', e => {
      if (e.target.id === 'lv-repeat') { cfg[host.label() ? 'selectNote' : 'repeat'] = e.target.checked; store(); }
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
    /** looks again for the objects of the program, and asks again to send the ones that are not there */
    function again() { if (!session) return; declined.clear(); checked = null; last = null; follow(); }
    window.addEventListener('pagehide', () => stop());

    return { follow, again, toggle, settings, engineSettings, isOn, where, render, openFromSynth, saveToSynth, saveSetup, readKeymap, play, letGo, gather, isInSynth, fromSynth: () => origins.size > 0, forget, keep, use, busy: () => !!busy, nameOf: (type, id) => names.get(type + '.' + id), log: () => log.slice() };
  };
})();
