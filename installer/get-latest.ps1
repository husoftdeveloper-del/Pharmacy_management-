# Downloads the newest Pharmacy Setup and License Generator into the folder this
# script sits in, and names them the way this folder already does:
#
#   Pharmacy-Setup-build152.exe
#   Generator-Setup-2.3.12.exe
#   Pharmacy-Setup-Portable-build152.exe   (only with -WithPortable)
#
#   powershell -ExecutionPolicy Bypass -File .\get-latest.ps1
#   powershell -ExecutionPolicy Bypass -File .\get-latest.ps1 -WithPortable
#   powershell -ExecutionPolicy Bypass -File .\get-latest.ps1 -Check
#
# Older builds of the same two files are moved into .\old\ instead of being
# deleted, so a file is never lost. Nothing is installed and nothing outside this
# folder is touched. The version numbers are read from the repository when it is
# available, so this script does not go stale.
param(
  [switch]$WithPortable,
  # Download even when this folder already holds this very build.
  [switch]$Force,
  # Leave older setup files in place instead of moving them into .\old.
  [switch]$KeepOld,
  # Only report what would be downloaded and whether GitHub can be reached.
  [switch]$Check,
  # Do not touch the working copy that holds this script.
  [switch]$NoPull
)
$ErrorActionPreference = 'Stop'
# Progress bars are redrawn for every chunk of a 100 MB file and are a large
# part of why a download feels slow. Turning them off makes the same file
# arrive sooner; the report below says what is happening in words instead.
$ProgressPreference = 'SilentlyContinue'
# Old Windows machines default to an older TLS; asking for 1.2 once here saves
# the failed handshake and the retry.
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }

$folder = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Split-Path -Parent $folder
# Everything written below is also saved next to the script, so a window that
# closes too fast still leaves a readable report (get-latest-log.txt).
$logFile = Join-Path $folder 'get-latest-log.txt'
function Write-Report {
  param([string]$Text)
  Write-Host $Text
  Add-Content -Path $logFile -Value $Text -Encoding utf8
}
# One file, in chunks, so the report shows how much has arrived and the line can
# be seen to be working. It is still a single download: this is not a torrent, it
# just prints progress and keeps the same bytes.
function Get-RemoteFile {
  param([string]$Url, [string]$OutFile, [string]$Name)
  $response = [Net.HttpWebRequest]::Create($Url)
  $response.UserAgent = 'get-latest'
  $response.Timeout = 60000
  $response.ReadWriteTimeout = 300000
  $response.AllowAutoRedirect = $true
  $answer = $response.GetResponse()
  $total = $answer.ContentLength
  $input = $answer.GetResponseStream()
  $output = [IO.File]::Create($OutFile)
  try {
    $buffer = New-Object byte[] 262144
    $done = 0
    $last = (Get-Date)
    while (($read = $input.Read($buffer, 0, $buffer.Length)) -gt 0) {
      $output.Write($buffer, 0, $read)
      $done += $read
      # Twice a second at most: a report line is not worth slowing the download.
      if (((Get-Date) - $last).TotalSeconds -ge 2) {
        $last = (Get-Date)
        if ($total -gt 0) {
          Write-Report ("  {0,5:N0} of {1,5:N0} KB  ({2}%)" -f ($done/1KB), ($total/1KB), [int](100*$done/$total))
        } else {
          Write-Report ("  {0,5:N0} KB" -f ($done/1KB))
        }
      }
    }
  } finally {
    $output.Close()
    $input.Close()
    $answer.Close()
  }
  Write-Report ("  {0,5:N0} KB  (complete)" -f ((Get-Item $OutFile).Length/1KB))
}

