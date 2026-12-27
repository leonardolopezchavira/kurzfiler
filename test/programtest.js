// Tests of program reading, editing and creating. They need no other files: node test/programtest.js
const K = require('../app/krz-core.js'), P = require('../app/k2-program.js');
let fail = 0;
function ok(name, cond, info) { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; }
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const throws = fn => { try { fn(); return false; } catch (e) { return true; } };
const field = (list, id) => list.find(f => f.id === id);
const L = P.LAYER_FIELDS, C = P.PROGRAM_FIELDS;
const reread = p => K.parseKRZ(K.writeKRZ([p], 'krz'));

// ---- a new program
const fresh = P.newProgram(200, 'My Program');
const back = reread(fresh);
ok('new program can be read back without warnings', back.warnings.length === 0 && back.objects.get(fresh.hash).numLayers() === 1);
ok('new program is byte-identical after save and open', same(back.objects.get(fresh.hash).body(), fresh.body()));
ok('new program is K2000 compatible and editable', fresh.mode() === 2 && P.whyNotEditable(fresh) === null);
ok('new program plays keymap 1 from C0 to C8', P.get(fresh, 0, field(L.keymap, 'keymap')) === 1 && P.text(field(L.range, 'loKey'), P.get(fresh, 0, field(L.range, 'loKey'))) === 'C0' && P.text(field(L.range, 'hiKey'), P.get(fresh, 0, field(L.range, 'hiKey'))) === 'C8');

// ---- every field: set the ends of its range, read back, and check that nothing else moves
function allFields(p, layer) {
  if (layer === P.PROGRAM) return [...C.common, ...C.effect, ...C.effectMods.flat(), ...P.modulators(true).flatMap(m => m.fields)];
  const env = [33, 34, 35].flatMap(t => { const e = P.envelopeFields(t); return [...e.points.flatMap(x => [x.level, x.time]).filter(Boolean), e.loop, e.count]; });
  const dsp = P.blocks(p, layer).flatMap(b => b.pages.flatMap(g => P.inputFields(g.block, g.page)));
  return [...Object.values(L).flat(), P.ENV_MODE, ...P.ENVCTL_FIELDS.flatMap(x => x.fields), ...P.modulators(false).flatMap(m => m.fields), ...env, ...dsp, ...P.outputFields(4)];
}
let base = P.set(fresh, P.PROGRAM, field(C.common, 'globals'), 1);
for (const layer of [P.PROGRAM, 0]) for (const f of allFields(base, layer)) if (P.segData(base, layer, f.tag) && f.id !== 'globals') base = P.set(base, layer, f, P.get(base, layer, f) === f.min ? f.max : f.min);
let bad = [], count = 0;
for (const layer of [P.PROGRAM, 0]) for (const f of allFields(base, layer)) for (const v of P.limits(base, layer, f)) {
  count++;
  const others = allFields(base, layer).filter(o => o !== f && !(o.tag === f.tag && o.id === f.id));
  const before = others.map(o => P.get(base, layer, o)), q = P.set(base, layer, f, v);
  if (P.get(q, layer, f) !== v) bad.push(f.tag + '.' + f.id + ' ' + v);
  // Timbre shift may only hit the limit of what the other two can store
  if (f.id !== 'timbre') others.forEach((o, i) => { if (P.get(q, layer, o) !== before[i]) bad.push(f.tag + '.' + f.id + ' changed ' + o.tag + '.' + o.id); });
}
ok('every field stores its limits and changes nothing else (' + count + ' checks)', !bad.length, bad.slice(0, 5));

