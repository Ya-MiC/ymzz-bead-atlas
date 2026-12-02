; Inno Setup script: per-user installer for "Beads, Yours for DeepSeek Harness" (no administrator rights).
; Built by .github/workflows/package-windows.yml:
;   ISCC.exe /DAppVersion=0.2.0 /DStageDir=<portable folder> /DOutDir=<dir> scripts\package\windows\bead-atlas.iss
; The installer is not code-signed (Windows SmartScreen will warn until a signing certificate is used).

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef StageDir
  #error StageDir is required
#endif
#ifndef OutDir
  #define OutDir "."
#endif

[Setup]
AppId={{8C5E3C1A-4B7D-4E8B-9F2A-5D6C7B8A9E01}
AppName=Beads, Yours for DeepSeek Harness
AppVersion={#AppVersion}
AppVerName=Beads, Yours {#AppVersion}
AppPublisher=YanMing Cao (晏銘湛箴)
AppPublisherURL=https://github.com/Ya-MiC/ymzz-bead-atlas
AppSupportURL=https://github.com/Ya-MiC/ymzz-bead-atlas/issues
DefaultDirName={localappdata}\Programs\BeadAtlas
DefaultGroupName=Beads, Yours
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
LicenseFile={#StageDir}\LICENSE
OutputDir={#OutDir}
OutputBaseFilename=BeadAtlas-Setup-win-x64
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName=Beads, Yours for DeepSeek Harness
MinVersion=10.0.17763

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{group}\Bead Atlas"; Filename: "{app}\Bead Atlas.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\node\node.exe"
Name: "{group}\Uninstall Bead Atlas"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Bead Atlas"; Filename: "{app}\Bead Atlas.cmd"; WorkingDir: "{app}"; IconFilename: "{app}\node\node.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Bead Atlas.cmd"; Description: "Start Bead Atlas now"; Flags: postinstall nowait skipifsilent shellexec

[UninstallDelete]
Type: filesandordirs; Name: "{app}"
