// Test of the keymap editor in the user interface, with a simulated K2000. It needs playwright: node test/keymapeditortest.js [screenshot folder] [light] [files.krz…]
const path = require('path'), fs = require('fs'), { chromium } = require('playwright');
const K = require('../app/krz-core.js'), P = require('../app/k2-program.js'), M = require('../app/k2-keymap.js'), O = require('../app/k2-objects.js'), args = process.argv.slice(2);
const files = args.filter(a => /\.(krz|k25|k26)$/i.test(a)), light = args.includes('light'), shots = args.find(a => a !== 'light' && !files.includes(a));
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
/** a file with programs 201 and 202, which use keymap 212, and program 203 with the built-in keymap 1. Sample 228 has two root keys. */
function example() {
  const sample = (id, name, roots) => { const s = new K.KSample(K.makeHash(id, 38), name); for (const r of roots) { const h = new K.SoundHeader(); h.rootkey = r; h.sampleEnd = 1999; h.sampleLoopStart = 100; h.data = Uint8Array.from({ length: 4000 }, (_, i) => (i * 31 + r) >> 2 & 255); s.headers.push(h); } return s; };
  const maps = [Array.from({ length: 128 }, (_, i) => ({ tuning: 0, vol: 0, sid: i < 36 ? 168 : i < 60 ? 228 : 229, ss: 1 }))];
  const k = O.pack(Object.assign(new K.KKeymap(K.makeHash(212, 37), 'Glass Keys'), { method: 0x17, entrySizeField: 6, maps }));
  const km = P.LAYER_FIELDS.keymap[0], prog = (id, name, n) => P.set(P.newProgram(id, name), 0, km, n);
  return Buffer.from(K.writeKRZ([prog(201, 'Night Glass', 212), prog(202, 'Day Glass', 212), prog(203, 'Plain Piano', 1), k, sample(228, 'Glass Low', [48, 72]), sample(229, 'Glass High', [84])], 'krz'));
}
function wav() { const n = 2000, b = Buffer.alloc(44 + 2 * n); b.write('RIFF', 0); b.writeUInt32LE(36 + 2 * n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(2 * n, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(9000 * Math.sin(i / 16)), 44 + 2 * i); return b; }
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1360, height: 830 }, deviceScaleFactor: shots ? 2 : 1, colorScheme: light ? 'light' : 'dark', acceptDownloads: true });
  await ctx.addInitScript({ path: path.join(__dirname, 'fake-k2000.js') });
  await ctx.addInitScript(() => {
    const port = (id, name, more) => Object.assign({ id, name, state: 'connected', open: async () => { } }, more);
    const input = port('i1', 'UM-ONE', { onmidimessage: null }), access = new EventTarget();
    window.k2000 = new FakeK2000(b => input.onmidimessage && input.onmidimessage({ data: b }), 0);
    k2000.put(134, 168, 'Silence', [0, 0, 0, 0], false); k2000.put(133, 1, 'Grand Piano', [0, 0, 0, 0], false); k2000.put(113, 1, 'Sweet Hall', [0, 0, 0, 0], false);
    access.inputs = new Map([['i1', input]]); access.outputs = new Map([['o1', port('o1', 'UM-ONE', { send: b => k2000.receive(b) })]]);
    navigator.requestMIDIAccess = async () => access; localStorage.setItem('kf-midi', JSON.stringify({ accepted: true }));
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async n => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); await page.waitForFunction(() => !document.querySelector('.toast')).catch(() => { }); await page.screenshot({ path: path.join(shots, n + (light ? '-light' : '') + '.png') }); };
  const open = async (name, data) => { await page.goto('file://' + path.join(__dirname, '..', 'app', 'index.html')); const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.empty [data-cmd=open]')]); await fc.setFiles({ name, mimeType: '', buffer: data }); await page.waitForSelector('#rows td.name'); };
  const set = async (id, v) => { await page.fill('#ke-' + id, String(v)); await page.keyboard.press('Enter'); };
  const val = id => page.inputValue('#ke-' + id), key = n => K.parseNote(n) - 12;
  const zones = (r = 0) => page.evaluate(i => K2M.zones(K2M.ranges(kf.state.objects.get(kf.keymapEditor.hash()))[i].keys).map(z => [z.lo, z.hi, z.entry.sid, z.entry.ss, z.entry.tuning, z.entry.vol]), r);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** the mouse at a key of the graph */
  const at = async (k, y = 50) => { const b = await page.locator('#ke-map').boundingBox(); return [b.x + k * b.width / 128, b.y + y]; };
  const drag = async (a, b, y) => { await page.mouse.move(...await at(a, y)); await page.mouse.down(); await page.mouse.move(...await at((a + b) / 2, y)); await page.mouse.move(...await at(b, y)); await page.mouse.up(); };
  const click = async (k, y) => page.mouse.click(...await at(k, y)), doing = n => page.click(`[data-do=${n}]`);
  const undo = () => page.evaluate(() => kf.run('undo'));
  const dialog = t => page.waitForFunction(x => document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === x, t), button = t => page.click(`#dlg-buttons button:text-is("${t}")`);
  const row = n => page.locator('#rows td.name', { hasText: n }).first(), ready = () => page.waitForFunction(() => document.querySelector('#livebar').dataset.state === 'ready');
  const inSynth = id => page.evaluate(i => { const o = k2000.get(133, i); return o && [o.name, [...o.data]]; }, id);
  const zonesOf = o => o && M.zones(M.ranges(K.KKeymap.parse(1, '', Uint8Array.from(o[1])))[0].keys).map(z => [z.lo, z.hi, z.entry.sid, z.entry.ss, z.entry.tuning, z.entry.vol]);

  for (const f of files) {
    await open(path.basename(f), fs.readFileSync(f)); const ids = await page.evaluate(() => [...kf.state.objects.values()].filter(o => o instanceof KRZ.KKeymap).map(o => o.hash)); let bad = [];
    for (const h of ids) { const r = await page.evaluate(x => { kf.keymapEditor.open(x); const n = kf.keymapEditor.isOpen(), p = document.querySelector('#ke-map').children.length > 128; kf.keymapEditor.close(); return n && p && kf.state.objects === kf.state.saved; }, h); if (!r) bad.push(h); }
    ok(path.basename(f) + ': all ' + ids.length + ' keymaps open, without a change', !bad.length, bad); await page.evaluate(x => { kf.keymapEditor.open(x); }, ids[0]); await shot('file-' + path.basename(f).slice(0, 8));
  }

  await open('Test.krz', example()); await row('Glass Keys').click(); await shot('keymap-0-list');
  await page.waitForTimeout(400); await row('Glass Keys').dblclick(); await page.waitForSelector('#ke-map .chosen');
  const start = await zones(); ok('a double-click opens the keymap', same(start, [[0, 35, 168, 1, 0, 0], [36, 59, 228, 1, 0, 0], [60, 127, 229, 1, 0, 0]]) && await val('name') === 'Glass Keys', start);
  ok('it starts at the range of C4', await val('lo') === 'C3' && await val('hi') === 'B4', [await val('lo'), await val('hi')]);
  ok('the programs that use it are listed', /201 Night Glass.*202 Day Glass/s.test(await page.textContent('#ke-users'))); await shot('keymap-1-open');
  ok('opening is not a change', await page.evaluate(() => kf.state.objects === kf.state.saved));

  // key ranges
  await click(80); ok('a click selects a range', await val('lo') === 'C5' && await val('hi') === 'G10');
  await drag(60, 66); ok('its edge can be dragged', same((await zones()).map(z => z.slice(0, 2)), [[0, 35], [36, 65], [66, 127]]), await zones());
  await undo(); ok('one undo for one drag', same(await zones(), start), await zones());
  await click(50); await set('hi', 'F5'); ok('the high key can be typed', (await zones())[1][1] === 65 && (await zones())[2][0] === 66, await zones()); await undo();
  await set('lo', 'xyz'); ok('a wrong key is refused', await val('lo') === 'C3' && same(await zones(), start));
  await drag(72.5, 83.5); ok('keys can be selected across a range', await val('lo') === 'C6' && await val('hi') === 'B6', [await val('lo'), await val('hi')]);
  await set('volume', '-6'); ok('and get a range of their own', same((await zones())[3], [72, 83, 229, 1, 0, -12]) && (await zones()).length === 5, await zones()); await shot('keymap-2-new-range');
  ok('the other values stay', await val('volume') === '-6.0dB', await val('volume'));
  await set('coarse', -12); await set('fine', 7); ok('tuning is coarse and fine', (await zones())[3][4] === -1193, await zones());
  await undo(); await undo(); await undo(); ok('undo goes back to the start', same(await zones(), start));
  await drag(50.5, 70.5); await set('volume', '3'); ok('a change on more ranges changes each', same((await zones()).map(z => z[5]), [0, 0, 6, 6, 0]), await zones()); await undo();

  // samples
  await click(50); await page.selectOption('#ke-root', '2'); ok('the root key can be chosen', (await zones())[1][3] === 2); await undo();
  await doing('spread'); let z = await zones(); ok('all root keys can be used', z.length === 4 && z[1][3] === 1 && z[2][3] === 2, z); await undo();
  await page.selectOption('#ke-sample', '1'); ok('a built-in sample can be chosen', (await zones()).some(x => x[2] === 1)); await undo();
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), doing('import')]); await fc.setFiles({ name: 'Bell.wav', mimeType: 'audio/wav', buffer: wav() });
  await page.waitForFunction(() => document.querySelector('#ke-sid').value === '200'); ok('an audio file becomes a sample of the range', (await zones())[1][2] === 200 && await page.evaluate(() => kf.state.objects.get(KRZ.makeHash(200, 38)).name.toLowerCase().startsWith('bell')), [await zones(), await page.evaluate(() => kf.state.objects.get(KRZ.makeHash(200, 38)).name)]); await shot('keymap-3-import');
  const files200 = () => page.evaluate(() => [kf.state.objects.has(KRZ.makeHash(200, 38)), kf.state.objects.has(KRZ.makeHash(229, 38))]);
  await doing('remove'); await dialog('Remove Sample'); await shot('keymap-9-remove'); ok('the keys are named before a sample is removed', (await page.textContent('#dlg-body')).includes('C3 – B4')); await button('Cancel'); ok('Cancel keeps it', (await zones())[1][2] === 200);
  await doing('remove'); await dialog('Remove Sample'); await button('Remove'); await page.waitForFunction(() => document.querySelector('#ke-sid').value === '168');
  ok('an added sample can be removed from the keymap and the file', same((await zones()).map(z => z[2]), [168, 229]) && same(await files200(), [false, true]) && await page.isDisabled('[data-do=remove]'), await zones());
  await undo(); ok('one undo brings both back', (await zones())[1][2] === 200 && (await files200())[0]);
  await click(50); await doing('remove'); await dialog('Remove Sample'); await page.uncheck('#ke-delete'); await button('Remove'); await page.waitForFunction(() => document.querySelector('#ke-sid').value === '168'); ok('it can stay in the file', (await files200())[0]); await undo();
  await page.evaluate(() => { const k = kf.state.objects.get(kf.keymapEditor.hash()).clone(); k.hash = KRZ.makeHash(290, 37); k.name = 'Other'; kf.state.objects.set(k.hash, k); });
  await click(50); await doing('remove'); await dialog('Remove Sample'); ok('a sample of another keymap stays in the file', !await page.isVisible('#ke-delete') && (await page.textContent('#dlg-body')).includes('keymap 290 Other')); await button('Remove'); await page.waitForFunction(() => document.querySelector('#ke-sid').value === '168'); ok('and is only removed from this one', (await files200())[0]); await undo();
  await page.evaluate(() => kf.state.objects.delete(KRZ.makeHash(290, 37))); await click(50);
  await undo(); ok('one undo removes both', same(await zones(), start) && await page.evaluate(() => !kf.state.objects.has(KRZ.makeHash(200, 38))));

  // velocity ranges
  await doing('add'); ok('a velocity range can be added', await page.locator('#ke-ranges .pe-item').count() === 2 && await page.isVisible('#ke-velocity'));
  await page.selectOption('#ke-sample', '229'); await page.selectOption('#ke-soft', '5'); ok('with its own sample and limits', await page.evaluate(() => { const r = K2M.ranges(kf.state.objects.get(kf.keymapEditor.hash())); return r[0].hi === 4 && r[1].lo === 5; }) && (await zones(0)).some(x => x[2] === 228) && !(await zones(1)).some(x => x[2] === 228), [await zones(0), await zones(1)]);
  await shot('keymap-4-velocity');
  await doing('del'); ok('and deleted', await page.locator('#ke-ranges .pe-item').count() === 1); for (let i = 0; i < 4; i++) await undo(); ok('undo restores one range', same(await zones(), start), await zones());

  // keyboard
  await page.focus('#ke-map'); await page.keyboard.press('ArrowLeft'); ok('the arrow keys select ranges', await val('lo') === 'C0'); await page.keyboard.press('ArrowRight');
  await page.fill('#ke-volume', '9'); await page.keyboard.press('Escape'); ok('Esc drops what was typed', await val('volume') === '0.0dB' && await page.evaluate(() => kf.keymapEditor.isOpen()));

  // in the K2000
  await page.click('#lv-main'); await dialog('Send Objects to the K2000'); await button('Send'); await ready();
  const copy = await inSynth(999); ok('the keymap plays from a copy', copy && copy[0] === 'KurzFiler Edit' && await page.evaluate(() => !k2000.get(133, 212)), copy && copy[0]);
  ok('with the samples of the K2000', zonesOf(copy) && zonesOf(copy).length === 3, zonesOf(copy)); await shot('keymap-5-live');
  await set('volume', '-3'); await page.waitForFunction(() => { const o = k2000.get(133, 999); return KRZ.KKeymap.parse(1, '', o.data).maps.flat().some(e => e.vol === -6); }); ok('a change goes to the copy', true); await ready();
  const writes = () => page.evaluate(() => k2000.log.filter(l => l === 'WRITE 133 999').length); const before = await writes(), old = await zones();
  await drag(60, 70); await page.waitForTimeout(400); await ready(); z = await zones(); ok('a drag too, with few messages', !same(z, old) && zonesOf(await inSynth(999)).map(x => x[1]).join() === z.map(x => x[1]).join() && await writes() - before < 8, await writes() - before);
  const notes = await page.evaluate(() => k2000.notes.length); await page.mouse.click(...await at(50.5, (await page.locator('#ke-map').boundingBox()).height - 35)); await page.waitForTimeout(80);
  ok('a click on the keyboard plays the key', (await page.evaluate(n => k2000.notes.slice(n), notes)).some(n => n[0] === 'on' && n[1] === 62), await page.evaluate(n => k2000.notes.slice(n), notes));
  await page.click('#ke-back'); ok('Back shows the list', await page.isVisible('#tablewrap') && !await page.isVisible('#keymapeditor'));

  // from a program
  await row('Night Glass').dblclick(); await page.waitForSelector('#pe-name'); await ready(); await page.locator('[role=tab], [data-tab]').filter({ hasText: 'Keymap' }).first().click(); await shot('keymap-6-program');
  const shared = 'Other Programs Use This Keymap'; await page.click('[data-keymap="0"]'); await dialog(shared); await shot('keymap-8-shared');
  ok('the other program is named', (await page.textContent('#dlg-body')).includes('202 Day Glass')); await button('Cancel'); ok('Cancel changes nothing', !await page.isVisible('#keymapeditor') && await page.evaluate(() => !kf.state.objects.has(KRZ.makeHash(200, 37))));
  await page.click('[data-keymap="0"]'); await dialog(shared); await button('Change All Programs'); await page.waitForSelector('#ke-map .chosen'); ok('the program editor opens the shared keymap', !await page.isVisible('#editor') && await page.textContent('#ke-back') === '‹ Program' && await page.textContent('.ke-id') === '212');
  await doing('copy'); await page.waitForFunction(() => kf.keymapEditor.isOpen() && document.querySelector('.ke-id').textContent === '200'); await undo(); await page.waitForSelector('#pe-name:visible');
  await page.click('[data-keymap="0"]'); await dialog(shared); await button('Use a Copy'); await page.waitForFunction(() => kf.keymapEditor.isOpen() && document.querySelector('.ke-id').textContent === '200');
  ok('the program can have a copy of its own', await page.evaluate(() => { const o = kf.state.objects, k = i => K2P.get(o.get(KRZ.makeHash(i, 36)), 0, K2P.LAYER_FIELDS.keymap[0]); return k(201) === 200 && k(202) === 212; }), await page.evaluate(() => [...kf.state.objects.values()].map(p => [p.id, p.name, p instanceof KRZ.KProgram ? K2P.get(p, 0, K2P.LAYER_FIELDS.keymap[0]) : 0])));
  await set('fine', 11); await page.keyboard.press('Escape'); await page.waitForSelector('#pe-name:visible'); ok('Esc goes back to the program', await page.isVisible('#editor') && !await page.isVisible('#keymapeditor') && await val('name').catch(() => '') !== null);
  await ready(); await page.waitForTimeout(100); ok('which still plays the edited keymap', zonesOf(await inSynth(999)).some(x => x[4] === 11), zonesOf(await inSynth(999)));
  await page.evaluate(() => { kf.run('saveToSynth'); }); await page.waitForSelector('input[name=ks-to]'); await button('Save'); await dialog('Send Objects to the K2000');
  ok('Save offers the edited keymap', (await page.textContent('#dlg-body')).includes('Keymap 200')); await button('Send'); await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /^Saved as program/.test(t.textContent)));
  const got = await page.evaluate(() => { const p = k2000.full(132, 200), s = K2X.fileSegments(p), q = new KRZ.KProgram(1, '', null); q.segs = s; const id = K2P.get(q, 0, K2P.LAYER_FIELDS.keymap[0]), o = k2000.get(133, id); return [id, o.name, [...o.data]]; });
  ok('the saved program has a keymap of its own', got[0] !== 999 && got[1].trim() !== 'KurzFiler Edit' && zonesOf([0, got[2]]).some(x => x[4] === 11), got.slice(0, 2));
  ok('the document is still a file', await page.textContent('#tb-save') === 'Save to File'); await page.keyboard.press('Escape');

  // a built-in keymap
  await page.evaluate(() => { const e = Array.from({ length: 128 }, (_, i) => ({ tuning: 0, vol: 0, sid: i < 60 ? 1 : 2, ss: 1 })); k2000.put(133, 1, 'Grand Piano', Object.assign(new KRZ.KKeymap(1, ''), { method: 0x13, entrySizeField: 5, maps: [e] }).body(), false); });
  await row('Plain Piano').dblclick(); await page.waitForSelector('#pe-name'); await page.locator('[data-tab]').filter({ hasText: 'Keymap' }).first().click(); await page.click('[data-keymap="0"]'); await dialog('Read the Keymap from the K2000?'); await shot('keymap-7-read'); await button('Read Keymap');
  await page.waitForFunction(() => kf.keymapEditor.isOpen()); z = await zones(); ok('it is read as a copy with a new number', z.length === 2 && await page.evaluate(() => { const o = kf.state.objects; return K2P.get(o.get(KRZ.makeHash(203, 36)), 0, K2P.LAYER_FIELDS.keymap[0]) === KRZ.hashID(kf.keymapEditor.hash()) && KRZ.hashID(kf.keymapEditor.hash()) >= 200; }), z);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');

  // a program that is only in the K2000, with a keymap that is only there
  const file = await page.evaluate(() => {
    const e = Array.from({ length: 128 }, (_, i) => ({ tuning: 0, vol: 0, sid: i < 60 ? 168 : 1, ss: 1 })); k2000.put(133, 340, 'Synth KM', Object.assign(new KRZ.KKeymap(1, ''), { method: 0x13, entrySizeField: 5, maps: [e] }).body());
    const p = K2P.set(K2P.newProgram(340, 'Synth Prog'), 0, K2P.LAYER_FIELDS.keymap[0], 340); k2000.put(132, 340, 'Synth Prog', K2X.programBytes(p)); return [...KRZ.writeKRZ([...kf.state.objects.values()], 'krz')];
  });
  await page.evaluate(() => { kf.run('openFromSynth'); });
  await page.waitForSelector('#ks-list option[value="340"]', { state: 'attached' }); await page.selectOption('#ks-list', '340'); await page.click('#dlg-buttons .primary'); await dialog('Save changes?'); await button("Don't Save"); await page.waitForSelector('#pe-name');
  await page.locator('[data-tab]').filter({ hasText: 'Keymap' }).first().click(); await page.click('[data-keymap="0"]'); await dialog('Read the Keymap from the K2000?'); await button('Read Keymap'); await page.waitForFunction(() => kf.keymapEditor.isOpen());
  ok('a keymap in the memory of the K2000 keeps its number', await page.textContent('.ke-id') === '340' && await page.textContent('#tb-save') === 'Save to K2000…', await page.textContent('#tb-save'));
  await click(100); await set('volume', '-4'); await page.click('#tb-save'); await page.waitForSelector('input[name=ks-to]'); await page.check('input[value=replace]'); await button('Save'); await dialog('Send Objects to the K2000'); await button('Send');
  await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => t.textContent === 'Saved as program 340 in the K2000'));
  ok('the program gets the edited keymap, and the old keymap stays', await page.evaluate(() => { const q = new KRZ.KProgram(1, '', null); q.segs = K2X.fileSegments(k2000.full(132, 340)); const id = K2P.get(q, 0, K2P.LAYER_FIELDS.keymap[0]), has = i => KRZ.KKeymap.parse(1, '', k2000.get(133, i).data).maps.flat().some(e => e.vol === -8); return id !== 340 && has(id) && !has(340); }));
  ok('and all is saved', await page.evaluate(() => kf.state.saved === kf.state.objects)); await page.keyboard.press('Escape'); await page.keyboard.press('Escape');

  // a new keymap, and the file
  await open('Test.krz', Buffer.from(file));
  await page.evaluate(() => kf.run('newKeymap')); await page.waitForSelector('#ke-map .chosen'); await set('sid', '228'); await page.fill('#ke-name', 'My Keys'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  const list = await page.evaluate(() => [...KRZ.writeKRZ([...kf.state.objects.values()], 'krz')]), again = K.parseKRZ(Uint8Array.from(list)).objects, mine = [...again.values()].find(o => o.name.trim() === 'My Keys');
  ok('a new keymap is in the file', mine && M.zones(M.ranges(mine)[0].keys).some(x => x.entry.sid === 228) && !M.whyNotEditable(mine));
  ok('no error in the console', !errors.length, errors); ok('no original was written over', await page.evaluate(() => !k2000.log.some(l => /^(WRITE|LOAD) 133 (1|212|340)$/.test(l))));
  await browser.close(); console.log(fail ? fail + ' FAILED' : 'all keymap editor tests passed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
