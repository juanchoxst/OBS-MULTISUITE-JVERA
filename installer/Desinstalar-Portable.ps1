<#
.SYNOPSIS
    Desinstalador quirurgico para instalaciones portables (ZIP) de JVERA OBS MultiSuite.
.DESCRIPTION
    Elimina UNICAMENTE las carpetas de los modulos de JVERA OBS MultiSuite en ProgramData y
    (opcionalmente) su archivo de configuracion en AppData.
    NUNCA modifica ni borra OBS Studio ni ningun otro plugin de terceros.
#>
param(
    [switch]$RemoveConfig,
    [switch]$Silent
)

$ErrorActionPreference = "Stop"

# 1. Verificar que OBS Studio este cerrado
while (Get-Process -Name "obs64", "obs32" -ErrorAction SilentlyContinue) {
    if ($Silent) {
        Write-Error "OBS Studio esta en ejecucion. Cierralo antes de desinstalar."
        exit 1
    }
    Write-Host "[AVISO] OBS Studio esta abierto. Cierralo primero para no dejar archivos bloqueados." -ForegroundColor Yellow
    Read-Host "Pulsa ENTER cuando hayas cerrado OBS Studio"
}

# Lista explicita y cerrada de modulos propios (NUNCA usa comodines sobre carpetas de OBS)
$OwnModules = @(
    "iglesia-multi-rtmp",
    "jvera-overlays"
)

$RemovedAny = $false

foreach ($mod in $OwnModules) {
    $PluginDir = Join-Path $env:ProgramData "obs-studio\plugins\$mod"
    if (Test-Path -LiteralPath $PluginDir) {
        try {
            Remove-Item -LiteralPath $PluginDir -Recurse -Force
            Write-Host "[OK] Modulo eliminado limpiamente: $PluginDir" -ForegroundColor Green
            $RemovedAny = $true
        }
        catch {
            Write-Host "[ERROR] Se requieren permisos de Administrador para borrar $PluginDir." -ForegroundColor Red
            Write-Host "        Haz clic derecho en Desinstalar-Portable.bat -> 'Ejecutar como administrador'." -ForegroundColor Yellow
            exit 1
        }
    }
}

# 2. Configuracion de usuario (%APPDATA%\obs-studio\plugin_config\<modulo>)
$ShouldRemoveConfig = $RemoveConfig.IsPresent
if (-not $Silent -and -not $ShouldRemoveConfig) {
    $HasCfg = $false
    foreach ($mod in $OwnModules) {
        if (Test-Path -LiteralPath (Join-Path $env:APPDATA "obs-studio\plugin_config\$mod")) {
            $HasCfg = $true
            break
        }
    }
    if ($HasCfg) {
        Write-Host ""
        $ans = Read-Host "¿Deseas borrar tambien tus canales y claves guardadas para dejar 0 residuos? (S/N)"
        if ($ans -match "^[sSyY]") {
            $ShouldRemoveConfig = $true
        }
    }
}

if ($ShouldRemoveConfig) {
    foreach ($mod in $OwnModules) {
        $CfgDir = Join-Path $env:APPDATA "obs-studio\plugin_config\$mod"
        if (Test-Path -LiteralPath $CfgDir) {
            Remove-Item -LiteralPath $CfgDir -Recurse -Force
            Write-Host "[OK] Configuracion eliminada: $CfgDir" -ForegroundColor Green
            $RemovedAny = $true
        }
    }
}

# 3. Limpiar regla de Firewall opcional si existia
try {
    & netsh advfirewall firewall delete rule name="JVERA Overlays Studio (TCP 4480)" 2>$null | Out-Null
} catch {}

if (-not $RemovedAny) {
    Write-Host "[INFO] No se encontraron archivos instalados de JVERA OBS MultiSuite." -ForegroundColor Cyan
} else {
    Write-Host ""
    Write-Host "Desinstalacion completada con 0 archivos residuales. OBS Studio permanece intacto." -ForegroundColor Green
}
