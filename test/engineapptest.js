// Test of the sound engine in the application itself, with the ROM files of a K2000. It needs playwright (and xvfb-run on Linux):
// node test/engineapptest.js <Electron program> <folder with ROM files> [app=folder of the application] [memory=file with the memory of the engine] [set=number of the setup ROM, 6 if it is not there: refer to k2-engine.js] [shots=folder for screenshots]
const fs = require('fs'), os = require('os'), path = require('path'), { chromium } = require('playwright'), { spawn } = require('child_process');
const K = require('../app/krz-core.js'), { sine, keymap, program } = require('./enginetest.js');
const [electron, roms, ...rest] = process.argv.slice(2), arg = n => (rest.find(a => a.startsWith(n + '=')) || '').slice(n.length + 1), app = arg('app') || path.join(__dirname, '..', 'app'), shots = arg('shots');
let fail = 0; const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-engine-')), data = path.join(dir, 'KurzFiler'), lib = path.join(dir, 'lib'), few = path.join(dir, 'few'); for (const d of [data, lib, few]) fs.mkdirSync(d);
  const one = path.join(lib, 'ONE.KRZ'), two = path.join(lib, 'TWO.KRZ'), save = (f, l) => fs.writeFileSync(f, Buffer.from(K.writeKRZ(l, 'raw')));
  save(one, [program(200, 200), program(201, 201), sine(200, 440, 2), sine(201, 660, 2), keymap(200, 200), keymap(201, 201)]); save(two, [program(200, 200, 'Other'), sine(200, 880, 2), keymap(200, 200)]);
  fs.copyFileSync(path.join(roms, fs.readdirSync(roms)[0]), path.join(few, 'a.bin'));
  if (arg('memory')) fs.copyFileSync(arg('memory'), path.join(data, `engine-memory-${arg('set') || 6}.nv`));
  const linux = process.platform === 'linux', cmd = [electron, '--remote-debugging-port=9347', ...(linux ? ['--no-sandbox'] : []), app, one], child = spawn(linux ? 'xvfb-run' : cmd.shift(), linux ? ['-a', ...cmd] : cmd, { env: { ...process.env, XDG_CONFIG_HOME: dir }, detached: true, stdio: 'ignore' });
  const end = code => { try { process.kill(-child.pid); } catch (e) { } fs.rmSync(dir, { recursive: true, force: true }); process.exit(code); };
  setTimeout(() => { console.log('  FAIL the test takes too long'); end(1); }, arg('memory') ? 60000 : 150000);
  try {
    let b; for (let i = 0; i < 40 && !b; i++) { await wait(400); b = await chromium.connectOverCDP('http://127.0.0.1:9347').catch(() => null); }
    let page; for (let i = 0; i < 40 && !page; i++) { page = b.contexts()[0].pages().find(x => x.url().includes('index.html')); await wait(200); }
    page.setDefaultTimeout(8000); const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.waitForFunction(() => window.kf && kf.state.objects.size);
    // listens to what goes to the loudspeakers
    await page.evaluate(() => { const c = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...x) { if (to === this.context.destination && this instanceof AudioWorkletNode) { const a = window.ear = new AnalyserNode(this.context, { fftSize: 8192, smoothingTimeConstant: 0 }); c.call(this, a); } return c.call(this, to, ...x); }; });
    await page.evaluate(() => { const port = (id, name) => Object.assign(new EventTarget(), { id, name, state: 'connected', open: async () => { } }), i = window.keys = port('k', 'Test Keys'), a = new EventTarget(); a.inputs = new Map([['k', i]]); a.outputs = new Map(); navigator.requestMIDIAccess = async () => a; });
    const key = (...data) => page.evaluate(d => { keys.dispatchEvent(Object.assign(new Event('midimessage'), { data: Uint8Array.from(d) })); }, data);
    const hear = () => page.evaluate(() => { const d = new Float32Array(8192), t = new Float32Array(4096); ear.getFloatTimeDomainData(d); ear.getFloatFrequencyData(t); let m = 0, at = 0; for (const x of d) m = Math.max(m, Math.abs(x)); t.forEach((x, i) => { if (x > t[at]) at = i; }); return { peak: m, hz: at * ear.context.sampleRate / 8192 }; });
    const near = (h, hz) => h.peak > .005 && Math.abs(h.hz - hz) < 12, shot = async n => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, n + '.png') }); } };
    const text = () => page.textContent('#lv-text'), ready = most => page.waitForSelector('#livebar[data-state=ready]', { timeout: most || 8000 });
    const choose = f => page.evaluate(() => 0).then(() => fs.writeFileSync(path.join(data, 'engine-settings.json'), JSON.stringify({ folder: f })));
    await page.evaluate(() => { kf.editor.open([...kf.state.objects.values()].find(o => o.typeName === 'Program').hash); kf.live.follow(); });
    await shot('engine-0-off'); await page.click('#lv-here'); await page.waitForSelector('#dlg[open]'); await shot('engine-1-roms');
    ok('without ROM files, KurzFiler explains what it needs', (await page.textContent('#dlg')).includes('ROM files') && await page.locator('#dlg .ks-items li').count() === 14 && (await page.textContent('#dlg')).includes('K2VPhi,v,6,0.BIN')); await page.click('#dlg-buttons button:has-text("Cancel")'); await wait(100);
    ok('Cancel goes back', (await page.textContent('#lv-here')).startsWith('Hear on') && await page.isEnabled('#lv-here'));
    await choose(few); await page.click('#lv-here'); await page.waitForSelector('#dlg[open]'); await shot('engine-2-missing');
    ok('ROM files that are not in the folder are told', await page.locator('#dlg .ks-items li').count() === 13, await page.locator('#dlg .ks-items li').count()); await page.click('#dlg-buttons button:has-text("Cancel")'); await wait(100);
    await choose(roms); let t = Date.now(); await page.click('#lv-here'); if (!arg('memory')) { await wait(1500); await shot('engine-3-first'); } await ready(60000); console.log('       ready after ' + (Date.now() - t) + ' ms');
    ok('the memory of the engine is kept', fs.existsSync(path.join(data, `engine-memory-${arg('set') || 6}.nv`))); await shot('engine-4-on');
    ok('the bar says where the program plays', /^Playing the program on this/.test(await text()), await text());
    ok('the bar shows the MIDI input', (await text()).includes('MIDI from Test Keys'), await text());
    await key(0x93, 72, 100); await wait(400); let g = await hear(); ok('a key of the MIDI keyboard plays, on any channel', near(g, 880), g); await key(0xc3, 5); await key(0x83, 72, 0); await wait(900); await key(0x93, 60, 100); await wait(400); g = await hear(); ok('a program change of the keyboard does nothing', near(g, 440), g); await key(0x93, 60, 0); await wait(900);
    await page.click('#lv-hold'); await wait(500); let h = await hear(); ok('a held note sounds: 440 Hz at C4', near(h, 440), h);
    await page.click('[data-tab=sound]'); await page.check('#lv-repeat'); await page.click('#lv-hold'); await wait(400);
    await page.locator('.pe-row:has(.pe-label:text-is("Transpose")) .pe-val').first().fill('12'); await page.keyboard.press('Enter'); await wait(600);
    h = await hear(); ok('a change is heard at once, with a new note: 880 Hz', near(h, 880), h); await wait(1500); h = await hear(); ok('and the note stops', h.peak < .002, h);
    await page.evaluate(() => kf.run('undo')); await wait(600); h = await hear(); ok('undo is heard too', near(h, 440), h);
    const gaps = await page.evaluate(() => kf.engine.gaps()); ok('the sound has no gaps', gaps < 3, gaps);
    await wait(4500); ok('the engine rests when it is silent', await page.evaluate(() => kf.engine.state()) === 2);
    await page.click('#lv-hold'); await wait(400); h = await hear(); ok('and plays again', near(h, 440), h); await page.click('#lv-hold');
    await page.click('#lv-here'); ok('Stop stops', await page.getAttribute('#livebar', 'data-state') === 'off' && (await page.textContent('#lv-here')).startsWith('Hear on'));
    // a keymap, which plays in a program of its own
    await page.evaluate(() => { kf.run('closeEditor'); kf.keymapEditor.open([...kf.state.objects.values()].find(o => o.typeName === 'Keymap' && o.id === 201).hash); kf.live.follow(); });
    await page.click('#lv-here'); await ready(); await page.click('#lv-hold'); await wait(400); h = await hear(); ok('a keymap plays in the keymap editor: 660 Hz', near(h, 660), h); await shot('engine-7-keymap'); await page.click('#lv-hold'); await page.click('#lv-here');
    // a setup with a split
    await page.evaluate(() => { const U = K2U, S = kf.state; kf.run('closeEditor'); let u = U.newSetup(200, 'Split', [200, 201]); u = U.set(u, 0, 'high', 59); u = U.set(u, 1, 'low', 60); S.objects = new Map([...S.objects, [u.hash, u]]); kf.setupEditor.open(u.hash); kf.live.follow(); });
    await shot('engine-8-setup'); await page.click('#lv-here'); await ready(); await page.click('#lv-hold'); await wait(400); h = await hear(); ok('a setup plays in the setup editor: 660 Hz on the right', near(h, 660), h); await page.click('#lv-hold');
    await page.fill('#lv-note', 'C3'); await page.keyboard.press('Enter'); await wait(1200); await page.click('#lv-hold'); await wait(400); h = await hear(); ok('and 220 Hz on the left', near(h, 220), h); await page.click('#lv-hold'); await wait(900); await key(0x90, 60, 100); await wait(400); h = await hear(); ok('the MIDI keyboard plays the setup', near(h, 660), h); await key(0x80, 60, 0); await wait(900); await page.click('#lv-hold'); await shot('engine-9-setup-on'); await page.click('#lv-hold'); await page.click('#lv-here'); await page.fill('#lv-note', 'C4'); await page.keyboard.press('Enter');
    await wait(900); await key(0x90, 60, 100); await wait(300); h = await hear(); ok('after Stop, the MIDI keyboard is silent', h.peak < .002, h);
    // the library
    await page.evaluate(d => kfNative.libraryScan(d), lib); await page.evaluate(() => kf.run('closeEditor')); await page.evaluate(() => kf.run('library')); await page.waitForSelector('#library tr[data-row]');
    const row = (name, file) => page.locator('#library tr[data-row]', { hasText: name }).filter({ hasText: file }).first();
    await row('Test 200', 'ONE').click(); await shot('engine-5-library'); t = Date.now(); await page.click('#lib-here'); await ready(); await wait(350); h = await hear(); ok('a program of the library plays', near(h, 440), h); await shot('engine-6-library-on');
    await wait(1200); await row('Test 201', 'ONE').click(); await wait(900); h = await hear(); ok('the next selected program makes no sound', h.peak < .002, h); await key(0x90, 60, 100); await wait(400); h = await hear(); ok('but the MIDI keyboard plays it', near(h, 660), h); await key(0x80, 60, 0); await wait(900);
    await page.check('#lv-repeat'); await row('Test 200', 'ONE').click(); await wait(1500);
    await row('Test 201', 'ONE').click(); await wait(900); h = await hear(); ok('with a note, the next selected program plays by itself, with its samples', near(h, 660), h);
    await row('Other', 'TWO').click(); await wait(900); h = await hear(); ok('a program with the same numbers from a different file plays with its own sample', near(h, 880), h);
    // the first note ends at the moment when the next one starts
    let quiet = 0; for (const ms of [450, 480, 510, 540]) { await row('Test 200', 'ONE').click(); await wait(1500); await row('Test 201', 'ONE').click(); await wait(ms); await row('Test 200', 'ONE').click(); await wait(750); if (!near(await hear(), 440)) quiet++; } ok('no note gets lost', !quiet, quiet);
    ok('nothing is missing', !(await page.isVisible('#lv-why'))); ok('there are no errors', !errors.length, errors);
  } catch (e) { console.log(e); fail++; }
  console.log(fail ? fail + ' failed' : 'All passed.'); end(fail ? 1 : 0);
})();
