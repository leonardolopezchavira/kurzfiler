// Test of the library in the user interface, with the file functions of the Mac application. It needs playwright: node test/librarypaneltest.js [screenshot folder] [light] [folder=a folder with Kurzweil files]
const fs = require('fs'), os = require('os'), path = require('path'), { chromium } = require('playwright');
const S = require('../app/library-scan.js'), { files } = require('./library-files.js'), args = process.argv.slice(2);
const light = args.includes('light'), own = (args.find(a => a.startsWith('folder=')) || '').slice(7), shots = args.find(a => a !== 'light' && !a.startsWith('folder='));
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), a);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-library-')), saved = path.join(dir, '..', path.basename(dir) + '.json');
  for (const [f, d] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), d); }
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: shots ? 2 : 1, colorScheme: light ? 'light' : 'dark' });
  let choice = dir, shown = null, now = null, scans = 0;
  await ctx.exposeFunction('nodeLoad', () => now = S.load(saved));
  await ctx.exposeFunction('nodeChoose', () => choice);
  await ctx.exposeFunction('nodeScan', async f => { scans++; now = await S.scan(f, now); S.save(saved, now); return now; });
  await ctx.exposeFunction('nodeRead', p => ({ path: p, name: path.basename(p), data: fs.readFileSync(p).toString('base64') }));
  const markFile = saved + '.marks'; await ctx.exposeFunction('nodeLoadMarks', () => S.loadMarks(markFile)); await ctx.exposeFunction('nodeSaveMarks', m => S.saveMarks(markFile, m));
  await ctx.exposeFunction('nodeShow', p => { shown = p; });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-k2000.js') });
  await ctx.addInitScript(() => {
    const port = (id, more) => Object.assign({ id, name: 'UM-ONE', state: 'connected', open: async () => { } }, more), input = port('i1', { onmidimessage: null }), access = new EventTarget();
    const k = window.k2000 = new FakeK2000(b => input.onmidimessage && input.onmidimessage({ data: b }), 0);
    k.put(133, 1, 'Grand Piano', [0, 0, 0, 0], false); k.put(133, 9, 'Strings', [0, 0, 0, 0], false); k.put(113, 1, 'Sweet Hall', [0, 0, 0, 0], false);
    access.inputs = new Map([['i1', input]]); access.outputs = new Map([['o1', port('o1', { send: b => k.receive(b) })]]);
    navigator.requestMIDIAccess = async () => access;
  });
  await ctx.addInitScript(() => {
    const none = () => { };
    window.kfNative = { libraryLoad: () => nodeLoad(), libraryChoose: () => nodeChoose(), libraryScan: f => nodeScan(f), libraryLoadMarks: () => nodeLoadMarks(), librarySaveMarks: m => nodeSaveMarks(m), onLibraryProgress: none, showInFinder: p => nodeShow(p),
      readFile: async p => { const f = await nodeRead(p); return { ...f, data: Uint8Array.from(atob(f.data), c => c.charCodeAt(0)) }; },
      setTitle: none, updateMenu: none, addRecent: none, closeReply: none, onMenu: none, onOpenFiles: none, onImportFiles: none, onCloseRequest: none };
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(6000);
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async n => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); await page.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; }); await page.screenshot({ path: path.join(shots, n + (light ? '-light' : '') + '.png') }); };
  const rows = () => page.locator('.lib-table tr[data-row] td.name').allTextContents(), side = async () => page.evaluate(() => [...document.querySelectorAll('.lib-side li button')].map(b => b.querySelector('.t').textContent + ' ' + b.querySelector('.n').textContent));
  const toasts = async () => (await page.locator('.toast').allTextContents()).join(' | '), start = async () => { await page.goto('file://' + path.join(__dirname, '..', 'app', 'index.html')); await page.click('[data-cmd=library]'); };
  const row = n => page.locator('.lib-table tr[data-row]', { has: page.locator(`td.name:text-is("${n}")`) }).first();

  await start(); ok('the first time, it asks for a folder', await page.isVisible('.library .empty [data-lib=choose]') && await page.isDisabled('[data-lib=scan]')); await shot('library-0-empty');
  await page.click('.library .empty [data-lib=choose]'); await page.waitForSelector('.lib-table tr[data-row]');
  eq('the programs that play, without repeats', await rows(), ['-Air Pad-', 'Glass Pad', 'Lost Pad', 'Mono Pad', 'Slow Strings', 'Warm Pad', 'Warm Pad']);
  eq('the numbers on the left', await side(), ['Ready to play 7', 'Favorites 0', 'Built-in sounds 5', 'Has samples 2', 'Needs another ROM 1', 'Something missing 1', 'K2500 or K2600 1', 'CD 6', 'COPY 3', 'Not in a subfolder 1']);
  eq('each row has the height that the list expects', await page.evaluate(() => [...new Set([...document.querySelectorAll('.lib-table tr[data-row]')].map(r => r.getBoundingClientRect().height))]), [34]);
  ok('no commands for objects', await page.isHidden('#tb-save') && await page.isHidden('[data-cmd=new]') && await page.isHidden('#listpane'));

  // search and filters
  await page.fill('#lib-search', 'pad warm'); eq('search', [await rows(), await page.textContent('#lib-count')], [['Warm Pad', 'Warm Pad'], '2 of 7 programs']);
  await page.fill('#lib-search', ''); await page.click('[data-lib-need=opt]'); eq('programs that need another ROM', await rows(), ['Oboe Pad']);
  await row('Oboe Pad').click(); ok('the reason', /Orchestral ROM/.test(await page.textContent('.lib-why')));
  await page.click('[data-lib=roms]'); await page.check('#dlg input[value="9"]'); await page.click('#dlg-buttons .primary'); await page.waitForFunction(() => !document.querySelector('.lib-table tr[data-row]')); ok('the user has this ROM', true);
  await page.click('[data-lib-need=""]'); ok('then the program plays', (await rows()).includes('Oboe Pad'));
  await page.click('[data-lib=roms]'); await page.uncheck('#dlg input[value="9"]'); await page.click('#dlg-buttons .primary');
  await page.click('[data-lib-folder=COPY]'); eq('one folder', await rows(), ['Glass Pad', 'Lost Pad', 'Warm Pad']); await page.click('[data-lib-folder=COPY]');
  const folders = () => page.evaluate(() => [...document.querySelectorAll('.lib-side [data-lib-folder]')].map(b => (b.classList.contains('on') ? '* ' : '') + b.querySelector('.t').textContent + ' ' + b.querySelector('.n').textContent));
  const top = await folders(); await page.dblclick('[data-lib-folder=CD]'); eq('a double-click shows the subfolders', [await folders(), await page.textContent('[data-lib-up]')], [['* CD 6', 'STRINGS 1', 'Not in a subfolder 5'], '‹ All folders']); await shot('library-4-folder');
  eq('only the programs of the folder', (await rows()).length, 6);
  await page.click('[data-lib-folder="CD/STRINGS"]'); eq('a subfolder', await rows(), ['Slow Strings']); await page.click('[data-lib-folder="CD/STRINGS"]'); eq('a second click goes back to the folder', (await folders())[0], '* CD 6'); await page.waitForTimeout(600);
  await page.dblclick('[data-lib-folder="CD/STRINGS"]'); eq('a double-click on a folder without subfolders selects it', await folders(), ['CD 6', '* STRINGS 1', 'Not in a subfolder 5']);
  await page.click('[data-lib-folder="CD/"]'); eq('files that are not in a subfolder', (await rows()).length, 5); await page.click('[data-lib-up]'); eq('back to all folders', [await folders(), (await rows()).length], [top, 7]);
  await page.click('[data-lib-folder=CD] [data-lib-into]'); eq('the symbol shows the subfolders also', (await folders()).length, 3); await page.keyboard.press('ArrowLeft'); eq('left arrow key', await folders(), top);
  await page.focus('[data-lib-folder=CD]'); await page.keyboard.press('ArrowRight'); eq('right arrow key', (await folders())[0], '* CD 6'); await page.click('[data-lib-up]');
  await page.uncheck('#lib-repeats'); eq('with repeats', (await rows()).length, 9); await page.check('#lib-repeats');
  await page.uncheck('#lib-bad'); eq('with programs that do not play', (await rows()).length, 10); await page.check('#lib-bad');
  await page.click('[data-lib-sort=need]'); await page.click('[data-lib-sort=need]'); eq('sort', (await rows()).slice(0, 2), ['Glass Pad', 'Lost Pad']); await page.click('[data-lib-sort=name]');
  await page.click('[data-lib=errors]'); ok('files that were not read', /BROKEN\.KRZ/.test(await page.textContent('#dlg-body'))); await page.click('#dlg-buttons .primary');

  // open a program
  await row('Glass Pad').click(); eq('its files', await page.locator('.lib-file b').allTextContents(), ['PADS.KRZ', 'PADS2.KRZ']); await shot('library-1');
  await page.click('[data-lib=show]'); eq('show in Finder', shown, path.join(dir, 'CD/PADS.KRZ'));
  await page.click('.linklist a:text-is("Half Pad")'); eq('a program of the same file, also if it is hidden', await page.textContent('.lib-info .insp-title'), 'Half Pad');
  await page.focus('#lib-search'); await row('Glass Pad').click(); await page.keyboard.press('ArrowDown'); eq('arrow key', await page.textContent('.lib-info .insp-title'), 'Lost Pad'); await page.keyboard.press('ArrowUp');
  await page.locator('.lib-file').nth(1).click(); await page.waitForFunction(() => !kf.library.isOpen());
  const open = () => page.evaluate(() => [kf.state.name, [...kf.state.sel].map(h => kf.state.objects.get(h).id + ' ' + kf.state.objects.get(h).name), kf.library.isOpen()]);
  eq('opens a different copy, with the program selected', await open(), ['PADS2.KRZ', ['301 Glass Pad'], false]); ok('the list of objects is back', await page.isVisible('#listpane') && await page.isVisible('#tb-save'));
  await page.evaluate(() => { kf.run('duplicateProgram'); }); await page.click('[data-cmd=library]'); eq('the library stays as it was', await page.textContent('.lib-info .insp-title'), 'Glass Pad');
  const asks = () => page.waitForFunction(() => document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === 'Save changes?');
  await row('Slow Strings').dblclick(); await asks(); eq('asks to save changes', await page.textContent('#dlg-title'), 'Save changes?'); await page.click('#dlg-buttons button:text-is("Cancel")'); ok('Cancel goes back to the library', await page.evaluate(() => kf.library.isOpen() && kf.state.name === 'PADS2.KRZ'));
  await row('Slow Strings').dblclick(); await asks(); await page.click(`#dlg-buttons button:text-is("Don't Save")`); await page.waitForFunction(() => !kf.library.isOpen()); eq('a double-click opens', await open(), ['STR.K25', ['200 Slow Strings'], false]);
  await page.click('[data-cmd=library]'); await page.keyboard.press('Escape'); ok('Esc closes the library', !(await page.evaluate(() => kf.library.isOpen())));

  // favorites, tags and notes
  await page.click('[data-cmd=library]'); await row('Mono Pad').click(); await row('Slow Strings').locator('.lib-star').click(); ok('a star does not select or open the program', await page.evaluate(() => kf.library.isOpen()) && await page.textContent('.lib-info .insp-title') !== 'Slow Strings');
  await page.click('[data-lib-need=opt]'); await row('Oboe Pad').click(); await page.click('#lib-fav'); await page.click('[data-lib-need=""]');
  await page.click('[data-lib-only=""]'); eq('favorites, also one that does not play', [await rows(), (await side())[1]], [['Oboe Pad', 'Slow Strings'], 'Favorites 2']);
  await row('Oboe Pad').locator('.lib-star').click(); eq('not a favorite any more', await rows(), ['Slow Strings']); await page.click('[data-lib-need=""]');
  await row('Glass Pad').click(); await page.click('#lib-addtag'); await page.fill('#lib-tag', ' warm,  slow  intro '); await page.keyboard.press('Enter');
  const chips = () => page.locator('.lib-chip').evaluateAll(l => l.map(x => x.firstChild.textContent)); eq('two tags', await chips(), ['warm', 'slow intro']);
  await page.click('#lib-addtag'); await page.fill('#lib-tag', 'WARM'); await page.click('#lib-note'); eq('the same tag is not added again', await chips(), ['warm', 'slow intro']);
  await page.click('#lib-note'); await page.keyboard.type('Good for the start, key E'); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowUp'); ok('keys in the note are for the note', await page.evaluate(() => kf.library.isOpen()) && await page.textContent('.lib-info .insp-title') === 'Glass Pad');
  await row('Mono Pad').click(); await page.click('#lib-addtag'); await page.fill('#lib-tag', 'Warm'); await page.keyboard.press('Enter'); eq('a tag is written in one way', await chips(), ['warm']);
  await page.click('[data-lib-only=warm]'); eq('programs with a tag', await rows(), ['Glass Pad', 'Mono Pad']); await page.click('[data-lib-untag=warm]'); eq('remove a tag', await rows(), ['Glass Pad']); await page.click('[data-lib-only=warm]');
  await page.fill('#lib-search', 'key e start'); eq('search in notes', await rows(), ['Glass Pad']); await page.fill('#lib-search', ''); await row('Glass Pad').click(); await shot('library-5-marks');
  await start(); await row('Glass Pad').click(); eq('they are there after the next start', [await chips(), await page.inputValue('#lib-note'), (await side())[1]], [['warm', 'slow intro'], 'Good for the start, key E\n', 'Favorites 1']);

  // hear a program
  const ready = () => page.waitForSelector('#livebar[data-state=ready]'), playing = () => page.evaluate(() => { const o = k2000.get(132, 999); return o && o.name.trim(); });
  await row('Slow Strings').click(); ok('no bar before', !(await page.isVisible('#livebar'))); await page.click('#lib-hear'); await page.click('#dlg-buttons .primary'); await ready();
  eq('the K2000 has the program', [await playing(), /Slow Strings: program 999/.test(await page.textContent('#lv-text')), await page.evaluate(() => k2000.selected), await page.evaluate(() => kf.state.objects.size)], ['Slow Strings', true, 999, 0]);
  await row('Glass Pad').click(); await page.click('#lib-hear'); await page.waitForFunction(() => document.querySelector('#dlg').open && /Send Objects/.test(document.querySelector('#dlg-title').textContent)); ok('asks before it sends samples', /Glass Keys/.test(await page.textContent('#dlg-body')) && await playing() === 'Slow Strings');
  await page.click('#dlg-buttons .primary'); await page.waitForFunction(() => !document.querySelector('#dlg').open && k2000.get(132, 999).name.trim() === 'Glass Pad', null, { timeout: 30000 }); await ready(); ok('the keymap and the sample are there', await page.evaluate(() => k2000.get(133, 200).name.trim() === 'Glass Keys' && k2000.get(134, 200).name.trim() === 'Glass')); await shot('library-6-hear');
  await page.waitForTimeout(1300); await page.evaluate(() => { k2000.notes = []; }); await page.click('#lv-hold'); ok('a note', await page.evaluate(() => k2000.notes.length) === 1); await page.click('#lv-hold');
  await row('Warm Pad').click(); await page.click('#lib-hear'); await page.waitForFunction(() => k2000.get(132, 999).name.trim() === 'Warm Pad'); await row('Glass Pad').click(); await page.click('#lib-hear'); await page.waitForFunction(() => k2000.get(132, 999).name.trim() === 'Glass Pad'); eq('its objects are found again', await page.evaluate(() => [document.querySelector('#dlg').open, !!k2000.get(133, 201)]), [false, false]);
  // the arrow keys play the programs
  const quietNow = () => page.waitForTimeout(1300).then(() => page.evaluate(() => { k2000.notes = []; })); // the last note ends
  const heardNow = n => page.waitForFunction(n => k2000.get(132, 999).name.trim() === n && document.querySelector('#livebar').dataset.state === 'ready', n); await quietNow();
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(500); ok('a program with samples waits for the button', await playing() === 'Glass Pad' && await page.textContent('.lib-info .insp-title') === 'Lost Pad');
  await page.keyboard.press('ArrowDown'); await heardNow('Mono Pad'); await page.waitForTimeout(600); eq('an arrow key sends the program without a note', await page.evaluate(() => k2000.notes), []);
  await page.check('#lv-repeat'); await page.locator('#library tr.sel').focus().catch(() => { }); await row('Glass Pad').click(); await row('Mono Pad').click(); await page.waitForTimeout(500); await row('Slow Strings').click(); await heardNow('Slow Strings'); await quietNow(); await row('Mono Pad').click(); await heardNow('Mono Pad'); await page.waitForFunction(() => k2000.notes.length === 2); eq('or with a note, if the user selects this', await page.evaluate(() => k2000.notes.map(n => n[0] + n[1])), ['on60', 'off60']);
  const sentNow = await page.evaluate(() => k2000.log.length); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await heardNow('Warm Pad'); ok('a fast move sends only the last program', await page.evaluate(n => k2000.log.slice(n).filter(x => x === 'WRITE 132 999' || x === 'LOAD 132 999').length, sentNow) === 1);
  await quietNow(); await page.uncheck('#lv-repeat'); await row('Slow Strings').click(); await heardNow('Slow Strings'); await page.waitForTimeout(500); eq('the user can stop the notes', await page.evaluate(() => k2000.notes), []); await row('Glass Pad').click(); await page.waitForTimeout(400); await row('Slow Strings').click();
  await quietNow(); await page.click('#lib-hear'); await heardNow('Slow Strings'); await page.waitForFunction(() => k2000.notes.length === 2); await page.waitForTimeout(100); await page.click('#lib-hear'); await page.waitForFunction(() => k2000.notes.length === 4); ok('the button plays it again', !(await page.evaluate(() => document.querySelector('#dlg').open)));
  await page.evaluate(() => { for (const k of [...k2000.objects.keys()]) if (k === '133.9') k2000.objects.delete(k); }); await row('Mono Pad').click(); await heardNow('Mono Pad'); await row('Slow Strings').click(); await heardNow('Slow Strings'); ok('no window opens for a missing object while the user selects', await page.isVisible('#lv-why') && !(await page.evaluate(() => document.querySelector('#dlg').open)));
  await page.keyboard.press('Escape'); ok('the bar goes away with the library', !(await page.isVisible('#livebar'))); await page.click('[data-cmd=library]');

  // collect programs in a new file
  await row('Glass Pad').click(); await page.click('#lib-add'); await page.waitForFunction(() => /1 program\./.test(document.querySelector('.lib-info').textContent)); eq('the first program', [await page.textContent('#lib-add'), await page.evaluate(() => kf.library.isOpen())], ['Add to File', true]);
  await row('Lost Pad').click(); await page.click('#lib-add'); await page.waitForFunction(() => /2 programs\./.test(document.querySelector('.lib-info').textContent)); await page.click('#lib-add'); await page.waitForFunction(() => /already in the file/.test(document.querySelector('#toasts').textContent));
  await shot('library-7-add'); await page.keyboard.press('Escape');
  eq('the new file', await page.evaluate(() => [...kf.state.objects.values()].map(o => o.type + ' ' + o.name).sort()), ['36 Glass Pad', '36 Lost Pad', '37 Glass Keys', '37 Lost Keys', '38 Glass']);
  ok('it can be saved, and the changes can be undone', await page.isEnabled('#tb-save') && await page.evaluate(() => { kf.run('undo'); return kf.state.objects.size; }) === 3);
  await page.click('[data-cmd=library]'); await page.click('[data-lib-only=""]'); await row('Slow Strings').locator('.lib-star').click(); await page.click('[data-lib-need=""]');

  // later
  fs.copyFileSync(path.join(dir, 'Top.krz'), path.join(dir, 'New.krz')); fs.rmSync(path.join(dir, 'CD/STRINGS'), { recursive: true });
  scans = 0; await start(); await page.waitForFunction(() => /1 new or changed file, 1 file is not there any more/.test(document.querySelector('#toasts').textContent)); eq('the next start finds the changes', [scans, (await rows()).includes('Slow Strings')], [1, false]);
  fs.rmSync(path.join(dir, 'New.krz')); await row('Warm Pad').click(); await page.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; });
  fs.renameSync(dir, dir + '-away'); await page.click('[data-lib=scan]'); await page.waitForSelector('.toast.err'); ok('a folder that is not there: the list stays', (await rows()).length > 3 && /Connect its disk/.test(await toasts()));
  await row('Warm Pad').click(); await page.keyboard.press('Enter'); await page.waitForFunction(() => document.querySelector('#dlg').open); eq('a file that is not there', await page.textContent('#dlg-title'), 'Could not open the file'); await page.click('#dlg-buttons .primary');
  fs.rmSync(dir + '-away', { recursive: true });

  // many programs
  if (own) {
    choice = own; await page.click('[data-lib=choose]'); await page.waitForFunction(f => document.querySelector('#lib-folder').title === f, own); await page.fill('#lib-search', 'pad'); await page.locator('.lib-table tr[data-row]').nth(4).click(); await shot('library-2-own');
    console.log('       ' + (await side()).join(', '));
  }
  const big = { version: S.load(saved).version, folder: '/Users/me/Big', files: Array.from({ length: 1600 }, (_, f) => ({ path: 'F' + f % 9 + '/FILE' + f + '.KRZ', size: 1, time: 1, programs: Array.from({ length: 15 }, (_, i) => ({ name: 'Sound ' + (f * 15 + i), id: 200 + i, key: f * 15 + i, mode: 2, layers: 1, ram: 0, missing: 0, short: false })) })) };
  S.save(saved, big); now = null; await start(); await page.waitForFunction(() => /24,000 programs/.test(document.querySelector('#lib-count').textContent));
  ok('24,000 programs: only the rows on the screen are in the page', (await rows()).length < 70);
  const ms = await page.evaluate(() => { const f = document.querySelector('#lib-search'), t = performance.now(); f.value = '1234'; f.dispatchEvent(new Event('input')); return performance.now() - t; }); ok('a search is fast (' + Math.round(ms) + ' ms)', ms < 400);
  await page.fill('#lib-search', ''); await page.evaluate(() => { const w = document.querySelector('#lib-wrap'); w.scrollTop = w.scrollHeight; }); await page.waitForFunction(() => document.querySelector('.lib-table tbody').textContent.includes('Sound 9999')); ok('scrolls to the end', true);
  await page.setViewportSize({ width: 900, height: 520 }); ok('fits in the smallest window', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.toolbar').scrollWidth <= innerWidth), await page.evaluate(() => document.querySelector('.toolbar').scrollWidth)); await shot('library-3-small');

  fs.rmSync(saved, { force: true }); fs.rmSync(markFile, { force: true }); eq('no errors in the page', errors, []);
  await browser.close(); console.log(fail ? fail + ' FAILED' : 'all ok'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
