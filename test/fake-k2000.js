/*
 * A stand-in for the MIDI side of a K2000, for tests. It follows chapter 30 of the Musician's Guide and
 * what a real K2000 with OS 3.87 did (DIR reports 2 bytes less than READ sends). It makes no sound.
 * It does not use app/k2-sysex.js, so that a mistake there is not repeated here.
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.FakeK2000 = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return class FakeK2000 {
    /** reply(bytes) gets the answers */
    constructor(reply, delay) {
      this.reply = reply; this.delay = delay || 0;
      this.objects = new Map();   // "type.id" -> { name, data, ram }
      this.log = []; this.notes = []; this.selected = 1; this.bank = 0;
      this.editing = null; this.silent = false; this.refuse = null; this.dropNext = 0; this.damage = false;
    }
    put(type, id, name, data, ram) { this.objects.set(type + '.' + id, { name, data: Uint8Array.from(data), ram: ram !== false }); }
    get(type, id) { return this.objects.get(type + '.' + id); }
    receive(m) {
      m = Array.from(m);
      if (m.some((b, i) => i && i < m.length - 1 && b > 127)) throw new Error('data byte over 127');
      if ((m[0] & 0xf0) === 0xc0) { if (m[1] >= 100 && m[1] < 110) this.bank = m[1] - 100; else if (m[1] < 100) { this.selected = this.bank * 100 + m[1]; this.log.push('PC ' + this.selected); } return; }
      if ((m[0] & 0xf0) === 0x90 || (m[0] & 0xf0) === 0x80) { this.notes.push([(m[0] & 0xf0) === 0x90 ? 'on' : 'off', m[1], m[0] & 15]); return; }
      if (m[0] !== 0xf0 || m[1] !== 7 || m[3] !== 0x78 || m[m.length - 1] !== 0xf7) throw new Error('not a K2000 message');
      if (this.silent || m[2] !== 0) return;
      const msg = m[4], type = m[5] * 128 + m[6], id = m[7] * 128 + m[8], o = this.get(type, id), n3 = p => m[p] * 16384 + m[p + 1] * 128 + m[p + 2], v3 = v => [v >> 14, v >> 7 & 127, v & 127];
      const head = [m[5], m[6], m[7], m[8]], out = (t, b) => { if (this.dropNext > 0) { this.dropNext--; return; } setTimeout(() => this.reply(Uint8Array.from([0xf0, 7, 0, 0x78, t, ...b, 0xf7])), this.delay); };
      const name = s => [...s].map(c => c.charCodeAt(0)).concat(0);
      const unpack = p => { const b = m.slice(p, -2), d = []; for (let i = 0; i < b.length; i += 2) { if (b[i] > 15 || b[i + 1] > 15) throw new Error('not a nibble'); d.push(b[i] * 16 + b[i + 1]); } return { d, ok: b.reduce((x, y) => x + y, 0) % 128 === m[m.length - 2] }; };
      const nak = (off, size, code) => out(3, [...head, ...off, ...size, code]);
      this.log.push({ 1: 'LOAD', 4: 'DIR', 9: 'WRITE', 10: 'READ' }[msg] + ' ' + type + ' ' + id);
      if (msg === 4) return out(5, o ? [...head, ...v3(o.data.length - 2), o.ram ? 1 : 0, ...name(o.name)] : [...head, 0, 0, 0, 0, 0]);
      if (msg === 10) { if (!o) return; const b = [...o.data].flatMap(x => [x >> 4, x & 15]); return out(9, [...head, ...v3(o.data.length), 0, ...name(o.name), 0, ...b, b.reduce((x, y) => x + y, 0) % 128]); }
      if (msg === 1) {
        const off = m.slice(9, 12), size = m.slice(12, 15), at = n3(9), { d, ok } = unpack(16);
        if (!o) return nak(off, size, 4);
        if (this.editing === id) return nak(off, size, 1);
        if (!ok) return nak(off, size, 2);
        if (!o.ram || d.length !== n3(12) || at + d.length > o.data.length) throw new Error('LOAD outside the object');
        o.data.set(d, at); return out(2, [...head, ...off, ...size]);
      }
      if (msg === 9) {
        const size = m.slice(9, 12), e = m.indexOf(0, 13), nm = String.fromCharCode(...m.slice(13, e)), { d, ok } = unpack(e + 2);
        if (m[12] !== 0 || m[e + 1] !== 0) throw new Error('mode or form');
        if (this.refuse) return nak([0, 0, 0], size, this.refuse);
        if (this.editing === id) return nak([0, 0, 0], size, 1);
        if (!ok) return nak([0, 0, 0], size, 2);
        if (d.length !== n3(9)) throw new Error('size');
        if (this.damage) d[20] ^= 1;
        this.put(type, id, nm, d); return out(2, [...head, 0, 0, 0, ...size]);
      }
      throw new Error('message ' + msg + ' must not be sent');
    }
  };
});
