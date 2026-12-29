"""The files of the application that package.py (macOS) and package_windows.py (Windows) put in the Electron runtime."""
import os, shutil

FILES = ['index.html', 'app.css', 'app.js', 'platform.js', 'krz-core.js', 'k2-program.js', 'program-editor.js', 'k2-objects.js', 'k2-keymap.js',
         'k2-sample.js', 'k2-copy.js', 'k2-library.js', 'library-scan.js', 'write-file.js', 'library-panel.js', 'keymap-editor.js', 'sample-editor.js', 'k2-setup.js', 'setup-editor.js',
         'k2-sysex.js', 'live-panel.js', 'engine-player.js', 'k2-engine.js', 'k2-engine-out.js', 'k2.wasm', 'main.js', 'preload.js', 'package.json']

def copy_app(root, dest):
    missing = set(os.listdir(os.path.join(root, 'app'))) - set(FILES)
    if missing: raise SystemExit('Add these files to build/app_files.py: ' + ', '.join(sorted(missing)))
    os.makedirs(dest)
    for f in FILES: shutil.copy(os.path.join(root, 'app', f), os.path.join(dest, f))
    shutil.copy(os.path.join(root, 'LICENSE'), os.path.join(dest, 'LICENSE'))
    shutil.copy(os.path.join(root, 'engine', 'LICENSE'), os.path.join(dest, 'LICENSE-ENGINE')) # of k2.wasm
