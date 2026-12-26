<#
.SYNOPSIS
    Prepara automaticamente el SDK de OBS Studio (.deps/obs-sdk) para compilar plugins nativos en Windows x64.
.DESCRIPTION
    Descarga las cabeceras oficiales de obs-studio para la version indicada y genera obs.lib + obs-frontend-api.lib
    a partir de los binarios oficiales de OBS Studio (instalacion local o release oficial de GitHub).
    No requiere compilar OBS Studio desde cero.
#>
param(
    [string]$ObsVersion = "32.2.2",
    [string]$SdkDir = "",
    [string]$LocalObsBinDir = "C:\Program Files\obs-studio\bin\64bit"
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$RepoRoot = Split-Path -Parent $PSScriptRoot
if ([string]::IsNullOrWhiteSpace($SdkDir)) {
    $SdkDir = Join-Path $RepoRoot ".deps\obs-sdk"
}

$IncludeDir = Join-Path $SdkDir "include"
$LibObsInc = Join-Path $IncludeDir "libobs"
$FrontendInc = Join-Path $IncludeDir "frontend-api"
$LibDir = Join-Path $SdkDir "lib"
$TmpDir = Join-Path $RepoRoot ".deps\tmp"

New-Item -ItemType Directory -Force -Path $IncludeDir, $LibObsInc, $FrontendInc, $LibDir, $TmpDir | Out-Null

# 1. Descargar cabeceras oficiales de obs-studio
if (-not (Test-Path (Join-Path $LibObsInc "obs-module.h"))) {
    $SrcZip = Join-Path $TmpDir "obs-studio-$ObsVersion.zip"
    if (-not (Test-Path $SrcZip)) {
        $SrcUrl = "https://github.com/obsproject/obs-studio/archive/refs/tags/$ObsVersion.zip"
        Write-Host "[SDK] Descargando cabeceras de OBS Studio $ObsVersion..." -ForegroundColor Cyan
        Invoke-WebRequest -Uri $SrcUrl -OutFile $SrcZip -UseBasicParsing
    }

    $ExtractDir = Join-Path $TmpDir "src-$ObsVersion"
    if (Test-Path $ExtractDir) { Remove-Item -Recurse -Force $ExtractDir }
    New-Item -ItemType Directory -Force -Path $ExtractDir | Out-Null
    $FullExtractRoot = [System.IO.Path]::GetFullPath($ExtractDir).TrimEnd('\') + '\'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::OpenRead($SrcZip)
    try {
        foreach ($entry in $zip.Entries) {
            if ($entry.FullName -match "/(libobs|frontend/api|UI/obs-frontend-api)/" -and -not $entry.FullName.EndsWith("/")) {
                $destPath = [System.IO.Path]::GetFullPath((Join-Path $ExtractDir ($entry.FullName -replace "/", "\")))
                if (-not $destPath.StartsWith($FullExtractRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
                    throw "Zip Slip bloqueado en entrada de archivo: $($entry.FullName)"
                }
                $destParent = Split-Path -Parent $destPath
                if (-not (Test-Path $destParent)) { New-Item -ItemType Directory -Force -Path $destParent | Out-Null }
                [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $destPath, $true)
            }
        }
    } finally {
        $zip.Dispose()
    }

    $ObsSrcRoot = (Get-ChildItem -Path $ExtractDir -Directory | Select-Object -First 1).FullName

    # Copiar libobs headers
    Copy-Item -Path (Join-Path $ObsSrcRoot "libobs\*") -Destination $LibObsInc -Recurse -Force

    # Copiar obs-frontend-api headers (ubicacion OBS 31/32 vs OBS 30)
    $FrontCandidates = @(
        (Join-Path $ObsSrcRoot "frontend\api"),
        (Join-Path $ObsSrcRoot "UI\obs-frontend-api")
    )
    $FrontFound = $false
    foreach ($cand in $FrontCandidates) {
        if (Test-Path (Join-Path $cand "obs-frontend-api.h")) {
            Copy-Item -Path (Join-Path $cand "*.h*") -Destination $FrontendInc -Force
            $FrontFound = $true
            break
        }
    }
    if (-not $FrontFound) {
        throw "No se encontro obs-frontend-api.h dentro del codigo fuente de OBS $ObsVersion."
    }

    # Generar obs-config.h y obsconfig.h si no existen (necesarios para OBS_DECLARE_MODULE / LIBOBS_API_VER)
    $VerParts = $ObsVersion.Split(".")
    $MajVer = if ($VerParts.Length -ge 1) { [int]$VerParts[0] } else { 32 }
    $MinVer = if ($VerParts.Length -ge 2) { [int]$VerParts[1] } else { 0 }
    $PatVer = if ($VerParts.Length -ge 3) { [int]($VerParts[2] -replace "[^0-9].*", "") } else { 0 }

    $ObsApiConfigH = Join-Path $LibObsInc "obs-config.h"
    if (-not (Test-Path $ObsApiConfigH)) {
        @"
#pragma once
#define LIBOBS_API_MAJOR_VER $MajVer
#define LIBOBS_API_MINOR_VER $MinVer
#define LIBOBS_API_PATCH_VER $PatVer
#define MAKE_SEMANTIC_VERSION(major, minor, patch) (((major) << 24) | ((minor) << 16) | (patch))
#define LIBOBS_API_VER MAKE_SEMANTIC_VERSION(LIBOBS_API_MAJOR_VER, LIBOBS_API_MINOR_VER, LIBOBS_API_PATCH_VER)
#define OBS_DATA_PATH "data"
#define OBS_INSTALL_PREFIX ""
#define OBS_PLUGIN_DESTINATION "obs-plugins/64bit"
#define OBS_RELATIVE_PREFIX "../../"
#define OBS_RELEASE_CANDIDATE 0
#define OBS_BETA 0
"@ | Set-Content -Path $ObsApiConfigH -Encoding UTF8
    }

    $ObsConfigH = Join-Path $IncludeDir "obsconfig.h"
    if (-not (Test-Path $ObsConfigH)) {
        @"
#pragma once
#define OBS_VERSION "$ObsVersion"
#define OBS_DATA_PATH "data"
#define OBS_INSTALL_PREFIX ""
#define OBS_PLUGIN_DESTINATION "obs-plugins/64bit"
#define OBS_RELATIVE_PREFIX "../../"
"@ | Set-Content -Path $ObsConfigH -Encoding UTF8
    }
} else {
    Write-Host "[SDK] Cabeceras de OBS ya presentes en $IncludeDir" -ForegroundColor Green
}

# 2. Localizar obs.dll y obs-frontend-api.dll
$ObsDll = Join-Path $LocalObsBinDir "obs.dll"
$FrontDll = Join-Path $LocalObsBinDir "obs-frontend-api.dll"

if (-not ((Test-Path $ObsDll) -and (Test-Path $FrontDll))) {
    Write-Host "[SDK] Descargando binarios oficiales OBS Studio $ObsVersion para generar librerias .lib..." -ForegroundColor Cyan
    $BinZip = Join-Path $TmpDir "OBS-Studio-$ObsVersion-Windows-x64.zip"
    if (-not (Test-Path $BinZip)) {
        $DirectUrl = "https://github.com/obsproject/obs-studio/releases/download/$ObsVersion/OBS-Studio-$ObsVersion-Windows-x64.zip"
        & curl.exe -L --fail --retry 3 -sS -o $BinZip $DirectUrl
        if ($LASTEXITCODE -ne 0) {
            $headers = @{ "User-Agent" = "jvera-obs-multisuite-builder" }
            if ($env:GITHUB_TOKEN) { $headers["Authorization"] = "Bearer $($env:GITHUB_TOKEN)" }
            $RelApiUrl = "https://api.github.com/repos/obsproject/obs-studio/releases/tags/$ObsVersion"
            $Release = Invoke-RestMethod -Uri $RelApiUrl -Headers $headers
            $WinZipAsset = $Release.assets | Where-Object {
                $_.name -match "Windows-x64\.zip$" -and $_.name -notmatch "PDB|dSYM|arm64"
            } | Select-Object -First 1
            if (-not $WinZipAsset) {
                throw "No se encontro el archivo Windows-x64.zip en el release $ObsVersion de obs-studio."
            }
            & curl.exe -L --fail --retry 3 -sS -o $BinZip $WinZipAsset.browser_download_url
            if ($LASTEXITCODE -ne 0) { throw "No se pudo descargar $BinZip." }
        }
    }

    $BinExtract = Join-Path $TmpDir "bin-$ObsVersion"
    if (Test-Path $BinExtract) { Remove-Item -Recurse -Force $BinExtract }
    New-Item -ItemType Directory -Force -Path $BinExtract | Out-Null
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $bzip = [System.IO.Compression.ZipFile]::OpenRead($BinZip)
    try {
        foreach ($entry in $bzip.Entries) {
            if ($entry.Name -eq "obs.dll" -or $entry.Name -eq "obs-frontend-api.dll") {
                $targetFile = Join-Path $BinExtract $entry.Name
                [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $targetFile, $true)
            }
        }
    } finally {
        $bzip.Dispose()
    }

    $ObsDll = Join-Path $BinExtract "obs.dll"
    $FrontDll = Join-Path $BinExtract "obs-frontend-api.dll"
}

if (-not ((Test-Path $ObsDll) -and (Test-Path $FrontDll))) {
    throw "No se pudieron localizar obs.dll y obs-frontend-api.dll."
}

# 3. Generar obs.lib y obs-frontend-api.lib con dumpbin + lib (MSVC)
function New-ImportLibFromDll {
    param(
        [string]$DllPath,
        [string]$OutLibPath
    )
    if (Test-Path $OutLibPath) {
        Write-Host "[SDK] Ya existe $OutLibPath" -ForegroundColor Green
        return
    }
    $DumpBinCmd = Get-Command dumpbin -ErrorAction SilentlyContinue
    $LibToolCmd = Get-Command lib -ErrorAction SilentlyContinue
    $DumpBinPath = if ($DumpBinCmd) { $DumpBinCmd.Source } else { "" }
    $LibToolPath = if ($LibToolCmd) { $LibToolCmd.Source } else { "" }

    if ([string]::IsNullOrWhiteSpace($DumpBinPath) -or [string]::IsNullOrWhiteSpace($LibToolPath)) {
        $vsRoots = @(
            "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\MSVC",
            "C:\Program Files\Microsoft Visual Studio\2022\Community\VC\Tools\MSVC",
            "C:\Program Files\Microsoft Visual Studio\2022\Professional\VC\Tools\MSVC",
            "C:\Program Files\Microsoft Visual Studio\2022\Enterprise\VC\Tools\MSVC"
        )
        foreach ($vr in $vsRoots) {
            if (Test-Path $vr) {
                $latestVc = Get-ChildItem -Path $vr -Directory | Sort-Object Name -Descending | Select-Object -First 1
                if ($latestVc) {
                    $binDir = Join-Path $latestVc.FullName "bin\Hostx64\x64"
                    if (Test-Path (Join-Path $binDir "dumpbin.exe")) {
                        $DumpBinPath = Join-Path $binDir "dumpbin.exe"
                        $LibToolPath = Join-Path $binDir "lib.exe"
                        break
                    }
                }
            }
        }
    }

    if ([string]::IsNullOrWhiteSpace($DumpBinPath) -or [string]::IsNullOrWhiteSpace($LibToolPath)) {
        throw "No se encontraron 'dumpbin' y 'lib' de Visual Studio. Ejecuta este script desde 'x64 Native Tools Command Prompt for VS 2022' o usa GitHub Actions."
    }

    $DllName = Split-Path -Leaf $DllPath
    $DefPath = [System.IO.Path]::ChangeExtension($OutLibPath, ".def")
    Write-Host "[SDK] Generando $OutLibPath desde $DllName..." -ForegroundColor Cyan

    $Lines = & $DumpBinPath /nologo /exports $DllPath
    $Exports = New-Object System.Collections.Generic.List[string]
    $InTable = $false

    foreach ($line in $Lines) {
        if ($line -match "^\s*ordinal\s+hint\s+RVA\s+name") {
            $InTable = $true
            continue
        }
        if ($InTable) {
            if ($line -match "^\s*Summary") { break }
            if ($line -match "^\s+\d+\s+[0-9A-Fa-f]+\s+[0-9A-Fa-f]+\s+([^\s=\(]+)") {
                $sym = $Matches[1]
                if ($sym -ne "[NONAME]") {
                    $Exports.Add("  $sym")
                }
            }
        }
    }

    if ($Exports.Count -lt 5) {
        throw "No se pudieron extraer simbolos exportados de $DllPath."
    }

    $DefContent = @("LIBRARY $DllName", "EXPORTS") + $Exports.ToArray()
    $DefContent | Set-Content -Path $DefPath -Encoding ASCII

    & $LibToolPath /nologo "/def:$DefPath" "/out:$OutLibPath" /machine:x64
    if ($LASTEXITCODE -ne 0) {
        throw "lib.exe fallo al generar $OutLibPath."
    }
}

New-ImportLibFromDll -DllPath $ObsDll -OutLibPath (Join-Path $LibDir "obs.lib")
New-ImportLibFromDll -DllPath $FrontDll -OutLibPath (Join-Path $LibDir "obs-frontend-api.lib")

Write-Host "[SDK] Listo! OBS SDK preparado en: $SdkDir" -ForegroundColor Green
