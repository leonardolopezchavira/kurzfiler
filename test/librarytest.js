// Test of the library functions: node test/librarytest.js [a folder with Kurzweil files, for a summary]
const fs = require('fs'), os = require('os'), path = require('path');
const K = require('../app/krz-core.js'), P = require('../app/k2-program.js'), L = require('../app/k2-library.js'), S = require('../app/library-scan.js');
const { files } = require('./library-files.js');
let fail = 0;
const ok = (name, cond, info) => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (cond || info === undefined ? '' : ' — ' + JSON.stringify(info))); if (!cond) fail++; };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), a);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-library-')), put = (f, d) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), d); };
  for (const [f, d] of Object.entries(files)) put(f, d);
  const l = await S.scan(dir), at = f => l.files.find(x => x.path === f), prog = (f, n) => at(f).programs.find(p => p.name === n), need = (f, n, has = 0) => L.needs(prog(f, n), has);
  eq('finds the files in all folders, without hidden and other files', l.files.map(f => f.path), ['CD/BROKEN.KRZ', 'CD/PADS.KRZ', 'CD/STRINGS/STR.K25', 'COPY/PADS2.KRZ', 'Top.krz']);
  ok('a file that is not from a Kurzweil has an error', /PRAM/.test(at('CD/BROKEN.KRZ').error) && !at('CD/BROKEN.KRZ').programs);

  eq('built-in sounds', [need('CD/PADS.KRZ', 'Warm Pad'), prog('CD/PADS.KRZ', 'Warm Pad').ram], ['rom', 0]);
  eq('samples in the file', [need('CD/PADS.KRZ', 'Glass Pad'), prog('CD/PADS.KRZ', 'Glass Pad').ram], ['ram', 44000]);
  eq('a keymap that is not in the file', need('CD/PADS.KRZ', 'Lost Pad'), 'part');
  eq('a sample that is not in the file', need('CD/PADS.KRZ', 'Half Pad'), 'part');
  eq('an optional ROM', [need('CD/PADS.KRZ', 'Oboe Pad'), need('CD/PADS.KRZ', 'Oboe Pad', L.romBits([9])), need('CD/PADS.KRZ', 'Oboe Pad', L.romBits([8]))], ['opt', 'rom', 'opt']);
  eq('its name', L.missingRoms(prog('CD/PADS.KRZ', 'Oboe Pad'), 0), ['Orchestral']);
  eq('a program for a newer instrument', need('CD/STRINGS/STR.K25', 'KDFX Strings'), 'other');
  eq('a second keymap counts only in a stereo layer', need('CD/PADS.KRZ', 'Mono Pad'), 'rom');
  const pads = files['CD/PADS.KRZ']; eq('a file without the end of its samples', L.scan(pads.subarray(0, L.headSize(pads.subarray(0, 8), pads.length)), pads.length - 100).filter(p => p.short).map(p => p.name), ['Glass Pad']);

  // the same sounds
  const names = (e) => e.map(x => x.p.name + ' ' + x.copies.length).sort();
  const one = L.entries(l.files, 0, false), each = L.entries(l.files, 0, true);
  eq('one entry for each sound', one.filter(e => /Glass|Warm/.test(e.p.name)).map(e => [e.p.name, e.copies.map(c => c.file)]), [['Warm Pad', ['CD/PADS.KRZ', 'COPY/PADS2.KRZ']], ['Glass Pad', ['CD/PADS.KRZ', 'COPY/PADS2.KRZ']], ['Warm Pad', ['Top.krz']]]);
  eq('or one for each program', each.length, l.files.reduce((a, f) => a + (f.programs || []).length, 0));
  eq('the best copy is first', one.find(e => e.p.name === 'Lost Pad') && [one.find(e => e.p.name === 'Lost Pad').need, one.find(e => e.p.name === 'Lost Pad').file, one.find(e => e.p.name === 'Lost Pad').copies.length], ['ram', 'COPY/PADS2.KRZ', 2]);
  eq('search in the names of programs and files', [names(one.filter(L.matcher('PAD gl'))), names(one.filter(L.matcher('str')))], [['Glass Pad 2'], ['KDFX Strings 1', 'Slow Strings 1']]);
  eq('sort by name leaves out signs at the start', L.sort(one.slice(), 'name', 1).map(e => e.p.name).slice(0, 3), ['-Air Pad-', 'Glass Pad', 'Half Pad']);
  for (const d of [1, -1]) eq('names without letters are last, ' + d, L.sort([...one, { ...one[0], p: { ...one[0].p, name: '-----' } }], 'name', d).pop().p.name, '-----');
  eq('sort by need, from the last', L.sort(one.slice(), 'need', -1)[0].need, 'other');

  // all objects in one block, as in the files of the farm disks. An object with an odd size is followed by one more byte.
  {
    const u = new Uint8Array(files['CD/PADS.KRZ']), v = new DataView(u.buffer, u.byteOffset), parts = []; let at = 32;
    for (let n; (n = v.getInt32(at)) < 0; at -= n) { const size = v.getUint16(at + 6), b = new Uint8Array(size + (size & 1)); b.set(u.subarray(at + 4, at + 4 + size)); parts.push(b); }
    const odd = Uint8Array.from([0x94, 0xff, 0, 13, 0, 4, 65, 0, 1, 2, 3, 4, 5, 0]); parts.splice(1, 0, odd); // a keymap number is not important here
    odd[0] = 0x6f; // type 111, a song
    const block = Buffer.concat(parts), pad = Buffer.alloc((4 - block.length % 4) % 4), head = Buffer.from(u.subarray(0, 36)); head.writeInt32BE(36 + block.length + pad.length + 4, 4); head.writeInt32BE(-(4 + block.length + pad.length), 32);
    const file = Buffer.concat([head, block, pad, Buffer.alloc(4), u.subarray(v.getInt32(4))]), a = K.parseKRZ(u), b = K.parseKRZ(file);
    eq('a file with all objects in one block', [b.objects.size, b.warnings], [a.objects.size + 1, a.warnings]); for (const h of b.objects.keys()) if (!a.objects.has(h)) b.objects.delete(h);
    ok('its objects and samples are the same', Buffer.compare(Buffer.from(K.writeKRZ(a.objects, 'raw')), Buffer.from(K.writeKRZ(b.objects, 'raw'))) === 0);
    eq('the library finds its programs', L.scan(new Uint8Array(file).subarray(0, L.headSize(new Uint8Array(file), file.length)), file.length), L.scan(u.subarray(0, L.headSize(u, u.length)), u.length));
  }

  // favorites, tags and notes
  const glass = one.find(e => e.p.name === 'Glass Pad'), marks = new Map([[L.soundID(glass.p), { name: 'Glass Pad', file: glass.file, id: glass.p.id, star: true, tags: ['warm'], note: '' }], ['x|1|0', { name: 'Gone', file: 'no.krz', id: 200, star: true, tags: [], note: '' }]]);
  eq('the mark of a sound', [L.markOf(marks, glass), L.markOf(marks, one.find(e => e.p.name === 'Slow Strings'))], [L.soundID(glass.p), null]);
  ok('each copy of a sound has its mark', L.entries(l.files, 0, true).filter(e => L.markOf(marks, e)).length === 2);
  eq('search in tags', names(one.filter(L.matcher('warm', e => L.markOf(marks, e) ? 'warm' : ''))).includes('Glass Pad 2'), true);
  ok('nothing to follow', !L.follow(marks, l.files));
  const edited = JSON.parse(JSON.stringify(l.files)); for (const f of edited) for (const p of f.programs || []) if (p.name === 'Glass Pad') p.key++;
  ok('a mark goes with its program after a change', L.follow(marks, edited) && marks.size === 2 && L.entries(edited, 0, false).some(e => e.p.name === 'Glass Pad' && L.markOf(marks, e)) && marks.has('x|1|0'));
  const mf = path.join(dir, 'data', 'marks.json'); eq('no marks yet', S.loadMarks(mf), {}); S.saveMarks(mf, Object.fromEntries(marks)); eq('marks are saved', S.loadMarks(mf), Object.fromEntries(marks));
  fs.writeFileSync(mf, '{'); eq('damaged marks are kept in a different file', [S.loadMarks(mf), fs.readdirSync(path.dirname(mf)).filter(f => /damaged/.test(f)).length], [{}, 1]);

  // saved results
  const file = path.join(dir, 'data', 'library.json'); S.save(file, l);
  const calls = [], again = await S.scan(dir, S.load(file), (d, a) => calls.push([d, a])); eq('a second time gives the same result', again, l); eq('progress', calls.pop(), [5, 5]);
  const fake = JSON.parse(JSON.stringify(l)); fake.files.find(f => f.path === 'Top.krz').programs[0].name = 'Saved';
  eq('files without changes are not read again', (await S.scan(dir, fake)).files.find(f => f.path === 'Top.krz').programs[0].name, 'Saved');
  fs.rmSync(path.join(dir, 'CD/PADS.KRZ')); fs.utimesSync(path.join(dir, 'Top.krz'), 1, 1);
  const third = await S.scan(dir, fake); ok('changed files are read again, and files that are gone are left out', third.files.length === 4 && third.files.find(f => f.path === 'Top.krz').programs[0].name === 'Warm Pad');
  fake.version = -1; fs.writeFileSync(file, JSON.stringify(fake)); eq('results of a different version keep only the folder', [S.load(file).folder, S.load(file).files.length], [dir, 0]);
  fs.writeFileSync(file, '{'); eq('a damaged file with results', S.load(file), null);
  ok('a folder that does not exist gives an error', await S.scan(path.join(dir, 'none')).then(() => false, () => true));
  fs.rmSync(dir, { recursive: true });

  if (process.argv[2]) {
    const t = Date.now(), r = await S.scan(process.argv[2]), t2 = Date.now(); await S.scan(process.argv[2], r); const t3 = Date.now(), e = L.entries(r.files, 0, false), by = {}; for (const x of e) by[x.need] = (by[x.need] || 0) + 1;
    console.log(r.files.length + ' files, ' + r.files.filter(f => f.error).length + ' not read, ' + L.entries(r.files, 0, true).length + ' programs, ' + e.length + ' sounds', by, (t2 - t) + ' ms, then ' + (t3 - t2) + ' ms, list ' + (Date.now() - t3) + ' ms, ' + Math.round(JSON.stringify(r).length / 1024) + ' KB of results');
  }
  console.log(fail ? fail + ' FAILED' : 'all ok'); process.exit(fail ? 1 : 0);
})();
