/* KurzFiler — gives the sound of the sound engine (k2-engine.js) to the computer, on the audio thread. GPL v3 or later. */
registerProcessor('k2-engine-out', class extends AudioWorkletProcessor {
  constructor(o) { super(); const p = o.processorOptions; this.ctl = new Int32Array(p.ctl); this.sound = new Float32Array(p.sound); this.size = this.sound.length / 2; }
  process(_, [out]) {
    const n = out[0].length, c = this.ctl, at = Atomics.load(c, 1), have = Atomics.load(c, 0) - at | 0;
    if (have < n) { if (Atomics.load(c, 3) === 1) Atomics.add(c, 2, 1); return true; }
    const i = (at >>> 0) % this.size;
    out[0].set(this.sound.subarray(i, i + n)); if (out[1]) out[1].set(this.sound.subarray(this.size + i, this.size + i + n));
    Atomics.store(c, 1, at + n | 0); Atomics.notify(c, 1);
    return true;
  }
});
