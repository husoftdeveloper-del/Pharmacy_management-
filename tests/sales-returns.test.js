'use strict';
// A customer buys for 100 and brings 50 of it back. The till is 50 lighter, so
// every screen has to say 50 - the dashboard, the invoice, and the invoice list.
// The invoice itself keeps its own total: it was a 100 sale, and the list says
// how much of it came back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-returns-'));
  const db = openDatabase(directory);
  const s = new PharmacyService(db);
  const setup = s.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Return Test Pharmacy' });
  const admin = s.get('SELECT * FROM users WHERE id=?', setup.user.id);
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  s.register(admin, 'open', { opening: 1000 });
  return { s, admin };
}

// 10 tablets at 10.00 each, bought on credit from a supplier.
function stock(s, admin, quantity = 10, price = 10, cost = 6) {
  const medicine = s.saveEntity(admin, 'medicines', { name: 'Plajel', sku: 'PLJ-1', unit: 'strip', price, cost, reorder_level: 1, active: 1 });
  const supplier = s.saveEntity(admin, 'suppliers', { name: 'Health Supplies', opening_balance: 0, active: 1 }).id;
  s.receivePurchase(admin, { supplierId: supplier, invoiceNo: 'PUR-1', paymentMethod: 'credit', items: [{ medicineId: medicine.id, locationId: 1, batchNo: '12', expiry: '2030-12-31', quantity, cost }] });
  return medicine;
}

test('money handed back comes off today\u2019s and this month\u2019s sales', (t) => {
  const { s, admin } = fixture(t);
  const medicine = stock(s, admin, 10, 10);
  const sale = s.sale(admin, { items: [{ medicineId: medicine.id, quantity: 10 }], paymentMethod: 'cash', accountId: 1 });
  assert.equal(sale.total, 100);
  assert.equal(s.dashboard(admin).today.sales, 100, 'a 100 sale is 100');

  const item = s.get('SELECT * FROM sale_items WHERE sale_id=?', sale.id);
  const refund = s.returnDocument(admin, 'sale', { documentId: sale.id, items: [{ itemId: item.id, quantity: 5, restock: 1 }], reason: 'Brought back', method: 'cash' });
  assert.equal(refund.total, 50, 'half of the invoice comes back');
  assert.equal(refund.refund, 50, 'and it is cash, because it was a walk-in');

  const board = s.dashboard(admin);
  assert.equal(board.today.sales, 50, 'today is 100 - 50, not 100');
  assert.equal(board.today.gross, 100, 'the card can still say what was invoiced');
  assert.equal(board.today.returned, 50, 'and how much came back');
  assert.equal(board.today.orders, 1, 'the invoice still counts');
  assert.equal(board.month, 50, 'the month follows the same rule');
  assert.equal(board.monthRefunds, 50);
  // The chart is the same money, so it cannot tell a different story.
  const today = board.trend.find((day) => day.day === new Date().toISOString().slice(0, 10));
  assert.ok(today, 'today is on the seven-day chart');
  assert.equal(today.total, 50);
});

test('the invoice list and the invoice show what came back, not a settled 100', (t) => {
  const { s, admin } = fixture(t);
  const medicine = stock(s, admin, 10, 10);
  const sale = s.sale(admin, { items: [{ medicineId: medicine.id, quantity: 10 }], paymentMethod: 'cash', accountId: 1 });
  const item = s.get('SELECT * FROM sale_items WHERE sale_id=?', sale.id);
  s.returnDocument(admin, 'sale', { documentId: sale.id, items: [{ itemId: item.id, quantity: 5, restock: 1 }], reason: 'Brought back', method: 'cash' });

  const row = s.documents(admin, 'sales').find((entry) => entry.id === sale.id);
  assert.equal(row.total, 100, 'the invoice keeps its own total');
  assert.equal(row.paid, 100, 'it was paid in full at the counter');
  assert.equal(row.returns, 50, 'half of it came back');
  assert.equal(row.refunded, 50, 'and 50 was handed back at the till');
  assert.equal(row.status, 'partial_return');

  const document = s.document(admin, 'sale', sale.id);
  assert.equal(document.returned, 50);
  assert.equal(document.refunded, 50);
  assert.equal(document.returns.length, 1);
  assert.equal(document.returns[0].reason, 'Brought back');
});

test('a return left on the customer\u2019s account is not counted as cash out', (t) => {
  const { s, admin } = fixture(t);
  const medicine = stock(s, admin, 10, 10);
  const customer = s.saveEntity(admin, 'customers', { name: 'Ahmad', phone: '', opening_balance: 0, credit_limit: 0, active: 1 }).id;
  // 60 on account, 40 in cash at the counter.
  const sale = s.sale(admin, { customerId: customer, items: [{ medicineId: medicine.id, quantity: 10 }], paymentMethod: 'cash', accountId: 1, paid: 40 });
  assert.equal(s.party('customer', customer).balance, 60);
  const item = s.get('SELECT * FROM sale_items WHERE sale_id=?', sale.id);
  const back = s.returnDocument(admin, 'sale', { documentId: sale.id, items: [{ itemId: item.id, quantity: 3, restock: 1 }], reason: 'Brought back', method: 'cash' });
  assert.equal(back.total, 30);
  assert.equal(back.credit, 30, 'the whole return clears part of what he owed');
  assert.equal(back.refund, 0, 'nothing leaves the till');
  const board = s.dashboard(admin);
  assert.equal(board.today.returned, 30, 'the goods came back');
  // The sale was 100 with 40 paid; the 30 return all went to the balance.
  assert.equal(board.today.sales, 70, 'sales fall by the 30 that came back');
  const row = s.documents(admin, 'sales').find((entry) => entry.id === sale.id);
  assert.equal(row.refunded, 0, 'no cash was handed over');
  assert.equal(s.document(admin, 'sale', sale.id).refunded, 0);
});

test('the screens are wired to those figures', () => {
  const service = fs.readFileSync(path.join(root, 'database/service.js'), 'utf8');
  assert.match(service, /result\.today\.sales=round\(result\.today\.sales-result\.today\.refunds\)/, 'today nets the refunds off');
  assert.match(service, /sale_returns WHERE strftime\('%Y-%m',date\)/, 'the month does too');
  assert.match(service, /SUM\(total-credit_amount\)/, 'the list knows the cash part of a return');
  const dashboard = fs.readFileSync(path.join(root, 'src/pages/dashboard.js'), 'utf8');
  assert.match(dashboard, /salesBeforeReturns/, 'the card says what it was before the returns');
  const sales = fs.readFileSync(path.join(root, 'src/pages/sales.js'), 'utf8');
  assert.match(sales, /t\('refunded'\)/, 'the list shows the refund');
  assert.match(sales, /t\('returned'\)/, 'and the returned amount');
  const documents = fs.readFileSync(path.join(root, 'src/components/documents.js'), 'utf8');
  assert.match(documents, /d\.refunded/, 'the invoice shows the refund');
  const i18n = fs.readFileSync(path.join(root, 'src/scripts/i18n.js'), 'utf8');
  for (const key of ['refunded', 'leftOnAccount', 'salesBeforeReturns']) {
    assert.equal((i18n.match(new RegExp(`${key}:'`, 'g')) || []).length, 3, `${key} in all three languages`);
  }
});
