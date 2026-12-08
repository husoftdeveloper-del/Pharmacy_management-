@echo off
rem ===========================================================================
rem  get-latest.bat - download the two newest setup files, by double-click.
rem
rem  This file is self-contained on purpose: copy ONLY this file to any folder
rem  (the Desktop, a USB stick, the installer folder) and double-click it. It
rem  does not need get-latest.ps1 sitting next to it.
rem
rem  It downloads, into the folder this file is in:
rem    Pharmacy-Setup-buildNN.exe
rem        the Pharmacy setup (asks for the pharmacy name and the
rem        six-character serial key)
rem    Generator-Setup-N.N.N.exe
rem        the owner License Generator, with the Edit button that changes
rem        how long a sold licence lasts
rem
rem  Older copies of those same names are moved into the old subfolder
rem  (nothing is deleted). Nothing is installed and nothing outside this
rem  folder is touched.
rem
rem    get-latest.bat                 two files
rem    get-latest.bat -WithPortable   also Pharmacy-Setup-Portable-buildNN.exe
rem    get-latest.bat -KeepOld        leave older copies in place
rem    get-latest.bat -NoPause        do not wait for a key at the end
rem ===========================================================================
setlocal EnableExtensions
title Download the latest Pharmacy and Generator setup files
set "HERE=%~dp0"
set "WITH_PORTABLE=0"
set "KEEP_OLD=0"
set "NOPAUSE=0"
for %%A in (%*) do (
  if /I "%%~A"=="-WithPortable" set "WITH_PORTABLE=1"
  if /I "%%~A"=="/WithPortable" set "WITH_PORTABLE=1"
  if /I "%%~A"=="-KeepOld" set "KEEP_OLD=1"
  if /I "%%~A"=="/KeepOld" set "KEEP_OLD=1"
  if /I "%%~A"=="-NoPause" set "NOPAUSE=1"
  if /I "%%~A"=="/NoPause" set "NOPAUSE=1"
)
set "GETLATEST_FOLDER=%HERE%"
set "GETLATEST_WITH_PORTABLE=%WITH_PORTABLE%"
set "GETLATEST_KEEP_OLD=%KEEP_OLD%"

