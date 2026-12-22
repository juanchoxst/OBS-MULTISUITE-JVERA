; ============================================================================
; JVERA OBS MultiSuite (Iglesia OBS Suite)
; Instalador y Desinstalador Modular — 100% Limpio y Seguro con Revo Uninstaller
; ============================================================================
; ARQUITECTURA ANTI-BASURA Y SEGURA CON REVO UNINSTALLER:
;   1. El directorio principal de la suite ({app}) vive AISLADO en:
;        C:\Program Files\JVERA OBS MultiSuite\
;      Aqui se guarda unicamente unins000.exe, unins000.dat y el manifiesto.
;      Por eso InstallLocation en el Registro de Windows NUNCA apunta a
;      C:\Program Files\obs-studio ni a C:\ProgramData\obs-studio\plugins.
;      Incluso si usas Revo Uninstaller en modo agresivo, JAMAS tocara OBS ni
;      ningun otro plugin de OBS.
;   2. Cada modulo instala unicamente su propia subcarpeta aislada en:
;        C:\ProgramData\obs-studio\plugins\<id-modulo>\
;   3. El desinstalador propio verifica que OBS este cerrado (evita DLLs
;      bloqueadas/huerfanas), borra exclusivamente nuestros archivos y te
;      pregunta si tambien quieres limpiar tus claves/configuraciones de
;      %APPDATA%\obs-studio\plugin_config\iglesia-multi-rtmp para dejar 0 bytes.
; ============================================================================

#ifndef AppVersion
  #define AppVersion "0.1.0"
#endif

#ifndef StageDir
  #define StageDir "..\release\windows-x64"
#endif

