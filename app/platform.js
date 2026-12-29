/*
 * KurzFiler — the differences between macOS and Windows: key names, words, file names and paths.
 * It operates in Node and in a web browser. GPL v3 or later.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'windows' : '');
  else {
    const n = root.navigator, s = n.platform + ' ' + n.userAgent;
    root.KFP = factory(/Mac/.test(s) ? 'mac' : /Win/.test(s) ? 'windows' : '');
  }
})(typeof self !== 'undefined' ? self : this, function make(system) {
  'use strict';
  const mac = system === 'mac', windows = system === 'windows';
  const KEYS = { '⌘': 'Ctrl', '⌥': 'Alt', '⇧': 'Shift' }, SINGLE = { '⌫': 'Del', '↩': 'Enter' };
  /** changes the shortcuts in a text, for example ⇧⌘O, into Ctrl+Shift+O. On a Mac, the text stays as it is. */
  function keys(text) {
    if (mac) return text;
    return text.replace(/([⌘⌥⇧]+)([^\s⌘⌥⇧)])?/g, (all, mods, key) => ['⌘', '⌥', '⇧'].filter(m => mods.includes(m)).map(m => KEYS[m]).concat(key ? [key] : []).join('+'))
      .replace(/[⌫↩]/g, c => SINGLE[c]);
  }
  /** a file name that the system accepts. Names of objects can contain all characters. */
  function fileName(name) {
    if (!windows) return name.replace(/[\/\\:]/g, '-');
    const s = name.replace(/[<>:"\/\\|?*\x00-\x1f]/g, '-').replace(/[. ]+$/, '').replace(/^ +/, '');
    return !s ? '-' : /^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i.test(s) ? '_' + s : s;
  }
  // a folder of Windows starts with a drive (C:\) or with two backslashes (\\server\share)
  const isWindowsPath = p => /^([a-z]:|\\)\\/i.test(p);
  /** the path of a file in a folder. rel always has / between its parts. */
  const join = (folder, rel) => isWindowsPath(folder) ? folder.replace(/\\$/, '') + '\\' + rel.replace(/\//g, '\\') : folder.replace(/\/$/, '') + '/' + rel;
  /** the parts of a folder to show, without the home folder of the user */
  function parts(folder) {
    const p = isWindowsPath(folder) ? folder.replace(/^[a-z]:\\Users\\[^\\]+\\/i, '').split('\\') : folder.replace(/^\/(Users\/[^/]+\/)?/, '').split('/');
    return p.filter(Boolean);
  }
  return {
    mac, windows, keys, fileName, join, parts, make,
    app: mac ? 'KurzFiler for macOS' : windows ? 'KurzFiler for Windows' : 'KurzFiler',
    chip: mac ? 'native Apple Silicon' : windows ? '64-bit' : '',
    hear: mac ? 'Hear on Mac' : 'Hear on Computer', computer: mac ? 'Mac' : 'computer', enter: mac ? 'Return' : 'Enter', showFile: mac ? 'Show in Finder' : 'Show in Folder'
  };
});
