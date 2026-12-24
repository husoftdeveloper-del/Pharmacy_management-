#!/usr/bin/env node
'use strict';
/**
 * Builds installer/get-latest.bat from installer/get-latest.ps1.
 *
 * The .bat has to work when it is the ONLY file in a folder (the Desktop), so it
 * cannot call the .ps1 next to it and it cannot carry a second copy of the logic
 * that could drift. Instead, the whole PowerShell program is embedded in it as
 * base64 and decoded while it runs. The batch file therefore never contains a
 * PowerShell quotation mark, a caret continuation or a % sign that cmd.exe could
 * swallow, which is what used to make a double-clicked copy do nothing.
 *
 * Usage: node scripts/build-downloader.js        (rewrite the .bat)
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const ps1Path = path.join(root, 'installer/get-latest.ps1');
const batPath = path.join(root, 'installer/get-latest.bat');

/** The newest version numbers, read from the source of truth in the repository. */
function newest() {
  const versionFile = fs.readFileSync(path.join(root, 'src/scripts/version.js'), 'utf8');
  const version = versionFile.match(/APP_VERSION='([^']+)'/);
  const build = versionFile.match(/APP_BUILD='(build\.[0-9]+)'/);
  if (!version || !build) throw new Error('src/scripts/version.js has no APP_VERSION / APP_BUILD');
  const generator = JSON.parse(
    fs.readFileSync(path.join(root, 'TopInTech-LicenseGenerator/package.json'), 'utf8'),
  ).version;
  return { version: version[1], build: build[1], generator };
}

/**
 * Writes the newest numbers into get-latest.ps1, so the .ps1 and the .bat work
 * on their own even where the repository is not next to them.
 */
