'use strict';
/* "dalta rata 1 box jor ka che Developer Contact — Contact_Number
   +93772693122, Email hafizislamian17@gmail.com" — the License tab of Settings
   must carry one box with the developer's own number and email, so the owner can
   call or write for support or a new Serial key without hunting for them. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const settings = read('src/pages/settings.js');
const i18n = read('src/scripts/i18n.js');
const css = read('src/styles/settings.css');

const NUMBER = '+93772693122';
const EMAIL = 'hafizislamian17@gmail.com';

test('the License tab of Settings shows the developer once, clearly', () => {
  // The box is painted with the licence card, so it is one tab, one screen.
  const license = settings.slice(settings.indexOf('const paintLicense'));
  assert.match(license, /settings-developer/, 'the developer box is in the License tab');
  assert.equal(settings.split('settings-developer').length - 1, 1, 'one section, not scattered through the tab');
  assert.ok(license.includes("developerContact"), 'it is titled Developer Contact');
  // The number and the email live in one constant, and each row reads it.
  assert.match(settings, /const DEVELOPER=\{[^}]*number:'\+93772693122'[^}]*email:'hafizislamian17@gmail\.com'/);
  assert.match(license, /developerNumber[\s\S]{0,300}DEVELOPER\.number/, 'the number is beside its label');
  assert.match(license, /developerEmail[\s\S]{0,300}DEVELOPER\.email/, 'the email is beside its label');
});

test('the number and the email are exactly what the owner wrote, and can be used at once', () => {
  assert.equal(settings.includes(NUMBER), true, 'the contact number is written as given');
  assert.equal(settings.includes(EMAIL), true, 'the email is written as given');
  // A phone number and an address are always left-to-right, in every language.
  assert.match(settings, new RegExp(`href="tel:\\$\\{e\\(DEVELOPER\\.number\\)\\}" dir="ltr"`));
  assert.match(settings, new RegExp(`href="mailto:\\$\\{e\\(DEVELOPER\\.email\\)\\}" dir="ltr"`));
  // One click copies either one, so it can be pasted into a message.
  assert.match(settings, /developer-copy/);
  assert.match(settings, /navigator\.clipboard\.writeText/);
});

test('the developer box speaks all three languages', () => {
  for (const key of ['developerContact', 'developerNumber', 'developerEmail', 'developerBoxHint', 'copied']) {
    const hits = i18n.split(`${key}:'`).length - 1;
    assert.ok(hits >= 3, `${key} is translated in en, ps and fa-AF`);
  }
  assert.match(css, /\.developer-row\{/);
  assert.match(css, /\.developer-copy\{/);
  // The box belongs to the tab, so the email is written once, beside its label.
  assert.equal(settings.split(EMAIL).length - 1, 1, 'the email is written once');
});

test('the box does not disturb the licence facts above it', () => {
  const license = settings.slice(settings.indexOf('const paintLicense'));
  // The licence card keeps its facts, its countdown and its build line; the
  // developer box is a second card after it, so nothing above it moves.
  const grid = license.indexOf('license-grid');
  const build = license.indexOf('app-build-info');
  const developer = license.indexOf('settings-developer');
  assert.ok(grid >= 0 && build >= 0 && developer >= 0, 'all three are present');
  assert.ok(grid < build, 'the licence facts stay on top of the card');
  assert.ok(build < developer, 'the developer box follows the licence card');
  // The developer card is a second section, so it cannot swallow the first one.
  assert.equal(license.split('<section class="card settings-card settings-developer">').length - 1, 1);
});
