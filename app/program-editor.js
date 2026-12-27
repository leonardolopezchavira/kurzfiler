/* KurzFiler for macOS — editor for K2000 programs. GPL v3 or later. */
(function () {
  'use strict';
  const K = window.KRZ, P = window.K2P;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const TABS = [['layer', 'Layer'], ['sound', 'Keymap & Pitch'], ['dsp', 'Algorithm'], ['env', 'Envelopes'], ['mod', 'LFO, ASR & FUN'], ['out', 'Output']];
  const LETTER = { 3: 'Upper', 4: 'Lower' };

  /**
   * host: { head: the part of the top bar with the number and the name, objects(): Map, change(label, fn, mergeKey), dialog, toast, rename(hash, name), closed(), synthName(type, id), editKeymap(program, id), covered(): true while the keymap editor is in front }
   */
  window.createProgramEditor = function (el, host) {
    let hash = null, layer = 0, tab = 'layer', block = 1, envTag = P.SEG.AMPENV, signature = null;
    let controls = new Map();   // control key -> { layer, fd }
    let graphs = [];            // functions that draw the parts that follow the values
    let gesture = 0;            // edits of one slider or graph drag share one undo step

    const program = () => host.objects().get(hash);
    const isOpen = () => hash !== null;
    const read = (l, fd) => P.get(program(), l, fd);
    const nameField = $('#pe-name', host.head);
    const mine = n => !!n && (el.contains(n) || n === nameField);

    // ---------------------------------------------------------------- changes
    function apply(label, fn, mergeKey) {
      try {
        const now = program(), next = fn(now);
        if (next === now) return;
        host.change(label, m => { m.set(hash, next); }, mergeKey);
      } catch (e) { host.toast(e.message, true); render(true); }
    }
    function setField(key, v, merge) {
      const c = controls.get(key); if (!c || !Number.isFinite(v)) return;
      apply('Change ' + c.fd.label, p => P.set(p, c.layer, c.fd, v), merge ? key + '#' + gesture : null);
    }
    function structural(label, fn) { apply(label, fn); }

    // ---------------------------------------------------------------- controls
    const keyOf = (l, fd) => l + '.' + fd.tag + '.' + fd.byte + '.' + fd.id;
    function objectName(type, h, romName) {
      const o = host.objects().get(h); if (o) return o.name;
      return romName;
    }
    const keymapLabel = id => id === 0 ? 'None' : objectName(37, K.makeHash(id, K.T_KEYMAP), P.romKeymapName(id)) || host.synthName(133, id) || 'not in this file';
    const effectLabel = b => b === 0 ? 'No effect' : objectName(113, P.effectHash(b), P.romEffectName(b)) || host.synthName(113, P.effectID(b)) || 'not in this file';

    /** options of a select: [[group label or null, [[value, text], ...]], ...] */
    function choices(fd) {
      switch (fd.kind) {
        case 'list': {
          const o = fd.options.map((t, v) => [v, t]).filter(x => x[1] !== null);
          return [[null, fd.reverse ? o.reverse() : o]];
        }
        case 'source': return P.SOURCE_GROUPS.map(([g, vs]) => [g, vs.filter(v => P.sourceAllowed(fd.scope, v)).map(v => [v, P.sourceName(v)])]).filter(g => g[1].length);
        case 'keymap': {
          const mine = [...host.objects().values()].filter(o => o.type === K.T_KEYMAP).map(o => [o.id, o.id + ' ' + o.name]);
          const have = new Set(mine.map(x => x[0]));
          return [[null, [[0, '0 None']]], ['In this file', mine], ['Built into the K2000', P.romList(P.ROM_KEYMAPS).filter(x => !have.has(x[0])).map(([i, n]) => [i, i + ' ' + n])]].filter(g => g[1].length);
        }
        case 'effect': {
          const mine = [...host.objects().values()].filter(o => o.type === K.T_EFFECT).map(o => [o.hash & 255, o.id + ' ' + o.name]);
          const have = new Set(mine.map(x => x[0]));
          return [['In this file', mine], ['Built into the K2000', P.romList(P.ROM_EFFECTS).filter(x => !have.has(x[0])).map(([b, n]) => [b, P.effectID(b) + ' ' + n])]].filter(g => g[1].length);
        }
      }
      return [];
    }
    function optionHTML(fd, v) {
      const groups = choices(fd);
      const opt = ([val, t]) => `<option value="${val}" ${val === v ? 'selected' : ''}>${esc(t)}</option>`;
      const known = groups.some(g => g[1].some(o => o[0] === v));
      const extra = known ? '' : opt([v, fd.kind === 'keymap' ? v + ' ' + keymapLabel(v) : fd.kind === 'effect' ? P.effectID(v) + ' ' + effectLabel(v) : P.text(fd, v)]);
      return extra + groups.map(([g, o]) => g ? `<optgroup label="${esc(g)}">${o.map(opt).join('')}</optgroup>` : o.map(opt).join('')).join('');
    }
    /** part of the slider that is filled, 0 to 1 */
    const filled = (v, lo, hi) => hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))).toFixed(4) : 0;
    const isSelect = fd => ['list', 'source', 'keymap', 'effect'].includes(fd.kind);
    function control(l, fd) {
      const key = keyOf(l, fd), v = read(l, fd);
      controls.set(key, { layer: l, fd });
      const a = `data-f="${key}" aria-label="${esc(fd.label)}"`;
      if (fd.kind === 'flag') return `<label class="pe-switch"><input type="checkbox" ${a} ${v === fd.on ? 'checked' : ''}><i></i></label>`;
      if (isSelect(fd)) {
        const number = fd.kind === 'keymap' || fd.kind === 'effect';
        return `<span class="pe-pick ${number ? 'num' : ''}">${number ? `<input type="text" class="pe-val" ${a} value="${fd.kind === 'effect' ? P.effectID(v) : v}" spellcheck="false">` : ''}<select ${a}>${optionHTML(fd, v)}</select></span>`;
      }
      const [lo, hi] = P.limits(program(), l, fd);
      return `<span class="pe-num"><input type="range" ${a} min="${lo}" max="${hi}" value="${v}" style="--filled:${filled(v, lo, hi)}" tabindex="-1"><input type="text" class="pe-val" ${a} value="${esc(P.text(fd, v))}" spellcheck="false" autocomplete="off"></span>`;
    }
    const row = (l, fd, note) => `<div class="pe-row" ${fd.hint ? `title="${esc(fd.hint)}"` : ''}><span class="pe-label">${esc(fd.label)}${note ? `<small>${esc(note)}</small>` : ''}</span>${control(l, fd)}</div>`;
    /** a source and the depth that belongs to it, in one row */
    const pair = (l, a, b) => `<div class="pe-row pair"><span class="pe-label">${esc(a.label)}</span>${control(l, a)}<span class="pe-label">${esc(b.label.replace(' depth', ''))}</span>${control(l, b)}</div>`;
    const MODULATION = ['Source 1', 'Depth', 'Source 2', 'Depth control', 'Minimum depth', 'Maximum depth'];
    function rows(l, fds) {
      const list = fds.filter(fd => fd.when !== 'stereo' || read(l, P.LAYER_FIELDS.keymap[1]) === 1);
      const at = list.findIndex((fd, i) => MODULATION.every((t, k) => list[i + k] && list[i + k].label === t));
      const plain = x => x.map(fd => row(l, fd)).join('');
      if (at < 0) return plain(list);
      const [src1, depth, src2, by, min, max] = list.slice(at, at + 6);
      return plain(list.slice(0, at)) + '<div class="pe-sub">Modulation</div>' + pair(l, src1, depth) + pair(l, src2, min) + pair(l, by, max) + plain(list.slice(at + 6));
    }
    const card = (title, body, cls, side) => `<section class="pe-card ${cls || ''}">${title ? `<div class="pe-title"><h4>${title}</h4>${side || ''}</div>` : ''}${body}</section>`;

    /** write the current values into the controls that are already on the page */
    function syncValues() {
      const p = program(), active = document.activeElement;
      $$('[data-f]', el).forEach(n => {
        const c = controls.get(n.dataset.f); if (!c) return;
        const v = P.get(p, c.layer, c.fd);
        if (n.type === 'checkbox') n.checked = v === c.fd.on;
        else if (n.type === 'range') { const [lo, hi] = P.limits(p, c.layer, c.fd); n.min = lo; n.max = hi; n.value = v; n.style.setProperty('--filled', filled(v, lo, hi)); }
        else if (n.tagName === 'SELECT') { if (![...n.options].some(o => +o.value === v)) n.innerHTML = optionHTML(c.fd, v); n.value = String(v); }
        else if (n !== active || n.dataset.typing !== '1') n.value = c.fd.kind === 'effect' ? P.effectID(v) : c.fd.kind === 'keymap' ? v : P.text(c.fd, v);
      });
    }

    // ---------------------------------------------------------------- layer list
    const RANGE = P.LAYER_FIELDS.range, KEYMAP = P.LAYER_FIELDS.keymap[0];
    const railEffect = b => { const t = effectLabel(b); return t === 'not in this file' ? 'Effect ' + P.effectID(b) : t; };
    function railHTML() {
      const p = program(), n = p.numLayers();
      let html = `<button class="pe-item ${layer === P.PROGRAM ? 'on' : ''}" data-layer="${P.PROGRAM}"><b>Program</b><small>${esc(railEffect(P.get(p, P.PROGRAM, P.PROGRAM_FIELDS.effect[0])))}</small></button><div class="pe-rail-title">Layers</div>`;
      for (let i = 0; i < n; i++) {
        const lo = P.get(p, i, RANGE[0]), hi = P.get(p, i, RANGE[1]), alg = P.get(p, i, P.ALGORITHM);
        const from = Math.max(0, Math.min(127, lo)), to = Math.max(from, Math.min(127, hi));
        html += `<button class="pe-item ${layer === i ? 'on' : ''}" data-layer="${i}"><b><span>${i + 1}</span> ${esc(P.usesKeymap(alg) ? keymapLabel(P.get(p, i, KEYMAP)) : 'Oscillators')}</b><small>${K.noteName(lo)} – ${K.noteName(hi)} · Alg ${alg}</small><i class="pe-keys"><i style="left:${from / 1.28}%;width:${(to - from + 1) / 1.28}%"></i></i></button>`;
      }
      return html;
    }

    // ---------------------------------------------------------------- pages
    function programPage() {
      const F = P.PROGRAM_FIELDS, l = P.PROGRAM;
      const globals = read(l, F.common.find(x => x.id === 'globals')) === 1;
      return `<div class="pe-grid">${card('Playing', rows(l, F.common))}${card('Effect', rows(l, F.effect))}
        ${F.effectMods.map((m, i) => card('Effect control ' + 'AB'[i], rows(l, m))).join('')}</div>
        ${globals ? `<h3>Global modulators <small>shared by all layers</small></h3><div class="pe-grid">${P.modulators(true).map(m => card(m.name, rows(l, m.fields))).join('')}</div>` : ''}`;
    }
    function layerPage() {
      const F = P.LAYER_FIELDS;
      return `<div class="pe-grid">${card('Key and velocity range', rows(layer, F.range))}${card('Playing', rows(layer, F.playing))}${card('Enable', rows(layer, F.enable) + '<p class="hint">The layer plays while the control source is between Minimum and Maximum.</p>')}${card('Pedals and release', rows(layer, F.pedals))}${card('Velocity triggers', rows(layer, F.vtrig))}</div>`;
    }
    function soundPage() {
      const F = P.LAYER_FIELDS;
      if (!P.usesKeymap(read(layer, P.ALGORITHM))) return `<div class="pe-grid">${card('Keymap and pitch', '<p class="hint">Algorithms 26 to 31 make their sound with two oscillators. They do not play a keymap, and the pitch is set in the F1 and F2 blocks.</p><button class="btn small" data-tab="dsp">Show Algorithm</button>')}</div>`;
      return `<div class="pe-grid">${card('Keymap', rows(layer, F.keymap), '', keymapButtons())}${card('Pitch', rows(layer, F.pitch))}</div>`;
    }

    const keymapButtons = () => '<span class="tb-flex"></span>' + (read(layer, P.LAYER_FIELDS.keymap[1]) === 1 ? [['Edit Keymap', 0], ['Edit Second', 2]] : [['Edit Keymap', 0]]).map(([t, i]) => `<button class="btn small" type="button" data-keymap="${i}">${t}</button>`).join('');
    function algorithmDiagram(alg, bl, withNames) {
      if (!bl) return '';
      const cells = P.usesKeymap(alg) ? [`<button type="button" class="pe-block pitch" data-tab="sound" style="flex:1"><small>Keymap</small><b>PITCH</b></button>`] : [];
      for (const b of bl) cells.push(`<button type="button" class="pe-block ${withNames && b.block === block ? 'on' : ''}" data-block="${b.block}" style="flex:${b.width}"><small>F${b.block}${b.width > 1 ? '–F' + (b.block + b.width - 1) : ''}</small><b>${esc(P.functionName(b.code))}</b></button>`);
      return cells.join('');
    }
    function dspPage() {
      const p = program(), alg = read(layer, P.ALGORITHM), bl = P.blocks(p, layer);
      controls.set('alg', null);
      const names = Object.keys(P.ALGORITHMS).map(Number);
      const known = names.includes(alg);
      const top = fn => `<div class="pe-alg"><label><h4>Algorithm</h4> <select id="pe-alg">${known ? '' : `<option value="${alg}" selected>${alg} (unknown)</option>`}${names.map(n => `<option value="${n}" ${n === alg ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <button class="btn small" type="button" id="pe-alg-all">Show All…</button><span class="hint">${P.DOUBLE_OUTPUT.has(alg) ? 'Two outputs' : 'One output'}${P.usesKeymap(alg) ? '' : ' · does not use the keymap'}</span><span class="tb-flex"></span>${fn}</div>`;
      if (!bl) return top('') + `<p class="hint">This layer has an algorithm number that the K2000 does not list. It is kept as it is until you choose another one.</p>`;
      if (!bl.some(b => b.block === block)) block = bl[0].block;
      const b = bl.find(x => x.block === block);
      const opts = b.choices.includes(b.code) ? b.choices : [b.code].concat(b.choices);
      let html = top(`<label class="pe-fn">Function in F${b.block}${b.width > 1 ? '–F' + (b.block + b.width - 1) : ''} <select id="pe-fn">${opts.map(c => `<option value="${c}" ${c === b.code ? 'selected' : ''}>${esc(P.functionName(c))}</option>`).join('')}</select></label>`);
      html += `<div class="pe-chain" id="pe-chain" title="Click a block to change it. The Musician's Guide shows how the blocks of each algorithm are wired.">${algorithmDiagram(alg, bl, true)}</div>`;
      if (!b.pages.length) return html + '<p class="hint">This block does nothing, so it has no settings.</p>';
      html += `<div class="pe-grid">${b.pages.map(g => {
        const all = P.inputFields(g.block, g.page), pad = all.find(fd => fd.label === 'Pad');
        return card(`F${g.block} ${P.PAGE_NAMES[g.page]}`, rows(layer, all.filter(fd => fd !== pad)), '', pad ? `<div class="pe-row pad"><span class="pe-label">Pad</span>${control(layer, pad)}</div>` : '');
      }).join('')}</div>`;
      // the envelopes that control this block can be changed here too
      const uses = envelopeUses(blockSets([b]));
      return html + EV.filter(([, name]) => uses.has(name)).map(([tag, name]) => `<div class="pe-title env"><h4>${name}</h4><span class="hint">controls ${esc(listText(uses.get(name)))}</span></div>${graphHTML(tag, 'low', true)}`).join('');
    }

    // ---- envelopes
    const EV = [[P.SEG.AMPENV, 'AMPENV'], [P.SEG.ENV2, 'ENV2'], [P.SEG.ENV3, 'ENV3']];
    const NATURAL = 1, SIDE = 16, TOP = 28, BOTTOM = 20;
    const isNatural = tag => tag === P.SEG.AMPENV && read(layer, P.ENV_MODE) === NATURAL;
    const listText = l => l.length > 3 ? l.slice(0, 2).join(', ') + ' and ' + (l.length - 2) + ' more' : l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0];
    const blockSets = bl => bl.flatMap(b => b.pages.map(g => [`F${g.block} ${P.PAGE_NAMES[g.page]}`, P.inputFields(g.block, g.page)]));
    /** which of the settings [[title, fields], ...] have an envelope as their source: name of the envelope -> titles */
    function envelopeUses(sets) {
      const uses = new Map();
      for (const [title, fields] of sets) for (const fd of fields) {
        if (fd.kind !== 'source') continue;
        const name = P.sourceName(read(layer, fd)); if (!EV.some(e => e[1] === name)) continue;
        const l = uses.get(name) || []; if (!l.includes(title)) l.push(title); uses.set(name, l);
      }
      return uses;
    }
    function layerSets() {
      const F = P.LAYER_FIELDS, shared = globalsOn();
      return [...(P.usesKeymap(read(layer, P.ALGORITHM)) ? [['Pitch', F.pitch]] : []), ...blockSets(P.blocks(program(), layer) || []), ['the crossfade', F.crossfade], ['the alternative start', F.keymap], ['the layer delay', F.playing], ['the layer enable', F.enable],
        ...P.modulators(false).filter(m => !(shared && m.shared)).map(m => [m.name, m.fields]), ...P.ENVCTL_FIELDS.map(c => [c.name + ' control', c.fields])];
    }
    /** attack segments 2 and 3 do nothing while their time is 0 (Musician's Guide, page 6-26) */
    const skipped = (q, i) => (i === 1 || i === 2) && read(layer, q.time) === 0;
    function envGeometry(tag, w, h) {
      const small = h < 80, side = small ? 4 : SIDE, over = small ? 5 : TOP, under = small ? 5 : BOTTOM;
      const e = P.envelopeFields(tag), amp = tag === P.SEG.AMPENV, top = amp ? 150 : 100, low = amp ? 0 : -100;
      const y = v => over + (h - over - under) * (top - Math.max(low, Math.min(top, v))) / (top - low);
      const width = raw => 12 + Math.sqrt(Math.max(0, raw)) * 5; // the scale of the times is already close to logarithmic
      const ws = e.points.map(q => width(read(layer, q.time))), hold = 50, sum = ws.reduce((a, b) => a + b, 0) + hold, k = Math.min(w / 240, (w - 2 * side) / sum);
      let x = side; const pts = [];
      let level = 0;
      e.points.forEach((q, i) => {
        if (i === 4) x += hold * k;
        x += ws[i] * k;
        const off = skipped(q, i); // the envelope goes on from the level before it
        if (!off) level = q.level ? read(layer, q.level) : 0;
        pts.push({ x, y: y(level), level, off, q });
      });
      return { y, pts, side, holdX: [pts[3].x, pts[3].x + hold * k] };
    }
    function envGraph(tag, w, h, values) {
      const { y, pts, side, holdX } = envGeometry(tag, w, h), zero = y(0).toFixed(1), small = h < 80;
      const line = [[side, y(0)], ...pts.slice(0, 4).map(q => [q.x, q.y]), [holdX[1], pts[3].y], ...pts.slice(4).map(q => [q.x, q.y])];
      const d = 'M' + line.map(q => q.map(n => n.toFixed(1)).join(' ')).join(' L');
      let html = `<rect class="hold" x="${holdX[0].toFixed(1)}" width="${(holdX[1] - holdX[0]).toFixed(1)}" y="0" height="${h}"/><line class="zero" x1="0" x2="${w}" y1="${zero}" y2="${zero}"/>
        <path class="fill" d="${d} L${line[line.length - 1][0].toFixed(1)} ${zero} L${side} ${zero}Z"/><path class="line" d="${d}"/>`;
      if (small) return html;
      html += `<text x="${((holdX[0] + holdX[1]) / 2).toFixed(1)}" y="${h - 5}">key held</text>`;
      let free = 0; // a name is left out if it would cover the one before it
      pts.forEach((q, i) => {
        if (!q.off) {
          const next = pts.slice(i + 1).find(n => !n.off), room = next ? next.x - q.x : w - q.x;
          const full = values && room > 150 && q.x > 75, t = q.q.name + (full ? ` ${P.text(q.q.time, read(layer, q.q.time))} ${q.level}%` : ''), half = full ? 62 : 15;
          if (q.x - half >= free) { html += `<text x="${Math.min(q.x, w - half).toFixed(1)}" y="${(q.y - 13).toFixed(1)}">${t}</text>`; free = q.x + half + 4; }
        }
        html += `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${q.off ? 4.5 : 6}" class="${q.off ? 'off' : ''}" data-point="${i}"><title>${q.q.name}${q.off ? ': no effect while its time is 0' : ''}</title></circle>`;
      });
      return html;
    }
    /** the graph is drawn when it is on the page and its size is known */
    function graphHTML(tag, cls, values) {
      if (isNatural(tag)) return '<p class="hint">Natural uses the envelope that is stored with the sample. To draw your own, choose User on the Envelopes page.</p>';
      graphs.push(() => { const g = $('#pe-g' + tag, el); if (g && g.clientWidth) g.innerHTML = envGraph(tag, g.clientWidth, g.clientHeight, values); });
      return `<svg class="pe-graph ${cls}" id="pe-g${tag}" data-env="${tag}"></svg>`;
    }
    function envPage() {
      const uses = envelopeUses(layerSets()), name = EV.find(e => e[0] === envTag)[1];
      const about = n => { const l = (n === 'AMPENV' ? ['the volume'] : []).concat(uses.get(n) || []); return l.length ? 'controls ' + listText(l) : 'not used in this layer'; };
      const pick = ([tag, n]) => {
        graphs.push(() => { const g = $('#pe-t' + tag, el); if (g) g.innerHTML = isNatural(tag) ? '' : envGraph(tag, 130, 48); });
        return `<button type="button" class="pe-pickenv ${tag === envTag ? 'on' : ''}" data-pick="${tag}" aria-pressed="${tag === envTag}"><span><b>${n}</b><small>${esc(about(n))}</small></span><svg class="pe-graph" id="pe-t${tag}" width="130" height="48" aria-hidden="true"></svg></button>`;
      };
      const e = P.envelopeFields(envTag);
      const cell = fd => { const key = keyOf(layer, fd); controls.set(key, { layer, fd }); return `<input type="text" class="pe-val" data-f="${key}" aria-label="${esc(fd.label)}" value="${esc(P.text(fd, read(layer, fd)))}" spellcheck="false">`; };
      const table = () => `<table class="pe-env"><tr><th></th>${e.points.map(q => `<th>${q.name}</th>`).join('')}<th></th><th></th></tr>
          <tr><td>Time</td>${e.points.map(q => `<td>${cell(q.time)}</td>`).join('')}<td>Loop</td><td>${control(layer, e.loop)}</td></tr>
          <tr><td>Level</td>${e.points.map(q => `<td>${q.level ? cell(q.level) : '0%'}</td>`).join('')}<td>Repeats</td><td>${control(layer, e.count)}</td></tr></table>`;
      return `<div class="pe-picks">${EV.map(pick).join('')}</div>
        <div class="pe-title"><h4>${name}</h4><span class="hint">${isNatural(envTag) ? '' : 'Drag the points, or type below. Att2 and Att3 have no effect while their time is 0.'}</span><span class="tb-flex"></span>${envTag === P.SEG.AMPENV ? row(layer, P.ENV_MODE) : ''}</div>
        ${isNatural(envTag) ? '<p class="hint">Natural uses the envelope that is stored with the sample. Choose User to draw your own.</p>' : graphHTML(envTag, 'high') + table()}
        <div class="pe-title rule"><h4>Envelope control</h4><span class="hint">changes the speed of the amplitude envelope</span></div><div class="pe-grid three">${P.ENVCTL_FIELDS.map(c => `<section class="pe-group"><h5>${c.name}</h5>${rows(layer, c.fields)}</section>`).join('')}</div>`;
    }

    const globalsOn = () => P.get(program(), P.PROGRAM, P.PROGRAM_FIELDS.common.find(x => x.id === 'globals')) === 1;
    function modPage() {
      const shared = globalsOn();
      const mods = P.modulators(false).filter(m => !(shared && m.shared));
      return `${shared ? `<p class="hint">Globals is on, so ASR2, LFO2, FUN2 and FUN4 belong to the whole program. <a data-layer="${P.PROGRAM}">Show them</a></p>` : ''}<div class="pe-grid three">${mods.map(m => card(m.name, rows(layer, m.fields))).join('')}</div>`;
    }
    function outPage() {
      const two = P.DOUBLE_OUTPUT.has(read(layer, P.ALGORITHM));
      const out = (two ? [3, 4] : [4]).map(b => card(two ? LETTER[b] + ' output' : 'Output', rows(layer, P.outputFields(b))));
      return `<div class="pe-grid">${out.join('')}${card('Crossfade', rows(layer, P.LAYER_FIELDS.crossfade))}</div>`;
    }
    const PAGES = { layer: layerPage, sound: soundPage, dsp: dspPage, env: envPage, mod: modPage, out: outPage };

    // ---------------------------------------------------------------- render
    function render(force) {
      if (!isOpen() || host.covered()) return;
      const p = program();
      if (!p || P.whyNotEditable(p)) { close(); return; }
      if (layer >= p.numLayers()) layer = p.numLayers() - 1;
      controls = new Map(); graphs = [];
      const page = layer === P.PROGRAM ? programPage() : PAGES[tab]();
      // the page is rebuilt only if it has other controls than before, so that a slider can be dragged
      const bl = layer === P.PROGRAM ? null : P.blocks(p, layer);
      const sig = [hash, layer, tab, block, [...controls.keys()].join(), p.numLayers(), tab === 'dsp' && bl ? P.get(p, layer, P.ALGORITHM) + ':' + bl.map(b => b.code).join() + [...envelopeUses(blockSets(bl.filter(b => b.block === block)))].join() : '', tab === 'env' ? envTag : ''].join('|');
      if (sig === signature && !force) {
        syncValues(); graphs.forEach(g => g());
        $('#pe-layers', el).innerHTML = railHTML();
      } else {
        const same = signature && signature.split('|').slice(0, 3).join() === sig.split('|').slice(0, 3).join();
        const scroll = same && $('#pe-page', el) ? $('#pe-page', el).scrollTop : 0;
        signature = sig;
        const n = p.numLayers();
        el.innerHTML = `<div class="pe-body"><aside class="pe-rail"><div id="pe-layers">${railHTML()}</div>
            <div class="pe-tools"><button class="btn small" type="button" data-do="add">Add</button><button class="btn small" type="button" data-do="dup" ${layer < 0 ? 'disabled' : ''}>Duplicate</button><button class="btn small" type="button" data-do="del" ${layer < 0 || n < 2 ? 'disabled' : ''}>Delete</button><button class="btn small" type="button" data-do="up" title="Move the layer up" ${layer < 1 ? 'disabled' : ''}>Move up</button><button class="btn small" type="button" data-do="down" title="Move the layer down" ${layer < 0 || layer >= n - 1 ? 'disabled' : ''}>Move down</button></div>
            ${n > 3 ? '<p class="hint">The K2000 plays programs with more than 3 layers only on its drum channel.</p>' : ''}</aside>
            <div class="pe-main"><nav class="pe-tabs" aria-label="Pages of the layer">${layer === P.PROGRAM ? '' : TABS.map(([k, t]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'on' : ''}">${esc(t)}</button>`).join('')}</nav>
            <div class="pe-page" id="pe-page">${page}</div></div></div>`;
        graphs.forEach(g => g());
        $('#pe-page', el).scrollTop = scroll;
      }
      $('.pe-id', host.head).textContent = p.id;
      if (nameField !== document.activeElement) nameField.value = p.name;
      $$('.pe-val', el).forEach(n => { if (n.dataset.typing !== '1') n.dataset.shown = n.value; });
    }

    // ---------------------------------------------------------------- events
    function commitText(n) {
      n.dataset.typing = '';
      const c = controls.get(n.dataset.f); if (!c || n.value === n.dataset.shown) return;
      const v = P.parse(c.fd, n.value);
      if (v === null) host.toast('"' + n.value + '" is not a value for ' + c.fd.label + '.', true);
      else setField(n.dataset.f, v);
      if (isOpen()) { syncValues(); n.dataset.shown = n.value; }
    }
    el.addEventListener('input', e => {
      const n = e.target;
      if (n.matches('.pe-val')) n.dataset.typing = '1';
      else if (n.type === 'range') setField(n.dataset.f, +n.value, true);
    });
    el.addEventListener('change', e => {
      const n = e.target;
      if (n.id === 'pe-alg') return structural('Change Algorithm', p => P.setAlgorithm(p, layer, +n.value));
      if (n.id === 'pe-fn') return structural('Change Function', p => P.setFunction(p, layer, block, +n.value));
      if (n.matches('.pe-val')) return commitText(n);
      if (n.type === 'checkbox') { const c = controls.get(n.dataset.f); return setField(n.dataset.f, n.checked ? c.fd.on : 1 - c.fd.on); }
      if (n.tagName === 'SELECT') setField(n.dataset.f, +n.value);
    });
    nameField.addEventListener('change', () => { if (isOpen()) { host.rename(hash, nameField.value); render(); } });
    new ResizeObserver(() => { if (isOpen()) graphs.forEach(g => g()); }).observe(el);
    el.addEventListener('focusin', e => { if (e.target.matches('.pe-val')) e.target.select(); });
    const onKey = e => {
      const n = e.target;
      if (n.id === 'pe-name' || n.matches('.pe-val')) {
        if (e.key === 'Enter') { e.preventDefault(); n.blur(); return; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); n.value = n.id === 'pe-name' ? program().name : n.dataset.shown; n.dataset.typing = ''; n.blur(); return; }
      }
      if (n.matches('.pe-val') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        if (n.dataset.typing === '1') commitText(n);
        const c = controls.get(n.dataset.f); if (!c) return;
        const dir = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1), skip = (c.fd.kind === 'num' && P.scale(c.fd.scale).skip) || [];
        let v = read(c.layer, c.fd) + dir;
        while (skip.includes(v)) v += Math.sign(dir);
        setField(n.dataset.f, v, true);
        n.select();
      }
    };
    el.addEventListener('keydown', onKey); nameField.addEventListener('keydown', onKey);
    el.addEventListener('focusout', () => { gesture++; });
    el.addEventListener('pointerup', () => { gesture++; });
    el.addEventListener('click', e => {
      const t = e.target;
      const b = t.closest('[data-block]'); if (b && el.contains(b)) { block = +b.dataset.block; return render(); }
      const pe = t.closest('[data-pick]'); if (pe) { envTag = +pe.dataset.pick; return render(); }
      const tb = t.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; return render(); }
      const li = t.closest('[data-layer]'); if (li) { layer = +li.dataset.layer; return render(); }
      const km = t.closest('[data-keymap]'); if (km) return host.editKeymap(hash, read(layer, P.LAYER_FIELDS.keymap[+km.dataset.keymap]));
      if (t.id === 'pe-alg-all') return chooseAlgorithm();
      const d = t.closest('[data-do]'); if (!d) return;
      const at = layer, n = program().numLayers();
      if (d.dataset.do === 'add') { layer = n; structural('Add Layer', P.addLayer); }
      else if (d.dataset.do === 'dup') { layer = at + 1; structural('Duplicate Layer', p => P.duplicateLayer(p, at)); }
      else if (d.dataset.do === 'del') { layer = Math.min(at, n - 2); structural('Delete Layer', p => P.deleteLayer(p, at)); }
      else { layer = at + (d.dataset.do === 'up' ? -1 : 1); structural('Move Layer', p => P.moveLayer(p, at, layer)); }
    });
    // drag the points of an envelope: up and down for the level, sideways for the time
    el.addEventListener('pointerdown', e => {
      const c = e.target.closest('circle[data-point]'), svg = c && c.closest('svg'); if (!svg) return;
      e.preventDefault(); gesture++;
      if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
      const tag = +svg.dataset.env, q = P.envelopeFields(tag).points[+c.dataset.point], amp = tag === P.SEG.AMPENV;
      const box = svg.getBoundingClientRect(), perPixel = (amp ? 150 : 200) / (box.height - TOP - BOTTOM);
      const x0 = e.clientX, y0 = e.clientY, t0 = read(layer, q.time), at = envGeometry(tag, box.width, box.height).pts[+c.dataset.point], l0 = at.level, merge = 'env' + tag + c.dataset.point + '#' + gesture;
      const move = ev => {
        let t = Math.round(t0 + (ev.clientX - x0) / 2); if (t > 0 && t < 4) t = t0 > 2 ? 0 : 4;
        const lv = l0 - (ev.clientY - y0) * perPixel;
        if (at.off) t = Math.max(4, t); // a segment that is dragged gets the shortest time, so that it takes part
        apply('Change ' + q.name, p => { const r = P.set(p, layer, q.time, t); return q.level ? P.set(r, layer, q.level, lv) : r; }, merge);
      };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); gesture++; };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    });
    async function chooseAlgorithm() {
      const now = read(layer, P.ALGORITHM), at = layer;
      const mini = n => { const t = Object.keys(P.ALGORITHMS[n]).map(Number); return (P.usesKeymap(n) ? '<i class="p">P</i>' : '') + t.map((b, i) => `<i style="flex:${(t[i + 1] || 5) - b}">F${b}</i>`).join(''); };
      const r = await host.dialog('Choose an Algorithm', `<div class="pe-algs">${Object.keys(P.ALGORITHMS).map(n => `<label class="${+n === now ? 'on' : ''}"><input type="radio" name="alg" value="${n}" ${+n === now ? 'checked' : ''}><b>${n}</b><span>${mini(n)}</span></label>`).join('')}</div><p class="hint">P is the pitch of the keymap. Functions that also fit the new algorithm are kept; the others start empty.</p>`,
        [{ label: 'Cancel', cancel: true }, { label: 'Choose', primary: true, collect: b => { const c = $('input[name=alg]:checked', b); return c ? +c.value : null; } }]);
      if (r && r !== true && isOpen()) structural('Change Algorithm', p => P.setAlgorithm(p, at, r));
    }

    // ---------------------------------------------------------------- open and close
    function open(h) {
      const p = host.objects().get(h), why = P.whyNotEditable(p);
      if (why) { host.dialog('This program cannot be edited', `<p><b>${esc(p.name)}</b></p><p>${esc(why)}</p><p class="hint">KurzFiler keeps it exactly as it is when you save.</p>`, [{ label: 'OK', primary: true }]); return false; }
      hash = h; layer = 0; tab = 'layer'; block = 1; envTag = P.SEG.AMPENV; signature = null;
      el.hidden = false; document.body.classList.add('editing');
      render();
      return true;
    }
    function close() {
      if (!isOpen()) return;
      const n = document.activeElement; if (mine(n)) n.blur(); // takes over a value that is still being typed
      hash = null; signature = null;
      el.hidden = true; el.innerHTML = ''; document.body.classList.remove('editing');
      host.closed();
    }
    /** true if a text field of the editor has text that is not taken over yet */
    const typing = () => { const n = document.activeElement; return mine(n) && (n.dataset.typing === '1' || (n.id === 'pe-name' && n.value !== program().name)); };
    const commit = () => { const n = document.activeElement; if (typing()) n.blur(); };
    return { open, close, render, isOpen, typing, commit, hash: () => hash, show(l, t, b) { if (l !== undefined) layer = l; if (t) tab = t; if (b) block = b; render(); } };
  };
})();
