'use strict';
/**
 * Captures the screenshots for the customer manual (manual/build.js).
 *
 * Runs inside Electron, because the application only talks to its database
 * through the preload bridge:  npx electron scripts/capture-manual.js
 *
 * It starts the real application, creates a demo account, fills it with a small
 * but realistic pharmacy (medicines, stock, sales, expenses, staff) and then
 * photographs every page at 1440×960 into manual/screenshots/<page>.png.
 * Nothing is installed, nothing leaves the machine, and the demo database lives
 * in a temporary folder that is deleted at the end.
 */
const { app, BrowserWindow, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// Unattended run: no dialog may block it.
dialog.showSaveDialog = async () => ({ canceled: true, filePath: undefined });
dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-manual-'));
app.setPath('userData', directory);
app.setPath('sessionData', path.join(directory, 'session'));

const shots = path.join(__dirname, '..', 'manual', 'screenshots');
fs.mkdirSync(shots, { recursive: true });

const setupkey = require('../TopInTech-LicenseGenerator/lib/setupkey');
const WIZARD_NAME = 'Kabul Care Pharmacy';
fs.writeFileSync(
  path.join(directory, 'license.json'),
  JSON.stringify({ version: 1, key: setupkey.makeInstallKey('TIT1MANUAL.SERIAL', ''), days: 0, pharmacy: WIZARD_NAME }),
);

require('../main');

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(fn, label) {
  let last;
  for (let i = 0; i < 150; i += 1) {
    try {
      if (await fn()) return;
    } catch (error) {
      last = error.message;
    }
    await pause(100);
  }
  throw new Error(`Timed out: ${label}; ${last || ''}`);
}

/** Demo data: the screenshots in the manual must not be empty, but a pharmacy
    that reads the manual must never find those rows in its own database. They
    are therefore written straight into this capture copy of the database - and
    every row is marked in demo_rows, so the screenshot shop can be wiped again
    without a trace. Nothing here runs in the delivered program. */
const DEMO = `(async()=>{
  const api = window.pharmacy.invoke;
  const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const cat = await api('save', { entity: 'categories', record: { name: 'Painkillers', active: 1 } });
  await api('save', { entity: 'categories', record: { name: 'Antibiotics', active: 1 } });
  await api('save', { entity: 'manufacturers', record: { name: 'Kabul Pharma', active: 1 } });
  const medicine = (name, sku, price, cost, reorder, generic) =>
    api('save', { entity: 'medicines', record: { name, generic_name: generic, sku, barcode: sku, unit: 'tablet', price, cost, reorder_level: reorder, category_id: cat.id, active: 1 } });
  const p = await medicine('Paracetamol 500mg', 'PAR-500', 12, 7, 20, 'Acetaminophen');
  const a = await medicine('Amoxicillin 250mg', 'AMO-250', 45, 30, 15, 'Amoxicillin');
  const d = await medicine('Diclofenac 50mg', 'DIC-050', 18, 10, 25, 'Diclofenac sodium');
  const o = await medicine('Omeprazole 20mg', 'OME-020', 60, 40, 10, 'Omeprazole');
  await medicine('Vitamin C 500mg', 'VIT-500', 25, 14, 30, 'Ascorbic acid');
  const supplier = await api('save', { entity: 'suppliers', record: { name: 'Kabul Health Supplies', phone: '0700 000 000', active: 1 } });
  const supplier2 = await api('save', { entity: 'suppliers', record: { name: 'Herat Medical Import', phone: '0780 000 000', active: 1 } });
  await api('register', { action: 'open', opening: 5000 });
  await api('purchase', { supplierId: supplier.id, invoiceNo: 'PUR-1001', paymentMethod: 'cash', items: [
    { medicineId: p.id, batchNo: 'P-2401', expiry: day(520), quantity: 400, cost: 7, locationId: 1 },
    { medicineId: a.id, batchNo: 'A-2402', expiry: day(300), quantity: 120, cost: 30, locationId: 1 },
    { medicineId: o.id, batchNo: 'O-2403', expiry: day(160), quantity: 60, cost: 40, locationId: 1 } ] });
  await api('purchase', { supplierId: supplier2.id, invoiceNo: 'PUR-1002', paymentMethod: 'credit', items: [
    { medicineId: d.id, batchNo: 'D-2404', expiry: day(24), quantity: 90, cost: 10, locationId: 1 },
    { medicineId: await api('save', { entity: 'medicines', record: { name: 'Empty Shelf 100mg', sku: 'EMP-100', unit: 'tablet', price: 5, cost: 3, reorder_level: 10, active: 1 } }).then(r => r.id), batchNo: 'E-2405', expiry: day(400), quantity: 6, cost: 3, locationId: 1 } ] });
  const customer = await api('save', { entity: 'customers', record: { name: 'Ahmad Karimi', phone: '0777 123 456', credit_limit: 5000, active: 1 } });
  await api('save', { entity: 'customers', record: { name: 'Zahra Noori', phone: '0700 654 321', credit_limit: 2000, active: 1 } });
  await api('sale', { items: [{ medicineId: p.id, quantity: 4 }, { medicineId: a.id, quantity: 2 }], paymentMethod: 'cash', accountId: 1 });
  await api('sale', { items: [{ medicineId: o.id, quantity: 2 }], paymentMethod: 'cash', accountId: 1 });
  await api('sale', { customerId: customer.id, items: [{ medicineId: d.id, quantity: 6 }], paymentMethod: 'credit' });
  await api('expense', { category: 'Rent', description: 'Shop rent', amount: 1200, method: 'cash', accountId: 1 });
  await api('expense', { category: 'Electricity', description: 'Power bill', amount: 260, method: 'cash', accountId: 1 });
  const employee = await api('save', { entity: 'staff', record: { name: 'Bilal Sadiqi', phone: '0744 000 111', position: 'Shop assistant', salary: 900, hired_on: day(-200), active: 1 } });
  await api('advance', { staffId: employee.id, amount: 200, method: 'cash', accountId: 1, note: 'Travel' });
  return true;
})()`;

/* Mark every row the demonstration wrote. The capture database is a fresh one,
   so everything outside the rows the program itself creates at setup belongs to
   the demonstration - marking by table is exact, and it catches the payment, the
   journal and the stock movement that point back at a sample sale. */
const DEMO_KEEP = ['settings','locations','accounts','users','audit_logs','password_resets','demo_rows'];
function markDemoRows() {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(directory, 'pharmacy.sqlite'));
  try {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    const mark = db.prepare('INSERT OR IGNORE INTO demo_rows(table_name,row_id) VALUES (?,?)');
    for (const { name } of tables) {
      if (DEMO_KEEP.includes(name)) continue;
      for (const row of db.prepare(`SELECT id FROM ${name}`).all()) mark.run(name, row.id);
    }
  } finally {
    db.close();
  }
}

