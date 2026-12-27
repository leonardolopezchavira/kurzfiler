/*
 * KurzFiler for macOS — makes objects for a .KRZ file from the bytes that a K2000 sends through MIDI.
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
    const k = K.KKeymap.parse(hash, name, data), all = k.maps.flat();
    if (k.method !== 0x17) return k;
    const range = f => all.reduce(([a, b], e) => [Math.min(a, e[f]), Math.max(b, e[f])], [Infinity, -Infinity]);
    const [t0, t1] = range('tuning'), [s0, s1] = range('sid'), used = f => all.some(e => e[f] !== 0);
    k.method = (used('tuning') ? t0 >= -128 && t1 < 127 ? 8 : 16 : 0) | (used('vol') ? 4 : 0);
    if (s0 === s1) { k.sampleId = s0; if (used('ss')) k.method |= 1; } else { k.sampleId = 0; k.method |= 3; }
    k.raw = null;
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
  return { KEYMAP_HEAD, keymapSize, keymap, effect, sample, takeSound };
});
