/*
 * KurzFiler for macOS — MIDI System Exclusive messages of the K2000, and the session that keeps
 * a copy of the edited program in the instrument. No dependencies; works in Node and in the browser.
 * Source: K2000 Series Musician's Guide, chapter 30. GPL v3 or later.
 *
 * Samples come through the MIDI Sample Dump Standard, which the K2000 also has (chapter 29).
 *
 * Safety: this file has no messages that delete or move objects. Session writes only to a number that was free, or
 * that still holds the copy it wrote there before. The exceptions are saveProgram with an original and replaceObject: the user
 * asked to replace that object, and the K2000 must still have it unchanged. While a keymap is edited, its copy has a number of its own under the same rule. A sample dump to a number that is in use would replace the sample, so sendSample makes
 * sure that the number is free.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./k2-objects.js'));
  else root.K2X = factory(root.K2O);
})(typeof self !== 'undefined' ? self : this, function (O) {
  'use strict';
  const { KEYMAP_HEAD, keymapSize } = O;
  const MSG = { DUMP: 0, LOAD: 1, DACK: 2, DNAK: 3, DIR: 4, INFO: 5, WRITE: 9, READ: 10, DIRBANK: 12, ENDOFBANK: 13, MEMORY: 18, MEMORYREPLY: 19 };
  const TYPE = { PROGRAM: 132, KEYMAP: 133, SAMPLE: 134, SETUP: 135, EFFECT: 113 };
  const KIND = { 132: 'Program', 133: 'Keymap', 134: 'Sample', 135: 'Setup', 113: 'Effect' };
  const NAK = { EDITED: 1, CHECKSUM: 2, RANGE: 3, NOT_FOUND: 4, FULL: 5 };

  // ---------------------------------------------------------------- messages
  /** a number as n MIDI bytes of 7 bits, high part first */
  const split = (v, n) => Array.from({ length: n }, (_, i) => (v >>> (7 * (n - 1 - i))) & 127);
  const join = a => a.reduce((x, b) => x * 128 + b, 0);
  /** the K2000 has only ASCII names of up to 16 characters */
  const asciiName = s => [...String(s)].map(c => { const n = c.codePointAt(0); return n >= 32 && n < 127 ? c : '_'; }).join('').slice(0, 16).trimEnd();
  const checksum = bytes => bytes.reduce((a, b) => a + b, 0) & 127;
  const nibbles = data => { const out = []; for (const b of data) out.push(b >> 4, b & 15); return out; };
  const text = s => [...asciiName(s)].map(c => c.charCodeAt(0)).concat(0);

  const message = (dev, type, body) => [0xf0, 0x07, dev, 0x78, type, ...body, 0xf7];
  const object = (type, id) => [...split(type, 2), ...split(id, 2)];
  const dir = (dev, type, id) => message(dev, MSG.DIR, object(type, id));
  const readObject = (dev, type, id) => message(dev, MSG.READ, [...object(type, id), 0]);
  /** asks for an INFO message for each object of a bank (0 to 9), in RAM and ROM, and then ENDOFBANK */
  const dirBank = (dev, type, bank) => message(dev, MSG.DIRBANK, [...split(type, 2), bank, 0]);
  const dump = (dev, type, id, offset, size) => message(dev, MSG.DUMP, [...object(type, id), ...split(offset, 3), ...split(size, 3), 0]);
  function load(dev, type, id, offset, data) {
    const d = nibbles(data);
    return message(dev, MSG.LOAD, [...object(type, id), ...split(offset, 3), ...split(data.length, 3), 0, ...d, checksum(d)]);
  }
  function write(dev, type, id, name, data) {
    const d = nibbles(data);
    return message(dev, MSG.WRITE, [...object(type, id), ...split(data.length, 3), 0, ...text(name), 0, ...d, checksum(d)]);
  }
  /** asks for the free memory. The guide does not describe this message; it was found in the code of OS 3.87. */
  const memory = dev => message(dev, MSG.MEMORY, []);
  /** reads a message from the K2000; null if it is something else */
  function parse(m) {
    if (m.length < 9 || m[0] !== 0xf0 || m[1] !== 0x07 || m[3] !== 0x78 || m[m.length - 1] !== 0xf7) return null;
    if (m[4] === MSG.ENDOFBANK) return { dev: m[2], msg: m[4], type: join(m.slice(5, 7)), bank: m[7] };
    if (m[4] === MSG.MEMORYREPLY && m.length === 12) return { dev: m[2], msg: m[4], objects: join(m.slice(5, 8)) * 1024, words: join(m.slice(8, 11)) * 1024 };
    if (m.length < 10) return null;
    const r = { dev: m[2], msg: m[4], type: join(m.slice(5, 7)), id: join(m.slice(7, 9)) };
    if (r.msg === MSG.DACK || r.msg === MSG.DNAK) {
      r.offset = join(m.slice(9, 12)); r.size = join(m.slice(12, 15));
      if (r.msg === MSG.DNAK) r.code = m[15];
      return r;
    }
    if (r.msg === MSG.LOAD) { r.offset = join(m.slice(9, 12)); r.size = join(m.slice(12, 15)); return binary(r, m, 15); }
    if (r.msg !== MSG.INFO && r.msg !== MSG.WRITE) return r;
    r.size = join(m.slice(9, 12));
    let p = 13, e = p;
    while (e < m.length - 1 && m[e] !== 0) e++;
    r.name = String.fromCharCode(...m.slice(p, e)); p = e + 1;
    if (r.msg === MSG.INFO) { r.inRam = m[12] === 1; return r; }
    return binary(r, m, p);
  }
  /** the data at the end of a message, from the byte that tells its form */
  function binary(r, m, p) {
    const form = m[p++], body = m.slice(p, m.length - 2);
    r.ok = form === 0 && body.length % 2 === 0 && checksum(body) === m[m.length - 2];
    r.data = new Uint8Array(body.length >> 1);
    for (let i = 0; i < r.data.length; i++) r.data[i] = body[2 * i] << 4 | body[2 * i + 1];
    return r;
  }
  // ---------------------------------------------------------------- MIDI sample dump
  const SDS = { HEADER: 1, PACKET: 2, REQUEST: 3, WAIT: 0x7c, CANCEL: 0x7d, NAK: 0x7e, ACK: 0x7f }, PACKET_WORDS = 40;
  const sds = (dev, type, ...body) => [0xf0, 0x7e, dev, type, ...body, 0xf7];
  const low = a => a.reduceRight((x, b) => x * 128 + b, 0); // these messages have the low part first
  /** The K2000 adds 1 to the number of a request (guide, chapter 29). The 4 bits above it select the header of the sample. */
  const dumpNumber = (id, index) => (id - 1) | index << 10;
  const lowFirst = (v, n) => Array.from({ length: n }, (_, i) => v >> 7 * i & 127);
  /** the start of a dump to the K2000. It has no loop here, because the header of the sample is written afterwards. */
  const dumpHeader = (dev, id, frames, period) => sds(dev, SDS.HEADER, ...lowFirst(id - 1, 2), 16, ...lowFirst(period, 3), ...lowFirst(frames, 3), ...lowFirst(frames - 1, 3), ...lowFirst(frames - 1, 3), 0x7f);
  /** packet n of a dump; data has 16 bits for each word, high byte first */
  function dumpPacket(dev, n, data) {
    const b = [0x7e, dev, SDS.PACKET, n & 127];
    for (let i = 0, at = 2 * n * PACKET_WORDS; i < PACKET_WORDS; i++, at += 2) { const w = at < data.length ? (data[at] << 8 | data[at + 1]) ^ 0x8000 : 0x8000; b.push(w >> 9, w >> 2 & 127, w << 5 & 127); }
    return [0xf0, ...b, b.reduce((x, y) => x ^ y, 0), 0xf7];
  }
  const MAX_DUMP = 0x1fffff; // words in one dump
  /** reads a sample dump message; null if it is something else */
  function parseDump(m) {
    if (m.length < 6 || m[0] !== 0xf0 || m[1] !== 0x7e || m[m.length - 1] !== 0xf7) return null;
    if (m[3] === SDS.HEADER && m.length === 21) return { sds: SDS.HEADER, number: low(m.slice(4, 6)), bits: m[6], period: low(m.slice(7, 10)), length: low(m.slice(10, 13)) };
    if (m[3] >= SDS.WAIT && m.length === 6) return { sds: m[3], packet: m[4] };
    if (m[3] !== SDS.PACKET || m.length !== 127) return null;
    const words = new Uint16Array(PACKET_WORDS); // 16 bits, from the top of 3 bytes of 7 bits; 8000h is silence
    for (let i = 0; i < PACKET_WORDS; i++) words[i] = (m[5 + 3 * i] << 9 | m[6 + 3 * i] << 2 | m[7 + 3 * i] >> 5) ^ 0x8000;
    return { sds: SDS.PACKET, packet: m[4], ok: m.slice(1, 125).reduce((x, b) => x ^ b, 0) === m[125], words };
  }
  /** about how long a sample takes, in seconds: 127 bytes for 40 words, and the answer */
  const dumpSeconds = frames => Math.ceil(frames / PACKET_WORDS) * 0.047;

  /** Two program changes: 100 to 109 for the bank, then 0 to 99. The types Extended and Kurzweil both accept this. */
  const selectProgram = (channel, id) => [[0xc0 | channel, 100 + Math.floor(id / 100)], [0xc0 | channel, id % 100]];

  // ---------------------------------------------------------------- comparing programs
  /*
   * Over MIDI, the K2000 (OS 3.87) reads and sends programs only in a form in which every segment is there, in this
   * order: 48 bytes, then 224 bytes for each layer, then a zero word. A file leaves out segments that are not used.
   * If one is left out in a message, the K2000 accepts it but drops everything after the gap.
   */
  const HEAD = [[8, 15], [17, 7], [25, 3], [21, 7], [27, 3], [15, 7]];
  const LAYER = [[9, 15], [16, 7], [17, 7], [24, 3], [25, 3], [20, 7], [21, 7], [26, 3], [27, 3], [32, 15], [33, 15], [34, 15], [35, 15], [64, 31], [80, 15], [81, 15], [82, 15], [83, 15]];
  const HEAD_SIZE = 48, LAYER_SIZE = 224;
  const ALWAYS = new Set([8, 9, 32, 33, 64, 80, 81, 82, 83]); // a file always has these
  const SHARED = new Set([17, 25, 21, 27]); // used for the program or for each layer, as Globals says; the K2000 clears the others
  const OLD_HEAD = { 16: 17, 24: 25, 20: 21, 25: 27 }; // the tags of the global segments in programs of mode 1
  /** the bytes of a program in the form of the K2000 */
  function programBytes(prog) {
    const parts = [[]];
    for (const s of prog.segs) { if (s.tag === 9) parts.push([]); parts[parts.length - 1].push(s); }
    const old = parts[0][0].data[0] === 1, globals = (parts[0][0].data[2] & 4) !== 0, out = [];
    parts.forEach((segs, i) => {
      const order = i ? LAYER : HEAD, tagOf = s => !i && old ? OLD_HEAD[s.tag] || s.tag : s.tag;
      const extra = segs.find(s => !order.some(o => o[0] === tagOf(s))); if (extra) throw new LiveError('This program has a part (' + extra.tag + ') that the K2000 does not know.');
      for (const [tag, len] of order) {
        const s = segs.find(x => tagOf(x) === tag), unused = SHARED.has(tag) && globals === i > 0;
        out.push(tag, ...(s && !unused ? s.data : new Uint8Array(len)));
      }
    });
    out[1] = old ? 2 : out[1];
    out.push(0, 0);
    return Uint8Array.from(out);
  }
  /** the segments of a program that the K2000 sent, without the unused ones, as in a file; null if it is in another form */
  function fileSegments(data) {
    const segs = [], layers = data[2]; let p = 0;
    if (data.length !== HEAD_SIZE + LAYER_SIZE * layers + 2 || data[p] !== 8) return null;
    for (let i = 0; i <= layers; i++) for (const [tag, len] of i ? LAYER : HEAD) {
      if (data[p] !== tag) return null;
      const d = data.slice(p + 1, p + 1 + len); p += 1 + len;
      if (ALWAYS.has(tag) || d.some(x => x)) segs.push({ tag, data: d });
    }
    return data[p] || data[p + 1] ? null : segs;
  }
  /** where two programs differ, for the log */
  function differences(sent, back) {
    const at = []; for (let i = 0; i < Math.max(sent.length, back.length) && at.length < 12; i++) if (sent[i] !== back[i]) at.push(i + ': ' + (sent[i] ?? '-') + ' > ' + (back[i] ?? '-'));
    return at.join(', ');
  }
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  /** the K2000 can add a byte at the end of an object */
  const startsWith = (back, data) => back.length - data.length <= 1 && back.length >= data.length && data.every((v, i) => v === back[i]);
  /** the first and last changed byte, widened to whole words; null if nothing changed */
  function changedSpan(a, b) {
    let lo = 0, hi = a.length - 1;
    while (lo <= hi && a[lo] === b[lo]) lo++;
    if (lo > hi) return null;
    while (a[hi] === b[hi]) hi--;
    return [lo & ~1, Math.min(a.length, (hi | 1) + 1)];
  }

  // ---------------------------------------------------------------- session
  // Where a copy can go, in the order of the search. With the Orchestral and Contemporary ROMs, 600 to 999 are full of
  // built-in programs and 200 to 599 are free, so those come before the rest of the ROM banks: each number takes 20 ms.
  const SLOT_RANGES = [[999, 900], [599, 200], [899, 600]];
  const slots = function* () { for (const [from, to] of SLOT_RANGES) for (let id = from; id >= to; id--) yield id; };
  const isSlot = id => SLOT_RANGES.some(([from, to]) => id <= from && id >= to);
  const KEYMAP_COPY = 'KurzFiler Edit'; // the name of the copy of a keymap. No keymap of a file is looked for under it.
  const MAX_SPAN = 16;            // larger changes are sent as a whole program, so that the K2000 never has half of one
  const WHOLE = 1024, PART = 256; // programs over 1024 bytes are read back in parts of 256 bytes
  const BYTES_PER_MS = 3.125;     // speed of MIDI
  class LiveError extends Error { }

  /**
   * opts: { send(bytes), dev, channel, reselect, saved, savedKeymap, status(state, detail), sent(), store(saved), storeKeymap(saved), log(text), times }
   * States: searching, sending, ready, blocked (the program is open in the editor of the K2000), stopped.
   */
  class Session {
    constructor(opts) {
      this.o = opts;
      this.t = Object.assign({ answer: 3000, retry: 1500, select: 150 }, opts.times);
      this.slot = null; this.want = null;
      this.have = null;           // what the K2000 has: { name, data }
      this.info = null;           // how the K2000 describes our copy, to notice if something else is there
      this.verified = false; this.stopped = false;
      this.keymapSlot = null; this.keymapInfo = null; this.keymapHave = null; this.keymapWant = null; this.keymapVerified = false; // the same for the copy of a keymap
      this._waiting = null; this._queue = Promise.resolve(); this._pumping = false;
      this._timers = new Set(); this._selectTimer = null; this._selectedAt = -Infinity;
    }
    _log(t) { if (this.o.log) this.o.log(t); }
    _status(s, detail) { if (!this.stopped) this.o.status(s, detail); }
    _later(ms, fn) { const t = setTimeout(() => { this._timers.delete(t); if (!this.stopped) fn(); }, ms); this._timers.add(t); return t; }

    /** call this with every message that arrives */
    receive(bytes) {
      const m = Array.from(bytes), r = parse(m) || parseDump(m); if (!r) return;
      if (this._waiting && this._waiting.match(r)) { const w = this._waiting; this._waiting = null; clearTimeout(w.timer); w.done(r); }
    }
    /** sends one message and waits for its answer; null if there is none */
    _ask(bytes, match, answerBytes) {
      return new Promise(resolve => {
        const ms = this.t.answer + (bytes.length + (answerBytes || 0)) / BYTES_PER_MS;
        const w = this._waiting = { match, done: resolve };
        w.restart = () => { clearTimeout(w.timer); w.timer = setTimeout(() => { this._waiting = null; resolve(null); }, ms); };
        w.restart();
        this.o.send(bytes);
      });
    }
    /** one job after another, because only one question can be open at a time */
    _exclusive(fn) {
      const job = this._queue.then(() => { if (this.stopped) throw new LiveError('stopped'); return fn(); });
      this._queue = job.catch(() => { });
      return job;
    }
    async _dir(type, id) {
      const match = r => r.msg === MSG.INFO && r.type === type && r.id === id;
      const r = await this._ask(dir(this.o.dev, type, id), match) || (this.stopped ? null : await this._ask(dir(this.o.dev, type, id), match));
      if (this.stopped) throw new LiveError('stopped');
      if (!r) throw new LiveError('The K2000 does not answer. Check the two MIDI cables, the MIDI interface and the SysEx ID in MIDI Settings.');
      return r;
    }
    /** all bytes of an object: { ok, data }, or null. Large ones in parts, because a K2000 did not deliver 7 KB in one message. */
    async _fetch(type, id, size) {
      if (size <= WHOLE) { const r = await this._read(type, id); if (r || this.stopped) return r; this._log('READ ' + id + ': no answer, reading it in parts'); }
      const data = new Uint8Array(size);
      for (let at = 0; at < size; at += PART) {
        const n = Math.min(PART, size - at), r = await this._part(type, id, at, n);
        if (!r) { this._log('DUMP ' + id + ' offset ' + at + ': no answer'); return null; }
        if (!r.ok || r.data.length !== n) { this._log('DUMP ' + id + ' offset ' + at + ': ' + r.data.length + ' bytes, checksum ' + (r.ok ? 'right' : 'wrong')); return { ok: false, data: data.slice(0, at) }; }
        data.set(r.data, at);
      }
      return { ok: true, data };
    }
    async _part(type, id, at, n) {
      const match = r => r.msg === MSG.LOAD && r.type === type && r.id === id && r.offset === at; let r = null;
      for (let i = 0; i < 2 && !(r && r.ok && r.data.length === n) && !this.stopped; i++) r = await this._ask(dump(this.o.dev, type, id, at, n), match, 2 * n + 20);
      return r;
    }
    _read(type, id) { return this._ask(readObject(this.o.dev, type, id), r => r.msg === MSG.WRITE && r.type === type && r.id === id, 24000); }
    /** all bytes of a program, with the zero word at the end that DIR does not count and DUMP does not send */
    async _program(id, info) {
      const r = await this._fetch(TYPE.PROGRAM, id, info.size); if (!r) return null;
      return (r.data.length - HEAD_SIZE) % LAYER_SIZE ? r : { ok: r.ok, data: Uint8Array.from([...r.data, 0, 0]) };
    }

    // -------------------------------------------------------------- other objects that are in the K2000
    /** reads a keymap, an effect or the headers of a sample: { id, name, inRam, data }; null if it does not exist. Built-in ones have no data, unless rom is true. */
    loadObject(type, id, rom) { return this._exclusive(() => this._loadObject(type, id, rom)); }
    async _loadObject(type, id, rom) {
      const i = await this._dir(type, id); if (!i.size) return null;
      const o = { id, name: i.name.trimEnd(), inRam: i.inRam, data: null }; if (!i.inRam && !rom) return o;
      let r = null;
      for (let n = 0; n < 2 && !(r && r.ok) && !this.stopped; n++) {
        let size = i.size;
        if (type === TYPE.KEYMAP) { const head = await this._part(type, id, 0, KEYMAP_HEAD); if (!head || !head.ok) continue; size = keymapSize(head.data); }
        r = await this._fetch(type, id, size);
      }
      if (this.stopped) throw new LiveError('stopped');
      const kind = KIND[type] + ' ';
      if (!r || !r.ok) throw new LiveError(kind + id + ' did not arrive complete from the K2000. Try again.');
      this._log('Read ' + kind.toLowerCase() + id + ' "' + o.name + '", ' + r.data.length + ' bytes');
      o.data = r.data; return o;
    }
    /**
     * reads the data of one header of a sample: 16 bits, high byte first, as in a file. progress(frames, data) is
     * called for each packet; if it returns false, the dump stops and the result is null.
     */
    loadSound(id, index, frames, period, progress) {
      return this._exclusive(async () => {
        const dev = this.o.dev, number = dumpNumber(id, index), name = 'Sample ' + id + (index ? ', part ' + (index + 1) : '');
        const ask = () => this._ask(sds(dev, SDS.REQUEST, number & 127, number >> 7), r => r.sds === SDS.HEADER && r.number === number);
        const head = await ask() || (this.stopped ? null : await ask());
        if (this.stopped) throw new LiveError('stopped');
        this._log('Sample dump ' + id + ' header ' + index + ': ' + (head ? head.length + ' words, period ' + head.period : 'no answer'));
        const cancel = n => this.o.send(sds(dev, SDS.CANCEL, n & 127));
        if (!head) throw new LiveError('The K2000 did not send the sound of sample ' + id + '.');
        if (head.bits !== 16 || head.length < frames || head.period !== period) { cancel(0); throw new LiveError(name + ' in the K2000 is not the one that its description says.'); }
        const data = new Uint8Array(2 * frames), last = Math.ceil(head.length / PACKET_WORDS);
        let answer = sds(dev, SDS.ACK, 0);
        for (let n = 0; n < last; n++) {
          const again = sds(dev, SDS.NAK, n & 127), before = answer; let r = null;
          for (let i = 0; i < 6 && !(r && r.ok) && !this.stopped; i++) {
            r = await this._ask(answer, x => x.sds === SDS.PACKET && x.packet === (n & 127), 127);
            // after a silence, either the packet or the last answer was lost
            answer = r || i % 2 === 0 ? again : before;
          }
          if (this.stopped) throw new LiveError('stopped');
          if (!r || !r.ok) { cancel(n); throw new LiveError(name + ' did not arrive complete from the K2000. Try again.'); }
          for (let i = 0, at = n * PACKET_WORDS; i < PACKET_WORDS && at < frames; i++, at++) { data[2 * at] = r.words[i] >> 8; data[2 * at + 1] = r.words[i] & 255; }
          answer = sds(dev, SDS.ACK, n & 127);
          if (progress && progress(Math.min(frames, (n + 1) * PACKET_WORDS), data) === false) { cancel(n); this._log('Sample dump stopped'); return null; }
        }
        this.o.send(answer);
        return data;
      });
    }

    // -------------------------------------------------------------- objects that a program needs in the K2000
    /** the free memory: { objects: bytes, words: 16-bit words of sample memory }, or null if the K2000 does not tell */
    memory() { return this._exclusive(async () => { const r = await this._ask(memory(this.o.dev), x => x.msg === MSG.MEMORYREPLY); if (this.stopped) throw new LiveError('stopped'); this._log('Free memory: ' + (r ? r.objects + ' bytes, ' + r.words + ' words for samples' : 'no answer')); return r && { objects: r.objects, words: r.words }; }); }
    async _mustBeFree(type, id) {
      const here = await this._dir(type, id), there = here.size ? here : (await this._list(type, Math.floor(id / 100))).find(i => i.id === id);
      if (there) throw new LiveError(KIND[type] + ' ' + id + ' is "' + there.name.trimEnd() + '" in the K2000. Nothing was written there. Try again.');
    }
    /** writes an object that is not a program, and reads it back; check(data) compares it. The caller made sure that the number can be used. */
    async _writeObject(type, id, name, data, check) {
      const what = KIND[type] + ' ' + id; let r = null;
      for (let n = 0; n < 3; n++) {
        r = await this._ask(write(this.o.dev, type, id, name, data), x => (x.msg === MSG.DACK || x.msg === MSG.DNAK) && x.type === type && x.id === id);
        this._log('WRITE ' + what + ' "' + name + '", ' + data.length + ' bytes: ' + this._answer(r));
        if (this.stopped) throw new LiveError('stopped');
        if (!r || r.code !== NAK.CHECKSUM) break;
      }
      if (r && r.msg === MSG.DNAK) throw new LiveError(r.code === NAK.FULL ? 'The program memory of the K2000 is full.' : r.code === NAK.EDITED ? 'The K2000 has ' + what.toLowerCase() + ' open in its own editor. Push EXIT there, and then save again.' : 'The K2000 refused ' + what.toLowerCase() + ' (code ' + r.code + ').');
      const back = await this._loadObject(type, id), good = !!back && back.inRam && back.name === asciiName(name) && check(back.data);
      this._log(what + (good ? ' is the same as sent' : ' is NOT the same as sent' + (back && back.data ? ': ' + differences(data, back.data) : '')));
      if (!good) throw new LiveError(what + ' did not arrive complete in the K2000. Delete it there, and then try again.');
    }
    /** writes a keymap or an effect to a free number. data is the form of a file, which is also the form in memory. */
    sendObject(type, id, name, data, check = back => startsWith(back, data)) {
      return this._exclusive(async () => { await this._mustBeFree(type, id); await this._writeObject(type, id, name, data, check); });
    }
    /**
     * Replaces an object that KurzFiler read or wrote before, but only if the K2000 still has it unchanged. original is
     * { name, data }. If the replacement goes wrong, the original is written back.
     */
    replaceObject(type, id, name, data, original) {
      return this._exclusive(async () => {
        const what = KIND[type] + ' ' + id, now = await this._loadObject(type, id);
        if (!now || !now.inRam || now.name !== original.name || !same(now.data, original.data)) throw new LiveError(what + ' in the K2000 is not the one that KurzFiler knows. It was not replaced. Save to a new number instead.');
        try { await this._writeObject(type, id, name, data, back => same(back, data)); }
        catch (e) {
          if (this.stopped) throw e;
          let kept = null; try { kept = await this._loadObject(type, id); } catch (x) { this._log(x.message); }
          let back = !!kept && kept.name === original.name && !!kept.data && same(kept.data, original.data);
          if (back) throw e; // the K2000 did not take the new version
          try { await this._writeObject(type, id, original.name, original.data, d => same(d, original.data)); back = true; } catch (x) { this._log(x.message); }
          throw new LiveError(back ? 'The new version did not arrive complete in the K2000. ' + what + ' has its previous version again.' : what + ' may be incomplete. Check it on the K2000.');
        }
      });
    }
    /**
     * Sends a sample to a free number. The K2000 makes a sample with one header from a sample dump. All the data goes there
     * in one dump, and then the real headers replace that one: body(address) makes them. progress(frames) is called for
     * each packet; if it returns false, the dump stops and the result is false.
     */
    sendSample(id, name, sound, period, body, progress) {
      return this._exclusive(async () => {
        const dev = this.o.dev, frames = sound.length / 2, answered = r => r.sds === SDS.ACK || r.sds === SDS.NAK || r.sds === SDS.CANCEL;
        if (frames > MAX_DUMP) throw new LiveError('Sample ' + id + ' is too large for MIDI.');
        await this._mustBeFree(TYPE.SAMPLE, id);
        if (!frames) { const b = body(0); await this._writeObject(TYPE.SAMPLE, id, name, b, back => startsWith(back, b)); return true; }
        const partly = async why => { const i = await this._dir(TYPE.SAMPLE, id); return new LiveError(why + (i.size ? ' Sample ' + id + ' "' + i.name.trimEnd() + '" in the K2000 is not complete. Delete it there.' : '')); };
        const ask = (bytes, n) => this._ask(bytes, r => {
          if (r.sds === SDS.WAIT) { this._waiting.restart(); return false; }
          return answered(r) && (r.sds !== SDS.ACK || r.packet === (n & 127));
        });
        const head = await ask(dumpHeader(dev, id, frames, period), 0); if (this.stopped) throw new LiveError('stopped');
        this._log('Sample dump to ' + id + ', ' + frames + ' words: ' + (!head ? 'no answer' : head.sds === SDS.ACK ? 'accepted' : 'refused'));
        if (!head) throw await partly('The K2000 did not answer the start of the sample.');
        if (head.sds !== SDS.ACK) throw await partly('The K2000 has not enough free memory for sample "' + name + '".');
        for (let n = 0, last = Math.ceil(frames / PACKET_WORDS); n < last; n++) {
          const bytes = dumpPacket(dev, n, sound); let r = null;
          for (let i = 0; i < 6 && !(r && r.sds !== SDS.NAK) && !this.stopped; i++) r = await ask(bytes, n); // the K2000 also accepts the last packet a second time
          if (this.stopped) throw new LiveError('stopped');
          if (!r || r.sds !== SDS.ACK) { this._log('Sample dump: packet ' + n + ' ' + (r ? 'refused' : 'no answer')); throw await partly('The sample did not arrive complete in the K2000.'); }
          if (progress && progress(Math.min(frames, (n + 1) * PACKET_WORDS)) === false && n < last - 1) { this.o.send(sds(dev, SDS.CANCEL, n & 127)); this._log('Sample dump stopped'); return false; }
        }
        // the K2000 accepts a packet with a wrong checksum, but then it adds "!" to the name
        const made = await this._loadObject(TYPE.SAMPLE, id), v = made && made.data && made.data.length >= 44 ? new DataView(made.data.buffer, made.data.byteOffset) : null;
        if (!v || made.name !== 'New Sample' || v.getInt16(2) !== 0 || v.getInt32(32) - v.getInt32(20) !== frames - 1) { this._log('Sample ' + id + ' "' + (made && made.name) + '" is not as expected'); throw await partly('The sample did not arrive complete in the K2000.'); }
        const b = body(v.getInt32(20));
        await this._writeObject(TYPE.SAMPLE, id, name, b, back => startsWith(back, b));
        return true;
      });
    }

    // -------------------------------------------------------------- programs that are in the K2000
    /** the objects of one bank: [{ id, name, size, inRam }] in the order of their numbers */
    list(type, bank) { return this._exclusive(() => this._list(type, bank)); }
    async _list(type, bank) {
      const found = new Map();
      const add = r => { if (r.size) found.set(r.id, { id: r.id, name: r.name.trimEnd(), size: r.size, inRam: r.inRam }); };
      if (!this.noBanks) {
        const end = await this._ask(dirBank(this.o.dev, type, bank), r => {
          if (r.msg === MSG.INFO && r.type === type && Math.floor(r.id / 100) === bank) { add(r); this._waiting.restart(); }
          return r.msg === MSG.ENDOFBANK && r.type === type && r.bank === bank;
        });
        if (this.stopped) throw new LiveError('stopped');
        this._log('DIRBANK ' + bank + ': ' + found.size + ' objects' + (end ? '' : ', but no end. Asking for each number.'));
        if (!end) this.noBanks = true;
      }
      if (this.noBanks) { found.clear(); for (let id = bank * 100; id < bank * 100 + 100; id++) if (id) add(await this._dir(type, id)); }
      return [...found.values()].sort((a, b) => a.id - b.id);
    }
    /** reads a program: { id, name, inRam, data, segs } */
    loadProgram(id) {
      return this._exclusive(async () => {
        const i = await this._dir(TYPE.PROGRAM, id);
        if (!i.size) throw new LiveError('Program ' + id + ' is not in the K2000 any more.');
        let r = null;
        for (let n = 0; n < 2 && !(r && r.ok) && !this.stopped; n++) r = await this._program(id, i);
        if (this.stopped) throw new LiveError('stopped');
        if (!r || !r.ok) throw new LiveError('Program ' + id + ' did not arrive complete. Try again.');
        const segs = fileSegments(r.data);
        this._log('Read program ' + id + ' "' + i.name.trimEnd() + '", ' + r.data.length + ' bytes' + (segs ? '' : ', in a form that is not known: ' + Array.from(r.data, b => b.toString(16).padStart(2, '0')).join(' ')));
        if (!segs) throw new LiveError('Program ' + id + ' has a form that KurzFiler does not know.');
        return { id, name: i.name.trimEnd(), inRam: i.inRam, data: r.data, segs };
      });
    }
    /**
     * The first free number from a number to 999, or null. The list of the bank and the number itself must both say that
     * it is free. allowed(id) can leave out numbers that the type does not have.
     */
    firstFree(from, type = TYPE.PROGRAM, allowed = () => true) {
      return this._exclusive(async () => {
        for (let bank = Math.floor(from / 100); bank <= 9; bank++) {
          const used = new Set((await this._list(type, bank)).map(i => i.id));
          for (let id = Math.max(from, bank * 100); id < bank * 100 + 100; id++)
            if (allowed(id) && !used.has(id) && !(await this._dir(type, id)).size) return id;
        }
        return null;
      });
    }
    /**
     * Saves a program under a number that is free. With an original { id, name, data }, it replaces that program,
     * but only if the K2000 still has it unchanged, and only after a copy of the new version arrived complete.
     * If the replacement goes wrong, the original is written back.
     */
    saveProgram(id, name, data, original) {
      return this._exclusive(async () => {
        const w = { name: asciiName(name) || 'KurzFiler', data }, here = await this._dir(TYPE.PROGRAM, id);
        if (!original) {
          const there = here.size ? here : (await this._list(TYPE.PROGRAM, Math.floor(id / 100))).find(i => i.id === id);
          this._log('Program ' + id + (there ? ' is in use: "' + there.name.trimEnd() + '"' : ' is free'));
          if (there) throw new LiveError('Program ' + id + ' is "' + there.name.trimEnd() + '" in the K2000. Nothing was saved. Choose a number that is free.');
        } else {
          const now = here.size && here.inRam && here.name.trimEnd() === original.name ? await this._program(id, here) : null;
          if (this.stopped) throw new LiveError('stopped');
          if (!now || !now.ok || !same(now.data, original.data)) throw new LiveError('Program ' + id + ' in the K2000 is not the one that KurzFiler read. It was not replaced. Save to a new number instead.');
          const r = await this._bring(() => w, false);
          if (this.stopped) throw new LiveError('stopped');
          if (r === 'blocked') throw new LiveError('The K2000 has program ' + this.slot + ' open in its own editor. Push EXIT there until you see Program mode, and then save again.');
          const copy = await this._program(this.slot, await this._dir(TYPE.PROGRAM, this.slot));
          if (this.stopped) throw new LiveError('stopped');
          if (!copy || !copy.ok || !same(copy.data, w.data)) throw new LiveError('A test copy did not arrive complete in the K2000. Program ' + id + ' was not changed.');
        }
        const why = await this._put(id, w);
        if (why === null) return;
        if (!original) throw new LiveError(why + (this.stopped ? '' : ' Program ' + id + ' may be incomplete. Check it on the K2000.'));
        const kept = ' The new version is in program ' + this.slot + '.';
        let back = null; try { if (!this.stopped) back = await this._holds(id, original) || await this._put(id, original) === null; } catch (e) { this._log(e.message); }
        throw new LiveError(back ? why + ' Program ' + id + ' has its original version again.' + kept : why + ' Program ' + id + ' may be incomplete. Check it on the K2000.' + kept);
      });
    }
    async _holds(id, w) {
      const i = await this._dir(TYPE.PROGRAM, id); if (!i.size || i.name.trimEnd() !== w.name.trimEnd()) return false;
      const r = await this._program(id, i); return !!r && r.ok && same(r.data, w.data);
    }
    /** writes a program and compares it; null if all is well, or what went wrong */
    async _put(id, w) {
      let r = null;
      for (let n = 0; n < 3; n++) {
        r = await this._ask(write(this.o.dev, TYPE.PROGRAM, id, w.name, w.data), x => (x.msg === MSG.DACK || x.msg === MSG.DNAK) && x.type === TYPE.PROGRAM && x.id === id);
        this._log('WRITE ' + id + ' "' + w.name + '", ' + w.data.length + ' bytes: ' + this._answer(r));
        if (this.stopped) return 'The connection to the K2000 stopped.';
        if (!r || r.code !== NAK.CHECKSUM) break;
      }
      if (r && r.msg === MSG.DNAK) return r.code === NAK.EDITED ? 'The K2000 has this program open in its own editor. Push EXIT there, and then save again.' : r.code === NAK.FULL ? 'The program memory of the K2000 is full.' : 'The K2000 refused the program (code ' + r.code + ').';
      const good = await this._holds(id, w); this._log('Program ' + id + (good ? ' is the same as sent' : ' is NOT the same as sent'));
      return good ? null : 'The program did not arrive complete in the K2000.';
    }

    /** describes another object of the K2000: { size, name, inRam }; the size is 0 if it does not exist */
    describe(type, id) { return this._exclusive(() => this._dir(type, id)); }

    async _findSlot() {
      this._status('searching');
      const s = this.o.saved;
      if (s && isSlot(s.id)) {
        const i = await this._dir(TYPE.PROGRAM, s.id);
        if (i.size && i.inRam && i.name.trimEnd() === s.name) {
          const r = await this._program(s.id, i);
          if (r && r.ok && same(r.data, Uint8Array.from(s.data))) { this.info = i; this._log('Using program ' + s.id + ' again; it still holds the last copy.'); return s.id; }
        }
      }
      for (const id of slots()) {
        const i = await this._dir(TYPE.PROGRAM, id);
        if (this.stopped) throw new LiveError('stopped');
        if (!i.size) { this._log('Program ' + id + ' is free.'); return id; }
      }
      throw new LiveError('The K2000 has no free program number from 200 to 999. Delete a program there that you do not need.');
    }
    /** the number for the copy of the keymap that is edited: the one of the last time if it still has that copy, or a free one */
    findKeymapSlot() {
      return this._exclusive(async () => {
        if (this.keymapSlot !== null) return this.keymapSlot;
        const s = this.o.savedKeymap, type = TYPE.KEYMAP;
        if (s && isSlot(s.id)) {
          const i = await this._dir(type, s.id);
          if (i.size && i.inRam && i.name.trimEnd() === KEYMAP_COPY) {
            const data = Uint8Array.from(s.data), there = await this._loadObject(type, s.id);
            if (there && O.sameKeymapData(data, there.data)) { this._log('Using keymap ' + s.id + ' again; it still holds the last copy.'); this.keymapInfo = i; this.keymapHave = data; return this.keymapSlot = s.id; }
          }
        }
        let bank = null, used = null;
        for (const id of slots()) {
          if (bank !== Math.floor(id / 100)) { bank = Math.floor(id / 100); used = new Set((await this._list(type, bank)).map(i => i.id)); }
          if (!used.has(id) && !(await this._dir(type, id)).size) { this._log('Keymap ' + id + ' is free.'); return this.keymapSlot = id; }
        }
        throw new LiveError('The K2000 has no free keymap number from 200 to 999. Delete a keymap there that you do not need.');
      });
    }
    /** makes the copy of the keymap the same as the wanted one: 'same', 'changed' or 'blocked' */
    async _bringKeymap() {
      const type = TYPE.KEYMAP; let changed = false;
      for (let tries = 0; ;) {
        const data = this.keymapWant, id = this.keymapSlot;
        if (!data || id === null || (this.keymapHave && same(this.keymapHave, data))) return changed ? 'changed' : 'same';
        this._status('sending');
        const i = await this._dir(type, id), info = this.keymapInfo;
        if (i.size && !(info && i.inRam && i.size === info.size && i.name === info.name)) throw new LiveError('Keymap ' + id + ' in the K2000 is not the copy that KurzFiler made. It was not replaced. Start again to use another number.');
        const r = await this._ask(write(this.o.dev, type, id, KEYMAP_COPY, data), x => (x.msg === MSG.DACK || x.msg === MSG.DNAK) && x.type === type && x.id === id);
        this._log('WRITE Keymap ' + id + ', ' + data.length + ' bytes: ' + this._answer(r));
        if (this.stopped) throw new LiveError('stopped');
        if (r && r.msg === MSG.DNAK && r.code === NAK.EDITED) return 'blocked';
        if (r && r.msg === MSG.DNAK && r.code !== NAK.CHECKSUM) throw new LiveError(r.code === NAK.FULL ? 'The program memory of the K2000 is full.' : 'The K2000 refused the keymap (code ' + r.code + ').');
        const now = await this._dir(type, id); this.keymapInfo = now.size ? now : null;
        if (!r || r.msg === MSG.DNAK) { this.keymapHave = null; if (++tries > 3) throw new LiveError('The K2000 did not accept the keymap. Stop, and then start again.'); continue; }
        if (!this.keymapVerified) {
          const back = await this._loadObject(type, id), good = !!back && back.inRam && O.sameKeymapData(data, back.data);
          this._log('Keymap ' + id + (good ? ' is the same as sent' : ' is NOT the same as sent'));
          if (!good) throw new LiveError('The keymap that came back from the K2000 is not the same as the one that was sent. Nothing more was sent. Please keep the MIDI log.');
          this.keymapVerified = true;
        }
        tries = 0; changed = true; this.keymapHave = data;
        if (this.o.storeKeymap) this.o.storeKeymap({ id, data: Array.from(data) });
      }
    }
    /**
     * The program that the K2000 must have now, and the keymap (data in the form of a file) for the number of
     * findKeymapSlot, if the program plays one that is edited. Only the newest ones are sent, so this can be called at any speed.
     */
    follow(name, data, keymap) {
      this.want = { name: asciiName(name) || 'KurzFiler', data }; this.keymapWant = keymap || null;
      this._pump();
    }
    _pump() {
      if (this._pumping || this.stopped) return;
      this._pumping = true;
      this._exclusive(async () => {
        const keymap = await this._bringKeymap(), before = this.have, r = keymap === 'blocked' ? keymap : await this._bring(() => this.want, true);
        if (r === 'ok' && keymap === 'changed' && this.have === before) { if (this.o.reselect) this._select(); if (this.o.sent) this.o.sent(); }
        if (r === 'blocked') { this._status('blocked'); this._later(this.t.retry, () => this._pump()); }
        else if (r === 'ok') this._status('ready');
      }).catch(e => { if (!this.stopped) this._fail(e); }).finally(() => {
        this._pumping = false;
        // an edit that came in after the last comparison
        const late = this.want && this.have && !(this.have.name === this.want.name && same(this.have.data, this.want.data)), keymapLate = this.keymapWant && this.keymapHave && !same(this.keymapHave, this.keymapWant);
        if (!this.stopped && !this._timers.size && (late || keymapLate)) this._pump();
      });
    }
    /** makes the copy the same as what wanted() returns: 'ok', 'blocked' or 'stopped' */
    async _bring(wanted, play) {
      if (this.slot === null) this.slot = await this._findSlot();
      let changed = false, tries = 0;
      for (;;) {
        const w = wanted(), h = this.have;
        if (h && h.name === w.name && same(h.data, w.data)) break;
        if (play) this._status('sending');
        const r = await this._send(w);
        if (this.stopped) return 'stopped';
        if (r === 'blocked') return r;
        if (r === 'again') { if (++tries > 3) throw new LiveError('The K2000 did not accept the program. Stop, and then start again.'); continue; }
        tries = 0; changed = true;
        this.have = w;
        if (play && (this.o.reselect || !this.selected)) this._select();
        if (play && this.o.sent) this.o.sent();
      }
      if (changed && this.o.store) this.o.store({ id: this.slot, name: this.have.name, data: Array.from(this.have.data) });
      return 'ok';
    }
    async _send(w) {
      const h = this.have, dev = this.o.dev;
      const ack = r => (r.msg === MSG.DACK || r.msg === MSG.DNAK) && r.type === TYPE.PROGRAM && r.id === this.slot;
      const span = h && h.name === w.name && h.data.length === w.data.length ? changedSpan(h.data, w.data) : null;
      if (span && span[1] - span[0] <= MAX_SPAN) {
        const part = w.data.slice(span[0], span[1]);
        const r = await this._ask(load(dev, TYPE.PROGRAM, this.slot, span[0], part), ack);
        this._log('LOAD ' + this.slot + ' offset ' + span[0] + ', ' + part.length + ' bytes: ' + this._answer(r));
        if (!r || r.msg === MSG.DACK) { if (r) return 'ok'; return 'again'; }
        if (r.code === NAK.NOT_FOUND) { this.have = null; return 'again'; }
        return this._refused(r);
      }
      // before a program is replaced, make sure that it is still our copy
      const i = await this._dir(TYPE.PROGRAM, this.slot);
      if (this.stopped) return 'stopped';
      if (i.size && !(this.info && i.inRam && i.size === this.info.size && i.name === this.info.name))
        throw new LiveError('Program ' + this.slot + ' in the K2000 is not the copy that KurzFiler made. It was not replaced. Start again to use another number.');
      const r = await this._ask(write(dev, TYPE.PROGRAM, this.slot, w.name, w.data), ack);
      this._log('WRITE ' + this.slot + ' "' + w.name + '", ' + w.data.length + ' bytes: ' + this._answer(r));
      if (this.stopped) return 'stopped';
      if (r && r.msg === MSG.DNAK) return this._refused(r);
      this.info = await this._dir(TYPE.PROGRAM, this.slot);
      this._log('DIR ' + this.slot + ': "' + this.info.name + '", ' + this.info.size + ' bytes, ' + (this.info.inRam ? 'RAM' : 'ROM'));
      if (!r) { this.have = null; return 'again'; }
      if (!this.verified) {
        const back = this.info.size ? await this._program(this.slot, this.info) : null;
        if (this.stopped) return 'stopped';
        if (!back) { this._log('READ ' + this.slot + ': no answer'); throw new LiveError('The K2000 accepted the program, but did not send it back for the check. Start again.'); }
        const good = back.ok && same(back.data, w.data);
        this._log('READ ' + this.slot + ': ' + back.data.length + ' bytes, checksum ' + (back.ok ? 'right' : 'wrong') + ', ' + (good ? 'same as sent' : 'NOT the same as sent (byte: sent > received): ' + differences(w.data, back.data)));
        if (!good) this._log('Received: ' + Array.from(back.data, b => b.toString(16).padStart(2, '0')).join(' '));
        if (!good) throw new LiveError('The program that came back from the K2000 is not the same as the one that was sent. Nothing more was sent. Please keep the MIDI log.');
        this.verified = true;
      }
      return 'ok';
    }
    _answer(r) { return !r ? 'no answer' : r.msg === MSG.DACK ? 'accepted' : 'refused, code ' + r.code; }
    _refused(r) {
      if (r.code === NAK.EDITED) return 'blocked';
      if (r.code === NAK.CHECKSUM) return 'again';
      if (r.code === NAK.FULL) throw new LiveError('The program memory of the K2000 is full.');
      throw new LiveError('The K2000 refused the program (code ' + r.code + ').');
    }
    /** selects the copy on the MIDI channel, but not too often while a slider moves */
    _select() {
      this.selected = true;
      if (this._selectTimer) return;
      const go = () => { this._selectTimer = null; this._selectedAt = Date.now(); for (const m of selectProgram(this.o.channel, this.slot)) this.o.send(m); };
      const wait = this._selectedAt + this.t.select - Date.now();
      if (wait <= 0) return go();
      this._selectTimer = setTimeout(() => { if (!this.stopped) go(); }, wait);
    }
    _fail(e) {
      const msg = e instanceof LiveError ? e.message : 'MIDI does not work: ' + e.message;
      this._log('Stopped: ' + msg);
      const status = this.o.status; this.stop(); status('stopped', msg);
    }
    stop() {
      this.stopped = true;
      for (const t of this._timers) clearTimeout(t); this._timers.clear();
      clearTimeout(this._selectTimer);
      if (this._waiting) { const w = this._waiting; this._waiting = null; clearTimeout(w.timer); w.done(null); }
    }
  }

  return { MSG, TYPE, NAK, KEYMAP_COPY, LiveError, asciiName, dir, dirBank, readObject, dump, load, write, parse, selectProgram, parseDump, dumpSeconds, MAX_DUMP, programBytes, fileSegments, changedSpan, same, Session };
});
