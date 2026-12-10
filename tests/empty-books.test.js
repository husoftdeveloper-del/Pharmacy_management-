'use strict';
/* "There is data in the app; I want to remove it completely and hand the empty
   database to the client." These tests hold that promise: every row of the books
   goes, children before parents, the program keeps working, and the shop's own
   settings, users and chart of accounts are never touched. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase, backupDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');

function shop(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-empty-'));
  const db = openDatabase(directory);
  const s = new PharmacyService(db);
  const setup = s.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Kabul Care Pharmacy' });
  const admin = s.get('SELECT * FROM users WHERE id=?', setup.user.id);
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  return { s, admin, db };
}

// A day of real work: stock, a supplier, a sale, an expense, an employee.
function tradingDay(s, admin) {
  s.register(admin, 'open', { opening: 500 });
  const medicine = s.saveEntity(admin, 'medicines', { name: 'Paracetamol 500mg', sku: 'PAR-500', unit: 'tablet', price: 12, cost: 7, reorder_level: 20, active: 1 });
  s.saveEntity(admin, 'categories', { name: 'Painkillers', active: 1 });
  const supplier = s.saveEntity(admin, 'suppliers', { name: 'Kabul Health Supplies', active: 1 }).id;
  s.receivePurchase(admin, { supplierId: supplier, invoiceNo: 'PUR-1001', paymentMethod: 'credit', paid: 0, items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'P-2401', expiry: '2030-05-01', quantity: 100, cost: 7, price: 12 }] });
  s.saveEntity(admin, 'customers', { name: 'Ahmad Karimi', active: 1 });
  s.sale(admin, { items: [{ medicineId: medicine.id, quantity: 4 }], paymentMethod: 'cash', accountId: 1 });
  s.expense(admin, { category: 'Rent', description: 'Shop rent', amount: 1200, method: 'cash', accountId: 1 });
  s.saveEntity(admin, 'staff', { name: 'Bilal Sadiqi', position: 'Shop assistant', salary: 900, hired_on: '2026-01-01', active: 1 });
  return medicine;
}

const BOOK_TABLES = ['medicines','batches','stock_movements','categories','manufacturers','suppliers','customers','sales','sale_items','purchases','purchase_items','payments','expenses','journals','journal_lines','cash_sessions','cash_movements','staff','salaries','advances','offers','transfers','adjustments','stock_counts','stock_count_items','patients','prescriptions'];

test('a brand-new pharmacy starts with no sample medicines, customers or sales', (t) => {
  const { s } = shop(t);
  for (const table of ['medicines','batches','customers','suppliers','sales','sale_items','purchases','expenses','staff']) {
    assert.equal(s.get(`SELECT COUNT(*) AS n FROM ${table}`).n, 0, `${table} is empty on the first day`);
  }
  // Only what the program needs to run: the chart of accounts, one stock location.
  assert.equal(s.get('SELECT COUNT(*) AS n FROM accounts').n, 16);
  assert.equal(s.get('SELECT COUNT(*) AS n FROM locations').n, 1);
});

test('the counts the card shows are the rows that are really there', (t) => {
  const { s, admin } = shop(t);
  const medicine = tradingDay(s, admin);
  const counts = s.bookCounts(admin);
  assert.ok(counts.medicines >= 4, 'the medicine, its batch, its movements and the category are counted');
  assert.ok(counts.sales >= 2, 'the sale and its line are counted');
  assert.ok(counts.purchases >= 2, 'the purchase and its line are counted');
  assert.ok(counts.money >= 3, 'expense, journals and lines are counted');
  assert.equal(counts.staff, 1, 'the employee is counted');
  assert.ok(medicine.id);
});

test('emptying the books leaves no row behind anywhere, and no broken link', (t) => {
  const { s, admin, db } = shop(t);
  tradingDay(s, admin);
  const result = s.emptyBooks(admin);
  assert.ok(result.total > 0, 'something was removed');
  for (const table of BOOK_TABLES) {
    assert.equal(s.get(`SELECT COUNT(*) AS n FROM ${table}`).n, 0, `${table} is empty`);
  }
  // Nothing points at a row that is gone - the delete order was right.
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0, 'the database is consistent');
  // The program itself is untouched: sign in, settings, accounts, the location.
  assert.equal(s.get('SELECT COUNT(*) AS n FROM users').n, 1, 'the account still exists');
  assert.equal(s.get('SELECT COUNT(*) AS n FROM accounts').n, 16);
  assert.equal(s.get('SELECT COUNT(*) AS n FROM locations').n, 1, 'the stock location is a shelf, not a record');
  assert.equal(s.setting('pharmacy_name'), 'Kabul Care Pharmacy');
  // And a shop with no books can trade again straight away.
  const medicine = s.saveEntity(admin, 'medicines', { name: 'After the clean start 500mg', sku: 'NEW-1', unit: 'tablet', price: 20, cost: 12, reorder_level: 5, active: 1 });
  assert.ok(medicine.id > 0, 'a new medicine can be saved');
  const counts = s.bookCounts(admin);
  assert.equal(counts.medicines, 1, 'and the card counts it');
});

test('emptying is written in the activity log, so it is never a silent act', (t) => {
  const { s, admin } = shop(t);
  tradingDay(s, admin);
  s.emptyBooks(admin);
  const entry = s.get("SELECT * FROM audit_logs WHERE action='empty_books' ORDER BY id DESC LIMIT 1");
  assert.ok(entry, 'the act is recorded');
  assert.equal(entry.username, 'admin');
  assert.match(entry.details, /medicines/, 'with what was cleared');
});

test('only an administrator may empty the books', (t) => {
  const { s, admin } = shop(t);
  const cashierId = s.saveUser(admin, { username: 'counter', name: 'Counter', password: 'CounterPass1', role: 'cashier', active: 1, permissions: {} }).id;
  const cashier = s.get('SELECT * FROM users WHERE id=?', cashierId);
  assert.throws(() => s.emptyBooks(cashier), /permission/i);
  assert.throws(() => s.emptyBooks(null), /sign in/i);
  assert.throws(() => s.bookCounts(cashier), /permission/i);
});

test('the copy taken before emptying is a real, complete backup', async (t) => {
  const { s, admin } = shop(t);
  tradingDay(s, admin);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-empty-copy-'));
  const target = path.join(directory, 'before-empty.sqlite');
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  // The shell takes the copy first (main.js), then the books go.
  await backupDatabase(s.db, target);
  s.emptyBooks(admin);
  const { DatabaseSync } = require('node:sqlite');
  const copy = new DatabaseSync(target, { readOnly: true });
  try {
    assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM medicines').get().n, 1, 'the copy still has the medicine');
    assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM sales').get().n, 1, 'and the sale');
  } finally { copy.close(); }
  assert.equal(s.get('SELECT COUNT(*) AS n FROM medicines').n, 0, 'while the live database is clean');
});

test('the screen and the shell are wired: counts, a button, a backup first, one export', () => {
  const settings = fs.readFileSync(path.join(root, 'src/pages/settings.js'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const service = fs.readFileSync(path.join(root, 'database/service.js'), 'utf8');
  // The application never writes sample rows of its own.
  assert.doesNotMatch(service, /Paracetamol 500mg|Ahmad Karimi|Kabul Health Supplies/, 'no sample rows in the service');
  // The Data tab carries the button, its live counts and the export.
  assert.match(settings, /id="empty-books"/, 'the button is there');
  assert.match(settings, /api\('emptyBooks'\)/, 'and calls the shell');
  assert.match(settings, /api\('bookCounts'\)/, 'with a live count');
  assert.match(settings, /id="export-db"/, 'the client copy has its own button');
  assert.match(settings, /api\('exportDatabase'\)/, 'and its own channel');
  // Both are in the allow-list, which is the second gate.
  assert.match(preload, /'bookCounts'/);
  assert.match(preload, /'emptyBooks'/);
  assert.match(preload, /'exportDatabase'/);
  // The shell writes the copy before anything is deleted, in that order.
  const at = main.indexOf("c==='emptyBooks'");
  const backup = main.indexOf("autoBackup.run(db,config.folder,'manual'", at);
  const removal = main.indexOf('service.emptyBooks(user)', at);
  assert.ok(at > 0 && backup > at && removal > backup, 'backup, then removal');
  assert.match(main, /c==='exportDatabase'/, 'the export is routed');
  assert.match(main, /backupDatabase\(db,target\)/, 'and checked before it is handed over');
  // Deleting every row is by table, in the order the schema asks for.
  assert.match(service, /emptyOrder\(\)/);
  assert.match(service, /PRAGMA foreign_key_list/);
});
