// Test of the K2000 messages and of the live connection, with a simulated K2000: node test/livetest.js
const X = require('../app/k2-sysex.js'), P = require('../app/k2-program.js'), K = require('../app/krz-core.js'), Fake = require('./fake-k2000.js');
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const hex = a => Array.from(a, b => b.toString(16).padStart(2, '0')).join(' ');
const wait = ms => new Promise(r => setTimeout(r, ms));
const field = (g, id) => P.LAYER_FIELDS[g].find(f => f.id === id);
function connect(k, more) {
  const st = [], stored = [];
  const s = new X.Session(Object.assign({ send: b => k.receive(b), dev: 0, channel: 0, reselect: true, status: (a, d) => st.push([a, d]), store: v => stored.push(JSON.parse(JSON.stringify(v))), times: { answer: 60, retry: 40, select: 20 } }, more));
  k.reply = b => s.receive(b); s.st = st; s.stored = stored; s.last = () => st[st.length - 1];
  return s;
}
const settled = async s => { for (let i = 0; i < 400; i++) { await wait(5); const l = s.last(); if (l && (l[0] === 'stopped' || l[0] === 'blocked' || (l[0] === 'ready' && !s._pumping))) return l; } return ['timeout']; };
const count = (k, w) => k.log.filter(x => x.startsWith(w)).length;

