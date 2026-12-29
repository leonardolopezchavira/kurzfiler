/* KurzFiler for macOS — user interface. GPL v3 or later. */
(function () {
  'use strict';
  const K = window.KRZ, M = window.K2M, P = window.K2P, C = window.K2C, S = window.K2S, U = window.K2U, F = window.KFP;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtBytes = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B';
  const isMac = F.mac;

  // ------------------------------------------------------------------ host (Electron or browser)
  const native = window.kfNative || null;
  const AUDIO_EXT = ['wav', 'wave', 'aif', 'aiff', 'aifc', 'iff', '8svx', 'svx'];
  const KRZ_EXT = ['krz', 'k25', 'k26'];
  const extOf = n => (n.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
  const baseName = p => p.split(/[\\/]/).pop();

  const host = native ? {
    native: true,
    open: (kind, multi) => native.openDialog({ kind, multi }),
    save: (defaultName, fmt) => native.saveDialog({ defaultName, fmt }),
    write: (path, data) => native.writeFile(path, data),
    writeMany: (dir, files) => native.writeFiles(dir, files),
    read: (path) => native.readFile(path),
    title: (t) => native.setTitle(t),
    menu: (states) => native.updateMenu(states),
    recent: (p) => native.addRecent(p),
    engine: native.engineLoad ? window.K2E.create({ load: ask => native.engineLoad(ask), keep: (set, data) => native.engineKeep(set, data) }) : null,
    library: native.libraryScan ? { load: () => native.libraryLoad(), choose: () => native.libraryChoose(), scan: f => native.libraryScan(f), onProgress: cb => native.onLibraryProgress(cb), show: p => native.showInFinder(p), loadMarks: () => native.libraryLoadMarks(), saveMarks: m => native.librarySaveMarks(m) } : null
  } : {
    native: false,
    open(kind, multi) {
      return new Promise(resolve => {
        const inp = $('#filepick');
        inp.multiple = !!multi;
        inp.accept = (kind === 'krz' ? KRZ_EXT : KRZ_EXT.concat(AUDIO_EXT)).map(e => '.' + e).join(',');
        inp.value = '';
        inp.onchange = async () => {
          const out = [];
          for (const f of inp.files) out.push({ name: f.name, path: null, data: new Uint8Array(await f.arrayBuffer()) });
          resolve(out);
        };
        inp.click();
      });
    },
    async save(defaultName) { return defaultName; },
    async write(name, data) { download(name, data); return true; },
    async writeMany(dir, files) { for (const f of files) download(f.name, f.data); return true; },
    read: null,
    title(t) { document.title = (t.dirty ? '• ' : '') + t.title + ' — KurzFiler'; },
    menu() { },
    recent() { },
    engine: null,
    library: null
  };
  function download(name, data) {
    const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  // the shortcuts in index.html are those of a Mac
  for (const e of $$('[title]')) e.title = F.keys(e.title);
  for (const e of $$('.menu .k')) e.textContent = F.keys(e.textContent);

  // the list for a second file is a copy of the first one
  {
    const second = $('#listpane').cloneNode(true); second.hidden = true;
    for (const n of [second, ...$$('[id]', second)]) n.id += '2';
    $('#listpane').after(second);
  }

  // ------------------------------------------------------------------ settings
  const settings = { fillMode: 'fill', fillStart: 200 };
  try { Object.assign(settings, JSON.parse(localStorage.getItem('kf-settings') || '{}')); } catch (e) { }
  function saveSettings() { try { localStorage.setItem('kf-settings', JSON.stringify(settings)); } catch (e) { } }

  // ------------------------------------------------------------------ document state
  /** a file that is open */
  const newDoc = () => { const objects = new Map(); return {
    objects, path: null, name: null, format: 'raw', saved: objects,
    undo: [], redo: [], sel: new Set(), anchor: null, filter: 'all', search: '', sort: { col: 'hash', dir: 1 },
    focusHash: null, editing: null,
    collect: false,       // a new file that gets programs from the library
    synth: false,         // the document started with programs from the K2000
    first: new Map(),     // the objects as they were in the file or in the K2000
    open: new Set(),      // side by side: the programs whose layers are shown
    layer: null,          // side by side: the selected layer { h, i }, while no object is selected
    rows: [], sig: null,  // what the list shows
    live: null            // what live.keep() returned when the user went to the other file
  }; };
  const docs = [newDoc()];   // one file, or two files side by side
  let state = docs[0];       // the active file: all commands are for this one
  const split = () => docs.length > 1;
  const otherDoc = () => docs.find(d => d !== state) || null;
  const dirty = (d = state) => d.objects !== d.saved;
  const objList = (d = state) => [...d.objects.values()];
  const docName = (d = state) => d.path ? baseName(d.path) : d.name || 'Untitled';
  /** an element of the list of a file. The list on the right has the same elements, with a 2 after the id. */
  const at = (id, d = state) => $('#' + id + (d === docs[1] ? '2' : ''));

  /**
   * apply a change: fn receives a copy of the object map and mutates it.
   * Changes in a row with the same mergeKey (one drag of a slider) are one undo step.
   */
  function change(label, fn, mergeKey) {
    const next = new Map(state.objects);
    const result = fn(next);
    if (result === false) return false;
    const last = state.undo[state.undo.length - 1];
    if (!(mergeKey && last && last.mergeKey === mergeKey && !state.redo.length && dirty())) {
      state.undo.push({ label, objects: state.objects, mergeKey });
      if (state.undo.length > 500) state.undo.shift();
    }
    state.redo = []; state.layer = null;
    state.objects = next;
    for (const h of [...state.sel]) if (!next.has(h)) state.sel.delete(h);
    update();
    return true;
  }
  function undo() {
    const u = state.undo.pop(); if (!u) return;
    state.redo.push({ label: u.label, objects: state.objects });
    state.objects = u.objects; pruneSel(); update(); toast('Undo ' + u.label);
  }
  function redo() {
    const r = state.redo.pop(); if (!r) return;
    state.undo.push({ label: r.label, objects: state.objects });
    state.objects = r.objects; pruneSel(); update(); toast('Redo ' + r.label);
  }
  function pruneSel() { for (const h of [...state.sel]) if (!state.objects.has(h)) state.sel.delete(h); }
  /** stay: true if the library stays open */
  function resetDoc(objects, path, name, format, stay) {
    state.objects = objects; state.saved = objects; state.path = path; state.name = name; state.format = format || 'raw'; state.first = new Map(objects); state.synth = false; state.collect = false;
    state.undo = []; state.redo = []; state.sel.clear(); state.anchor = null; state.focusHash = null; state.open.clear(); state.layer = null;
    stopAudio(); if (!stay) closeEditors(); if (heard) heard.kept = null; else live.forget();
    listed = null; clearTimeout(nextListed);
    update();
  }

  // ------------------------------------------------------------------ selection helpers
  const selected = () => [...state.sel].filter(h => state.objects.has(h)).sort((a, b) => a - b).map(h => state.objects.get(h));
  const selOf = cls => selected().filter(o => o instanceof cls);
  const selSamples = () => selOf(K.KSample);
  const selMonoRoot = () => selSamples().filter(s => !s.multiRoot);
  const selKeymaps = () => selOf(K.KKeymap);
  function select(hashes, keepFocus) {
    state.sel = new Set(hashes); state.layer = null;
    if (!keepFocus) state.focusHash = hashes.length ? hashes[hashes.length - 1] : null;
    state.anchor = hashes.length ? hashes[0] : null;
    update();
    if (hashes.length) scrollToHash(state.focusHash || hashes[0]);
  }

  // ------------------------------------------------------------------ table model
  /** programs, keymaps, samples and setups have their letter; all other types share one */
  const typeMark = t => `<i class="mark" aria-hidden="true">${{ 36: 'P', 37: 'K', 38: 'S', 39: 'U', 41: 'U', all: 'A' }[t] || 'O'}</i>`;
  const sizeCache = new WeakMap();
  const sizeOf = o => { let s = sizeCache.get(o); if (s === undefined) { s = o.size(); sizeCache.set(o, s); } return s; };
  /** also a setup of the K2500, which has no editor */
  const isSetup = o => o.type === K.T_SETUP || o.type === K.T_SETUP_K25;
  function visibleRows(d = state) {
    let list = objList(d);
    const f = d.filter;
    if (f === 'program') list = list.filter(o => o.type === K.T_PROGRAM);
    else if (f === 'keymap') list = list.filter(o => o.type === K.T_KEYMAP);
    else if (f === 'sample') list = list.filter(o => o.type === K.T_SAMPLE);
    else if (f === 'setup') list = list.filter(isSetup);
    else if (f === 'other') list = list.filter(o => ![36, 37, 38].includes(o.type) && !isSetup(o));
    const q = d.search.trim().toLowerCase();
    if (q) list = list.filter(o => o.name.toLowerCase().includes(q) || String(o.id) === q || o.description().toLowerCase().includes(q));
    const { col, dir } = d.sort;
    const key = {
      hash: o => o.hash, id: o => o.id * 1000 + o.type, type: o => o.typeName + String(o.id).padStart(5, '0'),
      name: o => o.name.toLowerCase(), info: o => o.description(), size: o => sizeOf(o)
    }[col] || (o => o.hash);
    list.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : a.hash - b.hash) * dir; });
    return list;
  }

  // ------------------------------------------------------------------ rendering
  function update() {
    showFront();
    if (sampleEditor.isOpen()) sampleEditor.render();
    if (keymapEditor.isOpen()) keymapEditor.render();
    if (setupEditor.isOpen()) setupEditor.render();
    if (editor.isOpen()) editor.render(); // the list is hidden and is brought up to date when the editor closes
    if (!editing()) { renderSidebar(); for (const d of docs) renderTable(false, d); renderInspector(); }
    followList(); renderStatus(); syncCommands();
    live.follow();
  }
  function renderSidebar() {
    const all = objList();
    const counts = { all: all.length, program: 0, keymap: 0, sample: 0, setup: 0, other: 0 };
    for (const o of all) { if (o.type === 36) counts.program++; else if (o.type === 37) counts.keymap++; else if (o.type === 38) counts.sample++; else if (isSetup(o)) counts.setup++; else counts.other++; }
    const items = [['all', 'All Objects', 'all'], ['program', 'Programs', 36], ['keymap', 'Keymaps', 37], ['sample', 'Samples', 38], ['setup', 'Setups', 39], ['other', 'Other', 0]];
    $('#typelist').innerHTML = items.map(([k, label, c]) =>
      `<li data-filter="${k}" class="${state.filter === k ? 'on' : ''}">${typeMark(c)}${label}<span class="n">${counts[k]}</span></li>`).join('');
    $('#side-title').textContent = split() ? 'Objects in ' + docName() : 'Objects';
    for (const d of docs) { const t = at('list-title', d); t.textContent = split() ? docName(d) : items.find(i => i[0] === d.filter)[1]; t.title = split() ? d.path || docName(d) : ''; }
    const fm = { fill: ['Fill, from ' + settings.fillStart, 'New objects get the first free numbers from ' + settings.fillStart + '.'], append: ['Append', 'Objects keep their numbers, or move to the next free one.'], merge: ['Merge', 'Objects keep their numbers and replace existing ones.'] }[settings.fillMode];
    $('#fillbox').textContent = fm[0]; $('#fillbox').title = fm[1];
    let pram = 0, ram = 0;
    for (const o of all) { pram += sizeOf(o); if (o instanceof K.KSample) ram += o.ramSize(); }
    $('#lcd-pram').textContent = fmtBytes(pram);
    $('#lcd-ram').textContent = fmtBytes(ram);
    $('#lcd-count').textContent = all.length;
  }
  function renderTable(force, d = state) {
    const sig = [d.objects, d.filter, d.search, d.sort.col, d.sort.dir, split(), [...d.open].join()], body = at('rows', d);
    if (force || !d.sig || sig.some((v, i) => v !== d.sig[i])) {
      d.sig = sig;
      const rows = d.rows = visibleRows(d);
      $$('th', at('objects', d)).forEach(th => { const on = th.dataset.sort === d.sort.col; th.classList.toggle('sorted', on); th.classList.toggle('desc', on && d.sort.dir < 0); });
      body.innerHTML = rows.map(o => `<tr data-h="${o.hash}" ${split() ? 'draggable="true"' : ''}><td class="id">${o.id}</td><td><span class="tag">${typeMark(o.type)}<span class="t">${o.typeName}</span></span></td><td class="name">${split() ? twist(d, o) : ''}${esc(o.name)}</td><td class="info">${esc(o.description())}</td><td class="size">${sizeOf(o).toLocaleString()}</td></tr>${split() && d.open.has(o.hash) ? layerRows(d, o) : ''}`).join('');
      at('empty', d).classList.toggle('show', d.objects.size === 0);
      if (d.objects.size && !rows.length) body.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:30px">No objects match.</td></tr>';
    }
    const l = pickedLayer(d);
    $$('tr[data-h]', body).forEach(tr => tr.classList.toggle('sel', d.sel.has(+tr.dataset.h)));
    $$('tr[data-l]', body).forEach(tr => tr.classList.toggle('sel', !!l && +tr.dataset.p === l.h && +tr.dataset.l === l.i));
  }

  // ---- layers in the list, while two files are side by side
  const hasLayers = o => o instanceof K.KProgram && !P.whyNotEditable(o);
  /** the selected layer { h, i } of a file, or null */
  const pickedLayer = d => { const l = d.layer, p = l && !d.sel.size && d.open.has(l.h) && d.objects.get(l.h); return p && l.i < p.numLayers() ? l : null; };
  const twist = (d, o) => hasLayers(o) ? `<button type="button" class="twist" data-twist="${o.hash}" tabindex="-1" aria-expanded="${d.open.has(o.hash)}" aria-label="Layers of ${esc(o.name)}" title="Show the layers"><svg viewBox="0 0 10 10"><path d="M3.5 1.5 7 5 3.5 8.5"/></svg></button>` : '<i class="twist"></i>';
  /** what the user reads for a layer: [name, details] */
  function layerText(d, p, i) {
    const [lo, hi] = P.LAYER_FIELDS.range, id = P.get(p, i, P.LAYER_FIELDS.keymap[0]), alg = P.get(p, i, P.ALGORITHM), k = d.objects.get(K.makeHash(id, K.T_KEYMAP));
    const name = !P.usesKeymap(alg) ? 'Oscillators' : !id ? 'No keymap' : (k && k.name) || P.romKeymapName(id) || 'Keymap ' + id;
    return [name, K.noteName(P.get(p, i, lo)) + ' – ' + K.noteName(P.get(p, i, hi)) + ' · Alg ' + alg];
  }
  const layerRows = (d, p) => !hasLayers(p) ? '' : Array.from({ length: p.numLayers() }, (_, i) => { const [name, info] = layerText(d, p, i); return `<tr class="layer" draggable="true" data-p="${p.hash}" data-l="${i}"><td></td><td></td><td class="name">Layer ${i + 1} · ${esc(name)}</td><td class="info">${esc(info)}</td><td></td></tr>`; }).join('');
  function showLayers(d, h, on) { if (on) d.open.add(h); else d.open.delete(h); update(); }
  function renderStatus() {
    const name = docName();
    $('#st-file').textContent = name; $('#st-file').title = state.path || name;
    $('#st-dirty').hidden = !dirty();
    $('#tb-save').textContent = toSynth() ? 'Save to K2000…' : 'Save to File';
    for (const d of docs) {
      const n = d.sel.size;
      at('st-sel', d).textContent = n ? n + ' of ' + d.objects.size + ' selected' : pickedLayer(d) ? 'Layer ' + (d.layer.i + 1) + ' selected' : split() ? d.objects.size + (d.objects.size === 1 ? ' object' : ' objects') : '';
      at('st-edited', d).hidden = !split() || !dirty(d); at('listpane', d).classList.toggle('active', d === state);
    }
    host.title({ title: name, path: state.path, dirty: docs.some(dirty) });
  }
  function scrollToHash(h) {
    const tr = $(`tr[data-h="${h}"]`, at('rows'));
    if (tr) tr.scrollIntoView({ block: 'nearest' });
  }

  // ------------------------------------------------------------------ inspector
  let inspectorKey = null;
  let veloTab = 0, subSound = 0;
  function renderInspector() {
    const el = $('#inspector');
    if (split()) { el.innerHTML = ''; inspectorKey = null; veloTab = 0; subSound = 0; return; } // the second file has its place
    const sel = selected();
    if (sel.length !== 1) {
      inspectorKey = null;
      if (!state.objects.size) { el.innerHTML = '<div class="insp-empty"><p>Open a file to see its programs, keymaps and samples.</p></div>'; return; }
      if (!sel.length) {
        el.innerHTML = `<div class="insp-empty"><div class="big">${state.objects.size}</div><p>objects in this file.<br>Select one to see its details.</p></div>`;
        return;
      }
      const bytes = sel.reduce((a, o) => a + sizeOf(o), 0), ram = sel.reduce((a, o) => a + (o.ramSize ? o.ramSize() : 0), 0);
      el.innerHTML = `<div class="insp-head"><div><div class="insp-title">${sel.length} objects selected</div><div class="insp-sub">${fmtBytes(bytes)} program RAM · ${fmtBytes(ram)} sample RAM</div></div></div>
        <div class="card"><h4>Actions</h4><div class="actions">${actionButtons()}</div></div>`;
      return;
    }
    const o = sel[0];
    const key = o.hash + ':' + (o === state.objects.get(o.hash) ? sizeOf(o) : 0) + ':' + o.name;
    if (inspectorKey && inspectorKey.obj === o) { refreshActions(); return; }
    inspectorKey = { obj: o };
    veloTab = 0; subSound = 0;
    const head = `<div class="insp-head"><div><div class="insp-title">${esc(o.name) || '<i>unnamed</i>'}</div><div class="insp-sub">${o.typeName} ${o.id} · ${sizeOf(o).toLocaleString()} bytes</div></div></div>` + (pickedProgram() ? `<div class="insp-hear">${host.engine ? `<button class="btn" type="button" data-cmd="hearListed">${F.hear}</button>` : ''}<button class="btn" type="button" data-cmd="hearListedSynth">Hear on K2000</button></div>` : '') + (isEnabled('editProgram') ? '<button class="btn edit" data-cmd="editProgram">Edit Program</button>' : isEnabled('editKeymap') ? '<button class="btn edit" data-cmd="editKeymap">Edit Keymap</button>' : isEnabled('editSample') ? '<button class="btn edit" data-cmd="editSample">Edit Sample</button>' : isEnabled('editSetup') ? '<button class="btn edit" data-cmd="editSetup">Edit Setup</button>' : '');
    let body = '';
    if (o instanceof K.KSample) body = sampleInspector(o);
    else if (o instanceof K.KKeymap) body = keymapInspector(o);
    else if (o instanceof K.KProgram) body = programInspector(o);
    else if (o instanceof K.KSetup && !o.problem) body = setupInspector(o);
    else body = `<div class="card"><h4>${o.typeName}</h4><p class="hint">KurzFiler keeps this object exactly as it is when saving. Object type ${o.type}.</p></div>` + usersCard(o);
    el.innerHTML = head + body + `<div class="card"><h4>Actions</h4><div class="actions" id="insp-actions">${actionButtons()}</div></div>`;
    if (o instanceof K.KSample) drawWave(o);
    if (o instanceof K.KKeymap) drawKeyboard(o);
    void key;
  }
  function refreshActions() { const a = $('#insp-actions'); if (a) a.innerHTML = actionButtons(); }
  function actionButtons() {
    const b = (cmd, label) => commands[cmd].enabled() ? `<button class="btn small" data-cmd="${cmd}">${label}</button>` : '';
    return [b('rename', 'Rename…'), b('duplicateProgram', 'Duplicate Program'), b('duplicateKeymap', 'Duplicate Keymap'), b('duplicateSetup', 'Duplicate Setup'), selOf(K.KProgram).length ? b('newSetup', 'New Setup') : '', b('setRoot', 'Set Root Key…'), b('guessRoot', 'Guess Root'), b('newInstrument', 'New Instrument…'), b('newDrumset', 'New Drumset…'),
      b('compact', 'Compact Keymap'), b('velosplit', 'Velocity Split…'), b('selectDependants', 'Select Dependants'), b('selectUsers', 'Select Users'),
      b('exportWav', 'Export WAV…'), b('saveSelected', 'Save Selected…'), b('delete', 'Delete')].join('');
  }
  function linkItem(h, extra) {
    const o = state.objects.get(h);
    if (!o) return `<li><span class="missing">${K.typeName(h)} ${K.hashID(h)} — not in this file</span>${extra ? '<span class="r">' + extra + '</span>' : ''}</li>`;
    return `<li>${typeMark(o.type)}<a data-goto="${h}">${o.id} ${esc(o.name)}</a><span class="r">${extra || esc(o.description())}</span></li>`;
  }
  function usersCard(o) {
    const u = K.users(state.objects, o.hash);
    return `<div class="card"><h4>Used by</h4>${u.length ? '<ul class="linklist">' + u.map(h => linkItem(h)).join('') + '</ul>' : '<p class="hint">Nothing in this file uses it.</p>'}</div>`;
  }
  function sampleInspector(s) {
    const h = s.headers[s.soundIndexes()[0]] || s.headers[0];
    const sounds = s.soundIndexes();
    const sub = sounds.length > 1 ? `<div class="subsel" id="subsel">${sounds.map((hi, i) => `<button type="button" data-sub="${i}" class="${i === 0 ? 'on' : ''}">${K.noteName(s.headers[hi].rootkey)}</button>`).join('')}</div>` : '';
    return `<div class="card"><h4>Waveform</h4>${sub}<canvas class="wave" id="wave" width="600" height="240"></canvas>
      <div class="wave-tools"><button class="btn small" id="play" type="button">▶ Play</button><label><input type="checkbox" id="loopplay" checked> Loop</label><span class="hint" id="wave-info"></span></div></div>
      <div class="card"><h4>Sample</h4><dl class="kv" id="sample-kv">${sampleKV(s, h)}</dl></div>` + usersCard(s);
  }
  function sampleKV(s, h) {
    const rate = h.sampleRate, frames = h.frames;
    const rows = [
      ['Channels', s.stereo ? 'Stereo' : 'Mono'], ['Root key', K.noteName(h.rootkey) + ' (' + h.rootkey + ')'],
      ['Sample rate', (Math.round(rate * 10) / 10).toLocaleString() + ' Hz'], ['Length', frames.toLocaleString() + ' samples · ' + (frames / rate).toFixed(2) + ' s'],
      ['Loop', h.looped ? 'On · ' + h.sampleLoopStart.toLocaleString() + ' – ' + h.sampleEnd.toLocaleString() : 'Off'],
      ['Alt start', h.altSampleStart.toLocaleString()], ['Sounds', s.soundIndexes().length + (s.multiRoot ? ' (multi-root)' : '')],
      ['Sample RAM', fmtBytes(s.ramSize())]
    ];
    if (!h.needsLoad) rows.push(['Data', 'In ROM / not in this file']);
    return rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
  }
  function keymapInspector(k) {
    const tabs = '<div class="velo-tabs" id="velotabs">' + K.LEVEL_NAMES.map((n, i) => `<button type="button" data-velo="${i}" class="${i === veloTab ? 'on' : ''}" title="Velocity level ${n} uses map ${k.velo[i] + 1}">${n}</button>`).join('') + '</div>';
    const deps = k.dependants();
    return `<div class="card"><h4>Keyboard</h4>${tabs}<div class="kbd" id="kbd"></div><div class="kbd-legend"><span>C0</span><span>G10</span></div><p class="hint" id="kbd-info">Click a key to hear what it plays.</p></div>
      <div class="card"><h4>Keymap</h4><dl class="kv">${[['Velocity levels', k.numLevels()], ['Entries', k.entriesPerVel + 1 + ' × ' + k.centsPerEntry + ' cents'], ['Mode', k.compactable ? 'One sample per key (' + k.method + ')' : 'Single sample (' + k.method + ')'], ['Samples used', deps.length]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></div>
      <div class="card"><h4>Uses samples</h4>${deps.length ? '<ul class="linklist">' + deps.map(h => linkItem(h)).join('') + '</ul>' : '<p class="hint">No samples.</p>'}</div>` + usersCard(k);
  }
  function programInspector(p) {
    const deps = p.dependants();
    const m = p.mode();
    const req = m >= 4 ? 'K2500 / K2600 with KDFX' : m === 3 ? 'K2500 or K2600' : 'K2000 or later';
    return `<div class="card"><h4>Program</h4><dl class="kv">${[['Layers', p.numLayers()], ['Mode', m], ['Runs on', req]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
      ${p.problem ? '<p class="hint">This program has data that KurzFiler does not know. It is kept exactly as it is.</p>' : ''}${m > 2 ? '<p class="hint">Saving as K2000 removes the K2500/KDFX parts' + (m > 3 ? '; saving as K2500 without KDFX removes the KDFX parts.' : '.') + '</p>' : ''}</div>
      <div class="card"><h4>Uses keymaps</h4>${deps.length ? '<ul class="linklist">' + deps.map(h => linkItem(h)).join('') + '</ul>' : '<p class="hint">Uses only ROM keymaps, or none.</p>'}</div>` + usersCard(p);
  }
  function setupInspector(s) {
    const zone = z => {
      const id = U.get(s, z, 'program'), h = K.makeHash(id, K.T_PROGRAM), keys = K.noteName(U.get(s, z, 'low')) + ' – ' + K.noteName(U.get(s, z, 'high')), rom = !state.objects.has(h) && U.romProgramName(id);
      return !U.isOn(s, z) ? '' : rom || !id ? `<li>${typeMark(K.T_PROGRAM)}${id ? id + ' ' + esc(rom) : 'No program'}<span class="r">${keys}</span></li>` : linkItem(h, keys);
    };
    const e = U.get(s, U.ALL, 'effect'), own = state.objects.get(P.effectHash(e)), name = own ? own.name : P.romEffectName(e) || 'not in this file';
    return `<div class="card"><h4>Zones</h4><ul class="linklist">${U.zones.map(zone).join('') || '<li>All zones are off</li>'}</ul></div>
      <div class="card"><h4>Effect</h4><dl class="kv"><dt>Effect</dt><dd>${e ? P.effectID(e) + ' ' + esc(name) : 'None'}</dd><dt>Wet/Dry mix</dt><dd>${U.text('mix', U.get(s, U.ALL, 'mix'))}</dd></dl></div>`;
  }

  // waveform
  const peakCache = new WeakMap();
  function peaks(h, w) {
    let c = peakCache.get(h); if (c && c.w === w) return c;
    const d = h.data; const n = d ? d.length >> 1 : 0;
    const mins = new Float32Array(w), maxs = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      const a = Math.floor(x * n / w), b = Math.max(a + 1, Math.floor((x + 1) * n / w));
      let lo = 1, hi = -1;
      const step = Math.max(1, Math.floor((b - a) / 400));
      for (let i = a; i < b && i < n; i += step) { let v = (d[2 * i] << 8) | d[2 * i + 1]; if (v > 32767) v -= 65536; v /= 32768; if (v < lo) lo = v; if (v > hi) hi = v; }
      mins[x] = lo > hi ? 0 : lo; maxs[x] = lo > hi ? 0 : hi;
    }
    c = { w, mins, maxs }; peakCache.set(h, c); return c;
  }
  function drawWave(s) {
    const cv = $('#wave'); if (!cv) return;
    const hi = s.soundIndexes()[subSound] || 0;
    const h = s.headers[hi];
    const ctx = cv.getContext('2d'); const W = cv.width, H = cv.height;
    const css = getComputedStyle(document.documentElement);
    ctx.clearRect(0, 0, W, H);
    const n = h.data ? h.data.length >> 1 : 0;
    const chans = s.stereo ? [h, s.headers[hi + 1]] : [h];
    if (h.looped && n) {
      ctx.fillStyle = css.getPropertyValue('--loop');
      const x0 = h.sampleLoopStart / n * W, x1 = (h.sampleEnd + 1) / n * W;
      ctx.fillRect(x0, 0, Math.max(1, x1 - x0), H);
    }
    ctx.fillStyle = css.getPropertyValue('--wave');
    chans.forEach((c, ci) => {
      if (!c || !c.data) return;
      const band = H / chans.length, mid = band * ci + band / 2;
      const p = peaks(c, W);
      for (let x = 0; x < W; x++) { const y0 = mid - p.maxs[x] * band / 2 * .92, y1 = mid - p.mins[x] * band / 2 * .92; ctx.fillRect(x, y0, 1, Math.max(1, y1 - y0)); }
    });
    if (!n) { ctx.fillStyle = css.getPropertyValue('--muted'); ctx.font = '22px -apple-system, "Segoe UI", sans-serif'; ctx.fillText('No sample data in this file', 20, H / 2); }
    const kv = $('#sample-kv'); if (kv) kv.innerHTML = sampleKV(s, h);
  }

  // keyboard
  function drawKeyboard(k) {
    const el = $('#kbd'); if (!el) return;
    const map = k.maps[k.velo[veloTab]] || [];
    const n = Math.min(128, map.length);
    const isBlack = i => [1, 3, 6, 8, 10].includes(i % 12);
    let whites = 0; for (let i = 0; i < n; i++) if (!isBlack(i)) whites++;
    const ww = 100 / whites;
    const colors = new Map(); const palette = ['#13896b', '#8c5a3c', '#c07a12', '#7a4fd0', '#c03a7c', '#5c8a1a', '#b5462a', '#1f8fa6'];
    const colorFor = (e) => { if ((k.method & 1) && e.ss === 0) return null; const s = k.entrySample(e); const key = s.sid + ':' + s.ss; if (!colors.has(key)) colors.set(key, palette[colors.size % palette.length]); return colors.get(key); };
    let html = '', wi = 0;
    for (let i = 0; i < n; i++) {
      const c = colorFor(map[i]);
      if (!isBlack(i)) {
        html += `<div class="k w" data-key="${i}" style="left:${wi * ww}%;width:${ww}%;background:${c ? c + '55' : 'transparent'}"></div>`; wi++;
      } else {
        html += `<div class="k b" data-key="${i}" style="left:${wi * ww - ww * .3}%;width:${ww * .6}%;${c ? 'box-shadow: inset 0 -6px 0 ' + c : ''}"></div>`;
      }
    }
    el.innerHTML = html;
  }

  // ------------------------------------------------------------------ audio
  let actx = null, playing = null;
  function playChanged() { const b = $('#play'); if (b) b.textContent = playing ? '■ Stop' : '▶ Play'; sampleEditor.played(); }
  function stopAudio() { if (playing) { try { playing.stop(); } catch (e) { } playing = null; playChanged(); } }
  /** plays one or two channels: { rate, cents, volume, loop: [from, to] in values or null, from, frames } */
  function startSound(L, R, { rate, cents = 0, volume = 0, loop = null, from = 0, frames }) {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    rate = Math.min(384000, Math.max(3000, rate));
    const buf = actx.createBuffer(R ? 2 : 1, L.length, rate);
    buf.copyToChannel(L, 0); if (R) buf.copyToChannel(R.length === L.length ? R : L, 1);
    const src = actx.createBufferSource(); src.buffer = buf;
    src.playbackRate.value = Math.pow(2, cents / 1200);
    if (loop) { src.loop = true; src.loopStart = loop[0] / rate; src.loopEnd = (loop[1] + 1) / rate; }
    const g = actx.createGain(); g.gain.value = .9 * Math.min(4, Math.pow(10, volume / 20)); src.connect(g).connect(actx.destination);
    src.onended = () => { if (playing === src) { playing = null; playChanged(); } };
    if (loop || frames === undefined) src.start(0, from / rate); else src.start(0, from / rate, frames / rate);
    playing = src; playChanged();
  }
  function playHeader(s, hi, cents, loop, volume = 0) {
    stopAudio();
    const h = s.headers[hi]; if (!h || !h.data || !h.data.length) { toast('This sample has no audio data in the file.'); return; }
    startSound(h.toFloat(), s.stereo && s.headers[hi + 1] ? s.headers[hi + 1].toFloat() : null, { rate: h.sampleRate, cents, volume, loop: loop && h.looped && h.sampleLoopStart < h.sampleEnd ? [h.sampleLoopStart, h.sampleEnd] : null });
    const src = playing; if (src.loop) setTimeout(() => { if (playing === src) stopAudio(); }, 8000);
  }

  // ------------------------------------------------------------------ program editor
  const editor = window.createProgramEditor($('#editor'), {
    head: $('.tb-edit'),
    objects: () => state.objects, change, toast: (...a) => toast(...a), dialog: (...a) => dialog(...a),
    rename: (h, name) => renameObjects([[h, name]]), synthName: (type, id) => live.nameOf(type, id), editKeymap, covered: () => keymapEditor.isOpen() || sampleEditor.isOpen(),
    closed: () => editorClosed()
  });

  // ------------------------------------------------------------------ setup editor
  /** The program editor can be in front of it. The setup editor then stays open behind it. */
  const setupEditor = window.createSetupEditor($('#setupeditor'), {
    head: $('.tb-setup'),
    objects: () => state.objects, change, toast: (...a) => toast(...a), dialog: (...a) => dialog(...a), rename: (h, name) => renameObjects([[h, name]]),
    editProgram: h => openProgram(h), closed: () => editorClosed()
  });
  const openSetup = h => { stopAudio(); if (setupEditor.open(h)) update(); };
  function openProgram(h) { stopAudio(); document.body.classList.remove('setting'); editor.open(h); update(); }
  /** shows the parts of the editor that is in front */
  function showFront() {
    document.body.classList.toggle('setting', setupEditor.isOpen() && !editor.isOpen());
    $('#pe-back').textContent = setupEditor.isOpen() ? '‹ Setup' : '‹ Objects';
  }

  // ------------------------------------------------------------------ keymap editor
  /** It can be in front of the program editor, which then stays open behind it. */
  const keymapEditor = window.createKeymapEditor($('#keymapeditor'), {
    head: $('.tb-keymap'),
    objects: () => state.objects, change, toast: (...a) => toast(...a), dialog: (...a) => dialog(...a), rename: (h, name) => renameObjects([[h, name]]),
    hearIn: () => live.follow(),
    /** plays a key on the K2000 if it is connected, or else on the Mac */
    play(e, key, level) {
      const note = M.noteOf(key); if (note < 128 && live.play(note, 16 * level + 8)) return;
      const s = e.ss ? state.objects.get(K.makeHash(e.sid & 1023, K.T_SAMPLE)) : null; if (!(s instanceof K.KSample)) return stopAudio();
      const i = Math.max(0, Math.min(s.headers.length - 1, e.ss - 1)); playHeader(s, i, (note - s.headers[i].rootkey) * 100 + e.tuning, true, e.vol / 2);
    },
    /** imports one audio file as a sample; assign(number, sound) returns the keymap that plays it */
    async importSample(assign) {
      const h = keymapEditor.hash(), [f] = await host.open('audio', false) || []; if (!f || keymapEditor.hash() !== h) return;
      let s; try { if (K.detectKind(f.data) === 'krz') throw new Error('This is a Kurzweil file. Use Import in the list of objects.'); s = K.parseAudio(f.data, f.name); } catch (e) { return alertBox('Could not import', `<p><b>${esc(f.name)}</b></p><p>${esc(e.message)}</p>`); }
      if (s.importWarning) toast(f.name + ': ' + s.importWarning, true);
      const c = s.clone(); c.hash = freeHash(K.T_SAMPLE);
      change('Import Sample', m => { m.set(c.hash, c); m.set(h, assign(c.id, 1)); });
      toast('Imported ' + c.name + ' as sample ' + c.id);
    },
    /** takes a sample out of the keymap, and out of the file too if the user wants that and no other keymap uses it */
    async removeSample(sid, name, places) {
      const h = keymapEditor.hash(), sh = K.makeHash(sid, K.T_SAMPLE), others = K.users(state.objects, sh).filter(x => x !== h).map(x => state.objects.get(x)), mine = state.objects.has(sh), keys = [...new Set(places)];
      const r = await dialog('Remove Sample', `<p>Remove sample <b>${sid} ${esc(name)}</b> from this keymap? These keys become silent: ${keys.slice(0, 6).join(', ')}${keys.length > 6 ? ' and ' + (keys.length - 6) + ' more' : ''}.</p>${!mine ? '' : others.length ? `<p class="hint">The sample stays in the file, because ${others.length === 1 ? 'keymap ' + others[0].id + ' ' + esc(others[0].name) + ' uses' : others.length + ' other keymaps use'} it.</p>` : '<label class="lv-check"><input type="checkbox" id="ke-delete" checked><span>Also delete the sample from the file<small>No other keymap uses it.</small></span></label>'}`,
        [{ label: 'Cancel', cancel: true }, { label: 'Remove', primary: true, collect: b => ({ all: !!$('#ke-delete:checked', b) }) }]);
      if (!r || keymapEditor.hash() !== h) return;
      change('Remove Sample', m => { m.set(h, M.removeSample(m.get(h), sid)); if (r.all) m.delete(sh); });
      toast('Removed sample ' + sid + (r.all ? ' from the keymap and the file' : ' from the keymap'));
    },
    editSample(h, sound) { openSample(h, sound); },
    copyFor(program, h) {
      const k = copyKeymap(program, h); keymapEditor.close(); openKeymap(k, program);
    },
    closed: () => { if (editor.isOpen()) editor.render(true); editorClosed(); }
  });
  /** the editor in front was closed: shows what was behind it */
  function editorClosed() {
    document.body.classList.toggle('editing', editing()); if (!editing()) live.letGo(); update();
    if (!editing()) { if (state.focusHash !== null) scrollToHash(state.focusHash); at('tablewrap').focus(); }
  }

  // ------------------------------------------------------------------ sample editor
  /** It can be in front of the keymap editor, which then stays open behind it. */
  const sampleEditor = window.createSampleEditor($('#sampleeditor'), {
    head: $('.tb-sample'),
    objects: () => state.objects, change, toast: (...a) => toast(...a), dialog: (...a) => dialog(...a), rename: (h, name) => renameObjects([[h, name]]),
    back: () => keymapEditor.isOpen() ? '‹ Keymap' : '‹ Objects',
    play(v) {
      stopAudio(); const float = d => Float32Array.from({ length: d.length >> 1 }, (_, i) => S.value(d, i) / 32768);
      startSound(float(v.channels[0]), v.channels[1] ? float(v.channels[1]) : null, { rate: v.rate, from: v.start, frames: v.end - v.start + 1, loop: S.loops(v) ? [v.loop, v.end] : null });
      playsFrom = v.channels[0];
    },
    /** the loop of the sound that plays follows the points */
    adjust(v) {
      if (playsFrom !== v.channels[0] || playing.loop !== S.loops(v)) return stopAudio();
      if (playing.loop) { const rate = playing.buffer.sampleRate; playing.loopStart = v.loop / rate; playing.loopEnd = (v.end + 1) / rate; }
    },
    stop: () => stopAudio(), playing: () => !!playing,
    closed: () => { editorClosed(); if (keymapEditor.isOpen()) keymapEditor.render(); }
  });
  let playsFrom = null;          // the sound that the sample editor plays
  const openSample = (h, sound) => { stopAudio(); if (sampleEditor.open(h, sound)) update(); };

  /** a number that no object has, and that no setup, program or keymap uses for an object that is only in the K2000 */
  function freeHash(type) {
    const used = new Set(state.objects.keys()); for (const o of state.objects.values()) if (o instanceof K.KSetup || o instanceof K.KProgram || o instanceof K.KKeymap) for (const h of o.dependants()) used.add(h);
    for (const from of [Math.max(200, settings.fillStart), 200]) for (let id = from; id < 1000; id++) if (!used.has(K.makeHash(id, type))) return K.makeHash(id, type);
    throw new Error('No free object number left for ' + K.typeName(K.makeHash(200, type)) + 's.');
  }
  /** gives a program its own copy of a keymap: the hash of the copy */
  function copyKeymap(program, h) {
    const c = state.objects.get(h).clone(); c.hash = freeHash(K.T_KEYMAP);
    change('Copy Keymap', m => { m.set(c.hash, c); m.set(program, m.get(program).withLinks(new Map([[h, c.hash]]))); });
    toast('This program now uses keymap ' + c.id + ', which is a copy of ' + K.hashID(h)); return c.hash;
  }
  /** opens a keymap from a program. If other programs use it too, the user chooses if they get the changes. */
  async function openShared(h, program) {
    const others = K.users(state.objects, h).map(x => state.objects.get(x)).filter(p => p instanceof K.KProgram && p.hash !== program);
    if (!others.length || M.whyNotEditable(state.objects.get(h))) return openKeymap(h, program);
    const r = await dialog('Other Programs Use This Keymap', `<p>Keymap ${K.hashID(h)} is also in ${others.length === 1 ? 'this program' : 'these programs'}:</p><ul>${others.slice(0, 5).map(p => `<li>${p.id} ${esc(p.name)}</li>`).join('')}${others.length > 5 ? `<li>and ${others.length - 5} more</li>` : ''}</ul><p>With a copy, your changes go only to the program that you edit.</p>`,
      [{ label: 'Change All Programs', value: 'all', left: true }, { label: 'Cancel', cancel: true }, { label: 'Use a Copy', value: 'copy', primary: true }]);
    if (!r || editor.hash() !== program || !state.objects.has(h)) return;
    openKeymap(r === 'copy' ? copyKeymap(program, h) : h, program);
  }
  const openKeymap = (h, program) => { stopAudio(); if (keymapEditor.open(h, program)) update(); };
  /** opens a keymap of a program; if the file does not have it, the K2000 can send it */
  async function editKeymap(program, id) {
    if (!id) return toast('This layer has no keymap.');
    const h = K.makeHash(id, K.T_KEYMAP); if (state.objects.has(h)) return openShared(h, program);
    const rom = P.romKeymapName(id), name = rom || live.nameOf(133, id);
    const r = await dialog('Read the Keymap from the K2000?', `<p>Keymap ${id}${name ? ' (' + esc(name) + ')' : ''} is ${rom ? 'built into the K2000' : 'not in this file'}. KurzFiler can read it from your K2000 through MIDI${rom ? ' and make a copy that you can edit. This program then uses the copy' : ''}.</p>`,
      [{ label: 'Cancel', cancel: true }, { label: 'Read Keymap', primary: true }]);
    if (!r) return;
    const got = await live.readKeymap(id); if (!got || editor.hash() !== program) return;
    const k = got.keymap; if (!got.inRam) k.hash = freeHash(K.T_KEYMAP);
    change('Read Keymap', m => { m.set(k.hash, k); if (k.hash !== h) m.set(program, relink(m.get(program), id, k.id)); });
    if (got.inRam) state.first.set(k.hash, k);
    openKeymap(k.hash, program);
  }
  /** the program with another number for one of its keymaps */
  function relink(p, id, to) {
    const [k1, , k2] = P.LAYER_FIELDS.keymap;
    for (let l = 0; l < p.numLayers(); l++) for (const fd of [k1, k2]) if (P.get(p, l, fd) === id) p = P.set(p, l, fd, to);
    return p;
  }
  const editing = () => setupEditor.isOpen() || editor.isOpen() || keymapEditor.isOpen() || sampleEditor.isOpen();
  const commitEditors = () => { sampleEditor.commit(); keymapEditor.commit(); editor.commit(); setupEditor.commit(); };
  const closeEditors = () => { sampleEditor.close(); keymapEditor.close(); editor.close(); setupEditor.close(); library.close(); };

  // ------------------------------------------------------------------ library
  /** The program of the library that plays on the K2000: { path, objects, program, kept }. kept is what the K2000 connection knows about the open file. */
  let heard = null, nextHeard = null;   // nextHeard: the timer for the program that the user selected
  /** the objects of a file of the library; null if KurzFiler cannot read it */
  async function readFromLibrary(path) {
    if (heard && heard.path === path) return heard.objects;
    let f; try { f = await host.read(path); } catch (e) { alertBox('Could not open the file', `<p><b>${esc(baseName(path))}</b></p><p>The file is not there any more, or KurzFiler cannot read it. Click <b>Look for New Files</b>.</p>`); return null; }
    try { return K.parseKRZ(f.data).objects; } catch (e) { alertBox('Could not open the file', `<p><b>${esc(baseName(path))}</b></p><p>${esc(e.message)}</p>`); return null; }
  }
  const isChanged = () => alertBox('The file changed', '<p>This program is not in the file any more. Click <b>Look for New Files</b>.</p>');
  /** the K2000 connection goes back to the open file */
  function endHearing() { clearTimeout(nextHeard); if (!heard) return; const { kept } = heard; heard = null; live.use(kept); live.follow(); }

  // ------------------------------------------------------------------ hearing a program of the list
  /** The program of the list that the bar plays: { doc, hash }, or null while the bar is not necessary. A keymap or sample that the user selects does not change it. */
  let listed = null, nextListed = null;   // nextListed: the timer for the program that the user selected
  let wantsNote = null;                   // the program that the user started with a button, until they go to something else. All others make no sound by themselves.
  /** the hash of the selected program of the list, if KurzFiler can play it; or null */
  function pickedProgram() { const h = state.sel.size === 1 && !editing() && !library.isOpen() ? [...state.sel][0] : null, p = h !== null && state.objects.get(h); return p instanceof K.KProgram && !P.whyNotEditable(p) ? h : null; }
  const listedProgram = () => { const p = listed && listed.doc === state && !editing() && !library.isOpen() && state.objects.get(listed.hash); return p instanceof K.KProgram && !P.whyNotEditable(p) ? p : null; };
  /** The bar follows the selection when it is there. Side by side, it is always there, because these programs have no other button. */
  function followList() {
    clearTimeout(nextListed); if (!listedProgram()) wantsNote = null;
    const hash = pickedProgram(), doc = state; if (hash === null || !(listed || split() || live.isOn())) return;
    if (!live.isOn() || !listedProgram()) { if (!listed || listed.doc !== doc || listed.hash !== hash) wantsNote = null; listed = { doc, hash }; return; }
    // the arrow keys can go through many programs, and only the last one is loaded
    if (listed.hash !== hash) nextListed = setTimeout(() => { if (doc !== state || pickedProgram() !== hash) return; listed = { doc, hash }; wantsNote = null; live.follow(); }, 250);
  }
  /** plays the selected program with the sound engine ('here') or the K2000 ('synth'), and does not open it */
  async function hearListed(where) {
    const hash = pickedProgram(); if (hash === null) return;
    clearTimeout(nextListed); stopAudio();
    const before = listedProgram(), p = state.objects.get(hash); listed = { doc: state, hash }; wantsNote = p;
    if (live.where() === where && before === p) { live.again(); live.play(); return; }
    live.follow();
    if (live.where() !== where) await live.toggle(where);
  }

  /** It takes the place of the list of objects, and only when no editor is open. */
  const library = window.createLibrary($('#library'), {
    toolbar: $('#toolbar'), host: host.library, hereText: host.engine ? F.hear : '', toast: (...a) => toast(...a), dialog: (...a) => dialog(...a), fmtBytes,
    /** opens a file and selects one of its programs */
    async open(path, id) {
      if (!await askSaveChanges('opening another file')) return;
      let f; try { f = await host.read(path); } catch (e) { return alertBox('Could not open the file', `<p><b>${esc(baseName(path))}</b></p><p>The file is not there any more, or KurzFiler cannot read it. Click <b>Look for New Files</b>.</p>`); }
      await openFiles([f]); if (state.path !== f.path) return;
      const h = K.makeHash(id, K.T_PROGRAM); if (!state.objects.has(h)) return;
      state.filter = 'all'; state.search = ''; at('search').value = ''; select([h]); at('tablewrap').focus();
    },
    /** plays a program with the sound engine ('here') or the K2000 ('synth'), and does not open its file */
    async hear(path, id, where) {
      clearTimeout(nextHeard);
      const wait = () => live.busy() && (toast('KurzFiler still uses the K2000.', true), true); if (wait()) return;
      const objects = await readFromLibrary(path); if (!objects || !library.isOpen() || wait()) return;
      const p = objects.get(K.makeHash(id, K.T_PROGRAM)); if (!p) return isChanged();
      const why = P.whyNotEditable(p); if (why) return alertBox('KurzFiler cannot send this program', `<p>${esc(why)}</p>`);
      const kept = heard ? heard.kept : live.keep();
      if (!heard || heard.objects !== objects) live.use(null); // the numbers of the objects are those of a different file
      if (live.where() === where && heard && heard.program === p) { heard.quiet = false; live.again(); live.play(); return; }
      heard = { path, objects, program: p, kept, quiet: false }; syncCommands(); live.follow();
      if (live.where() !== where) await live.toggle(where);
    },
    /** While the K2000 plays programs of the library, it also plays the program that the user selects. No window opens for this. The sound engine also does this for programs with samples, because it loads them quickly. */
    selected(path, id, builtIn) {
      clearTimeout(nextHeard); if (!path || !(builtIn || live.where() === 'here') || !heard || !live.isOn()) return;
      const timer = nextHeard = setTimeout(async () => {
        const ready = () => timer === nextHeard && heard && live.isOn() && !live.busy() && !$('#dlg').open;
        if (!ready()) return;
        let objects = heard.path === path ? heard.objects : null;
        if (!objects) { try { objects = K.parseKRZ((await host.read(path)).data).objects; } catch (e) { return; } if (!ready()) return; }
        const p = objects.get(K.makeHash(id, K.T_PROGRAM)); if (!p || p === heard.program || P.whyNotEditable(p)) return;
        if (heard.objects !== objects) live.use(null);
        heard = { path, objects, program: p, kept: heard.kept, quiet: true }; live.follow();
      }, 250);
    },
    /** adds a program to a new file, with the objects that it uses */
    async add(path, id) {
      const objects = await readFromLibrary(path); if (!objects) return;
      const h = K.makeHash(id, K.T_PROGRAM); if (!objects.has(h)) return isChanged();
      const isNew = !state.collect, target = isNew ? new Map() : state.objects; let plan;
      try { plan = C.copy(objects, [h], target, settings.fillMode === K.FILL.MERGE ? K.FILL.FILL : settings.fillMode, settings.fillStart); } catch (e) { return alertBox('Could not add the program', `<p>${esc(e.message)}</p>`); }
      if (isNew) { if (!await askSaveChanges('starting a new file')) return; resetDoc(new Map(), null, null, 'raw', true); state.collect = true; }
      const name = objects.get(h).name;
      if (plan.objects.size) change('Add ' + name, m => { for (const [x, o] of plan.objects) m.set(x, o); });
      select(plan.roots); update();
      toast(!plan.objects.size ? name + ' is already in the file' : 'Added ' + countText(plan.objects.values()) + (isNew ? ' to a new file' : ''));
      const l = plan.missing; if (l.length) toast(`${name} uses ${l.slice(0, 3).map(m => K.typeName(m.hash).toLowerCase() + ' ' + K.hashID(m.hash)).join(', ')}${l.length > 3 ? ' and ' + (l.length - 3) + ' more objects' : ''}, which ${l.length === 1 ? 'is' : 'are'} not in ${baseName(path)}.`, true);
    },
    collecting: () => state.collect ? objList().filter(o => o instanceof K.KProgram).length : null,
    seconds: bytes => { const s = window.K2X.dumpSeconds(bytes / 2); return s < 10 ? 'less than 10 seconds' : s < 90 ? `about ${Math.round(s)} seconds` : `about ${Math.round(s / 60)} minutes`; },
    changed() { if (!library.isOpen()) endHearing(); wantsNote = null; live.follow(); document.body.classList.toggle('browsing', library.isOpen()); if (!library.isOpen()) { inspectorKey = null; renderInspector(); } syncCommands(); if (!library.isOpen()) at('tablewrap').focus(); }
  });

  // the connection to a K2000: update() tells it about every change, also about undo and redo
  const live = window.createLivePanel($('#livebar'), {
    engine: host.engine,
    program: () => heard ? heard.program : keymapEditor.program() || (editor.isOpen() ? state.objects.get(editor.hash()) || null : listedProgram()),
    keymap: () => keymapEditor.isOpen() ? state.objects.get(keymapEditor.hash()) || null : null, setup: () => setupEditor.isOpen() ? state.objects.get(setupEditor.hash()) || null : null, note: () => keymapEditor.note(),
    // for a program of the library, the name of an object is not sufficient: many files have different objects with the same name
    changed: h => !!heard || state.first.get(h) !== state.objects.get(h), original: h => heard ? heard.objects.get(h) : state.first.get(h), waits: () => sampleEditor.isOpen(),
    objects: () => heard ? heard.objects : state.objects, label: () => { const p = heard ? heard.program : listedProgram(); return p ? p.name.trim() || 'Program' : ''; }, quiet: () => { if (heard) return heard.quiet; const p = listedProgram(); return !!p && p !== wantsNote; }, toast: (...a) => toast(...a), dialog: (...a) => dialog(...a),
    /** programs and setups that were read from the K2000 become a new document */
    async openPrograms(list) {
      if (!await askSaveChanges('opening objects from the K2000')) return false;
      resetDoc(new Map(list.map(p => [p.hash, p])), null, 'From K2000', 'raw'); state.synth = true;
      return true;
    },
    opened() {
      const l = objList(), one = objList().filter(o => o instanceof K.KSetup); toast('Opened ' + (l.length === 1 ? l[0].typeName.toLowerCase() + ' ' + l[0].id : countText(l)) + ' from the K2000');
      if (one.length) { state.filter = 'all'; if (one.length > 1) return update(); select([one[0].hash]); return openSetup(one[0].hash); }
      if (l.length !== 1) return update();
      select([l[0].hash]); if (editor.open(l[0].hash)) update();
    },
    sync: () => syncCommands(),
    async openFile() { const f = await host.open('krz', false); return f && f.find(Boolean) || null; },
    async saveFile(p, related) {
      const path = await host.save((p.name.trim() || 'Program') + '.krz', 'krz'); if (!path || refuseOther(path)) return false;
      const own = K.dependantsRecursive(state.objects, p.hash).map(h => state.objects.get(h));
      if (state.objects.size === 1 + own.length) return writeDoc(path, 'krz', related);
      try { if (await host.write(path, K.writeKRZ([p, ...own, ...related], 'krz'))) { toast('Saved ' + baseName(path) + withRelated(related)); return true; } }
      catch (e) { alertBox('Could not save', `<p>${esc(e.message)}</p>`); }
      return false;
    },
    /** nothing is lost any more if the K2000 has every program of a document that came from it */
    savedToSynth() { if (!state.path && toSynth() && objList().every(o => !(o instanceof K.KProgram) || live.isInSynth(o))) state.saved = state.objects; update(); }
  });

  // ------------------------------------------------------------------ dialogs
  function dialog(title, bodyHTML, buttons, onOpen) {
    return new Promise(resolve => {
      const d = $('#dlg');
      $('#dlg-title').textContent = title;
      $('#dlg-body').innerHTML = bodyHTML;
      $('#dlg-buttons').innerHTML = buttons.map((b, i) => `<button class="btn ${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''} ${b.left ? 'left' : ''}" value="${i}" ${b.primary ? 'autofocus' : ''}>${esc(b.label)}</button>`).join('');
      const done = (v) => { d.onclose = null; d.oncancel = null; resolve(v); };
      d.onclose = () => {
        const i = d.returnValue === '' ? -1 : +d.returnValue;
        const b = buttons[i];
        if (!b || b.cancel) return done(null);
        const val = b.collect ? b.collect($('#dlg-body')) : b.value;
        done(val === undefined ? true : val);
      };
      d.returnValue = '';
      d.onkeydown = (ev) => {
        if (ev.key === 'Enter' && !ev.target.matches('select, textarea, button')) {
          ev.preventDefault();
          const pb = $('#dlg-buttons .btn.primary'); if (pb) pb.click();
        }
      };
      d.showModal();
      const first = $('#dlg-body input.tf, #dlg-body select.tf');
      if (first) { first.focus(); if (first.select) first.select(); }
      if (onOpen) onOpen($('#dlg-body'), d);
    });
  }
  const alertBox = (title, html) => dialog(title, html, [{ label: 'OK', primary: true }]);
  const nameInput = (val, attrs) => `<input class="tf" type="text" maxlength="16" spellcheck="false" value="${esc(val)}" ${attrs || ''}>`;

  // ------------------------------------------------------------------ toasts
  function toast(msg, err) {
    const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg;
    $('#toasts').appendChild(t); setTimeout(() => t.remove(), err ? 6000 : 2400);
  }

  // ------------------------------------------------------------------ file operations
  async function askSaveChanges(verb) {
    commitEditors();
    if (!dirty()) return true;
    const name = docName();
    const r = await dialog('Save changes?', `<p>Do you want to save the changes you made to <b>${esc(name)}</b> before ${verb}?</p><p class="hint">Your changes will be lost if you don't save them.</p>`,
      [{ label: "Don't Save", value: 'discard', left: true }, { label: 'Cancel', cancel: true }, { label: 'Save', value: 'save', primary: true }]);
    if (!r) return false;
    if (r === 'save') return await doSave(true);
    return true;
  }
  function formatForName(n) { const e = extOf(n); return e === 'krz' ? 'krz' : e === 'k25' ? 'k25' : e === 'k26' ? 'k26' : 'raw'; }

  async function openFiles(files) {
    files = files.filter(Boolean);
    if (!files.length) return;
    commitEditors();
    const krz = files.filter(f => K.detectKind(f.data) === 'krz');
    if (!krz.length) return importFiles(files);
    const first = krz[0];
    if (openInOther(first.path)) return alertBox('This file is already open', `<p><b>${esc(first.name)}</b> is on the other side.</p>`);
    let parsed;
    try { parsed = K.parseKRZ(first.data); } catch (e) { return alertBox('Could not open the file', `<p><b>${esc(first.name)}</b></p><p>${esc(e.message)}</p>`); }
    // the original renumbered on open in Fill mode; here the instrument's numbers are kept
    resetDoc(parsed.objects, first.path, first.name, 'raw');
    if (first.path) host.recent(first.path);
    if (parsed.warnings.length) toast(first.name + ': ' + parsed.warnings.join(' '), true);
    const rest = files.filter(f => f !== first);
    if (rest.length) await importFiles(rest, true);
    else toast('Opened ' + first.name + ' — ' + state.objects.size + ' objects');
  }
  /** true if this is the file on the other side. If both sides had it, one could overwrite the changes of the other. */
  const openInOther = path => !!path && docs.some(d => d !== state && d.path && d.path.toLowerCase() === path.toLowerCase());
  const refuseOther = path => openInOther(path) && !!alertBox('This file is open on the other side', `<p>Save with a different name, or close <b>${esc(baseName(path))}</b> first.</p>`);
  async function importFiles(files, mergedIntoOpen) {
    closeEditors();
    const incoming = []; const errors = [];
    for (const f of files) {
      try {
        const kind = K.detectKind(f.data);
        if (kind === 'krz') {
          const p = K.parseKRZ(f.data);
          incoming.push(p.objects);
          if (p.warnings.length) errors.push(f.name + ': ' + p.warnings.join(' '));
        } else {
          const s = K.parseAudio(f.data, f.name);
          if (s.importWarning) errors.push(f.name + ': ' + s.importWarning);
          incoming.push([s]);
        }
      } catch (e) { errors.push(f.name + ': ' + e.message); }
    }
    if (!incoming.length) { if (errors.length) alertBox('Could not import', '<p>' + errors.map(esc).join('<br>') + '</p>'); return; }
    let added = [];
    const ok = change(mergedIntoOpen ? 'Open' : 'Import', m => {
      for (const objs of incoming) {
        try { added = added.concat(K.importObjects(m, objs, settings.fillMode, settings.fillStart)); }
        catch (e) { errors.push(e.message); }
      }
      if (!added.length) return false;
    });
    if (ok) {
      select(added.sort((a, b) => a - b));
      toast((mergedIntoOpen ? 'Added ' : 'Imported ') + added.length + ' object' + (added.length === 1 ? '' : 's'));
    }
    if (errors.length) toast(errors.join('  •  '), true);
  }
  /** true for a document with programs from the K2000, and maybe the keymaps and samples that they use. A file with keymaps stays a file, also after its programs were saved in the K2000. */
  function toSynth() {
    if (!live.fromSynth()) return false;
    const list = objList(), used = new Set(list.filter(o => o instanceof K.KProgram).flatMap(p => K.dependantsRecursive(state.objects, p.hash)));
    return list.every(o => o instanceof K.KProgram || ((state.synth || !state.name) && used.has(o.hash)));
  }
  /** programs from the K2000 go back there, or where the user wants; other documents are files */
  async function doSave(all) {
    if (toSynth()) return saveSynthPrograms(all);
    if (!state.path) return doSaveAs();
    return writeDoc(state.path, state.format);
  }
  /** saves the program of the editor, or each program that the K2000 does not have in this version */
  async function saveSynthPrograms(all) {
    if (editor.isOpen() && !all) return live.saveToSynth();
    const list = objList().filter(o => o instanceof K.KProgram && !live.isInSynth(o)), now = state.objects;
    if (!list.length) { toast('The K2000 already has ' + (objList().filter(o => o instanceof K.KProgram).length === 1 ? 'this program.' : 'these programs.')); return true; }
    for (const p of list) if (!await live.saveToSynth(p)) return false;
    if (state.objects === now) { state.saved = now; update(); }
    return true;
  }
  const withRelated = l => !l.length ? '' : l.length === 1 ? ' with 1 related object' : ' with ' + l.length + ' related objects';
  /** related: objects that go into the file, but not into the document */
  async function writeDoc(path, fmt, related = []) {
    try {
      const data = K.writeKRZ([...state.objects.values(), ...related], fmt);
      const ok = await host.write(path, data);
      if (!ok) return false;
      state.saved = state.objects; state.path = host.native ? path : null; state.name = baseName(path); state.format = fmt;
      if (host.native) host.recent(path);
      update(); toast('Saved ' + baseName(path) + withRelated(related) + ' (' + fmtBytes(data.length) + ')');
      return true;
    } catch (e) { alertBox('Could not save', `<p>${esc(e.message)}</p>`); return false; }
  }
  async function chooseFormat(title, objs) {
    const progs = objs.filter(o => o instanceof K.KProgram);
    const kdfx = progs.filter(p => p.mode() > 3).length, k25 = progs.filter(p => p.mode() === 3).length;
    const longNames = objs.filter(o => o.name.length > 16).length;
    const cur = state.format !== 'raw' ? state.format : (state.name && !state.synth ? formatForName(state.name) : 'krz');
    const opt = (k, label, note) => `<label class="radio"><input type="radio" name="fmt" value="${k}" ${cur === k || (cur === 'raw' && k === 'k26') ? 'checked' : ''}><span><b>${label}</b><small>${note}</small></span></label>`;
    return dialog(title, `<p>Which instrument should the file be made for?</p>
      ${opt('krz', 'K2000 (.krz)', (kdfx + k25 ? (kdfx + k25) + ' program' + (kdfx + k25 === 1 ? '' : 's') + ' will be reduced to K2000 features.' : 'All programs are already K2000 compatible.') + (longNames ? ' Names longer than 16 characters are shortened.' : ''))}
      ${opt('k25', 'K2500 without KDFX (.k25)', kdfx ? kdfx + ' program' + (kdfx === 1 ? '' : 's') + ' will lose their KDFX parts.' : 'Keeps K2500 program features.')}
      ${opt('k26', 'K2600 / K2500 with KDFX (.k26)', 'Keeps everything as it is.')}`,
      [{ label: 'Cancel', cancel: true }, { label: 'Continue', primary: true, collect: b => $('input[name=fmt]:checked', b).value }]);
  }
  /** what these programs use in the K2000, if they came from there; null if the user stops */
  const relatedOf = objs => { const l = objs.filter(o => o instanceof K.KProgram); return live.fromSynth() && l.length ? live.gather(l) : []; };
  async function doSaveAs() {
    const fmt = await chooseFormat('Save As', objList()); if (!fmt) return false;
    const related = await relatedOf(objList()); if (!related) return false;
    const base = (state.name || 'Untitled').replace(/\.[^.]+$/, '');
    const path = await host.save(base + K.FORMATS[fmt].ext, fmt); if (!path || refuseOther(path)) return false;
    return writeDoc(path, fmt, related);
  }

  // ------------------------------------------------------------------ two files side by side
  /** makes a file the active one; false if that is not possible now */
  function activate(d) {
    if (d === state) return true;
    if (live.busy()) { toast('KurzFiler still uses the K2000 for ' + docName() + '.', true); return false; }
    const n = document.activeElement; if (n && n.matches('input.rename')) n.blur(); // the new name is for the file that was active
    stopAudio(); closeEditors();
    state.live = live.keep(); state = d; live.use(d.live);
    // a dialog gives the focus back when it closes, and the list with the focus is the active one
    if (at('listpane', otherDoc() || d).contains(document.activeElement)) at('tablewrap').focus({ preventScroll: true });
    update();
    return true;
  }
  function addSecond() {
    docs.push(newDoc()); docs[1].filter = state.filter; layout(); activate(docs[1]); at('tablewrap').focus();
  }
  /** closes one of two files. The other file gets all the space. */
  async function closeFile() {
    const d = state; if (!await askSaveChanges('closing it') || !split() || state !== d || !activate(otherDoc())) return;
    docs.splice(docs.indexOf(d), 1); layout(); update(); if (state.focusHash !== null) scrollToHash(state.focusHash); at('tablewrap').focus();
  }
  /** after the number of files changed */
  function layout() {
    document.body.classList.toggle('split', split()); $('#listpane2').hidden = !split();
    for (const d of docs) { d.sig = null; at('search', d).value = d.search; }
  }
  /** asks for each file with changes; false if the user stops */
  async function askSaveAll(verb) {
    if (!await askSaveChanges(verb)) return false;
    const d = otherDoc(); return !d || !dirty(d) || (activate(d) && askSaveChanges(verb));
  }
  const count = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
  /** "2 programs, 1 keymap and 5 samples" */
  function countText(objs) {
    const by = new Map(); const rank = t => t >= 36 ? t : 99 + t; for (const o of [...objs].sort((a, b) => rank(a.type) - rank(b.type))) by.set(o.typeName, (by.get(o.typeName) || 0) + 1);
    const l = [...by].map(([t, n]) => count(n, t === 'QA Bank' ? t : t.toLowerCase())); return l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0];
  }
  /** puts the objects of a plan from K2C into a file, and shows them there. done(plan) gives the message. */
  async function carryOut(from, to, make, label, done, extra) {
    let plan; try { plan = make(); } catch (e) { return alertBox('Could not copy', `<p>${esc(e.message)}</p>`); }
    if (plan.replaced.length) {
      const l = plan.replaced;
      const r = await dialog('Replace objects?', `<p>The numbers for new objects are set to <b>Merge</b>. Thus, the copy replaces ${count(l.length, 'object')} in <b>${esc(docName(to))}</b>:</p><ul>${l.slice(0, 6).map(o => `<li>${o.typeName} ${o.id} ${esc(o.name)}</li>`).join('')}${l.length > 6 ? `<li>and ${l.length - 6} more</li>` : ''}</ul>`, [{ label: 'Cancel', cancel: true }, { label: 'Replace', danger: true, primary: true }]);
      if (!r) return;
    }
    if (!activate(to)) return;
    if (plan.objects.size) change(label, m => { for (const [h, o] of plan.objects) m.set(h, o); });
    if (extra) extra(plan);
    if (!plan.roots.every(h => visibleRows().some(o => o.hash === h))) { state.filter = 'all'; state.search = ''; at('search').value = ''; }
    select(plan.roots); toast(done(plan)); at('tablewrap').focus();
    const notes = plan.missing.slice(0, 3).map(({ hash: h, by, other }) => `${by.typeName} "${by.name}" uses ${K.typeName(h).toLowerCase()} ${K.hashID(h)}, which is not in ${docName(from)}.` + (other && from !== to ? ` In ${docName(to)}, this number is "${other.name}".` : ''));
    if (plan.missing.length > 3) notes.push(`${plan.missing.length - 3} more objects are not in the file.`);
    if (plan.missing.length && from.synth) notes.push('These objects are only in the K2000. To copy them too, first save the program to a .KRZ file, and then open this file here.');
    const kinds = new Set([...plan.objects.values()].map(o => o.type));
    if ([...plan.objects.values()].some(o => o instanceof K.KProgram && o.mode() > 3) && from !== to) notes.push('KurzFiler does not copy the KDFX studio of a program.');
    if ([K.T_SETUP_K25, 111, 112].some(t => kinds.has(t))) notes.push('Songs, QA banks and setups of the K2500 keep the program numbers that they had.');
    if (plan.globals) notes.push('This program has its own ASR2, LFO2, FUN2 and FUN4 for all layers, so the new layer can sound different.');
    if (notes.length) toast(notes.join('  •  '), true);
  }
  function copyObjects(from, to, hashes) {
    return carryOut(from, to, () => C.copy(from.objects, hashes, to.objects, settings.fillMode, settings.fillStart), 'Copy from ' + docName(from), p => {
      const there = new Set(p.reused).size, name = docName(to);
      return !p.objects.size ? (p.roots.length === 1 ? 'This object is' : 'These objects are') + ' already in ' + name : 'Copied ' + countText(p.objects.values()) + ' to ' + name + (there ? '. ' + count(there, 'object') + (there === 1 ? ' was' : ' were') + ' already there.' : '');
    });
  }
  /** copies layer i of program h to the end of program p */
  function copyLayer(from, to, { h, i }, p) {
    return carryOut(from, to, () => C.copyLayer(from.objects, h, i, to.objects, p, settings.fillMode, settings.fillStart), 'Copy Layer', plan => {
      const more = [...plan.objects.values()].filter(o => o.hash !== p), n = plan.layer + 1;
      return `Copied the layer to ${state.objects.get(p).name}, as layer ${n}` + (more.length ? ', with ' + countText(more) : '') + (n === 4 ? '. The K2000 plays programs with more than 3 layers only on its drum channel.' : '');
    }, () => state.open.add(p));
  }

  /** the button in the bar: in the list, it starts the selected program, or the one of the bar if a different object is selected */
  function hearOrStop(where) {
    if (live.where() !== where && !heard && pickedProgram() !== null) return hearListed(where);
    if (live.where() !== where && !heard) wantsNote = listedProgram();
    return live.toggle(where);
  }

  // ------------------------------------------------------------------ commands
  const commands = {
    addSecond: { enabled: () => !split() && !live.busy(), run: addSecond },
    closeFile: { enabled: split, run: closeFile },
    copyToOther: {
      enabled: () => split() && (state.sel.size > 0 || !!pickedLayer(state)), run: () => {
        const from = state, to = otherDoc(), l = pickedLayer(from); if (!l) return copyObjects(from, to, selected().map(o => o.hash));
        const p = to.sel.size === 1 && to.objects.get([...to.sel][0]); if (!(p instanceof K.KProgram)) return toast('Select one program in ' + docName(to) + ' first. The layer goes into this program.', true);
        return copyLayer(from, to, l, p.hash);
      }
    },
    new: { enabled: () => state.objects.size > 0 || !!state.path || dirty(), run: async () => { if (await askSaveChanges('starting a new file')) resetDoc(new Map(), null, null, 'raw'); } },
    open: { enabled: () => true, run: async () => { if (!(await askSaveChanges('opening another file'))) return; const f = await host.open('krz', true); if (f && f.length) openFiles(f); } },
    revert: {
      enabled: () => !!state.path && !!host.read && dirty(), run: async () => {
        const r = await dialog('Revert to saved?', `<p>Throw away all changes since the last save?</p>`, [{ label: 'Cancel', cancel: true }, { label: 'Revert', primary: true, danger: true }]);
        if (!r) return; const f = await host.read(state.path); if (f) openFiles([f]);
      }
    },
    import: { enabled: () => true, run: async () => { const f = await host.open('any', true); if (f && f.length) { if (!state.objects.size && !state.path && f.some(x => K.detectKind(x.data) === 'krz')) openFiles(f); else importFiles(f); } } },
    remap: {
      enabled: () => state.objects.size > 0, run: async () => {
        const r = await dialog('Remap IDs', `<p>Renumber all programs, keymaps and samples consecutively, starting at:</p><div class="field"><label>First ID</label><input class="tf" type="number" min="1" max="999" value="${settings.fillStart}"></div><p class="hint">Links between setups, programs, keymaps and samples are kept. Setups and other objects keep their numbers.</p>`,
          [{ label: 'Cancel', cancel: true }, { label: 'Remap', primary: true, collect: b => +$('input', b).value }]);
        if (!r || r < 1 || r > 999) return;
        change('Remap IDs', m => { const n = K.remapIDs(m, r); m.clear(); for (const [h, o] of n) m.set(h, o); });
        live.forget();
        state.sel.clear(); update();
      }
    },
    save: { enabled: () => (state.objects.size > 0 || dirty()) && !(live.busy() && toSynth()), run: () => doSave() },
    saveAs: { enabled: () => state.objects.size > 0, run: doSaveAs },
    saveSelected: {
      enabled: () => state.sel.size > 0, run: async () => {
        let hashes = selected().map(o => o.hash);
        const deps = new Set(); for (const h of hashes) for (const d of K.dependantsRecursive(state.objects, h)) if (!hashes.includes(d)) deps.add(d);
        if (deps.size) {
          const r = await dialog('Save dependants?', `<p>The selection uses ${deps.size} other object${deps.size === 1 ? '' : 's'} (programs, keymaps or samples). Save ${deps.size === 1 ? 'it' : 'them'} too?</p><p class="hint">Without them, the setups, programs or keymaps will not play on the instrument unless it already has those objects.</p>`,
            [{ label: 'Cancel', cancel: true, left: true }, { label: 'Selection Only', value: 'no' }, { label: 'Include Dependants', value: 'yes', primary: true }]);
          if (!r) return; if (r === 'yes') hashes = hashes.concat([...deps]);
        }
        const objs = hashes.map(h => state.objects.get(h));
        const fmt = await chooseFormat('Save Selected', objs); if (!fmt) return;
        const related = await relatedOf(objs); if (!related) return;
        const path = await host.save('Selection' + K.FORMATS[fmt].ext, fmt); if (!path || refuseOther(path)) return;
        try { await host.write(path, K.writeKRZ([...objs, ...related], fmt)); toast('Saved ' + (objs.length + related.length) + ' objects to ' + baseName(path)); }
        catch (e) { alertBox('Could not save', `<p>${esc(e.message)}</p>`); }
      }
    },
    exportWav: {
      enabled: () => selSamples().length > 0, run: async () => {
        const samples = selSamples().filter(s => s.headers.some(h => h.data && h.data.length));
        if (!samples.length) return toast('The selected samples have no audio data in this file.', true);
        const wavs = K.exportWAVs(samples, null);
        if (host.native) {
          const dir = await window.kfNative.chooseFolder(); if (!dir) return;
          const n = await host.writeMany(dir, wavs);
          toast('Exported ' + n + ' WAV file' + (n === 1 ? '' : 's'));
        } else { await host.writeMany(null, wavs); toast('Exported ' + wavs.length + ' WAV file' + (wavs.length === 1 ? '' : 's')); }
      }
    },
    fileInfo: {
      enabled: () => state.objects.size > 0, run: () => {
        const all = objList(); let pram = 0, ram = 0; const by = {};
        for (const o of all) { pram += sizeOf(o); if (o instanceof K.KSample) ram += o.ramSize(); by[o.typeName] = (by[o.typeName] || 0) + 1; }
        const progs = all.filter(o => o instanceof K.KProgram);
        const need = progs.some(p => p.mode() > 3) ? 'K2500 / K2600 with KDFX' : progs.some(p => p.mode() === 3) ? 'K2500 or K2600' : 'K2000 or later';
        alertBox('File Information', `<dl class="stat"><dt>File</dt><dd>${esc(docName())}</dd><dt>Number of objects</dt><dd>${all.length}</dd>
          ${Object.entries(by).map(([k, v]) => `<dt>&nbsp;&nbsp;${k}s</dt><dd>${v}</dd>`).join('')}
          <dt>Program RAM (PRAM) needed</dt><dd>${pram.toLocaleString()} bytes</dd><dt>Sample RAM needed</dt><dd>${Math.floor(ram / 1024).toLocaleString()} KB</dd><dt>Programs need</dt><dd>${need}</dd></dl>`);
      }
    },
    undo: { enabled: () => state.undo.length > 0, run: undo },
    redo: { enabled: () => state.redo.length > 0, run: redo },
    delete: {
      enabled: () => state.sel.size > 0, run: async () => {
        const del = new Set(selected().map(o => o.hash));
        // a program has its own value without the setup, so only the user deletes it
        const deps = new Set(); for (const h of del) if (!(state.objects.get(h) instanceof K.KSetup)) for (const d of K.dependantsRecursive(state.objects, h)) if (!del.has(d)) deps.add(d);
        if (deps.size) {
          // only offer dependants nothing else will use afterwards
          const removable = [...deps].filter(d => K.users(state.objects, d).every(u => del.has(u) || deps.has(u)));
          if (removable.length) {
            const r = await dialog('Delete dependants?', `<p>The selection uses ${removable.length} keymap${removable.length === 1 ? '' : 's'}/sample${removable.length === 1 ? '' : 's'} that nothing else uses. Delete ${removable.length === 1 ? 'it' : 'them'} as well?</p>`,
              [{ label: 'Cancel', cancel: true, left: true }, { label: 'Selection Only', value: 'no' }, { label: 'Delete Dependants Too', value: 'yes', primary: true }]);
            if (!r) return;
            if (r === 'yes') removable.forEach(d => del.add(d));
          }
        }
        change('Delete', m => { for (const h of del) m.delete(h); });
        toast('Deleted ' + del.size + ' object' + (del.size === 1 ? '' : 's'));
      }
    },
    selectAll: { enabled: () => state.objects.size > 0, run: () => select(state.rows.map(o => o.hash), true) },
    deselect: { enabled: () => state.sel.size > 0, run: () => select([]) },
    selectDependants: {
      enabled: () => selected().some(o => K.directDependants(state.objects, o.hash).length), run: () => {
        const out = new Set(); for (const o of selected()) for (const d of K.dependantsRecursive(state.objects, o.hash)) out.add(d);
        state.filter = 'all'; select([...out].sort((a, b) => a - b));
      }
    },
    selectUsers: {
      enabled: () => state.sel.size > 0, run: () => {
        const out = new Set(); for (const o of selected()) for (const u of K.users(state.objects, o.hash)) out.add(u);
        if (!out.size) return toast('Nothing in this file uses the selection.');
        state.filter = 'all'; select([...out].sort((a, b) => a - b));
      }
    },
    rename: {
      enabled: () => state.sel.size > 0, run: async () => {
        const sel = selected();
        if (sel.length === 1) return startInlineRename(sel[0].hash);
        const r = await dialog('Rename ' + sel.length + ' objects', sel.map(o => `<div class="field"><label>${o.typeName} ${o.id}<small>${esc(o.name)}</small></label>${nameInput(o.name, 'data-h="' + o.hash + '"')}</div>`).join(''),
          [{ label: 'Cancel', cancel: true }, { label: 'Rename', primary: true, collect: b => $$('input', b).map(i => [+i.dataset.h, i.value]) }]);
        if (!r) return;
        renameObjects(r);
      }
    },
    setRoot: {
      enabled: () => selMonoRoot().length > 0, run: async () => {
        const list = selMonoRoot();
        const r = await dialog('Set Root Key', `<p class="hint">Type a note like C4, F#3 or Bb2 (C4 = middle C = 60), or a MIDI number.</p>` + list.map(s => `<div class="field"><label>${s.id} ${esc(s.name)}<small>${s.stereo ? 'Stereo' : 'Mono'} · now ${s.rootKeyName()}</small></label><input class="tf" type="text" data-h="${s.hash}" value="${s.rootKeyName()}" spellcheck="false"></div>`).join(''),
          [{ label: 'Cancel', cancel: true }, { label: 'Set', primary: true, collect: b => $$('input', b).map(i => [+i.dataset.h, i.value]) }]);
        if (!r) return;
        const bad = [];
        change('Set Root Key', m => {
          let n = 0;
          for (const [h, v] of r) {
            let key; try { key = K.parseNote(v); } catch (e) { bad.push(v); continue; }
            const s = m.get(h); if (s.headers[0].rootkey === key) continue;
            const c = s.clone(); c.setRootKey(key); m.set(h, c); n++;
          }
          if (!n) return false;
        });
        if (bad.length) toast('Not a valid note: ' + bad.join(', ') + ' (ignored)', true);
      }
    },
    guessRoot: {
      enabled: () => selMonoRoot().length > 0, run: () => {
        let n = 0;
        change('Guess Root from Name', m => {
          for (const s of selMonoRoot()) {
            const key = guessRoot(s.name);
            if (key === null || key === s.headers[0].rootkey) continue;
            const c = s.clone(); c.setRootKey(key); m.set(s.hash, c); n++;
          }
          if (!n) return false;
        });
        toast(n ? 'Set the root key of ' + n + ' sample' + (n === 1 ? '' : 's') + ' from the name' : 'No note names found in the sample names.');
      }
    },
    altStart: {
      enabled: () => selSamples().length > 0, run: () => change('AltStart to SampleEnd', m => {
        for (const s of selSamples()) { const c = s.clone(); c.headers.forEach(h => h.altSampleStart = h.sampleEnd); m.set(s.hash, c); }
      })
    },
    compact: {
      enabled: () => selKeymaps().some(k => k.compactable), run: () => {
        const errs = []; let n = 0;
        change('Compact Keymap', m => {
          for (const k of selKeymaps()) {
            if (!m.has(k.hash) || !m.get(k.hash).compactable) continue;
            try { const rep = K.compactKeymap(m, k.hash); for (const [h, o] of rep) { if (o) m.set(h, o); else m.delete(h); } n++; }
            catch (e) { errs.push(k.name + ': ' + e.message); }
          }
          if (!n) return false;
        });
        if (n) toast('Compacted ' + n + ' keymap' + (n === 1 ? '' : 's'));
        if (errs.length) alertBox('Compact Keymap', '<p>' + errs.map(esc).join('<br>') + '</p>');
      }
    },
    velosplit: {
      enabled: () => selKeymaps().length > 0, run: async () => {
        const levels = [];
        for (const k of selKeymaps()) for (let i = 0; i < k.maps.length; i++) {
          const [lo, hi] = k.veloRange(i);
          levels.push({ keymap: k, index: i, label: k.id + ' ' + k.name + ' — level ' + (i + 1) + (lo >= 0 ? ' (' + K.LEVEL_NAMES[lo] + (hi !== lo ? ' to ' + K.LEVEL_NAMES[hi] : '') + ')' : '') });
        }
        const choice = []; for (let i = 0; i < 8; i++) choice.push(Math.floor(levels.length * i / 8));
        const r = await dialog('Velocity Split Keymap', `<p>Choose which keymap plays at each velocity, from softest to loudest.</p>` + K.LEVEL_NAMES.map((n, i) => `<div class="field" style="grid-template-columns:60px 1fr"><label><b>${n}</b></label><select class="tf">${levels.map((l, j) => `<option value="${j}" ${choice[i] === j ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select></div>`).join(''),
          [{ label: 'Cancel', cancel: true }, { label: 'Continue', primary: true, collect: b => $$('select', b).map(s => +s.value) }]);
        if (!r) return;
        let made; try { made = K.makeVelocitySplit(levels, r); } catch (e) { return alertBox('Velocity Split Keymap', `<p>${esc(e.message)}</p>`); }
        createObjects(made, 'New Velocity Split Keymap', 'Velosplit Keymap', 'Program');
      }
    },
    newDrumset: {
      enabled: () => selSamples().length > 0, run: () => {
        let made; try { made = K.makeDrumset(selSamples()); } catch (e) { return alertBox('New Drumset', `<p>${esc(e.message)}</p>`); }
        createObjects(made, 'New Drumset', 'Drum Keymap', 'Drumset');
      }
    },
    newInstrument: {
      enabled: () => selSamples().length > 0, run: () => {
        let made; try { made = K.makeInstrument(selSamples()); } catch (e) { return alertBox('New Instrument', `<p>${esc(e.message)}</p>`); }
        createObjects(made, 'New Instrument', 'chromatic Keymap', 'Instrument');
      }
    },
    editProgram: {
      enabled: () => selected().length === 1 && selected()[0] instanceof K.KProgram, run: () => { stopAudio(); if (editor.open(selected()[0].hash)) update(); }
    },
    editKeymap: { enabled: () => selected().length === 1 && selected()[0] instanceof K.KKeymap, run: () => openKeymap(selected()[0].hash) },
    editSample: { enabled: () => selected().length === 1 && selected()[0] instanceof K.KSample && !S.whyNotEditable(selected()[0]), run: () => openSample(selected()[0].hash, subSound) },
    newKeymap: {
      enabled: () => true, run: () => {
        const k = M.newKeymap(K.hashID(freeHash(K.T_KEYMAP)), 'New Keymap');
        change('New Keymap', m => { m.set(k.hash, k); }); state.filter = 'all'; state.search = ''; at('search').value = ''; select([k.hash]); openKeymap(k.hash);
      }
    },
    duplicateKeymap: {
      enabled: () => selected().length === 1 && selected()[0] instanceof K.KKeymap, run: () => {
        const k = selected()[0], c = k.clone(); c.hash = freeHash(K.T_KEYMAP);
        change('Duplicate Keymap', m => { m.set(c.hash, c); }); select([c.hash]); toast('Keymap ' + k.id + ' was copied to ' + c.id);
      }
    },
    editSetup: { enabled: () => selected().length === 1 && selected()[0] instanceof K.KSetup, run: () => openSetup(selected()[0].hash) },
    /** the selected programs go into the zones */
    newSetup: {
      enabled: () => true, run: () => {
        const l = selOf(K.KProgram).map(p => p.id), s = U.newSetup(K.hashID(freeHash(K.T_SETUP)), 'New Setup', l.length ? l : [1]);
        change('New Setup', m => { m.set(s.hash, s); }); state.filter = 'all'; state.search = ''; at('search').value = ''; select([s.hash]); openSetup(s.hash);
        if (l.length > U.ZONES) toast('A setup has 3 zones. It uses the first 3 of the selected programs.', true);
      }
    },
    duplicateSetup: {
      enabled: () => selected().length === 1 && selected()[0] instanceof K.KSetup, run: () => {
        const s = selected()[0], c = s.clone(); c.hash = freeHash(K.T_SETUP);
        change('Duplicate Setup', m => { m.set(c.hash, c); }); select([c.hash]); toast('Setup ' + s.id + ' was copied to ' + c.id);
      }
    },
    live: { enabled: () => (editor.isOpen() || keymapEditor.isOpen() || !!heard || !!listedProgram() || pickedProgram() !== null) && !sampleEditor.isOpen() && !live.busy(), run: () => hearOrStop('synth') },
    hearListed: { enabled: () => !!host.engine && pickedProgram() !== null && !live.busy(), run: () => hearListed('here') },
    hearListedSynth: { enabled: () => pickedProgram() !== null && !live.busy(), run: () => hearListed('synth') },
    hearHere: { enabled: () => !!host.engine && (commands.live.enabled() || (setupEditor.isOpen() && !sampleEditor.isOpen() && !live.busy())), run: () => hearOrStop('here') },
    engineFiles: { enabled: () => !!host.engine && !live.busy(), run: () => live.engineSettings() },
    midiSettings: { enabled: () => !live.busy(), run: () => live.settings() },
    openFromSynth: { enabled: () => !live.busy(), run: () => live.openFromSynth() },
    saveToSynth: { enabled: () => (editor.isOpen() || setupEditor.isOpen()) && !sampleEditor.isOpen() && !live.busy(), run: () => editor.isOpen() ? live.saveToSynth() : live.saveSetup(state.objects.get(setupEditor.hash())) },
    library: { enabled: () => !!host.library && !library.isOpen() && !live.busy(), run: () => { stopAudio(); return library.open(); } },
    closeEditor: { enabled: () => editing() || library.isOpen(), run: () => (library.isOpen() ? library : sampleEditor.isOpen() ? sampleEditor : keymapEditor.isOpen() ? keymapEditor : editor.isOpen() ? editor : setupEditor).close() },
    newProgram: {
      enabled: () => true, run: () => {
        editor.commit();
        let added = [];
        change('New Program', m => { added = K.importObjects(m, [window.K2P.newProgram(settings.fillStart, 'New Program')], 'fill', settings.fillStart); });
        openNewProgram(added);
      }
    },
    duplicateProgram: {
      enabled: () => selected().length === 1 && selected()[0] instanceof K.KProgram, run: () => {
        editor.commit();
        const p = selected()[0], open = editor.isOpen();
        let added = [];
        change('Duplicate Program', m => { added = K.importObjects(m, [p.clone()], 'fill', p.id); });
        if (open) openNewProgram(added); else select(added);
        toast('Program ' + p.id + ' was copied to ' + K.hashID(added[0]));
      }
    },
    play: {
      enabled: () => selSamples().length === 1, run: () => {
        if (playing) return stopAudio();
        const s = selSamples()[0]; playHeader(s, s.soundIndexes()[subSound] || 0, 0, !$('#loopplay') || $('#loopplay').checked);
      }
    },
    fillMode: {
      enabled: () => true, run: async () => {
        const opt = (k, label, note) => `<label class="radio"><input type="radio" name="fm" value="${k}" ${settings.fillMode === k ? 'checked' : ''}><span><b>${label}</b><small>${note}</small></span></label>`;
        const r = await dialog('Fill Mode', `<p>How should objects be numbered when you import files or create new programs?</p>
          ${opt('fill', 'Fill', 'Programs, keymaps and samples get the first free numbers, starting at the ID below.')}
          ${opt('append', 'Append', 'Objects keep their numbers if free, otherwise they move to the next free number.')}
          ${opt('merge', 'Merge', 'Objects keep their numbers and replace objects that already use them.')}
          <div class="field"><label>Start ID for Fill<small>200 = first user bank on the K2000</small></label><input class="tf" type="number" min="1" max="999" value="${settings.fillStart}"></div>`,
          [{ label: 'Cancel', cancel: true }, { label: 'OK', primary: true, collect: b => ({ mode: $('input[name=fm]:checked', b).value, start: +$('input[type=number]', b).value }) }]);
        if (!r) return;
        settings.fillMode = r.mode; if (r.start >= 1 && r.start <= 999) settings.fillStart = Math.floor(r.start);
        saveSettings(); update();
      }
    },
    about: {
      enabled: () => true, run: () => alertBox('About KurzFiler', `<div class="about"><div class="empty-mark">K</div><b style="font-size:16px">${F.app}</b><br><small>Version 2.11.1${F.chip && ' · ' + F.chip}</small>
        <p>KurzFiler is a file manager for the Kurzweil K2000, K2500 and K2600 instruments. It also edits K2000 programs and setups.</p>
        <p><small>It is a new version of KurzFiler by Marc Halbrügge and Sven Thoennissen (2001–2008).<br>Free software under the GNU General Public License, version 3 or later.<br>The sound engine comes from K2000 Reborn (GNU Affero General Public License, version 3). Its source code is in the KurzFiler project on GitHub.</small></p></div>`)
    },
    help: {
      enabled: () => true, run: () => alertBox('KurzFiler Help', `<dl class="stat" style="grid-template-columns:auto 1fr">
        <dt>Open</dt><dd style="text-align:left">Open a .krz, .k25 or .k26 file. To join files, select more than one.</dd>
        <dt>Open from K2000</dt><dd style="text-align:left">Shows the programs from 200 thru 999 in your K2000. Select one to edit it. Then click Save to K2000 to save it in the K2000 or in a file. To make a backup of your setups, click Setups, then Select All, then Open. Then click Save to File.</dd>
        <dt>Library</dt><dd style="text-align:left">Finds programs in all the Kurzweil files of a folder. Type a part of the name. KurzFiler shows what each program needs, and hides programs that your K2000 cannot play fully. Double-click a program to open its file. Double-click a folder on the left to see its subfolders. Click the star to add a program to your favorites. <b>Hear on K2000</b> plays the program and does not open its file. <b>Add to New File</b> puts programs from many files into one file.</dd>
        <dt>Save</dt><dd style="text-align:left">The Save button is at the top right. Click the arrow adjacent to it to see the other save functions.</dd>
        <dt>Import</dt><dd style="text-align:left">Adds WAV, AIFF or IFF audio as samples, or adds the objects of other Kurzweil files. The Fill Mode sets the numbers.</dd>
        <dt>Add Second File</dt><dd style="text-align:left">Shows two files side by side. Drag programs, keymaps or samples from one file to the other. KurzFiler also copies the objects that they use. Click the arrow adjacent to a program to see its layers. Drag a layer to a program to add it there. The commands are for the file that you clicked last.</dd>
        <dt>Edit Program</dt><dd style="text-align:left">Double-click a K2000 program. Drag a slider, or type a value and push ${F.enter}. Push an arrow key to change a value by one step. Hold Shift to change it by 10 steps. Push Esc to close the editor.</dd>
        <dt>New Program</dt><dd style="text-align:left">Makes a program with one layer that plays keymap 1, and opens it.</dd>
        ${host.engine ? `<dt>${F.hear}</dt><dd style="text-align:left">Plays the program, keymap or setup on this ${F.computer}, without a K2000. Play it with a MIDI keyboard, or click Hold Note. This function operates only with the ROM files of a K2000: the operating system 3.87 (2 files), the setup ROM 6.0 (2 files), the sound ROM (8 files), the effects processor (1 file) and the character set of the display (1 file). KurzFiler does not contain them. To see their names, click Object, then Sound Engine. The first time, select the folder that contains these files. You do not have to open the editor: select a program in the list and click ${F.hear}. In the list and in the library, KurzFiler then loads each program that you select, so that you can play it. To select a different folder, click Object, then Sound Engine.</dd>` : ''}
        <dt>Hear on K2000</dt><dd style="text-align:left">While you edit a program, KurzFiler sends each change through MIDI to a copy in your K2000. The copy gets a free number, the highest one from 900 thru 999 if possible. It never replaces another program. If your K2000 does not have the keymaps, samples and effect of the program, click Send to send them.</dd>
        <dt>Edit Keymap</dt><dd style="text-align:left">Double-click a keymap. Click a key range to select it. Drag its edge to move it. To make a new range, drag across the keys. Then select a sample, or change the tuning and the volume.</dd>
        <dt>Edit Sample</dt><dd style="text-align:left">Double-click a sample. Drag the lines S (start), A (alt start), L (loop start) and E (end), or type a value. Push the Space bar to hear the sample. The loop changes while it plays.</dd>
        <dt>Edit Setup</dt><dd style="text-align:left">Double-click a K2000 setup. A setup plays a maximum of three programs, one in each zone. Click a zone to select it, and then select its program. Drag an edge of the zone to change its keys. Give each program its own MIDI channel. The effect is for all zones.</dd>
        <dt>New Setup</dt><dd style="text-align:left">Select one, two or three programs first. Each program gets a zone. Then change the keys of the zones to make a split.</dd>
        <dt>Rename</dt><dd style="text-align:left">Select an object and push ${F.enter}. A name can have a maximum of 16 characters.</dd>
        <dt>New Instrument</dt><dd style="text-align:left">Makes a keymap and a program from the selected samples. Each sample plays at its root key and at the adjacent keys. Set the root keys first.</dd>
        <dt>New Drumset</dt><dd style="text-align:left">Makes a keymap and a program from the selected samples. Each sample gets one key. The first key is C0. The pitch of the samples does not change.</dd>
        <dt>Velocity Split</dt><dd style="text-align:left">Select keymaps. Then select the keymap that plays at each of the 8 velocity levels.</dd>
        <dt>Compact Keymap</dt><dd style="text-align:left">Puts all the samples of a keymap into one sample with many root keys (KCompact).</dd>
        <dt>Save As</dt><dd style="text-align:left">Select K2000, K2500 or K2600. KurzFiler removes the program functions that an older instrument does not have.</dd>
        <dt>Space</dt><dd style="text-align:left">Plays the selected sample.</dd></dl>`)
    }
  };

  function openNewProgram(added) {
    state.sel = new Set(added); state.anchor = state.focusHash = added[0];
    state.filter = 'all'; state.search = ''; at('search').value = '';
    editor.open(added[0]); update();
  }
  function guessRoot(name) {
    const tryRoot = s => { if (s.length >= 3) { try { return K.parseNote(s.substring(s.length - 3)); } catch (e) { } } if (s.length >= 2) { try { return K.parseNote(s.substring(s.length - 2)); } catch (e) { } } return null; };
    let r = tryRoot(name);
    if (r !== null) return r;
    for (const sep of ['.', ' ', '-', '_']) for (const part of name.split(sep)) { r = tryRoot(part); if (r !== null) return r; }
    return null;
  }

  async function createObjects(made, label, kmDefault, pgDefault) {
    const [kk, kp] = made;
    const r = await dialog('Name New Objects', `<p>Please choose a name for each new object.</p>
      <div class="field"><label>Keymap</label>${nameInput(kmDefault, 'id="nn-k"')}</div><div class="field"><label>Program</label>${nameInput(pgDefault, 'id="nn-p"')}</div>`,
      [{ label: 'Cancel', cancel: true }, { label: 'Create', primary: true, collect: b => [$('#nn-k', b).value, $('#nn-p', b).value] }]);
    if (!r) return;
    kk.name = K.cleanName(r[0]).substring(0, 16); kp.name = K.cleanName(r[1]).substring(0, 16);
    let added = [];
    if (settings.fillMode === 'merge' && (state.objects.has(kk.hash) || state.objects.has(kp.hash))) {
      const ok = await dialog('Replace objects?', `<p>Fill mode is <b>Merge</b>, so the new keymap and program would replace Keymap ${kk.id} / Program ${kp.id} in this file.</p>`, [{ label: 'Cancel', cancel: true }, { label: 'Replace', danger: true, primary: true }]);
      if (!ok) return;
    }
    change(label, m => { added = K.importObjects(m, [kk, kp], settings.fillMode, settings.fillStart); });
    state.filter = 'all';
    select(added.sort((a, b) => a - b));
    toast('Created ' + added.map(h => K.typeName(h) + ' ' + K.hashID(h)).join(' and '));
  }
  function renameObjects(pairs) {
    let truncated = false;
    change('Rename', m => {
      let n = 0;
      for (const [h, v] of pairs) {
        let name = K.cleanName(v);
        if (name.length > 16) { name = name.substring(0, 16); truncated = true; }
        const o = m.get(h); if (!o || o.name === name) continue;
        const c = o.clone(); c.name = name; m.set(h, c); n++;
      }
      if (!n) return false;
    });
    if (truncated) toast('Names longer than 16 characters were shortened.');
  }
  function startInlineRename(h) {
    const tr = $(`tr[data-h="${h}"]`, at('rows')); if (!tr) return;
    scrollToHash(h); tr.draggable = false; // the mouse selects text now
    const td = $('td.name', tr); const o = state.objects.get(h);
    state.editing = h;
    td.innerHTML = `<input class="rename" maxlength="16" spellcheck="false" value="${esc(o.name)}">`;
    const inp = $('input', td); inp.focus(); inp.select();
    let done = false;
    const finish = (commit) => {
      if (done) return; done = true; state.editing = null;
      if (commit && inp.value !== o.name) renameObjects([[h, inp.value]]); else renderTable(true);
      at('tablewrap').focus();
    };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    inp.addEventListener('blur', () => finish(true));
    inp.addEventListener('mousedown', e => e.stopPropagation());
    inp.addEventListener('dblclick', e => e.stopPropagation());
  }

  async function run(cmd) {
    const c = commands[cmd]; if (!c) return;
    const ae = document.activeElement;
    if (ae && ae.matches && ae.matches('input[type=text], input[type=search], input[type=number], input:not([type])')) {
      // menu shortcuts while typing act on the text field
      if (cmd === 'selectAll') { ae.select(); return; }
      if ((cmd === 'undo' || cmd === 'redo') && !(editing() && !editor.typing() && !keymapEditor.typing() && !sampleEditor.typing() && !setupEditor.typing())) { document.execCommand(cmd); return; }
      if (cmd === 'delete') { document.execCommand('delete'); return; }
    }
    if ($('#dlg').open && cmd !== 'about') return;
    if (!isEnabled(cmd)) return;
    commitEditors();
    try { await c.run(); } catch (e) { console.error(e); alertBox('Something went wrong', `<p>${esc(e.message || e)}</p>`); }
  }
  // while a program is edited, the list is hidden, so commands for the selected objects are off
  const EDITOR_COMMANDS = new Set(['new', 'open', 'revert', 'import', 'save', 'saveAs', 'undo', 'redo', 'fileInfo', 'fillMode', 'about', 'help', 'closeEditor', 'newProgram', 'duplicateProgram', 'live', 'hearHere', 'engineFiles', 'midiSettings', 'openFromSynth', 'saveToSynth']);
  const LIBRARY_COMMANDS = new Set(['new', 'open', 'about', 'help', 'closeEditor', 'openFromSynth', 'live', 'hearHere', 'engineFiles', 'midiSettings']);
  const isEnabled = cmd => (!library.isOpen() || LIBRARY_COMMANDS.has(cmd)) && (!editing() || EDITOR_COMMANDS.has(cmd)) && !!commands[cmd].enabled();
  function syncCommands() {
    const states = {};
    for (const k in commands) states[k] = isEnabled(k);
    $$('[data-cmd]').forEach(b => { if (b.tagName === 'BUTTON') b.disabled = !states[b.dataset.cmd]; });
    $('#tb-more').disabled = !states.saveToSynth && !states.saveAs;
    host.menu(states);
    refreshActions();
  }

  // ------------------------------------------------------------------ fallback HTML menu (browser only)
  const MENU = [
    ['File', [['new', 'New', '⌘N'], ['open', 'Open…', '⌘O'], ['openFromSynth', 'Open from K2000…', '⇧⌘O'], ['library', 'Library'], ['revert', 'Revert'], ['import', 'Import…', '⌘I'], '-', ['remap', 'Remap IDs…'], '-', ['addSecond', 'Add Second File'], ['closeFile', 'Close This File'], '-', ['save', 'Save', '⌘S'], ['saveAs', 'Save As…', '⇧⌘S'], ['saveToSynth', 'Save to K2000…'], ['saveSelected', 'Save Selected…'], ['exportWav', 'Export Samples as WAV…', '⌘E'], '-', ['fileInfo', 'File Information', '⌘J']]],
    ['Edit', [['undo', 'Undo', '⌘Z'], ['redo', 'Redo', '⇧⌘Z'], '-', ['delete', 'Delete', '⌫'], ['copyToOther', 'Copy to Other File'], '-', ['selectAll', 'Select All', '⌘A'], ['deselect', 'Deselect', '⌘D'], ['selectDependants', 'Select Dependants', '⌘↓'], ['selectUsers', 'Select Users', '⌘↑']]],
    ['Object', [['rename', 'Rename', '↩'], '-', 'Sample', ['setRoot', 'Set Root Key…', '⌘R'], ['guessRoot', 'Guess Root from Name'], ['altStart', 'AltStart to SampleEnd'], ['play', 'Play Sample', 'Space'], ['editSample', 'Edit Sample', '⌘T'], '-', 'Keymap', ['editKeymap', 'Edit Keymap', '⌘K'], ['newKeymap', 'New Keymap'], ['duplicateKeymap', 'Duplicate Keymap'], ['compact', 'Compact Keymap'], ['velosplit', 'New Velocity Split Keymap…'], '-', 'Program', ['editProgram', 'Edit Program', '⌘P'], ['newProgram', 'New Program', '⇧⌘N'], ['duplicateProgram', 'Duplicate Program'], ['live', 'Hear on K2000', '⌘L'], ['midiSettings', 'MIDI Settings…'], ['newDrumset', 'New Drumset…'], ['newInstrument', 'New Instrument…'], '-', 'Setup', ['editSetup', 'Edit Setup', '⌘U'], ['newSetup', 'New Setup'], ['duplicateSetup', 'Duplicate Setup']]],
    ['Options', [['fillMode', 'Fill Mode…']]],
    ['Help', [['help', 'KurzFiler Help'], ['about', 'About KurzFiler']]]
  ];
  function buildMenubar() {
    const mb = $('#menubar'); mb.hidden = false;
    mb.innerHTML = MENU.map(([t, items]) => `<div class="mb"><button type="button">${t}</button><div class="menu">${items.map(i => i === '-' ? '<hr>' : typeof i === 'string' ? `<div class="sub-title">${i}</div>` : `<button type="button" data-cmd="${i[0]}">${i[1]}<span class="k">${F.keys(i[2] || '')}</span></button>`).join('')}</div></div>`).join('');
    mb.addEventListener('click', e => {
      const top = e.target.closest('.mb > button');
      if (top) { const m = top.parentElement; const was = m.classList.contains('open'); $$('.mb', mb).forEach(x => x.classList.remove('open')); if (!was) m.classList.add('open'); e.stopPropagation(); return; }
      if (e.target.closest('.menu [data-cmd]')) $$('.mb', mb).forEach(x => x.classList.remove('open'));
    });
    mb.addEventListener('mouseover', e => { const top = e.target.closest('.mb'); if (top && $('.mb.open', mb) && !top.classList.contains('open')) { $$('.mb', mb).forEach(x => x.classList.remove('open')); top.classList.add('open'); } });
    document.addEventListener('click', () => $$('.mb', mb).forEach(x => x.classList.remove('open')));
  }

  // ------------------------------------------------------------------ events
  const saveMenu = on => { $('#savebox').classList.toggle('open', on); $('#tb-more').setAttribute('aria-expanded', on); };
  $('#tb-more').addEventListener('click', e => { e.stopPropagation(); saveMenu(!$('#savebox').classList.contains('open')); });
  $('#savebox').addEventListener('keydown', e => { if (e.key === 'Escape' && $('#savebox').classList.contains('open')) { e.stopPropagation(); saveMenu(false); $('#tb-more').focus(); } });
  document.addEventListener('click', () => saveMenu(false));
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-cmd]');
    if (b && !b.disabled) { run(b.dataset.cmd); return; }
    const f = e.target.closest('[data-filter]');
    if (f) { for (const d of docs) d.filter = f.dataset.filter; update(); return; } // for both files, so that you can compare them
    const tt = e.target.closest('[data-twist]');
    if (tt) { const h = +tt.dataset.twist; showLayers(state, h, !state.open.has(h)); return; }
    const g = e.target.closest('[data-goto]');
    if (g) { const h = +g.dataset.goto; if (!visibleRows().some(o => o.hash === h)) { state.filter = 'all'; state.search = ''; at('search').value = ''; } select([h]); return; }
    if (e.target.id === 'play') { run('play'); return; }
    const sb = e.target.closest('[data-sub]');
    if (sb) { subSound = +sb.dataset.sub; $$('#subsel button').forEach(x => x.classList.toggle('on', x === sb)); stopAudio(); drawWave(selected()[0]); return; }
    const vb = e.target.closest('[data-velo]');
    if (vb) { veloTab = +vb.dataset.velo; $$('#velotabs button').forEach(x => x.classList.toggle('on', x === vb)); drawKeyboard(selected()[0]); return; }
    const key = e.target.closest('[data-key]');
    if (key) { playKey(+key.dataset.key, key); return; }
    const th = e.target.closest('th[data-sort]');
    if (th) { const c = th.dataset.sort; if (state.sort.col === c) { if (state.sort.dir < 0) state.sort = { col: 'hash', dir: 1 }; else state.sort = { col: c, dir: -1 }; } else state.sort = { col: c, dir: 1 }; renderTable(); }
  });
  function playKey(i, el) {
    const k = selected()[0]; if (!(k instanceof K.KKeymap)) return;
    const e = (k.maps[k.velo[veloTab]] || [])[i]; const info = $('#kbd-info');
    if (!e || ((k.method & 1) && e.ss === 0)) { if (info) info.textContent = K.noteName(i + 12) + ': nothing mapped'; return; }
    const { sid, ss } = k.entrySample(e);
    const s = state.objects.get(K.makeHash(sid, K.T_SAMPLE));
    if (info) info.textContent = K.noteName(i + 12) + ' → ' + (s ? 'Sample ' + sid + ' ' + s.name + (s.multiRoot ? ' (sound ' + ss + ')' : '') : 'Sample ' + sid + ' (ROM or missing)');
    if (!s) return;
    const hi = Math.max(0, Math.min(s.headers.length - 1, ss - 1));
    const note = (i * k.centsPerEntry + k.basePitch) / 100 + 12;
    const tuning = (k.method & 0x18) === 0x18 ? e.tuning - i * k.centsPerEntry : e.tuning; // in this form, the K2000 subtracts the pitch of the key
    playHeader(s, hi, (note - s.headers[hi].rootkey) * 100 + tuning, true);
    $$('#kbd .k.on').forEach(x => x.classList.remove('on')); el.classList.add('on');
  }

  // table selection. Each list has its own file, which the mouse or the focus makes the active one.
  const layerAt = tr => ({ h: +tr.dataset.p, i: +tr.dataset.l });
  let drag = null;       // what the user drags from a list: { from: file, hashes } or { from, layer }
  [$('#listpane'), $('#listpane2')].forEach((pane, side) => {
    const doc = () => docs[side], tw = $('.table-wrap', pane);
    let single = null;   // a click on one of more selected rows selects only this one, but not before the mouse button is up: it can be a drag
    pane.addEventListener('mousedown', e => { if (!activate(doc())) { e.preventDefault(); e.stopPropagation(); } }, true);
    pane.addEventListener('focusin', () => activate(doc()));
    tw.addEventListener('mousedown', e => {
      single = null; if (e.target.closest('[data-twist]')) return;
      const lt = e.target.closest('tr[data-l]');
      if (lt) { select([]); state.layer = layerAt(lt); update(); return; }
      const tr = e.target.closest('tr[data-h]');
      if (!tr) { if (!e.target.closest('th') && !e.target.closest('.empty') && (state.sel.size || state.layer)) select([]); return; }
      const h = +tr.dataset.h; state.layer = null;
      if (e.metaKey || e.ctrlKey) { if (state.sel.has(h)) state.sel.delete(h); else state.sel.add(h); state.anchor = h; state.focusHash = h; update(); }
      else if (e.shiftKey && state.anchor !== null) {
        const ids = state.rows.map(o => o.hash); const a = ids.indexOf(state.anchor), b = ids.indexOf(h);
        if (a >= 0 && b >= 0) { state.sel = new Set(ids.slice(Math.min(a, b), Math.max(a, b) + 1)); state.focusHash = h; update(); }
      } else if (split() && state.sel.has(h) && state.sel.size > 1) { if (e.button === 0) single = h; }
      else if (!(state.sel.has(h) && state.sel.size > 1 && e.button === 2)) { state.sel = new Set([h]); state.anchor = h; state.focusHash = h; update(); }
    });
    tw.addEventListener('mouseup', () => { if (single !== null) { state.sel = new Set([single]); state.anchor = state.focusHash = single; single = null; update(); } });
    tw.addEventListener('dblclick', e => {
      if (e.target.closest('[data-twist]')) return;
      const td = e.target.closest('td.name'); const tr = e.target.closest('tr[data-h]');
      if (tr && state.objects.get(+tr.dataset.h) instanceof K.KProgram) run('editProgram');
      else if (tr && state.objects.get(+tr.dataset.h) instanceof K.KKeymap) run('editKeymap');
      else if (tr && state.objects.get(+tr.dataset.h) instanceof K.KSetup) run('editSetup');
      else if (tr && isEnabled('editSample')) run('editSample');
      else if (td && tr) startInlineRename(+tr.dataset.h);
    });
    $('input[type=search]', pane).addEventListener('input', e => { doc().search = e.target.value; renderTable(false, doc()); });

    // drag objects to the other list, or a layer to a program
    tw.addEventListener('dragstart', e => {
      const tr = e.target.closest && e.target.closest('tr[draggable=true]'); if (!tr || !split() || !activate(doc())) return e.preventDefault();
      single = null;
      const from = doc(), layer = tr.dataset.l ? layerAt(tr) : null, objs = selected(); if (!layer && !objs.length) return e.preventDefault();
      drag = layer ? { from, layer } : { from, hashes: objs.map(o => o.hash) };
      const text = layer ? 'Layer ' + (layer.i + 1) + ' of ' + from.objects.get(layer.h).name : objs.length === 1 ? objs[0].typeName + ' ' + objs[0].name : objs.length + ' objects';
      const b = $('#dragged'); b.textContent = text; e.dataTransfer.setDragImage(b, -8, 14); e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/plain', text);
      document.body.classList.add(layer ? 'drag-layer' : 'drag-objects');
    });
    /** the row of the program that gets the layer, or null */
    const rowFor = e => {
      const t = e.target.closest && e.target.closest('tr[data-h], tr[data-l]'); if (!t) return null;
      const h = +(t.dataset.h || t.dataset.p), o = doc().objects.get(h);
      return hasLayers(o) && !(doc() === drag.from && h === drag.layer.h) ? $(`tr[data-h="${h}"]`, tw) : null;
    };
    const mark = n => { $$('.drop-here').forEach(x => { if (x !== n) x.classList.remove('drop-here'); }); if (n) n.classList.add('drop-here'); };
    pane.addEventListener('dragover', e => {
      if (!drag) return;
      const n = drag.layer ? rowFor(e) : doc() !== drag.from ? pane : null; mark(n);
      if (n) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
    });
    pane.addEventListener('dragleave', e => { if (drag && !pane.contains(e.relatedTarget)) mark(null); });
    pane.addEventListener('drop', e => {
      if (!drag) return;
      const { from, hashes, layer } = drag, row = layer && rowFor(e), to = doc(); e.preventDefault(); endDrag();
      if (layer) { if (row) copyLayer(from, to, layer, +row.dataset.h); } else if (to !== from) copyObjects(from, to, hashes);
    });
  });
  function endDrag() { drag = null; document.body.classList.remove('drag-layer', 'drag-objects'); $$('.drop-here').forEach(x => x.classList.remove('drop-here')); }
  document.addEventListener('dragend', endDrag);

  document.addEventListener('keydown', e => {
    if ($('#dlg').open) return;
    const inField = e.target.matches('input, select, textarea');
    const mod = isMac ? e.metaKey : e.ctrlKey;
    // shortcuts handled by the native menu in the app; here for the browser version
    if (!host.native && mod && !e.altKey) {
      const k = e.key.toLowerCase();
      const map = { n: e.shiftKey ? 'newProgram' : 'new', p: 'editProgram', k: 'editKeymap', t: 'editSample', u: 'editSetup', o: e.shiftKey ? 'openFromSynth' : 'open', s: e.shiftKey ? 'saveAs' : 'save', i: 'import', e: 'exportWav', z: e.shiftKey ? 'redo' : 'undo', y: 'redo', d: 'deselect', r: 'setRoot', j: 'fileInfo', l: e.shiftKey ? 'hearHere' : 'live' };
      if (k === 'a' && !inField) { e.preventDefault(); run('selectAll'); return; }
      if (map[k]) { e.preventDefault(); run(map[k]); return; }
    }
    if (library.isOpen()) return library.key(e);
    if (editing()) { if (e.key === 'Escape') { e.preventDefault(); run('closeEditor'); } else if (e.key === ' ' && sampleEditor.isOpen() && !e.target.matches('input, select, button')) { e.preventDefault(); sampleEditor.togglePlay(); } return; }
    if (inField) return;
    if (mod && e.key === 'ArrowDown') { e.preventDefault(); run('selectDependants'); return; }
    if (mod && e.key === 'ArrowUp') { e.preventDefault(); run('selectUsers'); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !mod) { e.preventDefault(); run('delete'); return; }
    if (e.key === 'Enter') { e.preventDefault(); run('rename'); return; }
    if (e.key === ' ') { e.preventDefault(); run('play'); return; }
    if (e.key === 'Escape') { stopAudio(); return; }
    if (split() && !mod && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && state.sel.size === 1) {
      const h = [...state.sel][0]; if (hasLayers(state.objects.get(h))) { e.preventDefault(); showLayers(state, h, e.key === 'ArrowRight'); } return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); state.layer = null;
      const ids = state.rows.map(o => o.hash); if (!ids.length) return;
      let i = ids.indexOf(state.focusHash); i = i < 0 ? (e.key === 'ArrowDown' ? 0 : ids.length - 1) : Math.max(0, Math.min(ids.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
      const h = ids[i];
      if (e.shiftKey && state.anchor !== null) { const a = ids.indexOf(state.anchor); state.sel = new Set(ids.slice(Math.min(a, i), Math.max(a, i) + 1)); state.focusHash = h; update(); scrollToHash(h); }
      else select([h]);
    }
  });

  // drag & drop
  let dragDepth = 0;
  window.addEventListener('dragenter', e => { if ([...e.dataTransfer.types].includes('Files')) { dragDepth++; $('#dropzone').classList.add('show'); e.preventDefault(); } });
  window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#dropzone').classList.remove('show'); } });
  window.addEventListener('dragover', e => { if (!drag) e.preventDefault(); });
  window.addEventListener('drop', async e => {
    e.preventDefault(); dragDepth = 0; $('#dropzone').classList.remove('show');
    const files = [];
    for (const f of e.dataTransfer.files) {
      const path = native && native.pathForFile ? native.pathForFile(f) : null;
      files.push({ name: f.name, path, data: new Uint8Array(await f.arrayBuffer()) });
    }
    if (!files.length) return;
    const pane = e.target.closest && e.target.closest('.listpane'), d = pane && docs[pane.id === 'listpane2' ? 1 : 0]; if (d && !activate(d)) return;
    const hasKrz = files.some(f => K.detectKind(f.data) === 'krz');
    if (hasKrz && !state.objects.size && !state.path) openFiles(files);
    else importFiles(files);
  });

  // ------------------------------------------------------------------ native bridge
  if (native) {
    document.body.classList.add('native'); if (isMac) document.body.classList.add('mac');
    native.onMenu(cmd => run(cmd));
    native.onOpenFiles(async files => { if (await askSaveChanges('opening another file')) openFiles(files); });
    native.onImportFiles(files => importFiles(files));
    native.onCloseRequest(async () => { native.closeReply(await askSaveAll('closing')); });
  } else {
    buildMenubar();
    window.addEventListener('beforeunload', e => { if (docs.some(dirty)) { e.preventDefault(); e.returnValue = ''; } });
  }

  // expose for automated tests
  window.kf = { get state() { return state; }, engine: host.engine, docs, activate, run, commands, openFiles, importFiles, K, editor, keymapEditor, sampleEditor, setupEditor, live, library };
  update();
})();
