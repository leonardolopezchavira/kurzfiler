// Test of the copying between two files: node test/copytest.js [files.krz…]
const fs = require('fs'), path = require('path');
const K = require('../app/krz-core.js'), P = require('../app/k2-program.js'), O = require('../app/k2-objects.js'), C = require('../app/k2-copy.js');
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), a);
const throws = (name, fn, text) => { try { fn(); ok(name, false, 'no error'); } catch (e) { ok(name, e.message.includes(text), e.message); } };
const h = (id, t) => K.makeHash(id, t), prg = id => h(id, 36), key = id => h(id, 37), smp = id => h(id, 38);
const { set, get, LAYER_FIELDS: L, PROGRAM_FIELDS: F, PROGRAM } = P, km = L.keymap[0], fx = F.effect[0], globals = F.common.find(x => x.id === 'globals');

const sample = (id, name, seed = id) => { const s = new K.KSample(smp(id), name), d = new K.SoundHeader(); d.rootkey = 60; d.sampleEnd = 999; d.sampleLoopStart = 10; d.data = Uint8Array.from({ length: 2000 }, (_, i) => (i * seed) & 255); s.headers.push(d); return s; };
const keymap = (id, name, sids) => O.pack(Object.assign(new K.KKeymap(key(id), name), { method: 0x17, entrySizeField: 6, maps: [Array.from({ length: 128 }, (_, i) => ({ tuning: 0, vol: 0, sid: sids[i % sids.length], ss: 1 }))] }));
const program = (id, name, kms, effect) => { let p = P.newProgram(id, name); kms.forEach((k, i) => { if (i) p = P.addLayer(p); p = set(p, i, km, k); }); return effect ? set(p, PROGRAM, fx, effect) : p; };
const file = (...l) => new Map(l.map(o => [o.hash, o]));
const put = (target, plan) => { const m = new Map(target); for (const [k, o] of plan.objects) m.set(k, o); return m; };
const names = m => [...m.values()].sort((a, b) => a.hash - b.hash).map(o => o.id + ' ' + o.name);
const FXB = 48, effect = (b, name, v = 1) => new K.KDefault(P.effectHash(b), name, Uint8Array.from([v, 2, 3, 4]));
/** the file must be the same after it is written and read */
const roundtrip = m => { const r = K.parseKRZ(K.writeKRZ(m, 'krz')).objects; return r.size === m.size && [...r].every(([k, o]) => C.same(o, K.parseKRZ(K.writeKRZ(m, 'krz')).objects.get(k)) && m.get(k).name === o.name && [...C.uses(o)].join() === [...C.uses(m.get(k))].join()); };

const A = file(sample(200, 'Low'), sample(201, 'High'), sample(202, 'Extra'), keymap(200, 'Glass', [200, 201]), keymap(201, 'Bell', [201]), effect(FXB, 'Big Room'),
  program(200, 'Night', [200], FXB), program(201, 'Day', [200, 201]), program(202, 'Rom', [1]), program(203, 'Lost', [555]));
const B = file(sample(200, 'Other', 7), keymap(200, 'Other Keys', [200]), effect(FXB, 'My Room', 9), program(200, 'Mine', [200], FXB));

