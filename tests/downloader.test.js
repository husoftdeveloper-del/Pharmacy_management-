'use strict';
/* The one-click downloader for the owner's own computer.

   The owner asked how to get these builds onto his Desktop. The answer is a
   single file: installer/get-latest.bat. It must stand on its own — copied to
   the Desktop, double-clicked, and it fetches the two setup files beside itself
   — so these tests pin exactly that. The batch file is generated from the .ps1
   by scripts/build-downloader.js, so they cannot drift apart. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const { program } = require('../scripts/build-downloader.js');

const bat = read('installer/get-latest.bat');
const ps1 = read('installer/get-latest.ps1');
const pkg = JSON.parse(read('package.json'));
const generatorPkg = JSON.parse(read('TopInTech-LicenseGenerator/package.json'));
const versionFile = read('src/scripts/version.js');
const build = versionFile.match(/APP_BUILD='(build\.\d+)'/)[1];
const version = versionFile.match(/APP_VERSION='([^']+)'/)[1];
// The PowerShell the .bat really runs.
const embedded = (() => {
  const chunks = [...bat.matchAll(/^set "GETLATEST_(\d+)=([A-Za-z0-9+/=]+)"\r?$/gm)]
    .map(m => ({ index: Number(m[1]), text: m[2] }))
    .sort((a, b) => a.index - b.index);
  assert.ok(chunks.length > 0, 'the .bat carries the program');
  return Buffer.from(chunks.map(c => c.text).join(''), 'base64').toString('utf8');
})();
test('the .bat is one file that works on its own, on the Desktop', () => {
  // No helper is called by path: the program travels inside the .bat, so the
  // .bat can be the only file in the folder.
  assert.doesNotMatch(bat, /-File\s+"?[^\r\n]*get-latest\.ps1/i, 'the .bat must not need the .ps1 beside it');
  assert.match(bat, /powershell -NoProfile -ExecutionPolicy Bypass -Command/, 'it starts PowerShell itself');
  assert.match(bat, /set "GETLATEST_FOLDER=%HERE%"/, 'it downloads into its own folder, wherever that is');
  assert.match(bat, /-WithPortable/, 'the portable build is optional');
  assert.match(bat, /-KeepOld/, 'older copies can be kept in place');
  // Nothing is installed, and nothing outside the folder is touched.
  assert.doesNotMatch(bat, /\bmsiexec|Start-Process|reg add|schtasks/i, 'it must not install or start anything');
  // cmd.exe must never see a caret continuation or a stray quote in the program.
  assert.doesNotMatch(bat, /\^\r?$/m, 'no caret continuations');
  assert.doesNotMatch(bat, /%[^%"]+%[^%"]+%/, 'no doubled percent signs');
  // cmd.exe refuses a line that grows past ~8 KB once variables are expanded:
  // the program is therefore cut into numbered pieces, each set on its own line.
  assert.match(bat, /set "GETLATEST_PARTS=\d+"/, 'the number of pieces is known');
  const parts = Number(bat.match(/set "GETLATEST_PARTS=(\d+)"/)[1]);
  const pieceCount = [...bat.matchAll(/^set "GETLATEST_\d+=/gm)].length;
  assert.equal(pieceCount, parts, 'every piece is present');
  const longest = Math.max(...bat.split('\r\n').map((line) => line.length));
  assert.ok(longest < 8000, `no line is longer than cmd.exe allows (longest ${longest})`);
  assert.match(bat, /GetEnvironmentVariable\('GETLATEST_'\+\$i\)/, 'PowerShell joins the pieces back together');
  // The base64 program really is the .ps1 program with the folder and switches
  // taken from the batch file's environment.
  assert.match(embedded, /\$folder = \$env:GETLATEST_FOLDER/, 'the folder comes from the .bat');
  assert.match(embedded, /\$WithPortable = \$env:GETLATEST_WITH_PORTABLE -eq '1'/);
  assert.match(embedded, /\$KeepOld = \$env:GETLATEST_KEEP_OLD -eq '1'/);
  assert.doesNotMatch(embedded, /\$MyInvocation/, 'the program no longer depends on being a file');
  assert.equal(embedded, program(), 'the .bat is what scripts/build-downloader.js writes');
});

test('the program it runs names the newest build and generator, read from the repository', () => {
  // The fallbacks match the code in this repository ...
  assert.ok(embedded.includes(`$buildLabel = '${build}'`), 'it knows the newest build');
  assert.ok(embedded.includes(`$generatorVersion = '${generatorPkg.version}'`), 'it knows the generator version');
  // ... and both are re-read from src/scripts/version.js and the generator's
  // package.json when the script sits inside the repository.
  assert.match(embedded, /src\/scripts\/version\.js/);
  assert.match(embedded, /TopInTech-LicenseGenerator\/package\.json/);
  assert.ok(embedded.includes('Pharmacy-Setup-build$buildNumber.exe'));
  assert.ok(embedded.includes('Generator-Setup-$generatorVersion.exe'));
  // The exact release URLs the assets really have.
  assert.ok(embedded.includes('releases/download'));
  assert.ok(embedded.includes('$base/v$pharmacyVersion-$buildLabel/Pharmacy-$pharmacyVersion-x64.exe'));
  assert.ok(embedded.includes('$base/generator-v$generatorVersion/Top-In-Tech-License-Generator-Setup-$generatorVersion.exe'));
  assert.equal(pkg.version, version, 'package.json and version.js agree');
});

test('older copies go to old\\ and nothing is deleted', () => {
  assert.match(embedded, /'old'/, 'there is an old folder');
  assert.match(embedded, /Move-Item/);
  assert.doesNotMatch(embedded, /Remove-Item \$folder|Remove-Item \$old|Remove-Item -Recurse|del \//i, 'the folder is never emptied');
  // A half download is removed so it can never be mistaken for a setup, and the
  // file that was already in the folder is never deleted before a new one works.
  assert.match(embedded, /Remove-Item \$part -Force -ErrorAction SilentlyContinue/);
  assert.doesNotMatch(embedded, /Remove-Item \$target .*\n[\s\S]{0,400}Invoke-WebRequest/, 'the old file is not deleted first');
  assert.match(embedded, /10MB/, 'a tiny file is treated as a broken download');
});

test('the downloader files already carry the newest build number', () => {
  // install/get-latest.ps1 and .bat keep a fallback for a folder that is not
  // inside the repository. After a build bump they must be regenerated:
  //   npm run downloader
  assert.ok(embedded.includes(`$buildLabel = '${build}'`), 'the .bat fallback is the newest build: run npm run downloader');
  assert.ok(embedded.includes(`$generatorVersion = '${generatorPkg.version}'`), 'the .bat fallback is the newest generator: run npm run downloader');
  assert.match(ps1, new RegExp(`\\$buildLabel = '${build}'`), 'the .ps1 fallback is the newest build: run npm run downloader');
  assert.match(ps1, new RegExp(`\\$generatorVersion = '${generatorPkg.version.replace(/\./g, '\\.')}'`), 'the .ps1 fallback is the newest generator: run npm run downloader');
  assert.ok(ps1.includes(`Pharmacy-Setup-build${build.replace('build.', '')}.exe`), 'the .ps1 comments name the newest file');
});

test('a window that closes too fast still leaves a readable report', () => {
  // The owner pressed a key and saw nothing useful. Every run writes
  // get-latest-log.txt beside the .bat, and a failure prints it.
  assert.match(embedded, /\$logFile = Join-Path \$folder 'get-latest-log\.txt'/);
  assert.match(embedded, /function Write-Report/, 'everything is echoed and saved');
  assert.match(embedded, /GitHub reached/, 'the report proves GitHub was reachable');
  assert.match(embedded, /this computer cannot reach GitHub/, 'a connection problem is named');
  assert.match(bat, /if not "%NOPAUSE%"=="1" type "%HERE%get-latest-log\.txt"/, 'the report is shown in the window');
  // A copy too old to know anything says so instead of pretending it worked.
  assert.match(bat, /this copy is too old - download get-latest\.bat again/);
});

test('the notes do not send the owner to a clone he does not need', () => {
  // A clone brings only source (the setup is a release asset), so the first
  // instruction must be the single downloadable file.
  for (const name of ['README.md', 'installer/README.md']) {
    const text = read(name);
    assert.match(text, /Download raw file/, `${name}: says where to get the file`);
    assert.match(text, /no `git clone`|do not need this repository/, `${name}: says a clone is not needed`);
    assert.doesNotMatch(text, /pulles/, `${name}: no typo`);
  }
});

test('one double-click also updates the git checkout it sits in', () => {
  // `git pull` cannot deliver a build any more: the setup is a release asset.
  // The script therefore pulls the checkout (when there is one) and then
  // downloads, so the owner has a single action.
  assert.match(embedded, /function Update-WorkingCopy/);
  assert.match(embedded, /& git -C \$inner pull --ff-only/, 'a fast-forward pull only');
  // The pull is tried even when something is changed. Only a real conflict may
  // stop it, and git itself stops then - so a stray .part file or an old setup in
  // the folder can never leave the checkout pinned to an old build again.
  assert.doesNotMatch(embedded, /files in the checkout have unsaved changes, so it is not pulled/);
  assert.ok(
    embedded.indexOf('pull --ff-only') < embedded.indexOf('these files are changed on this computer'),
    'the pull comes before any complaint about local changes',
  );
  assert.match(embedded, /these files are changed on this computer/);
  assert.match(embedded, /git stash push/, 'it says how to put the work aside, without discarding it');
  // What this script itself leaves in the folder is kept out of git locally, so
  // it never looks like work in progress.
  assert.match(embedded, /info\\exclude/, "the script's own files go in .git/info/exclude");
  for (const pattern of ['installer/*.part', 'installer/get-latest-log.txt', 'installer/Pharmacy-Setup-build*.exe']) {
    assert.ok(embedded.includes(`'${pattern}'`), `${pattern} is kept out of git`);
  }
  assert.doesNotMatch(embedded, /reset --hard|clean -[a-z]*f/, 'nothing is ever discarded');
  assert.match(embedded, /Update-WorkingCopy\n/, 'it really runs before the downloads');
  assert.ok(embedded.indexOf('Update-WorkingCopy\n') < embedded.indexOf('Invoke-WebRequest'), 'the pull comes first');
  // The owner can opt out.
  assert.match(bat, /if \/I "%%~A"=="-NoPull" set "NOPULL=1"/);
  assert.match(embedded, /\$NoPull = \$env:GETLATEST_NO_PULL -eq '1'/);
  assert.match(embedded, /if \(\$NoPull\) \{ Write-Report 'skip: -NoPull/, 'the switch is honoured');
});

test('-Check reports the build without downloading anything', () => {
  assert.match(bat, /if \/I "%%~A"=="-Check" set "CHECK=1"/);
  assert.match(bat, /set "GETLATEST_CHECK=%CHECK%"/);
  assert.match(embedded, /\$Check = \$env:GETLATEST_CHECK -eq '1'/);
  const checkBlock = embedded.slice(embedded.indexOf('if ($Check) {'), embedded.indexOf('if ($Check) {') + 600);
  assert.match(checkBlock, /exit 0/, 'nothing is downloaded in check mode');
  assert.doesNotMatch(checkBlock, /Invoke-WebRequest/, 'no download in check mode');
});

test('the build that is already here, complete, is kept instead of fetched again', () => {
  // The owner: a second double-click sat there for a long time downloading a
  // build he already had. A build he already has *completely* is now kept - but
  // only when GitHub has said how many bytes that build is, and the file in the
  // folder has exactly those bytes. A half download or an older build has a
  // different size, so it is still fetched through a .part file.
  assert.match(embedded, /\$setupSize = 0/, 'the number starts unknown');
  assert.match(embedded, /releases\/tags\/\$tag/, 'and is read from the release when GitHub answers');
  assert.match(embedded, /\$file\.ExpectSize -gt 0/, 'the skip needs a real size to compare against');
  assert.match(embedded, /\(Get-Item \$target\)\.Length -eq \$file\.ExpectSize/, 'the bytes must match exactly');
  assert.match(embedded, /already here, complete/, 'the report says why it is quick');
  // The size comes from the same answer the newest build came from.
  assert.match(embedded, /\$app\.assets/, 'the release answer carries its assets');
  assert.match(embedded, /ExpectSize = \$setupSize/, 'the plan carries the size');
  // -Force overrules it, for a copy somebody doubts.
  assert.match(bat, /if \/I "%%~A"=="-Force" set "FORCE=1"/);
  assert.match(embedded, /\$Force = \$env:GETLATEST_FORCE -eq '1'/);
  assert.match(embedded, /if \(-not \$Force -and \$file\.ExpectSize -gt 0/, 'the switch is honoured');
  // Anything else is still downloaded, through the .part file, never deleted first.
  assert.match(embedded, /\$part = Join-Path \$folder \(\$file\.Name \+ '\.part'\)/);
  assert.match(embedded, /Get-RemoteFile -Url \$file\.Url -OutFile \$part/);
  assert.match(embedded, /function Get-RemoteFile \{/, 'the chunked reader travels inside the .bat');
  assert.match(embedded, /\[IO\.File\]::Create\(\$OutFile\)/, 'and writes the same bytes to the .part file');
  assert.match(embedded, /Move-Item \$part \$target/, 'the checked download replaces the old file');
  assert.equal((embedded.match(/Remove-Item \$part -Force -ErrorAction SilentlyContinue/g) || []).length, 2);
});

test('the guide and the generator are small, so they are always kept fresh', () => {
  // Only the 103 MB setup is skipped. The guide is a few megabytes and is what the
  // customer is sent, so a new one must arrive; the generator keeps its own rule
  // (a same-version copy is enough, a new version is always fetched).
  assert.match(embedded, /Generator-Setup-\$generatorVersion\.exe[\s\S]{0,200}KeepIfSame = \$true/);
  assert.doesNotMatch(embedded, /Pharmacy-Guide-build\$buildNumber\.html[\s\S]{0,300}ExpectSize/, 'the guide is not skipped by size');
});

test('a slow line shows its progress instead of looking hung', () => {
  // The owner's report: "downloading ... da kho yara deer time akhle da wale".
  // The bytes are reported every couple of seconds, and a dropped connection is
  // picked up again by itself before the run is called a failure.
  assert.match(embedded, /of \{1,5:N0\} KB/, 'the report shows how much has arrived');
  assert.match(embedded, /\(complete\)/, 'and when the file is complete');
  assert.match(embedded, /TotalSeconds -ge 2/, 'at most one line every two seconds');
  assert.match(embedded, /trying again \(\$attempt of 3\)/, 'an interrupted download is retried');
  assert.match(embedded, /ReadWriteTimeout = 300000/, 'and a stalled stream gives up after five minutes');
  assert.match(embedded, /\[Net\.HttpWebRequest\]::Create\(\$Url\)/, 'it follows the release redirect to storage');
});

test('it asks GitHub which build is the newest, so a Desktop copy never goes stale', () => {
  // The owner's copy knows build.85 / 2.3.9 only because it is old. A new copy
  // must not depend on the numbers written inside it.
  assert.match(embedded, /api\.github\.com\/repos\/\$repo\/releases/);
  assert.match(embedded, /Sort-Object \{ \[int\]\(\$_\.[^)]*build[^)]*', ''\) \} -Descending/);
  assert.match(embedded, /\$found\.Build = 'build\.'/, 'the newest published build wins');
  assert.match(embedded, /if \(\$generator\) \{ \$found\.Generator/, 'the newest generator wins');
  // A network problem must not stop the download: the built-in numbers are used.
  assert.ok(embedded.includes('$found = Get-NewestBuild') && embedded.includes('} catch {'), 'the lookup is guarded');
  assert.match(embedded, /using the numbers this copy was made with/);
  assert.match(embedded, /\$env:GETLATEST_REPO/, 'a repository copy is the final answer when it is there');
});

test('the text it prints is plain ASCII, so the console never shows A-with-a-dot', () => {
  // The owner's screenshot showed "1.0.1) A. Generator" where a middle dot was
  // meant: the console code page cannot show it.
  for (const [name, text] of [['get-latest.ps1', ps1], ['the .bat program', embedded]]) {
    const bad = [...text].filter((ch) => ch.charCodeAt(0) > 126 && ch !== '\r' && ch !== '\n');
    assert.deepEqual(bad, [], `${name} is ASCII only`);
  }
});

test('the .ps1 tells the same story, and keeps its own switches', () => {
  assert.match(ps1, /\[switch\]\$WithPortable/);
  assert.match(ps1, /\[switch\]\$KeepOld/);
  assert.match(ps1, /Invoke-WebRequest/);
  assert.match(ps1, /10MB/);
  assert.doesNotMatch(ps1, /50MB/, 'a 45 MB build is not a broken download');
  // Both files name the same output names.
  for (const name of ['Pharmacy-Setup-build', 'Generator-Setup-']) {
    assert.ok(embedded.includes(name) && ps1.includes(name), `${name} in both`);
  }
});

test('the customer guide is downloaded beside the setups, and may be missing', () => {
  // The guide is small and arrives with the same double-click. A release made
  // before the guide existed must not be reported as a failed download.
  assert.match(embedded, /Name = "Pharmacy-Guide-build\$buildNumber\.html"/);
  assert.match(embedded, /Name = "Pharmacy-Guide-build\$buildNumber\.pdf"/);
  assert.match(embedded, /Kind = 'guide'/);
  assert.match(embedded, /MinSize = 0\.2MB/, 'a small file, so a smaller minimum');
  assert.ok(embedded.includes('Optional = $true'));
  assert.match(embedded, /if \(\$file\.Optional\) \{/, 'an optional file is skipped, not failed');
  assert.match(embedded, /skip    \$\(\$file\.Name\): not in this release yet/);
  // It is fetched from the same release as the setup.
  assert.match(embedded, /\$base\/v\$pharmacyVersion-\$buildLabel\/Pharmacy-Guide-\$pharmacyVersion-\$buildLabel\.html/);
});

test('the Windows scripts are stored with Windows line endings', () => {
  // cmd.exe silently skips blocks in a .bat that ends lines with a bare \n, so
  // a double-clicked copy would download nothing at all.
  const attributes = fs.readFileSync(path.join(root, '.gitattributes'), 'utf8');
  for (const pattern of ['*.bat', '*.ps1']) {
    assert.match(attributes, new RegExp(`\\${pattern} text eol=crlf`), `${pattern} keeps CRLF`);
  }
  for (const file of ['installer/get-latest.bat', 'installer/get-latest.ps1']) {
    const raw = fs.readFileSync(path.join(root, file), 'utf8');
    assert.ok(raw.includes('\r\n'), `${file} has CRLF line endings`);
    assert.doesNotMatch(raw.replace(/\r\n/g, ''), /\n/, `${file} has no bare LF`);
  }
});

test('the downloader really fetches both files for the newest build', () => {
  // The build number in the script is a fallback; CI has to prove that running
  // the script on a bare folder downloads the two setup files it promises.
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/windows.yml'), 'utf8');
  const step = workflow.slice(workflow.indexOf('- name: End-to-end downloader check'), workflow.indexOf('- name: Update installer in pages folder'));
  assert.ok(step.length > 0, 'there is a downloader check');
  assert.match(step, /Copy-Item installer\/get-latest\.bat \$folder/, 'the .bat is copied alone into an empty folder');
  assert.match(step, /cmd\.exe \/c .*get-latest\.bat/, 'it is run there, the way a double-click runs it');
  assert.match(step, /Pharmacy-Setup-build\$build\.exe/, 'the pharmacy setup is expected');
  assert.match(step, /Generator-Setup-\$generator\.exe/, 'the generator setup is expected');
  assert.match(step, /0x4D -or \$bytes\[1\] -ne 0x5A/, 'the download must be a real Windows program');
  // The owner's folder already held an old build: it must be replaced and set
  // aside, not skipped, and no .part file may survive.
  assert.match(step, /Pharmacy-Setup-build85\.exe/, 'an old build is put in the folder first');
  assert.match(step, /the old build was not moved into old/, 'the old build goes into old\\');
  // A real checkout is cloned one commit behind and run, so "pull, then
  // download" is proved on Windows, not only in a test.
  assert.match(step, /git clone --quiet --branch "\$env:GITHUB_REF_NAME"/, 'a checkout is prepared');
  assert.match(step, /reset --hard --quiet HEAD~1/, 'and is one commit behind');
  assert.match(step, /-NoPull < NUL/, 'the opt-out switch runs there too');
  assert.match(step, /a \.part file was left behind/, 'no half download survives');
});

test('the 103 MB setup is never committed, so git pull stays small', () => {
  // Every commit of the setup stayed in the history for ever: the owner's
  // `git pull` for a few text changes moved 112 MiB at 1.6 MiB/s, and an old
  // checkout could overwrite his own folder.
  const ignore = read('.gitignore');
  assert.match(ignore, /^\/src\/pages\/Pharmacy-Setup\.exe$/m, 'the setup is ignored');
  const workflow = read('.github/workflows/windows.yml');
  assert.doesNotMatch(workflow, /git add src\/pages\/Pharmacy-Setup\.exe/, 'the workflow does not commit it');
  assert.doesNotMatch(workflow, /Update Pharmacy-Setup\.exe/, 'no build produces such a commit');
  assert.match(workflow, /releases\/download\/\$tag\/Pharmacy-\$version-x64\.exe/, 'the release link is reported instead');
  assert.equal(fs.existsSync(path.join(root, 'src/pages/Pharmacy-Setup.exe')), false, 'it is not tracked any more');
});

test('publishing a build that is already released does not fail the run', () => {
  // The app is unchanged when only the download scripts move, so the same build
  // number is published twice. The workflow must refresh the assets instead of
  // dying on "release already exists".
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/windows.yml'), 'utf8');
  const step = workflow.slice(workflow.indexOf('- name: Publish downloadable Windows release'), workflow.indexOf('- name: Update installer in pages folder'));
  assert.match(step, /gh release view "\$tag" >\/dev\/null 2>&1/, 'it asks whether the tag exists first');
  assert.match(step, /gh release upload "\$tag" [^\n]*--clobber/, 'an existing release gets the new files');
  assert.match(step, /gh release create "\$tag"/, 'a new build still creates its release');
});

test('a published build is offered as a normal download, not a pre-release', () => {
  // The downloader asks for the release by tag, and GitHub hides pre-releases
  // from the latest release and from the website's "Latest" button. A build
  // must therefore be promoted after its files are uploaded.
  const workflow = fs.readFileSync(path.join(root, '.github/workflows/windows.yml'), 'utf8');
  const promote = workflow.slice(workflow.indexOf('- name: Offer this build as a normal download'), workflow.indexOf('- name: Update installer in pages folder'));
  assert.ok(promote.length > 0, 'there is a promotion step');
  assert.match(promote, /gh release edit "\$tag" --prerelease=false --latest/, 'the build becomes the latest normal release');
  assert.match(promote, /for attempt in 1 2 3/, 'a hiccup is retried before the run is marked failed');
  assert.doesNotMatch(promote, /\$\{tag\}/, 'the tag is never expanded inside a jq program');
  // version.js is an ES module: require() would throw and leave an empty tag.
  assert.match(promote, /sed -n "s\/\.\*APP_BUILD=/, 'the build label is read with sed');
  assert.doesNotMatch(promote, /require\('\.\/src\/scripts\/version\.js'\)/, 'version.js is never require()d');
  // It must run after the download scripts and setup have been published.
  assert.ok(workflow.indexOf('Publish downloadable Windows release') < workflow.indexOf('Offer this build as a normal download'), 'promotion happens last');
  // Re-publishing an existing build leaves it downloadable while files change.
  assert.match(workflow.slice(workflow.indexOf('Publish downloadable Windows release'), workflow.indexOf('Offer this build as a normal download')), /gh release edit "\$tag" --prerelease\b/);
});

test('the report lines are plain PowerShell that Windows PowerShell 5.1 can run', () => {
  // A report line that throws stops the whole download, and the owner only sees
  // "something went wrong". These are the two shapes that did exactly that.
  const reportLines = embedded.split(/\r?\n/).filter((line) => /Write-Report/.test(line) && !/^\s*#/.test(line));
  assert.ok(reportLines.length > 5, 'the report lines were found');
  for (const line of reportLines) {
    // "Write-Report "a" + 'b'" is not a call in PowerShell: it prints the result
    // of the sum and ignores the call. One string per line, or a variable.
    assert.doesNotMatch(line, /Write-Report\s+"[^"]*"\s*\+/, `string concatenation in a report line: ${line.trim().slice(0, 80)}`);
  }
  // Measure-Object cannot read a property of a hashtable: the size is summed by
  // hand, one item at a time.
  assert.doesNotMatch(embedded, /Measure-Object -Property MinSize/, 'hashtables are not measurable that way');
  assert.match(embedded, /ForEach-Object \{ \[double\]\$_\.MinSize \}/, 'the sizes are summed one by one');
  // And a report line can never take the download down with it.
  const sizeBlock = embedded.slice(embedded.lastIndexOf('try {', embedded.indexOf('$planned =')), embedded.indexOf('$planned =') + 400);
  assert.match(sizeBlock, /try \{/, 'the size line is guarded');
  assert.match(sizeBlock, /catch \{/, 'with a fallback');
});

test('the Windows check proves a second double-click is quick', () => {
  // The size comparison is only worth having if it is exercised on a real
  // Windows machine with a real 103 MB setup. The workflow runs the downloader
  // twice: the second run has to keep the file and say so.
  const workflow = read('.github/workflows/windows.yml');
  assert.match(workflow, /second double-click: \$seconds seconds/, 'the run is timed');
  assert.match(workflow, /already here, complete/, 'the report must say the build was already there');
  assert.match(workflow, /the setup file was written again/, 'and the file must not be rewritten');
  assert.match(workflow, /\$seconds -gt 25/, 'and it must be quick');
});
