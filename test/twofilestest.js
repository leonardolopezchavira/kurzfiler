// Test of two files side by side in the user interface. It needs playwright: node test/twofilestest.js [screenshot folder] [light]
const path = require('path'), fs = require('fs'), { chromium } = require('playwright');
const K = require('../app/krz-core.js'), P = require('../app/k2-program.js'), O = require('../app/k2-objects.js'), args = process.argv.slice(2);
const light = args.includes('light'), shots = args.find(a => a !== 'light');
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), a);

const km = P.LAYER_FIELDS.keymap[0], [LO, HI] = P.LAYER_FIELDS.range, FX = P.PROGRAM_FIELDS.effect[0], h = (id, t) => K.makeHash(id, t);
const sample = (id, name, root) => { const s = new K.KSample(h(id, 38), name), d = new K.SoundHeader(); d.setRootKey(root); d.sampleEnd = 21999; d.sampleLoopStart = 9000; d.data = Uint8Array.from({ length: 44000 }, (_, i) => (i * root) >> 3 & 255); s.headers.push(d); return s; };
const keymap = (id, name, sids) => O.pack(Object.assign(new K.KKeymap(h(id, 37), name), { method: 0x17, entrySizeField: 6, maps: [Array.from({ length: 128 }, (_, i) => ({ tuning: 0, vol: 0, sid: sids[Math.floor(i * sids.length / 128)], ss: 1 }))] }));
const program = (id, name, layers, effect) => { let p = P.newProgram(id, name); layers.forEach(([k, lo, hi], i) => { if (i) p = P.addLayer(p); p = P.set(P.set(P.set(p, i, km, k), i, LO, lo || 0), i, HI, hi || 127); }); return effect ? P.set(p, P.PROGRAM, FX, effect) : p; };
const library = [program(200, 'Night Glass', [[200], [201, 60, 108]], 48), program(201, 'Slow Choir', [[202]]), program(202, 'Tape Strings', [[203], [202, 48, 96]]), program(203, 'Deep Bass', [[204, 24, 59]]), program(204, 'Lost Keymap', [[777]]),
  keymap(200, 'Glass Keys', [200, 201]), keymap(201, 'Bell Keys', [201]), keymap(202, 'Choir Keys', [202]), keymap(203, 'Tape Keys', [203]), keymap(204, 'Bass Keys', [204]),
  sample(200, 'Glass Low', 48), sample(201, 'Glass High', 72), sample(202, 'Choir Ah', 60), sample(203, 'Tape Loop', 55), sample(204, 'Bass E1', 40), new K.KDefault(P.effectHash(48), 'Glass Hall', Uint8Array.from([1, 2, 3, 4]))];
const live = [program(200, 'Stage Piano', [[1]]), program(201, 'Warm Pad', [[200]]), keymap(200, 'Pad Keys', [200]), sample(200, 'Pad C4', 60)];
const file = (name, l) => ({ name, mimeType: '', buffer: Buffer.from(K.writeKRZ(l, 'krz')) });

