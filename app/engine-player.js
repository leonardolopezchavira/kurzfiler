/*
 * KurzFiler — plays programs and setups with the sound engine (k2-engine.js): finds what they need, and loads only what the engine does not have.
 * plan() operates in Node and in a web browser. GPL v3 or later.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./krz-core.js'), require('./k2-objects.js'), require('./k2-sysex.js'));
  else root.K2E = factory(root.KRZ, root.K2O, root.K2X);
})(typeof self !== 'undefined' ? self : this, function (K, O, X) {
  'use strict';
  /** the necessary ROMs: what they are, and the usual names of their files */
  const NEEDED = {
    eng387_hi: ['Operating system 3.87, high', 'Kurzweil-Engine-387C-HI.dat'],
    eng387_lo: ['Operating system 3.87, low', 'Kurzweil-Engine-387C-LO.dat'],
    su6_hi: ['Setup ROM 6.0, high', 'K2VPhi,v,6,0.BIN'],
    su6_lo: ['Setup ROM 6.0, low', 'K2VPlo,v,6,0.BIN'],
    pcm1h: ['Sound ROM 1, high', 'k2m1h_25da__830106-01__=c=1991_yca__japan_9322_d.ide6ed.u38'],
    pcm1l: ['Sound ROM 1, low', 'k2m1l_20fe__830107-01__=c=1991_yca__japan_9324_d.idb9a4.u43'],
    pcm2h: ['Sound ROM 2, high', 'k2m2h_de34__830108-01__=c=1991_yca__japan_9324_d.id0000.u39'],
    pcm2l: ['Sound ROM 2, low', 'k2m2l_1bdf__830109-01__=c=1991_yca__japan_9324_d.id836c.u44'],
    pcm3h: ['Sound ROM 3, high', 'k2m3h_0e87__830110-01__=c=1991_yca__japan_9324_d.iddbfa.u40'],
    pcm3l: ['Sound ROM 3, low', 'k2m3l_3cde__830111-01__=c=1991_yca__japan_9329_d.ide8b5.u46'],
    pcm4h: ['Sound ROM 4, high', 'k2m4h_3f2d__830112-01__=c=1991_yca__japan_9324_d.iddbdb.u42'],
    pcm4l: ['Sound ROM 4, low', 'k2m4l_2e6d__830113-01__=c=1991_yca__japan_9327_d.id3199.u47'],
    fx: ['Effects processor', 'K2audio,v,4.BIN'],
    lcd_font: ['Character set of the display', 'lm24014w_0101.bin']
  };
  const nameOf = n => NEEDED[n].join(': ');
  const SAMPLE_RAM = 0x2000000, ROOM = 0x2000000;   // the first word of the sample memory, and its size in words (64 MB)
  const SLOT = 599, NAME = 'KurzFiler';
  const TYPES = new Map([[K.T_SAMPLE, X.TYPE.SAMPLE], [K.T_KEYMAP, X.TYPE.KEYMAP], [K.T_EFFECT, X.TYPE.EFFECT], [K.T_PROGRAM, X.TYPE.PROGRAM]]);
  const ORDER = [K.T_SAMPLE, K.T_KEYMAP, K.T_EFFECT, K.T_PROGRAM];   // a keymap comes after its samples, and a program after its keymaps
  const KIND = { [K.T_SAMPLE]: 'Sample', [K.T_KEYMAP]: 'Keymap', [K.T_EFFECT]: 'Effect', [K.T_PROGRAM]: 'Program' };

  /** what the engine has: objects: hash -> the object that is loaded, next: the first free word of the sample memory, out: the samples that were too large for it */
  const nothing = () => ({ objects: new Map(), next: 0, out: new Set() });
  /**
   * What to send so that the engine can play a program or a setup. uses(object): the hashes of the objects that a program or a setup uses.
   * Returns { message for Engine.load(), have: what the engine has after that, problems: texts }.
   */
  function plan(have, root, objects, uses) {
    const need = new Map(), missing = new Set(), problems = [];
    const add = h => { if (need.has(h) || missing.has(h)) return; const o = objects.get(h); if (!o) { missing.add(h); return; } need.set(h, o); for (const d of o instanceof K.KProgram ? uses(o) : o.dependants()) add(d); };
    for (const h of uses(root)) add(h);
    const lost = o => o instanceof K.KSample && !O.hasSound(o), frames = l => l.reduce((n, o) => n + (o instanceof K.KSample && !lost(o) ? O.framesOf(o) : 0), 0);
    let fresh = [...need.values()].filter(o => have.objects.get(o.hash) !== o);
    // an object of a different file must not play if this file does not have it
    const reset = [...missing].some(h => have.objects.has(h)) || have.next + frames(fresh) > ROOM;
    if (reset) { have = nothing(); fresh = [...need.values()]; }
    const now = { objects: new Map(have.objects), next: have.next, out: new Set(have.out) }, sounds = [], list = [];
    fresh.sort((a, b) => ORDER.indexOf(K.hashType(a.hash)) - ORDER.indexOf(K.hashType(b.hash)));
    for (const o of fresh) {
      let body;
      if (o instanceof K.KSample) {
        if (now.next + (lost(o) ? 0 : O.framesOf(o)) > ROOM) { now.out.add(o); now.objects.set(o.hash, o); continue; }
        if (!lost(o)) { body = O.sampleBody(o, SAMPLE_RAM + now.next); for (const h of o.headers) if (h.needsLoad) { sounds.push([now.next, h.data.slice(0, 2 * h.frames)]); now.next += h.frames; } }
      } else if (o instanceof K.KProgram) { try { body = X.programBytes(o); } catch (e) { now.out.add(o); } } else body = o.body();
      if (body) list.push([TYPES.get(K.hashType(o.hash)), o.id, X.asciiName(o.name) || NAME, body]);
      now.objects.set(o.hash, o);
    }
    for (const o of need.values()) if (now.out.has(o)) problems.push(o instanceof K.KProgram ? `The sound engine cannot play program ${o.id} (${o.name}).` : `Sample ${o.id} (${o.name}) does not go into the 64 MB of sample memory.`); else if (lost(o)) problems.push(`This file does not have the sound of sample ${o.id} (${o.name}).`);
    if (root instanceof K.KSetup) list.push([X.TYPE.SETUP, SLOT, X.asciiName(root.name) || NAME, root.data]);
    else { list.push([X.TYPE.PROGRAM, SLOT, X.asciiName(root.name) || NAME, X.programBytes(root)]); now.objects.delete(K.makeHash(SLOT, K.T_PROGRAM)); }
    return { message: { reset, sounds, objects: list, check: [...missing].map(h => [TYPES.get(K.hashType(h)), K.hashID(h)]) }, have: now, problems };
  }
  const kindOf = type => KIND[[...TYPES].find(t => t[1] === type)[0]];

  /** files: { load(ask): { wasm, files, memory: the memory of the last time or null for each setup ROM } or null if the user has not selected the folder with the ROM files, keep(set, memory) } */
  function create(files) {
    let worker = null, ctx = null, node = null, ctl = null, starting = null, have = nothing(), last = 0, onFail = () => { }; const waits = new Map();
    const close = why => { if (worker) worker.terminate(); if (node) node.disconnect(); if (ctx) ctx.close(); worker = node = ctx = ctl = null; have = nothing(); for (const w of waits.values()) w[1](why || new Error('The sound engine stopped.')); waits.clear(); };
    const ask = (job, more, moved) => new Promise((yes, no) => { waits.set(++last, [yes, no]); worker.postMessage({ job, id: last, ...more }, moved || []); });
    const failed = text => { const e = new Error('The sound engine stopped: ' + text); close(e); onFail(e); };
    async function open(select, say) {
      say('Starting the sound engine…');
      const f = await files.load(select); if (!f) return null;
      if (typeof SharedArrayBuffer === 'undefined') throw new Error('The sound engine needs the KurzFiler application.');
      ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' });
      const c = new SharedArrayBuffer(16), sound = new SharedArrayBuffer(4 * 2 * 8192); ctl = new Int32Array(c);
      await ctx.audioWorklet.addModule('k2-engine-out.js');
      node = new AudioWorkletNode(ctx, 'k2-engine-out', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { ctl: c, sound } }); node.connect(ctx.destination);
      worker = new Worker('k2-engine.js'); worker.onerror = e => failed(e.message || 'its thread did not start');
      worker.onmessage = ({ data: m }) => { if (m.failed) return failed(m.failed); const w = waits.get(m.id); waits.delete(m.id); if (w) m.error ? w[1](Object.assign(new Error(m.error), { refused: m.refused })) : w[0](m.r); };
      const { set, missing } = await ask('open', { wasm: f.wasm, files: f.files, ctl: c, sound, rate: ctx.sampleRate }, f.files.map(d => d.buffer));
      if (missing.length) { close(); return { missing: missing.map(nameOf) }; }
      let ram = f.memory[set];
      if (!ram) { say('First start: the sound engine prepares its memory. This takes less than a minute, and only one time…'); ram = await ask('factory'); await files.keep(set, ram); }
      await ask('start', { ram });
      return { missing };
    }
    return {
      /** the necessary ROM files, for the user */
      needed: Object.keys(NEEDED).map(nameOf),
      /** Starts the engine. select: true to ask for the folder. Returns null if there is no folder, or { missing: the ROMs that are not in it } */
      start(select, say) {
        if (select && !starting) close();
        if (worker && !starting) return ctx.resume().then(() => ({ missing: [] }));
        return starting || (starting = open(select, say).catch(e => { close(); throw e; }).finally(() => { starting = null; }));
      },
      /** loads a program or a setup; returns texts about what it needs and does not have */
      async load(root, objects, uses) {
        const send = async () => { const p = plan(have, root, objects, uses); have = nothing(); const absent = await ask('load', p.message, p.message.sounds.map(s => s[1].buffer)); have = p.have; return [...p.problems, ...absent.map(([t, id]) => `${kindOf(t)} ${id} is not in this file and is not a built-in one.`)]; };
        const before = have.objects.size;
        try { return await send(); } catch (e) { if (!worker) throw e; await ask('reset').catch(() => { }); have = nothing(); if (e.refused === undefined || !before) throw e; return send(); }   // the program memory was full
      },
      send(data) { if (worker) worker.postMessage({ job: 'midi', data: [...data] }); },
      /** all keys go up, also those of a MIDI keyboard */
      up() { if (worker) worker.postMessage({ job: 'up' }); },
      onFail(f) { onFail = f; },
      gaps: () => ctl ? Atomics.load(ctl, 2) : 0, state: () => ctl ? Atomics.load(ctl, 3) : 0
    };
  }
  return { plan, nothing, create };
});
