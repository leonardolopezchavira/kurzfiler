/*
 * KurzFiler for macOS — the start, the loop and the sound of a sample, for the sample editor.
 * No dependencies except krz-core; works in Node and in the browser. GPL v3 or later.
 *
 * A file has only the sound from the start to the end of a sample. So that the user can move these points out again,
 * a header that was edited also has source: { data, at }. data is all the sound that is known, and at is the place of
 * the start in it. All points here are places in this sound. They count 16-bit values of one channel from 0, and the
 * end is the last value that plays.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./krz-core.js'));
  else root.K2S = factory(root.KRZ);
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  const LOOP_OFF = 0x80;                // flag of a header
  const NEAR = 2048;                    // the distance to look for a zero crossing while a point is dragged
  const POINTS = ['start', 'alt', 'loop', 'end'];
  const TOLERANCE = 4;                  // editors add a very small noise (dither) when they write 16 bits

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const at = (d, i) => (d[2 * i] << 8 | d[2 * i + 1]) << 16 >> 16;
  const sourceOf = h => h.source || { data: h.data, at: 0 };
  /** the headers of a sound: two if it is stereo. sound is the place in soundIndexes(). */
  const headersOf = (s, sound) => { const i = s.soundIndexes()[sound]; return i === undefined ? [] : s.headers.slice(i, i + (s.stereo ? 2 : 1)); };
  const read = h => { const { data, at: o } = sourceOf(h); return { frames: data.length >> 1, start: o, alt: o + h.altSampleStart, loop: o + h.sampleLoopStart, end: o + h.sampleEnd }; };

  /** why the user cannot edit a sound, or null */
  function whyNotEditable(s, sound = 0) {
    if (!(s instanceof K.KSample)) return 'This is not a sample.';
    const l = headersOf(s, sound);
    if (!l.length) return 'This sample has no sound.';
    if (l.some(h => !h.needsLoad)) return 'This sample uses sound from the ROM of the K2000. The sound is not in this file.';
    if (l.some(h => !h.data || h.data.length !== 2 * h.frames || h.sampleStart !== 0)) return 'The sound of this sample is not in this file.';
    return null;
  }
  /** { frames, start, alt, loop, end, looped, rate, root, channels: [data, …] } */
  function view(s, sound = 0) {
    const l = headersOf(s, sound), h = l[0];
    return Object.assign(read(h), { looped: h.looped, rate: h.sampleRate, root: h.rootkey, channels: l.map(x => sourceOf(x).data) });
  }
  /** true if the sample goes back to a point before its end, and not only holds the last value */
  const loops = v => v.looped && v.loop < v.end;

  /** a copy of a sample; fn changes the copies of the headers of one sound */
  function edit(s, sound, fn) { const c = s.clone(); headersOf(c, sound).forEach(fn); return c; }
  function put(h, data, p) {
    h.source = { data, at: p.start }; h.data = data.subarray(2 * p.start, 2 * (p.end + 1));
    h.sampleStart = 0; h.sampleEnd = p.end - p.start; h.sampleLoopStart = p.loop - p.start; h.altSampleStart = p.alt - p.start;
  }
  /** the points after one of them moved. The others stay between the start and the end. */
  function moved(p, point, to) {
    const n = Object.assign({}, p);
    if (point === 'start') { n.start = clamp(to, 0, p.end); n.alt = p.alt === p.start ? n.start : Math.max(p.alt, n.start); n.loop = Math.max(p.loop, n.start); }
    else if (point === 'end') { n.end = clamp(to, p.start, p.frames - 1); n.alt = p.alt === p.end && p.alt !== p.start ? n.end : Math.min(p.alt, n.end); n.loop = p.loop === p.end ? n.end : Math.min(p.loop, n.end); }
    else n[point] = clamp(to, p.start, p.end);
    return n;
  }
  /** the sample with one point at another place; the same sample if nothing changes */
  function move(s, sound, point, to) {
    if (!Number.isInteger(to)) throw new Error('A point needs a whole number.');
    if (headersOf(s, sound).every(h => { const p = read(h), n = moved(p, point, to); return POINTS.every(x => p[x] === n[x]); })) return s;
    return edit(s, sound, h => put(h, sourceOf(h).data, moved(read(h), point, to)));
  }
  function setLooped(s, sound, on) {
    return headersOf(s, sound).every(h => h.looped === on) ? s : edit(s, sound, h => { h.flags = on ? h.flags & ~LOOP_OFF : h.flags | LOOP_OFF; });
  }

  /**
   * The zero crossings where the wave goes up. The start and the loop start are the first value above zero. The end is
   * the last value below it, so that a loop goes on in the same direction.
   */
  function crossing(d, i) { return i > 0 && 2 * i < d.length && at(d, i - 1) < 0 && at(d, i) >= 0; }
  /** the next zero crossing before (dir -1) or after (dir 1) a point; null if there is none */
  function nextZero(d, point, from, dir) {
    const n = d.length >> 1, off = point === 'end' ? 1 : 0;
    for (let i = from + off + dir; i > 0 && i < n; i += dir) if (crossing(d, i)) return i - off;
    return null;
  }
  /** the zero crossing that is nearest to a place, or the place itself if there is none near it */
  function snap(d, point, to) {
    const n = d.length >> 1, off = point === 'end' ? 1 : 0;
    if (to <= 0 || to >= n - 1) return to;
    for (let k = 0; k < NEAR; k++) for (const i of [to + off - k, to + off + k]) if (crossing(d, i)) return i - off;
    return to;
  }

  // ---------------------------------------------------------------- the sound goes to an audio editor and comes back
  /**
   * one sound of a sample as a WAV file: { name, data, loop }. loop is the loop in the file, or null. From now on, the
   * sound from the start to the end is all that is known of it, because the audio editor gets no more than this.
   */
  function toWAV(s, sound = 0) {
    const c = s.clone(); c.headers = headersOf(c, sound);
    for (const h of headersOf(s, sound)) delete h.source;
    const h = c.headers[0], loop = h.looped && h.sampleLoopStart < h.sampleEnd ? { start: h.sampleLoopStart, end: h.sampleEnd } : null;
    if (!loop) for (const x of c.headers) x.flags |= LOOP_OFF;
    return Object.assign(K.exportWAVs([c])[0], { loop });
  }
  const samplesOf = d => Int16Array.from({ length: d.length >> 1 }, (_, i) => at(d, i));
  /** the place of a short sound in a longer one, or null. Up to 5 % of it can be different, for example because of a fade. */
  function placeIn(small, large) {
    const n = small.length, last = large.length - n, near = (d, i) => Math.abs(small[i] - large[i + d]) <= TOLERANCE;
    let peak = 0; for (let i = 0; i < n; i++) if (Math.abs(small[i]) > Math.abs(small[peak])) peak = i;
    const step = Math.max(1, Math.floor(n / 64));
    const fits = d => {
      let bad = 0; for (let i = 0; i < n; i += step) if (!near(d, i) && ++bad > 8) return false;
      bad = 0; for (let i = 0; i < n; i++) if (!near(d, i) && ++bad > n / 20) return false;
      return true;
    };
    for (const d of [0, last]) if (fits(d)) return d;
    for (let d = 1; d < last; d++) if (near(d, peak) && fits(d)) return d;
    return null;
  }
  const bytesOf = c => { const d = new Uint8Array(2 * c.length); for (let i = 0; i < c.length; i++) { d[2 * i] = c[i] >> 8 & 255; d[2 * i + 1] = c[i] & 255; } return d; };
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  /**
   * puts other audio into one sound of a sample: { sample, sure, notes }. audio is what K.readAudio returns. sent is the
   * loop that toWAV wrote: if the file still has it, or has none, the loop stays at the same place of the sound. sure is
   * false if this place was not found. The sample is the same one if nothing changed.
   */
  function replace(s, sound, audio, sent) {
    const v = view(s, sound), notes = [], frames = audio.channels[0].length, old = samplesOf(v.channels[0]);
    if (!frames) throw new Error('The audio file contains no samples.');
    let channels = audio.channels;
    if (s.stereo && channels.length === 1) { channels = [channels[0], channels[0]]; notes.push('The file is mono, so both channels have the same sound.'); }
    if (!s.stereo && channels.length === 2) { channels = [channels[0].map((x, i) => (x + channels[1][i]) >> 1)]; notes.push('The file is stereo. This sample is mono, so KurzFiler mixed the two channels.'); }

    const h0 = headersOf(s, sound)[0], keepsRate = Math.abs(audio.rate / v.rate - 1) < 0.001, period = keepsRate ? h0.samplePeriod : Math.floor(1e9 / audio.rate), ratio = h0.samplePeriod / period;
    let shift = 0, sure = true;
    if (!keepsRate) sure = Math.abs(frames - v.frames * ratio) <= 2 + frames / 1000;
    else if (frames !== v.frames) {
      const d = frames < v.frames ? placeIn(channels[0], old) : placeIn(old, channels[0]);
      if (d === null) sure = false; else shift = frames < v.frames ? -d : d;
    }
    const map = x => clamp(Math.round(x * ratio) + shift, 0, frames - 1), whole = v.end === v.frames - 1, p = { start: v.start ? map(v.start) : 0 };
    p.end = Math.max(p.start, whole && (!loops(v) || !sure) ? frames - 1 : map(v.end));
    p.loop = loops(v) ? clamp(map(v.loop), p.start, p.end) : p.end;
    // some programs write the place after the last value as the end
    const l = audio.info.loop, f = l && { start: l.start, end: l.end === frames ? frames - 1 : l.end }, isNew = f && f.start >= 0 && f.start < f.end && f.end < frames && !(sent && f.start === sent.start && f.end === sent.end);
    if (isNew) { p.loop = f.start; p.end = f.end; p.start = Math.min(p.start, p.loop); sure = true; }
    p.alt = v.alt === v.start ? p.start : v.alt === v.end ? p.end : clamp(map(v.alt), p.start, p.end);
    if (!loops(v)) sure = true;

    const data = channels.map(bytesOf), places = POINTS.every(x => p[x] === v[x]);
    if (keepsRate && places && (!isNew || v.looped) && data.every((d, i) => same(d, v.channels[i]))) return { sample: s, sure: true, notes: [] };
    const sample = edit(s, sound, (h, i) => {
      if (period !== h.samplePeriod) { h.maxPitch += Math.round(1200 * Math.log2(period / h.samplePeriod)); h.samplePeriod = period; }
      if (isNew) h.flags &= ~LOOP_OFF;
      put(h, data[i], p);
    });
    return { sample, sure, notes };
  }

  /**
   * finds the file for each sound: [index of the file or -1, …]. sounds: [{ name, root }], files: [{ name, root or undefined }].
   * Other programs change the names a little, so that it also looks for a file with the name and the same root key.
   */
  function match(sounds, files) {
    const plain = t => t.toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '').replace(/[^a-z0-9#]/g, ''), names = files.map(f => plain(f.name)), free = new Set(files.keys()), out = sounds.map(() => -1);
    const find = test => sounds.forEach((s, i) => { if (out[i] >= 0) return; const l = [...free].filter(f => test(s, f)); if (l.length === 1) { out[i] = l[0]; free.delete(l[0]); } });
    const has = (s, f) => plain(s.name) && names[f].startsWith(plain(s.name));
    find((s, f) => names[f] === plain(s.name + K.noteName(s.root))); find((s, f) => has(s, f) && files[f].root === s.root); find((s, f) => names[f] === plain(s.name));
    return out;
  }

  // ---------------------------------------------------------------- the waveform
  const BLOCK = 256, blocks = new WeakMap();
  /** the lowest and the highest value of each block of a sound, so that a long waveform is drawn quickly */
  function blocksOf(d) {
    let b = blocks.get(d); if (b) return b;
    const n = d.length >> 1, count = Math.ceil(n / BLOCK); b = { lo: new Int16Array(count), hi: new Int16Array(count) };
    for (let k = 0; k < count; k++) { let lo = 32767, hi = -32768; for (let i = k * BLOCK, to = Math.min(n, i + BLOCK); i < to; i++) { const v = at(d, i); if (v < lo) lo = v; if (v > hi) hi = v; } b.lo[k] = lo; b.hi[k] = hi; }
    blocks.set(d, b); return b;
  }
  /** [lowest, highest] value from one place up to another one, which is not included */
  function range(d, from, to) {
    const n = d.length >> 1; from = clamp(Math.floor(from), 0, n - 1); to = clamp(Math.ceil(to), from + 1, n); let lo = 32767, hi = -32768, i = from;
    const one = v => { if (v < lo) lo = v; if (v > hi) hi = v; }, b = to - from > 2 * BLOCK ? blocksOf(d) : null;
    while (i < to) { if (b && i % BLOCK === 0 && i + BLOCK <= to) { const k = i / BLOCK; if (b.lo[k] < lo) lo = b.lo[k]; if (b.hi[k] > hi) hi = b.hi[k]; i += BLOCK; } else one(at(d, i++)); }
    return [lo, hi];
  }
  return { POINTS, whyNotEditable, view, loops, move, setLooped, nextZero, snap, toWAV, replace, match, range, value: at };
});
