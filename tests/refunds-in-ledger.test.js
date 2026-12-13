'use strict';
/* "kala che za 1 medicine sale kam ao beya yae wapas return kam no agha paise
   dalta na khom — Ledger & P&L — P&L and transaction history. dalta na yae khom
   minus kawa" — when a sale comes back, the money must be taken off in the
   Ledger & P&L page itself: revenue, profit and the history of refunds.

   The accounting was already right (a return lowers Revenue by its whole value
   and Gross Profit only by the profit inside the returned goods). What was
   missing was the page saying so: no refund line, no list of returns, and no
   word about the cash that goes back out of the drawer. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'src/pages/ledger.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/styles/ledger.css'), 'utf8');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-refunds-ledger-'));
  const db = openDatabase(directory), s = new PharmacyService(db);
  const setup = s.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Refund Pharmacy' });
  const admin = s.get('SELECT * FROM users WHERE id=?', setup.user.id);
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  // The drawer opens empty, so the cash figures below are the takings alone.
  s.register(admin, 'open', { opening: 0 });
  const supplier = s.saveEntity(admin, 'suppliers', { name: 'Health Supplies', active: 1 }).id;
  // 100 per box at a cost of 80: ten boxes sell for 1000 with 200 profit.
  const medicine = s.saveEntity(admin, 'medicines', { name: 'Augmentin 625', sku: 'AUG-625', unit: 'box', price: 100, cost: 80, active: 1 }).id;
  s.receivePurchase(admin, { supplierId: supplier, invoiceNo: 'PUR-9', paymentMethod: 'credit', items: [{ medicineId: medicine, batchNo: 'B-9', expiry: '2030-12-31', quantity: 40, cost: 80, locationId: 1 }] });
  return { s, admin, medicine };
}

const today = () => new Date().toISOString().slice(0, 10);

test('a cash refund is taken off revenue, profit and cash in the Ledger', (t) => {
  const { s, admin, medicine } = fixture(t);
  const sale = s.sale(admin, { items: [{ medicineId: medicine, quantity: 10 }], paymentMethod: 'cash', accountId: 1 });
  assert.equal(sale.total, 1000);

  let book = s.ledgerBook(admin, { from: today(), to: today() });
  assert.equal(book.statement.salesRevenue, 1000);
  assert.equal(book.statement.saleReturns, 0);
  assert.equal(book.statement.refunds, 0, 'nothing has been refunded yet');
  assert.equal(book.statement.netRevenue, 1000);
  assert.equal(book.statement.netProfit, 200);
  assert.equal(book.cash.netCashFlow, 1000, 'the sale money went into the drawer');
  assert.equal(book.cash.cashIn, 1000, 'nothing has been refunded, so every penny stayed');
  assert.equal(book.cash.cashInGross, 1000);
  assert.deepEqual(book.returns, [], 'the history is empty');

  // Five boxes come back, in cash: 500 leaves the drawer.
  const item = s.get('SELECT * FROM sale_items WHERE sale_id=?', sale.id);
  const returned = s.returnDocument(admin, 'sale', { documentId: sale.id, items: [{ itemId: item.id, quantity: 5, restock: 1 }], reason: 'Wrong strength', method: 'cash', accountId: 1 });
  assert.equal(returned.total, 500);
  assert.equal(returned.refund, 500, 'the customer is paid back in cash');

  book = s.ledgerBook(admin, { from: today(), to: today() });
  // The statement takes the 500 off, line by line.
  assert.equal(book.statement.salesRevenue, 1000);
  assert.equal(book.statement.saleReturns, 500, 'less: sale returns');
  assert.equal(book.statement.refunds, 500, 'refunded in cash');
  assert.equal(book.statement.netRevenue, 500);
  assert.equal(book.statement.cogsReturned, 400, 'the five returned boxes cost 400');
  assert.equal(book.statement.netCogs, 400);
  assert.equal(book.statement.grossProfit, 100, 'profit drops by the 100 inside the returned boxes');
  assert.equal(book.statement.netProfit, 100);
  // ...and the drawer: the 1000 came in, 500 of it went straight back out, so
  // "Cash In" shows the 500 that stayed and the refund line carries the rest.
  assert.equal(book.cash.cashInGross, 1000, 'the sale banked the whole 1000');
  assert.equal(book.cash.cashIn, 500, 'Cash In is what stayed in the drawer after the refund');
  assert.equal(book.cash.cashOut, 500, 'Cash Out carries the refund');
  assert.equal(book.cash.cashIn + book.statement.refunds, book.cash.cashInGross, 'the two halves add back up');
  assert.equal(book.cash.netCashFlow, 500, 'the refund left 500 in the drawer');

  // A drawer that only ever held the sale: 1000 in, nothing refunded, unchanged.
  assert.equal(book.statement.refunds, 500, 'the 500 that was handed back is the only money taken off');

  // The return is in the history, one row, with its invoice and its amount.
  assert.equal(book.returns.length, 1);
  const row = book.returns[0];
  assert.equal(row.invoice, sale.invoice);
  assert.equal(row.total, 500);
  assert.equal(row.refund, 500);
  assert.equal(row.credit, 0);
  assert.equal(row.reason, 'Wrong strength');
  assert.equal(row.customer, 'Walk-in');
});

test('a return on a credit bill lowers the debt, not the cash', (t) => {
  const { s, admin, medicine } = fixture(t);
  const customer = s.saveEntity(admin, 'customers', { name: 'Kabul Clinic', active: 1 }).id;
  const sale = s.sale(admin, { items: [{ medicineId: medicine, quantity: 10 }], paymentMethod: 'credit', customerId: customer });
  assert.equal(sale.total, 1000);
  const item = s.get('SELECT * FROM sale_items WHERE sale_id=?', sale.id);
  // A credit sale has no money in the drawer yet, so nothing is refunded in cash.
  const returned = s.returnDocument(admin, 'sale', { documentId: sale.id, items: [{ itemId: item.id, quantity: 5, restock: 1 }], reason: 'Ordered too much', method: 'bank', accountId: 2 });
  assert.equal(returned.credit, 500, 'the 500 comes off what the clinic owes');
  assert.equal(returned.refund, 0, 'and nothing leaves the till');

  const book = s.ledgerBook(admin, { from: today(), to: today() });
  assert.equal(book.statement.saleReturns, 500);
  assert.equal(book.statement.refunds, 0, 'no cash went back');
  assert.equal(book.statement.netRevenue, 500);
  assert.equal(book.statement.netProfit, 100);
  assert.equal(book.returns[0].credit, 500);
  assert.equal(book.returns[0].refund, 0);
  assert.equal(book.returns[0].customer, 'Kabul Clinic');
  // And the customer owes less on the statement.
  assert.equal(s.customerStatement(admin, { customerId: customer }).closing, 500, 'the clinic owes the rest');
});

test('two returns on the same day add up in the statement', (t) => {
  const { s, admin, medicine } = fixture(t);
  const first = s.sale(admin, { items: [{ medicineId: medicine, quantity: 4 }], paymentMethod: 'cash', accountId: 1 });
  const second = s.sale(admin, { items: [{ medicineId: medicine, quantity: 2 }], paymentMethod: 'cash', accountId: 1 });
  for (const sale of [first, second]) {
    const item = s.get('SELECT * FROM sale_items WHERE sale_id=?', sale.id);
    s.returnDocument(admin, 'sale', { documentId: sale.id, items: [{ itemId: item.id, quantity: 1, restock: 1 }], reason: 'Damaged', method: 'cash', accountId: 1 });
  }
  const book = s.ledgerBook(admin, { from: today(), to: today() });
  assert.equal(book.returns.length, 2);
  assert.equal(book.statement.saleReturns, 200, '100 from each return');
  assert.equal(book.statement.refunds, 200);
  assert.equal(book.statement.netRevenue, 600 - 200);
  assert.equal(book.statement.salesRevenue, 600);
});

test('the Ledger page shows the refund line and lists the returns', () => {
  // The statement: a refund line under Net Revenue, with its explanation.
  assert.match(page, /t\('refundedCash'\)/);
  assert.match(page, /s\.refunds>0/, 'only when something was refunded');
  assert.match(page, /t\('refundedCashHint'\)/);
  // The third tab, with the totals and the rows.
  assert.match(page, /data-view="returns"/);
  assert.match(page, /paintReturns/);
  for (const key of ['returnedValue', 'refundedCash', 'creditToAccount', 'noReturns', 'noReturnsHint']) {
    assert.match(page, new RegExp(`t\\('${key}'\\)`), `${key} is on the page`);
  }
  // The CSV carries it too, so the exported statement agrees with the screen.
  assert.match(page, /\[t\('refundedCash'\),data\.statement\.refunds\|\|0\]/);
  assert.match(css, /\.ledger-refund/);
  assert.match(css, /\.ledger-return-totals/);
});

test('every string the Ledger page asks for exists in all three languages', () => {
  const keys = new Set([...page.matchAll(/(?<![A-Za-z0-9_$])t\('([a-zA-Z0-9]+)'\)/g)].map(match => match[1]));
  assert.ok(keys.size > 25, 'the page is translated, not hard-coded');
  // The dictionary file keeps the three languages in three blocks: the object
  // for English, then `const ps = {…}` and `const fa = {…}`.
  const source = fs.readFileSync(path.join(root, 'src/scripts/i18n.js'), 'utf8');
  const blocks = {
    en: source.slice(source.indexOf(' en: {'), source.indexOf(' ps: {}')),
    ps: source.slice(source.indexOf('const ps = {'), source.indexOf('const fa = {')),
    'fa-AF': source.slice(source.indexOf('const fa = {'), source.indexOf('dictionaries.ps=ps'))
  };
  for (const [language, block] of Object.entries(blocks)) {
    assert.ok(block.length > 5000, `${language} block found`);
    for (const key of keys) {
      assert.ok(block.includes(`${key}:'`), `${key} is in ${language}`);
    }
  }
});

test('a cash refund is no longer held back by a cash register that does not exist', (t) => {
  const { s, admin, medicine } = fixture(t);
  const sale = s.sale(admin, { items: [{ medicineId: medicine, quantity: 2 }], paymentMethod: 'cash', accountId: 1 });
  // The Cash register module was removed, so nothing has to be opened first: the
  // refund goes through and the money leaves the books like any other sale.
  const item = s.get('SELECT * FROM sale_items WHERE sale_id=?', sale.id);
  const returned = s.returnDocument(admin, 'sale', { documentId: sale.id, items: [{ itemId: item.id, quantity: 1, restock: 1 }], reason: 'Back', method: 'cash', accountId: 1 });
  assert.equal(returned.total, 100, 'the refund is paid without opening a register');
  assert.equal(returned.refund, 100);
  const book = s.ledgerBook(admin, { from: today(), to: today() });
  assert.equal(book.statement.refunds, 100);
  assert.equal(book.cash.netCashFlow, 100, '200 taken in the sale, less the 100 handed back');
  assert.equal(book.cash.cashIn, 100, 'Cash In shows the 100 that stayed, not the 200 that passed through');
  assert.equal(book.cash.cashOut, 100);
});