app.whenReady().then(async () => {
  let win;
  await until(async () => {
    win = BrowserWindow.getAllWindows()[0];
    return win && (await win.webContents.executeJavaScript('!!window.pharmacy'));
  }, 'preload');
  const run = (code) => win.webContents.executeJavaScript(`(async()=>{${code}})()`);

  await until(() => win.webContents.executeJavaScript("!!document.querySelector('#auth-form')"), 'setup form');
  await run(`document.querySelector('[name=pharmacyName]').value='${WIZARD_NAME}';
    document.querySelector('[name=name]').value='Habib Khan';
    document.querySelector('[name=username]').value='admin';
    document.querySelector('[name=password]').value='ManualCapture123!';
    document.querySelector('#auth-form').requestSubmit(); return true;`);
  await until(() => win.webContents.executeJavaScript("!!document.querySelector('.app-shell')"), 'shell');
  // A little smaller than normal: the manual shows a whole screen at a time,
  // and 90% still keeps every label readable. The window is made taller than the
  // screen on purpose — Electron renders the extra rows for the picture, so a
  // page is not cut off in the middle of a table.
  win.setContentSize(1440, 900);
  await run("document.body.style.zoom='0.9'; return true;");
  await pause(600);

  // The demo data is best effort: a page that fails to open is still captured.
  try {
    await run(DEMO);
    // Every row that was just made is marked in demo_rows, so the screenshot
    // database can be emptied again exactly - the marks are never shipped.
    await markDemoRows();
  } catch (error) {
    console.log(`demo data: ${error.message}`);
  }
  await pause(800);

  /* A few pages open with an empty workspace. Showing the customer an empty
     screen teaches nothing, so the demo state for those pages is prepared the
     way a real user would leave it. Only presentation — nothing is invented. */
  const prepare = {
    // A till with a sale in progress: two medicines in the cart, a customer
    // chosen, the money entered. This is what the screen looks like in use.
    pos: `const type=(value)=>{const input=document.querySelector('#product-search');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
      for (const name of ['Paracetamol','Omeprazole']) {
        type(name);
        await new Promise(r=>setTimeout(r,700));
        const first=document.querySelector('#pos-results [data-product]:not([disabled])');
        if (first) first.click();
        await new Promise(r=>setTimeout(r,300));
      }
      const paid=document.querySelector('#pos-paid');
      if (paid) { paid.value='100'; paid.dispatchEvent(new Event('input',{bubbles:true})); }
      window.scrollTo(0,0); return true;`,
    // The closing form of the shift is the interesting part of the register page.
    register: `window.scrollTo(0,0); return true;`,
    settings: `window.scrollTo(0,0); return true;`,
  };

  const pages = require('../manual/build.js').pages.map(([key]) => key);
  for (const page of pages) {
    await run(`window.dispatchEvent(new CustomEvent('navigate',{detail:{page:'${page}'}})); return true;`);
    // Wait for the spinner to be replaced by real content.
    await until(() => win.webContents.executeJavaScript("!document.querySelector('#page-content .loading-state')"), `page ${page}`);
    if (prepare[page]) await run(prepare[page]);
    await pause(800);
    const image = await win.webContents.capturePage();
    fs.writeFileSync(path.join(shots, `${page}.png`), image.toPNG());
    console.log(`captured ${page}`);
  }

  // Windows keeps the Electron lockfile open for a moment: a leftover folder in
  // %TEMP% is harmless, a crash here is not.
  try {
    fs.rmSync(directory, { recursive: true, force: true });
  } catch {
    /* leave it to the operating system */
  }
  app.exit(0);
}).catch((error) => {
  console.error(`manual capture failed: ${error.stack || error.message}`);
  try {
    fs.rmSync(directory, { recursive: true, force: true });
  } catch {}
  app.exit(1);
});