[Setup]
AppId={{8E9A3F6D-4B21-4E5A-9C71-7F63D2B9A101}
AppName=JVERA OBS MultiSuite
AppVersion={#AppVersion}
AppVerName=JVERA OBS MultiSuite v{#AppVersion}
AppPublisher=JVERA Media / Iglesia OBS Suite
; Directorio AISLADO de OBS para proteger OBS Studio frente a desinstaladores externos (Revo, Geek, etc.)
DefaultDirName={autopf}\JVERA OBS MultiSuite
DisableDirPage=yes
DirExistsWarning=no
DefaultGroupName=JVERA OBS MultiSuite
DisableProgramGroupPage=no
AllowNoIcons=yes
UninstallFilesDir={app}
UninstallDisplayName=JVERA OBS MultiSuite (Plugins para OBS Studio)
CreateUninstallRegKey=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
OutputDir=output
OutputBaseFilename=JVERA-OBS-MultiSuite-v{#AppVersion}-Windows-x64-Installer
CloseApplications=yes
CloseApplicationsFilter=*.dll,*.exe

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Types]
Name: "full"; Description: "Instalacion completa (todos los modulos disponibles)"
Name: "custom"; Description: "Instalacion personalizada (elige que modulos instalar)"; Flags: iscustom

[Components]
Name: "multirtmp"; Description: "IglesiaStream Multi-RTMP — Multi-transmision visual (YouTube, Facebook, Instagram, Vimeo, RTMP)"; Types: full custom; Flags: checkablealone
; --- Proximos modulos de la suite (se iran activando en siguientes versiones) ---
; Name: "smartframing"; Description: "Encuadres y Zooms (PTZ Virtual)"; Types: full
; Name: "transitions"; Description: "Pack de Transiciones Limpias para Cultos"; Types: full

[Files]
; Manifiesto y guia en la carpeta aislada de la suite (nunca dentro de OBS)
Source: "..\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\buildspec.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\preview\multi-rtmp-ui-preview.html"; DestDir: "{app}\preview"; Flags: ignoreversion

; Modulo 1 instalado quirurgicamente SOLO en su propia subcarpeta de plugins de OBS
Source: "{#StageDir}\iglesia-multi-rtmp\*"; DestDir: "{commonappdata}\obs-studio\plugins\iglesia-multi-rtmp"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: multirtmp

[Icons]
Name: "{group}\Desinstalar JVERA OBS MultiSuite"; Filename: "{uninstallexe}"; Comment: "Desinstala limpiamente la suite sin tocar OBS Studio ni otros plugins"
Name: "{group}\Guia y Documentacion (README)"; Filename: "{app}\README.md"

[UninstallDelete]
; Limpieza quirurgica: borra UNICAMENTE la subcarpeta de cada modulo nuestro y nuestra carpeta de suite.
; NUNCA borra {commonappdata}\obs-studio\plugins ni C:\Program Files\obs-studio.
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\iglesia-multi-rtmp"
Type: filesandordirs; Name: "{app}\preview"
Type: dirifempty; Name: "{app}"

[Messages]
spanish.WelcomeLabel2=Este asistente instalara [name/ver] para OBS Studio.%n%n• Instalacion aislada y segura (no mezcla archivos dentro de la carpeta de OBS).%n• Incluye desinstalador propio que deja 0 archivos residuales sin tocar OBS ni otros plugins.%n• Podras elegir exactamente que modulos instalar.%n%nCierra OBS Studio antes de continuar.

[Code]
var
  gRemoveUserConfig: Boolean;

function IsObsRunning(): Boolean;
var
  ResultCode: Integer;
begin
  Result := False;
  if Exec(ExpandConstant('{cmd}'),
          '/C tasklist /NH /FI "IMAGENAME eq obs64.exe" | find /I "obs64.exe" >nul',
          '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
  begin
    if ResultCode = 0 then
    begin
      Result := True;
      Exit;
    end;
  end;
  if Exec(ExpandConstant('{cmd}'),
          '/C tasklist /NH /FI "IMAGENAME eq obs32.exe" | find /I "obs32.exe" >nul',
          '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
  begin
    Result := (ResultCode = 0);
  end;
end;

function EnsureObsClosed(const ActionVerb: String; IsSilent: Boolean): Boolean;
var
  Choice: Integer;
begin
  Result := True;
  while IsObsRunning() do
  begin
    if IsSilent then
    begin
      Result := False;
      Exit;
    end;
    Choice := MsgBox(
      'OBS Studio esta abierto en este momento.' + #13#10 + #13#10 +
      'Por favor cierra OBS Studio antes de ' + ActionVerb + ' para evitar archivos bloqueados o residuos.' + #13#10 + #13#10 +
      'Pulsa "Reintentar" cuando hayas cerrado OBS, o "Cancelar" para salir.',
      mbError, MB_RETRYCANCEL);
    if Choice = IDCANCEL then
    begin
      Result := False;
      Exit;
    end;
  end;
end;

function InitializeSetup(): Boolean;
begin
  Result := EnsureObsClosed('instalar', WizardSilent);
end;

function InitializeUninstall(): Boolean;
var
  ConfigPath: String;
  Answer: Integer;
begin
  gRemoveUserConfig := False;

  if not EnsureObsClosed('desinstalar', UninstallSilent) then
  begin
    Result := False;
    Exit;
  end;

  ConfigPath := ExpandConstant('{userappdata}\obs-studio\plugin_config\iglesia-multi-rtmp');
  if (not UninstallSilent) and DirExists(ConfigPath) then
  begin
    Answer := MsgBox(
      '¿Deseas eliminar tambien tus canales guardados, claves y configuracion del plugin?' + #13#10 + #13#10 +
      '• SI = Desinstalacion 100% limpia (0 archivos residuales).' + #13#10 +
      '• NO = Conserva tus canales por si vuelves a instalar o actualizar despues.' + #13#10 + #13#10 +
      '(OBS Studio y tus demas plugins NO seran tocados en ningun caso).',
      mbConfirmation, MB_YESNO or MB_DEFBUTTON2);
    gRemoveUserConfig := (Answer = IDYES);
  end;

  Result := True;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  ConfigPath: String;
  LegacyInstallPath: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    // Limpiar tambien cualquier rastro de configuracion solo si el usuario lo autorizo
    if gRemoveUserConfig then
    begin
      ConfigPath := ExpandConstant('{userappdata}\obs-studio\plugin_config\iglesia-multi-rtmp');
      if DirExists(ConfigPath) then
        DelTree(ConfigPath, True, True, True);
    end;

    // Si existiera una copia antigua de este modulo en ProgramData, asegurar limpieza quirurgica
    LegacyInstallPath := ExpandConstant('{commonappdata}\obs-studio\plugins\iglesia-multi-rtmp');
    if DirExists(LegacyInstallPath) then
      DelTree(LegacyInstallPath, True, True, True);
  end;
end;
