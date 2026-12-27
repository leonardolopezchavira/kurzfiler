// Test of the sample editor in the user interface, with a simulated K2000. It needs playwright: node test/sampleeditortest.js [screenshot folder] [light] [file.krz]
const path = require('path'), fs = require('fs'), { chromium } = require('playwright');
const K = require('../app/krz-core.js'), P = require('../app/k2-program.js'), O = require('../app/k2-objects.js'), S = require('../app/k2-sample.js'), args = process.argv.slice(2);
const file = args.find(a => /\.(krz|k25|k26)$/i.test(a)), light = args.includes('light'), shots = args.find(a => a !== 'light' && a !== file);
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const N = 22050, tone = (n, f, left = 1) => Int16Array.from({ length: n }, (_, i) => { const t = i / n; return Math.round(left * 21000 * Math.min(1, i / 300) * (Math.exp(-5 * t) * .7 + .3) * (Math.sin((i + .5) * 2 * Math.PI / f) + .35 * Math.sin((i + .5) * 6 * Math.PI / f)) / 1.3); });
/** a file with program 201, keymap 212 and the samples 228 (mono), 229 (two root keys) and 230 (from the ROM) */
function example() {
  const sample = (id, name, sounds, loop) => { const s = new K.KSample(K.makeHash(id, 38), name); for (const [r, c] of sounds) { const h = new K.SoundHeader(); h.setRootKey(r); h.sampleEnd = c.length - 1; h.sampleLoopStart = loop; h.data = new Uint8Array(2 * c.length); c.forEach((v, i) => { h.data[2 * i] = v >> 8 & 255; h.data[2 * i + 1] = v & 255; }); s.headers.push(h); } return s; };
  const maps = [Array.from({ length: 128 }, (_, i) => ({ tuning: 0, vol: 0, sid: i < 60 ? 228 : 229, ss: i < 90 ? 1 : 2 }))]; for (const e of maps[0]) if (e.sid === 228) e.ss = 1;
  const k = O.pack(Object.assign(new K.KKeymap(K.makeHash(212, 37), 'Glass Keys'), { method: 0x17, entrySizeField: 6, maps })), rom = sample(230, 'Rom Piano', [[60, tone(200, 50)]], 20); rom.headers[0].flags = 0;
  return Buffer.from(K.writeKRZ([P.set(P.newProgram(201, 'Night Glass'), 0, P.LAYER_FIELDS.keymap[0], 212), k, sample(228, 'Glass Low', [[48, tone(N, 150)]], 12000), sample(229, 'Glass High', [[72, tone(9000, 100)], [96, tone(6000, 50)]], 3000), rom], 'krz'));
}
function wav(c, loop, root = 60) { const s = new K.KSample(1, 'x'), h = new K.SoundHeader(); h.rootkey = root; h.sampleEnd = c.length - 1; h.sampleLoopStart = loop ?? h.sampleEnd; h.data = new Uint8Array(2 * c.length); c.forEach((v, i) => { h.data[2 * i] = v >> 8 & 255; h.data[2 * i + 1] = v & 255; }); s.headers.push(h); return Buffer.from(S.toWAV(s).data); }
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
    // what the application would play
    window.sources = []; const make = AudioContext.prototype.createBufferSource; AudioContext.prototype.createBufferSource = function () { const s = make.call(this), start = s.start; s.start = function (...a) { s.started = a; return start.apply(this, a); }; sources.push(s); return s; };
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async n => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); await page.waitForFunction(() => !document.querySelector('.toast')).catch(() => { }); await page.screenshot({ path: path.join(shots, n + (light ? '-light' : '') + '.png') }); };
  const open = async (name, data) => { await page.goto('file://' + path.join(__dirname, '..', 'app', 'index.html')); const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.empty [data-cmd=open]')]); await fc.setFiles({ name, mimeType: '', buffer: data }); await page.waitForSelector('#rows td.name'); };
  const row = n => page.locator('#rows td.name', { hasText: n }).first(), edit = async n => { await row(n).dblclick(); await page.waitForSelector('#se-wave'); };
  const view = () => page.evaluate(() => { const v = K2S.view(kf.state.objects.get(kf.sampleEditor.hash()), kf.sampleEditor.sound()); return [v.start, v.alt, v.loop, v.end]; });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), set = async (id, v) => { await page.fill('#se-' + id, String(v)); await page.keyboard.press('Enter'); }, val = id => page.inputValue('#se-' + id);
  const undo = () => page.evaluate(() => kf.run('undo')), doing = n => page.click(`#sampleeditor [data-do=${n}]`);
  const drag = async (p, dx, alt) => { const b = await page.locator('.se-mark.' + p + ' b').boundingBox(), x = b.x + b.width / 2, y = b.y + 8; await page.mouse.move(x, y); if (alt) await page.keyboard.down('Alt'); await page.mouse.down(); await page.mouse.move(x + dx / 2, y); await page.mouse.move(x + dx, y); await page.mouse.up(); if (alt) await page.keyboard.up('Alt'); };
  const dialog = t => page.waitForFunction(x => document.querySelector('#dlg').open && document.querySelector('#dlg-title').textContent === x, t), button = t => page.click(`#dlg-buttons button:text-is("${t}")`);
  const replace = async (name, buffer) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#sampleeditor [data-cmd=replaceSound]')]); await fc.setFiles({ name, mimeType: '', buffer }); };

  if (file) { await open(path.basename(file), fs.readFileSync(file)); const h = await page.evaluate(() => [...kf.state.objects.values()].filter(o => o instanceof KRZ.KSample && !K2S.whyNotEditable(o)).map(o => o.hash)); for (const x of h) { await page.evaluate(n => { kf.sampleEditor.open(n); }, x); await shot('file-sample-' + (x & 1023)); await doing('showloop').catch(() => { }); await shot('file-loop-' + (x & 1023)); await page.keyboard.press('Escape'); } ok('all ' + h.length + ' samples open, without a change', await page.evaluate(() => kf.state.objects === kf.state.saved)); }

  await open('Test.krz', example()); await row('Glass Low').click(); await shot('sample-0-list'); await edit('Glass Low');
  const start = [0, 0, 12000, N - 1]; ok('a double-click opens the sample', same(await view(), start) && await val('name') === 'Glass Low' && await val('loop') === '12,000', await view());
  ok('opening is not a change', await page.evaluate(() => kf.state.objects === kf.state.saved)); ok('the keymap that uses it is listed', (await page.textContent('#se-users')).includes('212 Glass Keys')); await shot('sample-1-open');
  ok('the file menu commands for objects are off', await page.evaluate(() => !document.querySelector('.menubar [data-cmd=exportWav]:not(:disabled), .menubar [data-cmd=setRoot]:not(:disabled)')));

  // points
  await set('start', 300); ok('a point can be typed', same(await view(), [300, 300, 12000, N - 1]), await view()); await set('loop', '250ms'); ok('also as a time', (await view())[2] === Math.round(.25 * 1e9 / 22675), await view());
  await set('end', 'xyz'); ok('a wrong value is refused', (await view())[3] === N - 1 && await val('end') === '22,049'); await undo(); await undo(); ok('undo goes back', same(await view(), start), await view());
  await drag('loop', 100); let v = await view(); ok('a point can be dragged, and goes to a zero crossing', v[2] > 12500 && v[2] % 150 === 0, v); await undo(); ok('one undo for one drag', same(await view(), start), await view());
  await drag('loop', 101, true); v = await view(); ok('Option turns the zero crossings off', v[2] > 12500 && v[2] % 150 !== 0, v); await undo();
  await drag('start', 200); v = await view(); ok('the start takes the alt start with it', v[0] > 2000 && v[0] === v[1] && v[2] === 12000, v); await drag('start', -400); ok('and goes back to the first value', same(await view(), start), await view()); await undo(); await undo();
  await drag('end', -300); v = await view(); ok('the end can be dragged', v[3] < 19000 && (v[3] + 1) % 150 === 0, v); ok('the size tells what the file keeps', (await page.textContent('#se-size')).includes('keeps only')); await shot('sample-2-points');
  await page.locator('.se-mark.loop').focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowLeft'); ok('the arrow keys move a point', (await view())[2] === 11991, await view());
  await page.click('[data-zero=loop][data-dir="1"]'); ok('the next zero crossing', (await view())[2] === 12000, await view());
  await doing('showloop'); await shot('sample-3-loop'); await page.mouse.move(700, 250); await page.keyboard.down('Control'); for (let i = 0; i < 16; i++) await page.mouse.wheel(0, -60); await page.keyboard.up('Control'); await shot('sample-4-zoom'); await doing('all');
  await page.click('.pe-switch:has(#se-looped)'); ok('the loop can be off', !(await page.isVisible('#se-has-loop')) && await page.isDisabled('#se-loop') && !(await page.isVisible('.se-mark.loop'))); await page.click('.pe-switch:has(#se-looped)');

  // sound
  await set('start', 150); await doing('play'); const src = () => page.evaluate(() => { const s = sources[sources.length - 1]; return [s.loop, Math.round(s.loopStart * s.buffer.sampleRate), Math.round(s.loopEnd * s.buffer.sampleRate), Math.round(s.started[1] * s.buffer.sampleRate)]; });
  v = await view(); ok('it plays from the start, with the loop', same(await src(), [true, 12000, v[3] + 1, 150]), await src()); await set('loop', 9000); ok('the loop moves while it plays', same(await src(), [true, 9000, v[3] + 1, 150]) && await page.textContent('#se-play') === '■ Stop', await src());
  await page.locator('.se-mark.loop').focus(); await page.keyboard.press(' '); ok('the Space bar stops it', await page.textContent('#se-play') === '▶ Play');
  await page.keyboard.press('Escape'); ok('Esc closes the editor', !(await page.isVisible('#sampleeditor')) && await page.isVisible('#rows')); ok('the list has the new size', (await page.textContent('#rows tr.sel')).includes(Math.floor(2 * (v[3] - 149) / 1024) + ' KB'), await page.textContent('#rows tr.sel'));
  const objects = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { kf.state.format = 'krz'; kf.state.path = 'x.krz'; kf.run('save'); })]); return K.parseKRZ(new Uint8Array(fs.readFileSync(await d.path()))).objects; };
  let h = (await objects()).get(K.makeHash(228, 38)).headers[0]; ok('the saved file has the new points', h.frames === v[3] - 149 && h.sampleLoopStart === 8850, [h.frames, h.sampleLoopStart]);

  // more sounds, the ROM, the keymap editor
  await edit('Glass High'); await page.click('[data-sound="1"]'); await set('end', 4999); ok('each root key has its own points', await page.evaluate(() => { const o = kf.state.objects.get(kf.sampleEditor.hash()); return o.headers[0].frames === 9000 && o.headers[1].frames === 5000; })); await shot('sample-5-roots'); await page.keyboard.press('Escape');
  await row('Rom Piano').click(); ok('a sample from the ROM has no editor', await page.evaluate(() => !kf.commands.editSample.enabled())); await row('Glass Keys').dblclick(); await page.waitForSelector('#ke-map .chosen');
  await page.click('[data-do=edit]'); ok('the keymap editor opens the sample of the range', await page.isVisible('#se-wave') && !(await page.isVisible('#ke-map')) && await val('name') === 'Glass Low' && (await page.textContent('#se-back')).includes('Keymap')); await page.keyboard.press('Escape');
  ok('Esc goes back to the keymap', await page.isVisible('#ke-map') && await page.evaluate(() => ['editing', 'keymapping'].every(c => document.body.classList.contains(c)) && !document.body.classList.contains('sampling') && document.querySelector('#ke-map').children.length > 128)); await page.keyboard.press('Escape'); ok('and then to the list', await page.isVisible('#rows'));

  // another sound
  await open('Test.krz', example()); await edit('Glass Low'); await replace('New.wav', wav(tone(N, 150).slice(1500))); await page.waitForFunction(() => kf.state.undo.length === 1); ok('a file replaces the sound, and the loop stays in place', same(await view(), [0, 0, 10500, N - 1501]), await view());
  await undo(); ok('undo brings the old sound back', same(await view(), start)); await replace('Bad.wav', Buffer.from('nothing')); await page.waitForSelector('.toast.err'); ok('a wrong file changes nothing', same(await view(), start)); await page.keyboard.press('Escape');

  // files from another program for more than one sample
  await row('Glass Low').click(); await page.keyboard.down('Control'); await row('Glass High').click(); await page.keyboard.up('Control');
  const [many] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => { kf.run('replaceSound'); })]); await many.setFiles([{ name: 'glass_low_c3_v127.wav', mimeType: '', buffer: wav(tone(9000, 100), 4000, 48) }, { name: 'Glass High C7.wav', mimeType: '', buffer: wav(tone(4000, 50), 1000) }]);
  await dialog('Replace Sounds'); const chosen = await page.$$eval('#dlg-body select', l => l.map(x => x.selectedOptions[0].textContent)); ok('each file is at its sound', same(chosen, ['glass_low_c3_v127.wav', 'Do not change', 'Glass High C7.wav']), chosen); await shot('sample-6-replace'); await button('Replace'); await page.waitForFunction(() => kf.state.undo.length === 1);
  ok('all are replaced in one step', await page.evaluate(() => { const o = i => kf.state.objects.get(KRZ.makeHash(i, 38)).headers.map(h => [h.frames, h.sampleLoopStart]).join(); return kf.state.undo.length === 1 && o(228) === '9000,4000' && o(229) === '9000,3000,4000,1000'; }));

  // the K2000 gets a changed sample
  await open('Test.krz', example()); await row('Night Glass').dblclick(); await page.waitForSelector('#pe-name'); await page.click('#lv-main'); await dialog('Send Objects to the K2000'); await button('Send'); const ready = () => page.waitForFunction(() => document.querySelector('#livebar').dataset.state === 'ready' && !kf.live.busy() && !document.querySelector('#dlg').open); await ready();
  const count = t => page.evaluate(x => [...k2000.objects].filter(([n, o]) => o.ram && n.startsWith(x)).length, t); ok('two samples are in the K2000', await count('134') === 2);
  const change = fn => page.evaluate(f => { const h = KRZ.makeHash(228, 38); kf.sampleEditor.open(h); const s = kf.state.objects.get(h), n = new Function('s', 'S', 'return ' + f)(s, K2S); const next = new Map(kf.state.objects).set(h, n); kf.state.undo.push({ label: 'x', objects: kf.state.objects }); kf.state.objects = next; kf.live.follow(); }, fn);
  await change("S.move(s, 0, 'loop', 9000)"); await page.waitForTimeout(200); ok('nothing is sent while the sample editor is open', !(await page.evaluate(() => document.querySelector('#dlg').open)));
  await page.keyboard.press('Escape'); await dialog('Send Objects to the K2000'); let text = await page.textContent('#dlg-body'); ok('after it closes, KurzFiler offers to send only the changed sample', text.includes('228 Glass Low') && !text.includes('229'), text); await button('Send'); await ready(); ok('the old sample stays in the K2000', await count('134') === 3);
  await change("S.replace(s, 0, { channels: [Int16Array.from({ length: s.headers[0].frames }, (_, i) => S.value(s.headers[0].data, i) * (i > 20000 ? .5 : 1))], rate: 44100, info: {} }).sample"); await page.keyboard.press('Escape'); await dialog('Send Objects to the K2000'); ok('a new sound with the same points is noticed too', (await page.textContent('#dlg-body')).includes('228 Glass Low')); await button('Send'); await ready();
  await page.click('#lv-main'); await page.click('#lv-main'); await ready(); ok('it is not sent a second time', await count('134') === 4, await count('134'));
  ok('no errors in the page', !errors.length, errors);
  await browser.close(); console.log(fail ? fail + ' failed' : 'all sample editor tests passed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
