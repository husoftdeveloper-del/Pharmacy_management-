'use strict';
/* The customer guide: one HTML file, one picture per screen.

   The owner wants to send a single file to a customer so the whole program is
   clear. These tests keep that promise: one file, no internet, one block per
   page of the real application, and instructions that match the licence flow. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const { build, pages } = require('../manual/build.js');
const html = read('manual/pharmacy-management-guide.html');
const versionFile = read('src/scripts/version.js');
const build_ = versionFile.match(/APP_BUILD='([^']+)'/)[1];
const version = versionFile.match(/APP_VERSION='([^']+)'/)[1];
const generator = JSON.parse(read('TopInTech-LicenseGenerator/package.json')).version;

test('the guide is one file that opens with no internet connection', () => {
  // No external link, font, style or script may be needed: customers open it
  // from a USB stick or an e-mail attachment.
  assert.doesNotMatch(html, /<link[^>]+href="http/i);
  assert.doesNotMatch(html, /<script[^>]+src=/i);
  assert.doesNotMatch(html, /src="https?:/i);
  assert.match(html, /<style>/, 'the styling travels inside the file');
  assert.match(html, /<!DOCTYPE html>/i);
  // Every picture is embedded, never referenced by path.
  for (const match of html.matchAll(/<img[^>]+src="([^"]+)"/g)) assert.match(match[1], /^data:image\//);
});

test('it describes every page of the application, in the menu order', () => {
  // The page list comes from the application itself, not from a copy that can
  // fall behind: navigation.js is the single source of truth for the menu.
  const navigation = read('src/scripts/navigation.js');
  const menu = [...navigation.matchAll(/\['([a-z]+)','[a-z]+'\]/g)].map((m) => m[1]);
  assert.deepEqual(pages.map(([key]) => key), menu, 'the guide follows the real menu order');
  for (const [key] of pages) assert.match(html, new RegExp(`id="p-${key}"`), `${key} has its own block`);
  // Each block says what the page is for, in words a shopkeeper uses.
  for (const [, title, what] of pages) {
    assert.ok(html.includes(title), `${title} is in the guide`);
    assert.ok(what.length > 20, `${title} explains itself`);
  }
});

test('the setup steps match the real versions and the real key flow', () => {
  assert.match(html, new RegExp(`Generator-Setup-${generator.replace(/\./g, '\\.')}\\.exe`));
  assert.match(html, new RegExp(`Pharmacy-Setup-build${build_.replace('build.', '')}\\.exe`));
  assert.ok(html.includes(version), 'the version is printed');
  assert.ok(html.includes(build_), 'the build label is printed');
  assert.match(html, /Pharmacy Name/, 'the wizard asks for the pharmacy name');
  assert.match(html, /six-character serial key/, 'the wizard asks for the key');
  assert.match(html, /Renew Serial key/, 'a licence that ended is renewed from the sign-in screen');
  assert.match(html, /1 month/, 'the 1-month licence is mentioned');
  assert.match(html, /1 year/, 'and the 1-year licence');
});

test('a screenshot that was not captured says so instead of pretending', () => {
  // manual/build.js must show a labelled placeholder, never a broken image and
  // never a screenshot of a different page.
  const missing = /Screenshot not captured for this build/.test(html);
  const real = /data:image\//.test(html);
  assert.ok(missing || real, 'the guide says either the picture or why it is missing');
  const withShots = (html.match(/data:image\//g) || []).length;
  const placeholders = (html.match(/Screenshot not captured/g) || []).length;
  assert.equal(withShots + placeholders, pages.length, 'every page has a picture or a placeholder');
});

test('the guide is written with the same line endings on every machine', () => {
  // A Windows checkout rewrote every line and made the byte comparison fail in
  // CI, which hid the real question: is the guide current?
  assert.doesNotMatch(read('manual/build.js'), /writeFileSync\(out, build_\(\)\)/, 'the builder normalises the line endings');
  assert.match(read('manual/build.js'), /replace\(\/\\r\\n\/g, '\\n'\)/, 'the builder writes LF');
});

test('the guide is also offered as a printable PDF', () => {
  // Some customers print it or cannot open an .html attachment.
  const script = read('scripts/build-guide-pdf.js');
  assert.match(script, /printToPDF/, 'the PDF is produced from the same file');
  assert.match(script, /pageSize: 'A4'/);
  assert.match(script, /printBackground: true/, 'the colours are kept');
  const workflow = read('.github/workflows/manual.yml');
  assert.match(workflow, /npx electron scripts\/build-guide-pdf\.js/);
  assert.match(workflow, /Pharmacy-Guide-\$version-\$build\.pdf/, 'and attached to the release');
});

test('the guide is rebuilt with the application, not by hand', () => {
  // Changing a page without regenerating the guide would ship a stale picture.
  // The screenshots themselves are not in git (they are generated on Windows),
  // so byte equality is only checked where none are present.
  // Pictures are embedded as data URIs and the build date changes daily, so the
  // comparison is made on everything else: every word, every block, every id.
  const normalise = (text) => text
    .replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g, 'PICTURE')
    .replace(/<img src="PICTURE" alt="([^"]*)">/g, 'PICTURE:$1')
    .replace(/Guide built \d{4}-\d{2}-\d{2}/, 'Guide built DATE')
    .replace(/\d+ of \d+ screens with a real screenshot/, 'N of N screens');
  // A Windows checkout may convert the file to CRLF; the words are what matter.
  assert.equal(normalise(html).replace(/\r\n/g, '\n'), normalise(build()).replace(/\r\n/g, '\n'), 'the committed file is what manual/build.js produces');
  const workflow = read('.github/workflows/manual.yml');
  assert.match(workflow, /npx electron scripts\/capture-manual\.js/, 'CI takes the screenshots');
  assert.match(workflow, /node manual\/build\.js/, 'CI builds the guide');
  assert.match(workflow, /Pharmacy-Guide-\$version-\$build\.html/, 'the guide is attached to the release');
  // The application build must not rebuild the PDF: it would differ on every
  // run and fail the pipeline on a comparison.
  assert.match(read('.github/workflows/windows.yml'), /node --test tests\/manual\.test\.js/);
  assert.match(read('scripts/capture-manual.js'), /manual', 'screenshots'\)|'manual', 'screenshots'/, 'the capture writes into manual/screenshots');
});
