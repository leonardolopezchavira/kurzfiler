// Test of the K2000 connection in the user interface, with a simulated K2000. It needs playwright: node test/livepaneltest.js [screenshot folder]
const path = require('path'), fs = require('fs'), { chromium } = require('playwright');
const shots = process.argv[2];
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1200, height: 780 }, deviceScaleFactor: 2 });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-k2000.js') });
  await ctx.addInitScript(() => {
    const port = (id, name, more) => Object.assign({ id, name, state: 'connected', open: async () => { } }, more);
    const input = port('i1', 'UM-ONE', { onmidimessage: null }), access = new EventTarget();
    const k = window.k2000 = new FakeK2000(b => input.onmidimessage && input.onmidimessage({ data: b }), 3);
    k.put(133, 1, 'Grand Piano', [0, 0, 0, 0], false); k.put(133, 151, 'Sawtooth', [0, 0, 0, 0], false); k.put(113, 1, 'Sweet Hall', [0, 0, 0, 0], false);
    k.put(133, 200, 'Other Keymap', [0, 0, 0, 0]);
    access.inputs = new Map([['i0', port('i0', 'IAC Driver')], ['i1', input]]);
    access.outputs = new Map([['o0', port('o0', 'IAC Driver', { send() { throw new Error('wrong port'); } })], ['o1', port('o1', 'UM-ONE', { send: b => k.receive(b) })]]);
    window.midiAccess = access;
    navigator.requestMIDIAccess = async o => { if (!o || !o.sysex) throw new Error('sysex is missing'); return access; };
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(6000);
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.join(__dirname, '..', 'app', 'index.html'));
  const shot = async n => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.waitForTimeout(150); await page.screenshot({ path: path.join(shots, n + '.png') }); } };
  const ready = () => page.waitForSelector('#livebar[data-state=ready]', { timeout: 5000 });
  const inSync = async () => { await page.waitForTimeout(250); await ready(); return page.evaluate(() => { const o = k2000.get(132, 999), p = kf.state.objects.get(kf.editor.hash()); return !!o && K2X.same(k2000.full(132, 999), K2X.programBytes(p)) && o.name === p.name; }); };

  ok('the bar is hidden in the list', !(await page.isVisible('#livebar')));
  await page.click('.empty [data-cmd=newProgram]');
  ok('the bar is there in the editor', await page.isVisible('#livebar') && await page.isDisabled('#lv-hold'));
  await shot('live-0-off');
  await page.click('#lv-main'); await shot('live-1-first');
  ok('the first start explains and reminds of a backup', (await page.textContent('#dlg')).includes('save the memory'));
  await page.click('#dlg-buttons button:has-text("Cancel")'); await page.waitForTimeout(50);
  ok('Cancel sends nothing', await page.evaluate(() => k2000.log.length) === 0 && await page.textContent('#lv-main') === 'Hear on K2000');
  await page.click('#lv-main'); await page.click('#dlg-buttons .primary'); await ready();
  ok('the program is in the K2000 and selected', await inSync() && await page.evaluate(() => k2000.selected) === 999);
  await page.click('[data-tab=sound]');
  await page.locator('.pe-row:has(.pe-label:text-is("Fine")) .pe-val').first().fill('12'); await page.keyboard.press('Enter');
  ok('a typed value arrives', await inSync());
  const s = await page.locator('.pe-row:has(.pe-label:text-is("Transpose")) input[type=range]').boundingBox();
  await page.mouse.move(s.x + s.width / 2, s.y + 9); await page.mouse.down();
  for (let i = 1; i <= 30; i++) { await page.mouse.move(s.x + s.width / 2 + i * 2, s.y + 9); await page.waitForTimeout(4); }
  await page.mouse.up();
  ok('a slider arrives', await inSync());
  await page.keyboard.press('Control+z'); ok('undo arrives', await inSync());
  await page.click('[data-tab=dsp]'); await page.selectOption('#pe-alg', '5'); ok('another algorithm arrives', await inSync());
  await page.fill('#pe-name', 'Live Lead'); await page.keyboard.press('Enter'); ok('the name arrives', await inSync());
  ok('everything the program needs is there', !(await page.isVisible('#lv-why')));

  // notes
  await page.fill('#lv-note', 'E3'); await page.keyboard.press('Enter');
  await page.click('#lv-hold'); ok('a note can be held', JSON.stringify(await page.evaluate(() => k2000.notes)) === '[["on",52,0]]', await page.evaluate(() => k2000.notes));
  await shot('live-2-on');
  await page.click('#lv-hold'); ok('and stopped', JSON.stringify(await page.evaluate(() => k2000.notes.slice(-1))) === '[["off",52,0]]');
  await page.check('#lv-repeat'); await page.evaluate(() => { k2000.notes = []; });
  await page.click('[data-tab=sound]'); await page.locator('.pe-row:has(.pe-label:text-is("Fine")) .pe-val').first().fill('3'); await page.keyboard.press('Enter');
  await page.waitForTimeout(1400);
  ok('a change plays one short note', JSON.stringify(await page.evaluate(() => k2000.notes)) === '[["on",52,0],["off",52,0]]', await page.evaluate(() => k2000.notes));
  await page.uncheck('#lv-repeat');

  // objects that do not match
  await page.evaluate(() => { const m = new Map(kf.state.objects), km = new KRZ.KDefault(KRZ.makeHash(200, 37), 'My Keymap', new Uint8Array(4)); m.set(km.hash, km); kf.state.objects = m; });
  await page.locator('.pe-row:has(.pe-label:text-is("Keymap")) .pe-val').first().fill('200'); await page.keyboard.press('Enter');
  await page.waitForSelector('#lv-why'); await page.click('#lv-why');
  ok('a different keymap is explained', (await page.textContent('#dlg-body')).includes('Keymap 200 is "Other Keymap" in the K2000, but "My Keymap" in this file.'));
  await shot('live-3-missing');
  await page.evaluate(() => k2000.put(133, 200, 'My Keymap', [0, 0, 0, 0])); await page.click('#dlg-buttons .primary'); await page.waitForTimeout(150);
  ok('Check Again sees that it is loaded now', !(await page.isVisible('#lv-why')));

  // the file is loaded into another bank
  await page.evaluate(() => { k2000.objects.delete('133.200'); k2000.put(133, 300, 'My Keymap', [0, 0, 0, 0]); });
  await page.click('#lv-main'); await page.waitForTimeout(50); await page.click('#lv-main'); await page.waitForTimeout(300); await ready();
  const at = () => page.evaluate(() => { const d = k2000.full(132, 999); return d[48 + 128 + 12] * 256 + d[48 + 128 + 13]; });
  ok('a keymap in another bank is found by its name', await at() === 300 && (await page.textContent('#lv-text')).includes('bank 300') && !(await page.isVisible('#lv-why')), [await at(), await page.textContent('#lv-text')]);
  ok('the number in the file stays', await page.locator('.pe-row:has(.pe-label:text-is("Keymap")) .pe-val').first().inputValue() === '200');
  await page.locator('.pe-row:has(.pe-label:text-is("Fine")) .pe-val').first().fill('8'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  ok('and an edit keeps the bank', await at() === 300);
  await page.evaluate(() => { k2000.put(133, 200, 'My Keymap', [0, 0, 0, 0]); }); await page.click('#lv-main'); await page.waitForTimeout(50); await page.click('#lv-main'); await page.waitForTimeout(300); await ready();
  ok('its own number is preferred', await at() === 200);

  // an effect of the file, loaded into another bank
  await page.evaluate(() => {
    const h = K2P.effectHash(48);
    kf.state.objects.set(h, new KRZ.KDefault(h, 'My Effect', new Uint8Array(4))); k2000.put(113, 300, 'My Effect', [0, 0, 0, 0]);
  });
  await page.click('.pe-item[data-layer]:has-text("Program")');
  const fxRow = page.locator('.pe-pick.num:has(option:text-is("1 Sweet Hall"))');
  await fxRow.locator('.pe-val').fill('200'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); await ready();
  ok('an effect of the file is shown with its number and name', await fxRow.locator('.pe-val').inputValue() === '200' && await fxRow.locator('option:checked').textContent() === '200 My Effect');
  await page.waitForTimeout(300); await ready();
  const fxAt = () => page.evaluate(() => { const p = K2P.PROGRAM_FIELDS.effect[0]; return K2P.get(new KRZ.KProgram(KRZ.makeHash(999, 36), 'x', Uint8Array.from(k2000.full(132, 999))), K2P.PROGRAM, p); });
  ok('an effect in another bank is found by its name', await fxAt() === 58 && !(await page.isVisible('#lv-why')), await fxAt());
  await fxRow.locator('.pe-val').fill('1'); await page.keyboard.press('Enter'); await page.evaluate(() => { kf.state.objects.delete(K2P.effectHash(48)); });
  await page.click('.pe-item[data-layer="0"]'); await page.click('[data-tab=sound]');

  // the editor of the K2000
  await page.evaluate(() => { k2000.editing = 999; }); await page.locator('.pe-row:has(.pe-label:text-is("Fine")) .pe-val').first().fill('9'); await page.keyboard.press('Enter');
  await page.waitForSelector('#livebar[data-state=blocked]'); await shot('live-4-blocked');
  await page.evaluate(() => { k2000.editing = null; }); ok('goes on when the K2000 leaves its editor', await page.waitForSelector('#livebar[data-state=ready]', { timeout: 4000 }).then(inSync));
  // settings
  await page.click('#livebar [data-cmd=midiSettings]'); await page.click('.lv-log summary'); await shot('live-5-settings');
  ok('the settings show the port and the log', await page.inputValue('#lv-out') === 'UM-ONE' && (await page.inputValue('.lv-log textarea')).includes('WRITE 999'));
  await page.selectOption('#lv-ch', '3'); await page.click('#dlg-buttons .primary'); await page.waitForTimeout(300); await ready();
  await page.click('#lv-hold'); ok('another channel is used after a restart', await page.evaluate(() => k2000.notes.slice(-1)[0][2]) === 2 && (await page.textContent('#lv-text')).includes('999'), await page.textContent('#lv-text'));
  // unplugged, and closing the editor
  await page.evaluate(() => { const p = midiAccess.outputs.get('o1'); p.state = 'disconnected'; const e = new Event('statechange'); e.port = p; midiAccess.dispatchEvent(e); });
  ok('a disconnected interface is reported', await page.isVisible('#livebar[data-state=stopped]') && (await page.textContent('#lv-text')).includes('disconnected'));
  await page.click('#lv-main'); await page.waitForTimeout(100); await page.evaluate(() => { midiAccess.outputs.get('o1').state = 'connected'; });
  if (await page.isVisible('#dlg')) await page.keyboard.press('Escape');
  await page.click('#lv-main'); await page.waitForTimeout(200); await ready(); await page.click('#lv-hold');
  await page.click('[data-cmd=closeEditor]');
  ok('closing the editor stops the note, and the bar goes on in the list', (await page.textContent('#lv-text')).includes(': program 999 in the K2000') && await page.evaluate(() => k2000.notes.slice(-1)[0][0]) === 'off');
  await page.dblclick('#rows tr td.name'); ok('the connection goes on with the next program', await inSync());
  await page.click('#lv-main'); await page.waitForTimeout(50);
  ok('Stop leaves the copy in the K2000', (await page.textContent('#lv-text')).includes('still in the K2000 as program 999') && await page.evaluate(() => !!k2000.get(132, 999)));
  ok('no script errors', !errors.length, errors.slice(0, 4));
  await browser.close();
  console.log(fail ? fail + ' failed' : 'all live panel tests passed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
