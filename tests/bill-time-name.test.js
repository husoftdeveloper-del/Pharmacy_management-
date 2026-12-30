'use strict';
// Receipt clock assertions use UTC fixtures.
process.env.TZ = 'UTC';
/* "pade bill rata da bill pa 12 hours ke add kawa ao da Pharmacy name" and
   "za dalta name change kam che da Pharmaca MANAGEMENT SYSTEM — da name khom
   warsara change kege" — the printed bill shows the time on a 12-hour clock,
   and the pharmacy name typed in Settings is printed on the bill, and is the
   name written in the sidebar and on the sign-in screen.

   The bill already reads preferences.pharmacy_name; these tests pin the 12-hour
   time, the name on the paper, and the programme name the owner can rename. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');
const { receiptHTML } = require('../database/pdf.js');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function shop(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-bill12-'));
  const db = openDatabase(directory);
  const service = new PharmacyService(db);
  service.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Kabul Care Pharmacy' });
  const admin = service.get('SELECT * FROM users WHERE id=1');
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  return { service, admin };
}

const billTime = date => /<span>Time:<\/span><b>([^<]*)</.exec(receiptHTML({ date, items: [], total: 0 }, {}))[1];

test('the bill prints the time on a 12-hour clock', () => {
  assert.equal(billTime('2026-12-12 13:10:00'), '01:10 PM', 'after noon');
  assert.equal(billTime('2026-12-12 09:41:00'), '09:41 AM', 'before noon');
  assert.equal(billTime('2026-12-12 11:59:00'), '11:59 AM', 'the last minute of the morning');
  assert.equal(billTime('2026-12-12 12:00:00'), '12:00 PM', 'noon is 12 PM, not 00 PM');
  assert.equal(billTime('2026-12-12 00:05:00'), '12:05 AM', 'midnight is 12 AM, not 00 AM');
  assert.equal(billTime('2026-12-12 00:00:00'), '12:00 AM');
  // The date keeps the same day as before: only the clock changed.
  const bill = receiptHTML({ date: '2026-12-12 13:10:00', items: [], total: 0 }, {});
  assert.ok(bill.includes('2026-12-12'), 'the day is unchanged');
  assert.match(read('database/pdf.js').replace(/\s+/g, ' '), /const twelveHour=value=>\{/, 'one small helper does it');
});

test('the pharmacy name typed in Settings is the name printed on the bill', (t) => {
  const { service, admin } = shop(t);
  service.settings(admin, { pharmacy_name: 'Kabul Care Pharmacy' });
  const first = receiptHTML({ items: [], total: 0 }, service.preferences(admin));
  assert.match(first, /<strong>Kabul Care Pharmacy<\/strong>/, 'the chosen name heads the bill');
  service.settings(admin, { pharmacy_name: 'Ibne Sina Pharmacy' });
  const renamed = receiptHTML({ items: [], total: 0 }, service.preferences(admin));
  assert.match(renamed, /<strong>Ibne Sina Pharmacy<\/strong>/, 'a new name heads the next bill');
  assert.ok(!renamed.includes('Kabul Care Pharmacy'), 'the old name is not left behind');
  // A long name wraps on the narrow paper instead of running off the edge.
  assert.match(read('database/pdf.js').replace(/\s+/g, ' '), /\.rhead strong\{overflow-wrap:anywhere;word-break:break-word;hyphens:auto\}/);
});

test('the programme name can be changed, and the sidebar and sign-in screen follow it', (t) => {
  const { service, admin } = shop(t);
  // Nothing chosen: the original two-line name is shown.
  assert.equal(service.preferences(admin).app_name, undefined);
  service.settings(admin, { app_name: 'Muslim Yar Pharmacy System' });
  assert.equal(service.preferences(admin).app_name, 'Muslim Yar Pharmacy System');
  assert.equal(service.bootstrap().appName, 'Muslim Yar Pharmacy System', 'the sign-in screen is told before anyone signs in');
  service.settings(admin, { app_name: '' });
  assert.equal(service.bootstrap().appName, '', 'and an empty name falls back to the original');
  const app = read('src/scripts/app.js').replace(/\s+/g, ' ');
  assert.match(app, /const DEFAULT_APP_NAME='Pharmaca'/);
  assert.match(app, /function appName\(\)\{const chosen=String\(state\.preferences\?\.app_name\|\|''\)\.trim\(\);return chosen\|\|DEFAULT_APP_NAME;\}/, 'the chosen name, else Pharmaca');
  assert.match(app, /<div class="brand-name">\$\{e\(name\)\}/, 'the brand prints it');
  assert.match(app, /app-name-changed/, 'and a save redraws the sidebar at once');
  const settings = read('src/pages/settings.js');
  assert.match(settings, /field\('app_name',p\.app_name,\{label:'appName'/, 'the Pharmacy tab has the field');
  const i18n = read('src/scripts/i18n.js');
  for (const key of ['appName', 'appNameHint']) {
    assert.equal((i18n.match(new RegExp(`\\b${key}:`, 'g')) || []).length, 3, `${key} in all three languages`);
  }
});
