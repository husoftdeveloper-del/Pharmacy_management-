'use strict';
/* "Da expire medicine masara wale na search kege ao na Medicines page ke show
   kege?" — the owner wants to find, on the Medicines page itself, the medicines
   whose expiry has passed or is about to pass.

   The page shows them with two quick filters that carry their own count. These
   tests pin the rule behind them, and pin that the page is where the owner asked
   for it: the medicines page, next to the search box. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');
const page = fs.readFileSync(path.join(root, 'src/pages/medicines.js'), 'utf8');

function shop(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-expiry-'));
  const db = openDatabase(directory);
  const service = new PharmacyService(db);
  service.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Kabul Care Pharmacy' });
  const admin = service.get('SELECT * FROM users WHERE id=1');
  const add = (name, expiry) => service.saveMedicine(admin, { name, unit: 'piece', price: 10, opening_stock: { quantity: 5, expiry, location_id: 1 } });
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  return { db, service, admin, add };
}

test('the catalogue already carries the nearest expiry of each medicine', (t) => {
  const { service, admin, add } = shop(t);
  add('FarOne', '2031-01-01');
  // Stock that has since expired: the row's expiry is the nearest batch in stock.
  const id = service.get("SELECT id FROM medicines WHERE name='FarOne'").id;
  service.run("INSERT INTO batches(medicine_id,location_id,batch_no,expiry,cost,quantity) VALUES(?,1,'OLD','2020-01-01',5,5)", id);
  const row = service.medicineBook(admin).rows.find(item => item.name === 'FarOne');
  assert.equal(row.expiry, '2020-01-01', 'the nearest expiry wins, so expired stock is not hidden');
});

test('expired and expiring are decided by the same warning window the program uses', () => {
  // The page reads the window from Settings, so it cannot disagree with the
  // dashboard or the notifications.
  assert.match(page, /const warningDays=\(\)=>Number\(state\.preferences\.low_stock_days\)\|\|90/);
  assert.match(page, /const daysLeft=value=>Math\.floor\(\(Date\.parse\(`\$\{value\}T00:00:00Z`\)-Date\.parse\(`\$\{today\(\)\}T00:00:00Z`\)\)\/DAY\)/);
  assert.match(page, /const isExpired=row=>Boolean\(row\.expiry\)&&daysLeft\(row\.expiry\)<0/);
  assert.match(page, /const isExpiring=row=>Boolean\(row\.expiry\)&&daysLeft\(row\.expiry\)>=0&&daysLeft\(row\.expiry\)<=warningDays\(\)/);
  // A medicine without any batch in stock has no expiry and belongs in neither.
  assert.ok(!page.includes("isExpiring=row=>daysLeft"), 'an empty expiry is not counted as expiring');
});

test('the filters live on the Medicines page, next to the search box', () => {
  const search = page.indexOf('id="medicine-search"');
  const chips = page.indexOf('class="medicines-expiry"');
  const table = page.indexOf('medicines-card');
  assert.ok(search > 0 && chips > search, 'the chips come after the search box');
  assert.ok(chips < table, 'and before the table');
  for (const id of ['expiring-count', 'expired-count']) assert.ok(page.includes(`id="${id}"`), `${id} is shown on the chip`);
  for (const key of ['expiringSoon', 'expired']) assert.ok(page.includes(`t('${key}')`), `${key} is translated`);
  // Clicking a chip narrows the table, and clicking it again clears the filter.
  assert.match(page, /expiry=expiry===node\.dataset\.expiry\?'':node\.dataset\.expiry/);
  assert.match(page, /if\(expiry==='expired'&&!isExpired\(row\)\)return false/);
  assert.match(page, /if\(expiry==='expiring'&&!isExpiring\(row\)\)return false/);
  // The same search box and category filter still work alongside it.
  assert.match(page, /if\(!term\)return true/);
  assert.match(page, /if\(category&&String\(row\.category_id\)!==category\)return false/);
});

test('typing "expired" in the top search box opens the list', () => {
  const app = fs.readFileSync(path.join(root, 'src/scripts/app.js'), 'utf8');
  assert.match(app, /const expiry=\/\^\(expi\?r\(ed\|ing\)/, 'the word is recognised');
  assert.match(app, /navigate\('medicines',\{expiry\}\)/, 'and the Medicines page opens with the filter on');
  assert.match(app, /state\.permissions\.includes\('medicines'\)/, 'only for somebody who may see medicines');
  // The page takes the filter from the route, so the link and the chips agree.
  assert.match(page, /expiry=\['expiring','expired'\]\.includes\(params\.expiry\)\?params\.expiry:''/);
});

test('the chips show how many medicines each would list', () => {
  assert.match(page, /root\.querySelector\('#expiring-count'\)\.textContent=String\(catalogue\.filter\(isExpiring\)\.length\)/);
  assert.match(page, /root\.querySelector\('#expired-count'\)\.textContent=String\(catalogue\.filter\(isExpired\)\.length\)/);
  // A removed medicine is not counted: the page already hides those rows.
  assert.match(page, /const catalogue=rows\.filter\(row=>Number\(row\.active\)!==0\)/);
  const css = fs.readFileSync(path.join(root, 'src/styles/medicines.css'), 'utf8');
  assert.match(css, /\.expiry-chip\.active\{/, 'the chip shows when it is on');
  assert.match(css, /\.expiry-chip\.is-expired\.active\{background:var\(--red-soft\)/, 'the expired chip turns red');
});
