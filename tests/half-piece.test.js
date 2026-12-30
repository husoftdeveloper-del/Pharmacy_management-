'use strict';
/* "Ka za da + click kom che masara new select kai ... 1 customer 1 Panadol akhle
   kana no rombe de 1 raze ka 1.5 palta akhle no che pade + click masara de nema
   palta select kege" — half a piece must be sellable: the + and − in the POS
   cart move by half, the quantity can be typed, and the stock, the bill and the
   receipt must all carry the same number.

   These tests drive the real service, not a copy of it, and read the cart code
   the way the browser runs it. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');
const { receiptHTML } = require('../database/pdf.js');

const root = path.resolve(__dirname, '..');

function shop(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-half-'));
  const db = openDatabase(directory);
  const service = new PharmacyService(db);
  service.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Kabul Care Pharmacy' });
  const admin = service.get('SELECT * FROM users WHERE id=1');
  // A sale of cash needs the register; opening it directly keeps the test about
  // quantities and nothing else.
  db.prepare('INSERT INTO cash_sessions(user_id,opening) VALUES(?,0)').run(admin.id);
  const medicine = service.saveMedicine(admin, {
    name: 'Panadol', unit: 'piece', price: 25,
    opening_stock: { quantity: 10, expiry: '2030-01-01', location_id: 1 }
  });
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  return { service, admin, medicine };
}

test('one and a half pieces is a real sale', (t) => {
  const { service, admin, medicine } = shop(t);
  const sale = service.sale(admin, { items: [{ medicineId: medicine.id, quantity: 1.5 }], paymentMethod: 'cash', paid: '37.5' });
  assert.equal(sale.total, 37.5, '25 x 1.5');
  assert.equal(service.get('SELECT SUM(quantity) AS q FROM batches WHERE medicine_id=?', medicine.id).q, 8.5, 'half a piece left the shelf');
  assert.equal(service.get('SELECT quantity FROM sale_items WHERE sale_id=?', sale.id).quantity, 1.5, 'the line keeps the half');
  const bill = receiptHTML(service.document(admin, 'sale', sale.id), service.preferences(admin));
  assert.match(bill, /<td class="num">1\.5<\/td>/, 'the receipt prints 1.5, not 1 or 2');
  assert.match(bill, /37\.50/, 'and the money that goes with it');
});

test('whole numbers still work, and a quarter is refused', (t) => {
  const { service, admin, medicine } = shop(t);
  assert.equal(service.sale(admin, { items: [{ medicineId: medicine.id, quantity: 2 }], paymentMethod: 'cash', paid: '50' }).total, 50);
  assert.throws(() => service.sale(admin, { items: [{ medicineId: medicine.id, quantity: 0.25 }], paymentMethod: 'cash', paid: '6.25' }), /quantity/i);
  assert.throws(() => service.sale(admin, { items: [{ medicineId: medicine.id, quantity: 99 }], paymentMethod: 'cash', paid: '1' }), /stock/i, 'never more than the shelf');
});

test('a half piece can be returned as well', (t) => {
  const { service, admin, medicine } = shop(t);
  const sale = service.sale(admin, { items: [{ medicineId: medicine.id, quantity: 3 }], paymentMethod: 'cash', paid: '75' });
  const line = service.get('SELECT id FROM sale_items WHERE sale_id=?', sale.id);
  service.returnDocument(admin, 'sale', { documentId: sale.id, reason: 'Customer brought back half', items: [{ itemId: line.id, quantity: 0.5, restock: 1 }] });
  const back = service.get('SELECT SUM(quantity) AS q FROM batches WHERE medicine_id=?', medicine.id).q;
  assert.equal(back, 7.5, '10 - 3 + 0.5');
});

test('the cart moves by half and the quantity can be typed', () => {
  const pos = fs.readFileSync(path.join(root, 'src/pages/pos.js'), 'utf8');
  assert.match(pos, /const STEP=0\.5/, 'the step is half a piece');
  assert.match(pos, /const stepFor=line=>line\.product\?\.conversion_enabled\?1:STEP/, 'legacy medicines use half pieces');
  assert.match(pos, /line\.quantity=roundQty\(line\.quantity-stepFor\(line\)\)/, 'minus uses the selected step');
  assert.match(pos, /line\.quantity=roundQty\(line\.quantity\+stepFor\(line\)\)/, 'plus uses the selected step');
  assert.match(pos, /class="quantity-input" data-qty="\$\{index\}" type="number"/, 'the number can be typed in the row');
  assert.match(pos, /step="\$\{stepFor\(line\)\}"/, 'and its arrows follow the selected step');
  assert.match(pos, /wanted<STEP\)\|\|wanted>line\.stock/, 'legacy quantities cannot be below half a piece or above stock');
  // A receipt line and the cart badge must not print 1.5000000000000002.
  assert.match(pos, /const qtyText=value=>String\(roundQty\(value\)\)/);
  const css = fs.readFileSync(path.join(root, 'src/styles/pages.css'), 'utf8');
  assert.match(css, /\.pos-cart \.quantity-input\{/, 'the typed field is styled like the stepper it replaced');
  const i18n = fs.readFileSync(path.join(root, 'src/scripts/i18n.js'), 'utf8');
  assert.equal((i18n.match(/\bquantityError:/g) || []).length, 3, 'the message exists in all three languages');
});