// ---- display and typing
const typed = (f, t) => { const v = P.parse(f, t); return v === null ? null : P.text(f, v); };
const lp = P.inputFields(1, 'FRQ');
ok('typed frequency 1k', typed(field(lp, 'coarse'), '1k') === 'B5 988Hz', typed(field(lp, 'coarse'), '1k'));
ok('typed note A 4', typed(field(lp, 'coarse'), 'a 4') === 'A4 440Hz');
ok('typed cents go to the nearest step', typed(field(L.pitch, 'depth'), '1210') === '1200ct', typed(field(L.pitch, 'depth'), '1210'));
ok('typed value beyond the range is limited', typed(field(lp, 'fine'), '500') === '100ct');
ok('typed time in ms and s', typed(P.envelopeFields(33).points[0].time, '250ms') === typed(P.envelopeFields(33).points[0].time, '0.25') && typed(P.envelopeFields(33).points[0].time, '0.25').startsWith('0.2'));
ok('typed nonsense is refused', typed(field(lp, 'fine'), 'abc') === null && typed(field(L.range, 'loKey'), 'H9') === null);
ok('key start both ways', P.text(field(P.inputFields(1, 'DRV'), 'keyStart'), P.parse(field(P.inputFields(1, 'DRV'), 'keyStart'), 'C4 both')) === 'C4 both ways');
let broken = [];
for (const name in P.SCALES) { const s = P.scale(name); for (let r = s.min; r <= s.max; r++) if (!(s.skip || []).includes(r) && Math.abs(s.num(s.parse(s.text(r))) - s.num(r)) > 1e-9) broken.push(name + ' ' + r); }
ok('every displayed number can be typed back', !broken.length, broken.slice(0, 5));

// ---- values out of range are shown and kept
const odd = P.edit(fresh, m => { m.layers[0].find(s => s.tag === 64).data[19] = 0x80; m.layers[0].find(s => s.tag === 9).data[1] = 0xee; });
const oddBack = reread(odd).objects.get(odd.hash);
ok('value outside the range is kept', same(oddBack.body(), odd.body()) && P.text(field(L.pitch, 'keyTrack'), P.get(oddBack, 0, field(L.pitch, 'keyTrack'))) === 'value -128');
const renamed = P.set(oddBack, 0, field(L.pitch, 'fine'), 5);
ok('and still kept after another setting changes', P.get(renamed, 0, field(L.pitch, 'keyTrack')) === -128 && P.segData(renamed, 0, 9)[1] === 0xee);

// ---- timbre shift
let ts = P.set(P.set(fresh, 0, field(L.keymap, 'transpose'), 7), 0, field(L.pitch, 'coarse'), -5);
ts = P.set(ts, 0, field(L.keymap, 'timbre'), 12);
ok('timbre shift does not move the shown transpose and coarse', P.get(ts, 0, field(L.keymap, 'transpose')) === 7 && P.get(ts, 0, field(L.pitch, 'coarse')) === -5);
ok('but their stored bytes follow it', P.segData(ts, 0, 64)[1] === (7 - 12 & 255) && P.segData(ts, 0, 64)[17] === (-5 + 12 & 255));

// ---- algorithms and functions
bad = [];
for (const from in P.ALGORITHMS) for (const to in P.ALGORITHMS) {
  const p = P.setAlgorithm(P.setAlgorithm(fresh, 0, +from), 0, +to);
  if (P.get(p, 0, P.ALGORITHM) !== +to || P.blocks(p, 0).some(b => !b.choices.includes(b.code))) bad.push(from + '>' + to);
}
ok('every algorithm change gives allowed functions', !bad.length, bad.slice(0, 5));
bad = [];
for (const alg in P.ALGORITHMS) { const p = P.setAlgorithm(fresh, 0, +alg); for (const b of P.blocks(p, 0)) for (const code of b.choices) {
  const q = P.setFunction(p, 0, b.block, code), now = P.blocks(q, 0).find(x => x.block === b.block);
  if (now.code !== code || !P.FUNCTIONS[code]) bad.push(alg + ':' + b.block + ':' + code);
  if (code !== b.code) for (const g of now.pages) for (const f of P.inputFields(g.block, g.page)) { const v = P.get(q, 0, f); if (v < f.min || v > f.max) bad.push(alg + ':' + code + ' ' + f.id + ' ' + v); }
} }
ok('every function can be chosen and starts with valid settings', !bad.length, bad.slice(0, 5));
let alg2 = P.setFunction(P.setAlgorithm(fresh, 0, 2), 0, 1, 2);
alg2 = P.set(alg2, 0, field(P.inputFields(1, 'FRQ'), 'coarse'), 24);
const alg4 = P.setAlgorithm(alg2, 0, 4);
ok('a function that fits the new algorithm keeps its settings', P.blocks(alg4, 0)[0].code === 2 && P.get(alg4, 0, field(P.inputFields(1, 'FRQ'), 'coarse')) === 24);
ok('two-output algorithm copies the output settings', P.segData(alg2, 0, 82)[13] === P.segData(alg2, 0, 83)[13]);

