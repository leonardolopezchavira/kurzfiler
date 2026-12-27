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
    k2000.put(133, 300, 'Glass KM', [0, 0, 0, 0]); k2000.put(113, 300, 'Big Room', [0, 0, 0, 0]);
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
  ok('its keymap and effect have their names', (await page.textContent('#pe-layers')).includes('Glass KM') && (await page.textContent('#pe-layers')).includes('Big Room'), await page.textContent('#pe-layers'));
  ok('nothing was written', await log('WRITE') === 0 && await log('LOAD') === 0 && await page.evaluate(() => kf.state.objects === kf.state.saved));

  await fine(21); await page.click('#lv-main'); await page.click(primary); await page.waitForSelector('#livebar[data-state=ready]');
  await fine(22); await page.waitForTimeout(300);
  const live = await bytes(999); ok('edits are heard in a copy, and the original stays', live && !same(live, original) && same(await bytes(304), original) && !(await page.isVisible('#lv-why')));
  await page.click('#lv-save'); await page.waitForSelector('input[name=ks-to]'); await shot('synth-2-save');
  ok('a new number is the first choice', await page.isChecked('input[value=new]') && await page.inputValue('#ks-id') === '306' && await page.locator('input[name=ks-to]').count() === 3);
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
  await page.click('#lv-save'); await page.waitForSelector('input[value=replace]'); await page.check('input[value=replace]'); await page.click(primary); await saved(305);
  ok('a program with 12 layers is replaced', !same(await bytes(305), o305) && same(await bytes(305), await page.evaluate(() => [...K2X.programBytes(kf.state.objects.get(kf.editor.hash()))])));
  ok('it is selected on the K2000', await page.evaluate(() => k2000.selected) === 305);
  await page.keyboard.press('Control+z'); await page.click('#lv-save'); await page.waitForSelector('input[value=replace]'); await page.check('input[value=replace]'); await page.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; }); await page.click(primary); await saved(305);
  ok('undo and replace brings the old version back', same(await bytes(305), o305));
  await page.evaluate(() => { k2000.get(132, 305).name = 'Renamed'; }); await page.click('#lv-save'); await page.waitForSelector('input[value=replace]'); await page.check('input[value=replace]'); await page.click(primary);
  await page.waitForFunction(() => document.querySelector('#dlg-title').textContent === 'Not saved in the K2000'); ok('a program that changed there is not replaced', (await page.textContent('#dlg-body')).includes('not the one') && await page.evaluate(() => k2000.get(132, 305).name) === 'Renamed'); await page.click(primary);
  await page.click('#lv-save'); await page.waitForSelector('input[value=file]'); await page.check('input[value=file]');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click(primary)]), f = K.parseKRZ(new Uint8Array(fs.readFileSync(await dl.path())));
  ok('it can be saved as a file', dl.suggestedFilename() === 'Drum Kit.krz' && f.objects.size === 1 && [...f.objects.values()][0].numLayers() === 12);
  await page.click('[data-cmd=closeEditor]'); await page.dblclick('#rows tr:nth-child(2) td.name'); await page.click('#lv-save'); await page.waitForSelector('input[name=ks-to]');
  ok('a built-in program cannot be replaced', await page.locator('input[value=replace]').count() === 0); await page.click('#dlg-buttons button:has-text("Cancel")');

  // the copy of KurzFiler, opened as a program of its own
  await page.click('[data-cmd=closeEditor]'); await page.click('.toolbar [data-cmd=openFromSynth]'); await listed(); await page.selectOption('#ks-list', '999'); await page.click(primary); await page.waitForSelector('#pe-name');
  const c999 = await bytes(999); await page.click('#lv-main'); await page.waitForSelector('#livebar[data-state=ready]'); await fine(11); await page.waitForTimeout(300);
  ok('it is not used as the live copy then', same(await bytes(999), c999) && !!(await bytes(998)));
  await page.click('#lv-main'); await page.click('[data-cmd=closeEditor]');

  // problems
  await page.evaluate(() => { k2000.silent = true; kf.state.saved = kf.state.objects; }); await page.click('.toolbar [data-cmd=openFromSynth]'); await page.waitForTimeout(300); await page.click('#dlg-buttons button:has-text("Cancel")'); await page.waitForTimeout(100);
  ok('Cancel stops the search', await page.isEnabled('.toolbar [data-cmd=openFromSynth]') && await page.evaluate(() => kf.state.objects.size) === 1);
  await page.setViewportSize({ width: 820, height: 520 }); ok('the toolbar fits in the smallest window', await page.evaluate(() => { const t = document.querySelector('.toolbar'); return t.scrollWidth <= t.clientWidth; }), await page.evaluate(() => document.querySelector('.toolbar').scrollWidth)); await shot('synth-4-small');
  ok('no script errors', !errors.length, errors.slice(0, 4));
  await browser.close();
  console.log(fail ? fail + ' failed' : 'all synth tests passed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