(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1360, height: 830 }, deviceScaleFactor: shots ? 2 : 1, colorScheme: light ? 'light' : 'dark', acceptDownloads: true });
  const page = await ctx.newPage(); page.setDefaultTimeout(6000);
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const quiet = () => page.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; });
  const shot = async n => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); await page.evaluate(() => { document.querySelector('#menubar').style.display = 'none'; }); await quiet(); await page.screenshot({ path: path.join(shots, n + (light ? '-light' : '') + '.png') }); await page.evaluate(() => { document.querySelector('#menubar').style.display = ''; }); };
  const choose = async (click, f) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), click()]); await fc.setFiles(f); await page.waitForTimeout(150); };
  const list = i => page.evaluate(i => [...kf.docs[i].objects.values()].map(o => o.typeName + ' ' + o.id + ' ' + o.name).sort(), i);
  const pane = i => page.locator(i ? '#listpane2' : '#listpane'), row = (i, name) => pane(i).locator('tr[data-h]', { has: page.locator('td.name', { hasText: name }) }).first(), layer = (i, n) => pane(i).locator('tr[data-l]').nth(n);
  const active = () => page.evaluate(() => kf.docs.indexOf(kf.state)), dirty = () => page.evaluate(() => kf.docs.map(d => d.objects !== d.saved)), run = c => page.evaluate(x => { kf.run(x); }, c);
  const toasts = async () => (await page.locator('.toast').allTextContents()).join(' | ');
  const title = t => page.waitForFunction(x => document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === x, t), button = t => page.click(`#dlg-buttons button:text-is("${t}")`);
  /** drags with the mouse; stop: a function that is called before the button is up */
  const drag = async (a, b, stop) => {
    const p = await a.boundingBox(), q = await b.boundingBox();
    await page.mouse.move(p.x + 150, p.y + p.height / 2); await page.mouse.down(); await page.mouse.move(p.x + 170, p.y + p.height / 2 + 4, { steps: 3 });
    await page.mouse.move(q.x + q.width / 2, q.y + q.height / 2, { steps: 8 }); if (stop) await stop(); await page.mouse.up(); await page.waitForTimeout(80);
  };

  await page.goto('file://' + path.join(__dirname, '..', 'app', 'index.html'));
  await choose(() => page.click('#empty [data-cmd=open]'), file('Library.krz', library));
  ok('one file has the space for itself', await page.isHidden('#listpane2') && await page.isVisible('#inspector')); await shot('two-0-one');
  await page.click('#listpane [data-cmd=addSecond]');
  ok('a second list opens and is the active one', await page.isVisible('#listpane2') && await active() === 1 && await page.isHidden('#inspector')); await shot('two-1-empty');
  await choose(() => page.click('#empty2 [data-cmd=open]'), file('Live Set.krz', live));
  eq('the second file is on the right', [await page.textContent('#list-title'), await page.textContent('#list-title2'), await page.textContent('#st-file')], ['Library.krz', 'Live Set.krz', 'Live Set.krz']);
  eq('the first file is still there', (await list(0)).length, 16); ok('opening is not a change', !(await dirty()).includes(true));

  // objects
  await row(0, 'Night Glass').click(); ok('a click makes a file the active one', await active() === 0 && await page.textContent('#st-file') === 'Library.krz');
  await drag(row(0, 'Night Glass'), page.locator('#tablewrap2'), async () => { ok('the target is marked', await page.locator('#listpane2.drop-here').count() === 1); });
  eq('a program comes with its keymaps, samples and effect', (await list(1)), ['Effect 200 Glass Hall', 'Keymap 200 Pad Keys', 'Keymap 201 Glass Keys', 'Keymap 202 Bell Keys', 'Program 200 Stage Piano', 'Program 201 Warm Pad', 'Program 202 Night Glass', 'Sample 200 Pad C4', 'Sample 201 Glass Low', 'Sample 202 Glass High']);
  ok('the message tells it', /Copied 1 program, 2 keymaps, 2 samples and 1 effect to Live Set\.krz/.test(await toasts()), await toasts());
  eq('only the target has changes', await dirty(), [false, true]); ok('the target is the active file and shows the program', await active() === 1 && await row(1, 'Night Glass').evaluate(n => n.classList.contains('sel')));
  ok('no mark stays', await page.locator('.drop-here').count() === 0);
  await run('undo'); eq('undo removes all of it', [(await list(1)).length, await dirty()], [4, [false, false]]); await run('redo'); await page.waitForTimeout(50);
  await drag(row(0, 'Night Glass'), page.locator('#tablewrap2')); ok('the same program is not copied again', (await list(1)).length === 10 && /already in/.test(await toasts()), await toasts());

  await row(0, 'Slow Choir').click(); await row(0, 'Deep Bass').click({ modifiers: ['Shift'] });
  await drag(row(0, 'Tape Strings'), page.locator('#tablewrap2')); eq('more than one row can be dragged', (await list(1)).filter(x => /^Program/.test(x)).length, 6);
  await row(0, 'Slow Choir').click(); await row(0, 'Deep Bass').click({ modifiers: ['Shift'] }); await row(0, 'Tape Strings').click(); eq('a click selects only this row', await page.evaluate(() => kf.state.sel.size), 1);
  await quiet(); await row(0, 'Lost Keymap').click(); await page.click('#listpane [data-cmd=copyToOther]'); await page.waitForTimeout(80);
  ok('the button copies too, and a missing keymap is reported', (await list(1)).includes('Program 206 Lost Keymap') && /uses keymap 777, which is not in Library\.krz/.test(await toasts()), await toasts()); await run('undo');
  await drag(row(1, 'Stage Piano'), page.locator('#tablewrap')); ok('it goes in the other direction too', (await list(0)).includes('Program 205 Stage Piano') && await active() === 0); await run('undo'); eq('each file has its own undo', await dirty(), [false, true]);
  await drag(row(1, 'Stage Piano'), row(1, 'Warm Pad')); ok('a drag in one list does nothing', await page.evaluate(() => kf.docs[1].objects.size) === 19, await list(1));

  // layers
  await row(0, 'Night Glass').locator('.twist').click(); await row(1, 'Stage Piano').locator('.twist').click();
  eq('the layers of a program are shown', await pane(0).locator('tr[data-l] td.name').allTextContents(), ['Layer 1 · Glass Keys', 'Layer 2 · Bell Keys']);
  await drag(layer(0, 1), row(1, 'Stage Piano'), async () => { ok('the program is marked', await row(1, 'Stage Piano').evaluate(n => n.classList.contains('drop-here'))); if (shots) await page.screenshot({ path: path.join(shots, 'two-3-drag.png') }); });
  eq('a layer goes into the program', await pane(1).locator('tr[data-l] td.name').allTextContents(), ['Layer 1 · Grand Piano', 'Layer 2 · Bell Keys']);
  ok('its keymap was there already', await page.evaluate(() => kf.docs[1].objects.size) === 19 && /as layer 2/.test(await toasts()), await toasts()); await shot('two-2-layers');
  const p0 = await list(1); await drag(layer(1, 1), row(1, 'Stage Piano')); eq('not into its own program', await list(1), p0);
  await drag(layer(1, 1), row(1, 'Warm Pad')); eq('but into another program of the same file', await page.evaluate(() => kf.state.objects.get(KRZ.makeHash(201, 36)).numLayers()), 2);
  await row(1, 'Stage Piano').click(); await layer(0, 0).click(); await page.click('#listpane [data-cmd=copyToOther]'); await page.waitForTimeout(80); eq('the button copies a layer to the selected program', await pane(1).locator('tr[data-l] td.name').nth(2).textContent(), 'Layer 3 · Glass Keys');
  await row(0, 'Night Glass').click(); await page.keyboard.press('ArrowLeft'); eq('the arrow keys hide the layers', await pane(0).locator('tr[data-l]').count(), 0);

  // names, editor, search, filter
  await row(0, 'Deep Bass').click(); await page.keyboard.press('Enter'); await page.keyboard.type('Deeper Bass'); await row(1, 'Stage Piano').click();
  ok('a new name goes to its own file', (await list(0)).includes('Program 203 Deeper Bass') && await active() === 1, await list(0));
  await row(1, 'Night Glass').dblclick(); ok('the editor opens a program of the right file', await page.inputValue('#pe-name') === 'Night Glass' && await page.isHidden('#listpane2')); await page.keyboard.press('Escape');
  ok('and closes to the two files', await page.isVisible('#listpane2') && await page.isVisible('#listpane') && await active() === 1);
  await page.fill('#search2', 'glass'); ok('each list has its own search', await pane(1).locator('tr[data-h]').count() < 10 && await pane(0).locator('tr[data-h]').count() === 16); await page.fill('#search2', '');
  await page.click('[data-filter=program]'); eq('the type is for both files', [await pane(0).locator('tr[data-h]').count(), await pane(1).locator('tr[data-h]').count()], [5, 6]); await shot('two-4-programs');
  await run('undo'); await page.click('[data-filter=all]');

  // Merge asks before it replaces
  await page.evaluate(() => { localStorage.setItem('kf-settings', JSON.stringify({ fillMode: 'merge', fillStart: 200 })); }); await run('fillMode'); await page.check('input[value=merge]'); await button('OK');
  const before = await list(1); await row(0, 'Slow Choir').click(); await run('copyToOther'); await title('Replace objects?'); await button('Cancel'); await page.waitForTimeout(60); eq('Merge asks before it replaces objects', await list(1), before);
  await run('fillMode'); await page.check('input[value=fill]'); await button('OK'); await page.waitForTimeout(60); ok('back to Fill', /^Fill/.test(await page.textContent('#fillbox')), await page.textContent('#fillbox'));

  // save and close
  await row(1, 'Stage Piano').click(); const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await run('saveAs'); await title('Save As'); await page.check('input[value=krz]'); await button('Continue'); })()]);
  const saved = K.parseKRZ(new Uint8Array(fs.readFileSync(await dl.path()))); eq('the saved file has the objects of the right side', [...saved.objects.values()].map(o => o.typeName + ' ' + o.id + ' ' + o.name).sort(), await list(1)); eq('the other file still has its changes', await dirty(), [true, false]);
  await page.click('#listpane [data-cmd=closeFile]'); await title('Save changes?'); ok('to close a file with changes asks first', /Library\.krz/.test(await page.textContent('#dlg-body'))); await button('Cancel'); ok('cancel keeps it', await page.evaluate(() => kf.docs.length) === 2);
  await page.click('#listpane [data-cmd=closeFile]'); await title('Save changes?'); await button("Don't Save"); await page.waitForTimeout(80);
  ok('the other file gets the space', await page.isHidden('#listpane2') && await page.isVisible('#inspector') && await page.textContent('#st-file') === 'Live Set.krz' && await row(0, 'Night Glass').isVisible());
  await run('addSecond'); await drag(row(0, 'Warm Pad'), page.locator('#tablewrap2')); ok('objects can start a new file', (await list(1)).some(x => /Warm Pad/.test(x)) && await page.textContent('#st-file') === 'Untitled', await list(1));
  // closing the window asks for each file, and saves the right one
  await page.evaluate(() => { kf.activate(kf.docs[0]); }); await row(0, 'Stage Piano').click(); await run('delete'); await page.waitForTimeout(80); eq('both files have changes', await dirty(), [true, true]);
  for (const w of [1360, 960]) { await page.setViewportSize({ width: w, height: 700 }); const over = await page.evaluate(() => [...document.querySelectorAll('.list-head')].filter(n => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1).length); ok('the lists fit at ' + w + ' pixels', !over); await shot('two-5-' + w); }

  // as in the application: files have paths, and the window asks before it closes. A simulated K2000 is connected.
  const app = await ctx.newPage(); app.setDefaultTimeout(6000); app.on('pageerror', e => errors.push(String(e)));
  await app.addInitScript({ path: path.join(__dirname, 'fake-k2000.js') });
  await app.addInitScript(() => {
    const on = {}, port = (id, more) => Object.assign({ id, name: 'UM-ONE', state: 'connected', open: async () => { } }, more), input = port('i1', { onmidimessage: null }), access = new EventTarget();
    window.k2000 = new FakeK2000(b => input.onmidimessage && input.onmidimessage({ data: b }), 0); access.inputs = new Map([['i1', input]]); access.outputs = new Map([['o1', port('o1', { send: b => k2000.receive(b) })]]); navigator.requestMIDIAccess = async () => access;
    window.test = { on, disk: {}, next: null, reply: null, dirty: null }; const T = window.test;
    window.kfNative = { openDialog: async () => [T.next], readFile: async p => T.disk[p], saveDialog: async () => T.next, writeFile: async (p, d) => { T.disk[p] = d; return true; }, setTitle: t => { T.dirty = t.dirty; }, updateMenu() { }, addRecent() { }, closeReply: r => { T.reply = r; }, pathForFile: () => null, audioEditor: async () => ({ path: null, name: "", found: [] }), onAudioEdited() { },
      onMenu: f => { on.menu = f; }, onOpenFiles: f => { on.open = f; }, onImportFiles() { }, onCloseRequest: f => { on.close = f; } };
  });
  await app.goto('file://' + path.join(__dirname, '..', 'app', 'index.html'));
  const wait = () => app.waitForTimeout(80), menu = async c => { await app.evaluate(x => { test.on.menu(x); }, c); await wait(); }, press = async t => { await app.click(`#dlg-buttons button:text-is("${t}")`); await wait(); }, box = () => app.evaluate(() => document.querySelector('#dlg').open ? document.querySelector('#dlg').textContent : '');
  const openPath = async (p, l) => { await app.evaluate(([p, d]) => { test.next = { name: p.slice(1), path: p, data: new Uint8Array(d) }; }, [p, [...K.writeKRZ(l, 'krz')]]); await menu('open'); };
  const onDisk = p => app.evaluate(x => test.disk[x] && [...test.disk[x]], p), namesIn = b => [...K.parseKRZ(new Uint8Array(b)).objects.values()].map(o => o.name), del = async (i, n) => { await app.locator(i ? '#rows2 td.name' : '#rows td.name', { hasText: n }).first().click(); await menu('delete'); if (await box()) await press('Selection Only'); };
  await openPath('/a.krz', library); await menu('addSecond'); await openPath('/A.KRZ', library); ok('the same file cannot be open on both sides', /already open/.test(await box())); await press('OK');
  await openPath('/b.krz', live); await del(0, 'Deep Bass'); await del(1, 'Warm Pad'); ok('the window shows that there are changes', await app.evaluate(() => test.dirty));
  await app.evaluate(() => { test.next = '/a.krz'; }); await menu('saveAs'); await press('Continue'); ok('one side does not overwrite the file of the other', /open on the other side/.test(await box()) && !await onDisk('/a.krz')); await press('OK');
  await app.evaluate(() => { test.on.close(); }); await wait(); ok('to close the window asks for the active file', /b\.krz/.test(await box())); await press('Save');
  ok('and then for the other one', /a\.krz/.test(await box()) && await app.evaluate(() => test.reply) === null); await press('Save');
  const [a, b] = [await onDisk('/a.krz'), await onDisk('/b.krz')]; ok('each file is saved with its own objects', a && b && namesIn(a).includes('Slow Choir') && !namesIn(a).includes('Deep Bass') && namesIn(b).includes('Stage Piano') && !namesIn(b).includes('Warm Pad'), [a && namesIn(a), b && namesIn(b)]);
  ok('then the window closes', await app.evaluate(() => test.reply) === true);
  await del(0, 'Slow Choir'); await app.evaluate(() => { test.reply = null; test.on.close(); }); await wait(); await press('Cancel'); ok('cancel keeps the window', await app.evaluate(() => test.reply) === false); await menu('undo');
  // programs of the K2000 on one side
  await app.evaluate(() => { const p = K2P.set(K2P.newProgram(300, 'Synth One'), 0, K2P.LAYER_FIELDS.keymap[0], 300); k2000.put(132, 300, 'Synth One', K2X.programBytes(p)); k2000.put(133, 300, 'Synth Keys', [0, 0, 0, 0]); k2000.put(113, 1, 'Sweet Hall', [0, 0, 0, 0], false); });
  await menu('new'); await menu('openFromSynth'); await app.waitForFunction(() => document.querySelector('#ks-list option')); await app.selectOption('#ks-list', '300'); await press('Open'); await app.waitForSelector('#pe-name'); await app.keyboard.press('Escape'); await wait();
  const other = await app.evaluate(() => kf.docs.indexOf(kf.state)), save = () => app.textContent('#tb-save'); eq('a program of the K2000 goes back there', await save(), 'Save to K2000…');
  await app.click(other ? '#tablewrap' : '#tablewrap2', { position: { x: 100, y: 60 } }); eq('the other side stays a file', await save(), 'Save to File');
  await app.evaluate(i => { kf.activate(kf.docs[i]); }, other); eq('and the K2000 programs are still known', [await save(), await app.evaluate(() => kf.live.isInSynth([...kf.state.objects.values()][0]))], ['Save to K2000…', true]);
  await app.locator(other ? '#rows2 tr' : '#rows tr').first().click(); await menu('copyToOther'); ok('a keymap that is only in the K2000 is reported', /only in the K2000/.test((await app.locator('.toast.err').allTextContents()).join()));
  ok('no errors in the console', !errors.length, errors);
  await browser.close(); console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
