// The Kurzweil files of the library tests: { relative path: bytes }
const K = require('../app/krz-core.js'), P = require('../app/k2-program.js'), O = require('../app/k2-objects.js');
const [km, , km2] = P.LAYER_FIELDS.keymap, h = (id, t) => K.makeHash(id, t);
const sample = (id, name) => { const s = new K.KSample(h(id, 38), name), d = new K.SoundHeader(); d.setRootKey(60); d.sampleEnd = 21999; d.data = Uint8Array.from({ length: 44000 }, (_, i) => i >> 3 & 255); s.headers.push(d); return s; };
const keymap = (id, name, sid) => O.pack(Object.assign(new K.KKeymap(h(id, 37), name), { method: 0x17, entrySizeField: 6, maps: [Array.from({ length: 128 }, () => ({ tuning: 0, vol: 0, sid, ss: 1 }))] }));
const program = (id, name, k, more = p => p) => more(P.set(P.newProgram(id, name), 0, km, k));
const kdfx = program(201, 'KDFX Strings', 1); const segs = kdfx.segs.map(s => ({ tag: s.tag, data: s.data.slice() })); segs[0].data[0] = 4;
const newer = new K.KProgram(kdfx.hash, kdfx.name, null); newer.segs = segs;
const krz = l => Buffer.from(K.writeKRZ(l, 'raw'));
exports.files = {
  'CD/PADS.KRZ': krz([program(200, 'Warm Pad', 1), program(201, 'Glass Pad', 200), program(202, 'Lost Pad', 300), program(203, 'Half Pad', 201), program(204, 'Oboe Pad', 900), program(205, '-Air Pad-', 5), program(206, 'Mono Pad', 2, p => P.set(p, 0, km2, 777)),
    keymap(200, 'Glass Keys', 200), keymap(201, 'Half Keys', 333), sample(200, 'Glass')]),
  // the same sounds with other numbers, and the keymap that is not in the first file
  'COPY/PADS2.KRZ': krz([program(300, 'Warm Pad', 1), program(301, 'Glass Pad', 400), program(302, 'Lost Pad', 401), keymap(400, 'Glass Keys', 400), keymap(401, 'Lost Keys', 400), sample(400, 'Glass')]),
  'CD/STRINGS/STR.K25': krz([program(200, 'Slow Strings', 9), newer]),
  'Top.krz': krz([program(200, 'Warm Pad', 7)]),
  'CD/BROKEN.KRZ': Buffer.from('SROM and more'), 'CD/.HIDDEN.KRZ': Buffer.from('x'), 'CD/README.TXT': Buffer.from('x')
};
