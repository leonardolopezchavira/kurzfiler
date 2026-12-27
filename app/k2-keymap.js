/*
 * KurzFiler for macOS — the key ranges, velocity ranges, tuning, volume and samples of a keymap, and the
 * operations that change them. No dependencies except krz-core and k2-objects; works in Node and in the browser.
 * GPL v3 or later.
 *
 * Keys are numbered from 0 to 127 as in a keymap: key 0 is C0 (MIDI note 12). No operation changes the keymap that
 * it gets; each returns a new one. The units come from the keymap editor of OS 3.87: the tuning is in cents from
 * the pitch that the key would give the sample, and one step of the volume is 0.5 dB.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./krz-core.js'), require('./k2-objects.js'));
  else root.K2M = factory(root.KRZ, root.K2O);
})(typeof self !== 'undefined' ? self : this, function (K, O) {
  'use strict';
  const KEYS = 128, FIRST_NOTE = 12, LEVELS = 8, SILENCE = 168;
  const COARSE = [-120, 60], FINE = [-49, 50], VOLUME = [-127, 127], TUNING = [100 * COARSE[0] + FINE[0], 100 * COARSE[1] + FINE[1]];
  const clamp = (v, [lo, hi]) => Math.max(lo, Math.min(hi, Math.round(v)));

  // ---------------------------------------------------------------- built-in samples
  /** [root keys as MIDI notes, { number: name }] */
  const ROM_GROUPS = [
    [[32, 35, 39, 44, 52, 60, 68, 73, 76, 81, 86, 93, 100], { 1: 'Grand Piano' }],
    [[41, 54, 64, 76, 85, 41, 53, 65, 74, 81, 93], { 2: 'Rhodes E Piano' }],
    [[46, 50, 53, 56, 59, 61, 64, 69, 75, 78, 88, 99], { 5: 'Voices' }],
    [[39, 46, 52, 60, 67, 74, 81, 88, 96], { 6: 'Ensemble Strings' }],
    [[41, 49, 53, 56, 63, 70, 77, 82, 94], { 7: 'Elec Jazz Guitar', 104: 'Jazz Guitar Atk' }],
    [[40, 45, 50, 55, 60, 66, 72, 76, 84, 92, 100], { 8: 'Acoustic Guitar', 105: 'Steel Guitar Atk' }],
    [[33, 39, 44, 49, 29, 34, 38, 43, 48, 52, 29, 34, 38, 43, 48, 52], { 10: 'Electric Bass' }],
    [[64, 70, 77, 85, 91, 98], { 14: 'Flute' }],
    [[46, 49, 52, 55, 60, 64, 67, 72, 79, 85, 91, 97, 103], { 15: 'Tenor Saxophone' }],
    [[58, 64, 69, 74, 78, 83, 89, 95, 32, 40, 45, 50, 56, 62, 68, 71, 83], { 17: 'Trumpet/Trombone' }],
    [[65, 71, 77, 84, 93, 101], { 88: 'Chiff' }],
    [[120], { 89: 'Chirp' }],
    [[98], { 90: 'FM Bell Trans', 96: 'Bell Attack' }],
    [[81], { 91: 'Waterphone' }],
    [[74], { 92: 'Metal Clank' }],
    [[60], { 93: 'TimbaleShell Atk', 94: 'Cowbell Atk', 95: 'Timbale Atk', 97: 'Clave Atk', 99: 'Conga Tone Atk', 100: 'Conga Slap Atk', 168: 'Silence' }],
    [[63, 70, 77, 84, 91, 98], { 98: 'Wood Bar Atk', 109: 'Wood Bars' }],
    [[41, 53, 65, 74, 81], { 101: 'Elec Pno Atk' }],
    [[32, 40, 45, 50, 56, 64, 69, 74, 78, 83], { 102: 'Brass Attack' }],
    [[50, 67, 74, 81, 84, 88], { 103: 'Bow Attack' }],
    [[60, 60, 60], { 106: 'Perc Atk' }],
    [[50, 67, 74, 81, 84, 88, 91, 95, 98, 102], { 110: 'Solo Strings' }],
    [[45, 45, 45, 45, 51, 57, 68, 79, 90], { 111: 'Six String Mutes' }],
    [[70, 77, 84, 91, 98, 104, 108, 112, 116, 119, 123, 127], { 112: 'Oboe Wave', 117: 'Drawbars 1-3', 118: 'Drawbars 1-4', 119: 'Drawbars1-3 Dist',
      120: 'Full Drawbars', 121: 'Drawbars 1-4,8', 129: 'Partials 1-3', 134: 'Partials 1&2', 142: 'Partials 1,2,4', 143: 'Partials 1,2,4,6',
      145: 'Partials 1-3', 146: 'Partials 1,3,5', 147: 'Partials 1&4', 148: 'Partials 1&6', 149: 'Partials 1&8', 150: 'Partials 1&12', 163: 'Sine Wave' }],
    [[28, 35, 42, 49, 56, 63, 70, 77, 84, 91, 98, 104, 108, 112, 116, 119, 123, 127], { 113: 'Clav Wave', 151: 'Sawtooth', 152: 'Dull Sawtooth',
      153: 'Very Dull Saw', 154: 'Square Wave', 155: 'Dull Square', 156: 'Very Dull Square', 157: 'Buzzy Square', 158: 'Buzz Wave', 161: 'Triangle Wave',
      162: 'Third Wave' }],
    [[56, 63, 70, 77, 84, 91, 98, 104, 108, 112, 116, 119, 123, 127], { 114: 'Elec Piano Wave', 115: 'Bell Wave' }],
    [[70, 77, 84, 91], { 116: 'Ping Wave', 138: 'Partials 11-15' }],
    [[104, 108, 112, 116, 119, 123, 127], { 122: 'Organ Wave 1', 123: 'Organ Wave 2', 124: 'Organ Wave 3', 125: 'Organ Wave 4', 126: 'Organ Wave 5',
      127: 'Organ Wave 6', 128: 'Organ Wave 7' }],
    [[70, 77, 84, 91, 98, 104, 108], { 130: 'Partials 4-7' }],
    [[70, 77, 84, 91, 98], { 131: 'Partials 8-12', 137: 'Partials 8-10' }],
    [[70, 77, 84], { 132: 'Partials 13-20', 139: 'Partials 16-21' }],
    [[70, 77], { 133: 'Partials 21-30' }],
    [[70, 77, 84, 91, 98, 104, 108, 112], { 135: 'Partials 3&4', 144: 'Partials 3-5' }],
    [[70, 77, 84, 91, 98, 104], { 136: 'Partials 5-7', 141: 'Partials5,7,9,11' }],
    [[70, 77, 84, 91, 98, 104, 108, 112, 116, 119], { 140: 'Partials 2-4', 160: 'PrimeNumber Wave' }],
    [[28, 33, 38, 43, 48, 53, 58, 63, 68, 73, 78, 83, 88, 93, 98, 104, 108, 112, 116, 119, 123, 127], { 159: 'Hi Formant Wave' }],
    [[70, 77, 84, 91, 98, 104, 108, 112, 70, 77, 84, 91, 98, 104, 108, 112, 116, 119, 70, 77, 84, 91, 98, 104, 108, 112, 116, 119, 123, 127], {
      164: 'ExtDynPrtls1' }],
    [[70, 77, 84, 91, 98, 104, 108, 112, 116, 119, 123, 127, 70, 77, 84, 91, 98, 104, 108, 112, 116, 119, 123, 127, 70, 77, 84, 91, 98, 104, 108, 112, 116,
      119, 123, 127], { 165: 'ExtDynPart2' }],
    [[28, 35, 42, 49, 56, 63, 70, 77, 84, 91, 98, 104, 108, 112, 116, 119, 123, 127, 28, 35, 42, 49, 56, 63, 70, 77, 84, 91, 98, 104, 108, 112, 116, 119, 123,
      127, 28, 35, 42, 49, 56, 63, 70, 77, 84, 91, 98, 104, 108, 112, 116, 119, 123, 127], { 166: 'ExtDynSaw' }]
  ];
  // the sounds of sample 20; a few of them have no built-in keymap of their own, and so no name
  const DRUMS = [
      '24in Amb Kick', '20in Amb Kick', '22in Amb Kick', 'Ambient Snare 1', 'Ambient Snare 2', 'Ambient Snare 3', 'Ambient Snare 4', '22in Dry Kick',
      '20in Dry Kick', 'Metal Snare Soft', 'Metal Snare Hard', '8in Dry Snare', '14in Dry Tom', '12in Dry Tom', '10in Dry Tom', '16in Amb Tom',
      '13in Amb Tom', '12in Amb Tom', '10in Amb Tom', '', '', '', '', '', '', '', '', 'Sidestick', '', '', '', '', '', '', '', '', '', '', '', '', '',
      'Ride Rim Cymbal', 'Ride Bell Cymbal', 'Crash Cymbal', 'Closed Hihat', 'SlightOpen Hihat', 'Open Hihat', 'Open>Close Hihat', 'Foot Close Hihat',
      'Timbale Shell', 'Timbale', 'Conga Bass', 'Conga Tone', 'Conga Slap', 'Conga Tap', 'Cabasa', 'Cowbell', 'Claves', 'Tambourine', 'Handclap',
      'Perc Loop 1', 'Perc Loop 2', 'Perc Loop 3', 'Perc Loop 4'];
  const ROM = new Map(ROM_GROUPS.flatMap(([roots, names]) => Object.entries(names).map(([id, name]) => [+id, { name, roots }])));
  ROM.set(20, { name: 'Drums&Percussion', roots: DRUMS.map((_, i) => i === 39 ? 74 : i === 40 ? 81 : 60), names: DRUMS });
  const romSamples = [...ROM].map(([id, s]) => [id, s.name]).sort((a, b) => a[0] - b[0]);
  /**
   * what is known about a sample: { name, roots: [{ ss, root, name }], object }, or null. ss is the number that a
   * keymap has for one of the sounds of a sample.
   */
  function sample(objects, id) {
    const o = objects.get(K.makeHash(id & 1023, K.T_SAMPLE));
    if (o instanceof K.KSample) return { name: o.name, object: o, roots: o.soundIndexes().map(i => ({ ss: i + 1, root: o.headers[i].rootkey, name: '' })) };
    const r = ROM.get(id); return r ? { name: r.name, object: null, roots: r.roots.map((root, i) => ({ ss: i + 1, root, name: (r.names && r.names[i]) || '' })) } : null;
  }

  // ---------------------------------------------------------------- notes and values
  const noteOf = key => key + FIRST_NOTE;
  const keyName = key => K.noteName(noteOf(key));
  /** a key from text such as C4, F#3 or Bb2, or from a MIDI note number; null if it is not in a keymap */
  function parseKey(text) {
    const m = /^\s*([a-g])([#b]?)(-?\d+)\s*$/i.exec(text), n = /^\s*\d+\s*$/.test(text) ? +text : null;
    const note = m ? { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] ? -1 : 0) + 12 * (+m[3] + 1) : n;
    return note === null || note < FIRST_NOTE || note >= FIRST_NOTE + KEYS ? null : note - FIRST_NOTE;
  }
  /** the two parts of a tuning, as the K2000 shows them */
  const coarse = tuning => Math.ceil((tuning - FINE[1]) / 100);
  const fine = tuning => tuning - 100 * coarse(tuning);

  // ---------------------------------------------------------------- reading
  function whyNotEditable(k) {
    if (!(k instanceof K.KKeymap)) return 'This is not a keymap that KurzFiler knows.';
    if (!k.maps.length || k.maps.some(m => m.length !== k.entriesPerVel + 1) || k.centsPerEntry < 1 || (k.raw && k.entrySizeField !== k.entrySize)) return 'The keymap has a form that KurzFiler does not know.';
    return null;
  }
  const cache = new WeakMap();
  /** the velocity ranges from soft to loud: [{ lo, hi, keys }]. keys has { sid, ss, tuning, vol } for each key. Do not change the result. */
  function ranges(k) {
    let r = cache.get(k); if (r) return r;
    r = []; const entries = O.entries(k);
    if (!(k.method & 1)) for (const e of entries.flat()) e.ss = 1; // without this part, a keymap plays the first sound of its sample
    for (let level = 0; level < LEVELS; level++) {
      if (level && k.velo[level] === k.velo[level - 1]) r[r.length - 1].hi = level;
      else r.push({ lo: level, hi: level, keys: entries[level] });
    }
    cache.set(k, r); return r;
  }
  const equal = (a, b) => a.sid === b.sid && a.ss === b.ss && a.tuning === b.tuning && a.vol === b.vol;
  /** the key ranges of a velocity range: neighbours that are the same are one range, as on the K2000 */
  function zones(keys) {
    const out = [];
    keys.forEach((e, i) => { const last = out[out.length - 1]; if (last && equal(last.entry, e)) last.hi = i; else out.push({ lo: i, hi: i, entry: e }); });
    return out;
  }
  const zoneAt = (keys, key) => zones(keys).find(z => key <= z.hi);

  // ---------------------------------------------------------------- changing
  /** the keymap with other velocity ranges, in the short form that the K2000 also makes */
  function build(k, list) {
    const c = k.clone(); c.raw = null;
    Object.assign(c, { sampleId: 0, method: 0x17, basePitch: 0, centsPerEntry: 100, entriesPerVel: KEYS - 1, entrySizeField: 6 });
    c.maps = list.map(r => r.keys.map(e => ({ tuning: e.tuning, vol: e.vol, sid: e.sid, ss: e.ss })));
    list.forEach((r, i) => { for (let level = r.lo; level <= r.hi; level++) c.velo[level] = i; });
    return O.pack(c);
  }
  const sameKeys = (a, b) => a.every((e, i) => equal(e, b[i]));
  function withKeys(k, r, keys) {
    const list = ranges(k); if (sameKeys(list[r].keys, keys)) return k;
    return build(k, list.map((x, i) => i === r ? { lo: x.lo, hi: x.hi, keys } : x));
  }
  /** changes the entries of keys lo to hi: fn(entry, key) returns the new values */
  function change(k, r, lo, hi, fn) {
    return withKeys(k, r, ranges(k)[r].keys.map((e, i) => {
      if (i < lo || i > hi) return e;
      const n = Object.assign({}, e, fn(e, i)); n.tuning = clamp(n.tuning, TUNING); n.vol = clamp(n.vol, VOLUME); return n;
    }));
  }
  /** Sets the tuning or the volume of the first key. The other keys change by the same amount, so differences stay. */
  function shift(k, r, lo, hi, field, value) {
    const by = value - ranges(k)[r].keys[lo][field];
    return change(k, r, lo, hi, e => ({ [field]: e[field] + by }));
  }
  const assign = (k, r, lo, hi, sid, ss) => change(k, r, lo, hi, () => ({ sid, ss }));
  /** takes a sample out of all velocity ranges. As on the K2000, keys without a sample play the built-in silence. */
  function removeSample(k, sid) {
    const list = ranges(k); if (sid === SILENCE || !list.some(r => r.keys.some(e => e.sid === sid))) return k;
    return build(k, list.map(r => ({ lo: r.lo, hi: r.hi, keys: r.keys.map(e => e.sid === sid ? { sid: SILENCE, ss: 1, tuning: 0, vol: 0 } : e) })));
  }
  /** the sound whose root key is nearest to a key */
  const nearest = (roots, key) => roots.reduce((a, b) => Math.abs(b.root - noteOf(key)) < Math.abs(a.root - noteOf(key)) ? b : a);
  /** gives each key the sound of a sample whose root key is nearest */
  const spread = (k, r, lo, hi, sid, roots) => change(k, r, lo, hi, (e, i) => ({ sid, ss: nearest(roots, i).ss }));
  /** tunes the keys so that key lo plays the sample at the pitch at which it was recorded */
  const originalPitch = (k, r, lo, hi, root) => change(k, r, lo, hi, () => ({ tuning: 100 * (root - noteOf(lo)) }));
  /**
   * Moves the ends of the key range lo to hi. As on the K2000, its neighbours fill the keys that it leaves, and lose the keys that it takes.
   * At the ends of the keyboard, where there is no neighbour, the built-in silence fills them.
   */
  function resize(k, r, lo, hi, newLo, newHi) {
    const keys = ranges(k)[r].keys, own = keys[lo], silent = { sid: SILENCE, ss: 1, tuning: 0, vol: 0 };
    newLo = clamp(newLo, [0, KEYS - 1]); newHi = clamp(newHi, [newLo, KEYS - 1]);
    const below = lo > 0 ? keys[lo - 1] : silent, above = hi < KEYS - 1 ? keys[hi + 1] : silent;
    return withKeys(k, r, keys.map((e, i) => i >= newLo && i <= newHi ? (i >= lo && i <= hi ? e : i > hi ? keys[hi] : own) : i >= lo && i <= hi ? (i < newLo ? below : above) : e));
  }

  /** splits a velocity range into two that are the same at first; the louder one is r + 1 */
  function addVelocity(k, r) {
    const list = ranges(k), x = list[r]; if (x.lo === x.hi) throw new Error('This velocity range has only one level, so it cannot be split.');
    const middle = x.lo + Math.ceil((x.hi - x.lo) / 2);
    return build(k, list.flatMap((y, i) => i === r ? [{ lo: x.lo, hi: middle - 1, keys: x.keys }, { lo: middle, hi: x.hi, keys: x.keys }] : [y]));
  }
  /** deletes a velocity range; the softer neighbour takes its levels, or the louder one if there is none */
  function deleteVelocity(k, r) {
    const list = ranges(k), x = list[r]; if (list.length < 2) throw new Error('A keymap needs at least one velocity range.');
    return build(k, list.map((y, i) => i === (r ? r - 1 : 1) ? { lo: Math.min(y.lo, x.lo), hi: Math.max(y.hi, x.hi), keys: y.keys } : y).filter((_, i) => i !== r));
  }
  /** sets the softest level of velocity range r (not the first one); the softer neighbour ends below it */
  function setCrossover(k, r, level) {
    const list = ranges(k); if (r < 1) return k;
    level = clamp(level, [list[r - 1].lo + 1, list[r].hi]); if (level === list[r].lo) return k;
    return build(k, list.map((y, i) => i === r ? { lo: level, hi: y.hi, keys: y.keys } : i === r - 1 ? { lo: y.lo, hi: level - 1, keys: y.keys } : y));
  }

  /** a keymap that is silent on all keys */
  function newKeymap(id, name) {
    const k = new K.KKeymap(K.makeHash(id, K.T_KEYMAP), name); k.entrySizeField = 1;
    return build(k, [{ lo: 0, hi: LEVELS - 1, keys: Array.from({ length: KEYS }, () => ({ sid: SILENCE, ss: 1, tuning: 0, vol: 0 })) }]);
  }

  return {
    KEYS, LEVELS, SILENCE, COARSE, FINE, VOLUME, romSamples, sample, noteOf, keyName, parseKey, coarse, fine, whyNotEditable, ranges, zones, zoneAt,
    change, shift, assign, removeSample, spread, nearest, originalPitch, resize, addVelocity, deleteVelocity, setCrossover, newKeymap
  };
});
