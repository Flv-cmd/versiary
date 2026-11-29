# Packs the portable edition: Versiary.exe + the portable marker, zipped.
# Run after the release build (npm run build:installer), or use npm run build:all.
#
# Output: src-tauri\target\release\bundle\portable\Versiary_<version>_x64-portable.zip
param([string]$Version)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$conf = Get-Content (Join-Path $root 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json
if (-not $Version) { $Version = $conf.version }

$exe = Join-Path $root 'src-tauri\target\release\Versiary.exe'
if (-not (Test-Path $exe)) { throw "Versiary.exe not found. Build it first: npm run build:installer" }

$outDir = Join-Path $root 'src-tauri\target\release\bundle\portable'
$stage = Join-Path $outDir 'Versiary'
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Force $stage | Out-Null

Copy-Item $exe (Join-Path $stage 'Versiary.exe')

$marker = @"
This file turns on portable mode.

Versiary keeps its settings and interface data in the "data" folder next to
Versiary.exe instead of your Windows profile. If you also keep the vault in
data\vault (the app offers this on first start), the whole Versiary folder can
be moved to a USB drive or another computer, and it keeps working even if the
drive letter changes.

Delete this file to make Versiary use your Windows profile, like the installed
edition does.

Requires the Microsoft Edge WebView2 Runtime, which is built into Windows 10 and 11.
"@
[IO.File]::WriteAllText((Join-Path $stage 'versiary-portable.txt'), $marker.Replace("`r`n", "`n").Replace("`n", "`r`n"), (New-Object Text.UTF8Encoding $false))

$zip = Join-Path $outDir "Versiary_${Version}_x64-portable.zip"
if (Test-Path $zip) { Remove-Item -Force $zip }
# bsdtar writes standard zip entries with forward slashes.
& "$env:SystemRoot\System32\tar.exe" -a -cf $zip -C $outDir Versiary
if ($LASTEXITCODE -ne 0) { throw "tar failed with code $LASTEXITCODE" }

$size = [math]::Round((Get-Item $zip).Length / 1MB, 1)
Write-Host "Portable edition: $zip ($size MB)"
