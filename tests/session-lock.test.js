'use strict';
/* "za che kala de application na bar shan no mata we che this session is
   expired" — the owner leaves the window for a while and comes back to a
   password prompt, and wants to choose how long that takes.

   The window is locked by the main process (main.js) after a number of quiet
   minutes. That number used to be fixed at 15; it is now a setting the owner
   changes on the Appearance tab, and the sign-in screen says plainly that the
   window was locked rather than the program breaking. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function shop(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-lock-'));
  const db = openDatabase(directory);
  const service = new PharmacyService(db);
  service.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Kabul Care Pharmacy' });
  const admin = service.get('SELECT * FROM users WHERE id=1');
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  return { service, admin };
}

test('the owner chooses how long the window may sit quiet, and it is kept', (t) => {
  const { service, admin } = shop(t);
  // Nothing chosen yet: the shop default of 15 minutes is what the window uses.
  assert.equal(service.preferences(admin).session_minutes, undefined);
  service.settings(admin, { session_minutes: 45 });
  assert.equal(service.preferences(admin).session_minutes, '45');
  // It lives in the settings table, so a backup carries it to a new computer.
  assert.equal(service.get("SELECT value FROM settings WHERE key='session_minutes'").value, '45');
  // Anything outside one minute to eight hours is refused, and a word is not a number.
  for (const bad of [0, -5, 481, 'soon']) {
    assert.throws(() => service.settings(admin, { session_minutes: bad }), /session/i, `${bad} is refused`);
  }
  service.settings(admin, { session_minutes: 1 });
  assert.equal(service.preferences(admin).session_minutes, '1');
  service.settings(admin, { session_minutes: 480 });
  assert.equal(service.preferences(admin).session_minutes, '480');
});

test('main.js reads that number, falls back to 15 minutes, and never trusts it blindly', () => {
  const main = read('main.js');
  assert.match(main, /const DEFAULT_LOCK_MINUTES = 15;/, 'the shop default');
  assert.match(main, /SELECT value FROM settings WHERE key='session_minutes'/, 'the chosen number is read from the settings row');
  assert.match(main, /if \(!Number\.isFinite\(minutes\) \|\| minutes < 1\) minutes = DEFAULT_LOCK_MINUTES;/, 'a broken value falls back');
  assert.match(main, /if \(minutes > 480\) minutes = 480;/, 'and is capped at eight hours');
  assert.match(main, /return minutes \* 60;/, 'the lock is counted in seconds');
  assert.equal((main.match(/Date\.now\(\)\+lockSeconds\(\)\*1000/g) || []).length, 2, 'both the sign-in and every later request use it');
  assert.ok(!/Date\.now\(\)\+lockSeconds\*1000/.test(main), 'the fixed 15-minute constant is gone');
});

test('the appearance tab offers the minutes and saves them', () => {
  const settings = read('src/pages/settings.js');
  for (const id of ['session-minutes', 'session-save']) {
    assert.ok(settings.includes(`id="${id}"`), `${id} is on the page`);
  }
  assert.match(settings, /type="number" min="1" max="480"/, 'one to 480 minutes');
  assert.match(settings, /saveSettings\(\{session_minutes:minutes\}\)/, 'it is saved through the settings channel');
  // A typed 5000 or a blank is brought back into range before it is sent.
  assert.match(settings, /Math\.min\(480,Math\.max\(1,Math\.round\(Number\(field\.value\)\|\|15\)\)\)/);
});

test('the sign-in screen says the window was locked, and says nothing was lost', () => {
  const app = read('src/scripts/app.js');
  const flat = app.replace(/\s+/g, ' ');
  assert.match(flat, /window\.addEventListener\('session-expired',async\(\)=>\{ await authScreen\(false\);/, 'the lock brings the sign-in screen back');
  assert.match(flat, /note\.className='session-expired-note'/, 'with a note above the form');
  assert.match(flat, /note\.textContent=t\('sessionExpired'\)/, 'saying the session expired');
  assert.match(read('src/styles/base.css'), /\.session-expired-note\{/, 'the note has its own quiet styling');
  const i18n = read('src/scripts/i18n.js');
  assert.equal((i18n.match(/\bsessionExpired:/g) || []).length, 3, 'the sentence exists in English, Pashto and Dari');
});
