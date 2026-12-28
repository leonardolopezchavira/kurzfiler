// Test of the differences between macOS and Windows: node test/platformtest.js
const fs = require('fs'), os = require('os'), path = require('path');
const { make } = require('../app/platform.js'), W = require('../app/write-file.js');
const mac = make('mac'), win = make('windows');
let fail = 0;
const eq = (name, a, b) => { const good = JSON.stringify(a) === JSON.stringify(b); console.log((good ? '  ok   ' : '  FAIL ') + name + (good ? '' : ' — ' + JSON.stringify(a))); if (!good) fail++; };

eq('shortcuts in Windows', ['New file (⌘N)', 'Redo (⇧⌘Z)', '⌘,', '⌘↓', '⌫', '↩', 'Hold ⌘ to choose', 'Space'].map(win.keys), ['New file (Ctrl+N)', 'Redo (Ctrl+Shift+Z)', 'Ctrl+,', 'Ctrl+↓', 'Del', 'Enter', 'Hold Ctrl to choose', 'Space']);
eq('shortcuts on a Mac stay', mac.keys('Redo (⇧⌘Z)'), 'Redo (⇧⌘Z)');
eq('file names in Windows', ['12" Vinyl?.wav', 'A/B\\C:D*.krz', 'CON.krz', 'com1', 'Console.krz', 'Pad. ', '  Pad.krz', '...', 'a|b<c>\x01'].map(win.fileName), ['12- Vinyl-.wav', 'A-B-C-D-.krz', '_CON.krz', '_com1', 'Console.krz', 'Pad', 'Pad.krz', '-', 'a-b-c--']);
eq('file names on a Mac', ['12" Vinyl?.wav', 'A/B:C.krz'].map(mac.fileName), ['12" Vinyl?.wav', 'A-B-C.krz']);
eq('files in a folder', [win.join('C:\\Users\\Ann\\K2000', 'CD/PADS.KRZ'), win.join('D:\\', 'A.KRZ'), win.join('\\\\nas\\share', 'CD/A.KRZ'), mac.join('/Users/ann/K2000/', 'CD/A.KRZ'), mac.join('/', 'A.KRZ')],
  ['C:\\Users\\Ann\\K2000\\CD\\PADS.KRZ', 'D:\\A.KRZ', '\\\\nas\\share\\CD\\A.KRZ', '/Users/ann/K2000/CD/A.KRZ', '/A.KRZ']);
eq('folders on the screen', [win.parts('C:\\Users\\Ann\\Music\\K2000'), win.parts('D:\\'), win.parts('\\\\nas\\share\\K2000'), mac.parts('/Users/ann/Documents/K2000'), mac.parts('/Volumes/Disk')],
  [['Music', 'K2000'], ['D:'], ['nas', 'share', 'K2000'], ['Documents', 'K2000'], ['Volumes', 'Disk']]);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-platform-')), file = path.join(dir, 'a.krz');
W.writeFile(file, 'one'); W.writeFile(file, 'two'); eq('writes a file and replaces it', [fs.readFileSync(file, 'utf8'), fs.readdirSync(dir)], ['two', ['a.krz']]);
const busy = (times, code) => { let n = 0; return () => { if (++n <= times) throw Object.assign(new Error(code), { code }); return n; }; };
const attempt = f => { try { return f(); } catch (e) { return e.code; } };
eq('waits when Windows holds the file', attempt(() => W.replace('a', 'b', busy(3, 'EPERM'), true)), 4);
eq('does not wait for other errors, or on a Mac', [attempt(() => W.replace('a', 'b', busy(1, 'ENOENT'), true)), attempt(() => W.replace('a', 'b', busy(1, 'EPERM'), false))], ['ENOENT', 'EPERM']);
fs.mkdirSync(path.join(dir, 'folder', 'x'), { recursive: true });
eq('an error leaves no temporary file', [attempt(() => { W.writeFile(path.join(dir, 'folder'), 'x'); return 'written'; }) === 'written', fs.readdirSync(dir)], [false, ['a.krz', 'folder']]);
fs.rmSync(dir, { recursive: true });
console.log(fail ? fail + ' failed' : 'all platform tests passed'); process.exit(fail ? 1 : 0);
