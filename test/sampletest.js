// Test of the functions of the sample editor: node test/sampletest.js [files.krz…]
const fs = require('fs'), K = require('../app/krz-core.js'), S = require('../app/k2-sample.js');
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const N = 5000, tone = (n = N, f = 50) => Int16Array.from({ length: n }, (_, i) => Math.round((12000 - i) * Math.sin((i + .5) * 2 * Math.PI / f)));
const bytes = c => Uint8Array.from({ length: 2 * c.length }, (_, i) => i % 2 ? c[i >> 1] & 255 : c[i >> 1] >> 8 & 255);
const words = d => Array.from({ length: d.length >> 1 }, (_, i) => S.value(d, i));
/** sounds: the channels of all headers */
function make(sounds, stereo, loop = 1000) {
  const s = new K.KSample(K.makeHash(228, 38), 'Tone'); s.flags = stereo ? 1 : 0;
  for (const c of sounds) { const h = new K.SoundHeader(); h.setRootKey(60); h.sampleEnd = c.length - 1; h.sampleLoopStart = loop; h.data = bytes(c); s.headers.push(h); }
  return s;
}
const points = (s, i = 0) => { const v = S.view(s, i); return [v.start, v.alt, v.loop, v.end]; }, eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const saved = s => [...K.parseKRZ(K.writeKRZ([s], 'krz')).objects.values()][0], audio = (channels, loop, rate = 44100) => ({ channels, rate, info: loop ? { loop } : {} });

// points
const one = make([tone()]); let s = S.move(one, 0, 'start', 200);
ok('the start moves, and the alt start with it', eq(points(s), [200, 200, 1000, 4999]), points(s)); ok('the other version stays as it was', eq(points(one), [0, 0, 1000, 4999]) && one.headers[0].data.length === 2 * N);
let f = saved(s).headers[0]; ok('the file has only the part from the start', f.frames === 4800 && f.sampleLoopStart === 800 && f.altSampleStart === 0 && eq(words(f.data), [...tone()].slice(200)), [f.frames, f.sampleLoopStart]);
ok('the start can go back', eq(points(S.move(s, 0, 'start', 0)), [0, 0, 1000, 4999]) && eq(words(S.move(s, 0, 'start', 0).headers[0].data), [...tone()]));
s = S.move(one, 0, 'end', 3000); f = saved(s).headers[0]; ok('the end cuts the sound', f.sampleEnd === 3000 && f.data.length === 6002 && f.sampleLoopStart === 1000);
ok('the end can go back, but not after the sound', eq(points(S.move(s, 0, 'end', 99999)), [0, 0, 1000, 4999]));
ok('the start pushes the loop start', eq(points(S.move(one, 0, 'start', 1500)), [1500, 1500, 1500, 4999])); ok('the end pushes the loop start', eq(points(S.move(one, 0, 'end', 500)), [0, 0, 500, 500]));
ok('the loop start stays between start and end', eq(points(S.move(S.move(one, 0, 'start', 100), 0, 'loop', 5)), [100, 100, 100, 4999]));
ok('an alt start at the end stays there', eq(points(S.move(S.move(one, 0, 'alt', 4999), 0, 'end', 4000)), [0, 4000, 1000, 4000]));
ok('a sample without a loop has none after a new end', !S.loops(S.view(S.move(make([tone()], false, N - 1), 0, 'end', 3000))));
ok('no change gives the same sample', S.move(one, 0, 'loop', 1000) === one && S.setLooped(one, 0, true) === one); ok('the loop can be off', saved(S.setLooped(one, 0, false)).headers[0].looped === false);
const two = make([tone(), tone(N, 60)], true); s = S.move(two, 0, 'start', 300); ok('both channels of a stereo sample move', saved(s).headers.every(h => h.frames === 4700 && h.sampleLoopStart === 700));
const roots = make([tone(), tone(3000, 40)]); s = S.move(roots, 1, 'start', 100); ok('only the chosen sound of a sample changes', s.headers[0].frames === N && s.headers[1].frames === 2900 && s.headers[0].data === roots.headers[0].data);
f = saved(s); ok('and the file has both', eq(words(f.headers[0].data), [...tone()]) && eq(words(f.headers[1].data), [...tone(3000, 40)].slice(100)));
ok('the size in the list is the new one', S.move(one, 0, 'end', 2499).ramSize() === 5000);
const rom = make([tone()]); rom.headers[0].flags = 0; rom.headers[0].data = null; ok('sound from the ROM cannot be edited', /ROM/.test(S.whyNotEditable(rom)) && !S.whyNotEditable(one));

