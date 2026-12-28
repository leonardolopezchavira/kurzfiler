"""Builds KurzFiler for Windows (x64) from the official Electron runtime, and its installer.

It needs Windows, rcedit and Inno Setup 6. Set ELECTRON_ZIP and RCEDIT to the paths of the downloaded files.
"""
import json, os, shutil, subprocess, sys, zipfile
from app_files import copy_app

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ZIP = os.environ.get('ELECTRON_ZIP', os.path.join(ROOT, 'build', 'cache', 'electron.zip'))
RCEDIT = os.environ.get('RCEDIT', os.path.join(ROOT, 'build', 'cache', 'rcedit.exe'))
ISCC = os.environ.get('ISCC') or shutil.which('iscc') or os.path.join(os.environ.get('ProgramFiles(x86)', ''), 'Inno Setup 6', 'ISCC.exe')
OUT = os.path.join(ROOT, 'dist')
APP = os.path.join(OUT, 'KurzFiler')
ICON = os.path.join(ROOT, 'build', 'kurzfiler.ico')
with open(os.path.join(ROOT, 'app', 'package.json'), encoding='utf-8') as f: VERSION = json.load(f)['version']

shutil.rmtree(APP, ignore_errors=True)
os.makedirs(APP)
with zipfile.ZipFile(ZIP) as z: z.extractall(APP)
exe = os.path.join(APP, 'KurzFiler.exe')
os.rename(os.path.join(APP, 'electron.exe'), exe)
os.rename(os.path.join(APP, 'LICENSE'), os.path.join(APP, 'LICENSE.electron.txt'))
res = os.path.join(APP, 'resources')
os.remove(os.path.join(res, 'default_app.asar'))
copy_app(ROOT, os.path.join(res, 'app'))
shutil.copy(ICON, os.path.join(res, 'kurzfiler.ico'))  # the icon of the files

strings = {'ProductName': 'KurzFiler', 'FileDescription': 'KurzFiler', 'CompanyName': 'KurzFiler', 'InternalName': 'KurzFiler', 'OriginalFilename': 'KurzFiler.exe',
           'LegalCopyright': 'GNU GPL v3 or later. Based on KurzFiler by Marc Halbrügge and Sven Thoennissen.'}
args = [RCEDIT, exe, '--set-icon', ICON, '--set-file-version', VERSION, '--set-product-version', VERSION]
for k, v in strings.items(): args += ['--set-version-string', k, v]
subprocess.check_call(args)

subprocess.check_call([ISCC, '/Qp', '/DVersion=' + VERSION, os.path.join(ROOT, 'build', 'installer.iss')])
out = os.path.join(OUT, 'KurzFiler-windows-x64-setup.exe')
if not os.path.exists(out): sys.exit('Inno Setup did not make ' + out)
print(out, os.path.getsize(out) // 1048576, 'MB')
