// KurzFiler for macOS — reads the programs of all Kurzweil files in a folder, and keeps the results. Works in Node. GPL v3 or later.
'use strict';
const fs = require('fs'), path = require('path');
const L = require('./k2-library.js'), { writeFile } = require('./write-file.js');
// names that start with a dot are hidden; the other two are folders of Windows on each disk (deleted files and system data)
const SKIP = /^(\.|\$RECYCLE\.BIN$|System Volume Information$)/i;

/** all Kurzweil files in a folder and its subfolders: [{ path: relative, with /, size, time }]. Hidden files and links are left out. */
async function list(folder) {
  const out = [];
  async function walk(dir, rel) {
    const names = await fs.promises.readdir(dir, { withFileTypes: true });
    names.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const n of names) {
      if (SKIP.test(n.name)) continue;
      const p = path.join(dir, n.name), r = rel ? rel + '/' + n.name : n.name;
      if (n.isDirectory()) { try { await walk(p, r); } catch (e) { out.push({ path: r, size: 0, time: 0, error: 'KurzFiler cannot read this folder: ' + (e.code || e.message) }); } }
      else if (n.isFile() && L.EXTENSIONS.test(n.name)) { try { const s = await fs.promises.stat(p); out.push({ path: r, size: s.size, time: s.mtimeMs }); } catch (e) { /* the file was removed at this moment */ } }
    }
  }
  await walk(folder, '');
  return out;
}
/** the programs of one file. Reads only the first part, without the sound of the samples. */
async function read(file, size) {
  const h = await fs.promises.open(file, 'r');
  try {
    const part = async (from, to) => { const b = new Uint8Array(to - from); let n = 0; while (n < b.length) { const r = await h.read(b, n, b.length - n, from + n); if (!r.bytesRead) break; n += r.bytesRead; } return b.subarray(0, n); };
    const first = await part(0, Math.min(8, size));
    if (Buffer.from(first.subarray(0, 4)).toString('latin1') !== 'PRAM') throw new Error('Not a K2x00 file (the file does not start with "PRAM").');
    return L.scan(await part(0, L.headSize(first, size)), size);
  } finally { await h.close(); }
}
/**
 * Reads all files of a folder. old: an earlier result; its files are not read again if they did not change.
 * Returns { version, folder, files: [{ path, size, time, programs or error }] }
 */
async function scan(folder, old, progress = () => { }) {
  const files = await list(folder), known = new Map();
  if (old && old.version === L.VERSION && old.folder === folder) for (const f of old.files) known.set(f.path, f);
  let done = 0;
  for (const f of files) {
    const k = known.get(f.path);
    if (f.error) { /* a folder */ }
    else if (k && k.size === f.size && k.time === f.time) { if (k.programs) f.programs = k.programs; else f.error = k.error; }
    else { try { f.programs = await read(path.join(folder, f.path), f.size); } catch (e) { f.error = e.message === 'Unexpected end of file' ? 'The file is damaged or not complete.' : e.message; } }
    if (++done % 20 === 0 || done === files.length) progress(done, files.length);
  }
  return { version: L.VERSION, folder, files };
}
/** the result that save() kept, or null */
function load(file) {
  try { const l = JSON.parse(fs.readFileSync(file, 'utf8')); return l && typeof l.folder === 'string' && Array.isArray(l.files) ? l.version === L.VERSION ? l : { ...l, files: [] } : null; } catch (e) { return null; }
}
function save(file, library) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeFile(file, JSON.stringify(library));
}
/** what the user wrote about the sounds (see K2L.soundID). A damaged file is kept with a different name, because nothing else has this data. */
function loadMarks(file) {
  let text; try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
  try { const m = JSON.parse(text).marks; if (m && typeof m === 'object') return m; } catch (e) { /* below */ }
  fs.renameSync(file, file + '.damaged-' + Date.now()); return {};
}
const saveMarks = (file, marks) => save(file, { version: 1, marks });
module.exports = { list, read, scan, load, save, loadMarks, saveMarks };
