// Tests of reading and changing keymaps. They need no other files: node test/keymaptest.js [file.krz ...]
const fs = require('fs'), K = require('../app/krz-core.js'), O = require('../app/k2-objects.js'), M = require('../app/k2-keymap.js'), Fake = require('./fake-k2000.js');
let fail = 0;
function ok(name, cond, info) { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; }
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const zones = (k, r = 0) => M.zones(M.ranges(k)[r].keys).map(z => [M.keyName(z.lo), M.keyName(z.hi), z.entry.sid, z.entry.ss, z.entry.tuning, z.entry.vol].join(' '));
const is = (k, list, r) => JSON.stringify(zones(k, r)) === JSON.stringify(list);
const key = M.parseKey, reread = k => K.parseKRZ(K.writeKRZ([k], 'krz')).objects.get(k.hash);

// ---- keys and values
ok('the keys go from C0 to G10', M.keyName(0) === 'C0' && M.keyName(127) === 'G10' && key('C4') === 48 && key('60') === 48 && key('Bb2') === key('A#2') && key('g10') === 127 && key('B-1') === null && key('G#10') === null && key('x') === null);
ok('the tuning has a coarse and a fine part', [[0, 0, 0], [50, 0, 50], [51, 1, -49], [-49, 0, -49], [-50, -1, 50], [-1200, -12, 0]].every(([t, c, f]) => M.coarse(t) === c && M.fine(t) === f));

// ---- key ranges
const fresh = M.newKeymap(200, 'New Keymap');
ok('a new keymap is silent, and is the same after save and open', is(fresh, ['C0 G10 168 1 0 0']) && same(reread(fresh).body(), fresh.body()) && fresh.size() < 200);
let k = M.assign(fresh, 0, key('C2'), key('B3'), 201, 1);
ok('a sample can be put on a part of the keyboard', is(k, ['C0 B1 168 1 0 0', 'C2 B3 201 1 0 0', 'C4 G10 168 1 0 0']) && is(fresh, ['C0 G10 168 1 0 0']));
k = M.assign(k, 0, key('C4'), key('B5'), 202, 1);
k = M.shift(M.shift(k, 0, key('C4'), key('B5'), 'tuning', -1207), 0, key('C4'), key('B5'), 'vol', 5);
ok('tuning and volume belong to one key range', is(k, ['C0 B1 168 1 0 0', 'C2 B3 201 1 0 0', 'C4 B5 202 1 -1207 5', 'C6 G10 168 1 0 0']));
ok('all of it is in the file', is(reread(k), zones(k)));
const grow = M.resize(k, 0, key('C2'), key('B3'), key('C1'), key('E4'));
ok('a larger range takes keys from its neighbours', is(grow, ['C0 B0 168 1 0 0', 'C1 E4 201 1 0 0', 'F4 B5 202 1 -1207 5', 'C6 G10 168 1 0 0']), zones(grow));
const less = M.resize(k, 0, key('C4'), key('B5'), key('E4'), key('E4'));
ok('the neighbours of a smaller range take its keys', is(less, ['C0 B1 168 1 0 0', 'C2 D#4 201 1 0 0', 'E4 E4 202 1 -1207 5', 'F4 G10 168 1 0 0']), zones(less));
ok('at the end of the keyboard, silence takes them', is(M.resize(M.assign(fresh, 0, 0, 127, 5, 2), 0, 0, 127, key('C3'), key('C5')), ['C0 B2 168 1 0 0', 'C3 C5 5 2 0 0', 'C#5 G10 168 1 0 0']));
ok('a change that changes nothing returns the same keymap', M.shift(k, 0, 10, 20, 'vol', 0) === k && M.resize(k, 0, key('C2'), key('B3'), key('C2'), key('B3')) === k);
const both = M.shift(k, 0, key('C2'), key('B5'), 'tuning', 10);
ok('several ranges keep their differences', is(both, ['C0 B1 168 1 0 0', 'C2 B3 201 1 10 0', 'C4 B5 202 1 -1197 5', 'C6 G10 168 1 0 0']));
ok('values stop at the limits of the K2000', M.ranges(M.shift(k, 0, 0, 0, 'tuning', 99999))[0].keys[0].tuning === 6050 && M.ranges(M.shift(k, 0, 0, 0, 'vol', -500))[0].keys[0].vol === -127);
ok('a sample can play at its original pitch at a key', is(M.originalPitch(M.assign(fresh, 0, key('C2'), key('C2'), 201, 1), 0, key('C2'), key('C2'), 60), ['C0 B1 168 1 0 0', 'C2 C2 201 1 2400 0', 'C#2 G10 168 1 0 0']));
const piano = M.sample(new Map(), 1), spread = M.spread(fresh, 0, 0, 127, 1, piano.roots);
ok('the sounds of a sample can be spread over the keys', piano.name === 'Grand Piano' && M.zones(M.ranges(spread)[0].keys).length === 13 && M.ranges(spread)[0].keys[key('C4')].ss === 6 && spread.sampleId === 1 && spread.method === 1);

