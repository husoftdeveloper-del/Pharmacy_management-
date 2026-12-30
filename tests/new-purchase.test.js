'use strict';
// The New Purchase screen: supplier and invoice number, one row per medicine
// with purchase and selling price, Notes, and the money box with the balance
// due. The dialog has no column for the batch number and the location, but the
// database needs both, so they are written on each row and must keep working.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');
const form = fs.readFileSync(path.join(root, 'src/components/new-purchase.js'), 'utf8');
const page = fs.readFileSync(path.join(root, 'src/pages/purchases.js'), 'utf8');

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-newpurchase-'));
  const db = openDatabase(directory);
  const s = new PharmacyService(db);
  const setup = s.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Purchase Pharmacy' });
  const admin = s.get('SELECT * FROM users WHERE id=?', setup.user.id);
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  s.register(admin, 'open', { opening: 0 });
  const supplier = s.saveEntity(admin, 'suppliers', { name: 'Genix Pharma', opening_balance: 0, active: 1 }).id;
  const medicine = s.saveEntity(admin, 'medicines', { name: 'Panadol', sku: 'PAN-1', unit: 'tablet', price: 10, cost: 6, reorder_level: 1, active: 1 });
  return { s, admin, supplier, medicine };
}

test('the dialog lays out the approved screen, and keeps the fields the database needs', () => {
  // The two top fields.
  assert.match(form, /name="supplier_id"/);
  assert.match(form, /name="invoice_no"[\s\S]{0,120}invoiceAutoNumber/, 'the invoice number says it can be left blank');
  // The row columns of the design, in order.
  const head = form.slice(form.indexOf('pf-lines-head'), form.indexOf('pf-lines-head') + 700);
  for (const key of ['medicine', 'qty', 'purchasePrice', 'saleUnitSellingPrice', 'expiry', 'lineTotal']) {
    assert.match(head, new RegExp(`t\\('${key}'\\)`), `${key} is a column`);
  }
  // The two fields with no column: batch number and stock location.
  assert.match(form, /name="batch_no"/, 'the batch number is on the row');
  assert.match(form, /name="location_id"/, 'the stock location is on the row');
  // The money box, in the design's order.
  for (const key of ['subtotal', 'discount', 'total', 'paid', 'balanceDue']) {
    assert.match(form, new RegExp(`pf-${key === 'subtotal' || key === 'total' ? key : key === 'discount' ? 'discount' : key === 'paid' ? 'paid' : 'balance'}`), `${key} is shown`);
  }
  assert.match(form, /id="pf-balance"/, 'the balance due is recalculated as the numbers are typed');
  assert.match(form, /t\('savePurchase'\)/, 'the button is Save Purchase');
  // The end-to-end smoke test drives this screen, so it must use the same ids
  // and names; a rename only one of them knows about fails the build.
  const smoke = fs.readFileSync(path.join(root, 'tests/electron-smoke.js'), 'utf8');
  assert.doesNotMatch(smoke, /#purchase-lines/, 'the smoke test does not wait for the old form');
  assert.doesNotMatch(smoke, /name=quantity/, 'the smoke test fills the row by its real name');
  assert.match(smoke, /#pf-lines \.pf-line/, 'the smoke test waits for a real row');
  assert.ok((smoke.match(/name=qty/g) || []).length >= 3, 'every purchase the smoke test makes fills qty');
  // The page opens it; the old inline form is gone.
  assert.match(page, /#new-purchase'\)\.onclick=\(\)=>newPurchase\(load\)/);
  assert.doesNotMatch(page, /bindForm\(m\.root/, 'the inline form no longer exists');
});

test('a blank invoice number becomes the next four-digit number', (t) => {
  const { s, admin, supplier, medicine } = fixture(t);
  const first = s.receivePurchase(admin, { supplierId: supplier, invoiceNo: '', paymentMethod: 'credit', items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B1', expiry: '2030-12-31', quantity: 10, cost: 6 }] });
  const second = s.receivePurchase(admin, { supplierId: supplier, invoiceNo: '', paymentMethod: 'credit', items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B2', expiry: '2031-12-31', quantity: 5, cost: 6 }] });
  const numbers = [first.id, second.id].map(id => s.get('SELECT invoice_no FROM purchases WHERE id=?', id).invoice_no);
  assert.deepEqual(numbers, ['1001', '1002'], 'purchases have their own counter');
  // A typed number is kept exactly as the supplier printed it.
  const typed = s.receivePurchase(admin, { supplierId: supplier, invoiceNo: 'GNX-8891', paymentMethod: 'credit', items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B3', expiry: '2031-12-31', quantity: 1, cost: 6 }] });
  assert.equal(s.get('SELECT invoice_no FROM purchases WHERE id=?', typed.id).invoice_no, 'GNX-8891');
});

test('the selling price typed on the delivery becomes the shelf price', (t) => {
  const { s, admin, supplier, medicine } = fixture(t);
  assert.equal(s.get('SELECT price FROM medicines WHERE id=?', medicine.id).price, 10);
  s.receivePurchase(admin, { supplierId: supplier, invoiceNo: '', paymentMethod: 'credit', items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B1', expiry: '2030-12-31', quantity: 10, cost: 15, price: 25 }] });
  assert.equal(s.get('SELECT price FROM medicines WHERE id=?', medicine.id).price, 25, '25 is what the shop will charge');
  assert.equal(s.get('SELECT cost FROM medicines WHERE id=?', medicine.id).cost, 15);
});

test('a part payment leaves a balance due on the bill, and credit pays nothing', (t) => {
  const { s, admin, supplier, medicine } = fixture(t);
  // 10 x 15 = 150, of which 50 is handed over now.
  const part = s.receivePurchase(admin, { supplierId: supplier, invoiceNo: '', paymentMethod: 'cash', accountId: 1, paid: 50, items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B1', expiry: '2030-12-31', quantity: 10, cost: 15, price: 25 }] });
  const bill = s.purchaseBook(admin).rows.find(row => row.id === part.id);
  assert.equal(bill.total, 150);
  assert.equal(bill.paid, 50, 'only the 50 that was handed over');
  assert.equal(bill.due, 100, 'and 100 is owed to the supplier');
  // Paying more than the bill is refused.
  assert.throws(() => s.receivePurchase(admin, { supplierId: supplier, invoiceNo: '', paymentMethod: 'cash', accountId: 1, paid: 500, items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B9', expiry: '2030-12-31', quantity: 1, cost: 15 }] }), /cannot be more than the total/);
  // Credit pays nothing at all, and a part payment cannot be "credit".
  const credit = s.receivePurchase(admin, { supplierId: supplier, invoiceNo: '', paymentMethod: 'credit', items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B2', expiry: '2030-12-31', quantity: 2, cost: 15 }] });
  assert.equal(s.purchaseBook(admin).rows.find(row => row.id === credit.id).due, 30);
  assert.throws(() => s.receivePurchase(admin, { supplierId: supplier, invoiceNo: '', paymentMethod: 'credit', paid: 10, items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B3', expiry: '2030-12-31', quantity: 1, cost: 15 }] }), /part payment/);
});

test('every string in the dialog exists in all three languages', () => {
  // Not createElement('div'): only a call of t() counts.
  const keys = [...form.matchAll(/(?<![A-Za-z0-9_$])t\('([a-zA-Z0-9]+)'\)/g)].map(match => match[1]);
  assert.ok(keys.length > 20, 'the dialog is translated, not hard-coded');
  const i18n = fs.readFileSync(path.join(root, 'src/scripts/i18n.js'), 'utf8');
  for (const key of new Set(keys)) {
    // `total` also appears as subtotal's value, so it is counted at least three
    // times: one per language.
    assert.ok((i18n.match(new RegExp(`${key}:'`, 'g')) || []).length >= 3, `${key} in English, Pashto and Dari`);
  }
});

test('every file the dialog imports exists, from where it lives', () => {
  // A wrong path fails only inside Electron, where the log is hard to read: the
  // smoke test is what found this one. Import paths are checked here now.
  const file = path.join(root, 'src/components/new-purchase.js');
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(/from '(\.[^']+)'/g)) {
    const target = path.resolve(path.dirname(file), match[1]);
    assert.ok(fs.existsSync(target), `${match[1]} resolves to a real file`);
  }
  assert.match(source, /from '\.\/ui\.js'/, 'the shared components live next door');
});

test('a credit bill sent with paid 0 is still credit, not a part payment', (t) => {
  // The form always carries a paid field; credit fills it with 0. That is not a
  // part payment, and refusing it broke saving a credit purchase.
  const { s, admin, supplier, medicine } = fixture(t);
  const bill = s.receivePurchase(admin, { supplierId: supplier, invoiceNo: '', paymentMethod: 'credit', paid: '0', items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B1', expiry: '2030-12-31', quantity: 3, cost: 10 }] });
  const row = s.purchaseBook(admin).rows.find(entry => entry.id === bill.id);
  assert.equal(row.paid, 0);
  assert.equal(row.due, 30);
  // A part payment on a cash bill still works, and paying more than the bill
  // is still refused.
  const part = s.receivePurchase(admin, { supplierId: supplier, invoiceNo: '', paymentMethod: 'cash', accountId: 1, paid: '5', items: [{ medicineId: medicine.id, locationId: 1, batchNo: 'B2', expiry: '2030-12-31', quantity: 1, cost: 10 }] });
  assert.equal(s.purchaseBook(admin).rows.find(entry => entry.id === part.id).due, 5);
});

test('the row labels reach the service under the names it validates', async () => {
  // The row says "qty" because the column is narrow; the service reads
  // "quantity". A wrong name is refused as "Invalid quantity" after the dialog
  // has already closed, so the mapping is checked here.
  const source = fs.readFileSync(path.join(root, 'src/components/new-purchase.js'), 'utf8');
  assert.match(source, /quantity: values\.qty/, 'qty becomes quantity');
  const { purchasePayload } = await import('../src/scripts/payloads.js');
  const payload = purchasePayload({ supplier_id: '1', invoice_no: '', discount: '0', paid: '0', method: 'credit' }, [{ medicine_id: '1', location_id: '1', batch_no: 'B', expiry: '2030-12-31', quantity: '5', cost: '10', price: '15' }]);
  assert.equal(payload.items[0].quantity, '5');
  assert.equal(payload.items[0].price, '15');
});

test('the account picker is the shared one, so bank and cash pick the right account', () => {
  // The dialog used to list every account for every method; the smoke test found
  // that cash's account stayed selected when bank was chosen. bindPaymentAccount
  // filters the list and selects the first of the right kind.
  const source = fs.readFileSync(path.join(root, 'src/components/new-purchase.js'), 'utf8');
  assert.match(source, /import \{bindPaymentAccount\} from '\.\/payment-fields\.js'/);
  assert.match(source, /bindPaymentAccount\(form, \{allowCredit: true\}\)/);
  const helper = fs.readFileSync(path.join(root, 'src/components/payment-fields.js'), 'utf8');
  assert.match(helper, /method\.value==='bank'\?a\.code!=='1000':a\.code==='1000'/, 'bank lists bank accounts, cash lists cash');
  assert.match(helper, /method\.addEventListener\('change',update\)/, 'it reacts to the method changing');
});

/* ---- a medicine that is not in the catalogue yet ------------------------
   "da new Medicine kho na add kege kana" — while receiving a delivery the owner
   meets a medicine that is not in the catalogue. The row must take it, and the
   form must be wide enough for the row to be readable. */
test('the dialog is wide enough for one row of five figures', () => {
  const css = fs.readFileSync(path.join(root, 'src/styles/purchases.css'), 'utf8');
  const source = fs.readFileSync(path.join(root, 'src/components/new-purchase.js'), 'utf8');
  // The default dialog is 580px; this form needs room for the money column.
  assert.match(css, /\.modal-purchase\{width:1080px\}/, 'a wider dialog');
  assert.match(source, /classList\.add\('modal-purchase'\)/, 'and the form asks for it');
  // The medicine column carries the select and its "+" side by side.
  assert.match(css, /\.pf-medicine-pick\{display:flex/);
  assert.match(css, /\.pf-quick\{/);
  // The row still keeps the batch number and the location the database needs.
  assert.match(source, /name="batch_no"/);
  assert.match(source, /name="location_id"/);
});

test('a medicine can be added from the purchase row itself', () => {
  const source = fs.readFileSync(path.join(root, 'src/components/new-purchase.js'), 'utf8');
  // The button and the small panel inside the row.
  assert.match(source, /class="pf-new-medicine"/);
  assert.match(source, /class="pf-quick"/);
  for (const name of ['qm_name', 'qm_unit', 'qm_price']) assert.match(source, new RegExp(`name="${name}"`), `${name} is in the panel`);
  // It saves to the catalogue, refreshes the options and picks the new medicine
  // on this very line, so the delivery is not lost.
  assert.match(source, /api\('saveMedicine', \{ record: \{/, 'it goes through the medicines channel');
  assert.match(source, /await refreshOptions\(\)/);
  assert.match(source, /select\.value = String\(saved\.id\)/, 'the new medicine is chosen on the line');
  assert.match(source, /t\('nameRequired'\)/, 'a name is required');
  // It opens inside the row, because the purchase dialog is itself a modal.
  assert.doesNotMatch(source, /openMedicineForm/);
});

test('the medicine added from the row is saved and its stock comes from the delivery', (t) => {
  const { s, admin, supplier } = fixture(t);
  // Exactly what the panel sends.
  const saved = s.saveMedicine(admin, { name: 'Brufen 400', unit: 'tablet', price: 25, cost: 15, reorder_level: 0, active: 1 });
  assert.ok(saved.id, 'the catalogue entry is made');
  assert.match(s.get('SELECT sku FROM medicines WHERE id=?', saved.id).sku, /^MED-\d{5}$/, 'the code is made for it');
  // And it is received on the delivery with its batch, like any other line.
  const bill = s.receivePurchase(admin, {
    supplierId: supplier, invoiceNo: '', paymentMethod: 'credit',
    items: [{ medicineId: saved.id, locationId: 1, batchNo: 'BF-77', expiry: '2030-06-30', quantity: 12, cost: 15, price: 25 }]
  });
  const stock = s.get('SELECT batch_no,quantity FROM batches WHERE medicine_id=?', saved.id);
  assert.equal(stock.batch_no, 'BF-77');
  assert.equal(stock.quantity, 12, 'the delivery is what puts it on the shelf');
  assert.equal(s.get('SELECT price FROM medicines WHERE id=?', saved.id).price, 25);
  assert.ok(bill.id);
});
