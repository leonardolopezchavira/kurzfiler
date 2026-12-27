// Test of the program editor in a browser. It needs playwright: node test/editortest.js [screenshot folder]
const path = require('path'), fs = require('fs'), { chromium } = require('playwright');
const K = require('../app/krz-core.js');
const shots = process.argv[2];
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 780 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file://' + path.join(__dirname, '..', 'app', 'index.html'));
  const shot = async n => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.waitForTimeout(150); await page.screenshot({ path: path.join(shots, n + '.png') }); } };
  const get = (l, group, id) => page.evaluate(([l, g, id]) => { const P = K2P, f = (P.LAYER_FIELDS[g] || P.PROGRAM_FIELDS[g]).find(x => x.id === id); return P.text(f, P.get(kf.state.objects.get(kf.editor.hash()), l, f)); }, [l, group, id]);
  const input = label => page.locator(`.pe-row:has(.pe-label:text-is("${label}")) .pe-val`).first();
  const undos = () => page.evaluate(() => kf.state.undo.length);
  await shot('0-start');

  await page.click('.empty [data-cmd=newProgram]');
  ok('New Program opens the editor', await page.isVisible('#editor') && !(await page.isVisible('#listpane')));
  await page.fill('#pe-name', 'Warm Lead'); await page.keyboard.press('Enter');
  ok('name can be changed', await page.evaluate(() => kf.state.objects.get(kf.editor.hash()).name) === 'Warm Lead');
  await shot('1-layer');

  await page.click('[data-tab=sound]');
  await page.selectOption('.pe-row:has(.pe-label:text-is("Keymap")) select', '151');
  ok('keymap chosen from the list', (await page.textContent('[data-layer="0"]')).includes('Sawtooth'));
  await input('Fine').fill('7'); await page.keyboard.press('Enter');
  ok('typed value', await get(0, 'pitch', 'fine') === '7ct');
  await input('Fine').focus(); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Shift+ArrowUp');
  ok('arrow keys step the value', await get(0, 'pitch', 'fine') === '18ct');
  await input('Fine').fill('zzz'); await page.keyboard.press('Enter');
  ok('nonsense is refused and the old value comes back', await get(0, 'pitch', 'fine') === '18ct' && await input('Fine').inputValue() === '18ct');
  await input('Fine').fill('55'); await page.keyboard.press('Escape');
  ok('Escape gives up typing but stays in the editor', await get(0, 'pitch', 'fine') === '18ct' && await page.isVisible('#editor'));
  // one drag of a slider is one undo step
  const n0 = await undos(), s = await page.locator('.pe-row:has(.pe-label:text-is("Transpose")) input[type=range]').boundingBox();
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(s.x + s.width / 2 + i * 6, s.y + s.height / 2);
  await page.mouse.up();
  ok('slider drag is one undo step', await undos() === n0 + 1 && await get(0, 'keymap', 'transpose') !== '0ST', await undos() - n0);
  await page.keyboard.press('Control+z');
  ok('undo works in the editor', await get(0, 'keymap', 'transpose') === '0ST');
  await shot('2-sound');

  await page.click('[data-tab=dsp]');
  await page.selectOption('#pe-alg', '5'); await page.selectOption('#pe-fn', '2');
  await input('Coarse').fill('1200hz'); await page.keyboard.press('Enter');
  ok('filter frequency typed in Hz', (await input('Coarse').inputValue()).startsWith('D6'), await input('Coarse').inputValue());
  await page.locator('.pe-row:has(.pe-label:text-is("Source 1")) select').first().selectOption('121');
  await input('Depth').fill('2400'); await page.keyboard.press('Enter');
  ok('the sliders are long enough to drag', await page.$$eval('.pe-page input[type=range]', l => Math.min(...l.map(n => n.clientWidth))) >= 90);
  await shot('3-algorithm');
  await page.waitForSelector('#pe-g34 circle');
  ok('the envelope that controls the block is shown', !(await page.isVisible('#pe-g33')) && (await page.textContent('.pe-title.env')).includes('controls F1 Frequency'));
  await page.locator('#pe-g34').scrollIntoViewIfNeeded();
  const d0 = await page.evaluate(() => K2P.get(kf.state.objects.get(kf.editor.hash()), 0, K2P.envelopeFields(34).points[0].time)), a1 = await page.locator('#pe-g34 circle').first().boundingBox();
  await page.mouse.move(a1.x + a1.width / 2, a1.y + a1.height / 2); await page.mouse.down(); await page.mouse.move(a1.x + 40, a1.y - 5); await page.mouse.up();
  ok('and can be changed there', await page.evaluate(() => K2P.get(kf.state.objects.get(kf.editor.hash()), 0, K2P.envelopeFields(34).points[0].time)) > d0);
  await page.click('[data-block="3"]'); await page.selectOption('#pe-fn', '73');
  ok('each block shows its own function', await page.inputValue('#pe-fn') === '73');
  await page.click('#pe-alg-all'); await shot('4-all-algorithms');
  await page.click('.pe-algs label:has(input[value="9"])'); await page.click('#dlg-buttons .primary'); await page.waitForTimeout(150);
  ok('algorithm chosen from the overview', await page.inputValue('#pe-alg') === '9');
  await page.keyboard.press('Control+z');
  ok('undo brings the algorithm back', await page.inputValue('#pe-alg') === '5');

  await page.click('[data-tab=env]');
  await page.selectOption('.pe-row:has(.pe-label:text-is("Mode")) select', '0');
  await page.locator('input[aria-label="Att1 time"]').first().fill('0.5'); await page.keyboard.press('Enter');
  const n1 = await undos(), c = await page.locator('#pe-g33 circle').nth(3).boundingBox();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await page.mouse.down();
  await page.mouse.move(c.x + 40, c.y + 20); await page.mouse.move(c.x + 90, c.y + 45); await page.mouse.up();
  const dec = await page.locator('input[aria-label="Dec1 level"]').first().inputValue(), dt = await page.locator('input[aria-label="Dec1 time"]').first().inputValue();
  ok('envelope point can be dragged', dec !== '100%' && dt !== '0.00s' && await undos() === n1 + 1, [dec, dt]);
  const ys = () => page.$$eval('#pe-g33 circle', c => c.map(n => +n.getAttribute('cy')));
  let y = await ys();
  ok('attack segments with time 0 do not bend the graph', y[1] === y[0] && y[2] === y[0] && y[3] > y[0], y);
  const a2 = await page.locator('#pe-g33 circle').nth(1).boundingBox();
  await page.mouse.move(a2.x + a2.width / 2, a2.y + a2.height / 2); await page.mouse.down(); await page.mouse.move(a2.x + a2.width / 2, a2.y + 30); await page.mouse.up();
  y = await ys();
  ok('dragging one makes it take part', y[1] > y[0] && y[2] === y[1] && await page.locator('input[aria-label="Att2 time"]').first().inputValue() === '0.02s', y);
  await page.click('[data-pick="34"]');
  ok('another envelope can be chosen', await page.isVisible('#pe-g34') && !(await page.isVisible('#pe-g33')) && (await page.textContent('[data-pick="34"]')).includes('controls F1 Frequency') && (await page.textContent('[data-pick="35"]')).includes('not used'));
  await shot('5-envelopes');
  await page.click('[data-tab=mod]'); await page.locator('.pe-card:has(h4:text-is("LFO1")) select').first().selectOption('5'); await shot('6-modulators');
  await page.click('[data-tab=out]'); await shot('7-output');

  await page.click('[data-do=dup]'); await page.click('[data-tab=layer]');
  await input('Low key').fill('C4'); await page.keyboard.press('Enter');
  ok('second layer has its own range', await get(1, 'range', 'loKey') === 'C4' && await get(0, 'range', 'loKey') === 'C0');
  await page.click('[data-do=up]');
  ok('layer moves up', await get(0, 'range', 'loKey') === 'C4');
  await page.click(`[data-layer="-1"]`);
  await page.locator('.pe-row:has(.pe-label:text-is("Globals")) input').setChecked(true, { force: true });
  ok('Globals shows the global modulators', await page.isVisible('h4:text-is("GLFO2")'));
  await shot('8-program');

  await page.click('#tb-more');
  ok('the arrow beside Save shows the other places', await page.isVisible('.savebox [data-cmd=saveToSynth]') && await page.isVisible('.savebox [data-cmd=saveAs]') && await page.textContent('#tb-save') === 'Save to File');
  await page.keyboard.press('Escape'); ok('Escape closes only that menu', !(await page.isVisible('.savebox .menu')) && await page.isVisible('#editor'));

  // save, open again, compare
  const [dl] = await Promise.all([page.waitForEvent('download'), (async () => { await page.evaluate(() => { void kf.run('saveAs'); }); await page.check('input[value=krz]'); await page.click('#dlg-buttons .primary'); })()]);
  const saved = new Uint8Array(fs.readFileSync(await dl.path())), doc = K.parseKRZ(saved), p = [...doc.objects.values()][0];
  const inApp = await page.evaluate(() => [...kf.state.objects.get(kf.editor.hash()).body()]);
  ok('saved file has the edited program', doc.warnings.length === 0 && p.name === 'Warm Lead' && p.numLayers() === 2 && Buffer.compare(Buffer.from(p.body()), Buffer.from(inApp)) === 0);
  await page.locator('#pe-page').click({ position: { x: 5, y: 5 } }); await page.keyboard.press('Escape');
  ok('Escape goes back to the list', await page.isVisible('#listpane') && !(await page.isVisible('#editor')));
  await page.dblclick('#rows tr td.name'); ok('double-click opens the program', await page.isVisible('#editor'));
  await page.click('[data-cmd=closeEditor]'); await page.keyboard.press('Delete');
  await page.waitForTimeout(100);
  ok('Delete works again in the list', await page.evaluate(() => kf.state.objects.size) === 0);

  // a program that is not understood
  await page.evaluate(() => { const p = new KRZ.KProgram(KRZ.makeHash(300, 36), 'Strange', new Uint8Array([8, ...Array(15).fill(0), 200, 1, 2, 0])); void kf.openFiles([{ name: 'x.krz', path: null, data: KRZ.writeKRZ([p], 'krz') }]); });
  await page.waitForTimeout(200); await page.dblclick('#rows tr td.name');
  ok('unknown data is explained instead of edited', await page.isVisible('#dlg') && !(await page.isVisible('#editor')));
  await page.click('#dlg-buttons .primary');

  // files given on the command line: open every program and every tab
  for (const f of process.argv.slice(3)) {
    page.setDefaultTimeout(0);
    const before = K.parseKRZ(new Uint8Array(fs.readFileSync(f)));
    await page.evaluate(([n, d]) => kf.openFiles([{ name: n, path: null, data: Uint8Array.from(atob(d), c => c.charCodeAt(0)) }]), [path.basename(f), fs.readFileSync(f).toString('base64')]);
    const r = await page.evaluate(() => { let n = 0, bad = []; const t0 = performance.now(); for (const o of [...kf.state.objects.values()]) if (o.type === 36) { kf.editor.open(o.hash); for (let l = -1; l < o.numLayers(); l++) for (const t of l < 0 ? ['layer'] : ['layer', 'sound', 'dsp', 'env', 'mod', 'out']) { kf.editor.show(l, t); n++; if (/undefined|NaN/.test(document.querySelector('#editor').innerHTML)) bad.push([o.id, l, t]); } kf.editor.close(); } return { n, bad: bad.slice(0, 5), changed: kf.state.undo.length, ms: Math.round(performance.now() - t0) }; });
    ok(path.basename(f) + ': all ' + r.n + ' pages open and change nothing', !r.bad.length && r.changed === 0, r);
    const out = await page.evaluate(() => [...kf.state.objects.values()].map(o => [o.hash, o.name, [...o.body()]]));
    ok('  all ' + out.length + ' objects are still identical', out.length === before.objects.size && out.every(([h, n, b]) => { const o = before.objects.get(h); return o.name === n && Buffer.compare(Buffer.from(o.body()), Buffer.from(b)) === 0; }));
  }
  ok('no script errors', !errors.length, errors.slice(0, 4));
  await browser.close();
  console.log(fail ? fail + ' failed' : 'all editor tests passed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
