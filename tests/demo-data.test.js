'use strict';
// "There is sample data in my medicines - I want it removed before I work with
// the database for the client." A pharmacy that starts with somebody else's
// Panadol is not ready for real work, and the owner's own rows must survive.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-demo-'));
  const db = openDatabase(directory);
  const s = new PharmacyService(db);
  const setup = s.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Kabul Care Pharmacy' });
  const admin = s.get('SELECT * FROM users WHERE id=?', setup.user.id);
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  return { s, admin, db };
}

test('a brand-new pharmacy starts with no sample medicines, customers or sales', (t) => {
  const { s, admin } = fixture(t);
  for (const table of ['medicines','batches','customers','suppliers','sales','sale_items','purchases','expenses','staff']) {
    assert.equal(s.get(`SELECT COUNT(*) AS n FROM ${table}`).n, 0, `${table} is empty on the first day`);
  }
  // Only the rows the program needs to work at all: the chart of accounts and
  // the one default stock location.
  assert.equal(s.get('SELECT COUNT(*) AS n FROM accounts').n, 16);
  assert.equal(s.get('SELECT COUNT(*) AS n FROM locations').n, 1);
  assert.equal(s.demoData(admin).marked, 0, 'nothing is marked as a sample');
});

test('the sample list names only rows the demonstration wrote, and removes exactly those', (t) => {
  const { s, admin, db } = fixture(t);
  // The owner's own stock, entered by hand.
  s.saveEntity(admin, 'medicines', { name: 'Panadol 500mg', sku: 'OWN-1', unit: 'tablet', price: 20, cost: 12, reorder_level: 5, active: 1 });
  s.saveEntity(admin, 'categories', { name: 'Painkillers', active: 1 });
  // The samples an older demonstration build left behind.
  const sample = s.saveEntity(admin, 'medicines', { name: 'Paracetamol 500mg', sku: 'PAR-500', unit: 'tablet', price: 12, cost: 7, reorder_level: 20, active: 1 });
  const sampleBatch = Number(s.run("INSERT INTO batches(medicine_id,batch_no,expiry,quantity,cost,location_id) VALUES (?,?,?,?,?,1)", sample.id, 'P-2401', '2030-01-01', 400, 7).lastInsertRowid);
  const customer = s.saveEntity(admin, 'customers', { name: 'Ahmad Karimi', active: 1 });
  db.prepare('INSERT INTO demo_rows(table_name,row_id) VALUES (?,?)').run('medicines', sample.id);
  db.prepare('INSERT INTO demo_rows(table_name,row_id) VALUES (?,?)').run('batches', sampleBatch);
  db.prepare('INSERT INTO demo_rows(table_name,row_id) VALUES (?,?)').run('customers', customer.id);

  assert.equal(s.demoData(admin).marked, 3);
  const result = s.removeDemoData(admin);
  assert.equal(result.total, 3, 'three sample rows removed');
  assert.deepEqual(result.removed, { batches: 1, medicines: 1, customers: 1 });
  // The owner's own rows are all still there - that is the whole promise.
  assert.equal(s.get('SELECT COUNT(*) AS n FROM medicines').n, 1);
  assert.equal(s.get("SELECT name FROM medicines").name, 'Panadol 500mg');
  assert.equal(s.get('SELECT COUNT(*) AS n FROM categories').n, 1);
  assert.equal(s.demoData(admin).marked, 0, 'and the list is empty afterwards');
});

