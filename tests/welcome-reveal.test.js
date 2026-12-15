'use strict';
/* The "look inside" strip that used to sit under the sign-in form is gone.

   The owner looked at his own sign-in screen and asked for it to be removed. It
   was an addition from an earlier request, so removing it takes nothing away
   from the application: the form, the language buttons, the Forgot password and
   Renew key links, and the privacy line all stay exactly where they were.

   These tests now pin the removal, so the strip cannot creep back, and pin what
   must still be true of the sign-in screen and of the picture it used. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/scripts/app.js'), 'utf8');
const base = fs.readFileSync(path.join(root, 'src/styles/base.css'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/styles/welcome.css'), 'utf8');

test('the sign-in screen no longer carries the look-inside strip', () => {
  assert.ok(!app.includes('aboutReveal'), 'the function and its call are both gone');
  assert.ok(!app.includes('welcome-reveal'), 'no markup of the strip is produced');
  assert.ok(!app.includes('revealOnScroll'), 'and the scroll trigger went with it');
  assert.ok(!app.includes('welcome-shot'), 'no picture of the dashboard on the sign-in screen');
});

test('what was on the sign-in screen before the strip is still there', () => {
  // The form, its two buttons and the way back in are untouched.
  for (const id of ['auth-form', 'auth-forgot', 'renew-open', 'modal-root']) {
    assert.ok(app.includes(id), `${id} is still part of the sign-in screen`);
  }
  assert.ok(app.includes('class="auth-privacy"'), 'the privacy line stays');
  assert.ok(app.includes('languageButtons()'), 'the language buttons stay');
  // The privacy line stays inside the right-hand sign-in card and the panel closes normally.
  assert.match(app, /class="auth-privacy"[\s\S]{0,300}<\/section>\s*<\/main>/);
});

test('the picture stays in the application for the places that use it', () => {
  assert.ok(fs.existsSync(path.join(root, 'src/assets/dashboard.png')), 'the dashboard picture still ships');
  // The stylesheet is still imported before the rules that extend it, so nothing
  // else that uses it changes look.
  assert.ok(base.startsWith("@import url('./welcome.css');"), 'the stylesheet is imported before the rules it extends');
});

test('the PDF keeps the dashboard picture, and the guide keeps every screen', () => {
  // Two different products, on purpose: the printed guide shows the dashboard
  // once, the HTML guide shows all 22 screens. Both come from manual/build.js.
  const { build, pages } = require('../manual/build.js');
  const pdf = build({ language: 'ps', shots: false });
  const html = build();
  assert.equal((pdf.match(/<img /g) || []).length, 1, 'the PDF has exactly one picture');
  assert.match(pdf, /alt="The dashboard"/, 'and it is the dashboard');
  assert.equal((html.match(/<img /g) || []).length, pages.length, 'the HTML guide still shows every screen');
});
