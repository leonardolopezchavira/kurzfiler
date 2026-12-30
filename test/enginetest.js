// Test of the sound engine. The first part needs nothing: node test/enginetest.js
// With the ROM files of a K2000, it also plays programs: node test/enginetest.js <folder with ROM files> [memory=file that keeps the memory of the engine] [Kurzweil files…]
const fs = require('fs'), path = require('path'), A = path.join(__dirname, '..', 'app') + path.sep;
const K = require(A + 'krz-core.js'), P = require(A + 'k2-program.js'), O = require(A + 'k2-objects.js'), X = require(A + 'k2-sysex.js'), U = require(A + 'k2-setup.js'), { plan, nothing } = require(A + 'engine-player.js'), { Engine, SLOT, SAMPLE_RAM } = require(A + 'k2-engine.js');
let fail = 0; const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };

/** a sample with a sine wave */
function sine(id, hz, seconds = .5) {
  const n = Math.round(44100 * seconds), wav = Buffer.alloc(44 + 2 * n);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 2 * n, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(44100, 24); wav.writeUInt32LE(88200, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(20000 * Math.sin(2 * Math.PI * hz * i / 44100)), 44 + 2 * i);
  const s = K.parseAudio(new Uint8Array(wav), 'Sine ' + hz + '.wav').clone(); s.hash = K.makeHash(id, K.T_SAMPLE); s.headers[0].rootkey = 60; return s;
}
const keymap = (id, sid) => O.pack(Object.assign(new K.KKeymap(K.makeHash(id, K.T_KEYMAP), 'Keymap ' + id), { method: 0x17, entrySizeField: 6, maps: [Array.from({ length: 128 }, () => ({ tuning: 0, vol: 0, sid, ss: 1 }))] }));
/** a program that plays one keymap */
const program = (id, k, name = 'Test ' + id) => P.set(P.newProgram(id, name), 0, P.LAYER_FIELDS.keymap[0], k);
const mapOf = (...l) => new Map(l.map(o => [o.hash, o]));
/** the keymaps and the effect of a program, like needs() in live-panel.js */
function usedBy(p) {
  if (p instanceof K.KSetup) return U.programs(p).map(id => K.makeHash(id, K.T_PROGRAM));
  const out = new Set(), [k1, stereo, k2] = P.LAYER_FIELDS.keymap, fx = P.get(p, P.PROGRAM, P.PROGRAM_FIELDS.effect[0]);
  for (let l = 0; l < p.numLayers(); l++) if (P.usesKeymap(P.get(p, l, P.ALGORITHM))) for (const f of P.get(p, l, stereo) ? [k1, k2] : [k1]) if (P.get(p, l, f)) out.add(K.makeHash(P.get(p, l, f), K.T_KEYMAP));
  if (fx) out.add(P.effectHash(fx));
  return out;
}

module.exports = { sine, keymap, program };
if (require.main !== module) return;

