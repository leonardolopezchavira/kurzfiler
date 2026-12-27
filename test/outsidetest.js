// Test of samples in an audio editor, in the real application. It needs playwright, and on Linux Xvfb: ELECTRON=path/to/electron xvfb-run -a node test/outsidetest.js
const path = require('path'), fs = require('fs'), os = require('os'), { _electron } = require('playwright');
const K = require('../app/krz-core.js'), S = require('../app/k2-sample.js');
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-outside-')), list = path.join(dir, 'opened.txt'), krz = path.join(dir, 'Test.krz'), editor = path.join(dir, 'Test Editor');
  fs.writeFileSync(editor, `#!/bin/sh\nfor f in "$@"; do echo "$f" >> "${list}"; done\n`); fs.chmodSync(editor, 0o755);
  const sample = (id, name, n) => { const s = new K.KSample(K.makeHash(id, 38), name), h = new K.SoundHeader(); h.setRootKey(60); h.sampleEnd = n - 1; h.sampleLoopStart = 1000; h.data = Uint8Array.from({ length: 2 * n }, (_, i) => { const v = Math.round((12000 - i / 4) * Math.sin((i >> 1) / 20)); return i % 2 ? v & 255 : v >> 8 & 255; }); s.headers.push(h); return s; };
  fs.writeFileSync(krz, K.writeKRZ([sample(200, 'Low/Tone', 6000), sample(201, 'High Tone', 5000)], 'krz'));
  const app = await _electron.launch({ executablePath: process.env.ELECTRON, args: ['--no-sandbox', '--user-data-dir=' + path.join(dir, 'user'), path.join(__dirname, '..', 'app'), krz], env: { ...process.env, TMPDIR: dir } });
  const page = await app.firstWindow(), errors = []; page.on('pageerror', e => errors.push(String(e))); page.setDefaultTimeout(8000);
  await page.waitForFunction(() => window.kf && kf.state.objects.size === 2);
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, editor);
  const opened = () => fs.existsSync(list) ? fs.readFileSync(list, 'utf8').trim().split('\n') : [], until = async fn => { for (let i = 0; i < 60; i++) { if (await fn()) return true; await page.waitForTimeout(100); } return false; };
  const points = id => page.evaluate(i => { const v = K2S.view(kf.state.objects.get(KRZ.makeHash(i, 38))); return [v.start, v.loop, v.end, v.frames]; }, id), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** what an audio editor does: reads the file, changes the sound and saves it, without the loop */
  const save = (f, fn, how = b => fs.writeFileSync(f, b)) => { const a = K.readAudio(new Uint8Array(fs.readFileSync(f)), 'x'), c = fn([...a.channels[0]]), s = sample(1, 'x', c.length), h = s.headers[0]; h.sampleLoopStart = h.sampleEnd; h.data = new Uint8Array(2 * c.length); c.forEach((v, i) => { h.data[2 * i] = v >> 8 & 255; h.data[2 * i + 1] = v & 255; }); how(Buffer.from(S.toWAV(s).data)); };

  await page.locator('#rows td.name', { hasText: 'Low/Tone' }).dblclick(); await page.waitForSelector('#se-wave'); ok('no audio editor is set at first', await page.textContent('#se-outside') === 'Edit in Audio Editor…');
  await page.click('#se-outside'); await page.waitForFunction(() => document.querySelector('#dlg').open); await page.click('#dlg-buttons button:text-is("Other Application…")');
  ok('the audio editor gets the file', await until(() => opened().length === 1 && opened()[0]), opened()); const [f] = opened(); ok('the name is safe', path.basename(f) === 'Low-Tone C4.wav' && f.startsWith(dir), f);
  await page.waitForFunction(() => document.querySelector('#se-outside').textContent === 'Edit in Test Editor'); ok('the text tells what to do', (await page.textContent('#se-outside-text')).includes('Test Editor has this sound'));
  await page.waitForTimeout(1600); ok('nothing changes without a save', await page.evaluate(() => kf.state.undo.length === 0));
  save(f, c => c.slice(400)); ok('a saved change arrives, and the loop moves with the sound', await until(async () => same(await points(200), [0, 600, 5599, 5600])), await points(200));
  await page.evaluate(() => { const h = KRZ.makeHash(200, 38); kf.sampleEditor.show(0, 1e9); }); await page.fill('#se-loop', '700'); await page.keyboard.press('Enter');
  save(f, c => c.map(x => x >> 1), b => { fs.writeFileSync(f + '.tmp', b); fs.renameSync(f + '.tmp', f); }); ok('a second save arrives, also if the editor replaces the file. The points stay.', await until(async () => await page.evaluate(() => kf.state.undo.length === 3)) && same(await points(200), [0, 700, 5599, 5600]), await points(200));
  await page.evaluate(() => { for (let i = 0; i < 3; i++) kf.run('undo'); }); await page.waitForTimeout(200); ok('undo goes back to the sound of the file', same(await points(200), [0, 1000, 5999, 6000]), await points(200));

  await page.keyboard.press('Escape'); await page.evaluate(() => kf.run('selectAll')); await page.evaluate(() => { kf.run('editOutside'); }); ok('two samples can be opened together', await until(() => opened().length === 3), opened());
  const g = opened()[2]; const w = fs.readFileSync(g); fs.writeFileSync(g, w.subarray(0, 40)); await page.waitForTimeout(1700); ok('an incomplete file changes nothing', await page.evaluate(() => kf.state.undo.length === 0)); fs.writeFileSync(g, w);
  await page.evaluate(() => { kf.change; const m = KRZ.remapIDs(kf.state.objects, 300); kf.state.objects = m; }); save(g, c => c.slice(0, 3000)); ok('the sample is found after it got another number', await until(async () => await page.evaluate(() => { const o = kf.state.objects.get(KRZ.makeHash(301, 38)); return o.headers[0].frames === 3000; })));
  await page.evaluate(() => { kf.state.saved = kf.state.objects; kf.run('new'); }); await until(async () => await page.evaluate(() => kf.state.objects.size === 0)); save(g, c => c.slice(0, 2000)); ok('a closed file gets no changes', await until(async () => (await page.locator('.toast.err').count()) > 0) && await page.evaluate(() => kf.state.objects.size === 0));
  ok('the choice of the audio editor is kept', JSON.parse(fs.readFileSync(path.join(dir, 'user', 'audio-editor.json'), 'utf8')).path === editor); ok('no errors in the page', !errors.length, errors);
  await page.evaluate(() => { kf.state.saved = kf.state.objects; }); await app.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(fail ? fail + ' failed' : 'all audio editor tests passed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
