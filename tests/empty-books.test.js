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
const service = require('../database/service');
const { PharmacyService, issueResetTicket } = service;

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

/* A reset needs the ticket the shell makes once a backup has been written, so a
   page - or a stray call - can never empty the books on its own. These tests pass
   the same ticket the shell would, and one of them checks that leaving it out is
   refused. */
const reset = (s, admin, backup = '/tmp/pharmacy-backup.sqlite') =>
  s.emptyBooks({ ...admin, __resetTicket: issueResetTicket(backup) });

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
  const result = reset(s, admin);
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

test('the reset is the first entry of the new history, never a silent act', (t) => {
  const { s, admin } = shop(t);
  tradingDay(s, admin);
  assert.ok(s.get('SELECT COUNT(*) AS n FROM audit_logs').n > 1, 'the old history is there first');
  reset(s, admin);
  // The old history is gone - a client's database must not remember yesterday -
  // and the reset itself is the one line that explains the empty books.
  const rows = s.all('SELECT * FROM audit_logs');
  assert.equal(rows.length, 1, 'one line, the reset');
  assert.equal(rows[0].action, 'reset_data');
  assert.equal(rows[0].id, 1, 'and it is entry number one of the new start');
  assert.equal(rows[0].username, 'admin');
  assert.match(String(rows[0].details), /"rows"/, 'with how much was cleared');
});

