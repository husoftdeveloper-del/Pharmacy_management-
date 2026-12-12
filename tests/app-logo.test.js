'use strict';
/* "de sara 1 bal input jor ka che da icon pe khom change kole sham che za pake
   khapala logo add kole sham" — beside Programme name there should be one more
   input, so the owner can put his own picture in the corner of the window
   instead of the original cross mark.

   The picture is stored in the settings table beside the name (so a backup
   carries it), it is checked by the same rule as the receipt logo, and it shows
   up in the sidebar and on the sign-in screen the moment it is chosen. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function shop(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-applogo-'));
  const db = openDatabase(directory);
  const service = new PharmacyService(db);
  service.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Kabul Care Pharmacy' });
  const admin = service.get('SELECT * FROM users WHERE id=1');
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  return { service, admin };
}

test('the programme picture is kept with the settings, so a backup carries it', (t) => {
  const { service, admin } = shop(t);
  assert.equal(service.preferences(admin).app_logo, undefined, 'nothing chosen yet');
  service.settings(admin, { app_logo: PNG });
  assert.equal(service.preferences(admin).app_logo, PNG);
  assert.equal(service.get("SELECT value FROM settings WHERE key='app_logo'").value, PNG);
  // The sign-in screen is told before anyone signs in, beside the name.
  assert.equal(service.bootstrap().appLogo, PNG);
  // The name is still its own field: saving a picture never touches it.
  assert.notEqual(service.bootstrap().appName, PNG);
  service.settings(admin, { app_logo: '' });
  assert.equal(service.bootstrap().appLogo, '', 'removing clears the mark');
});

test('nothing but a real picture can be used as the mark', (t) => {
  const { service, admin } = shop(t);
  for (const bad of ['javascript:alert(1)', 'data:image/svg+xml;base64,AAAA', 'C:\\logo.png', 'hello', 'data:image/png;base64,%%%']) {
    assert.throws(() => service.settings(admin, { app_logo: bad }), /logo/i, `${bad} is refused`);
  }
  const huge = `data:image/png;base64,${Buffer.alloc(300000).toString('base64')}`;
  assert.throws(() => service.settings(admin, { app_logo: huge }), /too large/i, 'a huge picture is refused');
});

test('the Pharmacy tab offers the picture beside the programme name', () => {
  const settings = read('src/pages/settings.js');
  for (const id of ['app-logo-box', 'app-logo-file', 'app-logo-choose', 'app-logo-remove']) {
    assert.ok(settings.includes(`id="${id}"`), `${id} is on the Pharmacy tab`);
  }
  // It sits directly after the name field, in the same card.
  const flat = settings.replace(/\s+/g, ' ');
  assert.ok(flat.indexOf("field('app_name'") < flat.indexOf('app-logo-field'), 'the picture follows the name');
  assert.match(settings, /accept="image\/png,image\/jpeg,image\/webp"/);
  // The same reader as the receipt logo shrinks the file before it is sent.
  assert.match(settings, /const data=await readLogo\(file\);/);
  assert.match(settings, /saveSettings\(\{app_logo:data\}\)/);
  assert.match(settings, /saveSettings\(\{app_logo:''\}\)/, 'and it can be removed');
});

test('the corner of the window draws the picture, and the fallback mark otherwise', () => {
  const app = read('src/scripts/app.js');
  const flat = app.replace(/\s+/g, ' ');
  assert.match(flat, /function appLogo\(\)\{const value=String\(state\.preferences\?\.app_logo\|\|''\);return \/\^data:image/);
  assert.match(flat, /function brandMark\(\)\{ return appLogo\(\)\?`<img src="\$\{e\(appLogo\(\)\)\}" alt="">`:icon\('plus',28\); \}/);
  assert.match(flat, /class="brand-mark\$\{appLogo\(\)\?' has-logo':''\}"/, 'the box changes shape for a picture');
  assert.match(flat, /window\.addEventListener\('app-logo-changed'/, 'a chosen picture shows at once');
  assert.match(flat, /if\(info\.appLogo!==undefined\)state\.preferences\.appLogo=info\.appLogo;/, 'the sign-in screen is told too');
  const css = read('src/styles/base.css');
  assert.match(css, /\.brand-mark\.has-logo\{background:#fff;overflow:hidden;padding:0\}/);
  assert.match(css, /\.brand-mark img\{width:100%;height:100%;object-fit:contain;display:block\}/, 'the picture is drawn whole, never stretched');
  const i18n = read('src/scripts/i18n.js');
  for (const key of ['appLogo', 'appLogoHint', 'appLogoChoose', 'appLogoRemove']) {
    assert.equal((i18n.match(new RegExp(`\\b${key}:`, 'g')) || []).length, 3, `${key} in all three languages`);
  }
});
