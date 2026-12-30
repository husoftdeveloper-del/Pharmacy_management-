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

test('one line at the bottom of the window carries the developers and their contact', () => {
  assert.match(flat, /const STATUS_DEVELOPERS='Hafiz Ullah, Muslim Yar'/);
  assert.match(flat, /const STATUS_CONTACTS=\[\['Developer-Contact','\+93772693122'\]\]/);
  assert.doesNotMatch(flat, /Institute-Contact|\+93782626294/);
  // The line is part of the shell, so it is under the page on every screen.
  assert.match(flat, /<main class="content" id="page-content"><\/main>\$\{statusBarHTML\(\)\}/);
  const bar = flat.slice(flat.indexOf('function statusBarHTML()'));
  assert.match(bar, /class="status-bar"/, 'the strip itself');
  assert.match(bar, /class="status-made"/, 'the left end');
  assert.match(bar, /class="status-items"/, 'the right end');
  assert.match(bar, /<b>\$\{e\(STATUS_DEVELOPERS\)\}<\/b>/, 'the names are printed');
  // The number is labelled and tappable on a machine with a calling app,
  // and readable everywhere else.
  assert.match(bar, /STATUS_CONTACTS\.map\(\(\[label,phone\]\)=>/, 'each number is drawn from the list');
  assert.match(bar, /<span>\$\{e\(label\)\}<\/span><a href="tel:\$\{e\(phone\)\}">\$\{e\(phone\)\}<\/a>/, 'label, then the number');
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

test('the line looks like the picture: slimmer, coloured, edge to edge', () => {
  // Slimmer than the first strip (10px words, 5px padding), and coloured: a soft
  // teal wash that follows the theme.
  assert.match(css, /\.status-bar\{[^}]*font-size:10px;line-height:1\.2/, 'a slimmer strip');
  assert.match(css, /background:linear-gradient\(90deg,var\(--primary-soft\),var\(--surface2\) 38%,var\(--surface2\)\)/, 'a soft colour wash');
  assert.match(css, /\.status-made a\{color:var\(--primary\)/, 'the numbers are coloured');
  // It begins where the page begins — clear of the 248px sidebar — and runs to
  // the right edge of the window, so it never sits under the menu.
  assert.match(css, /\.status-bar\{position:fixed;inset-inline-start:248px;inset-inline-end:0;bottom:0/, 'it starts beside the sidebar');
  assert.match(css, /\.status-bar\{position:fixed;inset-inline-start:248px[^}]*padding:5px 34px/, 'and lines up with the page padding');
  // Each breakpoint moves the start with the sidebar and the page padding.
  assert.match(css, /@media\(max-width:1200px\)\{\.status-bar\{inset-inline-start:220px;padding:5px 24px/, 'the 220px sidebar');
  assert.match(css, /@media\(max-width:950px\)\{\.status-bar\{inset-inline-start:0\}\}/, 'the menu is hidden, so the strip takes the whole width');
  assert.match(css, /@media\(min-width:1600px\)\{\.status-bar\{padding-inline:48px\}\}/, 'the wide layout');
  assert.match(css, /\.app-shell\{display:grid;grid-template-columns:248px minmax\(0,1fr\);min-height:100vh;padding-bottom:26px\}/, 'the window leaves its height free');
  assert.match(css, /\.status-made\{display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap\}/);
  assert.match(css, /\.status-items\{display:flex;align-items:center;gap:12px;margin-inline-start:auto/, 'the right end is pushed to the right');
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
