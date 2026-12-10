'use strict';
/**
 * Builds the customer-facing manual: manual/pharmacy-management-guide.html
 *
 * It is ONE self-contained file — every screenshot is embedded as a data URI —
 * so the owner can send it to a customer as an e-mail attachment or put it on a
 * USB stick, and it opens with no internet connection at all.
 *
 * The screenshots are taken from the real application by scripts/capture-manual.js
 * on Windows (in CI). Without them the build still succeeds and each page shows
 * a labelled placeholder, so the file can never claim to show something it does
 * not have.
 *
 * Usage: node manual/build.js
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const shots = path.join(__dirname, 'screenshots');
const out = path.join(__dirname, 'pharmacy-management-guide.html');

const versionFile = fs.readFileSync(path.join(root, 'src/scripts/version.js'), 'utf8');
const version = versionFile.match(/APP_VERSION='([^']+)'/)[1];
const build = versionFile.match(/APP_BUILD='([^']+)'/)[1];
const generator = JSON.parse(fs.readFileSync(path.join(root, 'TopInTech-LicenseGenerator/package.json'), 'utf8')).version;

/** One block: heading, one sentence of what the page is for, and its picture. */
const pages = [
  ['dashboard', 'The dashboard', 'Opens after signing in. It answers one question: how is the pharmacy doing today?', 'Today\'s sales, this month, stock value and receivables, then one box per warning (low stock, expiring medicine, recent sales) and a seven-day sales chart. Every box opens the page that holds the records.'],
  ['pos', 'Point of sale', 'Sells a medicine in a few seconds, at the counter.', 'Scan or search a medicine, choose the batch, take payment (cash, bank or credit) and print the invoice.'],
  ['sales', 'Sales and invoices', 'Every sale ever made, with the amount already returned on each invoice.', 'Search by invoice or customer, open a sale to print it again, or start a return from here.'],
  ['returns', 'Sales and purchase returns', 'What came back, and why — with the invoice it belongs to.', 'Each return shows the invoice, the amount and the reason, so the stock and the money agree.'],
  ['customers', 'Customers', 'Who buys on credit, and what they still owe.', 'Balances, credit limit, phone and the full history of each customer.'],
  ['customerpayments', 'Customer payments', 'Money received from customers, applied to the right invoices.', 'Take a payment, choose which invoices it settles, and print the receipt.'],
  ['register', 'Cash register', 'Opens the shift and reconciles the cash drawer at the end of it.', 'Opening cash, money in and out during the day, and the closing count.'],
  ['medicines', 'Medicines', 'The catalogue: names, generic names, codes, prices and reorder levels.', 'This is where a new medicine is added, and where its sale price and cost are set.'],
  ['inventory', 'Inventory', 'Every batch on the shelves: quantity, expiry, location and the money it represents.', 'The stock value of the pharmacy is the sum of this page.'],
  ['pricelist', 'Price list', 'One printable sheet with shelf quantity and both prices on each medicine.', 'Use it at the counter when a customer asks for a price.'],
  ['printlabels', 'Barcode labels', 'Prints shelf and product labels in bulk.', 'Choose the medicines, set how many labels are needed and print.'],
  ['purchases', 'Purchases', 'Stock received from suppliers, with the invoice and what is still owed.', 'A purchase fills the batches that the point of sale then sells.'],
  ['suppliers', 'Suppliers', 'The partners the pharmacy buys from, and their outstanding balance.', 'Phone, address and every invoice from that supplier.'],
  ['supplierpayments', 'Supplier payments', 'Money paid to suppliers, with invoice allocation and receipt history.', 'Pay one invoice or several, and keep the receipt.'],
  ['expenses', 'Expenses', 'Every cost: rent, electricity, salaries paid out, transport.', 'Totals for this month and since the pharmacy started.'],
  ['ledger', 'Ledger (profit and loss)', 'Whether the pharmacy actually made money, not only took money.', 'Revenue, cost of goods, expenses, and the profit that follows from them.'],
  ['reports', 'Reports', 'The numbers a shopkeeper needs at the end of the month.', 'Sales, purchases, expiry, stock and profit reports, each exportable.'],
  ['employees', 'Employees', 'The team, their salary and any advance they still have to repay.', 'Add an employee once; the payroll reads from here.'],
  ['salaries', 'Salaries', 'The monthly payroll, issued and reviewed.', 'Additions, deductions and advance recovery are applied in one step.'],
  ['advances', 'Salary advances', 'Money given to a team member before payday.', 'Each advance stays visible until it is fully recovered.'],
  ['audit', 'Activity log', 'A permanent, read-only history of important actions.', 'Who did what, and when — useful when a number looks wrong.'],
  ['settings', 'Settings', 'Makes the workspace match this pharmacy.', 'Currency, low-stock and expiry warnings, language (English, Pashto, Dari), theme, backups and staff permissions.']
];

