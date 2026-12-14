# Installer files — how to get the latest ones

This folder is where the downloadable setup files land on your own PC. The
installers themselves are **not stored in git** (each one is about 100 MB), so
nothing here is committed except this note and the two download scripts.

The folder holds exactly two files, named the way it always has:

| File | What it is |
| --- | --- |
| `Pharmacy-Setup-build100.exe` | The Pharmacy **setup** the customer installs. Asks for **Enter your Pharmacy Name** and the **six-character serial key**. |
| `Generator-Setup-2.3.12.exe` | The owner's licence generator. It prints the six-character install key and has the ⚙ Settings window. |
| `Pharmacy-Guide-build100.html` | The customer guide: one file, every screen with a picture. Send it by e-mail or copy it to a USB stick — it opens in a browser with no internet. |

Install the generator first, create the licence, then run the Pharmacy setup.

## 1. Put the newest two files in any folder (double-click)

**You do not need this repository on the computer.** Open

```
https://github.com/husoftdeveloper-del/Pharmacy_management-/blob/main/installer/get-latest.bat
```

press **Download raw file**, and put that one file in any folder (for example
`Desktop\Pharmacy_Pro_installer\`). Double-click it: it downloads the two setup
files **next to itself** and moves any older `Pharmacy-Setup-build*.exe` /
`Generator-Setup-*.exe` in that folder into `old\` (nothing is deleted).

```
Desktop\Pharmacy_Pro_installer\
    get-latest.bat            <- the only file you copy
    Pharmacy-Setup-build100.exe        (downloaded by it)
    Generator-Setup-2.3.12.exe        (downloaded by it)
    get-latest-log.txt        <- what happened, written every run
    old\                      <- older builds, kept
```

Double-clicking again is safe and is how you refresh the folder. The **setup** is
the big file (about 103 MB), so it is only fetched when the folder does not
already hold **this exact build, complete**: the script asks GitHub how many bytes
that build is and skips the download only when the file on disk has exactly that
many. A half download, an older build, or a copy from before the build changed is
fetched again. `get-latest.bat -Force` downloads it anyway. A download goes to
`<name>.part` first: if it breaks, the setup that was already there stays as it
was. The script asks GitHub which build is the newest, so an old copy of the
`.bat` still fetches today's build.

**If nothing seems to happen**, open the same folder and read
`get-latest-log.txt`; a failure also prints that report in the window.
`get-latest.bat -Check` says which build the copy would fetch, without
downloading anything — use it to see whether the `.bat` itself is old.

Options: `get-latest.bat -WithPortable` also fetches the portable copy,
`get-latest.bat -KeepOld` leaves older files where they are,
`get-latest.bat -NoPause` closes the window by itself (used by the CI check),
`get-latest.bat -NoPull` never touches a checkout that happens to sit above it, and
`get-latest.bat -Force` downloads the setup even when this build is already here.

**Only when the file is inside a checkout of this repository**
(`Desktop\Pharmacy_Pro\installer\`) the same double-click also pulls that
checkout first (fast-forward only; it refuses and lists them when there are
unsaved changes; nothing is ever discarded), so one action updates code and
setup.

The `.bat` is generated, and it is one file on purpose: the whole PowerShell
program travels inside it. After changing `get-latest.ps1`, or after a build
bump, regenerate both files — this also writes the newest version numbers into
them — and commit the result:

```powershell
npm run downloader
```

The same from a terminal, with `get-latest.ps1` and this folder next to it:

```powershell
powershell -ExecutionPolicy Bypass -File .\get-latest.ps1              # two files
powershell -ExecutionPolicy Bypass -File .\get-latest.ps1 -WithPortable
powershell -ExecutionPolicy Bypass -File .\get-latest.ps1 -Check
```

## 2. `git pull` never delivers a build

The setup used to be committed into the repository at `src\pages\Pharmacy-Setup.exe`
after every build. It is not any more: each copy stayed in the history for ever,
so pulling a few changed text files moved **112 MiB at 1.6 MiB/s**, and an old
checkout could overwrite other files in the folder.

So there is no need to clone this repository on the shop computer at all. The
setup is published as a **release asset**, which is what `get-latest.bat`
(section 1) downloads and what the download page links to:

```text
https://github.com/husoftdeveloper-del/Pharmacy_management-/releases/latest
```

So the whole update on the owner's computer is **one double-click** on
`get-latest.bat` (section 1). Cloning is only for changing the source; if a
checkout is there, the same double-click pulls it first.

The old `src\pages\Pharmacy-Setup.exe` still in a checkout is simply ignored by
git from now on; delete it if you want the disk space back.

## Which build is which

`src/scripts/version.js` holds the label the application shows in its footer, and
`TopInTech-LicenseGenerator/package.json` holds the generator version. The
download script reads both, so the file names always match the repository. If a
file you hold does not match those two numbers, it is an older copy — that is
exactly what the screenshot of `2.3.5` and `build79` shows.

## Checksums

After downloading, print the SHA-256 of each file so two PCs can be compared:

```powershell
Get-FileHash .\*.exe -Algorithm SHA256 | Format-Table Hash, Path
```