// ---- layers
let lay = P.addLayer(fresh); lay = P.set(lay, 1, field(L.keymap, 'keymap'), 151); lay = P.duplicateLayer(lay, 1);
const kms = p => Array.from({ length: p.numLayers() }, (_, i) => P.get(p, i, field(L.keymap, 'keymap')));
ok('add and duplicate layers', same(kms(lay), [1, 151, 151]));
lay = P.moveLayer(P.set(lay, 2, field(L.keymap, 'keymap'), 200), 2, 0);
ok('move a layer', same(kms(lay), [200, 1, 151]));
ok('delete a layer', same(kms(P.deleteLayer(lay, 1)), [200, 151]));
ok('the last layer cannot be deleted', throws(() => P.deleteLayer(fresh, 0)));
ok('layers survive save and open', same(kms(reread(lay).objects.get(lay.hash)), [200, 1, 151]));
ok('changing a layer leaves the original untouched', P.get(fresh, 0, field(L.keymap, 'keymap')) === 1);
ok('renumbered keymaps are followed', same(kms(lay.withLinks(new Map([[K.makeHash(200, 37), K.makeHash(345, 37)]]))), [345, 1, 151]));

ok('effect numbers are the ones that the K2000 shows', same([1, 37, 38, 47, 48, 58, 118].map(P.effectID), [1, 37, 100, 109, 200, 300, 900]), [48, 118].map(P.effectID));
// ---- segments that are missing or global
const lfo = P.modulators(false).find(m => m.name === 'LFO2');
const bare = P.edit(fresh, m => { m.layers[0] = m.layers[0].filter(s => ![16, 17, 20, 21].includes(s.tag)); });
ok('missing segments show as zero without being added', !P.hasSeg(bare, 0, 21) && P.text(lfo.fields[0], P.get(bare, 0, lfo.fields[0])) === 'None');
const added = P.set(bare, 0, lfo.fields[0], 3);
ok('a changed one is added in the right place', added.segs.map(s => s.tag).join() === '8,15,9,21,32,33,64,80,81,82,83');
const glob = P.set(fresh, P.PROGRAM, field(C.common, 'globals'), 1);
ok('Globals adds the global segments before the effect', glob.segs.map(s => s.tag).join().startsWith('8,17,25,21,27,15,9'));
// a program read from the instrument has these segments, all zero, although Globals is off
const zero = P.edit(P.set(glob, P.PROGRAM, field(C.common, 'globals'), 0), m => m.head.forEach(s => { if (![8, 15].includes(s.tag)) s.data.fill(0); }));
const zeroBack = reread(zero).objects.get(zero.hash);
ok('unused global segments are kept', P.whyNotEditable(zeroBack) === null && same(P.set(zeroBack, 0, field(L.pitch, 'fine'), 0).body(), zero.body()) && P.set(zeroBack, 0, field(L.pitch, 'fine'), 3).segs.length === zero.segs.length);

// ---- data that is not understood
const raw = (bytes, id) => new K.KProgram(K.makeHash(id || 201, 36), 'Strange', new Uint8Array(bytes));
const good = [...fresh.body()].slice(0, -2);
const unknown = raw([...good, 200, 1, 2, 3, 64, 5, 0, 0]);
const r = reread(unknown), u = r.objects.get(unknown.hash);
ok('unknown segment gives a warning', r.warnings.length === 1 && u.problem !== null, r.warnings);
ok('and the program is saved byte for byte', same(u.body(), unknown.body()));
ok('and links or formats do not rewrite it', u.withLinks(new Map([[K.makeHash(1, 37), K.makeHash(300, 37)]])) === u && u.stripped(2) === u);
ok('and it is not editable', P.whyNotEditable(u) !== null && throws(() => P.addLayer(u)));
const cut = raw(good.slice(0, -5));
ok('incomplete segment is kept as it is', cut.problem !== null && same(reread(cut).objects.get(cut.hash).body().slice(0, cut.raw.length), cut.raw));
const tail = raw([...good, 0, 0, 9, 9, 9, 9]);
ok('bytes after the end are kept when the program changes', tail.problem === null && same(P.set(tail, 0, field(L.pitch, 'fine'), 9).body().slice(-6), [0, 0, 9, 9, 9, 9]));
const k25 = raw(good.map((b, i) => i === 1 ? 3 : b));
ok('K2500 program is not editable', /K2500/.test(P.whyNotEditable(k25)));

console.log(fail ? fail + ' failed' : 'all program tests passed');
process.exit(fail ? 1 : 0);
