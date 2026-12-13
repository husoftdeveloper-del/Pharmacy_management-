'use strict';
/* "za che kala de application na bar shan no mata we che this session is
   expired" — the owner leaves the window for a while, comes back, and is asked
   for the password again. That timer is now gone on purpose (request 41): a
   signed-in window stays open until the pharmacist signs out or closes the
   programme, so a bill half-typed at the counter is never cut off.

   Nothing else about signing in changes: the window still holds a token, the
   main process still checks it on every request, and a window that has been
   reloaded — or a session the main process no longer knows — still gets the
   ordinary "please sign in again" message. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('no idle timer exists behind a signed-in window', () => {
  const main = read('main.js');
  assert.ok(!/lockSeconds/.test(main), 'the idle timer is gone');
  assert.ok(!/DEFAULT_LOCK_MINUTES/.test(main), 'so is its fifteen-minute default');
  assert.ok(!/session\.expires/.test(main), 'a session carries no expiry time');
  assert.ok(!/Session expired after inactivity/.test(main), 'and can no longer expire on its own');
  // The token check itself is untouched: without it anyone could send requests.
  assert.match(main, /crypto\.timingSafeEqual\(Buffer\.from\(session\.token,'hex'\)/, 'the token is still compared');
  assert.match(main, /Your session has expired\. Please sign in again\./, 'an unknown session still says so');
});

test('signing in creates a session that only sign-out removes', () => {
  const main = read('main.js');
  assert.match(main, /sessions\.set\(event\.sender\.id,\{token,userId:user\.id\}\);/, 'the session is token and user, nothing timed');
  // Sign-out and a reloaded window still clear the session, so the two ways out
  // that a pharmacist actually wants keep working.
  assert.match(main, /sessions\.delete\(/, 'a session can still be dropped');
  assert.match(main, /if\s*\(!session\)return \{ok:false\};/, 'a reloaded dev window has to sign in again');
});

test('the appearance tab no longer offers a sign-out timer', () => {
  const settings = read('src/pages/settings.js');
  assert.ok(!settings.includes('session-minutes'), 'the minutes field is gone');
  assert.ok(!settings.includes('session-save'), 'and its save button');
  assert.ok(!/session_minutes/.test(settings), 'and nothing is saved under that key');
  // The rest of the Appearance tab is untouched.
  assert.match(settings, /data-language-choice=/, 'the language choice is still there');
  assert.match(settings, /data-theme-choice=/, 'and the theme choice');
});

test('no page, style or translation keeps a lock leftover', () => {
  for (const file of ['src/scripts/i18n.js', 'src/styles/base.css', 'src/styles/settings.css']) {
    const text = read(file);
    assert.ok(!/sessionLock|sessionExpired|session-lock-row|session-expired-note/.test(text), `${file} is clean`);
  }
  // The dictionaries are still whole: one word from each language still reads.
  const i18n = read('src/scripts/i18n.js');
  assert.equal((i18n.match(/\boverview:/g) || []).length, 3, 'three dictionaries');
  assert.equal((i18n.match(/registeredTo:/g) || []).length, 3, 'the licence line still translates');
});
