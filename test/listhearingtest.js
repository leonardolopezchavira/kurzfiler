// Test of hearing programs from the list of objects, with a simulated K2000 and a simulated sound engine. It needs playwright: node test/listhearingtest.js [screenshot folder] [light]
const path = require('path'), fs = require('fs'), { chromium } = require('playwright'), { files } = require('./library-files.js');
const light = process.argv.includes('light'), shots = process.argv.slice(2).find(a => a !== 'light');
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), a);
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1360, height: 830 }, deviceScaleFactor: shots ? 2 : 1, colorScheme: light ? 'light' : 'dark' });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-k2000.js') });
  await ctx.addInitScript(() => {
    const port = (id, more) => Object.assign(new EventTarget(), { id, name: 'UM-ONE', state: 'connected', open: async () => { } }, more), input = port('i1', { onmidimessage: null }), access = new EventTarget();
    const k = window.k2000 = new FakeK2000(b => input.onmidimessage && input.onmidimessage({ data: b }), 0);
    k.put(133, 1, 'Grand Piano', [0, 0, 0, 0], false); k.put(113, 1, 'Sweet Hall', [0, 0, 0, 0], false);
    access.inputs = new Map([['i1', input]]); access.outputs = new Map([['o1', port('o1', { send: b => k.receive(b) })]]);
    navigator.requestMIDIAccess = async () => access;
    // the application with an engine that only writes down what it gets
    const none = () => { }, calls = window.calls = [];
    window.kfNative = { engineLoad: none, engineKeep: none, setTitle: none, updateMenu: s => { window.menu = s; }, addRecent: none, closeReply: none, onMenu: none, onOpenFiles: none, onImportFiles: none, onCloseRequest: none, onLibraryProgress: none, libraryScan: none, libraryLoad: async () => null, libraryLoadMarks: async () => ({}) };
    let e; Object.defineProperty(window, 'K2E', { get: () => e, set: x => { e = { ...x, create: () => ({
      needed: [], start: async () => ({ missing: [] }), load: async p => { calls.push(p.name.trim()); await new Promise(r => setTimeout(r, 30)); return []; }, send: d => calls.push(d[0] >> 4 === 9 ? 'on ' + d[1] : 'off ' + d[1]), up() { }, onFail() { }, gaps: () => 0, state: () => 0 }) }; } });
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(6000);
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.join(__dirname, '..', 'app', 'index.html'));
  const open = f => page.evaluate(([name, d]) => kf.openFiles([{ name, path: '/' + name, data: Uint8Array.from(d) }]), [path.basename(f), [...files[f]]]);
  const row = (n, list = '#listpane') => page.locator(`${list} tr[data-h]`, { has: page.locator(`td.name:text-is("${n}")`) }), wait = ms => page.waitForTimeout(ms);
  const ready = () => page.waitForSelector('#livebar[data-state=ready]'), calls = () => page.evaluate(() => calls.splice(0)), bar = () => page.isVisible('#livebar'), text = () => page.textContent('#lv-text');
  const shot = async n => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; }); await page.screenshot({ path: path.join(shots, n + (light ? '-light' : '') + '.png') }); } };

  await open('CD/PADS.KRZ'); await row('Glass Keys').click(); ok('a keymap has no button to hear it', !await page.isVisible('.insp-hear') && !await bar());
  await row('Warm Pad').click(); ok('a program has the buttons, and there is no bar yet', await page.isVisible('[data-cmd=hearListed]') && await page.isVisible('[data-cmd=hearListedSynth]') && !await bar());
  const y = s => page.locator(s).first().evaluate(e => e.getBoundingClientRect().top); ok('they are above Edit Program', await y('[data-cmd=hearListed]') < await y('.inspector [data-cmd=editProgram]')); await shot('list-0-off');

  // with the sound engine
  await page.click('[data-cmd=hearListed]'); await ready(); await wait(1000); eq('the program plays one note', await calls(), ['Warm Pad', 'on 60', 'off 60']);
  ok('the bar says what plays, and the editor is closed', /^Playing Warm Pad on this/.test(await text()) && !await page.evaluate(() => kf.editor.isOpen()), await text()); await shot('list-1-on');
  await page.click('[data-cmd=hearListed]'); await wait(1000); eq('a second click plays it again', (await calls()).filter(x => x !== 'Warm Pad'), ['on 60', 'off 60']);
  await row('Glass Pad').click(); await wait(1200); eq('the next selected program is loaded, without a sound', await calls(), ['Glass Pad']);
  await page.click('[data-cmd=hearListed]'); await wait(1000); eq('and its button plays it', (await calls()).filter(x => x !== 'Glass Pad'), ['on 60', 'off 60']);
  await page.locator('#tablewrap').focus(); for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown'); await wait(500); eq('fast arrow keys load only the last program', await calls(), ['Oboe Pad']);
  await row('Glass Keys').click(); await wait(400); ok('a selected keymap changes nothing', /Oboe Pad/.test(await text()) && !(await calls()).length);
  await page.check('#lv-repeat'); await row('Warm Pad').click(); await wait(1300); eq('with the option, a selected program plays a note', await calls(), ['Warm Pad', 'on 60', 'off 60']); await page.uncheck('#lv-repeat');
  await row('Glass Pad').click(); await wait(400); await row('Warm Pad').click(); await wait(400); await row('Glass Pad').click(); await wait(400); ok('a program that the button played before is silent when it is selected again', !(await calls()).some(x => /^on/.test(x))); await row('Warm Pad').click(); await wait(400); await calls();
  await page.click('#lv-here'); await row('Glass Pad').click(); await wait(400); ok('after Stop, the bar follows the selection and loads nothing', !(await calls()).length && /^Play Glass Pad on this/.test(await text()), await text());
  await page.click('#lv-here'); await ready(); await wait(1000); eq('the button of the bar plays it', await calls(), ['Glass Pad', 'on 60', 'off 60']);

  // to the editor and back
  await row('Glass Pad').dblclick(); await wait(400); ok('the editor continues with the program', /^Playing the program on this/.test(await text()), await text()); await page.click('#lv-hold');
  await page.keyboard.press('Escape'); await wait(400); ok('back in the list, the bar is there and the held note ended', /^Playing Glass Pad/.test(await text()) && /Hold/.test(await page.textContent('#lv-hold')) && (await calls()).pop() === 'off 60', await text());
  await page.evaluate(() => kf.run('library')); await wait(200); ok('the library starts without the bar', !await bar()); await page.keyboard.press('Escape'); await wait(300); ok('and the list gets it back, without a sound', await bar() && await page.isVisible('[data-cmd=hearListed]') && !(await calls()).some(x => /^on/.test(x)));
  await page.keyboard.press('Delete'); await wait(200); if (await page.evaluate(() => document.querySelector('#dlg').open)) await page.click('#dlg-buttons .btn:last-child'); await wait(300); ok('the bar goes away with a deleted program', !await bar()); await page.evaluate(() => kf.run('undo')); await wait(300); await row('Glass Pad').click(); await wait(400); ok('undo brings it back, without a sound', await bar() && !(await calls()).some(x => /^on/.test(x)));
  await page.click('#lv-here');
  await page.evaluate(() => { kf.state.saved = kf.state.objects; }); await open('CD/STRINGS/STR.K25'); ok('a new file starts without the bar', !await bar());
  await row('KDFX Strings').click(); ok('a program that a K2000 cannot play has no button', !await page.isVisible('.insp-hear'));

  // with the K2000
  const there = n => page.waitForFunction(n => { const o = k2000.get(132, 999); return o && o.name.trim() === n && document.querySelector('#livebar').dataset.state === 'ready'; }, n);
  await open('CD/PADS.KRZ'); await row('Warm Pad').click(); await page.click('[data-cmd=hearListedSynth]'); await page.click('#dlg-buttons .primary'); await there('Warm Pad'); await wait(1300);
  eq('the K2000 gets the program and plays a note', await page.evaluate(() => k2000.notes.splice(0).map(n => n.slice(0, 2))), [['on', 60], ['off', 60]]);
  await row('Glass Pad').click(); await there('Glass Pad'); await page.waitForSelector('#lv-why'); ok('a selected program with samples opens no window, but the bar tells what is missing', !await page.evaluate(() => document.querySelector('#dlg').open)); eq('and plays no note', await page.evaluate(() => k2000.notes), []);
  await page.click('[data-cmd=hearListedSynth]'); await page.waitForFunction(() => document.querySelector('#dlg').open && /Send Objects/.test(document.querySelector('#dlg-title').textContent)); ok('its button offers to send the samples', /Send Objects/.test(await page.textContent('#dlg-title'))); await page.click('#dlg-buttons .primary');
  await page.waitForFunction(() => !document.querySelector('#dlg').open && [...k2000.objects.keys()].includes('133.200'), null, { timeout: 30000 }); await there('Glass Pad'); await wait(500); ok('then nothing is missing', !await page.isVisible('#lv-why'), [await text(), await page.textContent('#lv-missing'), await page.evaluate(() => [...k2000.objects.keys()].join())]); await page.click('#lv-main');

  // two files side by side: there is no panel for the selected object, so the bar has the buttons
  await page.click('#listpane [data-cmd=addSecond]'); await open('COPY/PADS2.KRZ'); await calls(); ok('side by side, the bar waits for a program', !await bar());
  await row('Lost Pad', '#listpane2').click(); await wait(100); ok('a program on the right has the bar', await bar() && await page.isEnabled('#lv-here'), await text()); await page.click('#lv-here'); await ready(); await wait(1000); eq('it plays', await calls(), ['Lost Pad', 'on 60', 'off 60']); await shot('list-2-two');
  await row('Mono Pad').click(); await wait(500); eq('then a program on the left', (await calls()).slice(-1), ['Mono Pad']);
  eq('there are no errors', errors, []);
  await browser.close(); console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