test('a sale that used a sample medicine goes with it, and the shop still balances', (t) => {
  const { s, admin, db } = fixture(t);
  s.register(admin, 'open', { opening: 0 });
  const sample = s.saveEntity(admin, 'medicines', { name: 'Sample A', sku: 'SMP-1', unit: 'tablet', price: 10, cost: 5, reorder_level: 0, active: 1 });
  const supplier = s.saveEntity(admin, 'suppliers', { name: 'Sample Supplies', active: 1 }).id;
  s.receivePurchase(admin, { supplierId: supplier, invoiceNo: 'PUR-1', paymentMethod: 'credit', paid: 0, items: [{ medicineId: sample.id, locationId: 1, batchNo: 'B1', expiry: '2030-12-31', quantity: 10, cost: 5, price: 10 }] });
  const sale = s.sale(admin, { items: [{ medicineId: sample.id, quantity: 2 }], paymentMethod: 'cash', accountId: 1 });
  const ids = {
    medicines: [sample.id],
    suppliers: [supplier],
    sales: [sale.id],
    sale_items: s.all('SELECT id FROM sale_items WHERE sale_id=?', sale.id).map((row) => row.id),
    purchases: s.all('SELECT id FROM purchases').map((row) => row.id),
    purchase_items: s.all('SELECT id FROM purchase_items').map((row) => row.id),
    batches: s.all('SELECT id FROM batches').map((row) => row.id),
    stock_movements: s.all('SELECT id FROM stock_movements').map((row) => row.id),
    journals: s.all('SELECT id FROM journals').map((row) => row.id),
    journal_lines: s.all('SELECT id FROM journal_lines').map((row) => row.id),
  };
  const mark = db.prepare('INSERT INTO demo_rows(table_name,row_id) VALUES (?,?)');
  for (const [table, rows] of Object.entries(ids)) for (const id of rows) mark.run(table, id);
  const result = s.removeDemoData(admin);
  assert.ok(result.total > 0);
  for (const table of ['medicines','suppliers','sales','sale_items','purchases','purchase_items','batches','stock_movements','journals','journal_lines']) {
    assert.equal(s.get(`SELECT COUNT(*) AS n FROM ${table}`).n, 0, `${table} is empty again`);
  }
  // Every foreign key still resolves: the delete order was right.
  assert.equal(s.db.prepare('PRAGMA foreign_key_check').all().length, 0, 'the database is consistent');
});

test('only an administrator may remove records, and only while signed in', (t) => {
  const { s, admin } = fixture(t);
  const cashierId = s.saveUser(admin, { username: 'counter', name: 'Counter', password: 'CounterPass1', role: 'cashier', active: 1, permissions: {} }).id;
  const cashier = s.get('SELECT * FROM users WHERE id=?', cashierId);
  assert.throws(() => s.removeDemoData(cashier), /permission/i);
  assert.throws(() => s.removeDemoData(null), /sign in/i);
  assert.throws(() => s.demoData(cashier), /permission/i, 'the count is an administrator look too');
});

test('the copy taken before a removal is a real backup of the shop', (t) => {
  // main.js takes the copy; this proves the same call the rest of the app uses
  // can write one, so the promise in the dialog is not empty words.
  const { backupDatabase } = require('../database/database');
  const { s, admin } = fixture(t);
  s.saveEntity(admin, 'medicines', { name: 'Panadol 500mg', sku: 'OWN-1', unit: 'tablet', price: 20, cost: 12, reorder_level: 5, active: 1 });
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-demo-copy-'));
  const target = path.join(directory, 'before-removal.sqlite');
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return backupDatabase(s.db, target).then(() => {
    assert.ok(fs.existsSync(target), 'the copy is on disk');
    const { DatabaseSync } = require('node:sqlite');
    const copy = new DatabaseSync(target, { readOnly: true });
    assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM medicines').get().n, 1);
    copy.close();
  });
});

test('the demonstration lives in the manual capture only, marked so it can be wiped', () => {
  const capture = fs.readFileSync(path.join(root, 'scripts/capture-manual.js'), 'utf8');
  const service = fs.readFileSync(path.join(root, 'database/service.js'), 'utf8');
  const settings = fs.readFileSync(path.join(root, 'src/pages/settings.js'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  // Sample data is made only while the manual's screenshots are taken...
  assert.match(capture, /const DEMO = /, 'the capture script still needs pictures');
  assert.match(capture, /markDemoRows/, 'and marks what it made');
  assert.match(capture, /INSERT OR IGNORE INTO demo_rows/, 'in the same table the app reads');
  // ...and never by the application itself.
  assert.doesNotMatch(service, /Paracetamol 500mg|Ahmad Karimi|Kabul Health Supplies/, 'no sample rows in the service');
  assert.match(service, /removeDemoData\(user\)/, 'the removal is a service call');
  assert.match(service, /DELETE FROM \$\{table\} WHERE id=\?/, 'it deletes by the id it was given, never by a guess');
  // The owner gets a button, and the shell copies the database first.
  assert.match(settings, /remove-demo/, 'the Data tab carries the button');
  assert.match(settings, /api\('removeDemoData'\)/, 'and calls it');
  assert.match(main, /c==='removeDemoData'/, 'the shell routes it');
  const backupBefore = main.indexOf("await autoBackup.run(db,config.folder,'manual'", main.indexOf("c==='removeDemoData'"));
  const removal = main.indexOf('service.removeDemoData(user)', main.indexOf("c==='removeDemoData'"));
  assert.ok(backupBefore > 0 && backupBefore < removal, 'the copy is written before anything is deleted');
});
