// Test of the choice between a real K2000 and the emulator, with two simulated ones. It needs playwright: node test/emulatortest.js [screenshot folder]
const path = require('path'), fs = require('fs'), { chromium } = require('playwright');
const shots = process.argv[2];
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
(async () => {
  const browser = await chromium.launch();
  /** a new KurzFiler; which: the instruments that are there; saved: the settings of an older version */
  async function start(which, saved) {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 780 }, deviceScaleFactor: 2 });
    await ctx.addInitScript({ path: path.join(__dirname, 'fake-k2000.js') });
    await ctx.addInitScript(([which, saved]) => {
      if (saved && !localStorage.getItem('kf-midi')) localStorage.setItem('kf-midi', JSON.stringify(saved));
      const access = new EventTarget(); access.inputs = new Map(); access.outputs = new Map();
      window.plug = (key, name) => {
        const port = more => Object.assign({ id: key + (more.send ? 'o' : 'i'), name, state: 'connected', open: async () => { } }, more), input = port({ onmidimessage: null });
        const k = window[key] = new FakeK2000(b => input.onmidimessage && input.onmidimessage({ data: b }), 1);
        k.put(133, 1, 'Grand Piano', [0, 0, 0, 0], false); k.put(113, 1, 'Sweet Hall', [0, 0, 0, 0], false);
        access.inputs.set(input.id, input); const out = port({ send: b => k.receive(b) }); access.outputs.set(out.id, out);
      };
      window.unplug = key => { for (const m of [access.outputs, access.inputs]) for (const p of m.values()) if (p.id.startsWith(key)) { p.state = 'disconnected'; const e = new Event('statechange'); e.port = p; access.dispatchEvent(e); } };
      if (which.includes('real')) plug('real', 'UM-ONE');
      if (which.includes('emu')) plug('emu', 'K2000 Reborn');
      if (which.includes('iac')) { const p = { id: 'iac', name: 'IAC Driver Bus 1', state: 'connected', open: async () => { }, send() { throw new Error('wrong port'); } }; access.inputs.set('iac', p); access.outputs.set('iac', p); }
      navigator.requestMIDIAccess = async () => access;
    }, [which, saved]);
    const page = await ctx.newPage(); page.setDefaultTimeout(6000); page.errors = [];
    page.on('pageerror', e => page.errors.push(String(e)));
    await page.goto('file://' + path.join(__dirname, '..', 'app', 'index.html'));
    return page;
  }
  const shot = async (page, n) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.waitForTimeout(150); await page.screenshot({ path: path.join(shots, n + '.png') }); } };
  const ready = page => page.waitForSelector('#livebar[data-state=ready]'), text = page => page.textContent('#lv-text'), target = page => page.inputValue('#lv-target');
  const has = (page, key, id = 999) => page.evaluate(([k, i]) => !!window[k].get(132, i), [key, id]), quiet = (page, key) => page.evaluate(k => !window[k].log.length, key);
  const go = async page => { await page.click('#lv-main'); await page.waitForFunction(() => document.querySelector('#dlg').open); await page.click('#dlg-buttons .primary'); await ready(page); };

  let p = await start(['emu', 'iac']);
  await p.click('.empty [data-cmd=newProgram]'); await p.click('#lv-main'); await p.waitForFunction(() => document.querySelector('#dlg').open);
  ok('the emulator is found if it is alone', (await p.textContent('#dlg')).includes('the emulator (K2000 Reborn)') && await target(p) === 'emulator'); await shot(p, 'emulator-1-first');
  await p.click('#dlg-buttons .primary'); await ready(p);
  ok('the program goes there without other questions', await has(p, 'emu') && (await text(p)).startsWith('Program 999 in the emulator'), await text(p)); await shot(p, 'emulator-2-on');
  await p.evaluate(() => unplug('emu')); ok('closing the emulator is told', (await text(p)) === 'The emulator was closed.');
  await p.click('#lv-main'); await p.waitForTimeout(100); ok('and what to do', (await text(p)).startsWith('The emulator was not found. Open the K2000 Reborn app'), await text(p));
  await p.evaluate(() => plug('emu', 'K2000 Reborn')); await p.click('#lv-main'); await ready(p); ok('it is found again', await has(p, 'emu')); ok('no script errors', !p.errors.length, p.errors);

  p = await start(['real', 'emu'], { accepted: true, channel: 3, dev: 0, out: 'UM-ONE', in: 'UM-ONE' });
  await p.click('.empty [data-cmd=newProgram]'); ok('the settings of an older version are for the real K2000', await target(p) === 'k2000');
  await p.click('#lv-main'); await ready(p); ok('nothing goes to the emulator', await has(p, 'real') && await quiet(p, 'emu') && (await text(p)) === 'Program 999 in the K2000, channel 3', await text(p));
  await p.evaluate(() => { real.log.length = 0; }); await p.selectOption('#lv-target', 'emulator'); await p.waitForFunction(() => document.querySelector('#dlg').open); await p.click('#dlg-buttons .primary'); await ready(p);
  ok('the live connection goes on with the emulator', await has(p, 'emu') && (await text(p)) === 'Program 999 in the emulator, channel 1', await text(p));
  await p.fill('#pe-name', 'Second'); await p.keyboard.press('Enter'); await p.waitForTimeout(200); await ready(p);
  ok('and the real K2000 gets nothing more', await quiet(p, 'real') && await p.evaluate(() => emu.get(132, 999).name) === 'Second');
  await p.click('#livebar [data-cmd=midiSettings]'); ok('the emulator needs no ports in the settings', await p.locator('#lv-out').count() === 0); await p.fill('#lv-dev', '1'); await shot(p, 'emulator-3-settings');
  await p.click('#dlg-buttons button:text-is("Cancel")'); await p.selectOption('#lv-target', 'k2000'); await p.waitForTimeout(100); await ready(p);
  ok('back again, without a question, to the same copy', await p.evaluate(() => real.get(132, 999).name) === 'Second' && !await has(p, 'real', 998) && (await text(p)).endsWith('channel 3'));
  await p.click('#lv-main');

  // a program of the real K2000, and the same number in the emulator
  await p.evaluate(() => { for (const [k, n] of [[real, 'Of Hardware'], [emu, 'Of Emulator']]) k.put(132, 200, n, K2X.programBytes(K2P.newProgram(200, n))); });
  await p.evaluate(() => { kf.state.saved = kf.state.objects; kf.run('openFromSynth'); }); await p.waitForSelector('#ks-list option[value="200"]', { state: 'attached' }); await shot(p, 'emulator-4-open');
  await p.click('#dlg-buttons button:text-is("Use Emulator")'); await p.waitForFunction(() => [...document.querySelectorAll('#ks-list option')].some(o => o.textContent.includes('Of\u00a0Emulator')));
  ok('the list can change to the emulator', (await p.textContent('#dlg-title')) === 'Open from emulator'); await p.click('#dlg-buttons button:text-is("Use Real K2000")');
  await p.waitForFunction(() => [...document.querySelectorAll('#ks-list option')].some(o => o.textContent.includes('Of\u00a0Hardware'))); await p.selectOption('#ks-list', '200'); await p.click('#dlg-buttons .primary'); await p.waitForSelector('#pe-name');
  await p.selectOption('#lv-target', 'emulator'); await p.evaluate(() => { kf.run('save'); }); await p.waitForSelector('#ks-id'); await shot(p, 'emulator-5-save');
  ok('a program of the real K2000 cannot replace one in the emulator', await p.locator('input[value=replace]').count() === 0 && (await p.textContent('#dlg')).includes('in the emulator'));
  await p.check('input[value=file]'); await p.click('#dlg-buttons .primary'); await p.waitForFunction(() => document.querySelector('#dlg-title').textContent.startsWith('Could not read the related'));
  ok('its objects are not read from the emulator', (await p.textContent('#dlg-body')).includes('is from the real K2000')); await p.click('#dlg-buttons button:text-is("Cancel")'); await p.waitForTimeout(50);
  await p.evaluate(() => { kf.run('save'); }); await p.waitForSelector('#ks-id'); await p.waitForFunction(() => !document.querySelector('#dlg-buttons .primary').disabled); await p.click('#dlg-buttons .primary');
  await p.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => t.textContent === 'Saved as program 201 in the emulator'));
  ok('it is saved there with a new number', await p.evaluate(() => emu.get(132, 201).name === 'Of Hardware' && emu.get(132, 200).name === 'Of Emulator' && !real.get(132, 201)));
  ok('no script errors', !p.errors.length, p.errors);

  p = await start(['real']); await p.click('.empty [data-cmd=newProgram]'); await go(p); ok('without the emulator, all is as before', await has(p, 'real') && await target(p) === 'k2000');
  await browser.close(); console.log(fail ? fail + ' failed' : 'all emulator tests passed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
