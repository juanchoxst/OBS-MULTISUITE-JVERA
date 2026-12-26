<#
.SYNOPSIS
    Compila Iglesia OBS Suite en Windows x64, opcionalmente instala en OBS y crea el instalador .exe.
.EXAMPLE
    .\scripts\build-windows.ps1 -Qt6Dir "C:\Qt\6.8.3\msvc2022_64" -InstallToObs -BuildInstaller
#>
param(
    [string]$ObsVersion = "32.2.2",
    [string]$Qt6Dir = "",
    [string]$GithubRepo = "",
    [switch]$InstallToObs,
    [switch]$BuildInstaller
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot

if (-not (Get-Command cmake -ErrorAction SilentlyContinue) -and (Test-Path "C:\Program Files\CMake\bin\cmake.exe")) {
    $env:PATH = "C:\Program Files\CMake\bin;" + $env:PATH
}
if (-not (Get-Command cmake -ErrorAction SilentlyContinue)) {
    Write-Host "CMake no esta instalado. Puedes instalarlo con:" -ForegroundColor Yellow
    Write-Host "  winget install Kitware.CMake" -ForegroundColor White
    exit 1
}

if ([string]::IsNullOrWhiteSpace($Qt6Dir) -and (Test-Path (Join-Path $RepoRoot ".deps\qt6\lib\cmake\Qt6\Qt6Config.cmake"))) {
    $Qt6Dir = Join-Path $RepoRoot ".deps\qt6"
}

# 1. Preparar OBS SDK si hace falta
& (Join-Path $PSScriptRoot "setup-obs-sdk.ps1") -ObsVersion $ObsVersion

# 2. Configurar con CMake
$ConfigureArgs = @("--preset", "windows-x64")
if (-not [string]::IsNullOrWhiteSpace($Qt6Dir)) {
    $ConfigureArgs += "-DCMAKE_PREFIX_PATH=$Qt6Dir"
}
if (-not [string]::IsNullOrWhiteSpace($GithubRepo)) {
    $ConfigureArgs += "-DIGLESIA_GITHUB_REPO=$GithubRepo"
}

Push-Location $RepoRoot
try {
    Write-Host "[BUILD] Configurando CMake..." -ForegroundColor Cyan
    & cmake @ConfigureArgs
    if ($LASTEXITCODE -ne 0) { throw "CMake configure fallo." }

    Write-Host "[BUILD] Compilando JVERA OBS MultiSuite (Multi-RTMP + Overlays Studio + Letras & Proyeccion)..." -ForegroundColor Cyan
    & cmake --build --preset windows-x64 --config RelWithDebInfo --parallel
    if ($LASTEXITCODE -ne 0) { throw "Compilacion fallo." }

    Write-Host "[BUILD] Empaquetando archivos de salida..." -ForegroundColor Cyan
    & cmake --install build_x64 --config RelWithDebInfo --prefix "release/windows-x64"
    if ($LASTEXITCODE -ne 0) { throw "cmake --install fallo." }

    if ($InstallToObs) {
        $Modules = @("iglesia-multi-rtmp", "jvera-overlays", "jvera-lyrics")
        foreach ($Mod in $Modules) {
            $SrcDir = Join-Path "release\windows-x64" $Mod
            if (Test-Path $SrcDir) {
                $TargetDir = Join-Path $env:ProgramData "obs-studio\plugins\$Mod"
                Write-Host "[INSTALL] Copiando $Mod a $TargetDir..." -ForegroundColor Cyan
                New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
                Copy-Item -Path (Join-Path $SrcDir "*") -Destination $TargetDir -Recurse -Force
            }
        }
        Write-Host "[INSTALL] 3 utilidades instaladas en OBS Studio! Reinicia OBS y abre Paneles > JVERA Multi-RTMP, JVERA Overlays • Studio y JVERA Letras • Proyección." -ForegroundColor Green
    }

    if ($BuildInstaller) {
        $IsccCandidates = @(
            "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
            "$env:ProgramFiles\Inno Setup 6\ISCC.exe",
            "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe"
        )
        $Iscc = $IsccCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
        if (-not $Iscc) {
            Write-Host "Inno Setup 6 no esta instalado. Instalalo con: winget install JRSoftware.InnoSetup" -ForegroundColor Yellow
        } else {
            $Spec = Get-Content (Join-Path $RepoRoot "buildspec.json") | ConvertFrom-Json
            $AppVer = [string]$Spec.suite.version
            if (Test-Path "installer\output") { Remove-Item "installer\output\*.exe" -Force -ErrorAction SilentlyContinue }
            Write-Host "[PACKAGE] Generando instalador .exe v$AppVer con Inno Setup..." -ForegroundColor Cyan
            & $Iscc "/DAppVersion=$AppVer" "installer\IglesiaObsSuite.iss"
            if ($LASTEXITCODE -ne 0) { throw "ISCC.exe fallo." }
            New-Item -ItemType Directory -Force -Path "dist" | Out-Null
            Copy-Item -Path "installer\output\*.exe" -Destination "dist\" -Force
        }
    }

    Write-Host "[OK] Proceso terminado con exito." -ForegroundColor Green
}
finally {
    Pop-Location
}
