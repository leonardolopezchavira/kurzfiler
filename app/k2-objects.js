/*
 * KurzFiler for macOS — makes objects for a .KRZ file from the bytes that a K2000 sends through MIDI, and the reverse.
 * No dependencies except krz-core; works in Node and in the browser. GPL v3 or later.
 *
 * Read from the code of OS 3.87: only programs and keymaps have another form over MIDI than in a file.
 * Effects and sample headers are sent as they are in memory. In memory, the header of a RAM sample has
 * absolute addresses, and the flag "load the data" (40h) is off.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./krz-core.js'));
  else root.K2O = factory(root.KRZ);
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  const IN_RAM = 0x10, CAN_DUMP = 0x20, LOAD_DATA = 0x40; // flags of a sample header
  const KEYMAP_HEAD = 28, KEYMAP_LEVEL = 768;             // over MIDI: 128 entries of 6 bytes for each velocity level
  const DUMP_HEADERS = 16;                                // a sample dump request can name only the first 16 headers
  const MAX_FRAMES = 0x2000000;                           // 64 MB, the largest sample memory

  /** the size of a keymap as the K2000 sends it, from its first 28 bytes. DIR gives the size of the form in memory. */
  function keymapSize(head) {
    const at = i => (head[12 + 2 * i] << 8 | head[13 + 2 * i]) + 2 * i;
    return KEYMAP_HEAD + KEYMAP_LEVEL * new Set([0, 1, 2, 3, 4, 5, 6, 7].map(at)).size;
  }
  /** a keymap in the short form, which leaves out the parts that no entry uses. The K2000 does the same when it stores one. */
  function keymap(hash, name, data) {
    if (data.length < KEYMAP_HEAD || data.length !== keymapSize(data)) throw new Error('Keymap ' + K.hashID(hash) + ' has a form that KurzFiler does not know.');
    const k = K.KKeymap.parse(hash, name, data);
    return k.method === 0x17 ? pack(k) : k;
  }
  /** leaves out the parts that no entry of a keymap in the long form (method 17h) uses. It changes the keymap and returns it. */
  function pack(k) {
    const all = k.maps.flat();
    const range = f => all.reduce(([a, b], e) => [Math.min(a, e[f]), Math.max(b, e[f])], [Infinity, -Infinity]);
    const [t0, t1] = range('tuning'), [s0, s1] = range('sid'), used = f => all.some(e => e[f] !== 0);
    k.method = (used('tuning') ? t0 >= -128 && t1 < 127 ? 8 : 16 : 0) | (used('vol') ? 4 : 0);
    if (s0 === s1) { k.sampleId = s0; if (used('ss')) k.method |= 1; } else { k.sampleId = 0; k.method |= 3; }
    k.entrySizeField = k.entrySize; k.raw = null;
    return k;
  }
  const effect = (hash, name, data) => new K.KDefault(hash, name, data);

  /**
   * a sample from its headers: { sample, sounds }. sounds lists the headers whose data is in the sample memory of the
   * K2000: [{ index, frames, period, canDump }]. Their data is still missing in the sample.
   */
  function sample(hash, name, data) {
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength), bad = () => new Error('Sample ' + K.hashID(hash) + ' has a form that KurzFiler does not know.');
    if (data.length < 12) throw bad();
    const count = v.getInt16(2) + 1, sounds = [];
    if (count < 1 || v.getInt16(4) !== 8 || data.length < 12 + 32 * count) throw bad();
    for (let i = 0; i < count; i++) {
      const at = 12 + 32 * i, flags = data[at + 1], frames = v.getInt32(at + 20) - v.getInt32(at + 8) + 1;
      if (!(flags & IN_RAM)) continue;
      if (frames < 1 || frames > MAX_FRAMES) throw bad();
      sounds.push({ index: i, frames, period: v.getInt32(at + 28), canDump: !!(flags & CAN_DUMP) && i < DUMP_HEADERS });
    }
    const s = K.KSample.parse(hash, name, data, []);
    for (const { index, frames } of sounds) {
      const h = s.headers[index], start = v.getInt32(12 + 32 * index + 8), inside = x => { const r = v.getInt32(12 + 32 * index + x) - start; return r >= 0 && r < frames ? r : null; };
      h.flags |= LOAD_DATA; h.sampleStart = 0; h.sampleEnd = frames - 1;
      h.altSampleStart = inside(12) ?? 0; h.sampleLoopStart = inside(16) ?? frames - 1;
    }
    return { sample: s, sounds };
  }
  /** takes the data of a sample from the objects of a file; false if they do not have the same sample */
  function takeSound(part, objects) {
    const same = s => s instanceof K.KSample && s.name.slice(0, 16).trimEnd() === part.sample.name.trimEnd() && s.headers.length === part.sample.headers.length &&
      part.sounds.every(({ index, frames, period }) => { const h = s.headers[index]; return h.needsLoad && h.data && h.frames === frames && h.samplePeriod === period && h.data.length === 2 * frames; });
    const from = [...objects].find(same); if (!from) return false;
    for (const { index } of part.sounds) part.sample.headers[index].data = from.headers[index].data;
    return true;
  }

  // ---------------------------------------------------------------- from a file to the K2000
  /** a copy of a keymap with other sample numbers. places: id in the file -> id in the K2000 */
  function moveKeymap(k, places) {
    const c = k.clone(), to = sid => places.has(sid & 1023) ? sid & ~1023 | places.get(sid & 1023) : sid;
    if (!k.dependants().some(h => to(K.hashID(h)) !== K.hashID(h))) return c;
    c.raw = null; c.sampleId = to(c.sampleId);
    for (const e of c.maps.flat()) e.sid = to(e.sid);
    return c;
  }
  /** what a keymap has for each velocity level and each of its 128 keys, whatever its form is: { tuning, vol, sid, ss } */
  const entries = k => k.velo.map(v => Array.from({ length: 128 }, (_, i) => {
    const c = 100 * i, e = k.maps[v][Math.min(k.entriesPerVel, c < k.basePitch ? 0 : Math.trunc(c / k.centsPerEntry))];
    return { tuning: ((k.method & 0x18) === 0x18 ? e.tuning - c : e.tuning) << 16 >> 16, vol: e.vol, sid: k.method & 2 ? e.sid : k.sampleId, ss: e.ss };
  }));
  const keys = k => entries(k).map(l => l.map(e => [e.tuning, e.vol, e.sid, e.ss].join()).join(';')).join('|');
  /** Map: sample id in the file -> sample id in the keymap that the K2000 sent, at the same keys */
  function samePlaces(k, data) {
    const out = new Map(); let other; try { other = keys(K.KKeymap.parse(k.hash, k.name, data)).split(/[;|]/); } catch (e) { return out; }
    keys(k).split(/[;|]/).forEach((e, i) => { const sid = +e.split(',')[2] & 1023; if (!out.has(sid) && other[i]) out.set(sid, +other[i].split(',')[2] & 1023); });
    return out;
  }
  /** true if the bytes that the K2000 sent are the same keymap */
  const sameKeymap = (k, data) => data.length >= KEYMAP_HEAD && data.length === keymapSize(data) && keys(K.KKeymap.parse(k.hash, k.name, data)) === keys(k);

  /** the same for the body of a keymap */
  const sameKeymapData = (body, data) => sameKeymap(K.KKeymap.parse(0, '', body), data);
  /**
   * compares a keymap with the one that the K2000 sent, apart from the numbers of the samples: null if they are
   * different, or a Map: sample id in the file -> sample id in the K2000. The caller must compare these samples.
   */
  function sameWithSamples(k, data) {
    if (data.length < KEYMAP_HEAD || data.length !== keymapSize(data)) return null;
    const other = entries(K.KKeymap.parse(k.hash, k.name, data)).flat(), to = new Map(), from = new Map();
    const pair = (m, a, b) => { if (!m.has(a)) m.set(a, b); return m.get(a) === b; };
    return entries(k).flat().every((e, i) => { const o = other[i]; return e.tuning === o.tuning && e.vol === o.vol && e.ss === o.ss && pair(to, e.sid, o.sid) && pair(from, o.sid, e.sid); }) ? to : null;
  }

  /** true if the file has all the data that this sample needs from the sample memory */
  const hasSound = s => s.headers.length > 0 && s.headers.every(h => h.needsLoad ? !!h.data && h.data.length === 2 * h.frames : !(h.flags & IN_RAM));
  const framesOf = s => s.headers.reduce((n, h) => n + (h.needsLoad ? h.frames : 0), 0);
  /** the data of all headers, one after the other: 16 bits, high byte first */
  function soundOf(s) {
    const out = new Uint8Array(2 * framesOf(s)); let at = 0;
    for (const h of s.headers) if (h.needsLoad) { out.set(h.data, at); at += h.data.length; }
    return out;
  }
  /** the headers of a sample as they are in memory, when the data of soundOf starts at an address */
  function sampleBody(s, start) {
    const offsets = []; let at = start;
    for (const h of s.headers) { offsets.push(at); if (h.needsLoad) at += h.frames; }
    const b = s.clone().bodyWith(offsets);
    s.headers.forEach((h, i) => { if (h.needsLoad) b[13 + 32 * i] = b[13 + 32 * i] & ~LOAD_DATA | IN_RAM; });
    return b;
  }
  /** true if two samples have the same headers, at any address */
  function sameHeaders(s, other) {
    const plain = x => x.clone().bodyWith(x.headers.map(() => 0)), a = plain(s), b = plain(other);
    return a.length === b.length && a.every((v, i) => v === b[i]);
  }
  /** true if two samples have the same sound */
  const sameSound = (s, other) => s.headers.length === other.headers.length && s.headers.every((h, i) => { const a = h.data, b = other.headers[i].data; return a === b || (!!a && !!b && a.length === b.length && a.every((v, j) => v === b[j])); });
  /** true if the headers that the K2000 sent are those of this sample */
  function sameSample(s, data) { try { return sameHeaders(s, sample(s.hash, s.name, data).sample); } catch (e) { return false; } }
  return { KEYMAP_HEAD, keymapSize, keymap, pack, entries, effect, sample, takeSound, moveKeymap, samePlaces, sameKeymap, sameKeymapData, sameWithSamples, hasSound, framesOf, soundOf, sampleBody, sameHeaders, sameSound, sameSample };
});
