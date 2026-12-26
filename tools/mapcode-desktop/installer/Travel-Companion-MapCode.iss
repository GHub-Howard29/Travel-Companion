[Setup]
AppId={{A9E8F1B7-5C93-4E5D-A2D3-7E4C9A6B1120}
AppName=Travel-Companion MapCode
AppVersion=1.1.3
VersionInfoVersion=1.1.3.0
VersionInfoProductVersion=1.1.3
AppPublisher=Travel-Companion
DefaultDirName={localappdata}\Programs\Travel-Companion MapCode
DefaultGroupName=Travel-Companion MapCode
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=Travel-Companion-MapCode-Setup-1.1.3
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
UseSetupLdr=yes
UninstallDisplayName=Travel-Companion MapCode
UninstallDisplayIcon={app}\mapcode-native-host.exe
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "chinesetraditional"; MessagesFile: "compiler:Languages\ChineseTraditional.isl"

[Files]
Source: "..\dist\Travel-Companion-MapCode-Windows-x64\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs


[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ""{app}\installer\install.ps1"" -InstallRoot ""{app}"" -ExtensionPath ""{app}\extension"" -HostExecutablePath ""{app}\runtime\mapcode-native-host.exe"""; StatusMsg: "Installing Travel-Companion MapCode components..."; Flags: runhidden waituntilterminated
Filename: "{sys}\wscript.exe"; Parameters: """{app}\installer\post-install-guide.vbs"""; StatusMsg: "Opening Chrome Extension setup guide..."; Flags: nowait skipifsilent


[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File ""{app}\installer\uninstall.ps1"""; Flags: runhidden waituntilterminated; RunOnceId: "RemoveTravelCompanionMapCode"

[Icons]
Name: "{group}\Remove Travel-Companion MapCode"; Filename: "{uninstallexe}"

[Code]
function InitializeSetup(): Boolean;
var
  ChromePath: string;
begin
  Result := True;
  if not RegQueryStringValue(HKLM, 'SOFTWARE\Google\Chrome\BLBeacon', 'version', ChromePath) and
     not RegQueryStringValue(HKCU, 'SOFTWARE\Google\Chrome\BLBeacon', 'version', ChromePath) then
  begin
    MsgBox('Google Chrome is required. Install Chrome before installing Travel-Companion MapCode.', mbError, MB_OK);
    Result := False;
  end;
end;

function InitializeUninstall(): Boolean;
begin
  Result := True;
  if MsgBox('Remove Travel-Companion MapCode Native Host and files? The Chrome Extension must be removed separately from chrome://extensions.', mbConfirmation, MB_YESNO) = IDNO then
    Result := False;
end;
