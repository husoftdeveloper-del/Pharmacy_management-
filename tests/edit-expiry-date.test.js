'use strict';
/* "za pade action ke yae edit kam che expirey date warta change kam ao daslta
   beya na change kege" — the expiry date was typed wrong on the New Medicine
   screen, and the edit form had no way to correct it: it could only add more
   stock. The expiry on the catalogue row belongs to a batch, so this test guards
   the small correction path added for it.

   What must hold: the date can be corrected, the catalogue row follows at once,
   the change is audited, a duplicate batch number is refused, and the stock
   quantity cannot be edited this way — the shelf and the stock movements still
   have to agree. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const daysFromToday = days => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const openingExpiry = daysFromToday(90);
const correctedExpiry = daysFromToday(730);
const secondBatchExpiry = daysFromToday(120);

function shop(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-batch-'));
  const db = openDatabase(directory);
  const service = new PharmacyService(db);
  service.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Kabul Care Pharmacy' });
  const admin = service.get('SELECT * FROM users WHERE id=1');
  const medicine = service.saveMedicine(admin, {
    name: 'Jelew', unit: 'piece', cost: 90, price: 110, reorder_level: 1,
    opening_stock: { quantity: 4, expiry: openingExpiry, cost: 90 }
  });
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  return { service, admin, medicine };
}

const rowExpiry = (service, admin, medicineId) =>
  service.medicineBook(admin).rows.find(row => row.id === medicineId).expiry;

test('a batch written in wrong can be corrected, and the catalogue follows', (t) => {
  const { service, admin, medicine } = shop(t);
  const list = service.batches(admin, medicine.id);
  assert.equal(list.batches.length, 1, 'the opening batch is listed');
  assert.equal(list.batches[0].batch_no, 'OPEN-1');
  assert.equal(list.nearest, 'OPEN-1', 'the form opens on the batch the row shows');
  assert.equal(rowExpiry(service, admin, medicine.id), openingExpiry);

  const batch = list.batches[0];
  service.updateBatch(admin, { id: batch.id, expiry: correctedExpiry, batch_no: 'B-77', location_id: 1 });

  assert.equal(rowExpiry(service, admin, medicine.id), correctedExpiry, 'the medicines page shows the corrected date');
  const after = service.batches(admin, medicine.id).batches[0];
  assert.equal(after.expiry, correctedExpiry);
  assert.equal(after.batch_no, 'B-77');
  assert.equal(Number(after.quantity), 4, 'the quantity is untouched');
  const audit = service.get("SELECT * FROM audit_logs WHERE action='update_batch' ORDER BY id DESC LIMIT 1");
  assert.ok(audit, 'the correction is in the audit log');
  assert.ok(String(audit.details).includes(openingExpiry), 'with the date it replaced');
});

test('only what was written wrong changes, and nonsense is refused', (t) => {
  const { service, admin, medicine } = shop(t);
  const batch = service.batches(admin, medicine.id).batches[0];

  // A duplicate of another batch of the same medicine is refused.
  service.addStock(admin, medicine.id, { quantity: 2, expiry: secondBatchExpiry, batch_no: 'B-2' });
  assert.throws(() => service.updateBatch(admin, { id: batch.id, expiry: correctedExpiry, batch_no: 'B-2', location_id: 1 }), /already exists/);
  // A half-typed date, a missing date and an unknown shelf are refused too.
  assert.throws(() => service.updateBatch(admin, { id: batch.id, expiry: '18-12-2026', location_id: 1 }), /date/i);
  assert.throws(() => service.updateBatch(admin, { id: batch.id, expiry: '', location_id: 1 }), /date/i);
  assert.throws(() => service.updateBatch(admin, { id: batch.id, expiry: correctedExpiry, location_id: 9999 }), /location/i);
  // The quantity is not part of the correction, whatever a caller sends.
  service.updateBatch(admin, { id: batch.id, expiry: correctedExpiry, batch_no: 'OPEN-1', location_id: 1, quantity: 999 });
  assert.equal(Number(service.batches(admin, medicine.id).batches.find(row => row.id === batch.id).quantity), 4, 'sending a quantity changes nothing');
});

test('a cashier without the inventory permission cannot correct a date', (t) => {
  const { service, admin, medicine } = shop(t);
  const cashier = service.saveUser(admin, {
    username: 'counter1', name: 'Counter', password: 'CounterPassword1', role: 'cashier', active: 1,
    permissions: Object.fromEntries(['dashboard', 'pos', 'sales', 'returns', 'customers', 'customerpayments', 'patients', 'prescriptions', 'barcodes'].map(key => [key, true]))
  });
  const user = service.get('SELECT * FROM users WHERE id=?', cashier.id);
  const batch = service.batches(admin, medicine.id).batches[0];
  assert.throws(() => service.updateBatch(user, { id: batch.id, expiry: correctedExpiry, location_id: 1 }), /permission/i);
});

test('the Medicines page offers the correction, and the main process routes it', () => {
  const page = read('src/pages/medicines.js');
  assert.match(page, /data-batch="\$\{row\.id\}"/, 'a calendar button sits on the row');
  assert.match(page, /canEditBatch=state\.permissions\.includes\('inventory'\)/, 'and only for a role that keeps stock');
  assert.match(page, /openBatchForm\(/, 'and opens the batch dialog');
  const form = read('src/components/medicine-form.js');
  assert.match(form, /export async function openBatchForm/, 'the dialog exists');
  assert.match(form, /api\('medicineBatches',\{medicineId\}\)/, 'it reads the real batches first');
  assert.match(form, /api\('updateBatch',payload\)/, 'and saves the correction');
  assert.ok(!/name="quantity"/.test(form.slice(form.indexOf('openBatchForm'))), 'the dialog has no quantity field');
  const main = read('main.js');
  assert.match(main, /if\(c==='medicineBatches'\)return service\.batches\(user,p\.medicineId\);/, 'the channel is routed');
  assert.match(main, /if\(c==='updateBatch'\)return service\.updateBatch\(user,p\);/, 'the save is routed');
  const preload = read('preload.js');
  for (const channel of ['medicineBatches', 'updateBatch']) {
    assert.ok(preload.includes(`'${channel}'`), `${channel} is allowed through the preload`);
  }
  // Everything the dialog says exists in all three languages.
  const i18n = read('src/scripts/i18n.js');
  for (const key of ['editBatch', 'editBatchHint', 'noBatches']) {
    assert.equal((i18n.match(new RegExp(`\\b${key}:`, 'g')) || []).length, 3, `${key} is in English, Pashto and Dari`);
  }
});