const steps = [
  // The first thing a new owner does is get the newest program on the Desktop —
  // one file, one double click. The licence comes after the program is there.
  ['1', 'Double-click get-latest.bat, and the newest version arrives', `Put <b>get-latest.bat</b> on the Desktop and double-click it. It pulls the newest program and then downloads the newest installer, <b>Pharmacy-Setup-build${build.replace('build.', '')}.exe</b>, into the same folder, named <code>Pharmacy_${version}</code>. Nothing else is pressed and nothing older is deleted: the previous installers stay in the <b>old</b> folder.`],
  ['2', 'Run the Pharmacy setup', `Double-click <b>Pharmacy-Setup-build${build.replace('build.', '')}.exe</b> from that folder. The wizard asks for two things: <b>Enter your Pharmacy Name</b> and the <b>six-character serial key</b>.`],
  ['3', 'Sign in and create the administrator', 'On first start the name from the wizard is already filled in. Create the administrator account (username and a password of at least 10 characters) and the pharmacy opens.'],
  ['4', 'Install the License Generator (on your own computer)', `Only when the pharmacy needs a licence: run <b>Generator-Setup-${generator}.exe</b> on your computer — not on the pharmacy's. It creates the licence: choose the product, the customer name and how long the licence lasts (1 month, 3 months, 6 months, 1 year), then press <b>Generate</b>.`],
  ['5', 'Copy the six-character key to the pharmacy', 'The generator shows an install key such as <code>AB12CD</code>. That key, plus the licence file the generator saves, is what the customer needs — write it in the wizard, or in <b>Renew Serial key</b> on the sign-in screen when a licence ends.'],
  ['6', 'Add the medicines and the suppliers', '<b>Medicines</b> → add each medicine with its sale price, cost and reorder level. <b>Suppliers</b> → add the companies the pharmacy buys from.'],
  ['7', 'Receive the stock', '<b>Purchases</b> → new purchase → choose the supplier, then each medicine with its batch number, expiry date and quantity. The stock is now on the shelves in the app.'],
  ['8', 'Start selling', '<b>Point of sale</b> → search the medicine → choose the batch → take the money → print the invoice.'],
  ['9', 'Watch the numbers', '<b>Ledger</b> shows the real profit, <b>Reports</b> exports what an accountant asks for, and the <b>Dashboard</b> warns before a medicine runs out.']
];

const faq = [
  ['Where is my data stored?', 'On this computer only, in a local database. Nothing is sent to the internet; the pharmacy keeps working when the connection is down.'],
  ['How do I back it up?', '<b>Settings</b> → <b>Backup</b> writes a copy of the database that you can keep on a USB stick. Do it every week.'],
  ['How do I hand the database to the client?', '<b>Settings</b> → <b>Data</b> → <b>Save the database</b> writes the whole database into one file, checked before it is handed over, which can be sent to the client as it is. The same tab has <b>Reset all data</b>, which deletes every medicine, sale, purchase, expense, staff record and the activity history, and starts the numbers again at 1 — it writes a full backup first and asks you to type RESET, while your sign-in, settings and licence stay exactly as they are.'],
  ['The licence has run out — what now?', 'Ask the owner for a renewed licence. On the sign-in screen press <b>Renew Serial key</b>, paste the new licence and continue: the medicines, sales and customers stay exactly as they were.'],
  ['Can a customer buy 1 month and later move to 1 year?', 'Yes. In the License Generator press <b>✎ Edit</b> in the <b>Actions</b> column of that customer\'s row, choose the new duration and confirm. The generator asks the customer to press <b>Renew Serial key</b> with the new key; nothing is re-entered.'],
  ['Which language does it open in?', 'English, Pashto (پښتو) or Dari (دری) — switched from the top bar, or chosen in <b>Settings</b>. The whole interface and the printed invoices follow it.'],
  ['Can the pharmacy be used from a second computer?', 'Not today. This is a Windows desktop application with its data on the one computer it is installed on. Two computers need either a shared network installation or a server, which is a separate project.']
];

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** A screenshot as a data URI, or a clearly labelled placeholder. */
function picture(key, title) {
  for (const ext of ['png', 'jpg', 'webp']) {
    const file = path.join(shots, `${key}.${ext}`);
    if (!fs.existsSync(file)) continue;
    const type = ext === 'jpg' ? 'jpeg' : ext;
    return { html: `<img src="data:image/${type};base64,${fs.readFileSync(file).toString('base64')}" alt="${esc(title)}">`, real: true };
  }
  return {
    html: `<div class="shot-missing"><strong>${esc(title)}</strong><span>Screenshot not captured for this build.</span></div>`,
    real: false,
  };
}

