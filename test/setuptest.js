// Test of the setups: node test/setuptest.js [files.krz…]
const fs = require('fs'), path = require('path');
const K = require('../app/krz-core.js'), P = require('../app/k2-program.js'), U = require('../app/k2-setup.js'), C = require('../app/k2-copy.js'), X = require('../app/k2-sysex.js'), Fake = require('./fake-k2000.js');
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), a);
const prg = id => K.makeHash(id, 36), hex = d => Buffer.from(d).toString('hex'), file = (...l) => new Map(l.map(o => [o.hash, o]));
const programs = s => U.zones.map(z => U.get(s, z, 'program')), read = (m, f = 'krz') => K.parseKRZ(K.writeKRZ([...m.values()], f)).objects;
const setup = (id, name, ids) => U.newSetup(id, name, ids);

// the "Basic Setup" of the K2000 with program 1 has these bytes
eq('a new setup has the values of the Basic Setup', hex(setup(200, 'x', [1]).data), '0f0001280000000003010001007f0c00000104064042000004020000007f0f00000104064042000005030000007f0f000001040640420000');
{
  let s = setup(200, 'x', [201, 57]); const old = hex(s.data);
  eq('programs go into the zones, and the other zones are off', [programs(s), U.zones.map(z => U.get(s, z, 'mode'))], [[201, 57, 0], [0, 0, 3]]);
  let good = true;
  for (const id in U.FIELDS) for (const z of U.zones) for (const v of [U.FIELDS[id].min, U.FIELDS[id].max, 1]) {
    const n = U.set(s, z, id, v), others = Object.keys(U.FIELDS).every(x => U.zones.every(y => (x === id && (y === z || U.FIELDS[x].all)) || U.get(n, y, x) === U.get(s, y, x)));
    if (U.get(n, z, id) !== v || !others) { good = false; console.log(id, z, v); }
  }
  ok('each parameter can be changed, and changes no other one', good); ok('the first setup stays the same', hex(s.data) === old);
  ok('the same value gives the same setup', U.set(s, 0, 'channel', 1) === s);
  eq('full volume and no volume', [127, 0, 100].map(v => U.set(s, 0, 'volume', v).data[8 + 15]), [0, 127, 100]);
  eq('texts', [U.text('volume', 0), U.text('volume', 127), U.text('transpose', -12), U.text('low', 0), U.text('high', 127), U.text('mix', 40), U.text('mode', 2)], ['Off', '127', '-12ST', 'C-1', 'G9', '40%', 'Local']);
  eq('what the user types', [U.parse('volume', 'off'), U.parse('volume', '200'), U.parse('transpose', '-12 ST'), U.parse('low', 'c4'), U.parse('low', 'x'), U.parse('mix', '55%'), U.parse('mix', '5x'), U.parse('high', 'A9')], [0, 127, -12, 60, null, 55, null, null]);
  eq('names of controllers', [0, 1, 4, 33, 64, 97, 120, 128].map(U.controlName), ['MPress', 'MWheel', 'Foot', 'MIDI33', 'Sustain', 'DataDec', 'Panic2', 'Off']);
  eq('keys in the wrong order change places', ['low', 'high'].map(id => U.get(U.setKeys(s, 0, 70, 40), 0, id)), [40, 70]);
  eq('a program turns a zone on', U.get(U.setProgram(s, 2, 9), 2, 'mode'), 0);
  const clash = U.set(s, 1, 'channel', 1); eq('two programs on one channel are found', [U.conflicts(s), U.conflicts(clash)], [[], [[0, 1]]]);
  ok('the same program on one channel is good', !U.conflicts(U.set(clash, 1, 'program', 201)).length); ok('and also a zone for MIDI only', !U.conflicts(U.set(clash, 1, 'mode', 1)).length);
  eq('a free channel', U.freeChannel(clash, 1), 2); eq('only the programs of the K2000 count', U.programs(U.set(s, 1, 'mode', 1)), [201]);
  ok('a K2500 setup is not edited', /K2500/.test(U.whyNotEditable(new K.KDefault(K.makeHash(200, 41), 'x', new Uint8Array(200)))));
  eq('names of built-in programs', [U.romProgramName(1), U.romProgramName(199), U.romProgramName(200)], ['Acoustic Piano', 'Default Program', null]);
}
{ // files
  const A = file(P.newProgram(200, 'Bass'), P.newProgram(201, 'Pad'), setup(200, 'Live', [200, 201, 12])), B = file(P.newProgram(200, 'Other'), setup(200, 'Mine', [200]));
  const r = read(A); ok('a setup is the same after it is saved', [...r.values()].some(o => o instanceof K.KSetup && hex(o.data) === hex(A.get(K.makeHash(200, 39)).data) && o.name === 'Live')); eq('its details', r.get(K.makeHash(200, 39)).description(), 'Programs 200, 201, 12');
  eq('its programs', r.get(K.makeHash(200, 39)).dependants(), [12, 200, 201].map(prg)); eq('and what uses a program', K.users(A, prg(200)), [K.makeHash(200, 39)]);
  const p = C.copy(A, [K.makeHash(200, 39)], B, 'fill', 200), s = p.objects.get(p.roots[0]);
  eq('a copy brings its programs with it', [...p.objects.values()].map(o => o.typeName + ' ' + o.id + ' ' + o.name), ['Program 201 Bass', 'Program 202 Pad', 'Setup 201 Live']);
  eq('and uses their new numbers', programs(s), [201, 202, 12]); ok('built-in programs are not missing', !p.missing.length);
  const m = new Map(B), added = K.importObjects(m, [...A.values()], 'fill', 200), i = m.get(added.find(h => K.hashType(h) === 39)); eq('an import does the same', programs(i).map(x => m.get(prg(x))?.name), ['Bass', 'Pad', undefined]);
  const n = K.remapIDs(A, 400), q = [...n.values()].find(o => o instanceof K.KSetup); eq('new numbers go into the setup', programs(q).map(x => n.get(prg(x))?.name), ['Bass', 'Pad', undefined]);
  const midi = U.set(U.set(setup(200, 'Out', [200, 201]), 1, 'mode', 1), 2, 'mode', 3); eq('a zone for MIDI only keeps its number', programs(midi.withLinks(new Map([[prg(200), prg(300)], [prg(201), prg(301)]]))), [300, 201, 0]); eq('and does not use a program of the file', midi.dependants(), [prg(200)]);
  const strange = new K.KSetup(K.makeHash(201, 39), 'Strange', new Uint8Array(56).fill(9)); ok('unknown data stays', hex(read(file(strange)).get(strange.hash).data) === hex(strange.data) && !!U.whyNotEditable(strange));
  const only = setup(200, 'Lost', [700]); eq('a program that is not in the file is told', C.copy(file(only), [only.hash], B, 'fill', 200).missing.map(x => K.hashID(x.hash)), [700]);
}
(async () => { // MIDI
  const make = () => { let s; const f = new Fake(b => s.receive(b)); s = new X.Session({ send: b => f.receive(b), dev: 0, channel: 0, reselect: true, saved: null, log() { }, status() { } }); return [f, s]; };
  const a = setup(200, 'Live', [200]).data, b = U.set(setup(200, 'Live', [200]), 0, 'mix', 90).data, T = X.TYPE.SETUP, error = async p => { try { await p; return ''; } catch (e) { return e.message; } };
  const [f, s] = make(); f.put(T, 1, 'Basic Setup', a, false); f.put(T, 200, 'Yours', b);
  ok('a number that is in use is refused', /is "Yours"/.test(await error(s.sendObject(T, 200, 'Live', a))) && f.get(T, 200).name === 'Yours');
  eq('the first free number', await s.firstFree(200, T), 201); await s.sendObject(T, 201, 'Live', a); eq('a setup arrives', [f.get(T, 201).name, hex(f.get(T, 201).data)], ['Live', hex(a)]);
  ok('another setup is not replaced', /not the one that KurzFiler saved/.test(await error(s.replaceObject(T, 200, 'Live', b, { name: 'Live', data: a }))) && f.get(T, 200).name === 'Yours');
  f.mayReplace.add(T + '.201'); await s.replaceObject(T, 201, 'Live 2', b, { name: 'Live', data: a }); eq('its own setup is', [f.get(T, 201).name, hex(f.get(T, 201).data)], ['Live 2', hex(b)]);
  f.breakWrites = 201; f.breaks = 1; ok('after an error, the previous version comes back', /has its previous version again/.test(await error(s.replaceObject(T, 201, 'Live 3', a, { name: 'Live 2', data: b }))) && f.get(T, 201).name === 'Live 2' && hex(f.get(T, 201).data) === hex(b));
  f.breakWrites = 0; f.refuse = 5; ok('a full memory changes nothing', /memory of the K2000 is full/.test(await error(s.replaceObject(T, 201, 'Live 3', a, { name: 'Live 2', data: b }))) && f.get(T, 201).name === 'Live 2');
  s.stop();
  for (const x of process.argv.slice(2)) {
    const m = K.parseKRZ(fs.readFileSync(x)).objects, l = [...m.values()].filter(o => o.type === 39), again = read(m); let bad = l.filter(U.whyNotEditable).map(o => o.id);
    for (const o of l) { if (hex(again.get(o.hash).data) !== hex(o.data)) bad.push(o.id); for (const z of U.zones) for (const id in U.FIELDS) { const v = U.get(o, z, id), g = U.FIELDS[id]; if (v < g.min || v > g.max || hex(U.set(U.set(o, z, id, v === g.min ? g.max : g.min), z, id, v).data) !== hex(o.data)) bad.push(o.id + ' ' + z + ' ' + id); } }
    ok(path.basename(x) + ': ' + l.length + ' setups', !bad.length, bad.slice(0, 5));
  }
  console.log(fail ? fail + ' FAILED' : 'all setup tests passed'); process.exit(fail ? 1 : 0);
})();
