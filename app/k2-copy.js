/*
 * KurzFiler for macOS — copies objects from one file to another, with the objects that they use, and copies
 * layers from one program to another. No dependencies except krz-core and k2-program; works in Node and in the browser.
 * GPL v3 or later.
 *
 * Nothing here changes the files. Each function returns a plan, and the caller puts plan.objects into the target file.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./krz-core.js'), require('./k2-program.js'));
  else root.K2C = factory(root.KRZ, root.K2P);
})(typeof self !== 'undefined' ? self : this, function (K, P) {
  'use strict';
  const FX = P.SEG.FX, EFFECT_AT = 1;                      // the segment of a program with the number of its effect, and where it is there
  const isProgram = o => o instanceof K.KProgram, isSetup = o => o instanceof K.KSetup;
  const SETUP_EFFECT = 2;                                  // where the number of the effect is in a setup

  /** hash of the effect of a program or a setup, or null */
  function effectOf(p) {
    if (isSetup(p)) return p.problem || !p.data[SETUP_EFFECT] ? null : P.effectHash(p.data[SETUP_EFFECT]);
    if (!isProgram(p)) return null;
    const s = p.problem ? null : p.segs.find(x => x.tag === FX), b = s ? s.data[EFFECT_AT] : 0;
    return b ? P.effectHash(b) : null;
  }
  /** the hashes of all objects that an object uses. The effect of a program or a setup is one of them. */
  function uses(o) {
    const e = effectOf(o);
    return e === null ? o.dependants() : [...o.dependants(), e];
  }
  /** the same object with other numbers for the objects that it uses. links: old hash -> new hash */
  function relink(o, links) {
    if (![...uses(o)].some(h => links.has(h))) return o;
    if (o.problem) throw new Error('Program ' + o.id + ' "' + o.name + '" has data that KurzFiler does not know. Its keymaps need new numbers in the other file, so it cannot be copied.');
    const e = effectOf(o), n = o.withLinks(links);
    if (e === null || !links.has(e)) return n;
    if (isSetup(o)) { const data = n.data.slice(); data[SETUP_EFFECT] = links.get(e) & 255; return n.withData(data); }
    return n.withSegs(n.segs.map(s => { if (s.tag !== FX) return s; const data = s.data.slice(); data[EFFECT_AT] = links.get(e) & 255; return { tag: s.tag, data }; }));
  }
  /** true if the K2000 has this object in its ROM */
  function inROM(h) {
    const t = K.hashType(h), id = K.hashID(h);
    if (t === K.T_EFFECT) return id < 100 || !!P.romEffectName(h & 255);
    return id < 200 || (t === K.T_KEYMAP && !!P.romKeymapName(id));
  }

  const sameBytes = (a, b) => a === b || (a.length === b.length && a.every((v, i) => v === b[i]));
  /** true if two objects are the same, apart from their numbers */
  function same(a, b) {
    if (a === b) return true;
    if (a.type !== b.type || a.name !== b.name) return false;
    if (!(a instanceof K.KSample)) return sameBytes(a.body(), b.body());
    const none = new Uint8Array(0);
    // a clone, because bodyWith can write to the headers
    return a.headers.length === b.headers.length && a.headers.every((h, i) => (h.data || none).length === (b.headers[i].data || none).length) &&
      sameBytes(a.clone().body(), b.clone().body()) && a.headers.every((h, i) => sameBytes(h.data || none, b.headers[i].data || none));
  }

  /** the hashes that an object can get when its own is not free, in the order of preference */
  function* numbers(h, mode, start) {
    const t = K.hashType(h);
    if (t >= 32 && t < 64) {
      const fill = mode === K.FILL.FILL && [K.T_PROGRAM, K.T_KEYMAP, K.T_SAMPLE].includes(t);
      if (!fill) yield h;
      for (let id = Math.max(200, fill ? start : K.hashID(h)); id < 1000; id++) yield K.makeHash(id, t);
      for (let id = 200; id < 1000; id++) yield K.makeHash(id, t);
      return;
    }
    yield h;
    // the numbers of these types that are not in the ROM: 200 to 899 for an effect, and from 200 for a song and a QA bank
    const [lo, hi] = t === K.T_EFFECT ? [48, 117] : [96, 255];
    for (let b = Math.max(lo, h & 255); b <= hi; b++) yield (h & 0xff00) | b;
    for (let b = lo; b <= hi; b++) yield (h & 0xff00) | b;
  }

  const ORDER = [K.T_EFFECT, K.T_SAMPLE, K.T_KEYMAP, K.T_PROGRAM, K.T_SETUP];
  const rank = h => { const i = ORDER.indexOf(K.hashType(h)); return i < 0 ? ORDER.length : i; };

  /**
   * Copies objects from one file to another, with all objects that they use. An object that the target already
   * has is not copied again. mode and start are those of the import (K.FILL).
   * Returns {
   *   objects: Map of the new objects for the target, links: Map old hash -> hash in the target,
   *   roots: the hashes of the wanted objects in the target, reused: hashes in the target that were there already,
   *   replaced: objects of the target that get lost (only when the numbers are kept, K.FILL.MERGE),
   *   missing: [{ hash, by: the object that uses it, other: the object with this number in the target or null }]
   * }
   */
  function copy(source, wanted, target, mode, start) {
    const need = new Set(), missing = new Map(), todo = wanted.filter(h => source.has(h));
    const roots = todo.slice();
    while (todo.length) {
      const h = todo.pop(); if (need.has(h)) continue;
      need.add(h);
      for (const d of uses(source.get(h))) {
        if (source.has(d)) todo.push(d);
        else if (!inROM(d) && !missing.has(d)) missing.set(d, { hash: d, by: source.get(h), other: target.get(d) || null });
      }
    }
    // a number is not free if an object is only in the K2000 and has this number
    const taken = new Set([...target.keys(), ...missing.keys()]), byName = new Map(), key = o => o.type + ':' + o.name;
    for (const o of target.values()) {
      for (const d of uses(o)) taken.add(d);
      if (!byName.has(key(o))) byName.set(key(o), []);
      byName.get(key(o)).push(o);
    }
    const merge = mode === K.FILL.MERGE, objects = new Map(), links = new Map(), changed = new Map(), reused = [], replaced = [];
    for (const h of [...need].sort((a, b) => rank(a) - rank(b) || a - b)) {
      const o = relink(source.get(h), changed), here = target.get(h);
      let to = null;
      if (here && same(here, o)) to = h;
      else if (!merge) { const twin = (byName.get(key(o)) || []).find(x => same(x, o)); if (twin) to = twin.hash; }
      if (to !== null) reused.push(to);
      else {
        if (merge) { to = h; if (here) replaced.push(here); }
        else for (const n of numbers(h, mode, start || 200)) if (!taken.has(n)) { to = n; break; }
        if (to === null) throw new Error('No free object number left for ' + K.typeName(h) + 's.');
        let c = o; if (to !== h) { c = o.clone(); c.hash = to; }
        objects.set(to, c); taken.add(to);
        if (!merge) { if (!byName.has(key(c))) byName.set(key(c), []); byName.get(key(c)).push(c); }
      }
      links.set(h, to); if (to !== h) changed.set(h, to);
    }
    return { objects, links, roots: [...new Set(roots.map(h => links.get(h)))], reused, replaced, missing: [...missing.values()] };
  }

  /**
   * Copies one layer of a program to the end of another program, with the keymaps and samples that it uses. The two
   * programs can be in the same file. Returns the same as copy, and also
   *   layer: the number of the new layer from 0, globals: true if the target program has its own ASR2, LFO2, FUN2 and FUN4 for all layers.
   */
  function copyLayer(source, program, layer, target, to, mode, start) {
    const from = source.get(program), old = target.get(to), why = [from, old].map(P.whyNotEditable);
    [from, old].forEach((p, i) => { if (why[i]) throw new Error('Program ' + p.id + ' "' + p.name + '" cannot be edited. ' + why[i]); });
    const one = P.takeLayer(from, layer), plan = copy(source, one.dependants(), target, mode, start);
    for (const h of one.dependants()) if (!source.has(h) && !inROM(h) && !plan.missing.some(m => m.hash === h)) plan.missing.push({ hash: h, by: from, other: target.get(h) || null });
    const changed = new Map([...plan.links].filter(([a, b]) => a !== b)), next = P.putLayer(old, one.withLinks(changed));
    plan.objects.set(to, next); plan.roots = [to];
    plan.layer = next.numLayers() - 1; plan.globals = P.sharedDiffer(old, one);
    return plan;
  }
  return { uses, relink, same, inROM, copy, copyLayer };
});
