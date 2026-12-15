'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/scripts/app.js'), 'utf8');
const icons = fs.readFileSync(path.join(root, 'src/components/ui.js'), 'utf8');
const i18n = fs.readFileSync(path.join(root, 'src/scripts/i18n.js'), 'utf8');
const styles = fs.readFileSync(path.join(root, 'src/styles/pages.css'), 'utf8');
const authStyles = fs.readFileSync(path.join(root, 'src/styles/auth.css'), 'utf8');
const baseStyles = fs.readFileSync(path.join(root, 'src/styles/base.css'), 'utf8');

test('the sign-in password has a dedicated accessible eye button', () => {
  assert.match(app, /class="auth-password-toggle" type="button" data-password-toggle/);
  assert.match(app, /aria-pressed="false"/);
  assert.match(app, /passwordToggle\?\.addEventListener\('click'/);
  assert.match(app, /passwordInput\.type=reveal\?'text':'password'/);
  assert.match(app, /passwordToggle\.setAttribute\('aria-label',t\(reveal\?'hidePassword':'showPassword'\)\)/);
  assert.match(icons, /eye:'M2 12/);
  assert.match(icons, /eyeOff:'M3 3/);
});

test('the login view has a concise form heading and a polished, login-only workspace illustration', () => {
  assert.match(app, /data-i18n="\$\{setup\?'setup':'login'\}"/);
  assert.match(app, /class="auth-dashboard-preview"/);
  assert.match(authStyles, /\.auth-dashboard-preview\{/);
  assert.match(authStyles, /\.auth-form-wrap\{[\s\S]*?border-radius:21px/);
  assert.match(baseStyles, /\.\/auth\.css/);
});

test('show and hide labels exist in all supported languages', () => {
  for (const key of ['showPassword','hidePassword']) {
    assert.equal((i18n.match(new RegExp(`${key}:'`, 'g')) || []).length, 3, `${key} is translated in English, Pashto and Dari`);
  }
});

test('the reveal control is styled, responsive, and does not replace submit behavior', () => {
  assert.match(styles, /\.auth-password-toggle\{[\s\S]*?position:absolute/);
  assert.match(styles, /@media\(max-width:760px\)\{\.auth-screen\{grid-template-columns:1fr/);
  assert.match(app, /form\.querySelector\('\[type=submit\]'\)/, 'form submission disables the submit button, not the eye');
});