(async () => {
  // messages
  ok('READ 199 is the message that a real K2000 answered', hex(X.readObject(0, 132, 199)) === 'f0 07 00 78 0a 01 04 01 47 00 f7');
  const l = X.load(0, 132, 199, 300, [0x4f, 0xd8, 0x01, 0x29]);
  ok('LOAD has the data of the example in the manual', hex(l) === 'f0 07 00 78 01 01 04 01 47 00 02 2c 00 00 04 00 04 0f 0d 08 00 01 02 09 34 f7', hex(l));
  ok('program 216 is selected as in the manual', hex(X.selectProgram(2, 216).flat()) === 'c2 66 c2 10');
  ok('names become ASCII with 16 characters at most', X.asciiName('Größe 😀 and more text') === 'Gr__e _ and more');
  ok('other messages are ignored', X.parse([0xf0, 0x7e, 0, 6, 1, 0xf7]) === null && X.parse([0x90, 60, 100]) === null);

  const p = P.newProgram(200, 'Warm Lead'), bytes = X.programBytes(p);
  ok('a program has every segment', bytes.length === 48 + 224 + 2 && bytes.slice(-2).every(b => b === 0));
  { // the reason for this form: with the bytes of a file, the K2000 keeps only the part before the first gap
    const f = new Fake(() => { }); f.receive(X.write(0, 132, 999, 'x', p.body()));
    ok('the simulated K2000 cuts off a program with gaps, like the real one', f.get(132, 999).data.length === 18 && !X.same(f.full(132, 999), bytes));
  }
  { // Globals decides which of the shared segments are used
    const G = P.PROGRAM_FIELDS.common.find(x => x.id === 'globals'), lfo = g => P.modulators(g).find(m => m.name === (g ? 'GLFO2' : 'LFO2')).fields[0];
    let g = P.set(P.set(p, P.PROGRAM, G, 1), P.PROGRAM, lfo(true), 5); const f = new Fake(() => { });
    f.receive(X.write(0, 132, 1, 'x', X.programBytes(g))); ok('a program with Globals comes back the same', X.same(f.full(132, 1), X.programBytes(g)));
    const old = g.withSegs(g.segs.map((s, i) => ({ tag: i && i < g.segs.findIndex(x => x.tag === 9) ? { 17: 16, 25: 24, 21: 20, 27: 25 }[s.tag] || s.tag : s.tag, data: i ? s.data : Uint8Array.from(s.data, (b, j) => j ? b : 1) })));
    ok('a program of mode 1 gets the same bytes', X.same(X.programBytes(old), X.programBytes(g)));
  }

  // a session
  const k = new Fake();
  k.put(132, 999, 'Precious', bytes); k.put(132, 998, 'Precious too', bytes, false);
  let s = connect(k); s.follow(p.name, bytes); await settled(s);
  ok('the first free number is used', s.slot === 997 && s.last()[0] === 'ready', s.st);
  ok('the program arrives complete', X.same(k.full(132, 997), bytes) && k.get(132, 997).name === 'Warm Lead' && k.get(132, 997).ram);
  ok('it is read back once, and selected', count(k, 'READ') === 1 && k.selected === 997);
  k.log.length = 0;
  let q = P.set(p, 0, field('pitch', 'fine'), 20);
  s.follow(q.name, X.programBytes(q)); await settled(s); await wait(30);
  ok('one setting is one LOAD, and the program is selected again', count(k, 'LOAD') === 1 && count(k, 'WRITE') === 0 && count(k, 'PC') === 1 && X.same(k.full(132, 997), X.programBytes(q)), k.log);
  // a fast slider
  k.delay = 8; k.log.length = 0;
  for (let i = -60; i <= 60; i++) { q = P.set(q, 0, field('keymap', 'timbre'), i); s.follow(q.name, X.programBytes(q)); if (i % 10 === 0) await wait(3); }
  await settled(s); await wait(30);
  ok('a fast slider sends only what is needed, and the last value arrives', count(k, 'LOAD') < 40 && X.same(k.full(132, 997), X.programBytes(q)), k.log.length);
  k.delay = 0; k.log.length = 0;
  q = P.setAlgorithm(q, 0, 5); s.follow(q.name, X.programBytes(q)); await settled(s);
  q = P.addLayer(q); s.follow(q.name, X.programBytes(q)); await settled(s);
  ok('an algorithm and a new layer are sent as a whole program', count(k, 'WRITE') === 2 && count(k, 'LOAD') === 0 && X.same(k.full(132, 997), X.programBytes(q)), k.log);

  // open in the editor of the K2000
  k.editing = 997; q = P.set(q, 0, field('pitch', 'fine'), 5); s.follow(q.name, X.programBytes(q));
  ok('waits while the K2000 edits the program', (await settled(s))[0] === 'blocked');
  k.editing = null; await wait(80); await settled(s);
  ok('and goes on after that', s.last()[0] === 'ready' && X.same(k.full(132, 997), X.programBytes(q)));
  // a lost answer
  k.dropNext = 1; q = P.set(q, 0, field('pitch', 'fine'), 6); s.follow(q.name, X.programBytes(q)); await wait(150); await settled(s);
  ok('one lost answer is repaired', s.last()[0] === 'ready' && X.same(k.full(132, 997), X.programBytes(q)));
  const saved = s.stored[s.stored.length - 1];
  s.stop();

  // next time
  s = connect(k, { saved }); s.follow(p.name, bytes); await settled(s);
  ok('the old copy is used again', s.slot === 997 && X.same(k.full(132, 997), bytes));
  const saved2 = s.stored[s.stored.length - 1]; s.stop();
  k.get(132, 997).data[4] ^= 1; const mine = k.full(132, 997);
  s = connect(k, { saved: saved2 }); s.follow(p.name, bytes); await settled(s);
  ok('a copy that the user changed on the K2000 is left alone', s.slot === 996 && X.same(k.full(132, 997), mine));
  // something else gets the number while connected
  k.put(132, 996, 'New Song Bass', bytes); q = P.addLayer(p); s.follow(q.name, X.programBytes(q)); await settled(s);
  ok('a program that someone else put there is not replaced', s.last()[0] === 'stopped' && k.get(132, 996).name === 'New Song Bass' && s.last()[1].includes('was not replaced'), s.last());
  ok('the objects from before are untouched', k.get(132, 999).name === 'Precious' && k.get(132, 998).name === 'Precious too');

  // a drum program: the real K2000 did not answer READ for 31 layers
  { const f = new Fake(); f.largest = 2000; let d = p; for (let i = 0; i < 30; i++) d = P.addLayer(d);
    const c = connect(f); c.follow(d.name, X.programBytes(d)); await settled(c);
    ok('a program with 31 layers is checked in parts', c.last()[0] === 'ready' && count(f, 'READ') === 0 && count(f, 'DUMP') === 28 && X.same(f.full(132, 999), X.programBytes(d)), c.last());
    f.log.length = 0; d = P.set(d, 30, field('pitch', 'fine'), 7); c.follow(d.name, X.programBytes(d)); await settled(c);
    ok('a change in its last layer is one LOAD', count(f, 'LOAD') === 1 && count(f, 'WRITE') === 0 && X.same(f.full(132, 999), X.programBytes(d)));
    const sv = c.stored.pop(); c.stop(); const c2 = connect(f, { saved: sv }); c2.follow(d.name, X.programBytes(d)); await settled(c2); ok('its copy is found again', c2.slot === 999); c2.stop(); }

  // programs that are in the K2000
  {
    const f = new Fake(); let big = P.newProgram(304, 'Drums'); for (let i = 0; i < 6; i++) big = P.addLayer(big);
    big = P.set(big, 6, field('pitch', 'fine'), 9); const B = X.programBytes(big);
    f.put(132, 1, 'Factory', bytes, false); f.put(132, 200, 'Lead', bytes); f.put(132, 299, 'Last', bytes); f.put(132, 304, 'Drums', B); f.put(133, 200, 'A Keymap', bytes); f.put(132, 800, 'Built in', bytes, false);
    let c = connect(f); const all = []; for (let b = 2; b < 10; b++) all.push(...await c.list(132, b));
    ok('the programs of 200 to 999 are listed', JSON.stringify(all.map(i => [i.id, i.name, i.size, i.inRam])) === JSON.stringify([[200, 'Lead', 272, true], [299, 'Last', 272, true], [304, 'Drums', 1616, true], [800, 'Built in', 272, false]]), all);
    ok('listing only asks for banks', f.log.every(l => l.startsWith('DIRBANK')), f.log);
    f.noBanks = true; c = connect(f); const one = await c.list(132, 2); f.noBanks = false;
    ok('without DIRBANK, each number is asked', one.map(i => i.id).join() === '200,299' && count(f, 'DIR 132') === 100, one);
    const load = async id => { const r = await c.loadProgram(id), p = new K.KProgram(K.makeHash(id, 36), r.name, null); p.segs = r.segs; return [r, p]; };
    let [r, q] = await load(304);
    ok('a large program is read and gives the same bytes again', X.same(X.programBytes(q), B) && X.same(r.data, B) && !P.whyNotEditable(q) && q.numLayers() === 7);
    ok('unused parts are left out, as in a file', q.body().length < B.length && X.same(new K.KProgram(q.hash, '', q.body()).body(), q.body()));
    ok('a small one too', X.same(X.programBytes((await load(200))[1]), bytes));
    const edited = X.programBytes(P.set(q, 0, field('pitch', 'fine'), 33)), fails = async p => { try { await p; return null; } catch (e) { return e.message; } }, at = id => f.get(132, id) && f.full(132, id);
    await c.saveProgram(await c.firstFree(304), 'Drums 2', edited); ok('it can be saved to a free number', X.same(at(305), edited) && X.same(at(304), B) && f.get(132, 305).name === 'Drums 2' && !f.get(132, 999));
    ok('a number that is in use is refused', /is "Lead"/.test(await fails(c.saveProgram(200, 'x', edited))) && f.get(132, 200).name === 'Lead');
    c = connect(f); { const real = f.receive.bind(f); // a K2000 that wrongly says that 304 does not exist
      f.receive = b => b[4] === 4 && b[7] * 128 + b[8] === 304 ? f.reply(Uint8Array.from([0xf0, 7, 0, 0x78, 5, 1, 4, 2, 48, 0, 0, 0, 0, 0, 0xf7])) : real(b);
      ok('a number is free only if the list of the bank says so too', await c.firstFree(304) === 306 && /is "Drums"/.test(await fails(c.saveProgram(304, 'x', edited))) && X.same(at(304), B)); f.receive = real; }
    f.breakWrites = 304; f.breaks = 1; let m = await fails(c.saveProgram(304, 'Drums', edited, r));
    ok('if a replacement goes wrong, the original comes back', /original version again/.test(m) && X.same(at(304), B) && X.same(at(999), edited), m);
    f.breaks = 9; m = await fails(c.saveProgram(304, 'Drums', edited, r)); ok('and the user is told if that is not possible', /may be incomplete/.test(m) && /program 999/.test(m), m); f.breakWrites = 0; f.put(132, 304, 'Drums', B);
    f.editing = 304; m = await fails(c.saveProgram(304, 'Drums', edited, r)); ok('a program that is open on the K2000 is not replaced', /own editor/.test(m) && X.same(at(304), B), m); f.editing = null;
    await c.saveProgram(304, 'Drums', edited, r); ok('a program can be replaced', X.same(at(304), edited) && f.get(132, 304).name === 'Drums');
    m = await fails(c.saveProgram(304, 'Drums', B, r)); ok('but not if it changed in the K2000 since it was read', /not the one that KurzFiler read/.test(m) && X.same(at(304), edited), m);
    f.damage = true; r = (await load(200))[0]; m = await fails(connect(f).saveProgram(200, 'Lead', edited, r)); ok('a bad test copy leaves the original alone', X.same(at(200), bytes) && count(f, 'WRITE 132 200') === 0, m);
  }

  // the other objects of a program, for a file
  {
    const O = require('../app/k2-objects.js'), f = new Fake(), c = connect(f), H = K.makeHash, eq = X.same;
    const km = (maps, velo, more) => { const k = new K.KKeymap(H(212, 37), 'Lead KM'); Object.assign(k, { method: 0x13, entrySizeField: 5, maps, velo }, more); return k; };
    const level = (sid, tune) => Array.from({ length: 128 }, (_, i) => ({ tuning: tune ? i * 7 - 300 : 0, vol: 0, sid: sid(i), ss: 1 }));
    const two = km([level(i => i < 60 ? 210 : 211, true), level(() => 210, true)], [0, 0, 0, 1, 1, 1, 1, 1]), one = km([level(() => 210)], Array(8).fill(0), { method: 1, sampleId: 210 });
    f.put(133, 212, 'Lead KM', two.body()); f.put(133, 213, 'One', one.body()); f.put(133, 1, 'Piano', one.body(), false); f.put(113, 207, 'Big Hall', Array.from({ length: 44 }, (_, i) => i));
    let r = await c.loadObject(133, 212), k = O.keymap(H(212, 37), r.name, r.data);
    ok('a keymap is read whole, although DIR gives a smaller size', r.data.length === 28 + 2 * 768 && f.size(133, 212) < r.data.length);
    ok('it gets the short form of the original', eq(k.body(), two.body()) && k.dependants().join() === [H(210, 38), H(211, 38)].join());
    r = await c.loadObject(133, 213); k = O.keymap(H(213, 37), r.name, r.data); ok('a keymap with one sample too', eq(k.body(), one.body()) && k.method === 1 && k.sampleId === 210);
    ok('an effect is the same as in memory', eq((await c.loadObject(113, 207)).data, f.get(113, 207).data));
    ok('built-in objects are not read, missing ones are reported', (await c.loadObject(133, 1)).data === null && await c.loadObject(133, 400) === null);

    // a stereo sample at an absolute address, as in the memory of the K2000
    const words = (n, seed) => Uint16Array.from({ length: n }, (_, i) => (i * 7919 + seed) & 0xfff7), be = w => Uint8Array.from([...w].flatMap(x => [x >> 8, x & 255]));
    const smp = new K.KSample(H(210, 38), 'Lead Wave'); smp.flags = 1;
    const sound = [words(1003, 5), words(1003, 77)];
    sound.forEach(w => { const h = new K.SoundHeader(); h.sampleEnd = w.length - 1; h.sampleLoopStart = 400; h.data = be(w); smp.headers.push(h); });
    const file = K.parseKRZ(K.writeKRZ([smp], 'krz')).objects.get(smp.hash), inMemory = () => { const b = smp.body(), v = new DataView(b.buffer); [0, 1].forEach(i => { const at = 12 + 32 * i; b[at + 1] &= ~0x40; for (const o of [8, 12, 16, 20]) v.setInt32(at + o, v.getInt32(at + o) + 0x400000 + i * 5000); }); return b; };
    f.put(134, 210, 'Lead Wave', inMemory()); sound.forEach((w, i) => f.sounds.set('210.' + i, w));
    r = await c.loadObject(134, 210); let part = O.sample(H(210, 38), r.name, r.data);
    ok('the headers of a sample tell what is missing', JSON.stringify(part.sounds.map(x => [x.index, x.frames, x.canDump])) === '[[0,1003,true],[1,1003,true]]', part.sounds);
    let calls = 0; const get = async (p, fn) => { for (const x of p.sounds) p.sample.headers[x.index].data = await c.loadSound(210, x.index, x.frames, x.period, fn); };
    f.badPackets = 2; await get(part, () => { calls++; });
    const back = objs => K.parseKRZ(K.writeKRZ(objs, 'krz')).objects.get(H(210, 38));
    ok('its sound comes through MIDI, also after damaged packets', eq(back([part.sample]).headers[0].data, file.headers[0].data) && eq(back([part.sample]).headers[1].data, file.headers[1].data) && calls === 2 * 26);
    ok('and the file has the same sample as the original', eq(K.writeKRZ([part.sample], 'krz'), K.writeKRZ([file], 'krz')));
    part = O.sample(H(210, 38), r.name, r.data); let lost = 0; await get(part, () => { if (++lost === 5 || lost === 30) f.dropNext = 1; }); ok('a lost packet is sent again', eq(part.sample.headers[1].data, file.headers[1].data));
    ok('the sound can also come from the original file', O.takeSound(part = O.sample(H(210, 38), r.name, r.data), [file]) && eq(K.writeKRZ([part.sample], 'krz'), K.writeKRZ([file], 'krz')));
    const other = file.clone(); other.headers[1].sampleEnd--; ok('but not from a sample that is different', !O.takeSound(part, [other]) && !O.takeSound(part, []));
    ok('a dump can be stopped', await c.loadSound(210, 0, 1003, part.sounds[0].period, () => false) === null && f.log.at(-1) === 'SAMPLE cancel');
    const b = inMemory(); b[13] &= ~0x20; f.put(134, 210, 'Lead Wave', b); r = await c.loadObject(134, 210); ok('a protected sample is known as one that the K2000 does not send', !O.sample(H(210, 38), r.name, r.data).sounds[0].canDump);
    const err = async p => { try { await p; return ''; } catch (e) { return e.message; } }; ok('no answer to a request is an error', /did not send/.test(await err(c.loadSound(210, 0, 1003, 22675))));
    ok('nothing was written', !f.log.some(l => /^(WRITE|LOAD)/.test(l)));
  }

  // objects of a file to an empty K2000
  {
    const O = require('../app/k2-objects.js'), f = new Fake(), c = connect(f), H = K.makeHash, eq = X.same, err = async p => { try { await p; return ''; } catch (e) { return e.message; } };
    const make = (id, name, counts, stereo) => { const s = new K.KSample(H(id, 38), name); s.flags = stereo ? 1 : 0; counts.forEach((n, j) => { const h = new K.SoundHeader(); h.sampleEnd = n - 1; h.sampleLoopStart = 10 + j; h.altSampleStart = 3; h.samplePeriod = 30000 + j; h.volumeAdjust = j; h.setRootKey(48 + 12 * j); h.data = Uint8Array.from({ length: 2 * n }, (_, i) => i * 7919 + j * 31 >> 3 & 255); s.headers.push(h); }); return K.parseKRZ(K.writeKRZ([s], 'krz')).objects.get(s.hash); };
    const send = (s, id, fn) => c.sendSample(id, s.name, O.soundOf(s), s.headers[0].samplePeriod, at => O.sampleBody(s, at), fn);
    const arrived = (s, id) => s.headers.every((h, i) => { const w = f.wave(id, i); return w.length === h.frames && w.every((v, j) => v === (h.data[2 * j] << 8 | h.data[2 * j + 1])); });
    const m = await c.memory(); ok('the K2000 tells its free memory', m.objects === 700 * 1024 && m.words === (395000 >> 10) * 1024, m);
    const mono = make(228, 'Lead Wave', [6003]), multi = make(229, 'Strings', [1003, 1003, 517, 517], true); let calls = 0;
    f.badAcks = 2; ok('a sample arrives, also after refused packets', await send(mono, 228, n => { calls = n; }) === true && arrived(mono, 228) && calls === 6003);
    const got = f.get(134, 228); ok('with its own name and headers', got.name === 'Lead Wave' && O.sameSample(mono, got.data) && (got.data[13] & 0x50) === 0x10);
    let lost = 0; ok('a stereo sample with 4 parts arrives, also after lost answers', await send(multi, 300, () => { if (++lost === 5 || lost === 30) f.dropNext = 1; }) && arrived(multi, 300) && O.sameSample(multi, f.get(134, 300).data));
    ok('two samples are not the same because of their size', !O.sameSample(mono, f.get(134, 300).data) && !O.sameSample(make(1, 'Lead Wave', [6002]), got.data));
    const before = f.log.length; ok('nothing goes to a number that is in use', /is "Strings"/.test(await err(send(mono, 300))) && /is "Strings"/.test(await err(c.sendObject(134, 300, 'x', [1]))) && !f.log.slice(before).some(l => /^(WRITE|SAMPLE)/.test(l)));
    ok('a dump to the K2000 can be stopped', await send(mono, 400, () => false) === false && f.log.at(-1) === 'SAMPLE cancel');
    f.ramNext = 0x400000 + 399000; ok('not enough sample memory is an error', /not enough free memory.*Sample 401 .*Delete it there/.test(await err(send(mono, 401)))); f.ramNext = 0x400000 + 300000;
    const level = sid => Array.from({ length: 128 }, (_, i) => ({ tuning: i * 7 - 300, vol: 0, sid: sid(i), ss: 1 })), km = new K.KKeymap(H(212, 37), 'Lead KM'); Object.assign(km, { method: 0x13, entrySizeField: 5, maps: [level(i => i < 60 ? 228 : 168), level(() => 229)], velo: [0, 0, 0, 1, 1, 1, 1, 1] });
    const moved = O.moveKeymap(km, new Map([[229, 300], [228, 228]])); ok('a keymap follows its samples', moved.dependants().map(K.hashID).join() === '168,228,300' && km.dependants().map(K.hashID).join() === '168,228,229');
    await c.sendObject(133, 212, 'Lead KM', moved.body(), b => O.sameKeymap(moved, b)); ok('and it arrives', eq(f.get(133, 212).data, moved.body()) && O.sameKeymap(moved, f.full(133, 212)) && !O.sameKeymap(km, f.full(133, 212)));
    const single = new K.KKeymap(H(213, 37), 'One'); Object.assign(single, { method: 1, entrySizeField: 1, sampleId: 229, maps: [level(() => 0)] }); ok('a keymap with one sample follows too', O.moveKeymap(single, new Map([[229, 300]])).sampleId === 300);
    await c.sendObject(113, 207, 'Hall', Array(44).fill(9)); ok('an effect arrives', eq(f.get(113, 207).data, Array(44).fill(9)));
    ok('the next free number of a type is found', await c.firstFree(212, 133) === 213 && await c.firstFree(207, 113, id => id % 100 < 10 && id !== 208) === 209);
    f.refuse = 5; ok('full memory is an error for objects', /memory of the K2000 is full/.test(await err(c.sendObject(113, 208, 'x', [1, 2])))); f.refuse = null;
    f.damage = true; ok('an object that comes back different is an error', /did not arrive complete/.test(await err(c.sendObject(113, 208, 'x', Array(44).fill(1)))));
  }

  // problems
  const bad = async (setup, text) => { const f = new Fake(); setup(f); const c = connect(f); c.follow(p.name, bytes); const r = await settled(c); return r[0] === 'stopped' && r[1].includes(text) ? null : r; };
  let r = await bad(f => { f.silent = true; }, 'does not answer'); ok('no answer is reported', !r, r);
  r = await bad(f => { f.refuse = 5; }, 'full'); ok('full memory is reported', !r, r);
  r = await bad(f => { f.damage = true; }, 'not the same'); ok('a program that comes back different stops the connection', !r, r);
  r = await bad(f => { for (let i = 200; i < 1000; i++) f.put(132, i, 'x', bytes); }, 'no free program number'); ok('no free number is reported', !r, r);

  { // a K2000 with the Orchestral and Contemporary ROMs: 600 to 999 are built in, 200 to 599 are free
    const roms = () => { const f = new Fake(); for (let i = 600; i < 1000; i++) for (const t of [132, 133]) f.put(t, i, 'ROM ' + i, bytes, false); return f; };
    const untouched = f => { for (let i = 600; i < 1000; i++) for (const t of [132, 133]) { const o = f.get(t, i); if (o.ram || o.name !== 'ROM ' + i || !X.same(o.data, bytes)) return false; } return true; };
    const f = roms(); f.put(132, 599, 'Mine', bytes); f.put(133, 599, 'Mine', bytes); f.put(133, 598, 'Mine too', bytes);
    let c = connect(f); c.follow(p.name, bytes); await settled(c);
    ok('with full ROM banks, the copy goes to a free number below 600', c.slot === 598 && c.last()[0] === 'ready' && X.same(f.full(132, 598), bytes), [c.slot, c.last()]);
    ok('and so does the copy of a keymap', await c.findKeymapSlot() === 597, c.keymapSlot);
    ok('built-in and own objects are untouched', untouched(f) && f.get(132, 599).name === 'Mine' && f.get(133, 599).name === 'Mine' && f.get(133, 598).name === 'Mine too');
    const sv = c.stored.pop(); c.stop(); f.log.length = 0; c = connect(f, { saved: sv }); c.follow(p.name, bytes); await settled(c);
    ok('the copy below 600 is found again at once', c.slot === 598 && !f.log.some(l => /^DIR 132 (?!598)/.test(l)), [c.slot, f.log]); c.stop();
    const g = roms(); for (let i = 200; i < 600; i++) g.put(132, i, 'Mine', bytes); g.objects.delete('132.750');
    c = connect(g); c.follow(p.name, bytes); await settled(c); ok('the last free number between built-in programs is used', c.slot === 750 && c.last()[0] === 'ready', [c.slot, c.last()]); c.stop();
  }
  console.log(fail ? fail + ' failed' : 'all live tests passed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
