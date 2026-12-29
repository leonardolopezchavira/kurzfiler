/*
 * KurzFiler — the sound engine: the K2000 of K2000 Reborn (folder engine), compiled to k2.wasm.
 * In the application, this file is a thread of its own. It also operates in Node, for the tests. GPL v3 or later; k2.wasm is AGPL v3.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./k2-sysex.js'));
  else { root.importScripts('krz-core.js', 'k2-objects.js', 'k2-sysex.js'); factory(root.K2X).thread(root); }
})(typeof self !== 'undefined' ? self : this, function (X) {
  'use strict';
  const SAMPLE_RAM = 0x2000000;     // address of the first word of the sample memory
  const SLOT = 999;                 // the program that plays
  const BUTTON = { ENTER: 0x0d, PROGRAM: 0x40, SETUP: 0x41 };
  const PARTS = ['eng387_hi', 'eng387_lo', 'lcd_font', 'fx', 'pcm1h', 'pcm1l', 'pcm2h', 'pcm2l', 'pcm3h', 'pcm3l', 'pcm4h', 'pcm4l'];
  const SETUP = { 6: ['su6_hi', 'su6_lo'], 1: ['su_hi', 'su_lo'] };   // setup ROMs v6.0 and v1.2TS
  const LABEL = { eng387_hi: 'operating system 3.87 (high)', eng387_lo: 'operating system 3.87 (low)', su6_hi: 'setup ROM 6.0 or 1.2 (high)', su6_lo: 'setup ROM 6.0 or 1.2 (low)', lcd_font: 'character set of the display', fx: 'effects processor' };
  const label = n => LABEL[n] || 'sound ROM ' + n[3] + (n[4] === 'h' ? ' (high)' : ' (low)');

  class Engine {
    constructor(wasm) {
      this.x = new WebAssembly.Instance(wasm instanceof WebAssembly.Module ? wasm : new WebAssembly.Module(wasm), { env: { emscripten_notify_memory_growth() { } } }).exports;
      this.x._initialize(); this.held = new Set(); this.quietFor = 0; this.ram = null; this.inSetup = false;
    }
    _bytes(p, n) { return new Uint8Array(this.x.memory.buffer, p, n); }
    _give(u8, f) { const p = this.x.k2_alloc(u8.length || 1); this._bytes(p, u8.length).set(u8); const r = f(p, u8.length); this.x.k2_free(p); return r; }
    _text(p = this.x.k2_text()) { const b = this._bytes(p, 4000); let s = ''; for (let i = 0; b[i]; i++) s += String.fromCharCode(b[i]); return s; }
    /** Takes the ROM files; their names are not important. Returns { set: the setup ROM, missing: the ROMs that are not there } */
    roms(files) {
      const found = new Map(), put = (d, v6) => this._give(d, (p, n) => this.x.k2_rom(p, n, v6));
      for (const d of files) { put(d, 1); const n = this._text(); if (n !== '?') found.set(n, d); }
      const set = SETUP[6].every(n => found.has(n)) || !SETUP[1].every(n => found.has(n)) ? 6 : 1;
      for (const n of SETUP[set]) if (found.has(n)) put(found.get(n), set === 6 ? 1 : 0);
      return { set, missing: [...PARTS, ...SETUP[set]].filter(n => !found.has(n)).map(label) };
    }
    /** the memory of a K2000 after a full reset. This takes about 15 s. */
    factory() { const n = this.x.k2_factory(); if (!n) throw new Error(this._text()); return this._bytes(this.x.k2_state(), n).slice(); }
    start(ram, rate) { if (!this._give(ram, (p, n) => this.x.k2_start(p, n, rate))) throw new Error(this._text()); this.ram = ram; }
    /** back to the state after start(): nothing is loaded */
    reset() { if (!this._give(this.ram, (p, n) => this.x.k2_reset(p, n))) throw new Error('The sound engine did not start again.'); this.held.clear(); this.inSetup = false; }
    midi(b) {
      const on = (b[0] & 0xf0) === 0x90 && b[2] > 0; if (on) this.held.add(b[1]); else if ((b[0] & 0xe0) === 0x80) this.held.delete(b[1]);
      this.quietFor = 0;
      // a setup plays only from the keyboard of the K2000
      if (this.inSetup && b[0] < 0xa0) return this.x.k2_key(b[1], on ? b[2] : 0);
      if (!this._give(Uint8Array.from(b), (p, n) => this.x.k2_midi(p, n))) throw new Error('The sound engine has too many MIDI messages.');
    }
    _sent() { const p = this.x.k2_alloc(4096), n = this.x.k2_sent(p, 4096), b = this._bytes(p, n).slice(); this.x.k2_free(p); return b; }
    /** sends a message, and lets the K2000 run until it answers with one of these messages */
    _ask(msg, answers, most = 20000) {
      this._sent(); this.midi(msg); let buf = [];
      for (let ms = 0; ms < most; ms++) {
        this.x.k2_run(1000);
        for (const b of this._sent()) { if (b === 0xf0) buf = []; buf.push(b); if (b === 0xf7) { const r = X.parse(buf); if (r && answers.includes(r.msg)) return r; } }
      }
      throw new Error('The sound engine did not answer.');
    }
    size(type, id) { return this._ask(X.dir(0, type, id), [X.MSG.INFO]).size; }
    _write(type, id, name, data) {
      const r = this._ask(X.write(0, type, id, name, data), [X.MSG.INFO, X.MSG.DACK, X.MSG.DNAK]);
      if (r.msg === X.MSG.DNAK) throw Object.assign(new Error(`The sound engine did not take object ${id} (${name}).`), { refused: r.code });
    }
    _screen() { return this._text(this.x.k2_screen()); }
    _press(...codes) { for (const c of codes) for (const down of [1, 0]) { this.x.k2_button(c, down); this.x.k2_run(50000); } }
    _programMode() { if (!this.inSetup) return; this._press(BUTTON.PROGRAM); this.x.k2_run(300000); this.inSetup = false; }
    /** shows a setup in Setup mode. There is no MIDI message for this, so it pushes the buttons. */
    _selectSetup(id) {
      for (let i = 1; i <= 5; i++) {
        this._press(BUTTON.SETUP); this.x.k2_run(100000 * i);
        for (const d of String(id)) { this._press(+d); this.x.k2_run(20000 * i); } this._press(BUTTON.ENTER);
        for (let ms = 0; ms < 1500; ms += 50) { this.x.k2_run(50000); const l = this._screen().split('\n'); if (/^SetupMode/.test(l[0]) && l.some(x => x.slice(20).startsWith(id + '*')) && ms >= 200) { this.inSetup = true; return; } }
        this._press(BUTTON.PROGRAM); this.x.k2_run(300000);
      }
      throw new Error('The sound engine did not select the setup.');
    }
    /**
     * Loads objects, and selects the program or the setup that comes last. m: { reset, sounds: [[address, data], …], objects: [[type, id, name, data], …], check: [[type, id], …] }.
     * Returns the objects of check that the K2000 does not have. The engine makes no sound in this time, so it is much faster than a K2000.
     */
    load(m) {
      if (m.reset) this.reset();
      this.x.k2_quiet(1);
      try {
        const setup = m.objects[m.objects.length - 1][0] === X.TYPE.SETUP, down = this.inSetup || setup ? [...this.held] : [];
        for (const n of down) this.midi([0x80, n, 64]);   // the keyboard and MIDI are different keys for the K2000
        this._programMode();
        for (const [at, d] of m.sounds) if (!this._give(d, (p, n) => this.x.k2_put(at, p, n >> 1))) throw new Error('The samples are too large.');
        for (const o of m.objects) this._write(...o);
        const absent = m.check.filter(c => !this.size(...c));
        if (setup) this._selectSetup(SLOT);
        else { for (const b of X.selectProgram(0, SLOT)) this.midi(b); this.x.k2_run(100000); }
        for (const n of down) this.midi([0x90, n, 100]);
        return absent;
      } finally { this.x.k2_quiet(0); }
    }
    /** makes the next sound: [left, right] */
    render(n) {
      this.x.k2_render(n);
      const f = i => new Float32Array(this.x.memory.buffer, this.x.k2_audio(i), n), l = f(0), r = f(1); let most = 0;
      for (let i = 0; i < n; i++) most = Math.max(most, Math.abs(l[i]), Math.abs(r[i]));
      if (this.held.size || most > 1e-4) this.quietFor = 0; else this.quietFor += n;
      return [l, r];
    }
  }

  // ---------------------------------------------------------------- the thread
  const AHEAD = 1024, BLOCK = 128;
  /** The sound goes to k2-engine-out.js through shared memory. ctl: frames written, frames read, gaps, state (0: off or busy, 1: on, 2: silent, so nothing is made) */
  function thread(root) {
    let e = null, rate = 48000, ctl = null, sound = null, size = 0, running = false, turns = 0;
    const ch = new MessageChannel(), others = () => new Promise(r => { ch.port1.onmessage = r; ch.port2.postMessage(0); });   // lets the messages in
    async function run() {
      if (running) return; running = true;
      try {
        while (e.quietFor < rate * 3) {
          let read = Atomics.load(ctl, 1);
          while ((Atomics.load(ctl, 0) - read | 0) < AHEAD) {
            const at = Atomics.load(ctl, 0), [l, r] = e.render(BLOCK), i = (at >>> 0) % size;
            sound.set(l, i); sound.set(r, size + i); Atomics.store(ctl, 0, at + BLOCK | 0); read = Atomics.load(ctl, 1);
          }
          Atomics.store(ctl, 3, 1);
          const w = Atomics.waitAsync(ctl, 1, read, 5); if (w.async) await w.value;
          if (++turns % 4 === 0) await others();
        }
      } finally { running = false; Atomics.store(ctl, 3, 2); }
    }
    const jobs = {
      open(m) { ctl = new Int32Array(m.ctl); sound = new Float32Array(m.sound); size = sound.length / 2; rate = m.rate; const x = new Engine(m.wasm), r = x.roms(m.files); if (!r.missing.length) e = x; return r; },
      factory: () => e.factory(),
      start(m) { e.start(m.ram, rate); },
      load(m) { if (running) Atomics.store(ctl, 3, 0); return e.load(m); },   // the short pause of the sound is no fault
      reset() { e.reset(); },
      midi(m) { e.midi(m.data); run().catch(x => root.postMessage({ failed: String(x.message || x) })); }
    };
    root.onmessage = ({ data: m }) => {
      try { const r = jobs[m.job](m); if (m.id) root.postMessage({ id: m.id, r }); }
      catch (x) { root.postMessage(m.id ? { id: m.id, error: String(x.message || x), refused: x.refused } : { failed: String(x.message || x) }); }
    };
  }
  return { Engine, thread, SAMPLE_RAM, SLOT };
});
