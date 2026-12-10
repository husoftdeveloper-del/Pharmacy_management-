'use strict';
// The four money boxes on the dashboard, to the approved screen: Today's Sales,
// This Month, Estimated Profit and Inventory Value. The two new figures have to
// mean something exact, so they are tested against a shop that buys, sells and
// takes a return.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-dashboard-'));
  const db = openDatabase(directory);
  const s = new PharmacyService(db);
  const setup = s.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Dashboard Pharmacy' });
  const admin = s.get('SELECT * FROM users WHERE id=?', setup.user.id);
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  s.register(admin, 'open', { opening: 0 });
  const medicine = s.saveEntity(admin, 'medicines', { name: 'Panadol', sku: 'PAN-1', unit: 'tablet', price: 25, cost: 15, reorder_level: 0, active: 1 });
  const supplier = s.saveEntity(admin, 'suppliers', { name: 'Health Supplies', opening_balance: 0, active: 1 }).id;
  s.receivePurchase(admin, { supplierId: supplier, invoiceNo: '', paymentMethod: 'credit', paid: 0, items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B1', expiry: '2030-12-31', quantity: 10, cost: 15, price: 25 }] });
  return { s, admin, medicine, supplier };
}

test('inventory value is what the shelves cost, not what they sell for', (t) => {
  const { s, admin, medicine } = fixture(t);
  // 10 in stock at a cost of 15 is 150, although they sell for 250.
  assert.equal(s.dashboard(admin).inventoryValue, 150);
  s.sale(admin, { items: [{ medicineId: medicine.id, quantity: 4 }], paymentMethod: 'cash', accountId: 1 });
  // 6 left: 90. The stock value falls by the cost of what left the shop.
  assert.equal(s.dashboard(admin).inventoryValue, 90);
});

test('estimated profit is what was kept on the goods that actually left', (t) => {
  const { s, admin, medicine } = fixture(t);
  const board0 = s.dashboard(admin);
  assert.equal(board0.profit.month, 0, 'buying stock is not profit');
  const sale = s.sale(admin, { items: [{ medicineId: medicine.id, quantity: 2 }], paymentMethod: 'cash', accountId: 1 });
  // 2 sold at 25, cost 15: 20 kept.
  assert.equal(s.dashboard(admin).profit.month, 20);
  // One of them comes back: the profit on it goes back too.
  const item = s.get('SELECT * FROM sale_items WHERE sale_id=?', sale.id);
  s.returnDocument(admin, 'sale', { documentId: sale.id, items: [{ itemId: item.id, quantity: 1, restock: 1 }], reason: 'Brought back', method: 'cash' });
  const board2 = s.dashboard(admin);
  assert.equal(board2.profit.month, 10, 'one tablet kept, one given back');
  assert.equal(board2.profit.returned, 10);
});

test('the cost of a sale is the cost of that delivery, not of a later one', (t) => {
  const { s, admin, medicine, supplier } = fixture(t);
  const first = s.sale(admin, { items: [{ medicineId: medicine.id, quantity: 1 }], paymentMethod: 'cash', accountId: 1 });
  assert.equal(s.dashboard(admin).profit.month, 10, '25 - 15');
  // A later delivery is more expensive; it must not rewrite the profit already
  // made on the goods that were sold before it.
  s.receivePurchase(admin, { supplierId: supplier, invoiceNo: '', paymentMethod: 'credit', paid: 0, items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B2', expiry: '2031-12-31', quantity: 5, cost: 20, price: 30 }] });
  assert.equal(s.dashboard(admin).profit.month, 10, 'the first sale keeps its own cost');
  const second = s.sale(admin, { items: [{ medicineId: medicine.id, quantity: 1 }], paymentMethod: 'cash', accountId: 1 });
  // The older batch is picked first (FEFO), so the cost is still the 15 delivery,
  // but the price is today's shelf price of 30: 15 kept on this one. The point is
  // that the cost is the batch's own, not the 20 of the newer delivery.
  const line = s.get('SELECT cost, price, batch_id FROM sale_items WHERE sale_id=?', second.id);
  assert.equal(line.cost, 15, 'the cost of the batch that was picked, not the newest');
  assert.equal(line.price, 30);
  assert.equal(s.dashboard(admin).profit.month, 25);
  assert.ok(first.id !== second.id);
});

test('the four boxes are drawn in the approved order and open their pages', () => {
  const dashboard = fs.readFileSync(path.join(root, 'src/pages/dashboard.js'), 'utf8');
  const grid = dashboard.slice(dashboard.indexOf('dashboard-stats'), dashboard.indexOf('insight-grid'));
  const order = [...grid.matchAll(/label:'([a-zA-Z]+)'/g)].map(match => match[1]);
  assert.deepEqual(order, ['todaySales', 'monthSales', 'estimatedProfit', 'stockValue']);
  // Each box goes somewhere useful.
  assert.match(grid, /label:'todaySales'[^}]*go:'sales'/);
  assert.match(grid, /label:'estimatedProfit'[^}]*go:'reports'/);
  assert.match(grid, /label:'stockValue'[^}]*go:'inventory'/);
  // One icon and title line above the amount, as in the design.
  const stat = dashboard.slice(dashboard.indexOf('function stat('), dashboard.indexOf('function insightCard'));
  assert.match(stat, /stat-top"><span class="stat-icon[^>]*>[\s\S]{0,80}stat-label/);
  assert.match(stat, /stat-value">\$\{unit\?`<small>/ , 'the currency comes before the amount');
  const css = fs.readFileSync(path.join(root, 'src/styles/dashboard.css'), 'utf8');
  assert.match(css, /\.dashboard-stat \.stat-value\{font-size:24px/, 'the amount stays the loudest thing');
  assert.match(css, /\.dashboard-stats\{grid-template-columns:repeat\(2/, 'two per row when narrow');
});

test('Estimated Profit exists in the three languages', () => {
  const i18n = fs.readFileSync(path.join(root, 'src/scripts/i18n.js'), 'utf8');
  for (const key of ['estimatedProfit', 'afterReturns']) {
    assert.equal((i18n.match(new RegExp(`${key}:'`, 'g')) || []).length, 3, `${key} in English, Pashto and Dari`);
  }
});

test('the explanation of Inventory Value adds up to the figure in the box', (t) => {
  // The box and the explanation are made from the same rows, so a shopkeeper who
  // opens one must never see a different number from the one that was clicked.
  const { s, admin, medicine } = fixture(t);
  const before = s.dashboard(admin);
  const book = s.inventoryValue(admin);
  assert.equal(book.totals.inventoryValue, before.inventoryValue, 'same cost figure as the box');
  // 10 on the shelf at 15 cost, 25 selling: 150 cost, 250 retail, 100 profit.
  assert.equal(book.totals.inventoryValue, 150);
  assert.equal(book.totals.retailValue, 250);
  assert.equal(book.shelfProfit, 100);
  assert.equal(book.totals.units, 10);
  assert.equal(book.totals.batches, 1);
  // The batch table and the totals come from one sum.
  assert.equal(book.batches.length, 1);
  assert.equal(book.batches[0].value, 150);
  assert.equal(book.batches[0].expired, false);

  // A sale takes the cost out and leaves the retail and the profit smaller too.
  s.sale(admin, { items: [{ medicineId: medicine.id, quantity: 4 }], paymentMethod: 'cash', accountId: 1 });
  const after = s.inventoryValue(admin);
  assert.equal(after.totals.inventoryValue, 90);
  assert.equal(after.totals.retailValue, 150);
  assert.equal(after.shelfProfit, 60);
  assert.equal(after.moved.sold, 60, 'four units at a cost of 15 left the shelf');
});

test('what moved this month is the purchase, the sale and the restocked return', (t) => {
  const { s, admin, medicine } = fixture(t);
  const purchase = s.dashboard(admin).inventoryValue;
  const sold = s.sale(admin, { items: [{ medicineId: medicine.id, quantity: 2 }], paymentMethod: 'cash', accountId: 1 });
  s.returnDocument(admin, 'sale', { documentId: sold.id, method: 'cash', accountId: 1, reason: 'unopened', items: [{ itemId: s.get('SELECT id FROM sale_items WHERE sale_id=?', sold.id).id, quantity: 1, restock: 1 }] });
  const book = s.inventoryValue(admin);
  assert.equal(book.moved.added, 150, 'the delivery this month');
  assert.equal(book.moved.sold, 30, 'two sold at a cost of 15');
  assert.equal(book.moved.restocked, 15, 'one came back to the shelf');
  assert.equal(book.moved.writtenOff, 0);
  // 150 - 30 + 15 = 135, and that is what the box says now.
  assert.equal(book.totals.inventoryValue, 135);
  assert.equal(s.dashboard(admin).inventoryValue, 135);
  assert.ok(purchase > 0);
});

test('the Inventory Value box opens the explanation, not the record list', () => {
  // The four money boxes keep their order; only the fourth carries the
  // explanation, so a click answers "what is this number?" where it stands.
  const page = fs.readFileSync(path.join(root, 'src/pages/dashboard.js'), 'utf8');
  const dialog = fs.readFileSync(path.join(root, 'src/components/inventory-value.js'), 'utf8');
  assert.match(page, /import \{openInventoryValue\} from '\.\.\/components\/inventory-value\.js'/, 'the dialog is imported');
  assert.match(page, /explain:'inventory'/, 'the stock value box carries the explanation');
  assert.match(page, /run\(openInventoryValue\)/, 'clicking it opens the dialog');
  assert.doesNotMatch(page, /explain:'sales'|explain:'reports'/, 'the other three boxes still open their pages');
  assert.match(dialog, /api\('inventoryValue'\)/, 'the dialog reads the same figures');
  assert.match(dialog, /inventoryValueFormula/, 'it says how the figure is counted');
  assert.match(dialog, /openInventoryValue/, 'it exports the opener');
});

test('nilai inventaris dijelaskan dengan angka yang sama di tiga bahasa pun tetap satu', () => {
  // The explanation is read by the shopkeeper, so every sentence it prints must
  // exist in all three languages; a missing key would fall back to English in
  // the middle of a Pashto dialog.
  const source = fs.readFileSync(path.join(root, 'src/scripts/i18n.js'), 'utf8');
  const used = [...fs.readFileSync(path.join(root, 'src/components/inventory-value.js'), 'utf8').matchAll(/t\('([a-zA-Z]+)'\)/g)].map((m) => m[1]);
  const keys = [...new Set(used)];
  assert.ok(keys.length > 20, 'the dialog has real sentences');
  for (const key of keys) {
    const found = (source.match(new RegExp(`(^|[,{\\s])${key}:'`, 'gm')) || []).length;
    assert.equal(found, 3, `${key} is in en, ps and fa-AF`);
  }
});

test('every channel the explanation asks for is allowed through the preload', () => {
  // The renderer may only call channels listed in preload.js. A channel that is
  // rpc-routed in main.js but missing there fails at runtime with "not
  // available" - which is exactly how the smoke test caught this once.
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  assert.match(main, /c==='inventoryValue'\)return service\.inventoryValue\(user\)/, 'main routes the call');
  assert.match(preload, /'dashboard','inventoryValue'/, 'preload allows it');
  const dialog = fs.readFileSync(path.join(root, 'src/components/inventory-value.js'), 'utf8');
  for (const channel of [...dialog.matchAll(/api\('([a-zA-Z]+)'/g)].map((m) => m[1])) {
    assert.ok(preload.includes(`'${channel}'`), `${channel} is allowed`);
  }
});
