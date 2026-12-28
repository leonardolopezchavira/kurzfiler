// KurzFiler — writes a file in two steps, so that an error does not damage the old file. Works in Node. GPL v3 or later.
'use strict';
const fs = require('fs');
const wait = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** On Windows, a virus scanner or the search index can hold a file for a moment. Then the step is done again, for one second at most. */
function replace(from, to, rename = fs.renameSync, windows = process.platform === 'win32') {
  for (let n = 1; ; n++) {
    try { return rename(from, to); }
    catch (e) { if (!windows || n >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; wait(50); }
  }
}
function writeFile(p, data, temporary = p + '.tmp') {
  try { fs.writeFileSync(temporary, data); replace(temporary, p); }
  catch (e) { try { fs.unlinkSync(temporary); } catch (x) { /* it was not made */ } throw e; }
}
module.exports = { writeFile, replace };
