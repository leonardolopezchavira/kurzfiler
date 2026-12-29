/* KurzFiler for macOS — user interface of the library: programs of many files in one list. GPL v3 or later. */
(function () {
  'use strict';
  const L = window.K2L, F = window.KFP;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => n.toLocaleString('en-US'), count = (n, one) => num(n) + ' ' + one + (n === 1 ? '' : 's');
  const baseName = p => p.split('/').pop(), dirOf = p => p.slice(0, Math.max(0, p.lastIndexOf('/')));
  /** a folder of the library is its path. 'path/' is only the files directly in it; '' is the full library. */
  const holds = (f, file) => !f || (f.endsWith('/') ? dirOf(file) === f.slice(0, -1) : file.startsWith(f + '/'));
  /** the row below the folder at that a file belongs to: a subfolder, or the files directly in at */
  const childOf = (at, file) => { const from = at ? at.length + 1 : 0, i = file.indexOf('/', from); return i < 0 ? at + '/' : file.slice(0, i); };
  const ROW = 34;               // the height of a row in px, as in app.css: only the rows on the screen are in the page
  const NEEDS = { rom: 'Built-in sounds', ram: 'Has samples', opt: 'Needs another ROM', part: 'Something missing', other: 'K2500 or K2600' };
  const PLAYS = ['rom', 'ram'];
  const icon = d => `<svg class="lib-i" viewBox="0 0 14 14" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    rom: icon('<circle class="full" cx="7" cy="7" r="4"/>'), ram: icon('<path d="M1 7h2l1.5-4 2.500 8 2.500-8L11 7h2"/>'),
    opt: icon('<circle cx="7" cy="7" r="4.500" stroke-dasharray="2.500 2"/>'), part: icon('<path d="M7 1.500 13 12.500H1zM7 5.500v3.500"/>'), other: icon('<path d="M3 3l8 8m0-8-8 8"/>'),
    star: icon('<path class="star" d="M7 1.300 8.700 5l4 .450-3 2.700.850 3.950L7 10.100 3.450 12.100l.850-3.950-3-2.700 4-.450z"/>'), tag: icon('<path d="M1.500 2h5l6 6-4.500 4.500-6.500-6.500z"/><circle class="full" cx="4.300" cy="4.800" r=".9"/>'),
    all: icon('<path d="M1.500 3.500h11M1.500 7h11M1.500 10.500h11"/>'), folder: icon('<path d="M1 11.500v-9h4l1.500 1.800H13v7.200z"/>')
  };

  /**
   * el: the section for the list. host: { toolbar, host: { load, choose, scan, onProgress, show, loadMarks, saveMarks } or null, open(path, id), hear(path, id, 'here' or 'synth'), selected(path, id, builtIn): the selected program, and if it needs only built-in sounds; or no program, hereText: the text of the button that plays a program on this computer, or '', add(path, id), collecting(): the number of programs in the new file or null, seconds(bytes): time to send samples, changed(), toast, dialog, fmtBytes }
   */
  window.createLibrary = function (el, host) {
    const disk = host.host;
    const set = { hideRepeats: true, hideBad: true, roms: [] };
    try { Object.assign(set, JSON.parse(localStorage.getItem('kf-library') || '{}')); } catch (e) { }
    const keep = () => { try { localStorage.setItem('kf-library', JSON.stringify(set)); } catch (e) { } };
    let shown = false, data = null, busy = null, fresh = false;    // busy: { done, all } while files are read
    let text = '', need = null, at = '', folder = '', only = null, by = { col: 'name', dir: 1 };
    // only: null for all programs, { star: true } for the favorites, or { tag }
    let marks = null, saving = null, tagging = false;             // the marks of K2L.soundID; the timer that saves them; true while the user types a tag
    // at: the folder whose subfolders are on the left; folder: the filter, at or a row below it
    let all = [], base = [], rows = [], picked = null;             // all entries; those that match the text; those in the list; the selected entry
    const has = () => L.romBits(set.roms);
    const plays = (e, n = need, o = only) => n ? e.need === n : !!o || !set.hideBad || PLAYS.includes(e.need);   // favorites and tagged programs are never hidden
    const NONE = { star: false, tags: [], note: '' }, mark = e => (marks && marks.get(L.markOf(marks, e))) || NONE;
    const isMarked = (e, o = only) => !o || (o.star ? mark(e).star : mark(e).tags.includes(o.tag));
    const tagNames = () => [...new Set([...marks ? marks.values() : []].flatMap(m => m.tags))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }));
    const inFolder = e => e.copies.some(c => holds(folder, c.file));
    const same = (a, b) => a && b && a.p === b.p && a.file === b.file;
    const needText = e => e.need === 'ram' ? host.fmtBytes(e.p.ram) + ' of samples' : NEEDS[e.need];

    el.innerHTML = `<nav class="lib-side" aria-label="Filters"></nav>
      <div class="lib-main"><div class="list-head"><label class="search"><svg viewBox="0 0 20 20"><circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4"/></svg><input type="search" id="lib-search" placeholder="Search programs and files" aria-label="Search programs and files" spellcheck="false" autocomplete="off"></label><span class="tb-note" id="lib-count" role="status"></span><span class="tb-flex"></span>
        <label class="lib-check"><input type="checkbox" id="lib-repeats">Hide repeats</label><label class="lib-check"><input type="checkbox" id="lib-bad">Hide what will not play</label></div>
      <div class="table-wrap" id="lib-wrap" tabindex="0"><table class="objects lib-table"><thead><tr><th class="l-star"><span class="sr">Favorite</span></th>${[['name', 'Name'], ['need', 'What it needs'], ['layers', 'Layers'], ['file', 'File'], ['copies', 'Copies']].map(([c, t]) => `<th data-lib-sort="${c}" class="l-${c}">${t}</th>`).join('')}</tr></thead><tbody></tbody></table><div class="empty"></div></div></div>
      <aside class="lib-info" aria-label="Selected program"></aside>`;
    const side = $('.lib-side', el), wrap = $('#lib-wrap', el), body = $('tbody', el), empty = $('.empty', el), info = $('.lib-info', el), field = $('#lib-search', el);

    // ---------------------------------------------------------------- what is in the list
    function rebuild() {
      const there = f => !!data && data.files.some(x => x.programs && x.programs.length && holds(f, x.path));
      while (at && !there(at)) at = dirOf(at); // folders can go away
      if (!there(folder) || !holds(at, folder)) folder = at;
      if (marks && data && L.follow(marks, data.files)) saveMarks(0);
      const old = picked; all = data ? L.entries(data.files, has(), !set.hideRepeats) : []; picked = old && all.find(e => e.copies.some(c => c.file === old.file && c.p.id === old.p.id)) || null; search();
    }
    function enter(f) { at = folder = f; filter(); const b = $(f ? '[data-lib-up]' : '[data-lib-folder]', side); if (b) b.focus({ preventScroll: true }); }
    function search() { base = text.trim() ? all.filter(L.matcher(text, e => { const m = mark(e); return m === NONE ? '' : [...m.tags, m.note].join('\n'); })) : all; filter(); }
    function filter(stay) {
      if (only && only.tag && !tagNames().includes(only.tag)) only = null;
      rows = L.sort(base.filter(e => plays(e) && isMarked(e) && inFolder(e)), by.col, by.dir);
      if (picked && !rows.some(e => same(e, picked))) picked = null;
      if (stay) return render();
      wrap.scrollTop = 0; render(); reveal();
    }
    /** the rows stay in the page: with new rows, a second click would not be a double-click */
    function pick(e) { if (!same(picked, e)) tagging = false; picked = e; reveal(); for (const tr of body.querySelectorAll('tr[data-row]')) tr.classList.toggle('sel', same(rows[+tr.dataset.row], e)); renderInfo(); if (e.need === 'other') host.selected(null); else host.selected(abs(e.file), e.p.id, e.need === 'rom'); }
    function reveal() {
      const i = picked ? rows.findIndex(e => same(e, picked)) : -1; if (i < 0) return;
      const top = i * ROW, room = wrap.clientHeight - $('thead', el).offsetHeight;
      if (top < wrap.scrollTop) wrap.scrollTop = top; else if (top + ROW > wrap.scrollTop + room) wrap.scrollTop = top + ROW - room;
    }

    // ---------------------------------------------------------------- drawing
    function render() {
      if (!shown) return;
      $('#lib-folder').textContent = data ? F.parts(data.folder).join(' › ') : ''; $('#lib-folder').title = data ? data.folder : '';
      for (const b of host.toolbar.querySelectorAll('[data-lib]')) b.disabled = !!busy || (b.dataset.lib === 'scan' && !data);
      $('#lib-repeats', el).checked = set.hideRepeats; $('#lib-bad', el).checked = set.hideBad;
      const total = all.reduce((a, e) => a + (plays(e) ? 1 : 0), 0);
      $('#lib-count', el).textContent = busy ? 'Reading files: ' + num(busy.done) + ' of ' + num(busy.all) : !data ? '' : rows.length === total ? count(total, 'program') : num(rows.length) + ' of ' + count(total, 'program');
      renderSide(); renderRows(); renderInfo();
      empty.classList.toggle('show', !rows.length);
      if (!rows.length) empty.innerHTML = !data && !busy ? `<div class="empty-mark">K</div><h2>All your programs in one list</h2><p>Select the folder with your Kurzweil files. KurzFiler reads the files in it and in its subfolders. It does not change them.</p><div class="empty-actions"><button class="btn primary" type="button" data-lib="choose">Select Folder…</button></div>`
        : busy && !all.length ? '<p>KurzFiler reads your files. The next time, it reads only new and changed files.</p>' : !all.length ? '<h2>No programs</h2><p>There are no Kurzweil files with programs in this folder.</p>' : '<p>No programs match.</p>';
    }
    function renderSide() {
      const here = base.filter(e => inFolder(e)), n = { all: 0, star: 0 }, tags = new Map(tagNames().map(t => [t, 0]));
      for (const e of here) {
        if (isMarked(e)) n[e.need] = (n[e.need] || 0) + 1;
        if (plays(e, null, null)) n.all++;
        const m = mark(e); if (m.star) n.star++; for (const t of m.tags) tags.set(t, tags.get(t) + 1);
      }
      const item = (kind, key, ic, label, c, on, more = '') => `<li><button type="button" data-lib-${kind}="${esc(key)}" class="${on ? 'on' : ''}" aria-pressed="${on}">${ic}<span class="t" title="${esc(label)}">${esc(label)}</span><span class="n">${num(c)}</span>${more}</button></li>`;
      const needs = l => '<ul class="typelist">' + l.map(k => item('need', k, ICONS[k], NEEDS[k], n[k] || 0, need === k)).join('') + '</ul>';
      const folders = new Map(), deep = new Set(); // deep: the rows that have subfolders
      if (data) for (const f of data.files) if (f.programs && f.programs.length && holds(at, f.path)) { const k = childOf(at, f.path); folders.set(k, 0); if (!k.endsWith('/') && dirOf(f.path) !== k) deep.add(k); }
      let inAt = 0; for (const e of base) if (plays(e) && isMarked(e)) { const k = new Set(e.copies.filter(c => holds(at, c.file)).map(c => childOf(at, c.file))); if (k.size) inAt++; for (const f of k) folders.set(f, folders.get(f) + 1); }
      const names = [...folders.keys()].sort((a, b) => a.endsWith('/') - b.endsWith('/') || a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })), up = dirOf(at);
      const row = f => item('folder', f, ICONS.folder, f.endsWith('/') ? 'Not in a subfolder' : baseName(f), folders.get(f), folder === f, deep.has(f) ? '<span class="lib-into" data-lib-into title="Show the subfolders">›</span>' : '<span class="lib-into"></span>');
      const bad = data ? data.files.filter(f => f.error).length : 0, focus = side.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
      side.innerHTML = !data ? '' : `<div class="side-title">Programs found</div><ul class="typelist">${item('need', '', ICONS.all, set.hideBad ? 'Ready to play' : 'All programs', n.all, !need && !only)}${item('only', '', ICONS.star, 'Favorites', n.star, !!only && !!only.star)}</ul>
        ${tags.size ? '<div class="side-title">Your tags</div><ul class="typelist">' + [...tags].map(([t, c]) => item('only', t, ICONS.tag, t, c, !!only && only.tag === t)).join('') + '</ul>' : ''}
        <div class="side-title">What they need</div>${needs(PLAYS)}<div class="side-title">${set.hideBad ? 'Hidden: will not play fully' : 'Will not play fully'}</div>${needs(['opt', 'part', 'other'])}
        ${at ? `<div class="side-title">Folders</div><button type="button" class="lib-up" data-lib-up title="Back to ${esc(up ? baseName(up) : 'all folders')}">‹ ${esc(up ? baseName(up) : 'All folders')}</button><ul class="typelist">${item('folder', at, ICONS.folder, baseName(at), inAt, folder === at, '<span class="lib-into"></span>')}</ul><ul class="typelist lib-below">${names.map(row).join('')}</ul>`
          : folders.size > 1 || deep.size ? '<div class="side-title">Folders</div><ul class="typelist">' + names.map(row).join('') + '</ul>' : ''}
        <div class="side-spacer"></div>${bad ? `<button type="button" class="lib-errors" data-lib="errors">${count(bad, 'file')} not read</button>` : ''}
        <div class="lcd"><div class="lcd-row"><span>Files</span><b>${num(data.files.length)}</b></div><div class="lcd-row"><span>${set.hideRepeats ? 'Sounds' : 'Programs'}</span><b>${num(all.length)}</b></div><div class="lcd-row"><span>Ready</span><b>${num(all.filter(e => PLAYS.includes(e.need)).length)}</b></div></div>`;
      if (focus) for (const k of ['libNeed', 'libOnly', 'libFolder', 'libUp']) if (k in focus) { const b = [...side.querySelectorAll('button')].find(x => x.dataset[k] === focus[k]); if (b) b.focus({ preventScroll: true }); }
    }
    function renderRows() {
      if (!shown) return;
      for (const th of el.querySelectorAll('th')) { const on = th.dataset.libSort === by.col; th.classList.toggle('sorted', on); th.classList.toggle('desc', on && by.dir < 0); th.setAttribute('aria-sort', on ? by.dir < 0 ? 'descending' : 'ascending' : 'none'); }
      const from = Math.max(0, Math.floor(wrap.scrollTop / ROW) - 10), to = Math.min(rows.length, from + Math.ceil(wrap.clientHeight / ROW) + 20);
      const space = n => n ? `<tr class="space"><td colspan="6" style="height:${n * ROW}px"></td></tr>` : '';
      body.innerHTML = space(from) + rows.slice(from, to).map((e, i) => { const c = new Set(e.copies.map(x => x.file)).size; return `<tr data-row="${from + i}" class="${same(e, picked) ? 'sel' : ''}"><td class="l-star">${starButton(e, 'data-lib-star tabindex="-1"')}</td><td class="name">${esc(e.p.name) || '<i>unnamed</i>'}</td><td class="info need-${e.need}"><span class="tag">${ICONS[e.need]}${needText(e)}</span></td><td class="info">${e.p.layers}</td><td class="info" title="${esc(e.file)}">${esc(baseName(e.file))}</td><td class="info">${c > 1 ? c : ''}</td></tr>`; }).join('') + space(rows.length - to);
    }
    const starButton = (e, more) => { const on = mark(e).star; return `<button type="button" class="lib-star ${on ? 'on' : ''}" ${more} aria-pressed="${on}" aria-label="Favorite" title="${on ? 'Remove from favorites' : 'Add to favorites'}">${ICONS.star}</button>`; };
    function reason(e) {
      if (e.need === 'opt') { const r = L.missingRoms(e.p, has()); return `This program uses the ${r.join(' and the ')} ROM, which your K2000 does not have. You can change this in <b>Sound ROMs</b>.`; }
      if (e.need === 'part') return e.p.short ? 'The sound of a sample is not complete in this file. Possibly the file is one part of a set.' : 'This program uses keymaps or samples that are not in its file. Possibly they are in a different file of the same folder.';
      return e.need === 'other' ? 'This program is for a K2500 or K2600. A K2000 cannot play all its functions.' : '';
    }
    /** draws the panel again, but keeps the focus and the text of the field that the user types in */
    function renderInfo() {
      if (!shown) return;
      const f = info.contains(document.activeElement) ? document.activeElement : null, id = f && f.id, now = f && f.selectionStart !== undefined ? [f.value, f.selectionStart, f.selectionEnd] : null, top = info.scrollTop;
      redrawing = true; drawInfo(); redrawing = false; info.scrollTop = top;
      const g = id && $('#' + id, info); if (g) { g.focus({ preventScroll: true }); if (now) { if (id === 'lib-tag') g.value = now[0]; g.setSelectionRange(now[1], now[2]); } }
    }
    let redrawing = false;
    function drawInfo() {
      const e = picked; if (!e) { info.innerHTML = data ? '<div class="insp-empty"><p>Select a program to see its files.</p></div>' : ''; return; }
      const files = new Map(); for (const c of e.copies) if (!files.has(c.file)) files.set(c.file, c.p.id);
      const own = data.files.find(f => f.path === e.file).programs, near = own.filter(p => p.id !== e.p.id), why = reason(e), m = mark(e), n = host.collecting();
      const send = e.need === 'other' ? '' : e.p.layers > 3 ? 'It has more than 3 layers. Set the MIDI channel to the drum channel of the K2000 to hear it.' : e.p.ram ? `If the K2000 does not have its samples, KurzFiler sends them first: ${host.seconds(e.p.ram)}.` : '';
      info.innerHTML = `<div class="insp-head"><div class="lib-head"><div class="insp-title">${esc(e.p.name) || '<i>unnamed</i>'}</div>${starButton(e, 'id="lib-fav" data-lib="star"')}</div><div class="insp-sub">Program ${e.p.id} · ${count(e.p.layers, 'layer')} · ${needText(e).replace(/^[A-Z](?!\d)/, c => c.toLowerCase())}</div></div>
        ${host.hereText ? `<button type="button" class="btn edit" id="lib-here" data-lib="here" ${e.need === 'other' ? 'disabled' : ''}>${host.hereText}</button>` : ''}<button type="button" class="btn${host.hereText ? '' : ' edit'}" id="lib-hear" data-lib="hear" ${e.need === 'other' ? 'disabled' : ''}>Hear on K2000</button>${send ? `<p class="hint lib-send">${send}</p>` : ''}
        <div class="lib-two"><button type="button" class="btn" id="lib-open" data-lib="open">Open</button><button type="button" class="btn" id="lib-add" data-lib="add">${n === null ? 'Add to New File' : 'Add to File'}</button></div>
        ${n === null ? '' : `<p class="hint lib-send">The new file has ${count(n, 'program')}. To see and save it, click <b>Objects</b>.</p>`}${why ? `<p class="lib-why">${ICONS[e.need]}<span>${why}</span></p>` : ''}
        <div class="card"><h4>${files.size === 1 ? 'File' : 'Found in ' + files.size + ' files'}</h4>${[...files].map(([f, id]) => `<button type="button" class="lib-file" data-lib-file="${esc(f)}" data-id="${id}" title="Open this file"><b>${esc(baseName(f))}</b><small>${esc(f.split('/').slice(0, -1).join(' › ') || 'Not in a subfolder')}</small></button>`).join('')}
          <div class="actions"><button type="button" class="btn small" data-lib="show">${F.showFile}</button></div></div>
        <div class="card"><h4>Your tags</h4><div class="lib-tags">${m.tags.map(t => `<span class="lib-chip">${esc(t)}<button type="button" data-lib-untag="${esc(t)}" aria-label="Remove the tag ${esc(t)}" title="Remove">×</button></span>`).join('')}${tagging
          ? `<input class="tf" type="text" id="lib-tag" list="lib-taglist" maxlength="24" placeholder="New tag" aria-label="New tag" autocomplete="off" spellcheck="false"><datalist id="lib-taglist">${tagNames().filter(t => !m.tags.includes(t)).map(t => `<option value="${esc(t)}">`).join('')}</datalist>` : '<button type="button" class="btn small" id="lib-addtag" data-lib="tag">Add Tag</button>'}</div></div>
        <div class="card"><h4>Your note</h4><textarea id="lib-note" class="tf" rows="3" maxlength="2000" placeholder="Write a note" aria-label="Your note">${esc(m.note)}</textarea><p class="hint">Tags and notes stay on this ${F.computer}. Your files do not change.</p></div>
        ${near.length ? `<div class="card"><h4>More from ${esc(baseName(e.file))}</h4><ul class="linklist">${near.slice(0, 12).map(p => `<li><a tabindex="0" role="button" data-lib-near="${p.id}">${esc(p.name) || 'unnamed'}</a><span class="r">${p.id}</span></li>`).join('')}</ul>${near.length > 12 ? `<p class="hint">and ${count(near.length - 12, 'more program')}</p>` : ''}</div>` : ''}`;
    }

    // ---------------------------------------------------------------- favorites, tags and notes
    /** changes the mark of an entry. fn gets { star, tags, note } */
    function change(e, fn) {
      const key = L.markOf(marks, e) || L.soundID(e.p), m = { name: e.p.name, file: e.file, id: e.p.id, star: false, tags: [], note: '', ...marks.get(key) };
      m.tags = m.tags.slice(); fn(m);
      if (m.star || m.tags.length || m.note.trim()) marks.set(key, m); else marks.delete(key);
    }
    /** wait: time in ms, so that not each letter of a note is saved */
    function saveMarks(wait) {
      clearTimeout(saving);
      const now = () => { saving = null; disk.saveMarks(Object.fromEntries(marks)).catch(e => { console.warn(e); host.toast('KurzFiler could not save your tags and notes: ' + e.message, true); }); };
      if (wait) saving = setTimeout(now, wait); else now();
    }
    const flush = () => { if (saving) saveMarks(0); };
    window.addEventListener('pagehide', flush);
    function star(e) { change(e, m => { m.star = !m.star; }); saveMarks(0); filter(true); }
    function addTags(value) {
      const have = tagNames(), e = picked;
      for (const t of value.split(',').map(x => x.trim().replace(/\s+/g, ' ').slice(0, 24)).filter(Boolean)) {
        const name = have.find(x => x.toLowerCase() === t.toLowerCase()) || t;
        change(e, m => { if (!m.tags.some(x => x.toLowerCase() === name.toLowerCase())) m.tags.push(name); });
      }
      saveMarks(0);
    }
    /** closes the field for a new tag */
    function endTag(value) { tagging = false; if (value.trim()) addTags(value); filter(true); }
    info.addEventListener('input', e => { if (e.target.id === 'lib-note' && picked) { change(picked, m => { m.note = e.target.value; }); saveMarks(400); } });
    info.addEventListener('focusout', e => { if (redrawing) return; if (e.target.id === 'lib-note') flush(); if (e.target.id === 'lib-tag' && tagging) endTag(e.target.value); });
    info.addEventListener('keydown', e => {
      if (e.target.id !== 'lib-tag' || (e.key !== 'Enter' && e.key !== 'Escape')) return;
      e.preventDefault(); e.stopPropagation(); endTag(e.key === 'Enter' ? e.target.value : ''); const b = $('#lib-addtag', info); if (b) b.focus({ preventScroll: true });
    });

    // ---------------------------------------------------------------- the folder
    async function scan(dir, quiet) {
      if (busy) return;
      busy = { done: 0, all: 0 }; render();
      const before = data && data.folder === dir ? new Map(data.files.map(f => [f.path, f.time])) : null;
      try {
        const next = await disk.scan(dir); data = next; busy = null; if (!before) { at = folder = ''; picked = null; }
        const changed = before ? next.files.filter(f => before.get(f.path) !== f.time).length : 0, gone = before ? [...before.keys()].filter(p => !next.files.some(f => f.path === p)).length : 0;
        if (!before || changed || gone) rebuild(); else render();
        if (!before) host.toast('Read ' + count(next.files.length, 'file'));
        else if (changed || gone) host.toast([changed && count(changed, 'new or changed file'), gone && count(gone, 'file') + (gone === 1 ? ' is' : ' are') + ' not there any more'].filter(Boolean).join(', '));
        else if (!quiet) host.toast('No new files');
      } catch (e) { busy = null; render(); host.toast('KurzFiler cannot read the folder ' + dir + '. Connect its disk, or select a different folder.', true); console.warn(e); }
    }
    const abs = f => F.join(data.folder, f);
    const open = (f, id) => { if (!busy) return host.open(abs(f), id); host.toast('KurzFiler still reads your files.'); };
    const actions = {
      async choose() { const d = await disk.choose(); if (d) await scan(d); },
      scan: () => data && scan(data.folder),
      open: () => picked && open(picked.file, picked.p.id),
      hear: () => picked && host.hear(abs(picked.file), picked.p.id, 'synth'),
      here: () => picked && host.hear(abs(picked.file), picked.p.id, 'here'),
      add: async () => { if (picked) { await host.add(abs(picked.file), picked.p.id); renderInfo(); } },
      star: () => picked && star(picked),
      tag() { tagging = true; renderInfo(); $('#lib-tag', info).focus(); },
      show: () => picked && disk.show(abs(picked.file)),
      errors: () => host.dialog('Files That KurzFiler Did Not Read', `<ul class="lib-badlist">${data.files.filter(f => f.error).map(f => `<li><b>${esc(f.path)}</b><small>${esc(f.error)}</small></li>`).join('')}</ul>`, [{ label: 'OK', primary: true }]),
      async roms() {
        const r = await host.dialog('Sound ROMs', `<p>Select the optional sound ROMs that your K2000 has. KurzFiler hides the programs that use other sound ROMs.</p>${L.ROMS.map(([b, n]) => `<label class="lv-check"><input type="checkbox" value="${b}" ${set.roms.includes(b) ? 'checked' : ''}><span>${n} ROM<small>Its objects have the numbers ${b}00 thru ${b}99.</small></span></label>`).join('')}`,
          [{ label: 'Cancel', cancel: true }, { label: 'OK', primary: true, collect: b => [...b.querySelectorAll('input:checked')].map(i => +i.value) }]);
        if (r) { set.roms = r; keep(); rebuild(); }
      }
    };

    // ---------------------------------------------------------------- events
    const act = e => { const b = e.target.closest('[data-lib]'); if (b && !b.disabled) actions[b.dataset.lib](); return !!b; };
    host.toolbar.addEventListener('click', act);
    let clicked = null;           // the folder of the last click
    el.addEventListener('click', e => {
      if (act(e)) return;
      let b;
      if ((b = e.target.closest('[data-lib-need]'))) { need = b.dataset.libNeed || null; if (!need) only = null; filter(); }
      else if ((b = e.target.closest('[data-lib-only]'))) { const t = b.dataset.libOnly, on = only && (only.tag || '') === t; only = on ? null : t ? { tag: t } : { star: true }; need = null; filter(); }
      else if ((b = e.target.closest('[data-lib-star]'))) star(rows[+b.closest('tr').dataset.row]);
      else if ((b = e.target.closest('[data-lib-untag]'))) { const t = b.dataset.libUntag; change(picked, m => { m.tags = m.tags.filter(x => x !== t); }); saveMarks(0); filter(true); }
      else if ((b = e.target.closest('[data-lib-folder]'))) {
        const f = b.dataset.libFolder, deep = !!b.querySelector('[data-lib-into]');
        if (deep && (e.target.closest('[data-lib-into]') || (e.detail > 1 && f === clicked))) enter(f);   // the first click drew the list again, thus there is no dblclick event
        else if (e.detail > 1 && f === clicked) { folder = f; filter(); }
        else { folder = folder === f ? at : f; filter(); }
        clicked = f;
      }
      else if (e.target.closest('[data-lib-up]')) enter(dirOf(at));
      else if ((b = e.target.closest('[data-lib-sort]'))) { const c = b.dataset.libSort; by = { col: c, dir: by.col === c ? -by.dir : 1 }; filter(); }
      else if ((b = e.target.closest('[data-lib-file]'))) open(b.dataset.libFile, +b.dataset.id);
      else if ((b = e.target.closest('[data-lib-near]'))) near(+b.dataset.libNear);
    });
    /** shows a different program of the same file, also if the filters hide it */
    function near(id) { const f = picked.file, is = c => c.file === f && c.p.id === id, e = rows.find(x => x.copies.some(is)) || all.find(x => x.copies.some(is)); if (e) pick(e); }
    wrap.addEventListener('mousedown', e => { if (e.target.closest('[data-lib-star]')) return; const tr = e.target.closest('tr[data-row]'); if (tr) pick(rows[+tr.dataset.row]); });
    wrap.addEventListener('dblclick', e => { if (!e.target.closest('[data-lib-star]') && e.target.closest('tr[data-row]')) actions.open(); });
    let drawing = false; wrap.addEventListener('scroll', () => { if (!drawing) { drawing = true; requestAnimationFrame(() => { drawing = false; renderRows(); }); } });
    new ResizeObserver(() => renderRows()).observe(wrap);
    field.addEventListener('input', () => { text = field.value; search(); });
    $('#lib-repeats', el).addEventListener('change', e => { set.hideRepeats = e.target.checked; keep(); rebuild(); });
    $('#lib-bad', el).addEventListener('change', e => { set.hideBad = e.target.checked; keep(); filter(); });
    if (disk) disk.onProgress(p => { if (busy) { busy = p; if (shown) $('#lib-count', el).textContent = 'Reading files: ' + num(p.done) + ' of ' + num(p.all); } });

    return {
      isOpen: () => shown,
      async open() {
        shown = true; el.hidden = false; host.changed(); render(); field.focus(); field.select();
        if (!marks) {
          let m = {}; try { m = await disk.loadMarks(); } catch (e) { console.warn(e); return host.toast('KurzFiler cannot read your tags and notes: ' + e.message, true); }
          if (!marks) marks = new Map(Object.entries(m).map(([k, x]) => [k, { ...x, star: !!x.star, tags: Array.isArray(x.tags) ? x.tags : [], note: String(x.note || '') }]));
        }
        if (!data && !busy) { data = await disk.load(); if (data) rebuild(); }
        if (data && !fresh) { fresh = true; scan(data.folder, true); } // new files are found without a click, one time
      },
      refresh: () => renderInfo(),
      close() { if (!shown) return; flush(); tagging = false; shown = false; el.hidden = true; host.changed(); },
      key(e) {
        const mod = e.metaKey || e.ctrlKey || e.altKey;
        if (e.target.id === 'lib-note' || e.target.id === 'lv-note') { if (e.key === 'Escape') { e.preventDefault(); e.target.blur(); } return; }
        if (e.key === 'Escape') { e.preventDefault(); if (e.target === field && field.value) { field.value = text = ''; search(); } else this.close(); }
        else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !mod && rows.length) { e.preventDefault(); const i = picked ? rows.findIndex(x => same(x, picked)) : -1; pick(rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]); }
        else if (e.key === 'ArrowRight' && !mod && e.target.querySelector && e.target.querySelector('[data-lib-into]')) { e.preventDefault(); enter(e.target.dataset.libFolder); }
        else if (e.key === 'ArrowLeft' && !mod && at && (e.target.dataset.libFolder !== undefined || e.target.dataset.libUp !== undefined)) { e.preventDefault(); enter(dirOf(at)); }
        else if (e.key === 'Enter' && e.target.dataset.libNear) near(+e.target.dataset.libNear);
        else if (e.key === 'Enter' && !e.target.closest('button, a, .livebar')) { e.preventDefault(); actions.open(); }
      }
    };
  };
})();
