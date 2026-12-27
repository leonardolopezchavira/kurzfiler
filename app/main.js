// KurzFiler for macOS — application shell (Electron main process). GPL v3 or later.
'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFile, spawn } = require('child_process');

app.setName('KurzFiler');
let win = null;
let rendererReady = false;
let pending = [];          // files to open once the window is ready
let closing = false;
let quitting = false;
let menuStates = {};
let recent = [];
let lastDir = app.getPath('documents');

const KRZ_EXT = ['krz', 'k25', 'k26', 'KRZ', 'K25', 'K26'];
const AUDIO_EXT = ['wav', 'wave', 'aif', 'aiff', 'aifc', 'iff', '8svx', 'svx', 'WAV', 'AIF', 'AIFF', 'IFF'];
const recentFile = () => path.join(app.getPath('userData'), 'recent.json');
function loadRecent() { try { recent = JSON.parse(fs.readFileSync(recentFile(), 'utf8')).filter(p => typeof p === 'string'); } catch (e) { recent = []; } }
function saveRecent() { try { fs.mkdirSync(path.dirname(recentFile()), { recursive: true }); fs.writeFileSync(recentFile(), JSON.stringify(recent)); } catch (e) { } }
function addRecent(p) {
  recent = [p].concat(recent.filter(x => x !== p)).slice(0, 12); saveRecent();
  try { app.addRecentDocument(p); } catch (e) { }
  buildMenu();
}
function readFileObj(p) {
  const data = fs.readFileSync(p);
  lastDir = path.dirname(p);
  return { path: p, name: path.basename(p), data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
}
function send(channel, payload) { if (win && !win.isDestroyed()) win.webContents.send(channel, payload); }
function openPaths(paths, asImport) {
  const files = [];
  for (const p of paths) {
    try { files.push(readFileObj(p)); }
    catch (e) { dialog.showMessageBox(win, { type: 'error', message: 'Could not open the file', detail: p + '\n' + e.message }); }
  }
  if (!files.length) return;
  if (!win) { createWindow(); pending.push({ files, asImport }); return; }
  if (!rendererReady) { pending.push({ files, asImport }); return; }
  send(asImport ? 'import-files' : 'open-files', files);
  win.show(); win.focus();
}

// ------------------------------------------------------------------ menu
function cmd(label, id, accelerator, extra) {
  return Object.assign({ id, label, accelerator, enabled: menuStates[id] !== false, click: () => send('menu', id) }, extra || {});
}
function buildMenu() {
  const recentItems = recent.length ? recent.map(p => ({ label: path.basename(p), sublabel: path.dirname(p), click: () => { if (fs.existsSync(p)) openPaths([p]); else { recent = recent.filter(x => x !== p); saveRecent(); buildMenu(); dialog.showMessageBox(win, { type: 'warning', message: 'The file no longer exists.', detail: p }); } } }))
    .concat([{ type: 'separator' }, { label: 'Clear Menu', click: () => { recent = []; saveRecent(); app.clearRecentDocuments(); buildMenu(); } }])
    : [{ label: 'No Recent Files', enabled: false }];
  const template = [
    {
      label: 'KurzFiler', submenu: [
        cmd('About KurzFiler', 'about'), { type: 'separator' },
        cmd('Fill Mode…', 'fillMode', 'CmdOrCtrl+,'), { type: 'separator' },
        { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }
      ]
    },
    {
      label: 'File', submenu: [
        cmd('New', 'new', 'CmdOrCtrl+N'), cmd('Open…', 'open', 'CmdOrCtrl+O'), cmd('Open from K2000…', 'openFromSynth', 'Shift+CmdOrCtrl+O'), { label: 'Open Recent', submenu: recentItems },
        cmd('Revert to Saved', 'revert'), { type: 'separator' },
        cmd('Import…', 'import', 'CmdOrCtrl+I'), cmd('Remap IDs…', 'remap'), { type: 'separator' },
        cmd('Add Second File', 'addSecond', 'Alt+CmdOrCtrl+O'), cmd('Close This File', 'closeFile'), { type: 'separator' },
        { role: 'close', label: 'Close Window' },
        cmd('Save', 'save', 'CmdOrCtrl+S'), cmd('Save As…', 'saveAs', 'Shift+CmdOrCtrl+S'), cmd('Save to K2000…', 'saveToSynth'), cmd('Save Selected…', 'saveSelected', 'Alt+CmdOrCtrl+S'),
        cmd('Export Samples as WAV…', 'exportWav', 'CmdOrCtrl+E'), { type: 'separator' },
        cmd('File Information', 'fileInfo', 'CmdOrCtrl+J')
      ]
    },
    {
      label: 'Edit', submenu: [
        cmd('Undo', 'undo', 'CmdOrCtrl+Z'), cmd('Redo', 'redo', 'Shift+CmdOrCtrl+Z'), { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, cmd('Delete', 'delete'), cmd('Copy to Other File', 'copyToOther', 'Alt+CmdOrCtrl+C'), { type: 'separator' },
        cmd('Select All', 'selectAll', 'CmdOrCtrl+A'), cmd('Deselect', 'deselect', 'CmdOrCtrl+D'),
        cmd('Select Dependants', 'selectDependants', 'CmdOrCtrl+Down'), cmd('Select Users', 'selectUsers', 'CmdOrCtrl+Up')
      ]
    },
    {
      label: 'Object', submenu: [
        cmd('Rename…', 'rename'), { type: 'separator' },
        { label: 'Sample', enabled: false },
        cmd('Edit Sample', 'editSample', 'CmdOrCtrl+T'), cmd('Edit in Audio Editor', 'editOutside', 'Shift+CmdOrCtrl+E'), cmd('Choose Audio Editor…', 'chooseAudioEditor'), cmd('Replace Sound…', 'replaceSound'), { type: 'separator' },
        cmd('Set Root Key…', 'setRoot', 'CmdOrCtrl+R'), cmd('Guess Root from Name', 'guessRoot'), cmd('AltStart to SampleEnd', 'altStart'), cmd('Play Sample', 'play'),
        { type: 'separator' }, { label: 'Keymap', enabled: false },
        cmd('Edit Keymap', 'editKeymap', 'CmdOrCtrl+K'), cmd('New Keymap', 'newKeymap'), cmd('Duplicate Keymap', 'duplicateKeymap'), cmd('Compact Keymap', 'compact'), cmd('New Velocity Split Keymap…', 'velosplit'),
        { type: 'separator' }, { label: 'Program', enabled: false },
        cmd('Edit Program', 'editProgram', 'CmdOrCtrl+P'), cmd('New Program', 'newProgram', 'Shift+CmdOrCtrl+N'), cmd('Duplicate Program', 'duplicateProgram'),
        cmd('Hear on K2000', 'live', 'CmdOrCtrl+L'), cmd('MIDI Settings…', 'midiSettings'),
        cmd('New Drumset…', 'newDrumset'), cmd('New Instrument…', 'newInstrument')
      ]
    },
    { role: 'windowMenu' },
    { role: 'help', submenu: [cmd('KurzFiler Help', 'help'), { label: 'Original KurzFiler Project', click: () => shell.openExternal('https://github.com/SpotlightKid/kurzfiler') }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
function applyMenuStates(states) {
  menuStates = states || {};
  const m = Menu.getApplicationMenu(); if (!m) return;
  for (const id of Object.keys(menuStates)) { const it = m.getMenuItemById(id); if (it) it.enabled = !!menuStates[id]; }
}

// ------------------------------------------------------------------ window
function createWindow() {
  rendererReady = false; closing = false;
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 900, minHeight: 520,
    title: 'KurzFiler', show: false,
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 19 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141918' : '#dde3dc',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.on('did-finish-load', () => {
    rendererReady = true;
    const p = pending; pending = [];
    for (const job of p) send(job.asImport ? 'import-files' : 'open-files', job.files);
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (closing || !rendererReady) return;
    e.preventDefault();
    send('close-request');
  });
  win.on('closed', () => { win = null; });
}

// ------------------------------------------------------------------ IPC
function filtersFor(kind) {
  if (kind === 'krz') return [{ name: 'Kurzweil Files', extensions: KRZ_EXT }];
  return [{ name: 'Kurzweil and Audio Files', extensions: KRZ_EXT.concat(AUDIO_EXT) }, { name: 'Kurzweil Files', extensions: KRZ_EXT }, { name: 'Audio Files', extensions: AUDIO_EXT }];
}
ipcMain.handle('open-dialog', async (e, { kind, multi }) => {
  const r = await dialog.showOpenDialog(win, { defaultPath: lastDir, properties: ['openFile'].concat(multi ? ['multiSelections'] : []), filters: filtersFor(kind) });
  if (r.canceled) return [];
  return r.filePaths.map(readFileObj);
});
ipcMain.handle('read-file', (e, p) => readFileObj(p));
ipcMain.handle('save-dialog', async (e, { defaultName, fmt }) => {
  const ext = { krz: 'krz', k25: 'k25', k26: 'k26' }[fmt] || 'krz';
  const names = { krz: 'Kurzweil K2000 File', k25: 'Kurzweil K2500 File', k26: 'Kurzweil K2600 File' };
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(lastDir, defaultName), filters: [{ name: names[fmt] || 'Kurzweil File', extensions: [ext] }], properties: ['createDirectory', 'showOverwriteConfirmation'] });
  if (r.canceled || !r.filePath) return null;
  let p = r.filePath;
  if (!/\.(krz|k25|k26)$/i.test(p)) p += '.' + ext;
  lastDir = path.dirname(p);
  return p;
});
ipcMain.handle('choose-folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Export WAV files to…', buttonLabel: 'Export Here', defaultPath: lastDir, properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths.length) return null;
  return r.filePaths[0];
});
function writeAtomic(p, data) {
  const tmp = p + '.kurzfiler-tmp';
  fs.writeFileSync(tmp, Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  fs.renameSync(tmp, p);
}
ipcMain.handle('write-file', (e, p, data) => { writeAtomic(p, data); return true; });
ipcMain.handle('write-files', (e, dir, files) => {
  let n = 0;
  for (const f of files) {
    const safe = f.name.replace(/[\/\\:]/g, '-');
    let p = path.join(dir, safe), i = 2;
    while (fs.existsSync(p)) p = path.join(dir, safe.replace(/\.wav$/i, '') + ' (' + (i++) + ').wav');
    writeAtomic(p, f.data); n++;
  }
  shell.showItemInFolder(path.join(dir, files[0].name.replace(/[\/\\:]/g, '-')));
  return n;
});

// ------------------------------------------------------------------ samples in an audio editor
const EDITORS = /^(audacity|loopseek|ocenaudio|twistedwave|fission|amadeus|adobe audition|rx |izotope rx|sound forge|wavelab|spectralayers|acoustica|dsp-quattro|triumph|wavepad|reaper|hindenburg|peak|sound studio)/i;
const editorFile = () => path.join(app.getPath('userData'), 'audio-editor.json');
const editorName = p => path.basename(p).replace(/\.app$/i, '');
let audioEditor = null;            // the path of the application
const edits = new Map();           // key -> { path, seen: the version that KurzFiler has, last: the version at the last look }
let looking = null;
const isApp = p => { try { return process.platform === 'darwin' ? /\.app$/i.test(p) && fs.statSync(p).isDirectory() : fs.statSync(p).isFile(); } catch (e) { return false; } };
/** the audio editors in the folders for applications. Some makers put them one folder deeper. */
function findEditors() {
  const out = [], look = (dir, deep) => {
    let names = []; try { names = fs.readdirSync(dir).sort(); } catch (e) { return; }
    for (const n of names) { const p = path.join(dir, n); if (/\.app$/i.test(n)) { if (EDITORS.test(n)) out.push(p); } else if (deep && EDITORS.test(n)) look(p, false); }
  };
  if (process.platform === 'darwin') for (const d of ['/Applications', path.join(app.getPath('home'), 'Applications')]) look(d, true);
  if (audioEditor && !out.includes(audioEditor)) out.unshift(audioEditor);
  return out.map(p => ({ path: p, name: editorName(p) }));
}
function useEditor(p) {
  audioEditor = p; try { fs.mkdirSync(path.dirname(editorFile()), { recursive: true }); fs.writeFileSync(editorFile(), JSON.stringify({ path: p })); } catch (e) { }
  return { path: p, name: editorName(p) };
}
function loadEditor() { try { const p = JSON.parse(fs.readFileSync(editorFile(), 'utf8')).path; if (typeof p === 'string' && isApp(p)) audioEditor = p; } catch (e) { } }
const editFolder = () => path.join(app.getPath('temp'), 'KurzFiler');
/** removes the WAV files of earlier days. Newer ones stay, because an audio editor can still have them open. */
function cleanEdits() {
  let names = []; try { names = fs.readdirSync(editFolder()); } catch (e) { return; }
  for (const n of names) if (/^edit-/.test(n)) { const p = path.join(editFolder(), n); try { if (Date.now() - fs.statSync(p).mtimeMs > 7 * 86400000) fs.rmSync(p, { recursive: true, force: true }); } catch (e) { } }
}
const versionOf = p => { try { const s = fs.statSync(p); return s.size ? s.mtimeMs + ':' + s.size : null; } catch (e) { return null; } }; // null: the editor replaces the file now
/** looks if an audio editor saved a file. The file must be the same at two looks, so that it is complete. */
function lookAtEdits() {
  for (const [key, x] of edits) {
    const now = versionOf(x.path), quiet = now === x.last; x.last = now;
    if (!now || !quiet || now === x.seen) continue;
    x.seen = now; try { const f = readEdit(x.path); send('audio-edited', { key, name: f.name, data: f.data }); } catch (e) { }
  }
}
function readEdit(p) { const d = fs.readFileSync(p); return { name: path.basename(p), data: new Uint8Array(d.buffer, d.byteOffset, d.byteLength) }; }
ipcMain.handle('audio-editor', () => ({ path: audioEditor, name: audioEditor ? editorName(audioEditor) : '', found: findEditors() }));
ipcMain.handle('set-audio-editor', (e, p) => findEditors().some(x => x.path === p) ? useEditor(p) : null);
ipcMain.handle('pick-audio-editor', async () => {
  const mac = process.platform === 'darwin';
  const r = await dialog.showOpenDialog(win, { title: 'Choose Audio Editor', buttonLabel: 'Choose', defaultPath: mac ? '/Applications' : undefined, properties: ['openFile'], filters: mac ? [{ name: 'Applications', extensions: ['app'] }] : [] });
  return r.canceled || !isApp(r.filePaths[0]) ? null : useEditor(r.filePaths[0]);
});
/** writes WAV files and opens them. keep: the keys that the window still knows. Returns the text of an error, or null. */
ipcMain.handle('edit-audio', async (e, files, keep) => {
  if (!audioEditor || !isApp(audioEditor)) return 'The audio editor is not there any more.';
  for (const k of [...edits.keys()]) if (!keep.includes(k)) edits.delete(k);
  try {
    const paths = [];
    fs.mkdirSync(editFolder(), { recursive: true });
    for (const f of files) {
      const p = path.join(fs.mkdtempSync(path.join(editFolder(), 'edit-')), f.name.replace(/[\/\\:\x00-\x1f]/g, '-').replace(/^[.-]+/, '') || 'Sample.wav');
      fs.writeFileSync(p, Buffer.from(f.data.buffer, f.data.byteOffset, f.data.byteLength)); paths.push(p);
      const v = versionOf(p); edits.set(f.key, { path: p, seen: v, last: v });
    }
    await new Promise((ok, bad) => {
      if (process.platform === 'darwin') return execFile('/usr/bin/open', ['-a', audioEditor, ...paths], err => err ? bad(err) : ok());
      const c = spawn(audioEditor, paths, { detached: true, stdio: 'ignore' }); c.once('error', bad); c.once('spawn', () => { c.unref(); ok(); });
    });
  } catch (err) { for (const f of files) edits.delete(f.key); return err.message; }
  if (!looking) looking = setInterval(lookAtEdits, 700);
  return null;
});
ipcMain.handle('show-edit', (e, key) => { const x = edits.get(key); if (x) shell.showItemInFolder(x.path); });
ipcMain.on('set-title', (e, { title, path: p, dirty }) => {
  if (!win) return;
  win.setTitle(title);
  if (process.platform === 'darwin') { win.setRepresentedFilename(p || ''); win.setDocumentEdited(!!dirty); }
});
ipcMain.on('update-menu', (e, states) => applyMenuStates(states));
ipcMain.on('add-recent', (e, p) => addRecent(p));
ipcMain.on('close-reply', (e, ok) => {
  if (!ok) { quitting = false; return; }
  closing = true;
  if (win) win.close();
  if (quitting) app.quit();
});

// ------------------------------------------------------------------ app lifecycle
app.on('open-file', (e, p) => { e.preventDefault(); if (app.isReady()) openPaths([p]); else pending.push({ files: [readFileObj(p)], asImport: false }); });
app.on('before-quit', e => {
  if (win && !closing) { e.preventDefault(); quitting = true; send('close-request'); }
});
app.on('window-all-closed', () => app.quit());
app.on('activate', () => { if (!win) createWindow(); });
app.whenReady().then(() => {
  loadRecent(); loadEditor(); cleanEdits(); buildMenu(); createWindow();
  const args = process.argv.slice(app.isPackaged ? 1 : 2).filter(a => /\.(krz|k25|k26)$/i.test(a) && fs.existsSync(a));
  if (args.length) openPaths(args);
});
