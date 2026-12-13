'use strict';
/* "kala medicine khars kam kana ao agha wapas return kam no ta agha paise
   dalta na khom return kawa" — a medicine is sold, then returned, and the money
   is handed back over the counter, but on Ledger & P&L the "Cash In" figure
   kept counting the refunded money as if the shop still had it.

   The drawer figures now say what actually crossed the counter, and the refund
   is still on the page under its own line. Net cash flow does not move. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const today = () => new Date().toISOString().slice(0, 10);

function shop(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-cashin-'));
  const db = openDatabase(directory);
  const s = new PharmacyService(db);
  const setup = s.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Drawer Pharmacy' });
  const admin = s.get('SELECT * FROM users WHERE id=?', setup.user.id);
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  s.register(admin, 'open', { opening: 0 });
  const supplier = s.saveEntity(admin, 'suppliers', { name: 'Health Supplies', active: 1 }).id;
  const medicine = s.saveEntity(admin, 'medicines', { name: 'Jelew', sku: 'JEL-1', unit: 'piece', price: 110, cost: 90, active: 1 }).id;
  s.receivePurchase(admin, { supplierId: supplier, invoiceNo: 'PUR-1', paymentMethod: 'credit', items: [{ medicineId: medicine, batchNo: 'B-1', expiry: '2030-12-31', quantity: 40, cost: 90, locationId: 1 }] });
  return { s, admin, medicine };
}

test('a refunded sale leaves Cash In at what stayed in the drawer', (t) => {
  const { s, admin, medicine } = shop(t);
  const sale = s.sale(admin, { items: [{ medicineId: medicine, quantity: 2 }], paymentMethod: 'cash', accountId: 1 });
  assert.equal(sale.total, 220);
  const item = s.get('SELECT * FROM sale_items WHERE sale_id=?', sale.id);
  s.returnDocument(admin, 'sale', { documentId: sale.id, items: [{ itemId: item.id, quantity: 1, restock: 1 }], reason: 'Back', method: 'cash', accountId: 1 });

  const book = s.ledgerBook(admin, { from: today(), to: today() });
  assert.equal(book.statement.refunds, 110, 'the customer took 110 back');
  assert.equal(book.cash.cashInGross, 220, 'the sale banked 220 first');
  assert.equal(book.cash.cashIn, 110, 'Cash In shows the 110 that stayed, not the 220 that passed through');
  assert.equal(book.cash.cashOut, 110, 'Cash Out carries the refund');
  assert.equal(book.cash.cashInGross - book.cash.cashOut, book.cash.netCashFlow, 'gross minus out is still the net');
  assert.equal(book.cash.cashIn + book.statement.refunds, book.cash.cashInGross, 'and the two halves add back to the gross');
});

test('a credit return never touches Cash In, because no money crossed the counter', (t) => {
  const { s, admin, medicine } = shop(t);
  const customer = s.saveEntity(admin, 'customers', { name: 'Kabul Clinic', active: 1 }).id;
  const sale = s.sale(admin, { items: [{ medicineId: medicine, quantity: 2 }], paymentMethod: 'credit', customerId: customer });
  const item = s.get('SELECT * FROM sale_items WHERE sale_id=?', sale.id);
  const returned = s.returnDocument(admin, 'sale', { documentId: sale.id, items: [{ itemId: item.id, quantity: 1, restock: 1 }], reason: 'Too many', method: 'cash', accountId: 1 });
  assert.equal(returned.refund, 0, 'nothing is handed back, the debt drops instead');

  const book = s.ledgerBook(admin, { from: today(), to: today() });
  assert.equal(book.statement.refunds, 0);
  assert.equal(book.statement.saleReturns, 110, 'the return is still on the statement');
  assert.equal(book.cash.cashIn, 0, 'the drawer is untouched');
  assert.equal(book.cash.cashInGross, 0);
});

test('sales that were never returned are untouched by the change', (t) => {
  const { s, admin, medicine } = shop(t);
  s.sale(admin, { items: [{ medicineId: medicine, quantity: 3 }], paymentMethod: 'cash', accountId: 1 });
  const book = s.ledgerBook(admin, { from: today(), to: today() });
  assert.equal(book.cash.cashIn, 330);
  assert.equal(book.cash.cashInGross, 330, 'with no returns the two figures are the same');
  assert.equal(book.cash.cashOut, 0);
  assert.equal(book.cash.netCashFlow, 330);
});

test('the page says why Cash In is smaller, and the spreadsheet shows both halves', () => {
  const page = read('src/pages/ledger.js');
  assert.match(page, /id="ledger-cash-in-note"/, 'the refund line sits under the Cash In card');
  assert.match(page, /const back=data\.statement\.refunds;/, 'it reads the refunded money');
  assert.match(page, /note\.innerHTML=`\$\{e\(t\('lessRefundedCash'\)\)\}/, 'and names it');
  assert.match(page, /if\(back>0\)\{/, 'it only appears when something was handed back');
  // The exported sheet keeps both halves, so nothing is lost on paper.
  assert.match(page, /\[t\('cashIn'\),data\.cash\.cashIn\]/, 'Cash In is the net figure');
  assert.match(page, /\[t\('cashInTotal'\),data\.cash\.cashInGross\]/, 'and the gross is beside it');
  // Three languages, one word each.
  const i18n = read('src/scripts/i18n.js');
  for (const key of ['lessRefundedCash', 'cashInHint', 'cashInTotal']) {
    assert.equal((i18n.match(new RegExp(`\\b${key}:`, 'g')) || []).length, 3, `${key} is in English, Pashto and Dari`);
  }
});
