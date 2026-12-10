'use strict';
// Sign-in screen motion: the "look inside" strip starts hidden and slides in
// (picture from the left, text from the right, one line after another) as soon
// as it is scrolled into view. These tests pin the three things that keep that
// promise: the markup, the CSS, and the trigger.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/scripts/app.js'), 'utf8');
const base = fs.readFileSync(path.join(root, 'src/styles/base.css'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/styles/welcome.css'), 'utf8');
const i18n = fs.readFileSync(path.join(root, 'src/scripts/i18n.js'), 'utf8');

const section = (app.match(/function aboutReveal\(\)\{[\s\S]*?\n\}/) || [''])[0];

test('the sign-in screen carries the reveal strip with a real, bundled picture', () => {
  assert.ok(section.includes('class="welcome-reveal"'), 'the section exists');
  // A picture on the left, the copy on the right, in that order.
  assert.ok(section.indexOf('<figure>') < section.indexOf('welcome-copy'), 'picture comes first');
  assert.match(section, /src="\.\.\/assets\/dashboard\.png"/, 'the picture is local, so it works offline');
  assert.ok(fs.existsSync(path.join(root, 'src/assets/dashboard.png')), 'the picture is shipped with the app');
  // Size hints stop the slide from shifting the layout while the file decodes.
  assert.match(section, /width="1440" height="900"/);
  // It is added at the end of the panel, so nothing that was already there moves.
  assert.match(app, /class="auth-privacy">[\s\S]{0,220}\$\{aboutReveal\(\)\}<\/div><\/section><\/main>/);
});

test('the picture starts left and the text starts right, each line with its own delay', () => {
  const shot = css.match(/\.welcome-reveal\.is-revealed \.welcome-shot\{animation:welcome-from-left/);
  assert.ok(shot, 'the picture slides in from the left');
  assert.ok(css.includes('from{opacity:0;transform:translate3d(-34px,0,0)'), 'left offset is negative');
  for (const line of ['h3', 'p']) {
    const rule = new RegExp(`\\.welcome-reveal\\.is-revealed \\.welcome-copy ${line}\\{animation:welcome-from-right`);
    assert.match(css, rule, `${line} slides in from the right`);
  }
  assert.ok(css.includes('from{opacity:0;transform:translate3d(28px,0,0)}'), 'right offset is positive');
  assert.match(css, /\.welcome-points li\{animation:welcome-from-right/);
  // Stagger: every line of copy has its own delay, growing down the list.
  const delays = [...css.matchAll(/\.welcome-points li:nth-child\(\d\)\{animation-delay:([\d.]+)s\}/g)].map(m => Number(m[1]));
  assert.equal(delays.length, 3, 'each of the three points has its own delay');
  assert.deepEqual([...delays].sort((a, b) => a - b), delays, 'the delays grow, so the lines follow each other');
  assert.ok(new Set(delays).size === 3, 'no two points share a delay');
});

test('the animation only runs once the strip is on screen, and never hides it for good', () => {
  assert.match(app, /revealOnScroll\(app\.querySelector\('\.welcome-reveal'\)\)/);
  const fn = app.match(/function revealOnScroll\(section\)\{[\s\S]*?\n\}/)[0];
  assert.match(fn, /IntersectionObserver/);
  assert.match(fn, /if\(!entry\.isIntersecting\)continue;/, 'it waits for the strip to be visible');
  assert.match(fn, /observer\.disconnect\(\)/, 'it stops observing after the first reveal');
  // Without IntersectionObserver, or with reduced motion, it shows immediately.
  assert.match(fn, /typeof IntersectionObserver!=='function'\)\{show\(\);return;\}/);
  assert.match(fn, /prefers-reduced-motion:reduce/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{[\s\S]*animation:none/);
});

test('the motion is smooth: transform only, ease-out curve, short durations', () => {
  assert.ok(!/transition:[^;}]*all/.test(css), 'no catch-all transitions');
  assert.ok(!/animation:[^;}]*linear/.test(css), 'no linear timing');
  const durations = [...css.matchAll(/animation:[a-z-]+ ([\d.]+)s/g)].map(m => Number(m[1]));
  assert.ok(durations.length >= 6, 'every animated item is timed');
  assert.ok(durations.every(d => d > 0 && d <= 1), `durations stay under a second: ${durations.join(', ')}`);
  const keyframes = [...css.matchAll(/@keyframes [a-z-]+\{[\s\S]*?\n\}/g)].map(m => m[0]);
  assert.equal(keyframes.length, 3, 'the left, right and rise keyframes exist');
  for (const block of keyframes) {
    const props = [...block.matchAll(/([a-z-]+)\s*:/g)].map(m => m[1]);
    assert.deepEqual([...new Set(props)].sort(), ['opacity', 'transform'], 'only transform/opacity animate');
  }
});

test('the strip stacks on narrow windows and follows the reading direction', () => {
  assert.match(css, /@media\(max-width:1180px\)\{[\s\S]*grid-template-columns:1fr/);
  assert.match(css, /@media\(max-width:1180px\)\{[\s\S]*animation-name:welcome-fade/, 'stacked layout rises instead of sliding sideways');
  // Physical translate3d would be backwards in RTL, so the hooks use logical sides.
  assert.match(css, /padding-inline-start:18px/);
  assert.match(css, /inset-inline-start:0/);
  assert.ok(base.startsWith("@import url('./welcome.css');"), 'the stylesheet is imported before the rules it extends');
});

test('the strip is translated in English, Pashto and Dari', () => {
  const keys = [...section.matchAll(/data-i18n="([a-zA-Z0-9]+)"/g)].map(m => m[1]);
  assert.ok(keys.length >= 7, 'every line of the strip comes from the dictionary');
  for (const key of keys) {
    const found = i18n.match(new RegExp(`${key}:'`, 'g')) || [];
    assert.equal(found.length, 3, `${key} must be translated in all three languages`);
  }
});

// ---- Renew Serial key is reachable at any time ----------------------------
// A pharmacy can work on a 10-day key and then buy a year: the button must not
// wait for the key to run out.
test('the Renew Serial key button is on the sign-in screen even before the key ends', () => {
  const entry = app.slice(app.indexOf('function renewEntry()'), app.indexOf('function showLicenceEnded'));
  assert.match(entry, /id="renew-open"/, 'it is the same button the expired notice uses');
  assert.match(entry, /onclick=\(\)=>openRenewForm\(\)/, 'it opens the same form');
  assert.match(entry, /auth-privacy/, 'it is placed next to the footer lines');
  assert.match(entry, /\.before\(entry\)/, 'it sits above them, so nothing below it moves');
  assert.match(app, /licenceNotice=setup\?null:renewPanel\(\);\s*\n\s*renewEntry\(\);/, 'it is drawn whenever the sign-in screen is (never during setup)');
  // The form it opens still asks for exactly two things.
  assert.match(app, /id="renew-form"[\s\S]{0,2200}name="pharmacy"[\s\S]{0,600}name="serial"/);
});

test('renewing early is not treated as a fault on the sign-in screen', () => {
  const status = app.slice(app.indexOf('async function licenceStatus'), app.indexOf('function openRenewForm'));
  assert.match(status, /if\(info&&info\.expired\)showLicenceEnded/, 'only a finished key raises the red notice');
  assert.doesNotMatch(status, /compact|pending/, 'a working key gets no notice at all');
  // The hint under the button is translated in every language.
  for (const key of ['renewSerialHint']) {
    assert.equal((i18n.match(new RegExp(`${key}:'`, 'g')) || []).length, 3, `${key} in all three languages`);
  }
  assert.match(css, /\.licence-entry\{[^}]*justify-content:center/, 'the button is centred like the footer it sits above');
  // One button on the screen: when the red notice with its own Renew button
  // appears, the quiet one steps aside.
  assert.match(app, /if\(licenceEntry\)licenceEntry\.hidden=true;/, 'the notice replaces the quiet button');
});
