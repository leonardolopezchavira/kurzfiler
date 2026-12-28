// Test of the installed application in Windows. The release workflow does it after it installs KurzFiler.
// It needs playwright: node test/windowstest.js [KurzFiler.exe] [screenshot folder]
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, execFileSync } = require('child_process'), { chromium } = require('playwright');
const { files } = require('./library-files.js'), K = require('../app/krz-core.js');
const exe = process.argv[2] || path.join(process.env.LOCALAPPDATA, 'Programs', 'KurzFiler', 'KurzFiler.exe'), shots = process.argv[3];
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(what, f, ms = 20000) { for (const end = Date.now() + ms; ;) { const r = await f().catch(() => null); if (r) return r; if (Date.now() > end) throw new Error('Timeout: ' + what); await sleep(200); } }

(async () => {
  // spaces and other characters in the path are usual in Windows
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kf-windows-')), 'K2000 Sounds & Größe'), put = (f, d) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), d); };
  for (const [f, d] of Object.entries(files)) put(f, d);
  put('$RECYCLE.BIN/OLD.KRZ', files['Top.krz']);
  const top = path.join(dir, 'Top.krz'), pads = path.join(dir, 'CD', 'PADS.KRZ');
  const app = spawn(exe, ['--remote-debugging-port=9333', top], { stdio: 'ignore' }); let ended = false; app.on('exit', () => { ended = true; });
  const browser = await until('KurzFiler starts', () => chromium.connectOverCDP('http://127.0.0.1:9333'), 60000);
  const page = await until('the window', async () => browser.contexts()[0].pages()[0]); page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const opened = () => page.evaluate(() => window.kf && window.kf.state.path), shot = async n => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, n + '.png') }); } };
  const windowTitle = () => execFileSync('powershell', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-Process KurzFiler | Where-Object MainWindowTitle).MainWindowTitle'], { encoding: 'utf8' }).trim();
  try {
    await page.setViewportSize({ width: 1360, height: 800 }); // the screen of the test computer is small
    await until('the file opens', async () => await opened() === top); ok('opens the file of the command line', true);
    ok('the title shows the file', /^Top\.krz – KurzFiler$/.test(windowTitle()), windowTitle());
    eq('shortcuts have the names of Windows', await page.getAttribute('[data-cmd=openFromSynth]', 'title'), 'Open programs and setups that are in your K2000 (Ctrl+Shift+O)');
    ok('no space for the window buttons of macOS', await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.toolbar')).paddingLeft)) < 30);
    await shot('1-file');

    // the same as a double-click in the Explorer: Windows finds KurzFiler through the file type
    execFileSync('powershell', ['-NoProfile', '-Command', 'Invoke-Item -LiteralPath $env:KF_FILE'], { env: { ...process.env, KF_FILE: pads } });
    await until('the file type opens KurzFiler', async () => await opened() === pads); ok('a double-click on a file opens it in the same window', !ended);
    await sleep(1500); eq('only one window', execFileSync('powershell', ['-NoProfile', '-Command', '@(Get-Process KurzFiler | Where-Object MainWindowHandle -ne 0).Count'], { encoding: 'utf8' }).trim(), '1');

    await page.evaluate(() => { const { state, K } = window.kf, h = K.makeHash(200, 36), o = state.objects.get(h).clone(); o.name = 'Saved in Windows'; const n = new Map(state.objects); n.set(h, o); state.undo.push({ label: 'x', objects: state.objects }); state.objects = n; });
    await page.evaluate(() => window.kf.run('save')); await until('the file is saved', async () => page.evaluate(() => window.kf.state.objects === window.kf.state.saved));
    ok('saves the file', [...K.parseKRZ(new Uint8Array(fs.readFileSync(pads))).objects.values()].some(o => o.name === 'Saved in Windows'));
    eq('no temporary files', fs.readdirSync(path.join(dir, 'CD')).filter(f => /tmp/.test(f)), []);

    const l = await page.evaluate(d => window.kfNative.libraryScan(d), dir);
    eq('the library reads the folder', l.files.map(f => f.path), ['CD/BROKEN.KRZ', 'CD/PADS.KRZ', 'CD/STRINGS/STR.K25', 'COPY/PADS2.KRZ', 'Top.krz']);
    await page.reload(); await page.waitForFunction(() => window.kf); await page.click('[data-cmd=library]'); await page.waitForSelector('.lib-table tr[data-row]');
    ok('the library shows its folder', /K2000 Sounds & Größe$/.test(await page.textContent('#lib-folder')) && !/\\/.test(await page.textContent('#lib-folder')), await page.textContent('#lib-folder'));
    await page.locator('.lib-table tr[data-row]', { has: page.locator('td.name:text-is("Slow Strings")') }).first().click(); await shot('2-library');
    eq('the button for the folder', await page.textContent('[data-lib=show]'), 'Show in Folder');
    await page.locator('[data-lib=open]').first().click(); await until('the library opens the file', async () => await opened() === path.join(dir, 'CD', 'STRINGS', 'STR.K25')); ok('opens a file of the library with a Windows path', true);

    const out = path.join(dir, 'WAV'); fs.mkdirSync(out);
    await page.evaluate(d => window.kfNative.writeFiles(d, [{ name: '12" Kick?.wav', data: new Uint8Array(4) }, { name: 'AUX.wav', data: new Uint8Array(4) }]), out);
    eq('exports samples with names that Windows accepts', fs.readdirSync(out).sort(), ['12- Kick-.wav', '_AUX.wav']);

    const midi = await page.evaluate(async () => { try { const m = await navigator.requestMIDIAccess({ sysex: true }); return { sysex: m.sysexEnabled, ports: [...m.outputs.values(), ...m.inputs.values()].map(p => p.type + ' ' + p.name) }; } catch (e) { return String(e); } });
    console.log('       MIDI:', JSON.stringify(midi)); ok('MIDI with SysEx is available', midi.sysex === true, midi);
    eq('no errors in the page', errors, []);
    page.evaluate(() => window.close()).catch(() => { });
    await until('KurzFiler ends', async () => ended); ok('KurzFiler ends when its window closes', true);
  } catch (e) { ok(e.message, false); await shot('error').catch(() => { }); }
  if (!ended) app.kill();
  console.log(fail ? fail + ' failed' : 'all Windows tests passed'); process.exit(fail ? 1 : 0);
})();
