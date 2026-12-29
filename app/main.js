// KurzFiler for macOS — application shell (Electron main process). GPL v3 or later.
'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const library = require('./library-scan.js'), platform = require('./platform.js'), { writeFile } = require('./write-file.js');
const mac = platform.mac;

app.setName('KurzFiler');
app.commandLine.appendSwitch('enable-features', 'SharedArrayBuffer'); // the sound engine gives its sound to the audio thread through shared memory
if (platform.windows) app.setAppUserModelId('io.github.kurzfiler.windows'); // the same as in build/installer.iss
let win = null;
let rendererReady = false;
let pending = [];          // files to open once the window is ready
let closing = false;
let quitting = false;
let menuStates = {};
let recent = [];
let lastDir = app.getPath('documents');

// in Windows, upper case and lower case are the same in a file dialog
const bothCases = (list, upper) => platform.windows ? list : list.concat(upper);
const KRZ_EXT = bothCases(['krz', 'k25', 'k26'], ['KRZ', 'K25', 'K26']);
const AUDIO_EXT = bothCases(['wav', 'wave', 'aif', 'aiff', 'aifc', 'iff', '8svx', 'svx'], ['WAV', 'AIF', 'AIFF', 'IFF']);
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
  const recentItems = recent.length ? recent.map(p => ({ label: mac ? path.basename(p) : p.replace(/&/g, '&&'), sublabel: path.dirname(p), click: () => { if (fs.existsSync(p)) openPaths([p]); else { recent = recent.filter(x => x !== p); saveRecent(); buildMenu(); dialog.showMessageBox(win, { type: 'warning', message: 'The file no longer exists.', detail: p }); } } }))
    .concat([{ type: 'separator' }, { label: 'Clear Menu', click: () => { recent = []; saveRecent(); app.clearRecentDocuments(); buildMenu(); } }])
    : [{ label: 'No Recent Files', enabled: false }];
  const template = [
    ...(mac ? [{
      label: 'KurzFiler', submenu: [
        cmd('About KurzFiler', 'about'), { type: 'separator' },
        cmd('Fill Mode…', 'fillMode', 'CmdOrCtrl+,'), { type: 'separator' },
        { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }
      ]
    }] : []),
    {
      label: 'File', submenu: [
        cmd('New', 'new', 'CmdOrCtrl+N'), cmd('Open…', 'open', 'CmdOrCtrl+O'), cmd('Open from K2000…', 'openFromSynth', 'Shift+CmdOrCtrl+O'), cmd('Library', 'library', 'CmdOrCtrl+B'), { label: 'Open Recent', submenu: recentItems },
        cmd('Revert to Saved', 'revert'), { type: 'separator' },
        cmd('Import…', 'import', 'CmdOrCtrl+I'), cmd('Remap IDs…', 'remap'), { type: 'separator' },
        cmd('Add Second File', 'addSecond', 'Alt+CmdOrCtrl+O'), cmd('Close This File', 'closeFile'), { type: 'separator' },
        ...(mac ? [{ role: 'close', label: 'Close Window' }] : []),
        cmd('Save', 'save', 'CmdOrCtrl+S'), cmd('Save As…', 'saveAs', 'Shift+CmdOrCtrl+S'), cmd('Save to K2000…', 'saveToSynth'), cmd('Save Selected…', 'saveSelected', 'Alt+CmdOrCtrl+S'),
        cmd('Export Samples as WAV…', 'exportWav', 'CmdOrCtrl+E'), { type: 'separator' },
        cmd('File Information', 'fileInfo', 'CmdOrCtrl+J'),
        ...(mac ? [] : [{ type: 'separator' }, { role: 'close', label: 'E&xit' }]) // the application ends when its window closes
      ]
    },
    {
      label: 'Edit', submenu: [
        cmd('Undo', 'undo', 'CmdOrCtrl+Z'), cmd('Redo', 'redo', 'Shift+CmdOrCtrl+Z'), ...(mac ? [] : [{ label: 'Redo', accelerator: 'Ctrl+Y', visible: false, click: () => send('menu', 'redo') }]), { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, cmd('Delete', 'delete'), cmd('Copy to Other File', 'copyToOther', 'Alt+CmdOrCtrl+C'), { type: 'separator' },
        cmd('Select All', 'selectAll', 'CmdOrCtrl+A'), cmd('Deselect', 'deselect', 'CmdOrCtrl+D'),
        cmd('Select Dependants', 'selectDependants', 'CmdOrCtrl+Down'), cmd('Select Users', 'selectUsers', 'CmdOrCtrl+Up')
      ]
    },
    {
      label: 'Object', submenu: [
        cmd('Rename…', 'rename'), { type: 'separator' },
        { label: 'Sample', enabled: false },
        cmd('Edit Sample', 'editSample', 'CmdOrCtrl+T'), cmd('Set Root Key…', 'setRoot', 'CmdOrCtrl+R'), cmd('Guess Root from Name', 'guessRoot'), cmd('AltStart to SampleEnd', 'altStart'), cmd('Play Sample', 'play'),
        { type: 'separator' }, { label: 'Keymap', enabled: false },
        cmd('Edit Keymap', 'editKeymap', 'CmdOrCtrl+K'), cmd('New Keymap', 'newKeymap'), cmd('Duplicate Keymap', 'duplicateKeymap'), cmd('Compact Keymap', 'compact'), cmd('New Velocity Split Keymap…', 'velosplit'),
        { type: 'separator' }, { label: 'Program', enabled: false },
        cmd('Edit Program', 'editProgram', 'CmdOrCtrl+P'), cmd('New Program', 'newProgram', 'Shift+CmdOrCtrl+N'), cmd('Duplicate Program', 'duplicateProgram'),
        cmd(mac ? 'Hear on Mac' : 'Hear on Computer', 'hearHere', 'Shift+CmdOrCtrl+L'), cmd('Hear on K2000', 'live', 'CmdOrCtrl+L'), cmd('Sound Engine…', 'engineFiles'), cmd('MIDI Settings…', 'midiSettings'),
        cmd('New Drumset…', 'newDrumset'), cmd('New Instrument…', 'newInstrument'),
        { type: 'separator' }, { label: 'Setup', enabled: false },
        cmd('Edit Setup', 'editSetup', 'CmdOrCtrl+U'), cmd('New Setup', 'newSetup'), cmd('Duplicate Setup', 'duplicateSetup')
      ]
    },
    mac ? { role: 'windowMenu' } : { label: 'O&ptions', submenu: [cmd('Fill Mode…', 'fillMode', 'Ctrl+,')] },
    { role: 'help', label: mac ? undefined : 'Help', submenu: [cmd('KurzFiler Help', 'help'), { label: 'Original KurzFiler Project', click: () => shell.openExternal('https://github.com/SpotlightKid/kurzfiler') }, ...(mac ? [] : [{ type: 'separator' }, cmd('About KurzFiler', 'about')])] }
  ];
  if (!mac) for (const m of template) if (!m.label.includes('&')) m.label = '&' + m.label; // Alt and the first letter open a menu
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
    ...(mac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 19 } } : {}),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#141918' : '#dde3dc',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  win.on('page-title-updated', e => e.preventDefault()); // set-title sets the title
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
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(lastDir, platform.fileName(defaultName)), filters: [{ name: names[fmt] || 'Kurzweil File', extensions: [ext] }], properties: ['createDirectory', 'showOverwriteConfirmation'] });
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
const writeAtomic = (p, data) => writeFile(p, Buffer.from(data.buffer, data.byteOffset, data.byteLength), p + '.kurzfiler-tmp');
// the library: the programs of all files in one folder
const libraryFile = () => path.join(app.getPath('userData'), 'library.json');
let libraryNow = null, libraryJob = null;
ipcMain.handle('library-load', () => libraryNow || (libraryNow = library.load(libraryFile())));
ipcMain.handle('library-choose', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Select the folder with your Kurzweil files', buttonLabel: 'Use This Folder', defaultPath: libraryNow ? libraryNow.folder : lastDir, properties: ['openDirectory'] });
  return r.canceled || !r.filePaths.length ? null : r.filePaths[0];
});
ipcMain.handle('library-scan', (e, folder) => {
  if (libraryJob) return libraryJob;
  libraryJob = library.scan(folder, libraryNow, (done, all) => send('library-progress', { done, all })).then(l => {
    libraryNow = l;
    try { library.save(libraryFile(), l); } catch (err) { console.error(err); } // it is read again the next time
    return l;
  }).finally(() => { libraryJob = null; });
  return libraryJob;
});
const marksFile = () => path.join(app.getPath('userData'), 'library-marks.json');
ipcMain.handle('library-load-marks', () => library.loadMarks(marksFile()));
ipcMain.handle('library-save-marks', (e, marks) => { library.saveMarks(marksFile(), marks); return true; });
// the sound engine: k2.wasm, the ROM files of the user, and the memory that the engine made at its first start
const engineFile = n => path.join(app.getPath('userData'), 'engine-' + n), memoryFile = set => engineFile('memory-' + (+set) + '.nv');
const bytesOf = p => new Uint8Array(fs.readFileSync(p)), bytesIf = p => fs.existsSync(p) ? bytesOf(p) : null;
/** the files in a folder and its subfolders that have the size of a ROM */
function romsIn(folder, deep = 2) {
  const out = [];
  for (const n of fs.readdirSync(folder, { withFileTypes: true })) {
    const p = path.join(folder, n.name); if (n.name.startsWith('.')) continue;
    if (n.isDirectory()) { if (deep) try { out.push(...romsIn(p, deep - 1)); } catch (err) { } continue; }
    try { const z = fs.statSync(p).size; if (z >= 1024 && z <= 0x200000 && (z & (z - 1)) === 0) out.push(p); } catch (err) { }
    if (out.length > 200) break;
  }
  return out;
}
ipcMain.handle('engine-load', async (e, ask) => {
  let folder = null; try { folder = JSON.parse(fs.readFileSync(engineFile('settings.json'), 'utf8')).folder; } catch (err) { }
  if (ask) {
    const r = await dialog.showOpenDialog(win, { title: 'Select the folder with your K2000 ROM files', buttonLabel: 'Use This Folder', defaultPath: folder && fs.existsSync(folder) ? folder : app.getPath('documents'), properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths.length) return null;
    folder = r.filePaths[0];
    fs.mkdirSync(app.getPath('userData'), { recursive: true }); fs.writeFileSync(engineFile('settings.json'), JSON.stringify({ folder }));
  }
  if (!folder || !fs.existsSync(folder)) return null;
  return { wasm: bytesOf(path.join(__dirname, 'k2.wasm')), files: romsIn(folder).slice(0, 200).map(bytesOf), memory: Object.fromEntries([5, 6, 10, 1].map(set => [set, bytesIf(memoryFile(set))]))  };
});
ipcMain.handle('engine-keep', (e, set, data) => { writeAtomic(memoryFile(set), data); return true; });
ipcMain.handle('show-in-finder', (e, p) => { shell.showItemInFolder(p); });
ipcMain.handle('write-file', (e, p, data) => { writeAtomic(p, data); return true; });
ipcMain.handle('write-files', (e, dir, files) => {
  let n = 0;
  for (const f of files) {
    const safe = platform.fileName(f.name);
    let p = path.join(dir, safe), i = 2;
    while (fs.existsSync(p)) p = path.join(dir, safe.replace(/\.wav$/i, '') + ' (' + (i++) + ').wav');
    writeAtomic(p, f.data); n++;
  }
  shell.showItemInFolder(path.join(dir, platform.fileName(files[0].name)));
  return n;
});
ipcMain.on('set-title', (e, { title, path: p, dirty }) => {
  if (!win) return;
  win.setTitle(mac ? title : (dirty ? '• ' : '') + title + ' – KurzFiler');
  if (mac) { win.setRepresentedFilename(p || ''); win.setDocumentEdited(!!dirty); }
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
/** the Kurzweil files in a command line. Windows starts KurzFiler with the file when you double-click it. */
const filesIn = (args, dir) => args.filter(a => /\.(krz|k25|k26)$/i.test(a)).map(a => path.resolve(dir, a)).filter(a => fs.existsSync(a));
// Windows starts the application again for each file. Then the first one opens the file, and the second one ends.
const first = mac || app.requestSingleInstanceLock();
if (!first) app.exit();
app.on('second-instance', (e, args, dir) => {
  if (win && win.isMinimized()) win.restore();
  const files = filesIn(args.slice(1), dir);
  if (files.length) openPaths(files); else if (win) { win.show(); win.focus(); }
});
app.whenReady().then(() => {
  if (!first) return;
  loadRecent(); buildMenu(); createWindow();
  const files = filesIn(process.argv.slice(app.isPackaged ? 1 : 2), process.cwd());
  if (files.length) openPaths(files);
});
