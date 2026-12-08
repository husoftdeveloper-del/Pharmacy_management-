@echo off
rem ===========================================================================
rem  get-latest.bat — download the two newest installer files, by double-click.
rem
rem  This file is self-contained on purpose: you can copy ONLY this file to any
rem  folder (Desktop, a USB stick, the installer folder) and double-click it.
rem  It does not need get-latest.ps1 sitting next to it.
rem
rem  It downloads, into the folder this file is in:
rem    Pharmacy-Setup-build92.exe      the Pharmacy setup (asks for the name and
rem                                    the six-character serial key)
rem    Generator-Setup-2.3.10.exe      the owner's License Generator, with the
rem                                    Edit button for a sold licence's duration
rem
rem  Older copies of those same two names are moved into .\old\ (nothing is
rem  deleted). Nothing is installed and nothing outside this folder is touched.
rem
rem    get-latest.bat                 two files
rem    get-latest.bat -WithPortable   also Pharmacy-Setup-Portable-build92.exe
rem    get-latest.bat -KeepOld        leave older copies in place instead of
rem                                   moving them into old\
rem ===========================================================================
setlocal EnableExtensions
title Download the latest Pharmacy and Generator setup files
set "HERE=%~dp0"
set "WITH_PORTABLE=0"
set "KEEP_OLD=0"
for %%A in (%*) do (
  if /I "%%~A"=="-WithPortable" set "WITH_PORTABLE=1"
  if /I "%%~A"=="/WithPortable" set "WITH_PORTABLE=1"
  if /I "%%~A"=="-KeepOld" set "KEEP_OLD=1"
  if /I "%%~A"=="/KeepOld" set "KEEP_OLD=1"
)

echo.
echo   Folder: %HERE%
echo   Downloading the newest Pharmacy setup and License Generator ...
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "$folder='%HERE%';" ^
  "$repo='husoftdeveloper-del/Pharmacy_management-';" ^
  "$base=\"https://github.com/$repo/releases/download\";" ^
  "$pharmacyVersion='1.0.1'; $buildLabel='build.92'; $generatorVersion='2.3.10';" ^
  "$repoRoot=Split-Path -Parent $folder;" ^
  "$versionFile=Join-Path $repoRoot 'src/scripts/version.js';" ^
  "if (Test-Path $versionFile) { $t=Get-Content $versionFile -Raw; if ($t -match \"APP_VERSION='([^']+)'\") { $pharmacyVersion=$Matches[1] }; if ($t -match \"APP_BUILD='(build\.\d+)'\") { $buildLabel=$Matches[1] } };" ^
  "$genPkg=Join-Path $repoRoot 'TopInTech-LicenseGenerator/package.json';" ^
  "if (Test-Path $genPkg) { $generatorVersion=(Get-Content $genPkg -Raw | ConvertFrom-Json).version };" ^
  "$number=($buildLabel -replace '^build\.','');" ^
  "$files=@(" ^
  "  @{ Name=\"Pharmacy-Setup-build$number.exe\"; Url=\"$base/v$pharmacyVersion-$buildLabel/Pharmacy-$pharmacyVersion-x64.exe\"; Kind='setup' }," ^
  "  @{ Name=\"Generator-Setup-$generatorVersion.exe\"; Url=\"$base/generator-v$generatorVersion/Top-In-Tech-License-Generator-Setup-$generatorVersion.exe\"; Kind='generator' }" ^
  ");" ^
  "if (%WITH_PORTABLE% -eq 1) { $files += @{ Name=\"Pharmacy-Setup-Portable-build$number.exe\"; Url=\"$base/v$pharmacyVersion-$buildLabel/Pharmacy-$pharmacyVersion-Portable.exe\"; Kind='portable' } };" ^
  "Write-Host \"Newest build : $buildLabel (Pharmacy $pharmacyVersion) - Generator $generatorVersion\";" ^
  "$downloaded=@(); $failed=0;" ^
  "foreach ($file in $files) {" ^
  "  $target=Join-Path $folder $file.Name;" ^
  "  if (Test-Path $target) { Write-Host \"ok      $($file.Name) is already here\"; $downloaded+=$target; continue }" ^
  "  Write-Host \"downloading $($file.Name) ...\";" ^
  "  try { Invoke-WebRequest -Uri $file.Url -OutFile $target -UseBasicParsing }" ^
  "  catch { Write-Host \"FAILED  $($file.Name): $($_.Exception.Message)\"; $failed+=1; continue }" ^
  "  $size=(Get-Item $target).Length;" ^
  "  if ($size -lt 10MB) { Write-Host \"FAILED  $($file.Name): only $size bytes (incomplete, or the page was saved instead of the program)\"; Remove-Item $target -Force -ErrorAction SilentlyContinue; $failed+=1 }" ^
  "  else { Write-Host ('ok      {0}  {1:N0} KB' -f $file.Name,[math]::Round($size/1KB)); $downloaded+=$target }" ^
  "};" ^
  "if ($failed -gt 0) { Write-Host ''; Write-Error \"$failed file(s) did not download. Open https://github.com/$repo/releases in a browser.\"; exit 1 };" ^
  "if (%KEEP_OLD% -eq 0) {" ^
  "  $old=Join-Path $folder 'old'; $moved=0;" ^
  "  foreach ($pattern in @('Pharmacy-Setup-build*.exe','Generator-Setup-*.exe','Pharmacy-Setup-Portable-build*.exe')) {" ^
  "    Get-ChildItem $folder -Filter $pattern -File | Where-Object { $downloaded -notcontains $_.FullName } | ForEach-Object {" ^
  "      if (-not (Test-Path $old)) { New-Item -ItemType Directory -Path $old | Out-Null };" ^
  "      $destination=Join-Path $old $_.Name; if (Test-Path $destination) { Remove-Item $destination -Force };" ^
  "      Move-Item $_.FullName $destination; Write-Host \"moved   $($_.Name)  ->  old\\\"; $moved+=1 }" ^
  "  };" ^
  "  if ($moved -gt 0) { Write-Host ''; Write-Host \"$moved older file(s) moved into .\old (nothing was deleted).\" }" ^
  "};" ^
  "Write-Host ''; Write-Host 'This folder now holds:';" ^
  "Get-ChildItem $folder -Filter '*.exe' -File | Sort-Object Name | ForEach-Object { Write-Host ('  {0,-40} {1,10:N0} KB' -f $_.Name,[math]::Round($_.Length/1KB)) };"
if errorlevel 1 (
  echo.
  echo   Something did not download. Check the connection, or open:
  echo   https://github.com/husoftdeveloper-del/Pharmacy_management-/releases
  echo.
  pause
  exit /b 1
)

echo.
echo   Order: install Generator-Setup first and create the licence,
echo          then run Pharmacy-Setup and type the pharmacy name and the
echo          six-character key.
echo.
pause