// ---------------------------------------------------------------- what to send
const s1 = sine(200, 440), s2 = sine(201, 660), k1 = keymap(200, 200), k2 = keymap(201, 201), p1 = program(200, 200), p2 = program(201, 201), file = mapOf(s1, s2, k1, k2, p1, p2);
const types = r => r.message.objects.map(o => o[0] + '.' + o[1]).join(' '), T = X.TYPE;
{
  let r = plan(nothing(), p1, file, usedBy); const frames = O.framesOf(s1);
  ok('a program goes with its sample and keymap, in this order', types(r) === `${T.SAMPLE}.200 ${T.KEYMAP}.200 ${T.PROGRAM}.${SLOT}` && !r.message.reset, types(r));
  ok('the sound starts at the first word', r.message.sounds.length === 1 && r.message.sounds[0][0] === 0 && r.have.next === frames);
  const same = plan(r.have, P.set(p1, 0, P.LAYER_FIELDS.keymap[0], 200), file, usedBy);
  ok('after a change, only the program goes', types(same) === `${T.PROGRAM}.${SLOT}` && !same.message.sounds.length, types(same));
  let two = plan(r.have, p2, file, usedBy); ok('the next sample goes after the first one', two.message.sounds[0][0] === frames && types(two) === `${T.SAMPLE}.201 ${T.KEYMAP}.201 ${T.PROGRAM}.${SLOT}` && !two.message.reset, types(two));
  const k = keymap(200, 201), changed = plan(two.have, p1, mapOf(s1, s2, k, p1), usedBy); ok('a changed keymap goes again, its sample does not', types(changed) === `${T.KEYMAP}.200 ${T.PROGRAM}.${SLOT}`, types(changed));
  const other = plan(two.have, p1, mapOf(p1), usedBy); ok('a keymap of a different file does not play', other.message.reset && types(other) === `${T.PROGRAM}.${SLOT}` && other.message.check[0].join() === `${T.KEYMAP},200` && other.have.next === 0, other.message.check);
  const full = plan({ ...two.have, next: 0x2000000 - 10 }, p1, mapOf(sine(200, 500), k1, p1), usedBy); ok('when the memory is full, it starts again', full.message.reset && full.message.sounds[0][0] === 0);
  const large = sine(200, 440), h = large.headers[0]; h.data = { length: 2 * h.frames, slice: (a, b) => new Uint8Array(4) }; h.sampleEnd = h.sampleStart + 0x2000000; h.data.length = 2 * h.frames;
  r = plan(nothing(), p1, mapOf(large, k1, p1), usedBy); ok('a sample that is too large is left out and told', r.problems.length === 1 && /64 MB/.test(r.problems[0]) && !r.message.sounds.length, r.problems);
  const again = plan(r.have, p1, mapOf(large, k1, p1), usedBy); ok('and told again, with nothing sent again', again.problems.length === 1 && types(again) === `${T.PROGRAM}.${SLOT}`, types(again));
  const u = U.newSetup(200, 'Split', [200, 201]), all = plan(nothing(), u, file, usedBy);
  ok('a setup goes with its programs, keymaps and samples', types(all) === `${T.SAMPLE}.200 ${T.SAMPLE}.201 ${T.KEYMAP}.200 ${T.KEYMAP}.201 ${T.PROGRAM}.200 ${T.PROGRAM}.201 ${T.SETUP}.${SLOT}`, types(all));
  ok('after a change, only the setup goes', types(plan(all.have, U.set(u, 0, 'high', 50), file, usedBy)) === `${T.SETUP}.${SLOT}`);
  const lost = s1.clone(); lost.headers[0].data = null; r = plan(nothing(), p1, mapOf(lost, k1, p1), usedBy); ok('a sample without sound is told', r.problems.length === 1 && /sound of sample 200/.test(r.problems[0]), r.problems);
}

// ---------------------------------------------------------------- the engine
const folder = process.argv[2]; if (!folder) { console.log('Without ROM files, the engine itself is not tested.'); process.exit(fail ? 1 : 0); }
const memory = (process.argv.find(a => a.startsWith('memory=')) || '').slice(7), files = process.argv.slice(3).filter(a => !a.startsWith('memory='));
const wasm = new WebAssembly.Module(fs.readFileSync(A + 'k2.wasm')), RATE = 48000, romFiles = fs.readdirSync(folder).map(f => path.join(folder, f)).filter(f => fs.statSync(f).isFile()).map(f => new Uint8Array(fs.readFileSync(f)));
const now = () => performance.now(); let ram = memory && fs.existsSync(memory) ? new Uint8Array(fs.readFileSync(memory)) : null;
const boot = () => { const e = new Engine(wasm), r = e.roms(romFiles); if (r.missing.length) throw new Error('Not in the folder: ' + r.missing.join(', ')); if (!ram) { const t = now(); ram = e.factory(); console.log('       factory memory in ' + Math.round(now() - t) + ' ms'); if (memory) fs.writeFileSync(memory, ram); } e.start(ram, RATE); return e; };
class Player { constructor() { this.e = boot(); this.have = nothing(); }
  load(p, objects, uses = usedBy) { const r = plan(this.have, p, objects, uses), t = now(); const absent = this.e.load(r.message); this.have = r.have; this.ms = now() - t; this.reset = r.message.reset; return [...r.problems, ...absent.map(a => a.join('.'))]; }
  render(seconds) { const n = Math.round(seconds * RATE / 128), out = new Float32Array(n * 128); for (let i = 0; i < n; i++) out.set(this.e.render(128)[0], i * 128); return out; }
  note(k, seconds = .4, v = 100) { this.e.midi([0x90, k, v]); const o = this.render(seconds); this.e.midi([0x80, k, 64]); this.after = this.render(1.2); return o; } }
