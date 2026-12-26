<#
.SYNOPSIS
    Desinstalador selectivo y quirúrgico para instalaciones portables (ZIP) de JVERA OBS MultiSuite.
.DESCRIPTION
    Permite elegir qué utilidades eliminar (Multi-RTMP, Overlays & Biblia, Letras & Proyección)
    y si deseas conservar o borrar tus configuraciones personales. NUNCA toca OBS Studio.
#>
param(
    [switch]$RemoveConfig,
    [switch]$Silent,
    [string]$UserAppData = ""
)

$ErrorActionPreference = "Stop"

# Capturar %APPDATA% del usuario invocador ANTES de elevar UAC (evita apuntar al perfil Administrator)
$TargetAppData = if (-not [string]::IsNullOrWhiteSpace($UserAppData)) { $UserAppData } else { $env:APPDATA }

$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $IsAdmin) {
    $PsExe = Join-Path $PSHOME "powershell.exe"
    $ArgList = @("-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$PSCommandPath`"", "-UserAppData", "`"$TargetAppData`"")
    if ($RemoveConfig) { $ArgList += "-RemoveConfig" }
    if ($Silent) { $ArgList += "-Silent" }
    try {
        $p = Start-Process -FilePath $PsExe -ArgumentList $ArgList -Verb RunAs -PassThru -Wait
        exit $p.ExitCode
    } catch {
        Write-Error "Se requieren permisos de Administrador para desinstalar los plugins de $env:ProgramData\obs-studio\plugins."
        exit 1
    }
}

function Assert-ObsClosed {
    while (Get-Process -Name "obs64", "obs32" -ErrorAction SilentlyContinue) {
        if ($Silent) {
            Write-Error "OBS Studio está en ejecución. Ciérralo antes de desinstalar."
            exit 1
        }
        Write-Host "[AVISO] OBS Studio está abierto. Ciérralo primero para no dejar archivos bloqueados." -ForegroundColor Yellow
        Read-Host "Pulsa ENTER cuando hayas cerrado OBS Studio"
    }
}

Assert-ObsClosed

$OwnModules = @(
    @{ Id = "iglesia-multi-rtmp"; Name = "JVERA Multi-RTMP";               Rule = "" },
    @{ Id = "jvera-overlays";     Name = "JVERA Overlays & Biblia Studio"; Rule = "JVERA Overlays Studio (TCP 4480)" },
    @{ Id = "jvera-lyrics";       Name = "JVERA Letras & Proyección";      Rule = "JVERA Letras Proyeccion (TCP 4490)" }
)

$Installed = @()
foreach ($m in $OwnModules) {
    $PluginDir = Join-Path $env:ProgramData "obs-studio\plugins\$($m.Id)"
    if (Test-Path -LiteralPath $PluginDir) { $Installed += $m }
}

if ($Installed.Count -eq 0) {
    Write-Host "[INFO] No se encontraron módulos instalados de JVERA OBS MultiSuite." -ForegroundColor Cyan
    if (-not $Silent) { Read-Host "Pulsa ENTER para salir" }
    exit 0
}

$Selected = @()
if ($Silent) {
    $Selected = $Installed
} else {
    Write-Host "=== JVERA OBS MultiSuite — Desinstalación Selectiva ===" -ForegroundColor Cyan
    foreach ($m in $Installed) {
        $ans = Read-Host "¿Desinstalar $($m.Name)? (S/N) [S]"
        if ([string]::IsNullOrWhiteSpace($ans) -or $ans -match "^[sSyY]") {
            $Selected += $m
        }
    }
}

if ($Selected.Count -eq 0) {
    Write-Host "[INFO] No se seleccionó ningún módulo." -ForegroundColor Yellow
    if (-not $Silent) { Read-Host "Pulsa ENTER para salir" }
    exit 0
}

$ShouldRemoveConfig = $RemoveConfig.IsPresent
if (-not $Silent -and -not $ShouldRemoveConfig) {
    $ans = Read-Host "¿Borrar también tus configuraciones personales de los módulos elegidos? (S/N) [N = Conservar]"
    if ($ans -match "^[sSyY]") { $ShouldRemoveConfig = $true }
}

# Re-verificar que OBS no se haya reabierto durante los prompts (anti-TOCTOU)
Assert-ObsClosed

$NetshExe = Join-Path $env:SystemRoot "System32\netsh.exe"
$HadErrors = $false

foreach ($m in $Selected) {
    $PluginDir = Join-Path $env:ProgramData "obs-studio\plugins\$($m.Id)"
    if (Test-Path -LiteralPath $PluginDir) {
        try {
            Remove-Item -LiteralPath $PluginDir -Recurse -Force
            Write-Host "[OK] Utilidad eliminada: $($m.Name)" -ForegroundColor Green
        } catch {
            $HadErrors = $true
            Write-Warning "No se pudo eliminar completamente $PluginDir : $_"
        }
    }
    if (-not [string]::IsNullOrWhiteSpace($m.Rule) -and (Test-Path -LiteralPath $NetshExe)) {
        try { & $NetshExe advfirewall firewall delete rule name="$($m.Rule)" 2>$null | Out-Null } catch {}
    }
    if ($ShouldRemoveConfig -and -not [string]::IsNullOrWhiteSpace($TargetAppData)) {
        $CfgDir = Join-Path $TargetAppData "obs-studio\plugin_config\$($m.Id)"
        if (Test-Path -LiteralPath $CfgDir) {
            try {
                Remove-Item -LiteralPath $CfgDir -Recurse -Force
                Write-Host "[OK] Configuración personal eliminada: $CfgDir" -ForegroundColor Green
            } catch {
                $HadErrors = $true
                Write-Warning "No se pudo eliminar $CfgDir : $_"
            }
        }
    }
}

# Limpiar residuo legacy jvera-director si existiera
$LegacyDir = Join-Path $env:ProgramData "obs-studio\plugins\jvera-director"
if (Test-Path -LiteralPath $LegacyDir) {
    try { Remove-Item -LiteralPath $LegacyDir -Recurse -Force } catch {}
}

Write-Host ""
if ($HadErrors) {
    Write-Warning "Proceso completado con avisos. Verifica que OBS Studio esté cerrado."
} else {
    Write-Host "Proceso completado limpiamente. OBS Studio permanece intacto." -ForegroundColor Green
}
if (-not $Silent) { Read-Host "Pulsa ENTER para cerrar esta ventana" }