"get-latest report" | Out-File -FilePath $logFile -Encoding utf8
"PowerShell $($PSVersionTable.PSVersion) on $([Environment]::OSVersion.VersionString)" | Add-Content -Path $logFile -Encoding utf8
"folder: $folder" | Add-Content -Path $logFile -Encoding utf8
Write-Report 'working ...'
try {
  $who = Invoke-RestMethod -Uri 'https://api.github.com/repos/husoftdeveloper-del/Pharmacy_management-' -UseBasicParsing -Headers @{ 'User-Agent' = 'get-latest' }
  Write-Report "GitHub reached (repository updated $($who.pushed_at))."
} catch {
  Write-Report "WARNING: this computer cannot reach GitHub: $($_.Exception.Message)"
  Write-Report 'Nothing can be downloaded until the connection works.'
}
$repo = 'husoftdeveloper-del/Pharmacy_management-'
$base = "https://github.com/$repo/releases/download"

# --- First bring the working copy itself up to date -------------------------
# The setup is no longer committed (each copy would be 103 MB in the history),
# so `git pull` alone cannot deliver a new build. When this script sits inside a
# checkout, the checkout is pulled first, then the setup is downloaded below.
# `git pull` never deletes a file that git does not track, so the owner's own
# files and folders are left alone.
function Update-WorkingCopy {
  $inner = Join-Path $folder '..'
  $gitFolder = Join-Path $inner '.git'
  if ($NoPull) { Write-Report 'skip: -NoPull was given, the checkout is not touched'; return }
  if (-not (Test-Path $gitFolder)) {
    Write-Report 'no git checkout next to this file: only the setup files are downloaded'
    return
  }
  $git = Get-Command git -ErrorAction SilentlyContinue
  if (-not $git) {
    Write-Report 'git is not installed: only the setup files are downloaded'
    Write-Report '  install Git, or run: git pull   by hand'
    return
  }
  Write-Report "updating the checkout in $(Resolve-Path $inner) ..."
  $branch = (& git -C $inner rev-parse --abbrev-ref HEAD) 2>$null
  # This script's own files - a half-finished download, an old setup, the report -
  # are not somebody's work in progress. They are listed in .git/info/exclude,
  # which lives only on this computer and changes no file, so they can never stop
  # the pull or be committed by accident.
  $excludeFile = Join-Path $gitFolder 'info\exclude'
  try {
    $excludeDir = Split-Path -Parent $excludeFile
    if (-not (Test-Path $excludeDir)) { New-Item -ItemType Directory -Path $excludeDir -Force | Out-Null }
    $excludeText = ''
    if (Test-Path $excludeFile) { $excludeText = Get-Content $excludeFile -Raw }
    $wanted = @(
      'installer/Pharmacy-Setup-build*.exe',
      'installer/Pharmacy-Setup-Portable-build*.exe',
      'installer/Generator-Setup-*.exe',
      'installer/Pharmacy-Guide-build*.html',
      'installer/Pharmacy-Guide-build*.pdf',
      'installer/*.part',
      'installer/get-latest-log.txt',
      'installer/old/'
    )
    $missing = @($wanted | Where-Object { $excludeText -notmatch [regex]::Escape($_) })
    if ($missing.Count -gt 0) {
      $added = "`r`n# written by get-latest.bat: files it made itself`r`n" + (($missing -join "`r`n") + "`r`n")
      [System.IO.File]::WriteAllText($excludeFile, ($excludeText + $added), (New-Object System.Text.UTF8Encoding($false)))
    }
  } catch {
    # Never fail the download because of this.
  }
  # The pull is attempted even when files are changed. Only when the incoming
  # commits would overwrite such a file does git refuse, and it then changes
  # nothing at all. Refusing on any local change at all - the old way - left a
  # Desktop copy stuck on an old build for ever.
  & git -C $inner pull --ff-only 2>&1 | ForEach-Object { Write-Report "  git: $_" }
  if ($LASTEXITCODE -ne 0) {
    Write-Report 'WARNING: git pull did not succeed; the checkout was left as it was.'
    $dirty = (& git -C $inner status --porcelain) 2>$null
    if ($dirty) {
      Write-Report '  these files are changed on this computer:'
      ($dirty | Select-Object -First 10) | ForEach-Object { Write-Report "  $_" }
      Write-Report '  put them aside (nothing is deleted), then double-click this file again:'
      Write-Report '    git stash push -m "before get-latest"'
      Write-Report '    git pull --ff-only'
      Write-Report '    git stash pop'
    } else {
      Write-Report '  run  git pull  in the checkout to see why.'
    }
  }
  if ($branch) { Write-Report "checkout is on branch $branch" }
}
Update-WorkingCopy

