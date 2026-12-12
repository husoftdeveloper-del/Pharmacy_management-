'use strict';
/* "Da pharmacy logo add kole sham che agha logo beya pa bill khom print kege
   yara" — the owner wants to put his pharmacy's logo on the programme once and
   see it on every printed bill.

   These tests pin the three things that matter: the settings row accepts a
   picture and nothing else, the printed bill puts that picture above the
   pharmacy name, and the settings page offers the input that chooses it. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');
const { receiptHTML } = require('../database/pdf.js');

const root = path.resolve(__dirname, '..');
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function shop(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-logo-'));
  const db = openDatabase(directory);
  const service = new PharmacyService(db);
  service.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Kabul Care Pharmacy' });
  const admin = service.get('SELECT * FROM users WHERE id=1');
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  return { service, admin };
}

test('the logo is stored with the pharmacy details, so a backup carries it', (t) => {
  const { service, admin } = shop(t);
  service.settings(admin, { receipt_logo: PNG });
  assert.equal(service.preferences(admin).receipt_logo, PNG, 'the picture is kept as it was given');
  // A database backup copies the settings table, so the logo travels with the
  // data; no second folder has to be copied by hand.
  const row = service.get("SELECT value FROM settings WHERE key='receipt_logo'");
  assert.equal(row.value, PNG);
});

test('the bill prints the logo above the pharmacy name', (t) => {
  const { service, admin } = shop(t);
  service.settings(admin, { receipt_logo: PNG, address: 'Kabul', phone: '0700000000' });
  const preferences = service.preferences(admin);
  const bill = receiptHTML({ invoice_no: '1001', items: [{ name: 'Paracetamol', quantity: 1, price: 10 }], total: 10 }, preferences);
  const head = bill.slice(bill.indexOf('class="rhead"'), bill.indexOf('</header>'));
  assert.ok(head.indexOf('<img src="data:image/png') < head.indexOf('Kabul Care Pharmacy'), 'the picture comes first');
  assert.match(head, /<img src="data:image\/png;base64,[A-Za-z0-9+/=]+" alt="">/);
  // Every copy of the bill carries it, not only the first page.
  const two = receiptHTML({ items: [], total: 0 }, { ...preferences, receipt_copies: '2' });
  assert.equal((two.match(/<img src="data:image\/png/g) || []).length, 2, 'one picture on each of the two copies');
});

test('a pharmacy without a logo prints exactly as before', (t) => {
  const { service, admin } = shop(t);
  const bill = receiptHTML({ items: [], total: 0 }, service.preferences(admin));
  assert.ok(!bill.includes('<img'), 'no empty picture element is left behind');
  assert.match(bill, /Kabul Care Pharmacy/, 'the name is still the first thing at the top');
});

test('nothing but a real picture can be stored, and it can be removed', (t) => {
  const { service, admin } = shop(t);
  for (const bad of ['javascript:alert(1)', 'data:image/svg+xml;base64,AAAA', 'C:\\logo.png', 'hello', 'data:image/png;base64,%%%']) {
    assert.throws(() => service.settings(admin, { receipt_logo: bad }), /logo/i, `${bad} is refused`);
  }
  const huge = `data:image/png;base64,${Buffer.alloc(300000).toString('base64')}`;
  assert.throws(() => service.settings(admin, { receipt_logo: huge }), /too large/i, 'a huge picture is refused');
  // A hand-edited settings row must not reach the printed page either.
  service.settings(admin, { receipt_logo: PNG });
  assert.ok(!receiptHTML({ items: [], total: 0 }, { receipt_logo: 'javascript:alert(1)' }).includes('<img'), 'the renderer checks again');
  service.settings(admin, { receipt_logo: '' });
  assert.equal(service.preferences(admin).receipt_logo, undefined, 'remove deletes the row');
});

test('the settings page offers the picture input, and the preview shows it', () => {
  const settings = fs.readFileSync(path.join(root, 'src/pages/settings.js'), 'utf8');
  for (const id of ['receipt-logo-box', 'receipt-logo-file', 'receipt-logo-choose', 'receipt-logo-remove']) {
    assert.ok(settings.includes(`id="${id}"`), `${id} is on the receipt tab`);
  }
  assert.match(settings, /accept="image\/png,image\/jpeg,image\/webp"/, 'only picture files can be picked');
  assert.match(settings, /receipt_logo:data/, 'the picture is saved through the settings channel');
  assert.match(settings, /p\.receipt_logo\?`<img class="rlogo"/, 'the live preview prints it too');
  // The picture is shrunk before it is sent, so a phone photo is not refused.
  assert.match(settings, /Math\.min\(1,600\/Math\.max\(/, 'large pictures are scaled down first');
  const i18n = fs.readFileSync(path.join(root, 'src/scripts/i18n.js'), 'utf8');
  for (const key of ['receiptLogo', 'receiptLogoChoose', 'receiptLogoRemove', 'receiptLogoNone', 'receiptLogoHint', 'receiptLogoType', 'receiptLogoSize']) {
    assert.equal((i18n.match(new RegExp(`\\b${key}:`, 'g')) || []).length, 3, `${key} is in all three languages`);
  }
});
