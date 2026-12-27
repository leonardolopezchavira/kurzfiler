// Test of "Open from K2000" and "Save to K2000" in the user interface, with a simulated K2000. It needs playwright: node test/synthtest.js [screenshot folder]
const path = require('path'), fs = require('fs'), { chromium } = require('playwright');
const K = require('../app/krz-core.js'), shots = process.argv[2];
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1200, height: 780 }, deviceScaleFactor: 2, acceptDownloads: true });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-k2000.js') });
  await ctx.addInitScript(() => {
    const port = (id, name, more) => Object.assign({ id, name, state: 'connected', open: async () => { } }, more);
    const input = port('i1', 'UM-ONE', { onmidimessage: null }), access = new EventTarget();
    window.k2000 = new FakeK2000(b => input.onmidimessage && input.onmidimessage({ data: b }), 2);
    access.inputs = new Map([['i1', input]]); access.outputs = new Map([['o1', port('o1', 'UM-ONE', { send: b => k2000.receive(b) })]]);
    window.midiAccess = access; navigator.requestMIDIAccess = async () => access;
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.join(__dirname, '..', 'app', 'index.html'));
  const shot = async n => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.waitForTimeout(150); await page.screenshot({ path: path.join(shots, n + '.png') }); } };
  const primary = '#dlg-buttons .primary', bytes = id => page.evaluate(i => { const o = k2000.get(132, i); return o ? [...k2000.full(132, i)] : null; }, id);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), log = w => page.evaluate(x => k2000.log.filter(l => l.startsWith(x)).length, w);
  const fine = async v => { await page.click('[data-tab=sound]'); await page.locator('.pe-row:has(.pe-label:text-is("Fine")) .pe-val').first().fill(String(v)); await page.keyboard.press('Enter'); };
  const listed = () => page.waitForFunction(() => /programs in 200 to 999/.test(document.querySelector('#ks-state').textContent));
  const saved = n => page.waitForFunction(x => [...document.querySelectorAll('.toast')].some(t => t.textContent === 'Saved as program ' + x + ' in the K2000'), n);
  await page.evaluate(() => {
    // keymap 300 plays sample 300 from the sample memory and the built-in sample 1
    const km = new KRZ.KKeymap(0, ''); Object.assign(km, { method: 3, entrySizeField: 3, maps: [Array.from({ length: 128 }, (_, i) => ({ tuning: 0, vol: 0, sid: i < 60 ? 300 : 1, ss: 1 }))] });
    k2000.put(133, 300, 'Glass KM', km.body()); k2000.put(133, 1, 'Grand Piano', km.body(), false); k2000.put(134, 1, 'Piano', [0, 0, 0, 0], false);
    const smp = new KRZ.KSample(0, ''), h = new KRZ.SoundHeader(), words = Uint16Array.from({ length: 2000 }, (_, i) => (i * 7919) & 0xfff7); h.sampleEnd = 1999; h.sampleLoopStart = 100; smp.headers = [h];
    const b = smp.body(), v = new DataView(b.buffer); b[13] &= ~0x40; for (const at of [20, 24, 28, 32]) v.setInt32(at, v.getInt32(at) + 0x500000); k2000.put(134, 300, 'Glass Wave', b); k2000.sounds.set('300.0', words);
    k2000.put(113, 300, 'Big Room', Array(44).fill(7));
    const P = K2P, mk = (id, name, layers, ram) => {
      let p = P.newProgram(id, name); for (let i = 1; i < layers; i++) p = P.addLayer(p);
      p = P.set(p, 0, P.LAYER_FIELDS.keymap[0], 300); p = P.set(p, P.PROGRAM, P.PROGRAM_FIELDS.effect[0], 58);
      k2000.put(132, id, name, K2X.programBytes(p), ram);
    };
    mk(150, 'Factory', 1, false); mk(200, 'Soft Strings', 2); mk(201, 'Wide <Pad> & Bell', 3); mk(304, '---<GLASS>===', 1); mk(305, 'Drum Kit', 12); mk(702, 'Lead', 1); mk(800, 'Rom Horn', 1, false);
  });
  const original = await bytes(304), o305 = await bytes(305);

  await shot('synth-0-start');
  await page.click('.empty [data-cmd=openFromSynth]'); await listed();
  ok('the list has the programs of 200 to 999', same(await page.$$eval('#ks-list option', l => l.map(o => o.value)), ['200', '201', '304', '305', '702', '800']) && (await page.textContent('#ks-list')).replace(/\u00a0/g, ' ').includes('Wide <Pad> & Bell'));
  await shot('synth-1-list');
  await page.fill('#ks-find', 'glass'); ok('the search finds a name', same(await page.$$eval('#ks-list option', l => l.map(o => o.value)), ['304']));
  await page.fill('#ks-find', '30'); ok('and a number', same(await page.$$eval('#ks-list option', l => l.map(o => o.value)), ['304', '305']));
  await page.selectOption('#ks-list', '304'); await page.click(primary); await page.waitForSelector('#pe-name');
  ok('the program opens in the editor', await page.inputValue('#pe-name') === '---<GLASS>===' && (await page.textContent('.pe-id')) === '304');
  ok('Save says that it goes to the K2000', await page.textContent('#tb-save') === 'Save to K2000…');
  ok('its keymap and effect have their names', (await page.textContent('#pe-layers')).includes('Glass KM') && (await page.textContent('#pe-layers')).includes('Big Room'), await page.textContent('#pe-layers'));
  ok('nothing was written', await log('WRITE') === 0 && await log('LOAD') === 0 && await page.evaluate(() => kf.state.objects === kf.state.saved));

  await fine(21); await page.click('#lv-main'); await page.click(primary); await page.waitForSelector('#livebar[data-state=ready]');
  await fine(22); await page.waitForTimeout(300);
  const live = await bytes(999); ok('edits are heard in a copy, and the original stays', live && !same(live, original) && same(await bytes(304), original) && !(await page.isVisible('#lv-why')));
  await page.click('.toolbar [data-cmd=save]'); await page.waitForSelector('input[name=ks-to]'); await shot('synth-2-save');
  ok('a new number is the first choice', await page.isChecked('input[value=new]') && await page.inputValue('#ks-id') === '306' && await page.locator('input[name=ks-to]').count() === 3);
  await page.fill('#ks-id', '304'); await page.waitForSelector('#ks-free.ks-error'); ok('the number of the original cannot be chosen as a new one', (await page.textContent('#ks-free')).includes('in use') && await page.isDisabled(primary));
  await page.fill('#ks-id', '702'); await page.waitForFunction(() => document.querySelector('#ks-free').textContent.includes('702 is in use')); ok('nor any other number in use', await page.isDisabled(primary)); await shot('synth-2-used');
  await page.check('input[value=file]'); await page.waitForTimeout(60); ok('the other choices stay possible', await page.isEnabled(primary)); await page.fill('#ks-id', '306'); await page.waitForFunction(() => document.querySelector('#ks-free').textContent === 'Program 306 is free.');
  await page.click(primary); await saved(306);
  ok('it is saved to the new number', same(await bytes(306), live) && same(await bytes(304), original) && await page.isVisible('#livebar[data-state=ready]'));
  ok('and there is nothing left to save', await page.evaluate(() => kf.state.objects === kf.state.saved));
  await fine(30); await page.waitForTimeout(300); ok('live editing goes on', same(await bytes(306), live) && !same(await bytes(999), live));
  await page.click('#lv-main'); await page.click('[data-cmd=closeEditor]');

  // several programs, and replacing one without the live connection
  await page.click('.toolbar [data-cmd=openFromSynth]'); await listed();
  ok('the live copy is marked', (await page.textContent('#ks-list option[value="999"]')).includes('copy made by KurzFiler'));
  await page.selectOption('#ks-list', ['305', '800']); await page.click(primary);
  ok('unsaved edits are not lost without a question', (await page.waitForSelector('#dlg-buttons button:has-text("Don\'t Save")')) && true); await page.click('#dlg-buttons button:has-text("Don\'t Save")');
  await page.waitForFunction(() => kf.state.objects.size === 2); await shot('synth-3-two');
  await page.dblclick('#rows tr:first-child td.name'); await fine(40);
  await page.click('.toolbar [data-cmd=save]'); await page.waitForSelector('input[value=replace]'); await page.check('input[value=replace]'); await page.click(primary); await saved(305);
  ok('a program with 12 layers is replaced', !same(await bytes(305), o305) && same(await bytes(305), await page.evaluate(() => [...K2X.programBytes(kf.state.objects.get(kf.editor.hash()))])));
  ok('it is selected on the K2000', await page.evaluate(() => k2000.selected) === 305);
  await page.keyboard.press('Control+z'); await page.click('.toolbar [data-cmd=save]'); await page.waitForSelector('input[value=replace]'); await page.check('input[value=replace]'); await page.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; }); await page.click(primary); await saved(305);
  ok('undo and replace brings the old version back', same(await bytes(305), o305));
  await page.evaluate(() => { k2000.get(132, 305).name = 'Renamed'; }); await page.click('.toolbar [data-cmd=save]'); await page.waitForSelector('input[value=replace]'); await page.check('input[value=replace]'); await page.click(primary);
  await page.waitForFunction(() => document.querySelector('#dlg-title').textContent === 'Not saved in the K2000'); ok('a program that changed there is not replaced', (await page.textContent('#dlg-body')).includes('not the one') && await page.evaluate(() => k2000.get(132, 305).name) === 'Renamed'); await page.click(primary);
  await page.click('.toolbar [data-cmd=save]'); await page.waitForSelector('input[value=file]'); await page.check('input[value=file]'); await page.click(primary); await page.waitForSelector('input[name=ks-from]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click(primary)]), f = K.parseKRZ(new Uint8Array(fs.readFileSync(await dl.path())));
  ok('it can be saved as a file', dl.suggestedFilename() === 'Drum Kit.krz' && f.objects.size === 4 && f.objects.get(K.makeHash(305, 36)).numLayers() === 12);
  await page.click('[data-cmd=closeEditor]'); await page.dblclick('#rows tr:nth-child(2) td.name'); await page.click('.toolbar [data-cmd=save]'); await page.waitForSelector('input[name=ks-to]');
  ok('a built-in program cannot be replaced', await page.locator('input[value=replace]').count() === 0); await page.click('#dlg-buttons button:has-text("Cancel")');

  // a file with everything that the program uses
  await page.evaluate(() => { kf.state.saved = kf.state.objects; }); await page.click('[data-cmd=closeEditor]'); await page.click('.toolbar [data-cmd=openFromSynth]'); await listed(); await page.selectOption('#ks-list', '304'); await page.click(primary); await page.waitForSelector('#pe-name');
  const toFile = async () => { await page.click('.toolbar [data-cmd=save]'); await page.waitForSelector('input[value=file]'); await page.check('input[value=file]'); await page.click(primary); }, title = t => page.waitForFunction(x => document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === x, t);
  const parsed = async d => K.parseKRZ(new Uint8Array(fs.readFileSync(await d.path()))).objects, kinds = o => [...o.values()].map(x => x.typeName + ' ' + x.id + ' ' + x.name).sort().join();
  const all = 'Effect 300 Big Room,Keymap 300 Glass KM,Program 304 ---<GLASS>===,Sample 300 Glass Wave', closed = () => page.waitForFunction(() => !document.querySelector('#dlg').open);
  await toFile(); await title('Where Are the Samples?'); await shot('synth-5-samples');
  ok('the samples that the file needs are listed', (await page.textContent('#dlg .ks-items')).includes('300 Glass Wave') && await page.isChecked('input[value=synth]'));
  const [d3] = await Promise.all([page.waitForEvent('download'), page.click(primary)]), g = await parsed(d3), wave = g.get(K.makeHash(300, 38));
  ok('the file has the keymap, the effect and the sample', kinds(g) === all, kinds(g)); ok('with its sound', wave.headers[0].needsLoad && wave.headers[0].data.length === 4000 && wave.headers[0].data[2] === 0x1e && wave.headers[0].data[3] === 0xe7, [...wave.headers[0].data.slice(0, 6)]);
  ok('the document still has only the program, and is saved', await page.evaluate(() => kf.state.objects.size === 1 && kf.state.objects === kf.state.saved));
  const again = async (choice, act) => { await toFile(); await title('Where Are the Samples?'); await page.check(`input[value=${choice}]`); return act(); };
  const choose = async p => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click(primary)]); await fc.setFiles(p); };
  const [d4] = await again('file', async () => Promise.all([page.waitForEvent('download'), choose({ name: 'Original.krz', mimeType: '', buffer: fs.readFileSync(await d3.path()) })])); ok('the sound can come from a file', kinds(await parsed(d4)) === all);
  await again('file', () => choose({ name: 'Wrong.krz', mimeType: '', buffer: Buffer.from(K.writeKRZ([[...g.values()].find(o => o.type === 36)], 'krz')) })); await page.waitForSelector('#dlg .ks-error');
  ok('a file without the sample is not accepted', (await page.textContent('#dlg .ks-error')).includes('Wrong.krz does not have this sample')); await page.check('input[value=none]');
  const [d5] = await Promise.all([page.waitForEvent('download'), page.click(primary)]); ok('it can be saved without the sample', kinds(await parsed(d5)) === 'Effect 300 Big Room,Keymap 300 Glass KM,Program 304 ---<GLASS>===');
  await page.evaluate(() => { k2000.delay = 40; }); await again('synth', () => page.click(primary)); await title('Reading Samples from the K2000'); await page.waitForFunction(() => document.querySelector('#ks-bar').value > 0.02); await shot('synth-6-progress'); await page.click('#dlg-buttons button'); await title('Where Are the Samples?');
  ok('reading can be stopped', (await page.textContent('#dlg .ks-error')).includes('You stopped') && await page.evaluate(() => k2000.log.at(-1)) === 'SAMPLE cancel'); await page.click('#dlg-buttons button:has-text("Cancel")'); await closed();
  await page.evaluate(() => { k2000.delay = 2; k2000.objects.delete('113.300'); }); await toFile(); await title('Where Are the Samples?'); await page.click(primary); await title('The file will not be complete');
  ok('a missing object is named before the file is saved', (await page.textContent('#dlg-body')).includes('Effect 300 is not in the K2000')); await shot('synth-7-incomplete'); await page.click('#dlg-buttons button:has-text("Cancel")'); await closed();
  await page.evaluate(() => { k2000.put(113, 300, 'Big Room', Array(44).fill(7)); }); await page.click('[data-cmd=closeEditor]'); await page.evaluate(() => { kf.run('saveAs'); }); await page.waitForSelector('input[name=fmt]'); await page.click(primary); await title('Where Are the Samples?');
  const [d6] = await Promise.all([page.waitForEvent('download'), page.click(primary)]); ok('Save As includes them too', kinds(await parsed(d6)) === all);
  await page.evaluate(() => { k2000.silent = true; }); await page.evaluate(() => { kf.run('saveAs'); }); await page.waitForSelector('input[name=fmt]'); await page.click(primary); await page.waitForTimeout(100);
  await page.waitForFunction(() => document.querySelector('#dlg-title').textContent === 'Could not read the related objects', null, { timeout: 15000 }); ok('no answer from the K2000 is reported before saving', await page.isVisible('#dlg-buttons button:has-text("Save Only the Program")')); await page.click(primary); await closed(); await page.evaluate(() => { k2000.silent = false; });
  await page.evaluate(() => { k2000.get(132, 305).name = 'Drum Kit'; });
  await page.click('.toolbar [data-cmd=openFromSynth]'); await listed(); await page.selectOption('#ks-list', ['305', '800']); await page.click(primary); await page.waitForFunction(() => kf.state.objects.size === 2); await page.dblclick('#rows tr:nth-child(1) td.name');

  // Save in the list, and before closing
  const dirty = () => page.evaluate(() => kf.state.objects !== kf.state.saved), edit = async (row, v) => { await page.dblclick(`#rows tr:nth-child(${row}) td.name`); await fine(v); await page.click('[data-cmd=closeEditor]'); };
  await page.evaluate(() => { k2000.get(132, 305).name = 'Drum Kit'; }); await page.click('[data-cmd=closeEditor]'); await edit(1, 5); await edit(2, 6); await page.keyboard.press('Control+s');
  await page.waitForSelector('#ks-id'); const first = await page.textContent('#dlg-body b'); await page.fill('#ks-id', '410'); await page.click(primary); await saved(410);
  await page.waitForSelector('#ks-id'); const second = await page.textContent('#dlg-body b'); await page.fill('#ks-id', '411'); await page.click(primary); await saved(411);
  await page.waitForFunction(() => kf.state.objects === kf.state.saved);
  ok('Save in the list asks for each changed program', first === 'Drum Kit' && second === 'Rom Horn' && !!(await bytes(410)) && !!(await bytes(411)));
  await page.keyboard.press('Control+s'); await page.waitForTimeout(100); ok('and for none if nothing changed', !(await page.isVisible('#dlg')));
  await edit(2, 7); await page.click('.toolbar [data-cmd=new]'); await page.click('#dlg-buttons button:has-text("Save")>>nth=1'); await page.waitForSelector('#ks-id'); await page.click('#dlg-buttons button:has-text("Cancel")'); await page.waitForTimeout(150);
  ok('Cancel there keeps the document', await dirty() && await page.evaluate(() => kf.state.objects.size) === 2);
  await page.evaluate(() => { k2000.refuse = 5; }); await page.keyboard.press('Control+s'); await page.waitForSelector('#ks-id'); await page.click(primary); await page.waitForSelector('#dlg-buttons button:has-text(".KRZ")');
  await page.click('#dlg-buttons button:has-text(".KRZ")'); await page.waitForSelector('input[name=ks-from]'); const [d2] = await Promise.all([page.waitForEvent('download'), page.click(primary)]); ok('a failed save can go to a file instead', d2.suggestedFilename() === 'Rom Horn.krz');
  await page.evaluate(() => { k2000.refuse = null; }); await page.waitForTimeout(100); await page.dblclick('#rows tr:nth-child(1) td.name');

  // the program was deleted on the K2000 after it was read
  await page.evaluate(() => k2000.objects.delete('132.305')); await page.waitForTimeout(50);
  await page.evaluate(() => { for (const n of [410]) k2000.objects.delete('132.' + n); }); await page.click('.toolbar [data-cmd=save]'); await page.waitForSelector('#ks-id');
  ok('a program that was deleted there is not called unchanged, and cannot be replaced', await page.inputValue('#ks-id') === '410' && (await page.textContent('#dlg-body')).includes('Program 410, where this program was, is not in the K2000 any more') && await page.locator('input[value=replace]').count() === 0, await page.textContent('#dlg-body')); await page.click('#dlg-buttons button:has-text("Cancel")');

  // the copy of KurzFiler, opened as a program of its own
  await page.click('[data-cmd=closeEditor]'); await page.click('.toolbar [data-cmd=openFromSynth]'); await listed(); await page.selectOption('#ks-list', '999'); await page.click(primary); await page.waitForSelector('#pe-name');
  const c999 = await bytes(999); await page.click('#lv-main'); await page.waitForSelector('#livebar[data-state=ready]'); await fine(11); await page.waitForTimeout(300);
  ok('it is not used as the live copy then', same(await bytes(999), c999) && !!(await bytes(998)));
  await page.click('#lv-main'); await page.click('[data-cmd=closeEditor]');

  // problems
  await page.evaluate(() => { k2000.silent = true; kf.state.saved = kf.state.objects; }); await page.click('.toolbar [data-cmd=openFromSynth]'); await page.waitForTimeout(300); await page.click('#dlg-buttons button:has-text("Cancel")'); await page.waitForTimeout(100);
  ok('Cancel stops the search', await page.isEnabled('.toolbar [data-cmd=openFromSynth]') && await page.evaluate(() => kf.state.objects.size) === 1);
  await page.click('.toolbar [data-cmd=new]'); await page.click('.empty [data-cmd=newProgram]'); await page.click('.toolbar [data-cmd=save]'); await page.waitForSelector('input[name=fmt]');
  ok('Save of another document makes a file, as before', (await page.textContent('#dlg-title')) === 'Save As'); await page.click('#dlg-buttons button:has-text("Cancel")'); await page.click('[data-cmd=closeEditor]');
  await page.setViewportSize({ width: 820, height: 520 }); ok('the toolbar fits in the smallest window', await page.evaluate(() => { const t = document.querySelector('.toolbar'); return t.scrollWidth <= t.clientWidth; }), await page.evaluate(() => document.querySelector('.toolbar').scrollWidth)); await shot('synth-4-small');
  ok('no script errors', !errors.length, errors.slice(0, 4));
  await browser.close();
  console.log(fail ? fail + ' failed' : 'all synth tests passed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