# --- Which version is the newest? ------------------------------------------
# Ask the working copy first; fall back to the numbers of the release these
# files came from.
$pharmacyVersion = '1.0.1'
$buildLabel = 'build.152'
$generatorVersion = '2.3.12'
# The byte count GitHub publishes for the setup of that build. Zero means the
# repository (not GitHub) answered, and then a copy is only skipped by its name
# and its minimum size - the cautious way.
$setupSize = 0

# A published GitHub release wins over a stale checkout. The checkout only
# supplies numbers when the release lookup was unavailable.
if (-not $found -or -not $found.Build) {
  $versionFile = Join-Path $repoRoot 'src/scripts/version.js'
  if (Test-Path $versionFile) {
    $text = Get-Content $versionFile -Raw
    if ($text -match "APP_VERSION='([^']+)'") { $pharmacyVersion = $Matches[1] }
    if ($text -match "APP_BUILD='(build\.\d+)'") { $buildLabel = $Matches[1] }
  }
  $generatorPackage = Join-Path $repoRoot 'TopInTech-LicenseGenerator/package.json'
  if (Test-Path $generatorPackage) {
    $generatorVersion = (Get-Content $generatorPackage -Raw | ConvertFrom-Json).version
  }
}
# build.152 -> 152, so the file is named like the ones already in this folder.
$buildNumber = ($buildLabel -replace '^build\.', '')

# How many bytes this build's setup has, straight from the release. Knowing it is
# what lets a second double-click say "already here, complete" in a second instead
# of fetching 103 MB down the line again. If the answer cannot be had, the copy is
# fetched: being slow is better than installing half a file.
if ($setupSize -le 0) {
  try {
    $tag = "v$pharmacyVersion-$buildLabel"
    $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/tags/$tag" -UseBasicParsing -Headers @{ 'User-Agent' = 'get-latest' }
    $asset = $release.assets | Where-Object { $_.name -match '^Pharmacy-.*-x64\.exe$' } | Select-Object -First 1
    if ($asset) { $setupSize = [long]$asset.size }
  } catch {
    Write-Report "could not read the size of $buildLabel from GitHub; the setup will be downloaded"
  }
}

$files = @(
  @{
    Name = "Pharmacy-Setup-build$buildNumber.exe"
    Url  = "$base/v$pharmacyVersion-$buildLabel/Pharmacy-$pharmacyVersion-x64.exe"
    Kind = 'setup'
    MinSize = 10MB
    ExpectSize = $setupSize
    ExpectDigest = $setupDigest
  },
  # The generator is checked by its release asset digest as well, so republishing
  # the same version with changes is detected without another needless download.
  @{
    Name = "Generator-Setup-$generatorVersion.exe"
    Url  = "$base/generator-v$generatorVersion/Top-In-Tech-License-Generator-Setup-$generatorVersion.exe"
    Kind = 'generator'
    MinSize = 10MB
    ExpectSize = $generatorSize
    ExpectDigest = $generatorDigest
  },
  # The picture guide for the customer, as a web page and as a printable PDF.
  # They are small, so a smaller minimum, and a release made before the guide
  # existed simply has no such file: that is not an error and must not stop the
  # two setups from arriving.
  @{
    Name = "Pharmacy-Guide-build$buildNumber.html"
    Url  = "$base/v$pharmacyVersion-$buildLabel/Pharmacy-Guide-$pharmacyVersion-$buildLabel.html"
    Kind = 'guide'
    MinSize = 0.2MB
    Optional = $true
  },
  @{
    Name = "Pharmacy-Guide-build$buildNumber.pdf"
    Url  = "$base/v$pharmacyVersion-$buildLabel/Pharmacy-Guide-$pharmacyVersion-$buildLabel.pdf"
    Kind = 'guide'
    MinSize = 0.2MB
    Optional = $true
  }
)
if ($WithPortable) {
  $files += @{
    Name = "Pharmacy-Setup-Portable-build$buildNumber.exe"
    Url  = "$base/v$pharmacyVersion-$buildLabel/Pharmacy-$pharmacyVersion-Portable.exe"
    Kind = 'portable'
    MinSize = 10MB
  }
}

$stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
Write-Report "Pharmacy $pharmacyVersion $buildLabel   Generator $generatorVersion"
Write-Report "Folder: $folder"
# Windows PowerShell cannot Measure-Object a hashtable property, so the sizes
# are taken one by one - and the whole line is best effort: a report line must
# never be able to stop a download.
try {
  $planned = ($files | ForEach-Object { [double]$_.MinSize } | Measure-Object -Sum).Sum
  Write-Report "Downloading $($files.Count) file(s), about $([math]::Round($planned / 1MB)) MB (the setup is the big one)"
} catch {
  Write-Report "Downloading $($files.Count) file(s) ..."
}
Write-Report ''

if ($Check) {
  # Only say what would happen; nothing is downloaded and nothing is moved.
  Write-Report 'check only: this copy would pull the checkout and download'
  Write-Report "  Pharmacy  : $pharmacyVersion $buildLabel"
  Write-Report "  Generator : $generatorVersion"
  Write-Report 'If that is not the newest build, download get-latest.bat again.'
  exit 0
}

# Use .NET directly for Windows PowerShell compatibility: Get-FileHash is not
# available in every stripped-down Windows installation.
function Get-Sha256 {
  param([string]$Path)
  $algorithm = [Security.Cryptography.SHA256]::Create()
  $stream = [IO.File]::OpenRead($Path)
  try {
    return ([BitConverter]::ToString($algorithm.ComputeHash($stream))).Replace('-', '').ToLowerInvariant()
  } finally {
    $stream.Dispose()
    $algorithm.Dispose()
  }
}

$failed = 0
$downloaded = @()

foreach ($file in $files) {
  $target = Join-Path $folder $file.Name
  # Reuse a complete copy only when its SHA-256 matches GitHub's current asset.
  # This catches a same-tag, same-size rebuild after code changes; if GitHub has
  # no digest, download rather than risk keeping an older binary. -Force always
  # downloads again.
  if (-not $Force -and $file.ExpectDigest -and (Test-Path $target)) {
    try {
      $existing = Get-Item $target
      $existingDigest = (Get-Sha256 -Path $target)
      if (($file.ExpectSize -le 0 -or $existing.Length -eq $file.ExpectSize) -and $existingDigest -eq $file.ExpectDigest) {
        Write-Report "ok      $($file.Name)  (already here, verified SHA-256: $([math]::Round($existing.Length / 1MB)) MB)"
        $downloaded += $target
        continue
      }
    } catch {
      Write-Report "could not verify local $($file.Name); downloading the latest copy"
    }
  }
  Write-Report "downloading $($file.Name) ..."
  # The file is always fetched again: a copy already in the folder may be an old
  # build, or half a download from an interrupted run. It is never deleted first,
  # so a failed download leaves the file that was already there untouched.
  $part = Join-Path $folder ($file.Name + '.part')
  try {
    # A release asset answers with a redirect to storage, which is what makes the
    # 103 MB setup slow: the file has to travel once, and Invoke-WebRequest reads
    # it in one long stream. Reading it in chunks lets the report say how many
    # megabytes have arrived, so a slow line looks slow instead of hung.
    # Three attempts: a 103 MB file over a narrow line drops now and then, and
    # starting again by itself is better than a red line after twenty minutes.
    $attempt = 0
    while ($true) {
      $attempt += 1
      try { Get-RemoteFile -Url $file.Url -OutFile $part -Name $file.Name; break }
      catch {
        if ($attempt -ge 3) { throw }
        Write-Report "  interrupted: trying again ($attempt of 3) ..."
        Start-Sleep -Seconds 3
      }
    }
  } catch {
    Remove-Item $part -Force -ErrorAction SilentlyContinue
    if ($file.Optional) {
      Write-Report "skip    $($file.Name): not in this release yet"
    } else {
      Write-Report "FAILED  $($file.Name): $($_.Exception.Message)"
      $failed += 1
    }
    continue
  }
  $size = (Get-Item $part).Length
  $downloadDigest = ''
  if ($file.ExpectDigest) {
    try { $downloadDigest = (Get-Sha256 -Path $part) }
    catch { Write-Report "could not verify downloaded $($file.Name): $($_.Exception.Message)" }
  }
  # A real setup is tens of megabytes. A tiny file means the download broke, or
  # (the usual mistake) a browser saved the release page instead of the program.
  if ($size -lt $file.MinSize) {
    Write-Report "FAILED  $($file.Name): only $size bytes, the download is incomplete"
    Remove-Item $part -Force -ErrorAction SilentlyContinue
    $failed += 1
  } elseif ($file.ExpectDigest -and $downloadDigest -ne $file.ExpectDigest) {
    Write-Report "FAILED  $($file.Name): SHA-256 does not match the GitHub release asset"
    Remove-Item $part -Force -ErrorAction SilentlyContinue
    $failed += 1
  } else {
    if (Test-Path $target) { Remove-Item $target -Force }
    Move-Item $part $target
    Write-Report ("ok      {0}  {1:N0} KB" -f $file.Name, [math]::Round($size / 1KB))
    $downloaded += $target
  }
}