rem The PowerShell program below is base64, so no cmd.exe escaping applies to
rem it. SCRIPT_BUILD is refreshed by scripts/build-downloader.js.
rem SCRIPT_BUILD 2026-12-08
set "SCRIPT="
set "SCRIPT=%SCRIPT%IyBEb3dubG9hZHMgdGhlIG5ld2VzdCBQaGFybWFjeSBTZXR1cCBhbmQgTGljZW5zZSBHZW5lcmF0b3IgaW50byB0aGUgZm9sZGVyIHRoaXMKIyBzY3JpcHQgc2l0cyBpbiwgYW5kIG5hbWVzIHRoZW0gdGhlIHdheSB0aGlzIGZvbGRlciBhbHJlYWR5IGRvZXM6CiMKIyAgIFBoYXJtYWN5LVNldHVwLWJ1aWxkOTMuZXhl"
set "SCRIPT=%SCRIPT%CiMgICBHZW5lcmF0b3ItU2V0dXAtMi4zLjEwLmV4ZQojICAgUGhhcm1hY3ktU2V0dXAtUG9ydGFibGUtYnVpbGQ5My5leGUgICAob25seSB3aXRoIC1XaXRoUG9ydGFibGUpCiMKIyAgIHBvd2Vyc2hlbGwgLUV4ZWN1dGlvblBvbGljeSBCeXBhc3MgLUZpbGUgLlxnZXQtbGF0ZXN0LnBzMQojICAgcG93ZXJzaGVsbCAt"
set "SCRIPT=%SCRIPT%RXhlY3V0aW9uUG9saWN5IEJ5cGFzcyAtRmlsZSAuXGdldC1sYXRlc3QucHMxIC1XaXRoUG9ydGFibGUKIwojIE9sZGVyIGJ1aWxkcyBvZiB0aGUgc2FtZSB0d28gZmlsZXMgYXJlIG1vdmVkIGludG8gLlxvbGRcIGluc3RlYWQgb2YgYmVpbmcKIyBkZWxldGVkLCBzbyBhIGZpbGUgaXMgbmV2ZXIgbG9zdC4gTm90aGlu"
set "SCRIPT=%SCRIPT%ZyBpcyBpbnN0YWxsZWQgYW5kIG5vdGhpbmcgb3V0c2lkZSB0aGlzCiMgZm9sZGVyIGlzIHRvdWNoZWQuIFRoZSB2ZXJzaW9uIG51bWJlcnMgYXJlIHJlYWQgZnJvbSB0aGUgcmVwb3NpdG9yeSB3aGVuIGl0IGlzCiMgYXZhaWxhYmxlLCBzbyB0aGlzIHNjcmlwdCBkb2VzIG5vdCBnbyBzdGFsZS4KJFdpdGhQb3J0YWJs"
set "SCRIPT=%SCRIPT%ZSA9ICRlbnY6R0VUTEFURVNUX1dJVEhfUE9SVEFCTEUgLWVxICcxJwokS2VlcE9sZCA9ICRlbnY6R0VUTEFURVNUX0tFRVBfT0xEIC1lcSAnMScKJEVycm9yQWN0aW9uUHJlZmVyZW5jZSA9ICdTdG9wJwojIE9sZGVyIFBvd2VyU2hlbGwgbWF5IHN0aWxsIGRlZmF1bHQgdG8gVExTIDEuMCwgd2hpY2ggR2l0SHViIHJl"
set "SCRIPT=%SCRIPT%ZnVzZXMuCltOZXQuU2VydmljZVBvaW50TWFuYWdlcl06OlNlY3VyaXR5UHJvdG9jb2wgPSBbTmV0LlNlY3VyaXR5UHJvdG9jb2xUeXBlXTo6VGxzMTIKIyBUaGUgcHJvZ3Jlc3MgYmFyIG1ha2VzIGEgMTAwIE1CIGRvd25sb2FkIHNldmVyYWwgdGltZXMgc2xvd2VyLgokUHJvZ3Jlc3NQcmVmZXJlbmNlID0gJ1NpbGVu"
set "SCRIPT=%SCRIPT%dGx5Q29udGludWUnCgokZm9sZGVyID0gJGVudjpHRVRMQVRFU1RfRk9MREVSLlRyaW1FbmQoJ1wnKQokcmVwb1Jvb3QgPSBTcGxpdC1QYXRoIC1QYXJlbnQgJGZvbGRlcgokcmVwbyA9ICdodXNvZnRkZXZlbG9wZXItZGVsL1BoYXJtYWN5X21hbmFnZW1lbnQtJwokYmFzZSA9ICJodHRwczovL2dpdGh1Yi5jb20vJHJl"
set "SCRIPT=%SCRIPT%cG8vcmVsZWFzZXMvZG93bmxvYWQiCgojIC0tLSBXaGljaCB2ZXJzaW9uIGlzIHRoZSBuZXdlc3Q/IC0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLQojIEFzayB0aGUgd29ya2luZyBjb3B5IGZpcnN0OyBmYWxsIGJhY2sgdG8gdGhlIG51bWJlcnMgb2YgdGhlIHJlbGVhc2UgdGhlc2UKIyBm"
set "SCRIPT=%SCRIPT%aWxlcyBjYW1lIGZyb20uCiRwaGFybWFjeVZlcnNpb24gPSAnMS4wLjEnCiRidWlsZExhYmVsID0gJ2J1aWxkLjkzJwokZ2VuZXJhdG9yVmVyc2lvbiA9ICcyLjMuMTAnCgokdmVyc2lvbkZpbGUgPSBKb2luLVBhdGggJHJlcG9Sb290ICdzcmMvc2NyaXB0cy92ZXJzaW9uLmpzJwppZiAoVGVzdC1QYXRoICR2ZXJzaW9u"
set "SCRIPT=%SCRIPT%RmlsZSkgewogICR0ZXh0ID0gR2V0LUNvbnRlbnQgJHZlcnNpb25GaWxlIC1SYXcKICBpZiAoJHRleHQgLW1hdGNoICJBUFBfVkVSU0lPTj0nKFteJ10rKSciKSB7ICRwaGFybWFjeVZlcnNpb24gPSAkTWF0Y2hlc1sxXSB9CiAgaWYgKCR0ZXh0IC1tYXRjaCAiQVBQX0JVSUxEPScoYnVpbGRcLlxkKyknIikgeyAkYnVp"
set "SCRIPT=%SCRIPT%bGRMYWJlbCA9ICRNYXRjaGVzWzFdIH0KfQokZ2VuZXJhdG9yUGFja2FnZSA9IEpvaW4tUGF0aCAkcmVwb1Jvb3QgJ1RvcEluVGVjaC1MaWNlbnNlR2VuZXJhdG9yL3BhY2thZ2UuanNvbicKaWYgKFRlc3QtUGF0aCAkZ2VuZXJhdG9yUGFja2FnZSkgewogICRnZW5lcmF0b3JWZXJzaW9uID0gKEdldC1Db250ZW50ICRn"
set "SCRIPT=%SCRIPT%ZW5lcmF0b3JQYWNrYWdlIC1SYXcgfCBDb252ZXJ0RnJvbS1Kc29uKS52ZXJzaW9uCn0KIyBidWlsZC45MyAtPiA5Mywgc28gdGhlIGZpbGUgaXMgbmFtZWQgbGlrZSB0aGUgb25lcyBhbHJlYWR5IGluIHRoaXMgZm9sZGVyLgokYnVpbGROdW1iZXIgPSAoJGJ1aWxkTGFiZWwgLXJlcGxhY2UgJ15idWlsZFwuJywgJycp"
set "SCRIPT=%SCRIPT%CgokZmlsZXMgPSBAKAogIEB7CiAgICBOYW1lID0gIlBoYXJtYWN5LVNldHVwLWJ1aWxkJGJ1aWxkTnVtYmVyLmV4ZSIKICAgIFVybCAgPSAiJGJhc2UvdiRwaGFybWFjeVZlcnNpb24tJGJ1aWxkTGFiZWwvUGhhcm1hY3ktJHBoYXJtYWN5VmVyc2lvbi14NjQuZXhlIgogICAgS2luZCA9ICdzZXR1cCcKICB9LAogIEB7"
set "SCRIPT=%SCRIPT%CiAgICBOYW1lID0gIkdlbmVyYXRvci1TZXR1cC0kZ2VuZXJhdG9yVmVyc2lvbi5leGUiCiAgICBVcmwgID0gIiRiYXNlL2dlbmVyYXRvci12JGdlbmVyYXRvclZlcnNpb24vVG9wLUluLVRlY2gtTGljZW5zZS1HZW5lcmF0b3ItU2V0dXAtJGdlbmVyYXRvclZlcnNpb24uZXhlIgogICAgS2luZCA9ICdnZW5lcmF0b3In"
set "SCRIPT=%SCRIPT%CiAgfQopCmlmICgkV2l0aFBvcnRhYmxlKSB7CiAgJGZpbGVzICs9IEB7CiAgICBOYW1lID0gIlBoYXJtYWN5LVNldHVwLVBvcnRhYmxlLWJ1aWxkJGJ1aWxkTnVtYmVyLmV4ZSIKICAgIFVybCAgPSAiJGJhc2UvdiRwaGFybWFjeVZlcnNpb24tJGJ1aWxkTGFiZWwvUGhhcm1hY3ktJHBoYXJtYWN5VmVyc2lvbi1Qb3J0"
set "SCRIPT=%SCRIPT%YWJsZS5leGUiCiAgICBLaW5kID0gJ3BvcnRhYmxlJwogIH0KfQoKV3JpdGUtSG9zdCAiTmV3ZXN0IGJ1aWxkIDogJGJ1aWxkTGFiZWwgKFBoYXJtYWN5ICRwaGFybWFjeVZlcnNpb24pIMK3IEdlbmVyYXRvciAkZ2VuZXJhdG9yVmVyc2lvbiIKV3JpdGUtSG9zdCAiRm9sZGVyICAgICAgIDogJGZvbGRlciIKV3JpdGUt"
set "SCRIPT=%SCRIPT%SG9zdCAnJwoKJGZhaWxlZCA9IDAKJGRvd25sb2FkZWQgPSBAKCkKCmZvcmVhY2ggKCRmaWxlIGluICRmaWxlcykgewogICR0YXJnZXQgPSBKb2luLVBhdGggJGZvbGRlciAkZmlsZS5OYW1lCiAgaWYgKFRlc3QtUGF0aCAkdGFyZ2V0KSB7CiAgICBXcml0ZS1Ib3N0ICJvayAgICAgICQoJGZpbGUuTmFtZSkgaXMgYWxy"
set "SCRIPT=%SCRIPT%ZWFkeSBoZXJlIgogICAgJGRvd25sb2FkZWQgKz0gJHRhcmdldAogICAgY29udGludWUKICB9CiAgV3JpdGUtSG9zdCAiZG93bmxvYWRpbmcgJCgkZmlsZS5OYW1lKSAuLi4iCiAgdHJ5IHsKICAgICMgQSByZWxlYXNlIGFzc2V0IGFuc3dlcnMgd2l0aCBhIHJlZGlyZWN0IHRvIHN0b3JhZ2U7IEludm9rZS1XZWJSZXF1"
set "SCRIPT=%SCRIPT%ZXN0CiAgICAjIGZvbGxvd3MgaXQgYW5kIHdyaXRlcyB0aGUgcmVhbCBmaWxlLgogICAgSW52b2tlLVdlYlJlcXVlc3QgLVVyaSAkZmlsZS5VcmwgLU91dEZpbGUgJHRhcmdldCAtVXNlQmFzaWNQYXJzaW5nCiAgfSBjYXRjaCB7CiAgICBXcml0ZS1Ib3N0ICJGQUlMRUQgICQoJGZpbGUuTmFtZSk6ICQoJF8uRXhjZXB0"
set "SCRIPT=%SCRIPT%aW9uLk1lc3NhZ2UpIgogICAgJGZhaWxlZCArPSAxCiAgICBjb250aW51ZQogIH0KICAkc2l6ZSA9IChHZXQtSXRlbSAkdGFyZ2V0KS5MZW5ndGgKICAjIEEgcmVhbCBzZXR1cCBpcyB0ZW5zIG9mIG1lZ2FieXRlcy4gQSB0aW55IGZpbGUgbWVhbnMgdGhlIGRvd25sb2FkIGJyb2tlLCBvcgogICMgKHRoZSB1c3VhbCBt"
set "SCRIPT=%SCRIPT%aXN0YWtlKSBhIGJyb3dzZXIgc2F2ZWQgdGhlIHJlbGVhc2UgcGFnZSBpbnN0ZWFkIG9mIHRoZSBwcm9ncmFtLgogIGlmICgkc2l6ZSAtbHQgMTBNQikgewogICAgV3JpdGUtSG9zdCAiRkFJTEVEICAkKCRmaWxlLk5hbWUpOiBvbmx5ICRzaXplIGJ5dGVzLCB0aGUgZG93bmxvYWQgaXMgaW5jb21wbGV0ZSIKICAgIFJl"
set "SCRIPT=%SCRIPT%bW92ZS1JdGVtICR0YXJnZXQgLUZvcmNlIC1FcnJvckFjdGlvbiBTaWxlbnRseUNvbnRpbnVlCiAgICAkZmFpbGVkICs9IDEKICB9IGVsc2UgewogICAgV3JpdGUtSG9zdCAoIm9rICAgICAgezB9ICB7MTpOMH0gS0IiIC1mICRmaWxlLk5hbWUsIFttYXRoXTo6Um91bmQoJHNpemUgLyAxS0IpKQogICAgJGRvd25sb2Fk"
set "SCRIPT=%SCRIPT%ZWQgKz0gJHRhcmdldAogIH0KfQoKaWYgKCRmYWlsZWQgLWd0IDApIHsKICBXcml0ZS1FcnJvciAiJGZhaWxlZCBmaWxlKHMpIGRpZCBub3QgZG93bmxvYWQuIENoZWNrIHRoZSBjb25uZWN0aW9uLCBvciBvcGVuIGh0dHBzOi8vZ2l0aHViLmNvbS8kcmVwby9yZWxlYXNlcyBpbiBhIGJyb3dzZXIuIgogIGV4aXQgMQp9"
set "SCRIPT=%SCRIPT%CgojIC0tLSBQdXQgdGhlIG9sZGVyIGNvcGllcyBhc2lkZSwgc28gdGhlIGZvbGRlciBzaG93cyBleGFjdGx5IHRoZSBuZXcgb25lcyAtLS0KIyBPbmx5IHRoZSB0d28ga2luZHMgdGhpcyBzY3JpcHQgbWFuYWdlcyBhcmUgdG91Y2hlZCwgYW5kIG5vdGhpbmcgaXMgZGVsZXRlZC4KJG9sZCA9IEpvaW4tUGF0aCAkZm9s"
set "SCRIPT=%SCRIPT%ZGVyICdvbGQnCiRwYXR0ZXJucyA9IEAoJ1BoYXJtYWN5LVNldHVwLWJ1aWxkKi5leGUnLCAnR2VuZXJhdG9yLVNldHVwLSouZXhlJywgJ1BoYXJtYWN5LVNldHVwLVBvcnRhYmxlLWJ1aWxkKi5leGUnKQokbW92ZWQgPSAwCmlmICgkS2VlcE9sZCkgeyAkcGF0dGVybnMgPSBAKCkgfQpmb3JlYWNoICgkcGF0dGVybiBp"
set "SCRIPT=%SCRIPT%biAkcGF0dGVybnMpIHsKICBHZXQtQ2hpbGRJdGVtICRmb2xkZXIgLUZpbHRlciAkcGF0dGVybiAtRmlsZSB8IFdoZXJlLU9iamVjdCB7ICRkb3dubG9hZGVkIC1ub3Rjb250YWlucyAkXy5GdWxsTmFtZSB9IHwgRm9yRWFjaC1PYmplY3QgewogICAgaWYgKC1ub3QgKFRlc3QtUGF0aCAkb2xkKSkgeyBOZXctSXRlbSAt"
set "SCRIPT=%SCRIPT%SXRlbVR5cGUgRGlyZWN0b3J5IC1QYXRoICRvbGQgfCBPdXQtTnVsbCB9CiAgICAkZGVzdGluYXRpb24gPSBKb2luLVBhdGggJG9sZCAkXy5OYW1lCiAgICBpZiAoVGVzdC1QYXRoICRkZXN0aW5hdGlvbikgeyBSZW1vdmUtSXRlbSAkZGVzdGluYXRpb24gLUZvcmNlIH0KICAgIE1vdmUtSXRlbSAkXy5GdWxsTmFtZSAk"
set "SCRIPT=%SCRIPT%ZGVzdGluYXRpb24KICAgIFdyaXRlLUhvc3QgIm1vdmVkICAgJCgkXy5OYW1lKSAgLT4gIG9sZFwiCiAgICAkbW92ZWQgKz0gMQogIH0KfQppZiAoJG1vdmVkIC1ndCAwKSB7CiAgV3JpdGUtSG9zdCAnJwogIFdyaXRlLUhvc3QgIiRtb3ZlZCBvbGRlciBmaWxlKHMpIG1vdmVkIGludG8gLlxvbGQgKG5vdGhpbmcgd2Fz"
set "SCRIPT=%SCRIPT%IGRlbGV0ZWQpLiIKfQoKJGxpc3QgPSBHZXQtQ2hpbGRJdGVtICRmb2xkZXIgLUZpbHRlciAnKi5leGUnIC1GaWxlIHwgU29ydC1PYmplY3QgTmFtZQpXcml0ZS1Ib3N0ICcnCldyaXRlLUhvc3QgJ1RoaXMgZm9sZGVyIG5vdyBob2xkczonCmZvcmVhY2ggKCRpdGVtIGluICRsaXN0KSB7CiAgV3JpdGUtSG9zdCAoIiAg"
set "SCRIPT=%SCRIPT%ezAsLTQwfSB7MSwxMDpOMH0gS0IiIC1mICRpdGVtLk5hbWUsIFttYXRoXTo6Um91bmQoJGl0ZW0uTGVuZ3RoIC8gMUtCKSkKfQpXcml0ZS1Ib3N0ICcnCldyaXRlLUhvc3QgJ09yZGVyOiBpbnN0YWxsIHRoZSBHZW5lcmF0b3IgZmlyc3QgYW5kIGNyZWF0ZSB0aGUgbGljZW5jZSwgdGhlbiBydW4gdGhlIFBoYXJtYWN5"
set "SCRIPT=%SCRIPT%IHNldHVwLicKV3JpdGUtSG9zdCAnVGhlIHNldHVwIGFza3MgZm9yOiBFbnRlciB5b3VyIFBoYXJtYWN5IE5hbWUsIHRoZW4gdGhlIHNpeC1jaGFyYWN0ZXIgc2VyaWFsIGtleS4nCg=="

echo.
echo   Folder: %HERE%
echo   Downloading the newest Pharmacy setup and License Generator ...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "iex ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:SCRIPT)))"
set "CODE=%ERRORLEVEL%"
if not "%CODE%"=="0" goto failed
echo.
echo   Order: install Generator-Setup first and create the licence,
echo          then run Pharmacy-Setup and type the pharmacy name and the
echo          six-character key.
if not "%NOPAUSE%"=="1" pause
exit /b 0

:failed
echo.
echo   Something did not download. Check the connection, or open:
echo   https://github.com/husoftdeveloper-del/Pharmacy_management-/releases
if not "%NOPAUSE%"=="1" pause
exit /b 1