{ // a program with all that it uses
  const before = names(A).join() + names(B).join(), p = C.copy(A, [prg(200)], B, 'fill', 200), m = put(B, p), n = m.get(p.roots[0]);
  eq('the program gets a free number', [p.roots, n.name, n.id], [[prg(201)], 'Night', 201]);
  const k = m.get(n.dependants()[0]); eq('its keymap comes too', [k.name, k.id], ['Glass', 201]);
  eq('and the samples of the keymap', k.dependants().map(d => m.get(d).name), ['Low', 'High']);
  const e = P.effectHash(get(n, PROGRAM, fx)); eq('and the effect', [m.get(e).name, K.hashID(e)], ['Big Room', 201]);
  ok('nothing else comes', m.size === B.size + 5 && !p.replaced.length && !p.missing.length, names(m));
  ok('the old objects stay', [...B].every(([x, o]) => m.get(x) === o)); ok('the two files do not change', names(A).join() + names(B).join() === before);
  ok('the result can be saved and read', roundtrip(m));
  ok('the sound is the same', K.parseKRZ(K.writeKRZ(m, 'krz')).objects.get(k.dependants()[1]).headers[0].data.every((v, i) => v === A.get(smp(201)).headers[0].data[i]));

  const q = C.copy(A, [prg(201)], m, 'fill', 200), m2 = put(m, q);
  eq('a second program uses the keymap and samples that are there', [...q.objects.values()].map(o => o.typeName + ' ' + o.name), ['Keymap Bell', 'Program Day']);
  eq('and has the correct keymaps', m2.get(q.roots[0]).dependants().map(d => m2.get(d).name), ['Glass', 'Bell']);
  const again = C.copy(A, [prg(200)], m2, 'fill', 200); ok('the same program is not copied again', !again.objects.size && again.roots[0] === prg(201), again.roots);
  const both = C.copy(A, [prg(200), prg(201)], B, 'fill', 200); ok('two programs in one step share the keymap', both.objects.size === 7, [...both.objects.values()].map(o => o.name));
}
{ // numbers
  const s = C.copy(A, [prg(201)], new Map(), 'append', 200); eq('Append keeps the numbers', [...s.objects.values()].map(o => o.id), [200, 201, 200, 201, 201]);
  ok('and the bytes', [...s.objects.values()].every(o => o === A.get(o.hash)));
  eq('Append takes the next number', C.copy(A, [prg(200)], B, 'append', 200).roots, [prg(201)]);
  eq('Fill starts at its number', C.copy(A, [prg(200)], B, 'fill', 300).roots, [prg(300)]);
  const r = C.copy(A, [prg(200)], B, 'merge', 200); eq('Merge tells which objects it replaces', r.replaced.map(o => o.name).sort(), ['Mine', 'My Room', 'Other', 'Other Keys']);
  eq('and keeps the numbers', r.roots, [prg(200)]);
  ok('Merge does not replace an object that is the same', !C.copy(A, [prg(200)], A, 'merge', 200).replaced.length);
  const full = new Map(); for (let i = 200; i < 1000; i++) full.set(prg(i), program(i, 'P' + i, [1])); throws('an error if no number is free', () => C.copy(A, [prg(200)], full, 'fill', 200), 'No free object number');
  full.delete(prg(205)); eq('numbers below the start are used if all others are taken', C.copy(A, [prg(200)], full, 'fill', 600).roots, [prg(205)]);
  const hole = file(program(200, 'Uses 201', [201])), t = C.copy(A, [key(201)], hole, 'fill', 200); ok('a number that a program of the target uses is not free', !t.objects.has(key(201)) && t.roots[0] === key(200), t.roots);
}
{ // objects that are not in the file
  ok('a ROM keymap is not missing', !C.copy(A, [prg(202)], B, 'fill', 200).missing.length);
  const m = C.copy(A, [prg(203)], B, 'fill', 200).missing; eq('a keymap that is not in the file is reported', m.map(x => [x.hash, x.by.name, x.other]), [[key(555), 'Lost', null]]);
  const other = put(B, { objects: file(keymap(555, 'Trap', [200])) }); ok('with the other object that has its number', C.copy(A, [prg(203)], other, 'fill', 200).missing[0].other.name === 'Trap');
  const bad = new K.KProgram(prg(210), 'Strange', Uint8Array.from([...program(1, 'x', [200]).body().slice(0, -2), 200, 1, 2, 3])), S = put(A, { objects: file(bad) });
  throws('a program with unknown data is not changed', () => C.copy(S, [prg(210)], B, 'fill', 200), 'cannot be copied'); ok('but copied if its numbers stay', C.copy(S, [prg(210)], new Map(), 'append', 200).objects.has(prg(210)));
}
{ // layers
  const p = C.copyLayer(A, prg(201), 1, B, prg(200), 'fill', 200), m = put(B, p), n = m.get(prg(200));
  ok('a layer goes to the end of the program', n.numLayers() === 2 && p.layer === 1 && n.name === 'Mine' && P.whyNotEditable(n) === null);
  eq('with its keymap and samples only', [...p.objects.values()].map(o => o.name).sort(), ['Bell', 'High', 'Mine']);
  ok('the new layer plays this keymap', m.get(key(get(n, 1, km))).name === 'Bell' && get(n, 0, km) === 200); ok('the effect does not change', get(n, PROGRAM, fx) === FXB); ok('the result can be saved and read', roundtrip(m));
  const own = C.copyLayer(A, prg(201), 1, A, prg(200), 'fill', 200); eq('in one file, nothing is copied but the layer', [...own.objects.keys()], [prg(200)]); ok('and it has the same keymap', get(own.objects.get(prg(200)), 1, km) === 201);
  ok('a keymap that is not in the file is reported', C.copyLayer(A, prg(203), 0, B, prg(200), 'fill', 200).missing[0].hash === key(555));
  // ASR2, LFO2, FUN2 and FUN4 of the program
  const rate = P.modulators(true).find(x => x.tag === 21).fields.find(x => x.id === 'minRate'), own2 = P.modulators(false).find(x => x.tag === 21).fields.find(x => x.id === 'minRate');
  let g = set(program(220, 'Global', [1]), PROGRAM, globals, 1); g = set(g, PROGRAM, rate, 77); const G = file(g);
  const q = C.copyLayer(G, prg(220), 0, B, prg(200), 'fill', 200); ok('a layer takes the global modulators with it', get(q.objects.get(prg(200)), 1, own2) === 77 && !q.globals && get(q.objects.get(prg(200)), PROGRAM, globals) === 0);
  ok('it is reported if the other program has its own', C.copyLayer(A, prg(200), 0, G, prg(220), 'fill', 200).globals); ok('but not if they are the same', !C.copyLayer(G, prg(220), 0, G, prg(220), 'fill', 200).globals);
  let many = B.get(prg(200)); while (many.numLayers() < P.MAX_LAYERS) many = P.addLayer(many); throws('a program has a maximum of 32 layers', () => C.copyLayer(A, prg(200), 0, file(many), prg(200), 'fill', 200), '32 layers');
  const k25 = P.newProgram(230, 'New One'); const s = k25.segs.map(x => ({ tag: x.tag, data: x.data.slice() })); s[0].data[0] = 3; throws('a K2500 program does not get a layer', () => C.copyLayer(A, prg(200), 0, file(k25.withSegs(s)), prg(230), 'fill', 200), 'cannot be edited');
}
for (const f of process.argv.slice(2)) { // each program to an empty file and to a file with other objects at the same numbers
  const S = K.parseKRZ(new Uint8Array(fs.readFileSync(f))).objects, T = new Map([...S].filter(([, o]) => !(o instanceof K.KSample)).map(([k, o]) => { const c = o.clone(); c.name = 'X' + k; return [k, c]; }));
  let bad = [], n = 0, m = new Map(T);
  const deep = (M, x) => { const o = M.get(x); return o ? [o.type, o.name, C.uses(o).map(d => M.has(d) ? deep(M, d) : 'none').map(y => JSON.stringify(y)).sort()] : null; };
  for (const [k, o] of S) if (o instanceof K.KProgram) { n++; try { const p = C.copy(S, [k], m, 'fill', 200); m = put(m, p); if (JSON.stringify(deep(S, k)) !== JSON.stringify(deep(m, p.roots[0]))) bad.push(k); } catch (e) { bad.push(e.message); } }
  ok(path.basename(f) + ': ' + n + ' programs keep their objects', !bad.length, bad.slice(0, 5)); ok('  the target keeps its objects', [...T].every(([k, o]) => m.get(k) === o));
}
console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