function build_() {
  let real = 0;
  const cards = pages.map(([key, title, what, how], index) => {
    const shot = picture(key, title);
    if (shot.real) real += 1;
    return `<section class="page-card" id="p-${key}">
      <header><span class="num">${index + 1}</span><h3>${esc(title)}</h3></header>
      <p class="what">${esc(what)}</p>
      ${shot.html}
      <p class="how">${esc(how)}</p>
    </section>`;
  }).join('\n');

  const stepsHtml = steps.map(([n, title, text]) => `<li><span class="step-n">${n}</span><div><h3>${esc(title)}</h3><p>${text}</p></div></li>`).join('\n');
  const faqHtml = faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join('\n');

  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Pharmacy Management ${esc(version)} — guide for the customer</title>
<style>
  :root{--primary:#07877b;--text:#172b3a;--muted:#6d7b8a;--border:#e8edf2;--bg:#f4f7fa;--surface:#fff;--soft:#e8f6f2}
  *{box-sizing:border-box}
  body{margin:0;font:15px/1.65 -apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,sans-serif;color:var(--text);background:var(--bg)}
  .wrap{max-width:1080px;margin:0 auto;padding:0 26px 70px}
  header.top{background:linear-gradient(135deg,#0b3d40,#07877b);color:#fff;padding:54px 0 46px;margin-bottom:34px}
  header.top .wrap{padding-bottom:0}
  .brandline{display:flex;align-items:center;gap:12px;font-weight:700;letter-spacing:.4px}
  .cross{width:42px;height:42px;border-radius:12px;background:#20aa94;display:grid;place-items:center;font-size:24px;font-weight:600}
  h1{font-size:38px;line-height:1.2;margin:22px 0 12px;letter-spacing:-1px}
  header.top p{margin:0;color:#cfeae6;font-size:16px;max-width:720px}
  .meta{margin-top:18px;display:flex;gap:18px;flex-wrap:wrap;font-size:13px;color:#a9d8d2}
  h2{font-size:24px;letter-spacing:-.5px;margin:48px 0 6px}
  h2+p.lead{color:var(--muted);margin:0 0 22px}
  ol.steps{list-style:none;margin:0;padding:0;display:grid;gap:14px}
  ol.steps li{display:flex;gap:16px;background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:18px 20px}
  .step-n{flex:0 0 34px;height:34px;border-radius:50%;background:var(--soft);color:var(--primary);font-weight:700;display:grid;place-items:center}
  ol.steps h3{margin:2px 0 4px;font-size:15px}
  ol.steps p{margin:0;color:var(--muted);font-size:14px}
  code{background:#eef2f6;border-radius:5px;padding:1px 6px;font-size:13px}
  .toc{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px;margin:18px 0 6px}
  .toc a{display:flex;gap:9px;align-items:center;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:10px 13px;color:var(--text);text-decoration:none;font-size:13px}
  .toc a:hover{border-color:var(--primary);color:var(--primary)}
  .toc .num{color:var(--primary);font-weight:700;font-size:12px;min-width:18px}
  .page-card{background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:22px 24px 20px;margin-bottom:20px;box-shadow:0 4px 18px #17344808}
  .page-card header{display:flex;align-items:center;gap:11px;margin-bottom:8px}
  .page-card .num{width:26px;height:26px;border-radius:8px;background:var(--soft);color:var(--primary);display:grid;place-items:center;font-size:12px;font-weight:700}
  .page-card h3{margin:0;font-size:18px;letter-spacing:-.3px}
  .page-card .what{margin:0 0 14px;color:var(--muted);font-size:14px}
  .page-card img{display:block;width:100%;height:auto;border:1px solid var(--border);border-radius:11px;background:#fbfdfe}
  .shot-missing{border:2px dashed var(--border);border-radius:11px;padding:34px 18px;text-align:center;color:var(--muted);background:var(--bg)}
  .shot-missing strong{display:block;color:var(--text);margin-bottom:4px}
  .page-card .how{margin:13px 0 0;font-size:13.5px;color:#3d5666}
  details{background:var(--surface);border:1px solid var(--border);border-radius:11px;padding:14px 18px;margin-bottom:10px}
  details summary{cursor:pointer;font-weight:600}
  details p{margin:10px 0 0;color:var(--muted)}
  .box{background:#fffaf0;border:1px solid #f0dfbc;border-radius:12px;padding:16px 20px;margin:18px 0;font-size:14px}
  footer.end{margin-top:46px;padding-top:20px;border-top:1px solid var(--border);color:var(--muted);font-size:13px;display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap}
  @media print{body{background:#fff}header.top{padding:26px 0}.page-card,details,ol.steps li{break-inside:avoid;box-shadow:none}.toc{display:none}h2{break-after:avoid}}
  @media(max-width:640px){h1{font-size:28px}.wrap{padding:0 16px 50px}}
</style>
</head>
<body>
<header class="top"><div class="wrap">
  <div class="brandline"><span class="cross">+</span> PHARMACA · MANAGEMENT SYSTEM</div>
  <h1>How to use your pharmacy program</h1>
  <p>A short, picture-by-picture guide: what each page is for, how to set the program up on a new computer, and what to do when a licence ends.</p>
  <div class="meta"><span>Version ${esc(version)} · ${esc(build)}</span><span>Generator ${esc(generator)}</span><span>Windows 10 / 11</span><span>${pages.length} screens</span></div>
</div></header>
<div class="wrap">

  <h2>Start here</h2>
  <p class="lead">Nine steps from a new computer to the first invoice. Only step 1 needs the internet; everything after it works offline.</p>
  <ol class="steps">${stepsHtml}</ol>
  <div class="box"><b>One thing to remember:</b> the licence is what proves the pharmacy bought the program. Keep the licence file and the six-character key in a safe place — and take a backup from <b>Settings → Backup</b> every week.</div>

  <h2>Every screen, one by one</h2>
  <p class="lead">The same order as the left menu, so the guide can be followed with the program open.</p>
  <div class="toc">${pages.map(([key, title], i) => `<a href="#p-${key}"><span class="num">${i + 1}</span>${esc(title)}</a>`).join('')}</div>
  ${cards}

  <h2>Questions customers ask</h2>
  <p class="lead">Short answers, in plain words.</p>
  ${faqHtml}

  <footer class="end"><span>Pharmaca — Pharmacy Management ${esc(version)} (${esc(build)})</span><span>Guide built ${new Date().toISOString().slice(0, 10)} · ${real} of ${pages.length} screens with a real screenshot</span></footer>
</div>
</body>
</html>`;
}

if (require.main === module) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // Written with Unix line endings on purpose: the file is compared byte for
  // byte by the tests and by CI, and Windows would otherwise rewrite every line.
  fs.writeFileSync(out, build_().replace(/\r\n/g, '\n'), 'utf8');
  const size = (fs.statSync(out).size / 1048576).toFixed(2);
  const real = pages.filter(([key]) => ['png', 'jpg', 'webp'].some((ext) => fs.existsSync(path.join(shots, `${key}.${ext}`)))).length;
  console.log(`wrote ${path.relative(root, out)} (${size} MB, ${real}/${pages.length} real screenshots)`);
}

module.exports = { build: build_, pages };