// ---- velocity ranges
let v = M.addVelocity(k, 0);
ok('a velocity range can be added', M.ranges(v).map(r => r.lo + '-' + r.hi).join() === '0-3,4-7' && is(v, zones(k), 0) && is(v, zones(k), 1));
v = M.assign(v, 1, key('C2'), key('B3'), 203, 1);
ok('it can have other samples', is(v, zones(k), 0) && zones(v, 1)[1] === 'C2 B3 203 1 0 0' && same(reread(v).body(), v.body()));
v = M.setCrossover(v, 1, 6); ok('its limit can be moved', v.velo.join('') === '00000011' && M.setCrossover(v, 1, 0).velo.join('') === '01111111');
const three = M.addVelocity(v, 0); ok('a third one can be put between them', M.ranges(three).map(r => r.lo + '-' + r.hi).join() === '0-2,3-5,6-7' && zones(three, 2)[1] === 'C2 B3 203 1 0 0');
ok('deleting one gives its levels to a neighbour', M.ranges(M.deleteVelocity(three, 1)).map(r => r.lo + '-' + r.hi).join() === '0-5,6-7' && same(M.deleteVelocity(three, 1).body(), v.body()) && M.ranges(M.deleteVelocity(v, 0))[0].hi === 7);
ok('the last one stays', (() => { try { M.deleteVelocity(k, 0); } catch (e) { return true; } })());

{
  const r = M.removeSample(v, 203); ok('a sample can be removed from all velocity ranges', M.ranges(r).every(x => x.keys.every(e => e.sid !== 203)) && M.zones(M.ranges(r).at(-1).keys).some(z => z.entry.sid === 168 && z.entry.vol === 0) && same(reread(r).body(), r.body()) && M.removeSample(v, 999) === v);
}
// ---- other forms of keymaps
const one = new K.KKeymap(K.makeHash(210, 37), 'One Entry'); Object.assign(one, { method: 0x11, centsPerEntry: 32767, entriesPerVel: 0, sampleId: 20, maps: [[{ tuning: -300, vol: 0, sid: 0, ss: 8 }]] });
ok('a keymap with one entry for all keys can be read and changed', is(one, ['C0 G10 20 8 -300 0']) && is(M.assign(one, 0, 0, 11, 168, 1), ['C0 B0 168 1 -300 0', 'C1 G10 20 8 -300 0']));
const plain = new K.KKeymap(K.makeHash(211, 37), 'No Sounds'); Object.assign(plain, { method: 2, maps: [Array.from({ length: 128 }, (_, i) => ({ tuning: 0, vol: 0, sid: i < 60 ? 200 : 201, ss: 0 }))] });
ok('a keymap without numbers for the sounds plays the first ones', is(M.assign(plain, 0, 0, 0, 1, 3), ['C0 C0 1 3 0 0', 'C#0 B4 200 1 0 0', 'C5 G10 201 1 0 0']));