// zero crossings: the tone goes up through zero between 49 and 50, 99 and 100, …
const d = S.view(one).channels[0];
ok('a point goes to the nearest zero crossing', S.snap(d, 'loop', 1010) === 1000 && S.snap(d, 'loop', 1040) === 1050); ok('the end is one value before it', S.snap(d, 'end', 2010) === 1999);
ok('next and previous zero crossing', S.nextZero(d, 'loop', 1000, 1) === 1050 && S.nextZero(d, 'loop', 1000, -1) === 950 && S.nextZero(d, 'end', 1999, 1) === 2049 && S.nextZero(d, 'loop', 20, -1) === null, S.nextZero(d, 'end', 1999, 1));
ok('the first and the last value stay possible', S.snap(d, 'start', 0) === 0 && S.snap(d, 'end', N - 1) === N - 1);
const w = tone(); let [lo, hi] = S.range(d, 100, 2000), part = w.slice(100, 2000); ok('the waveform has the right limits', lo === Math.min(...part) && hi === Math.max(...part), [lo, hi]);

// to an audio editor and back
const out = S.toWAV(one), back = K.readAudio(out.data, out.name); ok('the WAV file has the sound and the loop', eq([...back.channels[0]], [...tone()]) && eq(back.info.loop, { start: 1000, end: 4999 }) && eq(out.loop, back.info.loop) && back.rate === 44100);
ok('a file without a change changes nothing', S.replace(one, 0, back, out.loop).sample === one); ok('no loop goes into the file if there is none', K.readAudio(S.toWAV(make([tone()], false, N - 1)).data, 'x.wav').info.loop === undefined);
const cutOne = S.move(one, 0, 'start', 200), cutOut = S.toWAV(cutOne); ok('the audio editor gets the part from the start to the end', K.readAudio(cutOut.data, 'x').channels[0].length === 4800 && eq(points(cutOne), [0, 0, 800, 4799]), points(cutOne));
const rep = (ch, loop, sent = out.loop, base = one, rate) => { const r = S.replace(base, 0, audio(Array.isArray(ch) ? ch : [ch], loop, rate), sent); return Object.assign(r, { p: points(r.sample) }); };
let r = rep(tone().map(x => x >> 1)); ok('a new volume keeps the points', r.sure && eq(r.p, [0, 0, 1000, 4999]) && r.sample.headers[0].data.length === 2 * N, r.p);
r = rep(tone().slice(300)); ok('a cut at the start moves the loop with the sound', r.sure && eq(r.p, [0, 0, 700, 4699]), r.p);
r = rep(tone().slice(300), { start: 1000, end: 4699 }, { start: 1000, end: 4699 }); ok('also if the file still has the old loop', eq(r.p, [0, 0, 700, 4699]), r.p);
r = rep(tone().slice(300, 4000).map((x, i) => x + i % 3 - 1)); ok('also with a cut at both ends and dither', r.sure && eq(r.p, [0, 0, 700, 3699]), r.p);
r = rep(Int16Array.from([...new Array(100).fill(0), ...tone()])); ok('also with silence before it', r.sure && eq(r.p, [0, 0, 1100, 5099]), r.p);
r = rep(Int16Array.from([...tone(), ...new Array(900).fill(0)])); ok('sound after the loop end is kept, but does not play', r.sure && eq(r.p, [0, 0, 1000, 4999]) && S.view(r.sample).frames === 5900, r.p);
r = rep(tone(), { start: 2000, end: 2999 }); ok('a new loop in the file is used', eq(r.p, [0, 0, 2000, 2999]) && S.view(r.sample).frames === N, r.p);
r = rep(tone(), { start: 2000, end: 2999 }, undefined, S.setLooped(one, 0, false)); ok('it also turns the loop on', r.sample.headers[0].looped);
r = rep(tone(), { start: 4000, end: 9000 }); ok('a loop outside of the sound is not used', eq(r.p, [0, 0, 1000, 4999]), r.p);
r = rep(Int16Array.from({ length: 3000 }, (_, i) => (i * 7919) % 20000 - 10000)); ok('for a different sound, the user must look at the loop', !r.sure && eq(r.p, [0, 0, 1000, 2999]), r.p);
r = rep(tone().slice(0, 700)); ok('a loop that was cut off is not outside', r.p[2] <= r.p[3] && r.p[3] === 699, r.p);
r = rep(tone().filter((_, i) => i % 2 === 0), null, out.loop, one, 22050); ok('another sample rate moves the loop and keeps the pitch', eq(r.p, [0, 0, 500, 2499]) && Math.round(r.sample.headers[0].sampleRate) === 22050 && Math.abs(r.sample.headers[0].maxPitch - one.headers[0].maxPitch - 1200) <= 1, [r.p, r.sample.headers[0].maxPitch, one.headers[0].maxPitch]);
r = rep(tone().slice(0, 4000), { start: 2000, end: 4000 }); ok('a loop end after the last value is the last value', eq(r.p, [0, 0, 2000, 3999]), r.p);
{ const m = S.match([{ name: 'Glass Low', root: 48 }, { name: 'Glass Low', root: 60 }, { name: 'Bell', root: 60 }, { name: 'Pad', root: 60 }], [{ name: 'bell.wav' }, { name: 'glass_low_c4_v127.wav', root: 60 }, { name: 'Glass Low C3.wav', root: 48 }, { name: 'Other.wav' }]); ok('files find their sounds', eq(m, [2, 1, 0, -1]), m); }
{ const m = one.clone(); m.setRootKey(48); const x = S.replace(m, 0, audio([tone().slice(9)]), out.loop).sample.headers[0]; ok('the root key and the tuning stay', x.rootkey === 48 && x.maxPitch === m.headers[0].maxPitch); }
r = rep([tone(), tone().map(x => x >> 1)]); ok('stereo is mixed for a mono sample', r.sample.headers.length === 1 && r.notes.length === 1);
r = S.replace(two, 0, audio([tone().slice(10)])); ok('mono goes to both channels of a stereo sample', r.sample.headers.length === 2 && r.sample.headers.every(h => h.frames === N - 10) && r.notes.length === 1);
r = S.replace(roots, 1, audio([tone(3000, 40).slice(500)])); ok('the other sounds of the sample stay', r.sample.headers[0].data === roots.headers[0].data && r.sample.headers[1].frames === 2500);
{ const once = make([tone()], false, N - 1), x = S.replace(once, 0, audio([tone(7000)])); ok('a longer sound without a loop plays to its end', x.sure && eq(points(x.sample), [0, 0, 6999, 6999]), points(x.sample)); }
{ const quiet = make([new Int16Array(400000)], false, 5), t = Date.now(); S.replace(quiet, 0, audio([Int16Array.from({ length: 300000 }, (_, i) => i % 2 ? 9000 : -9000)])); const saw = make([Int16Array.from({ length: 400000 }, (_, i) => i % 100 < 50 ? 9000 : -9000 + i % 7 * 50)]); S.replace(saw, 0, audio([Int16Array.from({ length: 300000 }, (_, i) => i % 90 < 50 ? 9000 : -9000)])); ok('the search is quick', Date.now() - t < 2500, Date.now() - t); }

