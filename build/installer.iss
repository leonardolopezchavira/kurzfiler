; The installer of KurzFiler for Windows (Inno Setup 6). build/package_windows.py starts it.
; It installs for the current user, so an administrator password is not necessary.

[Setup]
AppId={{6E1B7C52-0D4B-4B0E-9B1D-3E7A52C0F2A7}
AppName=KurzFiler
AppVersion={#Version}
AppVerName=KurzFiler {#Version}
AppPublisher=KurzFiler
AppPublisherURL=https://github.com/leonardolopezchavira/kurzfiler-arm-macos
VersionInfoVersion={#Version}
PrivilegesRequired=lowest
DefaultDirName={autopf}\KurzFiler
DisableProgramGroupPage=yes
DisableDirPage=auto
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
ChangesAssociations=yes
CloseApplications=yes
SetupIconFile=kurzfiler.ico
UninstallDisplayIcon={app}\KurzFiler.exe
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputDir=..\dist
OutputBaseFilename=KurzFiler-windows-x64-setup

[Tasks]
Name: desktopicon; Description: "Put a KurzFiler icon on the desktop"; Flags: unchecked

[InstallDelete]
; files of an older version that the new version does not have
Type: filesandordirs; Name: "{app}\resources\app"

[Files]
Source: "..\dist\KurzFiler\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
; app/main.js sets the same AppUserModelID
Name: "{autoprograms}\KurzFiler"; Filename: "{app}\KurzFiler.exe"; AppUserModelID: "io.github.kurzfiler.windows"
Name: "{autodesktop}\KurzFiler"; Filename: "{app}\KurzFiler.exe"; AppUserModelID: "io.github.kurzfiler.windows"; Tasks: desktopicon

[Registry]
Root: HKA; Subkey: "Software\Classes\KurzFiler.File"; ValueType: string; ValueData: "Kurzweil K2000/K2500/K2600 File"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\KurzFiler.File\DefaultIcon"; ValueType: string; ValueData: "{app}\resources\kurzfiler.ico"
Root: HKA; Subkey: "Software\Classes\KurzFiler.File\shell\open\command"; ValueType: string; ValueData: """{app}\KurzFiler.exe"" ""%1"""
Root: HKA; Subkey: "Software\Classes\.krz"; ValueType: string; ValueData: "KurzFiler.File"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.krz\OpenWithProgids"; ValueType: string; ValueName: "KurzFiler.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.k25"; ValueType: string; ValueData: "KurzFiler.File"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.k25\OpenWithProgids"; ValueType: string; ValueName: "KurzFiler.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.k26"; ValueType: string; ValueData: "KurzFiler.File"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.k26\OpenWithProgids"; ValueType: string; ValueName: "KurzFiler.File"; ValueData: ""; Flags: uninsdeletevalue

[Run]
Filename: "{app}\KurzFiler.exe"; Description: "Open KurzFiler"; Flags: nowait postinstall skipifsilent