function refreshFallbacks() {
  const { version, build, generator } = newest();
  const number = build.replace('build.', '');
  let text = fs.readFileSync(ps1Path, 'utf8').replace(/\r\n/g, '\n');
  text = text
    .replace(/^(#\s+Pharmacy-Setup-build)\d+(\.exe)$/m, `$1${number}$2`)
    .replace(/^(#\s+Pharmacy-Setup-Portable-build)\d+(\.exe)/m, `$1${number}$2`)
    .replace(/^(#\s+Generator-Setup-)\S+(\.exe)$/m, `$1${generator}$2`)
    .replace(/^(#\s+build\.)\d+( -> )\d+/m, `$1${number}$2${number}`)
    .replace(/^\$pharmacyVersion = '[^']*'/m, `$pharmacyVersion = '${version}'`)
    .replace(/^\$buildLabel = '[^']*'/m, `$buildLabel = '${build}'`)
    .replace(/^\$generatorVersion = '[^']*'/m, `$generatorVersion = '${generator}'`);
  fs.writeFileSync(ps1Path, text.replace(/\n/g, '\r\n'), 'utf8');
  return { version, build, generator };
}

/** The PowerShell program that the .bat carries, taken from get-latest.ps1. */
function program() {
  let text = fs.readFileSync(ps1Path, 'utf8').replace(/\r\n/g, '\n');

  // The switches come from the batch file's own arguments, through the
  // environment, because a base64 program has no parameter block.
  const paramBlock = /param\([\s\S]*?\n\)\n/;
  if (!paramBlock.test(text)) throw new Error('get-latest.ps1 no longer starts with a param() block');
  text = text.replace(
    paramBlock, () =>
    [
      '$WithPortable = $env:GETLATEST_WITH_PORTABLE -eq \'1\'',
      '$KeepOld = $env:GETLATEST_KEEP_OLD -eq \'1\'',
      '$Check = $env:GETLATEST_CHECK -eq \'1\'',
      '$NoPull = $env:GETLATEST_NO_PULL -eq \'1\'',
      '$Force = $env:GETLATEST_FORCE -eq \'1\'',
      '',
    ].join('\n'),
  );

  // The script asks GitHub for the newest published build instead of trusting a
  // number written into itself, so a copy on the Desktop stays useful after the
  // next release.
  const fallbackBlock = /# --- Which version is the newest\?[\s\S]*?^\$setupSize = 0\n/m;
  if (!fallbackBlock.test(text)) throw new Error('get-latest.ps1 no longer holds the newest-version block');
  const lines = [
    '# --- Which version is the newest? ------------------------------------------',
    '# GitHub latest release is authoritative, even if an existing build tag was',
    '# rebuilt and republished with new app changes.',
    "$pharmacyVersion = '1.0.1'",
    "$buildLabel = '{build}'",
    "$generatorVersion = '{generator}'",
    '# The release asset SHA-256 lets this copy notice when a build is replaced',
    '# under the same version and file size, without re-downloading unchanged files.',
    '$setupSize = 0',
    '$setupDigest = \'\'',
    '$generatorSize = 0',
    '$generatorDigest = \'\'',
    '',
    'function Get-NewestBuild {',
    '  $headers = @{',
    "    'User-Agent' = 'get-latest'",
    "    'Accept'     = 'application/vnd.github+json'",
    '  }',
    '  $app = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/latest" -UseBasicParsing -Headers $headers',
    "  if ($app.tag_name -notmatch '^v\\d+\\.\\d+\\.\\d+-build\\.\\d+$') { throw 'GitHub latest release is not a Pharmacy build.' }",
    '  $releases = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases?per_page=100" -UseBasicParsing -Headers $headers',
    '  $generator = $releases |',
    "    Where-Object { -not $_.draft -and -not $_.prerelease -and $_.tag_name -match '^generator-v\\d+\\.\\d+\\.\\d+$' } |",
    "    Sort-Object { [version]($_.tag_name -replace '^generator-v', '') } -Descending |",
    '    Select-Object -First 1',
    '  $found = @{ }',
    "  if ($app) {",
    "    $found.Version = $app.tag_name -replace '^v(.*)-build\\..*$', '$1'",
    "    $found.Build = 'build.' + ($app.tag_name -replace '^.*build\\.', '')",
    '    # Use GitHub\'s digest as well as the size: the same build tag can be',
    '    # republished after code changes, including with an identical byte count.',
    "    $setupAsset = $app.assets | Where-Object { $_.name -match '^Pharmacy-.*-x64\\.exe$' } | Select-Object -First 1",
    '    if ($setupAsset) { $found.SetupSize = [long]$setupAsset.size; $found.SetupDigest = [string]$setupAsset.digest }',
    '  }',
    "  if ($generator) {",
    "    $found.Generator = $generator.tag_name -replace '^generator-v', ''",
    "    $generatorAsset = $generator.assets | Where-Object { $_.name -match '^Top-In-Tech-License-Generator-Setup-.*\\.exe$' } | Select-Object -First 1",
    '    if ($generatorAsset) { $found.GeneratorSize = [long]$generatorAsset.size; $found.GeneratorDigest = [string]$generatorAsset.digest }',
    '  }',
    '  return $found',
    '}',
    'try {',
    '  $found = Get-NewestBuild',
    '  if ($found.Version) { $pharmacyVersion = $found.Version }',
    '  if ($found.Build) { $buildLabel = $found.Build }',
    '  if ($found.Generator) { $generatorVersion = $found.Generator }',
    '  if ($found.SetupSize) { $setupSize = $found.SetupSize }',
    "  if ($found.SetupDigest -match '^sha256:([a-fA-F0-9]{64})$') { $setupDigest = $Matches[1].ToLowerInvariant() }",
    '  if ($found.GeneratorSize) { $generatorSize = $found.GeneratorSize }',
    "  if ($found.GeneratorDigest -match '^sha256:([a-fA-F0-9]{64})$') { $generatorDigest = $Matches[1].ToLowerInvariant() }",
    '} catch {',
    '  Write-Host "could not ask GitHub which build is the newest: $($_.Exception.Message)"',
    '}',
    'if (-not $found -or -not $found.Build) {',
    "  Write-Report 'FAILED: Could not confirm the newest release from GitHub. Stopping so an older setup is not downloaded.'",
    '  exit 1',
    '}',
    '',
    '# A working copy is only a fallback for standalone script use; a GitHub release',
    '# found above remains authoritative for the self-contained batch downloader.',
    "$repoRoot = $env:GETLATEST_REPO",
    'if (-not $repoRoot) { $repoRoot = Split-Path -Parent $folder }',
  ];
  text = text.replace(fallbackBlock, () => lines.join('\n'));

  const folderLine = '$folder = Split-Path -Parent $MyInvocation.MyCommand.Path';
  if (!text.includes(folderLine)) throw new Error('get-latest.ps1 no longer finds its own folder');
  text = text.replace(folderLine, () => "$folder = $env:GETLATEST_FOLDER.TrimEnd('\\')");

  const stopLine = "$ErrorActionPreference = 'Stop'";
  if (!text.includes(stopLine)) throw new Error('get-latest.ps1 no longer stops on errors');
  text = text.replace(
    stopLine, () =>
    [
      stopLine,
      "# Older PowerShell may still default to TLS 1.0, which GitHub refuses.",
      "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12",
      "# The progress bar makes a 100 MB download several times slower.",
      "$ProgressPreference = 'SilentlyContinue'",
    ].join('\n'),
  );

  // The numbers this copy was made with, for when GitHub cannot be reached.
  const numbers = newest();
  text = text.split('{build}').join(numbers.build).split('{generator}').join(numbers.generator);

  // Nothing may keep the console open on its own: the batch file does that.
  return text.replace(/\n+$/, '\n');
}

function bat() {
  // cmd.exe refuses a line that grows past ~8 KB once its variables are
  // expanded. So the program is cut into small numbered variables — each line
  // expands only itself — and PowerShell puts them back together.
  const encoded = Buffer.from(program(), 'utf8').toString('base64');
  const chunks = encoded.match(/.{1,700}/g);

  const header = [
    '@echo off',
    'rem ===========================================================================',
    'rem  get-latest.bat - download the two newest setup files, by double-click.',
    'rem',
    'rem  This file is self-contained on purpose: copy ONLY this file to any folder',
    'rem  (the Desktop, a USB stick, the installer folder) and double-click it. It',
    'rem  does not need get-latest.ps1 sitting next to it.',
    'rem',
    'rem  It downloads, into the folder this file is in:',
    'rem    Pharmacy-Setup-buildNN.exe',
    'rem        the Pharmacy setup (asks for the pharmacy name and the',
    'rem        six-character serial key)',
    'rem    Generator-Setup-N.N.N.exe',
    'rem        the owner License Generator, with the Edit button that changes',
    'rem        how long a sold licence lasts',
    'rem',
    'rem  When this file sits inside a git checkout (for example',
    'rem  Desktop\\Pharmacy_Pro\\installer), the checkout is pulled first, so ONE',
    'rem  double-click updates the code AND the setup. `git pull` never deletes a',
    'rem  file git does not track, so your own files are left alone.',
    'rem',
    'rem  Older copies of those same names are moved into the old subfolder',
    'rem  (nothing is deleted). Nothing is installed and nothing outside this',
    'rem  folder is touched.',
    'rem',
    'rem    get-latest.bat                 two files',
    'rem    get-latest.bat -WithPortable   also Pharmacy-Setup-Portable-buildNN.exe',
    'rem    get-latest.bat -KeepOld        leave older copies in place',
    'rem    get-latest.bat -NoPause        do not wait for a key at the end',
    'rem    get-latest.bat -Check          only report the build it would fetch',
    'rem    get-latest.bat -NoPull         do not update the git checkout first',
    'rem    get-latest.bat -Force           download even if this build is already here',
    'rem ===========================================================================',
    'setlocal EnableExtensions',
    'title Download the latest Pharmacy and Generator setup files',
    'set "HERE=%~dp0"',
    'set "WITH_PORTABLE=0"',
    'set "KEEP_OLD=0"',
    'set "NOPAUSE=0"',
    'set "CHECK=0"',
    'set "NOPULL=0"',
    'set "FORCE=0"',
    'for %%A in (%*) do (',
    '  if /I "%%~A"=="-WithPortable" set "WITH_PORTABLE=1"',
    '  if /I "%%~A"=="/WithPortable" set "WITH_PORTABLE=1"',
    '  if /I "%%~A"=="-KeepOld" set "KEEP_OLD=1"',
    '  if /I "%%~A"=="/KeepOld" set "KEEP_OLD=1"',
    '  if /I "%%~A"=="-NoPause" set "NOPAUSE=1"',
    '  if /I "%%~A"=="/NoPause" set "NOPAUSE=1"',
    '  if /I "%%~A"=="-Check" set "CHECK=1"',
    '  if /I "%%~A"=="/Check" set "CHECK=1"',
    '  if /I "%%~A"=="-NoPull" set "NOPULL=1"',
    '  if /I "%%~A"=="/NoPull" set "NOPULL=1"',
    '  if /I "%%~A"=="-Force" set "FORCE=1"',
    '  if /I "%%~A"=="/Force" set "FORCE=1"',
    ')',
    'set "GETLATEST_FOLDER=%HERE%"',
    'set "GETLATEST_WITH_PORTABLE=%WITH_PORTABLE%"',
    'set "GETLATEST_KEEP_OLD=%KEEP_OLD%"',
    'set "GETLATEST_CHECK=%CHECK%"',
    'set "GETLATEST_NO_PULL=%NOPULL%"',
    'set "GETLATEST_FORCE=%FORCE%"',
    'set "GETLATEST_PARTS=' + String(chunks.length) + '"',
    '',
    'rem The PowerShell program is base64, split into numbered pieces so no line',
    'rem gets longer than cmd.exe allows. Regenerate with: npm run downloader',
  ].join('\r\n');

  const data = chunks
    .map((chunk, index) => `set "GETLATEST_${index + 1}=${chunk}"`)
    .join('\r\n');

  const loader = [
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$b=for($i=1;$i -le [int]$env:GETLATEST_PARTS;$i++){[Environment]::GetEnvironmentVariable(\'GETLATEST_\'+$i)}; iex ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b -join \'\')))"',
  ].join('\r\n');

  const footer = [
    '',
    'echo.',
    'echo   Folder: %HERE%',
    'if "%CHECK%"=="1" echo   Checking which build is the newest ...',
    'if not "%CHECK%"=="1" echo   Fetching the newest Pharmacy setup (the License Generator only when it is new) ...',
    'echo.',
    loader,
    'set "CODE=%ERRORLEVEL%"',
    'if not "%CODE%"=="0" goto failed',
    'if "%CHECK%"=="1" goto done',
    'echo.',
    'echo   Next: double-click Pharmacy-Setup-build*.exe and set the pharmacy up.',
    'echo         It asks for the pharmacy name and the six-character key.',
    'echo   The License Generator is only for making a key for a customer.',
    'echo         install Generator-Setup on your own computer, not on the',
    'echo         pharmacy computer.',
    'goto done',
    '',
    ':failed',
    'echo.',
    'echo   Something went wrong. The full report was saved as:',
    'echo   %HERE%get-latest-log.txt',
    'if not exist "%HERE%get-latest-log.txt" echo   (no report was written: this copy is too old - download get-latest.bat again)',
    'echo.',
    'echo   Press any key to see the report in this window.',
    'if not "%NOPAUSE%"=="1" pause >nul',
    'if not "%NOPAUSE%"=="1" type "%HERE%get-latest-log.txt"',
    '',
    ':done',
    'if not "%NOPAUSE%"=="1" pause',
    'exit /b %CODE%',
    '',
  ].join('\r\n');

  return `${header}\r\n${data}\r\n${footer}`;
}

module.exports = { program, bat, newest, refreshFallbacks, ps1Path, batPath };

if (require.main === module) {
  const { version, build, generator } = refreshFallbacks();
  fs.writeFileSync(batPath, bat(), 'utf8');
  console.log(`wrote ${path.relative(root, ps1Path)} and ${path.relative(root, batPath)}`);
  console.log(`Pharmacy ${version} ${build}, Generator ${generator}`);
}
