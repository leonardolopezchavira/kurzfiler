/*
 * KurzFiler for macOS — finds programs in many Kurzweil files: what each program needs, and which programs are the same.
 * No dependencies except krz-core and k2-program; works in Node and in the browser. GPL v3 or later.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./krz-core.js'), require('./k2-program.js'));
  else root.K2L = factory(root.KRZ, root.K2P);
})(typeof self !== 'undefined' ? self : this, function (K, P) {
  'use strict';
  /** change this when scan() gives a different result, so that saved results are not used again */
  const VERSION = 1;
  const EXTENSIONS = /\.(krz|k25|k26)$/i;
  /** the sound ROMs that not all instruments have: [the bank of their objects, name] */
  const ROMS = [[7, 'Stereo Piano'], [8, 'Contemporary'], [9, 'Orchestral']];
  const OTHER = 1;                                  // a bit of "missing": an object from 200 thru 699
  const bit = id => id < 200 ? 0 : id < 700 ? OTHER : 1 << Math.floor(id / 100) - 6;
  const romBits = banks => banks.reduce((a, b) => a | bit(b * 100), 0);

  /** a number of 53 bits for some bytes (cyrb53) */
  function digest(parts) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (const bytes of parts) for (const c of bytes) { a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return 4294967296 * (2097151 & b) + (a >>> 0);
  }
  /** the same for programs that are different only in the numbers of their own keymaps and effect */
  function soundKey(p) {
    if (p.problem) return digest([p.body()]);
    return digest(p.segs.flatMap(({ tag, data }) => {
      const d = data.slice();
      if (tag === P.SEG.CAL) { for (const at of [7, 11]) if ((d[at] << 8) + d[at + 1] >= 200) d[at] = d[at + 1] = 0; }
      if (tag === P.SEG.FX) d[1] = 0;
      return [[tag], d];
    }));
  }
  /** the numbers of the keymaps that a program plays */
  function keymapsOf(p) {
    if (P.whyNotEditable(p)) return p.keymapIDs().filter(id => id > 0);
    const out = [], [k1, stereo, k2] = P.LAYER_FIELDS.keymap;
    for (let l = 0; l < p.numLayers(); l++) if (P.usesKeymap(P.get(p, l, P.ALGORITHM))) for (const fd of P.get(p, l, stereo) ? [k1, k2] : [k1]) out.push(P.get(p, l, fd));
    return out.filter(id => id > 0);
  }

  /** the number of bytes at the start of a file that scan() needs */
  const headSize = (u8, size) => { const n = u8.length < 8 ? 0 : new DataView(u8.buffer, u8.byteOffset, 8).getInt32(4); return n >= 36 && n <= size ? n : size; };
  /**
   * The programs of a file, from its first part. size: the size of the whole file.
   * Returns [{ name, id, key, mode, layers, ram: bytes of samples in the file, missing: bits, short: true if the sound of a sample is incomplete }]
   */
  function scan(head, size) {
    const { objects, header } = K.parseKRZ(head, { objectsOnly: true }), out = [];
    for (const p of objects.values()) {
      if (!(p instanceof K.KProgram)) continue;
      let missing = 0, ram = 0, short = false; const samples = new Set();
      for (const id of new Set(keymapsOf(p))) {
        const k = objects.get(K.makeHash(id, K.T_KEYMAP));
        if (!k) { missing |= bit(id); continue; }
        for (const es of k.maps) for (const e of es) { const s = k.entrySample(e); if (s.sid && s.ss) samples.add(s.sid & 1023); }
      }
      for (const id of samples) {
        const s = objects.get(K.makeHash(id, K.T_SAMPLE)); if (!s) { missing |= bit(id); continue; }
        ram += s.ramSize(); if (s.headers.some(h => h.needsLoad && header.osize + (h.sampleEnd + 1) * 2 > size)) short = true;
      }
      out.push({ name: p.name, id: p.id, key: soundKey(p), mode: p.mode(), layers: p.numLayers(), ram, missing, short });
    }
    return out;
  }

  /**
   * What a program needs: 'rom' only sounds that each K2000 has, 'ram' samples that are in its file, 'opt' a sound ROM that
   * the instrument does not have, 'part' objects that are not in its file, 'other' a K2500 or K2600. has: romBits() of the instrument
   */
  function needs(p, has) {
    if (p.mode > 2) return 'other';
    const m = p.missing & ~has;
    return m & OTHER || p.short ? 'part' : m ? 'opt' : p.ram ? 'ram' : 'rom';
  }
  const ORDER = ['rom', 'ram', 'opt', 'part', 'other'];
  /** the names of the sound ROMs that a program needs and the instrument does not have */
  const missingRoms = (p, has) => ROMS.filter(([b]) => p.missing & ~has & bit(b * 100)).map(r => r[1]);

  /**
   * One entry for each program, or one for each sound if repeats is false. files: [{ path, programs }]
   * Returns [{ p: the best copy, file: its path, need, copies: [{ p, file }] }]
   * Programs with the same name and data are the same sound. If they have samples, the samples must have the same size.
   */
  function entries(files, has, repeats) {
    const all = files.flatMap(f => (f.programs || []).map(p => ({ p, file: f.path, need: needs(p, has) })));
    if (repeats) return all.map(e => ({ ...e, copies: [e] }));
    const groups = new Map();
    for (const e of all) { const k = e.p.key + e.p.name; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
    const out = [];
    for (const g of groups.values()) {
      g.sort((a, b) => ORDER.indexOf(a.need) - ORDER.indexOf(b.need)); // sort() keeps the order of the files
      const sets = new Map(), rest = [];
      for (const e of g) if (e.need === 'rom' || e.need === 'ram') { if (!sets.has(e.p.ram)) sets.set(e.p.ram, []); sets.get(e.p.ram).push(e); } else rest.push(e);
      const lists = [...sets.values()];
      if (lists.length) lists[0].push(...rest); else lists.push(rest);
      for (const l of lists) out.push({ ...l[0], copies: l });
    }
    return out;
  }
  const plain = s => s.toLowerCase().replace(/^[^a-z0-9]+/, '');
  /** true if each word is in the name of the program, in the name of one of its files, or in the text of more(entry) */
  function matcher(text, more = () => '') {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    return e => { const t = [e.p.name, ...e.copies.map(c => c.file.split('/').pop()), more(e)].join('\n').toLowerCase(); return words.every(w => t.includes(w)); };
  }
  /*
   * What the user writes about a sound: marks is a Map from soundID to { name, file, id, star, tags, note }. name, file and id
   * say where the sound was at that time, because its soundID is a different one after a change of the program.
   */
  const soundID = p => p.name + '|' + p.key + '|' + p.ram;
  /** the key of the mark of an entry, or null */
  function markOf(marks, e) { if (marks.size) for (const c of e.copies) { const k = soundID(c.p); if (marks.has(k)) return k; } return null; }
  /** gives the marks of changed programs their new keys. A mark whose program is not found stays. Returns true if there was a change. */
  function follow(marks, files) {
    const there = new Set(), at = new Map(); let changed = false;
    if (!marks.size) return false;
    for (const f of files) for (const p of f.programs || []) { there.add(soundID(p)); at.set(f.path + '|' + p.id, p); }
    for (const [k, m] of [...marks]) {
      if (there.has(k)) continue;
      const p = at.get(m.file + '|' + m.id); if (!p || p.name !== m.name || marks.has(soundID(p))) continue;
      marks.delete(k); marks.set(soundID(p), m); changed = true;
    }
    return changed;
  }
  function sort(list, col, dir) {
    const file = e => e.file.split('/').pop().toLowerCase();
    const key = { name: e => plain(e.p.name), need: e => ORDER.indexOf(e.need) * 1e12 + e.p.ram, layers: e => e.p.layers, file, copies: e => e.copies.length }[col], keys = new Map(list.map(e => [e, [key(e), plain(e.p.name)]]));
    const cmp = (x, y) => x < y ? -1 : x > y ? 1 : 0;
    const line = e => /[a-z0-9]/i.test(e.p.name) ? 0 : 1; // names such as "------" are lines between the programs of a file: always last
    if (col === 'name') for (const [e, k] of keys) k.push(line(e)); else for (const k of keys.values()) k.push(0);
    return list.sort((a, b) => { const x = keys.get(a), y = keys.get(b); return x[2] - y[2] || cmp(x[0], y[0]) * dir || cmp(x[1], y[1]) || cmp(a.file, b.file) || a.p.id - b.p.id; });
  }

  return { VERSION, EXTENSIONS, ROMS, romBits, headSize, scan, needs, missingRoms, entries, matcher, soundID, markOf, follow, sort };
});
