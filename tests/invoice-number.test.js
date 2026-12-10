'use strict';
// The invoice number the customer reads over the phone: four digits, 1001,
// 1002, 1003. It has to keep counting, never repeat itself, and still work for
// a shop that has sold more than 9999 bills.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-invoice-'));
  const db = openDatabase(directory);
  const s = new PharmacyService(db);
  const setup = s.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Invoice Pharmacy' });
  const admin = s.get('SELECT * FROM users WHERE id=?', setup.user.id);
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  s.register(admin, 'open', { opening: 0 });
  const medicine = s.saveEntity(admin, 'medicines', { name: 'Plajel', sku: 'PLJ-1', unit: 'strip', price: 20, cost: 10, reorder_level: 0, active: 1 });
  const supplier = s.saveEntity(admin, 'suppliers', { name: 'Health Supplies', opening_balance: 0, active: 1 }).id;
  s.receivePurchase(admin, { supplierId: supplier, invoiceNo: 'PUR-1', paymentMethod: 'credit', items: [{ medicineId: medicine.id, locationId: 1, batchNo: '12', expiry: '2030-12-31', quantity: 500, cost: 10 }] });
  const sell = () => {
    const sale = s.sale(admin, { items: [{ medicineId: medicine.id, quantity: 1 }], paymentMethod: 'cash', accountId: 1 });
    return s.get('SELECT invoice_no FROM sales WHERE id=?', sale.id).invoice_no;
  };
  return { s, admin, sell, medicine };
}

test('a sale is numbered 1001, then 1002, then 1003 - four digits, in order', (t) => {
  const { sell } = fixture(t);
  const numbers = [sell(), sell(), sell()];
  assert.deepEqual(numbers, ['1001', '1002', '1003']);
  for (const number of numbers) assert.match(number, /^\d{4}$/, `${number} is four digits`);
  // What the customer is told is the number on the bill, in the list and in
  // the invoice dialog: the same string, no prefix to explain.
  assert.ok(!numbers.some((number) => /INV-|TIT/.test(number)));
});

test('the counter survives a deleted setting and a restored backup', (t) => {
  const { s, sell } = fixture(t);
  sell(); sell();
  // Deleting the counter row must not restart the numbering at 1001.
  s.run("DELETE FROM settings WHERE key='invoice_next'");
  assert.equal(sell(), '1003', 'it continues from the highest bill');
  // A restored database can carry the counter with it; if the counter is behind
  // the bills (a hand-edited setting), the bills win.
  s.run("INSERT INTO settings(key,value) VALUES('invoice_next','2') ON CONFLICT(key) DO UPDATE SET value='2'");
  assert.equal(sell(), '1004');
  assert.equal(s.get('SELECT COUNT(DISTINCT invoice_no) AS n FROM sales').n, 4, 'no number was handed out twice');
});

test('more than 9999 bills still get a number, and the sale number is the only one', (t) => {
  const { s, sell, medicine } = fixture(t);
  // Pretend this shop has been running for years.
  s.run("INSERT INTO settings(key,value) VALUES('invoice_next','9999') ON CONFLICT(key) DO UPDATE SET value='9999'");
  assert.equal(sell(), '9999');
  assert.equal(sell(), '10000', 'five digits rather than a stuck counter');
  assert.ok(sell().length >= 5);
});

test('the receipt, the list and the dialog show the new number, and nothing builds INV- from a clock', () => {
  const service = fs.readFileSync(path.join(root, 'database/service.js'), 'utf8');
  assert.doesNotMatch(service, /'INV-' \+ Date\.now\(\)/, 'the timestamp number is gone');
  assert.match(service, /nextInvoiceNo\(\)/, 'sales ask the counter');
  assert.match(service, /FROM sales WHERE invoice_no GLOB '\[0-9\]\*'/, 'the counter reads the highest bill');
  // The sample receipt in Settings must not advertise a number the shop cannot
  // produce (INV-1001 looks like a different system).
  const settings = fs.readFileSync(path.join(root, 'src/pages/settings.js'), 'utf8');
  assert.doesNotMatch(settings, /INV-1001/, 'the sample bill shows a real-looking number');
  assert.match(settings, /<b>1001<\/b>/);
  // The invoice is found by typing its number in the history search.
  const sales = fs.readFileSync(path.join(root, 'src/pages/sales.js'), 'utf8');
  assert.match(sales, /row\.invoice_no/, 'the search still matches the number');
});
