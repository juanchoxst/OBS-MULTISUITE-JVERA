; ============================================================================
; JVERA OBS MultiSuite (Iglesia OBS Suite)
; Desarrollado por Juan Vera — Juda Services (https://judaservices.com)
; Instalador, Actualizador Limpio In-Place y Desinstalador Seguro con Revo
; ============================================================================
; ARQUITECTURA ANTI-BASURA (INSTALACION, ACTUALIZACION Y DESINSTALACION):
;   1. El directorio principal ({app}) vive AISLADO en:
;        C:\Program Files\JVERA OBS MultiSuite\
;      InstallLocation en el Registro NUNCA apunta a OBS Studio (Revo-safe).
;   2. Mismo AppId en todas las versiones -> actualizar encima JAMAS crea
;      entradas duplicadas en Windows "Aplicaciones instaladas".
;   3. [InstallDelete] limpia quirurgicamente SOLO los archivos viejos de
;      nuestros 2 modulos antes de copiar los nuevos -> 0 archivos zombis
;      al actualizar y 100% intactos tus datos en %APPDATA%\obs-studio\plugin_config\.
;   4. El desinstalador borra solo nuestros modulos, quita la regla Firewall
;      TCP 4480 y pregunta si deseas eliminar tus configuraciones para 0 bytes.
; ============================================================================

#ifndef AppVersion
  #define AppVersion "0.2.2"
#endif

#ifndef StageDir
  #define StageDir "..\release\windows-x64"
#endif

[Setup]
AppId={{8E9A3F6D-4B21-4E5A-9C71-7F63D2B9A101}
AppName=JVERA OBS MultiSuite
AppVersion={#AppVersion}
AppVerName=JVERA OBS MultiSuite v{#AppVersion}
AppPublisher=Juan Vera — Juda Services
AppPublisherURL=https://judaservices.com
AppSupportURL=https://judaservices.com
AppUpdatesURL=https://github.com/juanchoxst/OBS-MULTISUITE-JVERA/releases
DefaultDirName={autopf}\JVERA OBS MultiSuite
DisableDirPage=yes
DirExistsWarning=no
DefaultGroupName=JVERA OBS MultiSuite
DisableProgramGroupPage=no
UsePreviousGroup=yes
UsePreviousTasks=yes
AllowNoIcons=yes
UninstallFilesDir={app}
UninstallDisplayName=JVERA OBS MultiSuite (Plugins OBS — por Juan Vera / Juda Services)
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
Name: "multirtmp"; Description: "IglesiaStream Multi-RTMP — Multi-transmision visual (9 plataformas + RTMP propio)"; Types: full custom; Flags: checkablealone
Name: "overlays"; Description: "JVERA Overlays Studio — 180 plantillas oficiales + Mis Plantillas + Buscador Biblico Rapido"; Types: full custom; Flags: checkablealone
; --- Proximos modulos de la suite ---
; Name: "smartframing"; Description: "Encuadres y Zooms (PTZ Virtual)"; Types: full
; Name: "transitions"; Description: "Pack de Transiciones Limpias para Cultos"; Types: full

[Tasks]
Name: "firewall"; Description: "Permitir control Wi-Fi desde Tablet/Celular (agrega regla Firewall Windows TCP 4480 en red privada)"; GroupDescription: "Red local (opcional — por defecto solo local 127.0.0.1):"; Components: overlays; Flags: unchecked

[InstallDelete]
; ACTUALIZACION LIMPIA SIN BASURA:
; Antes de copiar los archivos de la nueva version, elimina los binarios/web viejos
; UNICAMENTE de nuestras propias carpetas de modulos.
; - Elimina archivos obsoletos o renombrados entre versiones (0% archivos zombis).
; - Si el usuario desmarca un modulo al actualizar, ese modulo se limpia por completo.
; - NUNCA toca OBS Studio, otros plugins ni %APPDATA%\obs-studio\plugin_config\ (tus canales, claves, plantillas propias y Biblias quedan 100% intactas).
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\iglesia-multi-rtmp"
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\jvera-overlays"
Type: filesandordirs; Name: "{app}\preview"

[Files]
; Manifiesto y guias en la carpeta aislada de la suite (nunca dentro de OBS)
Source: "..\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\buildspec.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\preview\multi-rtmp-ui-preview.html"; DestDir: "{app}\preview"; Flags: ignoreversion

; Modulo 1: IglesiaStream Multi-RTMP (subcarpeta aislada)
Source: "{#StageDir}\iglesia-multi-rtmp\*"; DestDir: "{commonappdata}\obs-studio\plugins\iglesia-multi-rtmp"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: multirtmp

; Modulo 2: JVERA Overlays Studio (subcarpeta aislada, 180 plantillas + Biblia offline)
Source: "{#StageDir}\jvera-overlays\*"; DestDir: "{commonappdata}\obs-studio\plugins\jvera-overlays"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: overlays

[Icons]
Name: "{group}\Desinstalar JVERA OBS MultiSuite"; Filename: "{uninstallexe}"; Comment: "Desinstala limpiamente la suite sin tocar OBS Studio ni otros plugins"
Name: "{group}\Guia y Documentacion (README)"; Filename: "{app}\README.md"
Name: "{group}\Web del Desarrollador — Juan Vera (JudaServices.com)"; Filename: "https://judaservices.com"; Comment: "Desarrollo de software, plugins OBS, IA y produccion audiovisual"

[Run]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""JVERA Overlays Studio (TCP 4480)"" dir=in action=allow protocol=TCP localport=4480 profile=private"; Flags: runhidden; Tasks: firewall

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""JVERA Overlays Studio (TCP 4480)"""; Flags: runhidden; RunOnceId: "RemoveJveraOverlaysFirewallRule"

[UninstallDelete]
; Limpieza quirurgica: borra UNICAMENTE nuestras subcarpetas de modulos y nuestra carpeta de suite.
; NUNCA borra {commonappdata}\obs-studio\plugins ni C:\Program Files\obs-studio.
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\iglesia-multi-rtmp"
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\jvera-overlays"
Type: filesandordirs; Name: "{app}\preview"
Type: dirifempty; Name: "{app}"

[Messages]
spanish.WelcomeLabel2=Este asistente instalara o actualizara [name/ver] para OBS Studio.%nDesarrollado por Juan Vera — Juda Services (https://judaservices.com).%n%n• Actualizacion limpia sin basura: si ya tienes una version anterior, reemplaza los archivos obsoletos y CONSERVA tus canales, claves, plantillas propias y Biblias.%n• Instalacion aislada y segura (no mezcla archivos dentro de OBS; segura con Revo Uninstaller).%n%nCierra OBS Studio antes de continuar.
spanish.FinishedLabel=La instalacion de [name] ha finalizado con exito.%n%nAbre OBS Studio y entra a Paneles (Docks) -> IglesiaStream • Multi-RTMP y JVERA Overlays • Studio.%n%nDesarrollado por Juan Vera — Juda Services (https://judaservices.com).

[Code]
var
  gRemoveUserConfig: Boolean;
  gPreviousVersion: String;

function GetInstalledSuiteVersion(): String;
var
  RegPath, Ver: String;
begin
  Result := '';
  RegPath := 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{8E9A3F6D-4B21-4E5A-9C71-7F63D2B9A101}_is1';
  if RegQueryStringValue(HKLM, RegPath, 'DisplayVersion', Ver) then
  begin
    Result := Ver;
    Exit;
  end;
  if RegQueryStringValue(HKCU, RegPath, 'DisplayVersion', Ver) then
  begin
    Result := Ver;
  end;
end;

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
  gPreviousVersion := GetInstalledSuiteVersion();
  Result := EnsureObsClosed('instalar o actualizar', WizardSilent);
end;

procedure InitializeWizard();
begin
  if gPreviousVersion <> '' then
  begin
    WizardForm.WelcomeLabel1.Caption := 'Actualizar JVERA OBS MultiSuite a v{#AppVersion}';
    WizardForm.WelcomeLabel2.Caption :=
      'Se detecto una version instalada: v' + gPreviousVersion + '.' + #13#10 + #13#10 +
      '• Actualizacion limpia directa (no necesitas desinstalar antes).' + #13#10 +
      '• Se limpiaran automaticamente los archivos obsoletos del programa (0% basura).' + #13#10 +
      '• Tus canales RTMP, claves, plantillas propias, logos y Biblias instaladas se CONSERVARAN al 100%.' + #13#10 + #13#10 +
      'Desarrollado por Juan Vera — Juda Services (https://judaservices.com).';
  end;
end;

function InitializeUninstall(): Boolean;
var
  CfgRtmp, CfgOvl: String;
  Answer: Integer;
begin
  gRemoveUserConfig := False;

  if not EnsureObsClosed('desinstalar', UninstallSilent) then
  begin
    Result := False;
    Exit;
  end;

  CfgRtmp := ExpandConstant('{userappdata}\obs-studio\plugin_config\iglesia-multi-rtmp');
  CfgOvl  := ExpandConstant('{userappdata}\obs-studio\plugin_config\jvera-overlays');
  if (not UninstallSilent) and (DirExists(CfgRtmp) or DirExists(CfgOvl)) then
  begin
    Answer := MsgBox(
      '¿Deseas eliminar tambien tus canales, overlays, plantillas propias, Biblias instaladas y configuracion guardada?' + #13#10 + #13#10 +
      '• SI = Desinstalacion 100% limpia (0 archivos residuales).' + #13#10 +
      '• NO = Conserva tu configuracion por si vuelves a instalar o actualizar despues.' + #13#10 + #13#10 +
      '(OBS Studio y tus demas plugins NO seran tocados en ningun caso).',
      mbConfirmation, MB_YESNO or MB_DEFBUTTON2);
    gRemoveUserConfig := (Answer = IDYES);
  end;

  Result := True;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  P: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    if gRemoveUserConfig then
    begin
      P := ExpandConstant('{userappdata}\obs-studio\plugin_config\iglesia-multi-rtmp');
      if DirExists(P) then DelTree(P, True, True, True);
      P := ExpandConstant('{userappdata}\obs-studio\plugin_config\jvera-overlays');
      if DirExists(P) then DelTree(P, True, True, True);
    end;

    P := ExpandConstant('{commonappdata}\obs-studio\plugins\iglesia-multi-rtmp');
    if DirExists(P) then DelTree(P, True, True, True);

    P := ExpandConstant('{commonappdata}\obs-studio\plugins\jvera-overlays');
    if DirExists(P) then DelTree(P, True, True, True);
  end;
end;
