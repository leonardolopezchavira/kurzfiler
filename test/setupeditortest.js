// Test of the setup editor in the user interface, with a simulated K2000. It needs playwright: node test/setupeditortest.js [screenshot folder] [light] [files.krz…]
const path = require('path'), fs = require('fs'), { chromium } = require('playwright');
const K = require('../app/krz-core.js'), P = require('../app/k2-program.js'), U = require('../app/k2-setup.js'), O = require('../app/k2-objects.js'), args = process.argv.slice(2);
const files = args.filter(a => /\.(krz|k25|k26)$/i.test(a)), light = args.includes('light'), shots = args.find(a => a !== 'light' && !files.includes(a));
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** programs 201 to 204, one of them with a keymap and a sample of its own, and setup 200 with a split of two programs */
function example() {
  const h = new K.SoundHeader(); h.rootkey = 60; h.sampleEnd = 1999; h.sampleLoopStart = 100; h.data = Uint8Array.from({ length: 4000 }, (_, i) => (i * 31) >> 2 & 255);
  const s = new K.KSample(K.makeHash(228, 38), 'Glass'); s.headers.push(h);
  const k = O.pack(Object.assign(new K.KKeymap(K.makeHash(212, 37), 'Glass Keys'), { method: 0x17, entrySizeField: 6, maps: [Array.from({ length: 128 }, () => ({ tuning: 0, vol: 0, sid: 228, ss: 1 }))] }));
  const km = P.LAYER_FIELDS.keymap[0], prog = (id, name, n) => P.set(P.newProgram(id, name), 0, km, n);
  const split = U.setKeys(U.setKeys(U.newSetup(200, 'Bass & Glass', [201, 202]), 0, 24, 52), 1, 53, 108);
  return Buffer.from(K.writeKRZ([prog(201, 'Round Bass', 1), prog(202, 'Night Glass', 212), prog(203, 'Soft Lead', 1), prog(204, 'Wide Strings', 1), k, s, split], 'krz'));
}
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1360, height: 830 }, deviceScaleFactor: shots ? 2 : 1, colorScheme: light ? 'light' : 'dark', acceptDownloads: true });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-k2000.js') });
  await ctx.addInitScript(() => {
    const port = (id, name, more) => Object.assign({ id, name, state: 'connected', open: async () => { } }, more);
    const input = port('i1', 'UM-ONE', { onmidimessage: null }), access = new EventTarget();
    window.k2000 = new FakeK2000(b => input.onmidimessage && input.onmidimessage({ data: b }), 0);
    k2000.put(133, 1, 'Grand Piano', [0, 0, 0, 0], false); k2000.put(113, 1, 'Sweet Hall', [0, 0, 0, 0], false); k2000.put(135, 200, 'Yours', new Uint8Array(56));
    access.inputs = new Map([['i1', input]]); access.outputs = new Map([['o1', port('o1', 'UM-ONE', { send: b => k2000.receive(b) })]]);
    navigator.requestMIDIAccess = async () => access; localStorage.setItem('kf-midi', JSON.stringify({ accepted: true }));
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async n => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); await page.waitForFunction(() => !document.querySelector('.toast')).catch(() => { }); await page.screenshot({ path: path.join(shots, n + (light ? '-light' : '') + '.png') }); };
  const open = async (name, data) => { await page.goto('file://' + path.join(__dirname, '..', 'app', 'index.html')); const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.empty [data-cmd=open]')]); await fc.setFiles({ name, mimeType: '', buffer: data }); await page.waitForSelector('#rows td.name'); };
  const row = n => page.locator('#rows td.name', { hasText: n }).first(), doing = n => page.click(`#setupeditor [data-do=${n}]`), undo = () => page.evaluate(() => kf.run('undo'));
  const set = async (id, v) => { await page.fill('#ue-' + id, String(v)); await page.keyboard.press('Enter'); }, val = id => page.inputValue('#ue-' + id);
  const get = (id, z) => page.evaluate(([i, n]) => { const e = kf.setupEditor, s = kf.state.objects.get(e.hash()); return n.map(x => K2U.get(s, x, i)); }, [id, z === undefined ? [0, 1, 2] : [z]]);
  const zone = n => page.click(`#ue-zones [data-zone="${n - 1}"]`);
  const at = async (k, y) => { const b = await page.locator('#ue-map').boundingBox(); return [b.x + k * b.width / 128, b.y + y]; };
  const drag = async (a, b, y) => { await page.mouse.move(...await at(a, y)); await page.mouse.down(); await page.mouse.move(...await at((a + b) / 2, y)); await page.mouse.move(...await at(b, y)); await page.mouse.up(); };
  const dialog = t => page.waitForFunction(x => document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === x, t), button = t => page.click(`#dlg-buttons button:text-is("${t}")`);
  const toast = t => page.waitForFunction(x => [...document.querySelectorAll('.toast')].some(n => n.textContent.startsWith(x)), t);

  for (const f of files) {
    await open(path.basename(f), fs.readFileSync(f)); const bad = await page.evaluate(() => { const bad = []; for (const o of [...kf.state.objects.values()].filter(o => o instanceof KRZ.KSetup)) { kf.setupEditor.open(o.hash); if (!kf.setupEditor.isOpen() || document.querySelector('#ue-map').children.length < 128 || kf.state.objects !== kf.state.saved) bad.push(o.id); kf.setupEditor.close(); } return bad; });
    ok(path.basename(f) + ': all setups open, without a change', !bad.length, bad);
  }

  await open('Live Set.krz', example()); await row('Bass & Glass').click(); await shot('setup-0-list');
  ok('the list has setups', (await page.textContent('#typelist')).includes('Setups1') && /201 Round Bass.*C1 – E3.*202 Night Glass/s.test(await page.textContent('#inspector')), await page.textContent('#inspector'));
  await page.waitForTimeout(400); await row('Bass & Glass').dblclick(); await page.waitForSelector('#ue-map .chosen'); await shot('setup-1-open');
  ok('a double-click opens the setup', await val('name') === 'Bass & Glass' && await val('low') === 'C1' && await val('high') === 'E3' && await page.isVisible('.tb-setup') && !await page.isVisible('.tb-edit'));
  ok('opening is not a change', await page.evaluate(() => kf.state.objects === kf.state.saved));

  // keys
  await drag(53, 60, 28); ok('the edge of a zone can be dragged', same(await get('high'), [59, 108, 127]), await get('high')); await undo(); ok('one undo for one drag', same(await get('high'), [52, 108, 127]));
  await drag(53, 48, 86); ok('also the low edge of another zone, which is then selected', same(await get('low'), [24, 48, 0]) && await page.textContent('#ue-title') === 'Zone 2', await get('low')); await undo();
  await drag(30.5, 70.5, 190); ok('a drag across the keyboard sets the keys', same([await get('low', 1), await get('high', 1)], [[30], [70]]), [await get('low', 1), await get('high', 1)]); await undo();
  await set('low', 'c5'); ok('a key can be typed', same(await get('low', 1), [72])); await set('low', 'z'); ok('a wrong one is refused', same(await get('low', 1), [72]) && await val('low') === 'C5'); await set('high', 'C2'); ok('and also a high key below the low key', same(await get('high', 1), [108]));
  await doing('full'); ok('Full Keyboard', same([await get('low', 1), await get('high', 1)], [[0], [127]])); await undo(); await undo(); ok('undo goes back to the start', await page.evaluate(() => kf.state.objects === kf.state.saved || kf.state.undo.length === 0));

  // values
  await zone(3); ok('a zone that is off', await page.textContent('#ue-title') === 'Zone 3' && (await page.textContent('#ue-map')).includes('Zone 3 is off'));
  await page.selectOption('#ue-program-list', '203'); ok('a program turns it on', same(await get('mode'), [0, 0, 0]) && same(await get('program'), [201, 202, 203])); ok('no warning', !await page.isVisible('#ue-warning'));
  await page.selectOption('#ue-channel', '1'); ok('two programs on one channel give a warning', (await page.textContent('#ue-warning')).startsWith('Zones 1 and 3 have different programs on channel 1.')); await shot('setup-2-channel');
  await doing('channel'); ok('which has a solution', same(await get('channel'), [1, 2, 3]) && !await page.isVisible('#ue-warning'), await get('channel'));
  await set('program', 700); ok('a program that is not in the file', (await page.textContent('#ue-warning')).includes('Program 700 is not in this file') && await page.isDisabled('[data-do=edit]')); await undo();
  await set('program', 12); ok('a built-in program', (await page.textContent('#ue-zones')).includes('Suitcase E Pno') && !await page.isVisible('#ue-warning')); await undo(); await set('program', 2000); ok('a wrong number is refused', await val('program') === '203');
  await set('volume', 'off'); ok('volume off', same(await get('volume'), [127, 127, 0]) && await val('volume') === 'Off'); await set('volume', '96'); await set('transpose', '-12'); ok('and other values', same([await get('volume', 2), await get('transpose', 2)], [[96], [-12]]) && await val('transpose') === '-12ST');
  await page.focus('#ue-transpose'); await page.keyboard.press('Shift+ArrowUp'); ok('Shift and an arrow key transpose an octave', same(await get('transpose', 2), [0]));
  await page.selectOption('#ue-modWheel', '11'); ok('a controller', same(await get('modWheel'), [1, 1, 11])); await page.locator('#ue-pitchBend + i').click(); ok('a switch', same(await get('pitchBend'), [1, 1, 0]));
  await set('mix', 65); await page.selectOption('#ue-effect-list', '10'); ok('the effect is for all zones', same([await get('mix'), await get('effect')], [[65, 65, 65], [10, 10, 10]]));
  await page.selectOption('#ue-mode', '1'); ok('a zone for MIDI only', (await page.textContent('#ue-zones')).includes('MIDI Out: program 203')); await page.selectOption('#ue-mode', '0');
  await page.fill('#ue-volume', '5'); await page.keyboard.press('Escape'); ok('Esc drops what was typed', await val('volume') === '96' && await page.evaluate(() => kf.setupEditor.isOpen()));
  await set('low', 'C5'); await zone(1); await page.focus('#ue-map'); await page.keyboard.press('ArrowDown'); ok('the arrow keys select a zone', await page.textContent('#ue-title') === 'Zone 2'); await shot('setup-3-edited');

  // its programs
  await doing('edit'); await page.waitForSelector('#pe-name:visible'); ok('Edit Program opens the program', await page.inputValue('#pe-name') === 'Night Glass' && !await page.isVisible('#setupeditor') && await page.textContent('#pe-back') === '‹ Setup' && await page.isVisible('#livebar'));
  await page.fill('#pe-name', 'Clear Glass'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape'); await page.waitForSelector('#ue-map .chosen'); ok('Esc goes back to the setup, with the new name', await page.isVisible('#setupeditor') && !await page.isVisible('#editor') && (await page.textContent('#ue-map')).includes('Clear Glass') && await page.locator('#livebar').isHidden());

  // to the K2000
  const save = () => page.evaluate(() => { kf.run('saveToSynth'); }), inSynth = (type, id) => page.evaluate(([t, i]) => { const o = k2000.get(t, i); return o && { name: o.name.trim(), data: [...o.data] }; }, [type, id]);
  await page.evaluate(() => { const p = kf.state.objects.get(KRZ.makeHash(201, 36)); k2000.put(132, 201, 'Someone', K2X.programBytes(p)); k2000.put(132, 350, p.name, K2X.programBytes(p)); k2000.put(113, 10, 'Real Room', [0, 0, 0, 0], false); });
  await save(); await dialog('Save Setup to K2000'); const text = await page.textContent('#dlg-body');
  ok('the programs that are not there are named', text.includes('202 Clear Glass') && text.includes('203 Soft Lead') && !text.includes('201 Round Bass'), text); ok('a free number is ready', await page.inputValue('#ks-id') === '201'); await page.waitForFunction(() => !document.querySelector('#dlg-buttons .primary').disabled); await shot('setup-4-save');
  await page.fill('#ks-id', '200'); await page.waitForFunction(() => /is in use: “Yours”/.test(document.querySelector('#ks-free').textContent)); ok('a number in use is refused', await page.isDisabled('#dlg-buttons .primary')); await page.fill('#ks-id', '205'); await page.waitForFunction(() => /205 is free/.test(document.querySelector('#ks-free').textContent) && !document.querySelector('#dlg-buttons .primary').disabled);
  await button('Save'); await dialog('Send Objects to the K2000'); ok('keymaps and samples too', /Keymap 212 Glass Keys.*Sample 228 Glass/s.test(await page.textContent('#dlg-body'))); await button('Send'); await toast('Saved as setup 205');
  const made = await inSynth(135, 205), s = new K.KSetup(K.makeHash(205, 39), made.name, Uint8Array.from(made.data)), ids = U.zones.map(z => U.get(s, z, 'program')), names = []; for (const i of ids) names.push((await inSynth(132, i)).name);
  ok('the setup plays its programs in the K2000', made.name === 'Bass & Glass' && same(names, ['Round Bass', 'Clear Glass', 'Soft Lead']) && ids[0] === 350, [ids, names]);
  const wrong = []; for (const id of ['low', 'high', 'channel', 'mode', 'volume', 'transpose', 'effect', 'mix', 'modWheel', 'pitchBend']) if (!same(await get(id), U.zones.map(z => U.get(s, z, id)))) wrong.push(id); ok('with all other values', !wrong.length && U.get(s, 0, 'mix') === 65, wrong);
  ok('the numbers in the file stay', same(await get('program'), [201, 202, 203])); ok('nothing was written over', (await inSynth(132, 201)).name === 'Someone' && (await inSynth(135, 200)).name === 'Yours');
  const programs = () => page.evaluate(() => [...k2000.objects.keys()].filter(k => k.startsWith('132.')).length), before = await programs();
  await set('mix', 20); await page.evaluate(() => k2000.mayReplace.add('135.205')); await save(); await dialog('Save Setup to K2000'); ok('the second time, it can replace its own setup', await page.isChecked('input[value=replace]') && !(await page.textContent('#dlg-body')).includes('does not have')); await shot('setup-5-replace'); await button('Save'); await page.waitForFunction(() => k2000.get(135, 205).data[3] === 20);
  await toast('Saved as setup 205'); ok('and its programs are not sent again', await programs() === before);
  await page.waitForFunction(() => !kf.live.busy()); await page.evaluate(() => { k2000.get(135, 205).data[3] = 77; }); await save(); await dialog('Save Setup to K2000'); await button('Save'); await dialog('Not saved in the K2000'); ok('a setup that changed there is not replaced', (await inSynth(135, 205)).data[3] === 77); await button('OK');
  await page.waitForFunction(() => !kf.live.busy()); await page.click('.tb-setup [data-cmd=closeEditor]'); ok('Back shows the list', await page.isVisible('#tablewrap') && !await page.isVisible('#setupeditor'));
  ok('the document is still a file', await page.textContent('#tb-save') === 'Save to File');

  // new setups
  await row('Round Bass').click(); await row('Wide Strings').click({ modifiers: ['Control'] }); await page.evaluate(() => kf.run('newSetup')); await page.waitForSelector('#ue-map .chosen');
  ok('a new setup has the selected programs', same(await get('program'), [201, 204, 0]) && await val('name') === 'New Setup' && await page.textContent('.ue-id') === '201', await get('program')); await page.fill('#ue-name', 'Layer'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  await page.evaluate(() => kf.run('duplicateSetup')); await toast('Setup 201 was copied to 202');
  const [d] = await Promise.all([page.waitForEvent('download'), (async () => { await page.evaluate(() => { kf.run('saveAs'); }); await dialog('Save As'); await button('Continue'); })()]), saved = K.parseKRZ(fs.readFileSync(await d.path())).objects;
  ok('the file has the setups', [200, 201, 202].every(i => saved.get(K.makeHash(i, 39)) instanceof K.KSetup) && U.get(saved.get(K.makeHash(200, 39)), 2, 'modWheel') === 11 && saved.get(K.makeHash(201, 39)).name === 'Layer');
  await row('Bass & Glass').click(); await page.evaluate(() => kf.run('delete')); await page.waitForFunction(() => !kf.state.objects.has(KRZ.makeHash(200, 39))); ok('a setup is deleted without its programs', await page.evaluate(() => kf.state.objects.has(KRZ.makeHash(202, 36))));

  // setups that are in the K2000
  await page.evaluate(() => {
    const put = (id, name, ids, ram) => { let s = K2U.newSetup(id, name, ids); if (id === 300) s = K2U.set(s, 0, 'effect', 58); k2000.put(135, id, name, s.data, ram); };
    const rom = K2X.programBytes(K2P.newProgram(1, 'x')); for (let i = 1; i <= 100; i++) k2000.put(132, i, 'Built In ' + i, rom, false);
    for (let i = 1; i <= 100; i++) put(i, 'Factory ' + i, [i], false);
    put(200, 'Yours', [1, 2]); k2000.objects.delete('135.205'); k2000.objects.delete('135.201'); put(300, 'My Split', [350, 5, 777]); k2000.put(113, 300, 'My Room', [1, 2, 3, 4]);
  });
  const list = async () => { await page.evaluate(() => { kf.run('openFromSynth'); }); await dialog('Open from K2000'); await page.check('input[value=setups]'); await page.waitForFunction(() => /setups:/.test(document.querySelector('#ks-state').textContent)); };
  await list(); ok('the K2000 shows its setups', await page.textContent('#ks-state') === '102 setups: 2 in the memory and 100 built in.' && !(await page.textContent('#ks-list')).includes('layer'), await page.textContent('#ks-state')); await page.click('#ks-all'); await shot('setup-6-from-k2000');
  const writes = () => page.evaluate(() => k2000.log.filter(l => /WRITE|LOAD/.test(l)).length), written = await writes(); await button('Open');
  await dialog('Save changes?').then(() => button("Don't Save")).catch(() => { }); await dialog('Some objects were not read'); ok('a program that is not there is told', (await page.textContent('#dlg-body')).includes('Program 777 is not in the K2000')); await button('OK');
  const kinds = await page.evaluate(() => { const n = {}; for (const o of kf.state.objects.values()) n[o.typeName] = (n[o.typeName] || 0) + 1; return n; });
  ok('all setups are open, with the programs and effects of the memory', kinds.Setup === 102 && kinds.Program === 1 && kinds.Effect === 1, kinds); ok('nothing was written to the K2000', await writes() === written); await shot('setup-7-backup');
  const [d2] = await Promise.all([page.waitForEvent('download'), (async () => { await page.click('#tb-save'); await dialog('Save As'); await button('Continue'); })()]), backup = K.parseKRZ(fs.readFileSync(await d2.path())).objects, there = await inSynth(135, 300);
  ok('the backup is a file for the K2000', d2.suggestedFilename() === 'From K2000.krz', d2.suggestedFilename()); ok('the backup has the same setups', [...backup.values()].filter(o => o instanceof K.KSetup).length === 102 && same([...backup.get(K.makeHash(300, 39)).data], there.data) && backup.get(K.makeHash(100, 39)).name === 'Factory 100' && backup.has(K.makeHash(350, 36)));
  await list(); await page.selectOption('#ks-list', '200'); await page.click('#dlg-buttons .primary'); await page.waitForSelector('#ue-map .chosen'); ok('one setup opens in the editor', await val('name') === 'Yours'); await page.waitForFunction(() => !kf.live.busy());
  await set('mix', 11); await page.evaluate(() => k2000.mayReplace.add('135.200')); await save(); await dialog('Save Setup to K2000'); ok('it can go back to its number', (await page.textContent('#dlg-body')).includes('The version that is in the K2000 now is lost')); await page.check('input[value=replace]'); await button('Save'); await toast('Saved as setup 200'); ok('with the change', (await inSynth(135, 200)).data[3] === 11, [await inSynth(135, 200), await get('mix')]);
  ok('no error in the console', !errors.length, errors);
  await browser.close(); console.log(fail ? fail + ' FAILED' : 'all setup editor tests passed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
