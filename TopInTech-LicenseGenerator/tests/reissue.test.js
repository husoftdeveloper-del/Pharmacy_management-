'use strict';
/* Editing the duration of a licence that was already sold.

   A serial is signed, so "changing the 1-month key into a 1-year one" cannot be
   done by editing the serial: the customer app verifies the signature and would
   reject it. The tool therefore signs a NEW serial for the new duration, keeps
   the old row as history, and the customer renews with the new install key on
   the app's sign-in screen. These tests prove that flow at the database level
   and that the window is wired to it. */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const store = require('../lib/database');
const serial = require('../lib/serial');
const setupkey = require('../lib/setupkey');
const keys = require('../lib/keys');

const root = path.join(__dirname, '..');

function fresh() {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'tit-reissue-'));
  const opened = store.openDatabase(folder);
  const keyFolder = path.join(folder, 'keys');
  keys.ensureKeyPair(keyFolder);
  const kid = keys.describe(keyFolder).keyId;
  return { folder, ...opened, keyFolder, kid };
}

// A row exactly as generate() writes it, so the test walks the same path.
function issue(ctx, plan = '1m', customer = 'Kabul Care Pharmacy', issuedAt = new Date('2026-01-10T09:00:00Z')) {
  const payload = serial.buildPayload({ product: 'Pharmacy Management', plan, licenseId: 'ABC123', kid: ctx.kid, issuedAt });
  const key = serial.signPayload(payload, keys.readPrivate(ctx.keyFolder));
  const id = store.insertLicense(ctx.db, {
    serial: key,
    product: payload.pr,
    plan: serial.PLANS[plan].key,
    issuedOn: payload.i,
    expiresOn: payload.x,
    keyId: ctx.kid,
    assignedTo: customer,
    status: 'assigned'
  });
  return { id, key, payload };
}

// What the main process does in its renewLicense channel, over the store.
function reissue(ctx, id, plan) {
  const allowed = store.canReissue(ctx.db, id);
  if (!allowed.allowed) throw new Error(allowed.reason);
  const row = allowed.row;
  // A fresh license id each time, exactly as main.js does, so two re-issues
  // never sign the identical payload.
  const record = serial.buildPayload({ product: row.product, plan, licenseId: crypto.randomBytes(5).toString('hex').toUpperCase(), kid: ctx.kid });
  const key = serial.signPayload(record, keys.readPrivate(ctx.keyFolder));
  const result = store.reissueLicense(ctx.db, id, {
    serial: key, product: row.product, plan: serial.PLANS[plan].key,
    issuedOn: record.i, expiresOn: record.x, keyId: ctx.kid
  });
  return { ...result, key, record };
}

test('a 1-month licence can be re-issued as a 1-year one, with the customer kept', () => {
  const ctx = fresh();
  const sold = issue(ctx, '1m');
  const result = reissue(ctx, sold.id, '1y');

  // The new row is a year long, for the same customer and product.
  assert.equal(result.license.assigned_to, 'Kabul Care Pharmacy');
  assert.equal(result.license.product, 'Pharmacy Management');
  assert.equal(result.license.plan, 'Y');
  const months = Math.round((Date.parse(result.record.x) - Date.parse(sold.payload.x)) / (30.4 * 86400000));
  assert.ok(months >= 10, 'the new serial really is about a year longer');

  // The old serial is kept, and says what replaced it.
  assert.equal(result.previous.status, 'used');
  assert.equal(result.previous.serial, sold.key, 'the old serial is not touched');
  const history = store.events(ctx.db, sold.id);
  assert.ok(history.some(event => event.action === 'replaced'), 'the old row records who replaced it');
  assert.ok(store.events(ctx.db, result.license.id).some(event => event.action === 'reissued' && /#\d+/.test(event.detail)), 'the new row records where it came from');
  // Both serials still verify with the owner's public key, at their own dates:
  // nothing was re-signed in place, so the old key keeps its meaning.
  const pub = keys.readPublic(ctx.keyFolder);
  assert.equal(serial.verifySerial(sold.key, pub, new Date('2026-01-15T09:00:00Z')).valid, true);
  assert.equal(serial.verifySerial(result.key, pub, new Date(`${result.record.i}T09:00:00Z`)).valid, true);
  assert.notEqual(sold.key, result.key);
});

test('the new install key carries the new duration, so the customer app accepts it', () => {
  const ctx = fresh();
  const sold = issue(ctx, '1m');
  const result = reissue(ctx, sold.id, '1y');
  const oldKey = setupkey.makeInstallKey(sold.key, sold.payload.x);
  const newKey = setupkey.makeInstallKey(result.key, result.record.x);
  assert.notEqual(newKey, oldKey);
  // The short key holds the last valid day: the app reads it and counts down.
  const parsed = setupkey.verifyInstallKey(newKey);
  assert.equal(parsed.valid, true);
  assert.ok(parsed.days > setupkey.verifyInstallKey(oldKey).days, 'the new key ends later than the old one');
});

test('a licence is re-issued once, so two different durations cannot both be sent', () => {
  const ctx = fresh();
  const sold = issue(ctx, '1m');
  assert.equal(store.canReissue(ctx.db, sold.id).allowed, true);
  reissue(ctx, sold.id, '1y');
  const again = store.canReissue(ctx.db, sold.id);
  assert.equal(again.allowed, false);
  assert.match(again.reason, /already re-issued/i);
  // A row that was itself a re-issue is not edited either: edit the original.
  const rows = store.listLicenses(ctx.db);
  const first = rows.find(row => row.id === sold.id);
  assert.equal(first.status, 'used');
  assert.throws(() => reissue(ctx, sold.id, '6m'), /already re-issued/i);
  // An unused licence can be re-issued too (sold by mistake with the wrong
  // duration), and so can one the customer already activated.
  const second = issue(ctx, '10d', '');
  assert.equal(store.canReissue(ctx.db, second.id).allowed, true);
  assert.equal(reissue(ctx, second.id, '1y').license.plan, 'Y');
});

test('the window offers Edit, the durations, and the new key to send', () => {
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const page = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/scripts/app.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src/styles/app.css'), 'utf8');

  // One named channel per direction, allowed in the bridge.
  assert.match(main, /renewLicense: payload => \{/);
  assert.match(main, /licenseForEdit: payload => \{/);
  assert.match(preload, /'renewLicense', 'licenseForEdit'/);
  assert.match(main, /store\.reissueLicense\(db, id, \{/);
  assert.match(main, /canReissue\(db, id\)/);
  // The Actions cell carries the Edit button, and dead rows say why.
  assert.match(app, /iconButton\('✎', 'Edit the duration of this license', \(\) => openEdit\(row\.id\)/);
  assert.match(app, /row\.canEdit === false \? 'disabled' : 'edit'/);
  assert.match(main, /canEdit: Boolean\(store\.canReissue\(db, row\.id\)\.allowed\)/);
  // The dialog: the current row, the duration select, and the new key.
  for (const id of ['edit-window', 'edit-plan', 'edit-confirm', 'edit-result', 'edit-new-install', 'edit-copy-install']) {
    assert.ok(page.includes(`id="${id}"`), `${id} is in the page`);
  }
  assert.match(page, /Renew Serial key/, 'the window tells the customer where to type it');
  assert.match(app, /call\('renewLicense', \{ id, plan \}\)/);
  assert.match(app, /toast\('License re-issued/);
  assert.match(css, /\.edit-result output\{/);
  // A licence for life is offered like any other duration.
  assert.match(main, /serial\.PLANS\)\.map\(\(\[id, plan\]\) => \(\{ id, label: plan\.label \}\)\)/);
});
