'use strict';
/* "de footer ke rata dase 1 line shan jor ka" — the owner wants one slim line
   along the bottom of the window: who built the programme and the phone number
   at the left end, and the session, the language, the offline promise, the date
   and the computer clock at the right end.

   The line belongs to the window (the shell), not to one page, so it is drawn
   once with the shell and shows the same thing on every screen. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const app = read('src/scripts/app.js');
const flat = app.replace(/\s+/g, ' ');
const css = read('src/styles/base.css');

test('one line at the bottom of the window carries the developers and their phone', () => {
  assert.match(flat, /const STATUS_DEVELOPERS='Hafiz Ullah, Muslim Yar'/);
  assert.match(flat, /const STATUS_PHONE='\+93772693122'/);
  // The line is part of the shell, so it is under the page on every screen.
  assert.match(flat, /<main class="content" id="page-content"><\/main>\$\{statusBarHTML\(\)\}/);
  const bar = flat.slice(flat.indexOf('function statusBarHTML()'));
  assert.match(bar, /class="status-bar"/, 'the strip itself');
  assert.match(bar, /class="status-made"/, 'the left end');
  assert.match(bar, /class="status-items"/, 'the right end');
  assert.match(bar, /<b>\$\{e\(STATUS_DEVELOPERS\)\}<\/b>/, 'the names are printed');
  // A phone number is tappable on a machine with a calling app, and readable
  // everywhere else.
  assert.match(bar, /<a href="tel:\$\{e\(STATUS_PHONE\)\}">\$\{e\(STATUS_PHONE\)\}<\/a>/);
});

test('the right end shows the session, the language, offline, the day and the clock', () => {
  const bar = flat.slice(flat.indexOf('function statusBarHTML()'), flat.indexOf('window.addEventListener(\'session-expired\''));
  for (const icon of ['shield', 'globe', 'check', 'calendar', 'clock']) {
    assert.ok(bar.includes(`icon('${icon}',13)`), `the ${icon} mark is on the line`);
  }
  assert.match(bar, /\$\{e\(state\.user\?\.name\|\|''\)\}/, 'who is signed in');
  assert.match(bar, /id="status-date"/, 'the day');
  assert.match(bar, /id="status-clock"/, 'the clock');
  assert.match(flat, /const statusClock=\(\)=>\{const now=new Date\(\);return `\$\{statusPad\(now\.getHours\(\)\)\}:\$\{statusPad\(now\.getMinutes\(\)\)\}:\$\{statusPad\(now\.getSeconds\(\)\)\}`;\}/, 'hours:minutes:seconds');
  assert.match(flat, /new Intl\.DateTimeFormat\(getLanguage\(\),\s*\{month:'short',day:'numeric',year:'numeric'\}\)/, 'the day follows the chosen language');
});

test('the clock ticks on its own and stops when the window is closed', () => {
  assert.match(flat, /function startStatusClock\(\)\{ stopStatusClock\(\); statusTimer=setInterval\(/, 'one timer, started with the shell');
  assert.match(flat, /\},1000\);/, 'once a second');
  assert.match(flat, /if\(!day\|\|!clock\)\{stopStatusClock\(\);return;\}/, 'the timer ends when the line is gone');
  assert.match(flat, /async function authScreen\(setup=false,suggestedPharmacy='',licenceMessage=''\)\{ state\.user=null;state\.permissions=\[\];stopStatusClock\(\);/, 'signing out stops it');
  // Starting the shell twice must not leave two clocks running.
  assert.match(flat, /function stopStatusClock\(\)\{clearInterval\(statusTimer\);statusTimer=null;\}/);
});

test('the line looks like the picture: slim, edge to edge, left to right', () => {
  assert.match(css, /\.status-bar\{display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap;padding:8px 34px;border-top:1px solid var\(--border\);background:var\(--surface\);color:var\(--muted\);font-size:11px/, 'a slim strip with the page below it');
  assert.match(css, /\.status-bar\{[^}]*position:sticky;bottom:0/, 'it stays at the bottom of the window');
  // 34px is the padding of the page content, so the two edges line up.
  assert.match(css, /\.content\{padding:30px 34px 36px/, 'the strip starts where the page starts');
  assert.match(css, /\.status-made\{display:flex;align-items:center;gap:7px;min-width:0\}/);
  assert.match(css, /\.status-items\{display:flex;align-items:center;gap:14px;margin-inline-start:auto/, 'the right end is pushed to the right');
  assert.match(css, /\.status-made b\{color:var\(--text\);font-weight:600\}/, 'the names stand out from the label');
  assert.match(css, /#status-clock span\{font-variant-numeric:tabular-nums/, 'the clock does not jump as the digits change');
  // The old dashboard-only line is gone: one line, not two.
  assert.ok(!read('src/pages/dashboard.js').includes('app-footer'), 'the dashboard keeps no second footer');
  assert.ok(!css.includes('.app-footer{'), 'and its rules are gone');
});

test('the words on the line exist in all three languages', () => {
  const i18n = read('src/scripts/i18n.js');
  assert.equal((i18n.match(/\bdeveloperLine:/g) || []).length, 3, 'developerLine in English, Pashto and Dari');
  assert.match(i18n, /developerLine:'Developed by'/);
  // The other labels are already translated.
  assert.equal((i18n.match(/\boffline:/g) || []).length, 3, 'offline-first in all three');
});