const peak = a => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
const hz = a => { let n = 0; const b = a.subarray(a.length / 2 | 0); for (let i = 1; i < b.length; i++) if (b[i - 1] < 0 && b[i] >= 0) n++; return n * RATE / b.length; };
const near = (a, b) => Math.abs(a - b) < b * .03;
ok('ROM files are found by their content, and the missing ones are told', (() => { const r = new Engine(wasm).roms(romFiles.slice(0, 1)); return r.missing.length >= 12; })());
const a = new Player();
ok('it is silent at first', peak(a.render(.2)) < 1e-4, peak(a.render(.2)));
ok('nothing is missing', !a.load(p1, file).length); let x = a.note(60); ok('sample 200 sounds: 440 Hz', near(hz(x), 440) && peak(x) > .01, [hz(x), peak(x)]);
console.log(`       peak ${peak(x).toFixed(3)}, loaded in ${Math.round(a.ms)} ms`);
a.load(p2, file); x = a.note(60); ok('sample 201 sounds: 660 Hz', near(hz(x), 660), hz(x));
a.load(p1, mapOf(s1, s2, keymap(200, 201), p1)); x = a.note(60); ok('a changed keymap is heard', near(hz(x), 660), hz(x));
const third = mapOf(sine(200, 880), k1, p1); a.load(p1, third); x = a.note(60); ok('a changed sample is heard', near(hz(x), 880), hz(x));
a.load(p2, file); x = a.note(60); ok('and the other sample still sounds the same', near(hz(x), 660), hz(x));
ok('a missing keymap is told', a.load(p1, mapOf(p1)).join() === `${T.KEYMAP}.200` && a.reset, a.reset); x = a.note(60); ok('and nothing of the last file sounds', peak(x) < 1e-3, peak(x)); console.log(`       with a new start: ${Math.round(a.ms)} ms`);
ok('a built-in keymap needs nothing', !a.load(program(300, 1), new Map()).length); x = a.note(60); ok('and it sounds', peak(x) > .01, peak(x)); console.log(`       built-in program in ${Math.round(a.ms)} ms`);
const long = mapOf(sine(200, 440, 4), sine(201, 660, 4), k1, k2, p1, p2); a.load(p1, long); a.e.midi([0xb0, 64, 127]); a.note(60, .2); ok('the pedal holds a note', peak(a.render(.2)) > .01); a.e.up(); a.render(1.5); ok('up() ends it too', peak(a.render(.2)) < 1e-3); a.load(program(300, 1), new Map());
a.e.quietFor = 0; a.render(4); ok('silence is noticed, so that the engine can rest', a.e.quietFor > 3 * RATE, a.e.quietFor / RATE);
a.e.midi([0x90, 60, 100]); a.render(8); ok('but not while a key is down', a.e.quietFor === 0); a.e.midi([0x80, 60, 64]);
// a stereo sample: the left side is 440 Hz, the right side is 660 Hz. The K2000 starts the two voices with one order.
{ const n = 22050, wav = Buffer.alloc(44 + 4 * n); wav.write('RIFF', 0); wav.writeUInt32LE(36 + 4 * n, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22); wav.writeUInt32LE(44100, 24); wav.writeUInt32LE(176400, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(4 * n, 40);
  for (let i = 0; i < n; i++) [440, 660].forEach((h, c) => wav.writeInt16LE(Math.round(20000 * Math.sin(2 * Math.PI * h * i / 44100)), 44 + 4 * i + 2 * c));
  const s = K.parseAudio(new Uint8Array(wav), 'Stereo.wav').clone(), [k, stereo, second] = P.LAYER_FIELDS.keymap; s.hash = K.makeHash(200, K.T_SAMPLE); s.headers.forEach(h => { h.rootkey = 60; });
  const p = P.set(P.set(P.set(P.newProgram(200, 'Stereo'), 0, k, 200), 0, stereo, 1), 0, second, 200);
  a.load(p, mapOf(s, k1, p)); x = a.note(60).subarray(4800, 14400); const level = h => { let c = 0, d = 0; x.forEach((v, i) => { c += v * Math.cos(2 * Math.PI * h * i / RATE); d += v * Math.sin(2 * Math.PI * h * i / RATE); }); return 2 * Math.hypot(c, d) / x.length; };
  ok('the two sides of a stereo sample sound', s.stereo && level(440) > .003 && level(660) > .003, [level(440), level(660)]); }
// a portamento that goes through more than one key range of a keymap: program 40 of setup ROM 6.0, JR's Lead, starts from C8, the last note of program 199.
// With an incorrect sample, C3 sounds at 294 Hz and not at 131 Hz.
{ const select = id => { for (const b of X.selectProgram(0, id)) a.e.midi(b); a.render(1); }; select(199); a.note(108, .5); select(40);
  if (/40 JR's Lead/.test(a.e._screen())) {
    const level = f => { let c = 0, d = 0; x.forEach((v, i) => { const w = 1 - Math.cos(2 * Math.PI * i / x.length); c += w * v * Math.cos(2 * Math.PI * f * i / RATE); d += w * v * Math.sin(2 * Math.PI * f * i / RATE); }); return Math.hypot(c, d); };
    const wrong = [48, 60, 72].filter(k => { a.e.midi([0x90, k, 100]); a.render(.6); x = a.render(.4); a.e.midi([0x80, k, 64]); const f = 440 * 2 ** ((k - 69) / 12); let good = 0, bad = 0; for (let h = 60; h < 1300; h += 2) if (Math.abs(h / f - Math.round(h / f)) * f < 12) good = Math.max(good, level(h)); else bad = Math.max(bad, level(h)); return bad > good / 5; });
    ok('a portamento through different samples ends in tune', !wrong.length, wrong);
  } }
// setups
let split = U.newSetup(200, 'Split', [200, 201]); split = U.set(split, 0, 'high', 59); split = U.set(split, 1, 'low', 60);
ok('a setup loads', !a.load(split, file).length && a.e.inSetup); console.log(`       in ${Math.round(a.ms)} ms`);
x = a.note(48); ok('the left zone plays program 200: 220 Hz', near(hz(x), 220), hz(x)); x = a.note(60); ok('the right zone plays program 201: 660 Hz', near(hz(x), 660), hz(x));
a.load(U.set(U.set(split, 0, 'high', 71), 1, 'low', 72), file); x = a.note(60); ok('a change of the split is heard', near(hz(x), 440), hz(x)); console.log(`       in ${Math.round(a.ms)} ms`);
a.e.midi([0x90, 60, 100]); a.render(.2); a.load(split, file); x = a.render(.4); ok('a key that is down plays the changed setup', near(hz(x), 660) && peak(x) > .01, hz(x)); a.e.midi([0x80, 60, 64]); ok('and it can go up', (a.render(1.5), peak(a.render(.2)) < 1e-3));
{ a.load(split, long); a.e.midi([0x90, 60, 100]); a.render(.3); a.e.midi([0xe0, 0, 0x7f]); a.render(.2); x = a.render(.3); ok('the pitch wheel bends a setup', hz(x) > 690, hz(x)); a.e.midi([0xe0, 0, 0x40]); a.e.midi([0x80, 60, 64]); a.render(1);
  a.e.midi([0xb0, 64, 127]); a.note(60, .2); ok('the pedal holds a note of a setup', peak(a.render(.2)) > .01); a.e.up(); a.render(1.5); ok('up() ends it', peak(a.render(.2)) < 1e-3); }
a.load(p2, file); x = a.note(60); ok('a program plays after a setup', near(hz(x), 660) && !a.e.inSetup, hz(x));
{ let bad = 0; for (let i = 0; i < 12; i++) { a.load(split, file); a.render(i / 50); if (!near(hz(a.note(60, .2)), 660)) bad++; a.load(p1, file); a.render(i / 90); if (!near(hz(a.note(60, .2)), 440)) bad++; } ok('and so on, 12 times', !bad, bad); }
// the effects unit must receive all that the K2000 sends while objects are loaded: a delay must sound the same between setups that bring effects of their own
{ const [effect, mix] = P.PROGRAM_FIELDS.effect, using = (p, fx) => P.set(P.set(p, P.PROGRAM, effect, fx), P.PROGRAM, mix, 100), echo = using(program(300, 1), 34);
  const own = (byte, i) => { const o = new K.KDefault(P.effectHash(byte), 'Effect ' + i), d = new Uint8Array(44); d[1] = 1 + i % 27; for (let v = 1; v < 22; v++) d[2 * v + 1] = (i * 7 + v * 3) % 6; o.data = d; return o; };
  const uses = o => o instanceof K.KSetup ? [...usedBy(o), P.effectHash(U.get(o, U.ALL, 'effect'))] : usedBy(o);
  const tail = () => { a.load(echo, new Map(), uses); a.render(1.2); a.note(60, .1); const t = a.after.subarray(RATE / 4); return Math.round(10 * Math.log10(t.reduce((s, v) => s + v * v, 0) / t.length + 1e-12)); };
  const before = tail(), after = [];
  for (let i = 1; i <= 24; i++) {
    const zones = [0, 1, 2].map(z => using(program(210 + z, 1 + z), 49 + z)), u = U.set(U.newSetup(210, 'Effects ' + i, zones.map(p => p.id)), U.ALL, 'effect', 52);
    a.load(u, mapOf(...zones, ...[0, 1, 2, 3].map(z => own(49 + z, i * 4 + z))), uses); a.render(.4); a.note(60, .1); if (i % 4 === 0) after.push(tail());
  }
  ok('a program has its effect after setups with other effects', before > -60 && after.every(x => Math.abs(x - before) <= 3), [before, ...after]); }
for (const f of files) {
  const { objects } = K.parseKRZ(new Uint8Array(fs.readFileSync(f))); let n = 0, silent = [], most = 0, refused = [];
  { let all = 0, quiet = [], slow = 0; for (const u of [...objects.values()].filter(o => o instanceof K.KSetup && !U.whyNotEditable(o) && o.id < 900)) { if (all === 40) break; all++; try { a.load(u, objects); } catch (e) { refused.push('setup ' + u.id + ' ' + e.message); continue; } slow = Math.max(slow, a.ms); let loud = 0; for (const k of [60, 36, 84, 48, 72]) { loud = Math.max(loud, peak(a.note(k, .3))); if (loud > 2e-3) break; } if (loud <= 2e-3) quiet.push(u.id + ' ' + u.name); }
    if (all) console.log(`       ${all} setups, slowest ${Math.round(slow)} ms, silent: ${quiet.join(', ') || 'none'}`); }
  for (const p of [...objects.values()].filter(o => o instanceof K.KProgram && !P.whyNotEditable(o))) {
    let told; try { told = a.load(p, objects); } catch (e) { refused.push(p.id + ' ' + e.message); a.e.reset(); a.have = nothing(); continue; } n++; most = Math.max(most, a.ms);
    let loud = 0; for (const k of [60, 36, 48, 72, 84]) { loud = Math.max(loud, peak(a.note(k, .5)), peak(a.after)); if (loud > 2e-3) break; } if (loud <= 2e-3) silent.push(p.id + ' ' + p.name + (told.length ? ' (' + told.join() + ')' : ''));
  }
  ok(`${path.basename(f)}: ${n} programs, slowest ${Math.round(most)} ms`, !refused.length, refused); if (silent.length) console.log('       silent: ' + silent.join(', '));
}
console.log(fail ? fail + ' failed' : 'All passed.'); process.exit(fail ? 1 : 0);
