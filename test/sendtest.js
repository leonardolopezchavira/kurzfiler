// Test of sending the keymaps, samples and effect of a file to a simulated K2000. It needs playwright: node test/sendtest.js [screenshot folder] [file.krz program]
const path = require('path'), fs = require('fs'), { chromium } = require('playwright');
const K = require('../app/krz-core.js'), P = require('../app/k2-program.js'), shots = process.argv[2];
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
/** a file with program 201, keymaps 212 and 213, effect 207, and samples 228 (mono) and 229 (stereo) */
function example() {
  const sample = (id, name, sizes) => { const s = new K.KSample(K.makeHash(id, 38), name); s.flags = sizes.length > 1 ? 1 : 0; for (const n of sizes) { const h = new K.SoundHeader(); h.sampleEnd = n - 1; h.sampleLoopStart = 100; h.data = Uint8Array.from({ length: 2 * n }, (_, i) => i * 31 >> 2 & 255); s.headers.push(h); } return s; };
  const keymap = (id, name, sid) => { const k = new K.KKeymap(K.makeHash(id, 37), name); Object.assign(k, { method: 0x13, entrySizeField: 5, maps: [Array.from({ length: 128 }, (_, i) => ({ tuning: 0, vol: 0, sid: sid(i), ss: 1 }))] }); return k; };
  let p = P.addLayer(P.newProgram(201, 'Night Lead')); const km = P.LAYER_FIELDS.keymap[0];
  p = P.set(P.set(P.set(p, 0, km, 212), 1, km, 213), P.PROGRAM, P.PROGRAM_FIELDS.effect[0], 55);
  return Buffer.from(K.writeKRZ([p, keymap(212, 'Lead KM', i => i < 60 ? 228 : 168), keymap(213, 'Pad KM', () => 229), new K.KDefault(P.effectHash(55), 'Long Delay', Uint8Array.from({ length: 44 }, (_, i) => i)), sample(228, 'Lead Wave', [9000]), sample(229, 'Pad Wave', [2000, 2000])], 'krz'));
}
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1200, height: 780 }, deviceScaleFactor: 2 });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-k2000.js') });
  await ctx.addInitScript(() => {
    const port = (id, name, more) => Object.assign({ id, name, state: 'connected', open: async () => { } }, more);
    const input = port('i1', 'UM-ONE', { onmidimessage: null }), access = new EventTarget();
    window.reset = () => { window.k2000 = new FakeK2000(b => input.onmidimessage && input.onmidimessage({ data: b }), 0); k2000.put(134, 168, 'Silence', [0, 0, 0, 0], false); k2000.put(133, 1, 'Grand Piano', [0, 0, 0, 0], false); k2000.put(113, 1, 'Sweet Hall', [0, 0, 0, 0], false); };
    reset(); access.inputs = new Map([['i1', input]]); access.outputs = new Map([['o1', port('o1', 'UM-ONE', { send: b => k2000.receive(b) })]]);
    navigator.requestMIDIAccess = async () => access; localStorage.setItem('kf-midi', JSON.stringify({ accepted: true }));
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(15000);
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async n => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.waitForTimeout(150); await page.screenshot({ path: path.join(shots, n + '.png') }); } };
  const name = process.argv[4] || 'Night Lead', data = process.argv[3] ? fs.readFileSync(process.argv[3]) : example(), file = K.parseKRZ(new Uint8Array(data)).objects;
  const title = t => page.waitForFunction(x => document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === x, t), body = () => page.textContent('#dlg-body');
  const button = t => page.click(`#dlg-buttons button:text-is("${t}")`), ready = () => page.waitForSelector('#livebar[data-state=ready]', { timeout: 90000 }), log = w => page.evaluate(x => k2000.log.filter(l => l.startsWith(x)).length, w);
  const open = async () => {
    await page.goto('file://' + path.join(__dirname, '..', 'app', 'index.html'));
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.empty [data-cmd=open]')]); await fc.setFiles({ name: 'Test.krz', mimeType: '', buffer: data });
    await page.locator('#rows td.name', { hasText: name }).first().dblclick(); await page.waitForSelector('#pe-name');
  };
  /** follows program -> effect, keymaps -> samples in the K2000 and compares each with the file */
  const complete = async id => {
    const k = await page.evaluate(i => ({ prog: [...k2000.full(132, i)], objects: [...k2000.objects].map(([n, o]) => [n, o.name, [...o.data]]) }), id), at = new Map(k.objects.map(o => [o[0], o])), wrong = [];
    const X = require('../app/k2-sysex.js'), O = require('../app/k2-objects.js'), want = [...file.values()].find(o => o.type === 36 && o.name.trim() === name.trim()), got = new K.KProgram(want.hash, want.name, null); got.segs = X.fileSegments(Uint8Array.from(k.prog));
    const fx = P.PROGRAM_FIELDS.effect[0], wf = file.get(P.effectHash(P.get(want, P.PROGRAM, fx))), gf = at.get('113.' + P.effectID(P.get(got, P.PROGRAM, fx)));
    if (wf && !(gf && X.same(gf[2], wf.body()))) wrong.push('effect');
    for (let l = 0; l < want.numLayers(); l++) {
      const f = P.LAYER_FIELDS.keymap[0], a = file.get(K.makeHash(P.get(want, l, f), 37)), b = at.get('133.' + P.get(got, l, f)); if (!a) continue; if (!b) { wrong.push('keymap of layer ' + l); continue; }
      const kb = K.KKeymap.parse(1, '', Uint8Array.from(b[2])), ea = a.maps.flat(), eb = kb.maps.flat(), places = new Map(); if (ea.length !== eb.length) wrong.push('keymap size');
      ea.forEach((e, i) => { const x = a.entrySample(e).sid, y = kb.entrySample(eb[i]).sid; if (places.has(x) && places.get(x) !== y) wrong.push('entry'); places.set(x, y); });
      for (const [x, y] of places) {
        const s = file.get(K.makeHash(x, 38)), o = at.get('134.' + y); if (!s) { if (x !== y) wrong.push('built-in sample'); continue; }
        if (!o || o[1] !== s.name.trimEnd() || !O.sameSample(s, Uint8Array.from(o[2]))) { wrong.push('sample ' + x); continue; }
        for (let i = 0; i < s.headers.length; i++) { const w = await page.evaluate(([n, j]) => [...k2000.wave(n, j)], [y, i]), d = s.headers[i].data; if (w.length * 2 !== d.length || w.some((v, j) => v !== (d[2 * j] << 8 | d[2 * j + 1]))) wrong.push('sound of ' + x); }
      }
    }
    return wrong;
  };

  // an empty K2000
  await open(); await page.click('#lv-main'); await title('Send Objects to the K2000'); await shot('send-1-offer');
  const text = await body(); console.log('       ' + text.replace(/\s+/g, ' ').trim());
  if (!process.argv[3]) ok('the objects are listed, with the built-in sample left out', ['Keymap 212 Lead KM', 'Keymap 213 Pad KM', 'Sample 228 Lead Wave', 'Sample 229 Pad Wave', 'Effect 207 Long Delay'].every(x => text.includes(x)) && !text.includes('168'));
  ok('nothing was sent before the answer', await log('WRITE') === 0 && await log('SAMPLE') === 0);
  await button('Send'); await title('Sending to the K2000'); await page.waitForFunction(() => document.querySelector('#ks-bar').value > 0.05 || !document.querySelector('#dlg').open); await shot('send-2-progress');
  await ready(); let w = await complete(999); ok('the program, its keymaps, effect and samples are in the K2000', !w.length, w); ok('nothing is missing any more', !(await page.isVisible('#lv-why'))); await shot('send-3-done');
  const numbers = () => page.evaluate(() => [...k2000.objects].filter(([n, o]) => o.ram && !n.startsWith('132')).map(([n]) => n).sort().join());
  if (process.argv[3]) { console.log('       ' + await numbers()); await browser.close(); process.exit(fail ? 1 : 0); }
  ok('they have the numbers of the file, because those were free', await numbers() === '113.207,133.212,133.213,134.228,134.229', await numbers());
  const objects = async () => await log('WRITE 133') + await log('WRITE 134') + await log('WRITE 113'), writes = await objects(); await page.click('#lv-main'); await page.click('#lv-main'); await ready(); ok('they are not sent a second time', await objects() === writes);

  // the K2000 was switched off: the objects are still there, but the sample memory has other data
  await page.click('#lv-main'); await page.evaluate(() => { for (let i = 0; i < k2000.ram.length; i++) k2000.ram[i] = i * 40503 & 0xffff; k2000.ramNext = k2000.ramAt; });
  await page.click('#lv-main'); await title('Send Objects to the K2000'); ok('lost sound is noticed', (await body()).includes('Lead Wave') && !(await body()).includes('Long Delay')); await button('Send'); await ready();
  w = await complete(999); ok('and sent again to other numbers', !w.length && (await numbers()).includes('133.214,133.215'), [w, await numbers()]);

  // other objects have the numbers, and one sample is already there under another number
  await open(); await page.evaluate(() => { for (const [t, i] of [[133, 212], [134, 228], [134, 229], [113, 207], [113, 208], [113, 209]]) k2000.put(t, i, 'Mine', Array(44).fill(1)); });
  const mine = () => page.evaluate(() => [...k2000.objects.values()].filter(o => o.name === 'Mine' && o.data.every(b => b === 1)).length);
  await page.evaluate(b => { const h = [...b]; h[13] = h[13] & ~0x40; const v = new DataView(Uint8Array.from(h).buffer); for (const x of [20, 24, 28, 32]) v.setInt32(x, v.getInt32(x) + 0x400000); k2000.put(134, 512, 'Lead Wave', new Uint8Array(v.buffer)); }, [...file.get(K.makeHash(228, 38)).body()]);
  await page.evaluate(d => { for (let i = 0; i < d.length; i += 2) k2000.ram[i / 2] = d[i] << 8 | d[i + 1]; k2000.ramNext += 9000; }, [...file.get(K.makeHash(228, 38)).headers[0].data]);
  await page.click('#lv-main'); await title('Send Objects to the K2000'); ok('a sample that is already there is not sent', !(await body()).includes('Lead Wave') && (await body()).includes('Pad Wave')); await button('Send'); await ready();
  w = await complete(999); ok('with other numbers, all still belongs together', !w.length, w); ok('and the objects of the user are unchanged', await mine() === 6, await numbers());
  ok('the bar shows the program', (await page.textContent('#lv-text')).startsWith('Program 999')); await page.click('#lv-main');
  await page.reload(); await open(); // a new start of the application knows nothing about the numbers

  // Save to K2000 without the live connection
  await page.evaluate(() => { kf.run('saveToSynth'); }); await page.waitForSelector('#ks-id'); ok('Save to K2000 tells that objects are missing', (await body()).includes('can send them in the next step')); await shot('send-4-save'); await button('Save');
  await title('Send Objects to the K2000'); await button('Send'); await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => t.textContent === 'Saved as program 200 in the K2000'), null, { timeout: 60000 });
  w = await complete(200); ok('the saved program has everything', !w.length, w);

  // stopping, going on without them, and errors
  await open(); await page.evaluate(() => { k2000.delay = 15; }); await page.click('#lv-main'); await title('Send Objects to the K2000'); await button('Send'); await title('Sending to the K2000'); await page.waitForFunction(() => document.querySelector('#ks-bar').value > 0.02); await button('Cancel'); await title('You stopped the transfer');
  ok('stopping names the incomplete sample', (await body()).includes('Sample 228')); ok('and no keymap was sent', await log('WRITE 133') === 0); await button('Continue Without Them'); await page.evaluate(() => { k2000.delay = 0; }); await ready();
  ok('the program can be heard without them', await page.isVisible('#lv-why') && !!await page.evaluate(() => k2000.get(132, 999))); await page.click('#lv-why'); await shot('send-5-why'); await button('Send to K2000…'); await title('Send Objects to the K2000'); await button('Send'); await page.waitForFunction(() => document.querySelector('#lv-missing').hidden && !document.querySelector('#dlg').open, null, { timeout: 60000 }); await page.waitForTimeout(200);
  w = await complete(999); ok('they can be sent later', !w.length, w);
  await open(); await page.evaluate(() => { k2000.ramNext = k2000.ramAt + k2000.ram.length - 3000; }); await page.click('#lv-main'); await title('Send Objects to the K2000');
  ok('too little sample memory is told before anything is sent', (await body()).includes('has only') && await page.locator('#dlg-buttons button').count() === 2 && await log('SAMPLE') === 0); await shot('send-6-full'); await button('Cancel');
  await page.waitForTimeout(100); ok('Cancel stops', await page.textContent('#lv-main') === 'Hear on K2000' && await log('WRITE') === 0);
  await open(); await page.click('#lv-main'); await title('Send Objects to the K2000'); await page.evaluate(() => { k2000.refuse = 5; }); await button('Send'); await title('Could not send the objects'); ok('a refusal is reported', (await body()).includes('memory of the K2000 is full')); await button('OK');
  ok('no errors in the page', !errors.length, errors);
  await browser.close(); console.log(fail ? fail + ' failed' : 'all send tests passed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