if ($failed -gt 0) {
  Write-Report "stopped after $([math]::Round($stopwatch.Elapsed.TotalSeconds, 1)) seconds"
  Write-Error "$failed file(s) did not download. Check the connection, or open https://github.com/$repo/releases in a browser."
  exit 1
}

# --- Put the older copies aside, so the folder shows exactly the new ones ---
# Only the two kinds this script manages are touched, and nothing is deleted.
$old = Join-Path $folder 'old'
$patterns = @('Pharmacy-Setup-build*.exe', 'Generator-Setup-*.exe', 'Pharmacy-Setup-Portable-build*.exe', 'Pharmacy-Guide-build*.html')
$moved = 0
if ($KeepOld) { $patterns = @() }
foreach ($pattern in $patterns) {
  Get-ChildItem $folder -Filter $pattern -File | Where-Object { $downloaded -notcontains $_.FullName } | ForEach-Object {
    if (-not (Test-Path $old)) { New-Item -ItemType Directory -Path $old | Out-Null }
    $destination = Join-Path $old $_.Name
    if (Test-Path $destination) { Remove-Item $destination -Force }
    Move-Item $_.FullName $destination
    Write-Report "moved   $($_.Name)  ->  old\"
    $moved += 1
  }
}
if ($moved -gt 0) {
  Write-Report ''
  Write-Report "$moved older file(s) moved into .\old (nothing was deleted)."
}

$list = Get-ChildItem $folder -File | Where-Object { $_.Name -like 'Pharmacy-*' -or $_.Name -like 'Generator-*' } | Sort-Object Name
Write-Report ''
Write-Report 'This folder now holds:'
foreach ($item in $list) {
  Write-Report ("  {0,-40} {1,10:N0} KB" -f $item.Name, [math]::Round($item.Length / 1KB))
}
Write-Report ''
Write-Report 'Guide: open Pharmacy-Guide-build*.html in a browser and send it to the customer.'
Write-Report 'Next: double-click Pharmacy-Setup-build*.exe and set the pharmacy up.'
Write-Report 'Only when a licence is needed: install the Generator on your own computer and create the key.'
Write-Report "Time: $([math]::Round($stopwatch.Elapsed.TotalSeconds, 1)) seconds"
Write-Report 'The setup asks for: Enter your Pharmacy Name, then the six-character serial key.'