// ---- the K2000 gets the same
for (const [name, x] of [['simple', k], ['velocity', three], ['spread', spread], ['one entry', one]]) {
  const sent = Fake.unpackKeymap(x.body()); // what the K2000 sends back
  ok('the K2000 has the same keymap: ' + name, O.sameKeymap(x, sent) && O.sameWithSamples(O.moveKeymap(x, new Map([[201, 301], [202, 302]])), sent) && same(O.keymap(x.hash, x.name, sent).body().slice(-20), M.change(M.change(x, 0, 0, 0, () => ({ vol: 1 })), 0, 0, 0, () => ({ vol: 0 })).body().slice(-20)));
}
ok('and a changed one is noticed', !O.sameWithSamples(k, Fake.unpackKeymap(both.body())) && !O.sameWithSamples(v, Fake.unpackKeymap(k.body())));

// ---- Velocity Split: each velocity level must play as in the keymap that it comes from
{
  /** 8: tuning of 1 byte, 16: 2 bytes, 24: 2 bytes, and the K2000 subtracts the pitch of the key, 0: none */
  const source = (method, layout) => Object.assign(new K.KKeymap(K.makeHash(220 + method, 37), 'Tuning ' + method), { method: method | 3, basePitch: 0, centsPerEntry: 100, entriesPerVel: 127, ...layout, maps: [Array.from({ length: (layout ? layout.entriesPerVel : 127) + 1 }, (_, i) => ({ tuning: method === 8 ? i % 100 - 50 : method === 16 ? 10 * i - 700 : method === 24 ? 3 * i : 0, vol: 0, sid: 200 + (method >> 3), ss: 1 + i % 3 }))] });
  const level = (data, n) => { const at = 12 + 2 * n + (data[12 + 2 * n] << 8 | data[13 + 2 * n]); return Buffer.from(data.slice(at, at + 768)); };
  const split = (...list) => { const levels = list.map(keymap => ({ keymap, index: 0 })); return K.makeVelocitySplit(levels, [0, 1, 2, 3, 4, 5, 6, 7].map(i => Math.min(list.length - 1, i >> 1)))[0]; };
  const good = (...list) => { const got = Fake.unpackKeymap(split(...list).body()); return [0, 1, 2, 3, 4, 5, 6, 7].every(i => level(got, i).equals(level(Fake.unpackKeymap(list[Math.min(list.length - 1, i >> 1)].body()), 0))); };
  const wide = { centsPerEntry: 300, entriesPerVel: 40 };
  for (const [a, b] of [[8, 16], [16, 8], [8, 24], [24, 16], [0, 24], [0, 8], [0, 16], [24, 24]]) ok('Velocity Split keeps the tuning: ' + a + ' and ' + b, good(source(a), source(b)));
  ok('also with all forms together', good(source(8), source(16), source(24), source(0)));
  ok('and with entries for more than one key', good(source(16, wide), source(24, wide)) && good(source(8, wide), source(16, wide)));
  ok('keymaps of the same form stay as they are', split(source(24), source(24)).method === 27 && split(source(8), source(0)).method === 11);
}
// ---- keymaps of files: a change and the change back give the same content
for (const f of process.argv.slice(2)) {
  const all = [...K.parseKRZ(new Uint8Array(fs.readFileSync(f))).objects.values()].filter(o => o instanceof K.KKeymap), bad = [];
  for (const x of all) {
    const why = M.whyNotEditable(x); if (why) { bad.push([x.id, why]); continue; }
    const e = M.ranges(x)[0].keys[127], there = M.change(x, 0, 127, 127, () => ({ vol: e.vol + 1 })), back = M.change(there, 0, 127, 127, () => ({ vol: e.vol }));
    if (there === x || !O.sameKeymap(back, Fake.unpackKeymap(x.body())) || (x.entriesPerVel === 127 && !same(back.body(), x.body()))) bad.push([x.id, x.name]);
  }
  ok(f.split('/').pop() + ': all ' + all.length + ' keymaps can be edited', !bad.length, bad.slice(0, 5));
}
console.log(fail ? fail + ' failed' : 'all keymap tests passed'); process.exit(fail ? 1 : 0);
