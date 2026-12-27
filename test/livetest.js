// Test of the K2000 messages and of the live connection, with a simulated K2000: node test/livetest.js
const X = require('../app/k2-sysex.js'), P = require('../app/k2-program.js'), Fake = require('./fake-k2000.js');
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

  // problems
  const bad = async (setup, text) => { const f = new Fake(); setup(f); const c = connect(f); c.follow(p.name, bytes); const r = await settled(c); return r[0] === 'stopped' && r[1].includes(text) ? null : r; };
  let r = await bad(f => { f.silent = true; }, 'does not answer'); ok('no answer is reported', !r, r);
  r = await bad(f => { f.refuse = 5; }, 'full'); ok('full memory is reported', !r, r);
  r = await bad(f => { f.damage = true; }, 'not the same'); ok('a program that comes back different stops the connection', !r, r);
  r = await bad(f => { for (let i = 900; i < 1000; i++) f.put(132, i, 'x', bytes); }, 'no free program number'); ok('no free number is reported', !r, r);
  console.log(fail ? fail + ' failed' : 'all live tests passed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
