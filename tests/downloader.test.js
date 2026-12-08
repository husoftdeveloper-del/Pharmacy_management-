'use strict';
/* The one-click downloader for the owner's own computer.

   The owner asked how to get these builds onto his Desktop. The answer is a
   single file: installer/get-latest.bat. It must stand on its own — copied to
   the Desktop, double-clicked, and it fetches the two setup files beside itself
   — so these tests pin exactly that. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

const bat = read('installer/get-latest.bat');
const ps1 = read('installer/get-latest.ps1');
const pkg = JSON.parse(read('package.json'));
const generatorPkg = JSON.parse(read('TopInTech-LicenseGenerator/package.json'));
const versionFile = read('src/scripts/version.js');
const build = versionFile.match(/APP_BUILD='(build\.\d+)'/)[1];
const version = versionFile.match(/APP_VERSION='([^']+)'/)[1];

test('the .bat is one file that works on its own, on the Desktop', () => {
  // No helper is called by path: the PowerShell is inline, so the .bat can be
  // the only file in the folder.
  assert.doesNotMatch(bat, /-File\s+"?%~dp0get-latest\.ps1/i, 'the .bat must not need the .ps1 beside it');
  assert.match(bat, /powershell -NoProfile -ExecutionPolicy Bypass -Command/, 'the work is inline PowerShell');
  assert.match(bat, /%~dp0/, 'it downloads into its own folder, wherever that is');
  assert.match(bat, /-WithPortable/, 'the portable build is optional');
  assert.match(bat, /-KeepOld/, 'older copies can be kept in place');
  // Nothing is installed, and nothing outside the folder is touched.
  assert.doesNotMatch(bat, /\bmsiexec|Start-Process|\.exe"|reg add|schtasks/i, 'it must not install or start anything');
});

test('the names it writes are the newest build and generator, read from the repository', () => {
  // The fallbacks in the file match the code in this repository ...
  assert.ok(bat.includes(`'build.${build.replace('build.', '')}'`), 'the .bat knows the newest build');
  assert.ok(bat.includes(`$generatorVersion='${generatorPkg.version}'`), 'the .bat knows the generator version');
  // ... and both are re-read from src/scripts/version.js and the generator's
  // package.json when the script sits inside the repository.
  assert.match(bat, /src\/scripts\/version\.js/);
  assert.match(bat, /TopInTech-LicenseGenerator\/package\.json/);
  assert.ok(bat.includes(`Pharmacy-Setup-build$number.exe`));
  assert.ok(bat.includes(`Generator-Setup-$generatorVersion.exe`));
  // The exact release URLs the assets really have.
  assert.ok(bat.includes('releases/download'));
  assert.ok(bat.includes(`$base/v$pharmacyVersion-$buildLabel/Pharmacy-$pharmacyVersion-x64.exe`));
  assert.ok(bat.includes(`$base/generator-v$generatorVersion/Top-In-Tech-License-Generator-Setup-$generatorVersion.exe`));
  assert.equal(pkg.version, version, 'package.json and version.js agree');
});

test('older copies go to old\\ and nothing is deleted', () => {
  assert.match(bat, /'old'/, 'there is an old folder');
  assert.match(bat, /Move-Item/);
  assert.doesNotMatch(bat, /Remove-Item \$folder|Remove-Item \$old|Remove-Item -Recurse|del \//i, 'the folder is never emptied');
  // A half download is removed so it can never be mistaken for a setup.
  assert.match(bat, /Remove-Item \$target -Force -ErrorAction SilentlyContinue/);
  assert.match(bat, /10MB/, 'a tiny file is treated as a broken download');
});

test('the .ps1 tells the same story, and keeps its own switches', () => {
  assert.match(ps1, /\[switch\]\$WithPortable/);
  assert.match(ps1, /\[switch\]\$KeepOld/);
  assert.match(ps1, /Invoke-WebRequest/);
  assert.match(ps1, /10MB/);
  assert.doesNotMatch(ps1, /50MB/, 'a 45 MB build is not a broken download');
  // Both files name the same output names.
  for (const name of ['Pharmacy-Setup-build', 'Generator-Setup-']) {
    assert.ok(bat.includes(name) && ps1.includes(name), `${name} in both`);
  }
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