test('only an administrator may empty the books', (t) => {
  const { s, admin } = shop(t);
  const cashierId = s.saveUser(admin, { username: 'counter', name: 'Counter', password: 'CounterPass1', role: 'cashier', active: 1, permissions: {} }).id;
  const cashier = s.get('SELECT * FROM users WHERE id=?', cashierId);
  assert.throws(() => reset(s, cashier), /permission/i);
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
  reset(s, admin);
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
  assert.match(settings, /api\('emptyBooks',/, 'and calls the shell');
  assert.match(settings, /api\('bookCounts'\)/, 'with a live count');
  assert.match(settings, /id="export-db"/, 'the client copy has its own button');
  assert.match(settings, /api\('exportDatabase'\)/, 'and its own channel');
  // Both are in the allow-list, which is the second gate.
  assert.match(preload, /'bookCounts'/);
  assert.match(preload, /'emptyBooks'/);
  assert.match(preload, /'exportDatabase'/);
  // The shell writes the copy before anything is deleted, in that order, and it
  // answers in two steps: the first writes the copy and reports its path, the
  // second removes the rows. The page shows that path before asking again.
  const at = main.indexOf("c==='emptyBooks'");
  const backup = main.indexOf("autoBackup.run(db,config.folder,'manual'", at);
  const firstAnswer = main.indexOf("step:'backup'", at);
  const removal = main.indexOf('service.emptyBooks({...user', at);
  assert.ok(at > 0 && backup > at && firstAnswer > backup && removal > firstAnswer, 'backup, then a ticket, then removal');
  assert.match(main, /issueResetTicket\(/, 'the ticket comes from the written copy');
  assert.match(main, /if\(!pending\|\|pending\.userId!==user\.id\|\|String\(pending\.path\)!==String\(p\.backup\)\|\|pending\.book!==book\)/, 'the second call has to name that copy and section, for the same administrator');
  assert.match(settings, /confirmResetBackup\(first\.backup\)/, 'the path is put in front of the customer first');
  assert.match(main, /c==='exportDatabase'/, 'the export is routed');
  assert.match(main, /backupDatabase\(db,target\)/, 'and checked before it is handed over');
  // Deleting every row is by table, in the order the schema asks for.
  assert.match(service, /emptyOrder\(selectedTables/);
  assert.match(service, /PRAGMA foreign_key_list/);
});

test('ids start again at 1, and rows that were kept are never renumbered', (t) => {
  const { s, admin } = shop(t);
  tradingDay(s, admin);
  // Burn a few ids so a plain delete would leave the next medicine at 3.
  s.saveEntity(admin, 'medicines', { name: 'Second 500mg', sku: 'SEC-2', unit: 'tablet', price: 9, cost: 4, reorder_level: 1, active: 1 });
  s.saveEntity(admin, 'customers', { name: 'Second customer', active: 1 });
  assert.ok(Number(s.get('SELECT MAX(id) AS n FROM medicines').n) >= 2, 'ids were used');
  const result = reset(s, admin);
  assert.ok(Array.isArray(result.sequences), 'the id counter was reset');
  // The first medicine of the new start is number 1, the first invoice number 1.
  const medicine = s.saveEntity(admin, 'medicines', { name: 'Fresh 500mg', sku: 'FR-1', unit: 'tablet', price: 12, cost: 7, reorder_level: 5, active: 1 });
  assert.equal(medicine.id, 1, 'the medicine ids begin again');
  s.register(admin, 'open', { opening: 100 });
  const supplier = s.saveEntity(admin, 'suppliers', { name: 'Fresh supplies', active: 1 }).id;
  s.receivePurchase(admin, { supplierId: supplier, invoiceNo: 'PUR-NEW', paymentMethod: 'credit', paid: 0, items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'F-1', expiry: '2031-01-01', quantity: 5, cost: 7, price: 12 }] });
  const sale = s.sale(admin, { items: [{ medicineId: medicine.id, quantity: 1 }], paymentMethod: 'cash', accountId: 1 });
  assert.ok(sale.id >= 1);
  assert.equal(s.get('SELECT MIN(id) AS n FROM sales').n, 1, 'the sale ids begin again');
  // What was kept keeps its own numbers: the administrator is still user 1, the
  // chart of accounts is exactly as it was.
  assert.equal(s.get('SELECT id FROM users').id, 1, 'the administrator was not renumbered');
  assert.equal(s.get('SELECT COUNT(*) AS n FROM accounts').n, 16);
});

test('the activity log is write-once again after the reset', (t) => {
  const { s, admin, db } = shop(t);
  tradingDay(s, admin);
  reset(s, admin);
  // The reset lifts the immutability trigger for its own length, and puts it back.
  assert.throws(() => s.run('DELETE FROM audit_logs'), /immutable/i, 'the log cannot be deleted again');
  assert.throws(() => s.run("UPDATE audit_logs SET action='x'"), /immutable/i, 'nor edited');
  const triggers = s.all("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='audit_logs'").map((row) => row.name);
  assert.deepEqual(triggers.sort(), ['audit_no_delete', 'audit_no_update']);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
});

test('a reset keeps the password, the pharmacy name and the chosen language', (t) => {
  const { s, admin } = shop(t);
  tradingDay(s, admin);
  s.settings(admin, { currency: 'USD', language: 'ps' });
  reset(s, admin);
  assert.equal(s.setting('currency'), 'USD', 'the settings are the owner\'s, not the books');
  assert.equal(s.setting('language'), 'ps');
  // The stored password hash is untouched, so the same sign-in still works.
  const before = admin.password_hash;
  const after = s.get('SELECT password_hash FROM users WHERE id=?', admin.id);
  assert.equal(after.password_hash, before, 'the password was not re-hashed or cleared');
  const { verifyPassword } = require('../database/database');
  assert.ok(verifyPassword('CorrectHorse42!', after.password_hash), 'and it still verifies');
});

test('the reset refuses to run when no backup could be taken', () => {
  // main.js takes the copy and stops there: nothing is deleted without a way back.
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const at = main.indexOf("c==='emptyBooks'");
  const block = main.slice(at, at + 2400);
  const backup = block.indexOf('autoBackup.run(');
  const failed = block.indexOf('throw new Error', backup);
  const removal = block.indexOf('service.emptyBooks(');
  assert.ok(backup > 0, 'a backup is taken');
  // The throw lives inside the catch that follows the backup attempt: it fires
  // before the reset is reached, so a failed copy means the books are untouched.
  assert.ok(failed > backup, 'the failure is reported after the backup attempt');
  assert.ok(removal > failed, 'and the reset comes last, after the failure path');
  assert.ok(block.indexOf('catch(error)') < removal, 'the catch is before the reset');
  assert.match(block, /nothing was removed/i, 'and it says so in words');
});

/* The reset is now two steps, and the second one cannot run without the first.
   This is what stops a page - or a stray call with a fresh-looking payload -
   from emptying the shop's books before a copy exists. */
test('a reset without the ticket from a written backup is refused', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-empty-ticket-'));
  const db = openDatabase(directory);
  const s = new PharmacyService(db);
  const setup = s.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Ticket Pharmacy' });
  const admin = s.get('SELECT * FROM users WHERE id=?', setup.user.id);
  s.saveEntity(admin, 'categories', { name: 'Painkillers', active: 1 });
  try {
    // No ticket at all.
    assert.throws(() => s.emptyBooks(admin), /backup has to be written/i);
    // A ticket that was never made by the shell.
    assert.throws(() => s.emptyBooks({ ...admin, __resetTicket: 'made-up' }), /backup has to be written/i);
    assert.ok(s.bookCounts(admin).medicines >= 1, 'the row is still there');
    // The real ticket works exactly once.
    const ticket = issueResetTicket('/tmp/pharmacy-backup.sqlite');
    s.emptyBooks({ ...admin, __resetTicket: ticket });
    assert.throws(() => s.emptyBooks({ ...admin, __resetTicket: ticket }), /backup has to be written/i, 'and cannot be replayed');
  } finally {
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('the shell answers in two steps and names the copy in between', () => {
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const settings = fs.readFileSync(path.join(root, 'src/pages/settings.js'), 'utf8');
  const block = main.slice(main.indexOf("c==='emptyBooks'"), main.indexOf("if(c==='backupChooseFolder')"));
  // Step one: the copy, kept with its ticket until the same person confirms.
  assert.match(block, /if\(!p\.backup\)\{/, 'the first call is the one without a backup path');
  assert.match(block, /step:'backup'/, 'it answers as the backup step');
  assert.match(block, /issueResetTicket\(/, 'and makes the ticket');
  assert.match(block, /pendingReset=\{userId:user\.id/, 'the copy waits for the same administrator');
  // Step two: only for that path, and the ticket is spent.
  assert.match(block, /String\(pending\.path\)!==String\(p\.backup\)/, 'a different path is refused');
  assert.match(block, /pendingReset=null;/, 'the waiting copy is used once');
  assert.match(block, /step:'done'/, 'and only then are the rows removed');
  // The page shows the path before asking the second question.
  assert.match(settings, /confirmResetBackup\(first\.backup\)/, 'the customer sees the copy');
  assert.match(settings, /api\('emptyBooks',\{book,backup:first\.backup\}\)/, 'and the second call names both section and copy');
  assert.match(settings, /emptyBackupWritten/, 'the dialog says a copy was written');
});

/* "service.issueResetTicket is not a function" — the ticket is made by the
   module, not by a service instance, so the shell has to ask the module for it.
   Both mistakes cost the customer a reset, so both are checked here. */
test('the shell takes the ticket from the module, never from a service instance', () => {
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const service = require(path.join(root, 'database/service.js'));
  assert.equal(typeof service.issueResetTicket, 'function', 'the module exports the ticket maker');
  assert.equal(typeof service.PharmacyService.prototype.issueResetTicket, 'undefined', 'a service instance has no such method');
  // The shell must import it and call it directly.
  assert.match(main, /const \{ PharmacyService, issueResetTicket \} = requireLocal\('\.\/database\/service'\);/, 'it is imported beside the service');
  assert.match(main, /ticket:issueResetTicket\(saved\)/, 'and called on the module');
  assert.ok(!/service\.issueResetTicket\s*\(/.test(main), 'no call through the instance');
});

/* Every method the shell calls on `service` has to exist on the service, or the
   failure only shows up in front of the customer. This is the check that would
   have caught this one before a build was shipped. */
test('every service method the shell calls actually exists', () => {
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  const { PharmacyService } = require(path.join(root, 'database/service.js'));
  const methods = new Set(Object.getOwnPropertyNames(PharmacyService.prototype));
  const missing = new Set();
  for (const match of main.matchAll(/\bservice\.(\w+)\s*\(/g)) {
    if (!methods.has(match[1])) missing.add(match[1]);
  }
  assert.deepEqual([...missing], [], 'the shell calls methods the service does not have');
});

/* A copy that exists but whose ticket was forgotten - the process restarted
   between writing the copy and the confirmation - must not force the owner to
   start over, and must still never reset without a file on disk. */
test('a ticket the process forgot is honoured only when its copy is on disk', () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-ticket-restart-'));
  const db = openDatabase(directory);
  const s = new PharmacyService(db);
  const setup = s.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Restart Pharmacy' });
  const admin = s.get('SELECT * FROM users WHERE id=?', setup.user.id);
  s.saveEntity(admin, 'categories', { name: 'Antibiotics', active: 1 });
  const copy = path.join(directory, 'pharmacy-manual-2026-12-14_10-00-00.sqlite');
  fs.copyFileSync(path.join(directory, 'pharmacy.sqlite'), copy);
  const ticket = issueResetTicket(copy);
  try {
    // The restart: the live set is emptied, the file stays.
    service.reset_tickets.clear();
    s.emptyBooks({ ...admin, __resetTicket: ticket });
    assert.equal(s.bookCounts(admin).medicines, 0, 'the reset went through');
  } finally {
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
  // And a ticket whose file was never written is still refused.
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-ticket-nofile-'));
  const db2 = openDatabase(empty);
  const s2 = new PharmacyService(db2);
  const second = s2.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'No Copy Pharmacy' });
  const admin2 = s2.get('SELECT * FROM users WHERE id=?', second.user.id);
  s2.saveEntity(admin2, 'categories', { name: 'Vitamins', active: 1 });
  const ghost = issueResetTicket(path.join(empty, 'never-written.sqlite'));
  service.reset_tickets.clear();
  try {
    assert.throws(() => s2.emptyBooks({ ...admin2, __resetTicket: ghost }), /backup has to be written/i);
    assert.equal(s2.get('SELECT COUNT(*) AS n FROM categories').n, 1, 'nothing was removed');
  } finally {
    db2.close();
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

test('selective deletion requires the saved Getting back in question and answer', (t) => {
  const { s, admin } = shop(t);
  tradingDay(s, admin);
  assert.throws(() => s.verifyResetAnswer(admin, { question: 'Wrong question?', answer: 'Zarmina' }), /Getting back in/i, 'accounts without recovery setup cannot delete');
  s.saveRecovery(admin, { question: 'What was my first school?', answer: 'Istiqlal' });
  assert.throws(() => s.verifyResetAnswer(admin, { question: 'What was my first school?', answer: 'Wrong' }), /Your answer is incorrect\./i);
  assert.throws(() => s.verifyResetAnswer(admin, { question: 'Wrong question?', answer: 'Istiqlal' }), /Your answer is incorrect\./i);
  assert.equal(s.get('SELECT COUNT(*) AS n FROM sales').n, 1, 'wrong answers do not remove data');
  assert.equal(s.verifyResetAnswer(admin, { question: '  WHAT WAS MY FIRST SCHOOL? ', answer: ' istiqlal ' }), true);
});

test('a selected book clears its section, protects linked history, and leaves other books alone', (t) => {
  const { s, admin } = shop(t);
  tradingDay(s, admin);
  s.saveRecovery(admin, { question: 'What was my first school?', answer: 'Istiqlal' });
  s.verifyResetAnswer(admin, { question: 'What was my first school?', answer: 'Istiqlal' });
  const ticket = issueResetTicket('/tmp/pharmacy-selective-backup.sqlite');
  const result = s.emptyBooks({ ...admin, __resetTicket: ticket }, 'medicines');
  assert.equal(result.book, 'medicines');
  assert.equal(s.get('SELECT COUNT(*) AS n FROM stock_movements').n, 0, 'stock movements are removed');
  assert.equal(s.get('SELECT COUNT(*) AS n FROM sales').n, 1, 'sales are untouched');
  assert.equal(s.get('SELECT COUNT(*) AS n FROM purchases').n, 1, 'purchases are untouched');
  assert.equal(s.get('SELECT COUNT(*) AS n FROM medicines').n, 1, 'medicine referenced by invoices is kept');
  assert.equal(s.get('SELECT COUNT(*) AS n FROM batches').n, 1, 'batch referenced by invoices is kept');
  assert.ok(result.preserved >= 2, 'the UI can disclose that linked historical rows stayed');
});

test('a selected sales book clears sales and customers without clearing purchases or supplier payments', (t) => {
  const { s, admin } = shop(t);
  tradingDay(s, admin);
  const purchaseId=s.get('SELECT id FROM purchases LIMIT 1').id;
  const supplierId=s.get('SELECT id FROM suppliers LIMIT 1').id;
  const payment=s.run("INSERT INTO payments(party_type,party_id,direction,amount,account_id,method) VALUES('supplier',?,'out',5,1,'cash')",supplierId);
  s.run("INSERT INTO payment_allocations(payment_id,invoice_type,invoice_id,amount) VALUES(?,'purchase',?,5)",payment.lastInsertRowid,purchaseId);
  const ticket = issueResetTicket('/tmp/pharmacy-sales-backup.sqlite');
  s.emptyBooks({ ...admin, __resetTicket: ticket }, 'sales');
  assert.equal(s.get('SELECT COUNT(*) AS n FROM sales').n, 0);
  assert.equal(s.get('SELECT COUNT(*) AS n FROM customers').n, 0);
  assert.equal(s.get('SELECT COUNT(*) AS n FROM purchases').n, 1);
  assert.equal(s.get('SELECT COUNT(*) AS n FROM suppliers').n, 1);
  assert.equal(s.get("SELECT COUNT(*) AS n FROM payments WHERE party_type='supplier'").n, 1, 'unselected supplier payments stay');
  assert.equal(s.get("SELECT COUNT(*) AS n FROM payment_allocations WHERE invoice_type='purchase'").n, 1, 'their invoice allocation stays');
});

test('a selected purchases book clears supplier payments but preserves customer payments', (t) => {
  const { s, admin } = shop(t);
  tradingDay(s, admin);
  const saleId=s.get('SELECT id FROM sales LIMIT 1').id;
  const customerId=s.get('SELECT id FROM customers LIMIT 1').id;
  const payment=s.run("INSERT INTO payments(party_type,party_id,direction,amount,account_id,method) VALUES('customer',?,'in',5,1,'cash')",customerId);
  s.run("INSERT INTO payment_allocations(payment_id,invoice_type,invoice_id,amount) VALUES(?,'sale',?,5)",payment.lastInsertRowid,saleId);
  const ticket = issueResetTicket('/tmp/pharmacy-purchases-backup.sqlite');
  s.emptyBooks({ ...admin, __resetTicket: ticket }, 'purchases');
  assert.equal(s.get('SELECT COUNT(*) AS n FROM purchases').n, 0);
  assert.equal(s.get('SELECT COUNT(*) AS n FROM suppliers').n, 0);
  assert.equal(s.get('SELECT COUNT(*) AS n FROM sales').n, 1);
  assert.equal(s.get('SELECT COUNT(*) AS n FROM customers').n, 1);
  assert.equal(s.get("SELECT COUNT(*) AS n FROM payments WHERE party_type='customer'").n, 1, 'unselected customer payments stay');
  assert.equal(s.get("SELECT COUNT(*) AS n FROM payment_allocations WHERE invoice_type='sale'").n, 1, 'their invoice allocation stays');
});