for (const file of process.argv.slice(2)) {
  const data = new Uint8Array(fs.readFileSync(file)); if (K.detectKind(data) !== 'krz') continue;
  const o = K.parseKRZ(data).objects, before = K.writeKRZ(o, 'raw'); let n = 0, bad = [];
  for (const x of [...o.values()].filter(x => x instanceof K.KSample)) x.soundIndexes().forEach((h, i) => {
    if (S.whyNotEditable(x, i)) return; n++;
    const e = S.toWAV(x, i); if (S.replace(x, i, K.readAudio(e.data, e.name), e.loop).sample !== x) bad.push([x.id, i, 'round trip']);
    const v = S.view(x, i), a = Math.min(40, v.end), m = S.move(S.move(S.move(x, i, 'start', a), i, 'start', 0), i, 'loop', v.loop), l = [...new Map(o).set(x.hash, m).values()];
    if (v.alt === 0 && Buffer.compare(Buffer.from(K.writeKRZ(l, 'raw')), Buffer.from(before))) bad.push([x.id, i, 'move there and back']);
  });
  ok(file.split('/').pop().slice(0, 12) + ': ' + n + ' sounds go out and come back without a change', !bad.length, bad.slice(0, 5));
}
console.log(fail ? fail + ' failed' : 'all sample tests passed'); process.exit(fail ? 1 : 0);
