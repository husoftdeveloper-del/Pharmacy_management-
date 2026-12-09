# Installer files — how to get the latest ones

This folder is where the downloadable setup files land on your own PC. The
installers themselves are **not stored in git** (each one is about 100 MB), so
nothing here is committed except this note and the two download scripts.

The folder holds exactly two files, named the way it always has:

| File | What it is |
| --- | --- |
| `Pharmacy-Setup-build98.exe` | The Pharmacy **setup** the customer installs. Asks for **Enter your Pharmacy Name** and the **six-character serial key**. |
| `Generator-Setup-2.3.10.exe` | The owner's licence generator. It prints the six-character install key and has the ⚙ Settings window. |

Install the generator first, create the licence, then run the Pharmacy setup. The
Portable build is optional and only for testing:

```powershell
powershell -ExecutionPolicy Bypass -File .\get-latest.ps1 -WithPortable
```

## 1. Put the newest two files in any folder (double-click)

**`get-latest.bat` works on its own.** Copy that one file anywhere — a new folder
on the Desktop, a USB stick, this `installer` folder — and double-click it. It
asks GitHub which build is the newest (so an old copy of the `.bat` is fine),
downloads the two setup files **next to itself**, and moves any older
`Pharmacy-Setup-build*.exe` / `Generator-Setup-*.exe` in that folder into `old\`
(nothing is deleted).

Every run downloads again — a file that is already in the folder is replaced,
never skipped — so double-clicking twice is safe and is how you refresh the
folder. A download goes to `<name>.part` first: if it breaks, the setup that was
already there stays as it was.

```
Desktop\installes\
    get-latest.bat            <- the only file you copy
    Pharmacy-Setup-build98.exe        (downloaded by it)
    Generator-Setup-2.3.10.exe        (downloaded by it)
    old\                      <- older builds, kept
```

**When the file sits inside the checkout** (`Desktop\Pharmacy_Pro\installer\`),
the same double-click **pulls the checkout first** and then downloads, so one
action updates the code and the setup. It refuses to pull when the checkout has
unsaved changes (it lists them instead of discarding them), and `git pull` never
deletes a file git does not track, so your own files stay. `-NoPull` skips that
step and only downloads.

**If nothing seems to happen**, open the same folder: the run always writes
`get-latest-log.txt` next to the file, and a failure also prints that report in
the window. `get-latest.bat -Check` says which build the copy would fetch,
without downloading anything — use it to see whether the `.bat` itself is old.

Options: `get-latest.bat -WithPortable` also fetches the portable copy,
`get-latest.bat -KeepOld` leaves older files where they are, and
`get-latest.bat -NoPause` closes the window by itself (used by the CI check).

The `.bat` is generated, and it is one file on purpose: the whole PowerShell
program travels inside it. After changing `get-latest.ps1`, or after a build
bump, regenerate both files — this also writes the newest version numbers into
them — and commit the result:

```powershell
npm run downloader
```

The same from a terminal (needs `get-latest.ps1` beside it):

```powershell
powershell -ExecutionPolicy Bypass -File .\get-latest.ps1
```

A download that is interrupted (smaller than 10 MB) is deleted and reported, so a
half file can never be mistaken for an installer.

## 2. Download by hand, then rename

Open the two links, save into this folder, and rename the saved files to the two
names in the table above:

* Setup: https://github.com/husoftdeveloper-del/Pharmacy_management-/releases/download/v1.0.1-build.98/Pharmacy-1.0.1-x64.exe
* Generator 2.3.10: https://github.com/husoftdeveloper-del/Pharmacy_management-/releases/download/generator-v2.3.10/Top-In-Tech-License-Generator-Setup-2.3.10.exe

```powershell
Rename-Item .\Pharmacy-1.0.1-x64.exe                     .\Pharmacy-Setup-build98.exe
Rename-Item .\Top-In-Tech-License-Generator-Setup-2.3.10.exe .\Generator-Setup-2.3.10.exe
```

The Releases page lists the same files, newest first:
https://github.com/husoftdeveloper-del/Pharmacy_management-/releases

## 3. `git pull` no longer carries the setup

The setup used to be committed into the repository at `src\pages\Pharmacy-Setup.exe`
after every build. It is not any more: each copy stayed in the history for ever,
so pulling a few changed text files moved **112 MiB at 1.6 MiB/s**, and an old
checkout could overwrite other files in the folder.

The setup is published as a **release asset** instead, which is what
`get-latest.bat` (section 1) downloads, and what the download page links to:

```text
https://github.com/husoftdeveloper-del/Pharmacy_management-/releases/latest
```

So the whole update on the owner's computer is now:

```powershell
git -C "C:\Users\HK DEVELOPER\Desktop\Pharmacy_Pro" pull origin main   # small: source only
# then double-click installer/get-latest.bat to fetch the newest setup + generator
```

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
