; ============================================================================
; JVERA OBS MultiSuite v1.0.3 — Instalador y Desinstalador Selectivo Pro
; Desarrollado por Juan Vera — Juda Services (https://judaservices.com)
; ============================================================================
; 1. 3 Utilidades 100% independientes seleccionables al instalar Y al desinstalar:
;    - JVERA Multi-RTMP (iglesia-multi-rtmp)
;    - JVERA Overlays & Biblia Studio (jvera-overlays, puerto 4480)
;    - JVERA Letras & Proyección (jvera-lyrics, puerto 4490)
; 2. Actualización limpia sin romper diseños ni configs:
;    - [InstallDelete] actúa ÚNICAMENTE sobre los componentes marcados.
;    - Jamás toca %APPDATA%\obs-studio\plugin_config\ ni OBS Studio.
; 3. Desinstalador gráfico selectivo (Revo-safe):
;    - Permite desinstalar solo 1 módulo (parcial) o todos (completa).
;    - Conservar datos personales viene marcado por seguridad por defecto.
; ============================================================================

#ifndef AppVersion
  #define AppVersion "1.0.3"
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
UsePreviousSetupType=yes
UsePreviousTasks=yes
AllowNoIcons=yes
UninstallFilesDir={app}
UninstallDisplayName=JVERA OBS MultiSuite (Plugins OBS — por Juan Vera / Juda Services)
UninstallDisplayIcon={app}\jvera-suite.ico
SetupIconFile=assets\jvera-suite.ico
LicenseFile=..\LICENSE
WizardImageFile=assets\wizard-sidebar-100.bmp,assets\wizard-sidebar-200.bmp
WizardSmallImageFile=assets\wizard-small-100.bmp,assets\wizard-small-200.bmp
WizardImageStretch=yes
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
Name: "full"; Description: "Instalación completa (las 3 utilidades independientes)"
Name: "custom"; Description: "Instalación personalizada (elige qué utilidades instalar o actualizar)"; Flags: iscustom

[Components]
Name: "multirtmp"; Description: "JVERA Multi-RTMP — Multi-transmisión visual (9+ plataformas, encuadre vertical compartido y monitor Wi-Fi)"; Types: full custom; Flags: checkablealone
Name: "overlays"; Description: "JVERA Overlays & Biblia Studio — 180 plantillas, Biblia Offline, QR SVG, Mensajes y Control Deck Wi-Fi (:4480)"; Types: full custom; Flags: checkablealone
Name: "lyrics"; Description: "JVERA Letras & Proyección — Cancionero offline, Setlist y Triple Salida (OBS / Proyector / Cantantes :4490)"; Types: full custom; Flags: checkablealone

[Tasks]
Name: "firewall_multirtmp"; Description: "Permitir Monitor Wi-Fi de Multi-RTMP en la red privada local (TCP 4500)"; GroupDescription: "Red local Wi-Fi (opcional)"; Components: multirtmp; Flags: unchecked
Name: "firewall_overlays"; Description: "Permitir control Wi-Fi de Overlays & Deck desde Tablet (regla Firewall TCP 4480 en red privada)"; GroupDescription: "Red local Wi-Fi (opcional — por defecto solo local 127.0.0.1):"; Components: overlays; Flags: unchecked
Name: "firewall_lyrics"; Description: "Permitir control Wi-Fi de Letras & Monitor Cantantes desde Tablet (regla Firewall TCP 4490 en red privada)"; GroupDescription: "Red local Wi-Fi (opcional — por defecto solo local 127.0.0.1):"; Components: lyrics; Flags: unchecked

[InstallDelete]
; ACTUALIZACION LIMPIA POR COMPONENTE:
; Solo reemplaza los archivos binarios/web del componente que el usuario eligió instalar/actualizar.
; NUNCA borra otros módulos instalados ni toca %APPDATA%\obs-studio\plugin_config\.
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\iglesia-multi-rtmp"; Components: multirtmp
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\jvera-overlays"; Components: overlays
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\jvera-lyrics"; Components: lyrics
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\jvera-director"
Type: filesandordirs; Name: "{app}\preview"

[Files]
Source: "assets\jvera-suite.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\THIRD-PARTY-NOTICES.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\CHANGELOG.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\MANUAL-USUARIO.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\ROADMAP.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\buildspec.json"; DestDir: "{app}"; Flags: ignoreversion

; Utilidad 1: JVERA Multi-RTMP (excluye .pdb de producción)
Source: "{#StageDir}\iglesia-multi-rtmp\*"; DestDir: "{commonappdata}\obs-studio\plugins\iglesia-multi-rtmp"; Excludes: "*.pdb"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: multirtmp

; Utilidad 2: JVERA Overlays & Biblia Studio
Source: "{#StageDir}\jvera-overlays\*"; DestDir: "{commonappdata}\obs-studio\plugins\jvera-overlays"; Excludes: "*.pdb"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: overlays

; Utilidad 3: JVERA Letras & Proyección
Source: "{#StageDir}\jvera-lyrics\*"; DestDir: "{commonappdata}\obs-studio\plugins\jvera-lyrics"; Excludes: "*.pdb"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: lyrics

[Icons]
Name: "{group}\Desinstalar o Gestionar Módulos — JVERA OBS MultiSuite"; Filename: "{uninstallexe}"; IconFilename: "{app}\jvera-suite.ico"; Comment: "Desinstala módulos seleccionados o la suite completa sin tocar OBS Studio"
Name: "{group}\Manual Completo del Operador (Multimonitor, 4K y Guía)"; Filename: "{app}\MANUAL-USUARIO.md"
Name: "{group}\Guía y Documentación (README)"; Filename: "{app}\README.md"
Name: "{group}\Web del Desarrollador — Juan Vera (JudaServices.com)"; Filename: "https://judaservices.com"; IconFilename: "{app}\jvera-suite.ico"; Comment: "Desarrollo de software, plugins OBS, IA y producción audiovisual"

[Run]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""JVERA Multi-RTMP Monitor (TCP 4500)"""; Flags: runhidden; Tasks: firewall_multirtmp
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""JVERA Multi-RTMP Monitor (TCP 4500)"" dir=in action=allow protocol=TCP localport=4500 profile=private remoteip=LocalSubnet"; Flags: runhidden; Tasks: firewall_multirtmp
; Eliminar cualquier regla previa antes de agregarla para evitar duplicados en cada actualización
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""JVERA Overlays Studio (TCP 4480)"""; Flags: runhidden; Tasks: firewall_overlays
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""JVERA Overlays Studio (TCP 4480)"" dir=in action=allow protocol=TCP localport=4480 profile=private"; Flags: runhidden; Tasks: firewall_overlays
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""JVERA Letras Proyeccion (TCP 4490)"""; Flags: runhidden; Tasks: firewall_lyrics
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall add rule name=""JVERA Letras Proyeccion (TCP 4490)"" dir=in action=allow protocol=TCP localport=4490 profile=private"; Flags: runhidden; Tasks: firewall_lyrics
; Casilla opcional al finalizar la instalación (se abre una sola vez como usuario normal, nunca al abrir OBS)
Filename: "https://judaservices.com"; Description: "Abrir judaservices.com (guía de inicio rápido, soporte y novedades)"; Flags: postinstall nowait shellexec skipifsilent runasoriginaluser

[UninstallRun]
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""JVERA Multi-RTMP Monitor (TCP 4500)"""; Flags: runhidden; RunOnceId: "RemoveMultiRtmpMonitorRule"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""JVERA Overlays Studio (TCP 4480)"""; Flags: runhidden; RunOnceId: "RemoveJveraOverlaysFirewallRule"
Filename: "{sys}\netsh.exe"; Parameters: "advfirewall firewall delete rule name=""JVERA Letras Proyeccion (TCP 4490)"""; Flags: runhidden; RunOnceId: "RemoveJveraLyricsFirewallRule"

[UninstallDelete]
; Solo se ejecuta cuando el usuario elige desinstalar TODOS los módulos instalados.
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\iglesia-multi-rtmp"
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\jvera-overlays"
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\jvera-lyrics"
Type: filesandordirs; Name: "{commonappdata}\obs-studio\plugins\jvera-director"
Type: filesandordirs; Name: "{app}\preview"
Type: dirifempty; Name: "{app}"

[Messages]
spanish.WelcomeLabel2=Este asistente instalará o actualizará [name/ver] para OBS Studio.%nDesarrollado por Juan Vera — Juda Services (https://judaservices.com).%n%n• 3 utilidades independientes: elige cuáles instalar o actualizar.%n• Protección total de datos: tus canales RTMP, claves, plantillas propias, Biblias y cancionero NUNCA se sobrescriben (se crea snapshot automático antes de migrar).%n• Desinstalación selectiva y segura con Revo Uninstaller.%n%nCierra OBS Studio antes de continuar.
spanish.FinishedLabel=La instalación de [name] ha finalizado con éxito.%n%nAbre OBS Studio y entra a Paneles (Docks) para activar las utilidades que elegiste:%n• JVERA Multi-RTMP%n• JVERA Overlays • Studio%n• JVERA Letras • Proyección%n%nDesarrollado por Juan Vera — Juda Services (https://judaservices.com).

[Code]
var
  gRemoveUserConfig: Boolean;
  gRmRtmp, gRmOverlays, gRmLyrics: Boolean;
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
          '/C "' + ExpandConstant('{sys}\tasklist.exe') + '" /NH /FI "IMAGENAME eq obs64.exe" | "' + ExpandConstant('{sys}\find.exe') + '" /I "obs64.exe" >nul',
          '', SW_HIDE, ewWaitUntilTerminated, ResultCode) then
  begin
    if ResultCode = 0 then
    begin
      Result := True;
      Exit;
    end;
  end;
  if Exec(ExpandConstant('{cmd}'),
          '/C "' + ExpandConstant('{sys}\tasklist.exe') + '" /NH /FI "IMAGENAME eq obs32.exe" | "' + ExpandConstant('{sys}\find.exe') + '" /I "obs32.exe" >nul',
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
      'OBS Studio está abierto en este momento.' + #13#10 + #13#10 +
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
      'Se detectó una versión instalada: v' + gPreviousVersion + '.' + #13#10 + #13#10 +
      '• Actualización limpia por componente (no necesitas desinstalar antes).' + #13#10 +
      '• Solo se actualizarán los módulos que marques en el siguiente paso.' + #13#10 +
      '• Tus canales RTMP, claves, plantillas propias, logos, Biblias y canciones se CONSERVAN al 100% (con snapshot automático de seguridad).' + #13#10 + #13#10 +
      'Desarrollado por Juan Vera — Juda Services (https://judaservices.com).';
  end;
end;

procedure RemoveFirewallRuleByName(const RuleName: String);
var
  RC: Integer;
begin
  Exec(ExpandConstant('{sys}\netsh.exe'),
       'advfirewall firewall delete rule name="' + RuleName + '"',
       '', SW_HIDE, ewWaitUntilTerminated, RC);
end;

function ShowSelectiveUninstallDialog(HasRtmp, HasOvl, HasLyr: Boolean): Integer;
var
  Form: TSetupForm;
  TitleLbl, SubLbl, DataNoteLbl: TNewStaticText;
  ChkRtmp, ChkOvl, ChkLyr, ChkData: TNewCheckBox;
  BtnOk, BtnCancel: TNewButton;
  Y: Integer;
begin
  Result := mrCancel;
  Form := CreateCustomForm(ScaleX(470), ScaleY(310), False, True);
  try
    Form.Caption := 'JVERA OBS MultiSuite — Desinstalación Selectiva';
    Form.Position := poScreenCenter;

    TitleLbl := TNewStaticText.Create(Form);
    TitleLbl.Parent := Form;
    TitleLbl.Left := ScaleX(18);
    TitleLbl.Top := ScaleY(14);
    TitleLbl.Width := ScaleX(434);
    TitleLbl.Font.Style := [fsBold];
    TitleLbl.Font.Size := 10;
    TitleLbl.Caption := 'Elige qué utilidades deseas desinstalar de OBS Studio:';

    SubLbl := TNewStaticText.Create(Form);
    SubLbl.Parent := Form;
    SubLbl.Left := ScaleX(18);
    SubLbl.Top := ScaleY(36);
    SubLbl.Width := ScaleX(434);
    SubLbl.WordWrap := True;
    SubLbl.Caption := 'Si desmarcas una utilidad, seguirá instalada y funcionando normalmente en OBS.';

    Y := ScaleY(66);

    ChkRtmp := TNewCheckBox.Create(Form);
    ChkRtmp.Parent := Form;
    ChkRtmp.Left := ScaleX(24);
    ChkRtmp.Top := Y;
    ChkRtmp.Width := ScaleX(420);
    ChkRtmp.Caption := 'JVERA Multi-RTMP (Multi-transmisión visual)';
    ChkRtmp.Checked := HasRtmp;
    ChkRtmp.Enabled := HasRtmp;
    if HasRtmp then Y := Y + ScaleY(26) else ChkRtmp.Visible := False;

    ChkOvl := TNewCheckBox.Create(Form);
    ChkOvl.Parent := Form;
    ChkOvl.Left := ScaleX(24);
    ChkOvl.Top := Y;
    ChkOvl.Width := ScaleX(420);
    ChkOvl.Caption := 'JVERA Overlays & Biblia Studio (180 plantillas + Biblia + Control Deck)';
    ChkOvl.Checked := HasOvl;
    ChkOvl.Enabled := HasOvl;
    if HasOvl then Y := Y + ScaleY(26) else ChkOvl.Visible := False;

    ChkLyr := TNewCheckBox.Create(Form);
    ChkLyr.Parent := Form;
    ChkLyr.Left := ScaleX(24);
    ChkLyr.Top := Y;
    ChkLyr.Width := ScaleX(420);
    ChkLyr.Caption := 'JVERA Letras & Proyección (Cancionero offline + Triple Salida)';
    ChkLyr.Checked := HasLyr;
    ChkLyr.Enabled := HasLyr;
    if HasLyr then Y := Y + ScaleY(32) else ChkLyr.Visible := False;

    ChkData := TNewCheckBox.Create(Form);
    ChkData.Parent := Form;
    ChkData.Left := ScaleX(24);
    ChkData.Top := Y;
    ChkData.Width := ScaleX(420);
    ChkData.Font.Style := [fsBold];
    ChkData.Caption := 'Borrar también mis configuraciones personales (dejar 0 bytes)';
    ChkData.Checked := False;

    DataNoteLbl := TNewStaticText.Create(Form);
    DataNoteLbl.Parent := Form;
    DataNoteLbl.Left := ScaleX(42);
    DataNoteLbl.Top := Y + ScaleY(22);
    DataNoteLbl.Width := ScaleX(406);
    DataNoteLbl.WordWrap := True;
    DataNoteLbl.Caption := 'Déjalo SIN marcar para conservar tus canales RTMP, claves, plantillas propias, Biblias y canciones por si reinstalas después. (OBS Studio nunca se toca).';

    BtnOk := TNewButton.Create(Form);
    BtnOk.Parent := Form;
    BtnOk.Left := ScaleX(250);
    BtnOk.Top := ScaleY(262);
    BtnOk.Width := ScaleX(100);
    BtnOk.Height := ScaleY(28);
    BtnOk.Caption := 'Desinstalar';
    BtnOk.ModalResult := mrOk;
    BtnOk.Default := True;

    BtnCancel := TNewButton.Create(Form);
    BtnCancel.Parent := Form;
    BtnCancel.Left := ScaleX(358);
    BtnCancel.Top := ScaleY(262);
    BtnCancel.Width := ScaleX(94);
    BtnCancel.Height := ScaleY(28);
    BtnCancel.Caption := 'Cancelar';
    BtnCancel.ModalResult := mrCancel;
    BtnCancel.Cancel := True;

    Result := Form.ShowModal();
    if Result = mrOk then
    begin
      gRmRtmp := HasRtmp and ChkRtmp.Checked;
      gRmOverlays := HasOvl and ChkOvl.Checked;
      gRmLyrics := HasLyr and ChkLyr.Checked;
      gRemoveUserConfig := ChkData.Checked;
    end;
  finally
    Form.Free;
  end;
end;

function InitializeUninstall(): Boolean;
var
  PlugRoot, CfgRoot: String;
  HasRtmp, HasOvl, HasLyr: Boolean;
  SelectedCount, InstalledCount: Integer;
begin
  gRemoveUserConfig := False;
  gRmRtmp := True;
  gRmOverlays := True;
  gRmLyrics := True;

  if not EnsureObsClosed('desinstalar', UninstallSilent) then
  begin
    Result := False;
    Exit;
  end;

  PlugRoot := ExpandConstant('{commonappdata}\obs-studio\plugins\');
  CfgRoot  := ExpandConstant('{userappdata}\obs-studio\plugin_config\');
  HasRtmp := DirExists(PlugRoot + 'iglesia-multi-rtmp');
  HasOvl  := DirExists(PlugRoot + 'jvera-overlays');
  HasLyr  := DirExists(PlugRoot + 'jvera-lyrics');
  InstalledCount := Integer(HasRtmp) + Integer(HasOvl) + Integer(HasLyr);

  if UninstallSilent or (InstalledCount = 0) then
  begin
    Result := True;
    Exit;
  end;

  if ShowSelectiveUninstallDialog(HasRtmp, HasOvl, HasLyr) <> mrOk then
  begin
    Result := False;
    Exit;
  end;

  SelectedCount := Integer(gRmRtmp) + Integer(gRmOverlays) + Integer(gRmLyrics);
  if SelectedCount = 0 then
  begin
    MsgBox('No seleccionaste ninguna utilidad para desinstalar.', mbInformation, MB_OK);
    Result := False;
    Exit;
  end;

  // DESINSTALACION PARCIAL: borra solo los módulos elegidos, actualiza los componentes
  // guardados en el Registro (para que futuras actualizaciones no reinstalen lo borrado)
  // y mantiene la suite y el desinstalador activos para los demás módulos.
  if SelectedCount < InstalledCount then
  begin
    if not EnsureObsClosed('desinstalar', UninstallSilent) then
    begin
      Result := False;
      Exit;
    end;
    if gRmRtmp then
    begin
      if DelTree(PlugRoot + 'iglesia-multi-rtmp', True, True, True) then
      begin
        RemoveFirewallRuleByName('JVERA Multi-RTMP Monitor (TCP 4500)');
        if gRemoveUserConfig then DelTree(CfgRoot + 'iglesia-multi-rtmp', True, True, True);
      end else gRmRtmp := False;
    end;
    if gRmOverlays then
    begin
      if DelTree(PlugRoot + 'jvera-overlays', True, True, True) then
      begin
        RemoveFirewallRuleByName('JVERA Overlays Studio (TCP 4480)');
        if gRemoveUserConfig then DelTree(CfgRoot + 'jvera-overlays', True, True, True);
      end else gRmOverlays := False;
    end;
    if gRmLyrics then
    begin
      if DelTree(PlugRoot + 'jvera-lyrics', True, True, True) then
      begin
        RemoveFirewallRuleByName('JVERA Letras Proyeccion (TCP 4490)');
        if gRemoveUserConfig then DelTree(CfgRoot + 'jvera-lyrics', True, True, True);
      end else gRmLyrics := False;
    end;

    // Sincronizar "Inno Setup: Selected Components" con los módulos que permanecen instalados
    PlugRoot := '';
    if HasRtmp and (not gRmRtmp) then PlugRoot := 'multirtmp';
    if HasOvl and (not gRmOverlays) then
    begin
      if PlugRoot <> '' then PlugRoot := PlugRoot + ',';
      PlugRoot := PlugRoot + 'overlays';
    end;
    if HasLyr and (not gRmLyrics) then
    begin
      if PlugRoot <> '' then PlugRoot := PlugRoot + ',';
      PlugRoot := PlugRoot + 'lyrics';
    end;
    CfgRoot := 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{8E9A3F6D-4B21-4E5A-9C71-7F63D2B9A101}_is1';
    if RegKeyExists(HKLM, CfgRoot) then
    begin
      RegWriteStringValue(HKLM, CfgRoot, 'Inno Setup: Selected Components', PlugRoot);
      RegWriteStringValue(HKLM, CfgRoot, 'Inno Setup: Setup Type', 'custom');
    end;

    MsgBox(
      'Desinstalación selectiva completada con éxito.' + #13#10 + #13#10 +
      'Las demás utilidades de JVERA OBS MultiSuite permanecen intactas y futuras actualizaciones respetarán tu selección.',
      mbInformation, MB_OK);
    Result := False;
    Exit;
  end;

  // DESINSTALACION COMPLETA (todos los módulos seleccionados)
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
      P := ExpandConstant('{userappdata}\obs-studio\plugin_config\jvera-lyrics');
      if DirExists(P) then DelTree(P, True, True, True);
      P := ExpandConstant('{userappdata}\obs-studio\plugin_config\jvera-director');
      if DirExists(P) then DelTree(P, True, True, True);
    end;

    P := ExpandConstant('{commonappdata}\obs-studio\plugins\iglesia-multi-rtmp');
    if DirExists(P) then DelTree(P, True, True, True);
    P := ExpandConstant('{commonappdata}\obs-studio\plugins\jvera-overlays');
    if DirExists(P) then DelTree(P, True, True, True);
    P := ExpandConstant('{commonappdata}\obs-studio\plugins\jvera-lyrics');
    if DirExists(P) then DelTree(P, True, True, True);
    P := ExpandConstant('{commonappdata}\obs-studio\plugins\jvera-director');
    if DirExists(P) then DelTree(P, True, True, True);
  end;
end;
