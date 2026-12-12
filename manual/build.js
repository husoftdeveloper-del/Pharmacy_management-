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

/* The PDF speaks Pashto and shows the dashboard only.
   The owner asked for two things at once: a printable guide in Pashto, and one
   picture - the dashboard - instead of a photograph of every screen. The HTML
   guide keeps its English text and its 22 screenshots; only the PDF uses these
   strings, so nothing that already worked is taken away. */
const PDF_TEXT = {
  title: 'ستاسو د درملتون د پروګرام کارولو لارښود',
  subtitle: 'لنډ او د عکسونو سره لارښود: هره پاڼه د څه لپاره ده، پروګرام څنګه نصب کړئ، او کله چې جواز پای ته ورسېږي څه وکړئ.',
  startTitle: 'له دې ځایه پیل کړئ',
  startLead: 'له یوه نوي کمپیوټر څخه تر لومړنۍ بل تر نهو ګامونو کې. یوازې لومړي ګام انټرنېټ ته اړتیا لري؛ نور هر څه بې انټرنېټه کار کوي.',
  screensTitle: 'هره پاڼه، یو په یو',
  screensLead: 'د چپ مینو په همدې ترتیب، تر څو لارښود د پرانیستي پروګرام سره تعقیب کړای شي.',
  faqTitle: 'هغه پوښتنې چې پیرودونکي کوي',
  faqLead: 'لنډ ځوابونه، په ساده ژبه.',
  footer: 'د درملتون مدیریت',
  screens: 'پاڼې',
  oneThing: 'یوه خبره چې باید په یاد وي:',
  oneThingBody: 'جواز هغه څه دي چې ثابتوي درملتون پروګرام اخیستی دی. د جواز فایل او شپږ توري کیلي په خوندي ځای کې وساتئ — او هره اونۍ د <b>ترتیبات ← بیک اپ</b> څخه بیک اپ واخلئ.',
  caption: 'ډشبورډ د کار په یوه عادي ورځ',
};

/* The same 22 screens, described in Pashto for the PDF. Same keys, same order -
   the tests compare the keys against the real menu, so a page added to the
   program cannot quietly fall out of the Pashto guide. */
const PS_PAGES = {
  dashboard: ['ډشبورډ', 'د ننوتلو وروسته پرانیستل کیږي. یوه پوښتنه ځوابوي: نن درملتون څنګه دی؟', 'د نن پلور، دې میاشتې، د زېرمې ارزښت او پاتې پورونه، بیا هر خبرداری (لږه زېرمه، نږدې ختمېدونکي درمل، وروستي پلور) او د اوو ورځو د پلور چارټ. هر بکس هغه پاڼه پرانیزي چې ریکارډونه پکې دي.'],
  pos: ['د پلور ځای', 'چټک او سم پلور؛ د ناروغ لپاره ډېر وخت.', 'درمل ولټوه یا بارکوډ سکین کړه، بیچ وټاکه، پیسې واخله او بل چاپ کړه.'],
  sales: ['د پلور تاریخ', 'هر بل او ورکړه، د هر یوه بېرته ورکړل شوې پیسې سره.', 'د بل شمېره، پیرودونکی، ټول مبلغ او پاتې برخه.'],
  returns: ['بېرته اخیستل', 'د پلور او پیرود بېرته راګرځول، د بل، مبلغ او لامل سره.', 'بېرته شوي درمل زېرمې ته راګرځي او حساب سم کیږي.'],
  customers: ['پیرودونکي', 'اوږدمهاله اړیکې جوړې کړه او د پیرودونکو پاتې پیسې تازه وساته.', 'نوم، تلیفون، پور حد او پاتې بیلانس.'],
  customerpayments: ['د پیرودونکو ورکړې', 'له پیرودونکو راغلې پیسې، د بل سره تړل شوې او رسید لري.', 'هره ورکړه په یوه بل پلي کیږي، نو پاتې پیسې سمې پاتې کیږي.'],
  register: ['د پیسو صندوق', 'خپله نوبت پرانیزه، د پیسو حرکتونه وګوره او ډاډ ترلاسه کړه.', 'د پرانیستلو پیسې، راوتلې او راغلې پیسې، او د پای شمېرنه.'],
  medicines: ['درمل', 'ستاسو د درملو لیست: نومونه، کوډونه، بیې او د بیا غوښتنې کچه.', 'هر درمل یوځل اضافه کړئ؛ پلور او زېرمه له همدې ځایه راځي.'],
  inventory: ['زېرمه', 'هر بیچ چې ستاسو په الماریو کې دی: اندازه، د ختمېدو نېټه، ځای او ارزښت.', 'د نږدې ختمېدونکو بیچونو خبرداری او د زېرمې ټول ارزښت.'],
  pricelist: ['د بیو لیست', 'یو چاپېدونکی لیست: په الماري کې اندازه، دواړه بیې او د هر درمل ګټه.', 'د بیو بدلولو یا د پیرودونکي لپاره د لیست چاپولو لپاره.'],
  printlabels: ['د برچسپ چاپ', 'درمل وټاکه، د برچسپونو شمېر وټاکه او په لویه اندازه یې چاپ کړه.', 'بارکوډ برچسپونه د اوسنۍ زېرمې له مخې.'],
  purchases: ['پیرودنې', 'زېرمه ترلاسه کړه، د عرضه کوونکو بلونه تعقیب کړه او بېرته راګرځول اداره کړه.', 'هر پیرود د بیچ، د ختمېدو نېټې او مقدار سره ثبت کیږي.'],
  suppliers: ['عرضه کوونکي', 'ستاسو عرضه کوونکي، بلونه او پاتې پیسې.', 'نوم، تلیفون، پاتې بیلانس او د پیرودنو تاریخ.'],
  supplierpayments: ['د عرضه کوونکو ورکړې', 'هغه پیسې چې عرضه کوونکو ته ورکړل شوې، د بل سره.', 'هره ورکړه په یوه بل پلي کیږي او رسید پاتې کیږي.'],
  expenses: ['لګښتونه', 'هر لګښت: کرایه، برېښنا، معاشونه، ترانسپورت.', 'د دې میاشتې او له پیل راهیسې ټولټال.'],
  ledger: ['دفتر او ګټه/تاوان', 'آیا درملتون واقعاً ګټه وکړه، نه یوازې پیسې واخیستې.', 'عاید، د درملو لګښت، لګښتونه او هغه ګټه چې ترې راځي.'],
  reports: ['راپورونه', 'هغه شمېرې چې د میاشتې په پای کې ورته اړتیا وي.', 'د پلور، پیرود، ختمېدو، زېرمې او ګټې راپورونه، هر یو د صادرولو وړ.'],
  employees: ['کارکوونکي', 'ټیم، معاش او هغه پېشکي چې لا باید بېرته راوګرځي.', 'کارکوونکی یوځل اضافه کړه؛ معاش له همدې ځایه اخیستل کیږي.'],
  salaries: ['معاشونه', 'د میاشتې معاش، صادرول او بیاکتنه.', 'زیاتوالی، کموالی او د پېشکي بېرته اخیستل په یو ګام کې.'],
  advances: ['د معاش پېشکۍ', 'هغه پیسې چې کارکوونکي ته د معاش له ورځې مخکې ورکول کیږي.', 'هره پېشکي ښکاره پاتې کیږي تر څو چې بشپړه بېرته راشي.'],
  audit: ['د کار ثبت', 'د مهمو کارونو دایمي، یوازې لوستل کېدونکی تاریخ.', 'چا څه وکړل او کله — کله چې یوه شمېره غلطه ښکاره شي.'],
  settings: ['ترتیبات', 'کارځای دې درملتون سره سم کړه.', 'اسعار، د لږې زېرمې او ختمېدو خبرداری، ژبه (انګلیسي، پښتو، دري)، ظاهر، بیک اپ او د کارکوونکو اجازې.'],
};

/* The nine steps and the questions, in Pashto, for the PDF. */
const PS_STEPS = [
  ['1', 'get-latest.bat دوه ځله کلیک کړه، نوې نسخه راځي', `د <b>get-latest.bat</b> فایل په ډیسکټاپ کې کېږده او دوه ځله یې کلیک وکړه. دا پروګرام تازه کوي او بیا نوی انسټالر <b>Pharmacy-Setup-build${build.replace('build.', '')}.exe</b> په همدې فولډر کې راکاږي. نور هیڅ نه ټکول کیږي او پخواني انسټالرونه نه ړنګیږي: هغه د <b>old</b> فولډر ته ځي.`],
  ['2', 'د درملتون انسټالر چلاوه', `له همدې فولډر څخه <b>Pharmacy-Setup-build${build.replace('build.', '')}.exe</b> دوه ځله کلیک کړه. جادوګر دوه څه غواړي: <b>د درملتون نوم</b> او <b>شپږ توري سریال کیلي</b>.`],
  ['3', 'ننوځه او اډمین جوړ کړه', 'په لومړي پیل کې د جادوګر نوم لا دمخه لیکل شوی وي. د اډمین حساب (کارن نوم او لږ تر لږه ۱۰ توري پاسورډ) جوړ کړه او درملتون پرانیستل کیږي.'],
  ['4', 'د جواز جنراتور انسټال کړه (په خپل کمپیوټر)', `یوازې هغه وخت چې درملتون جواز ته اړتیا لري: <b>Generator-Setup-${generator}.exe</b> په خپل کمپیوټر کې چلاوه — نه په درملتون کمپیوټر کې. دا جواز جوړوي: محصول، د پیرودونکي نوم او موده (۱ میاشت، ۳ میاشتې، ۶ میاشتې، ۱ کال) وټاکه او <b>Generate</b> کېکاږه.`],
  ['5', 'شپږ توري کیلي درملتون ته ولیکه', 'جنراتور د <code>AB12CD</code> په څېر کیلي ښیي. هغه کیلي او د جواز فایل چې جنراتور ساتي، هغه څه دي چې پیرودونکي ته اړتیا ده — په جادوګر کې یې ولیکه، یا کله چې جواز پای ته ورسېږي د ننوتلو په پاڼه کې <b>Renew Serial key</b> کې.'],
  ['6', 'درمل او عرضه کوونکي اضافه کړه', '<b>درمل</b> ← هر درمل د پلور بیې، لګښت او د بیا غوښتنې کچې سره اضافه کړه. <b>عرضه کوونکي</b> ← هغه شرکتونه چې درملتون ترې درمل اخلي.'],
  ['7', 'زېرمه ترلاسه کړه', '<b>پیرودنې</b> ← نوې پیرودنه ← عرضه کوونکی وټاکه، بیا هر درمل د بیچ شمېرې، د ختمېدو نېټې او مقدار سره. اوس زېرمه په پروګرام کې ده.'],
  ['8', 'پلور پیل کړه', '<b>د پلور ځای</b> ← درمل ولټوه ← بیچ وټاکه ← پیسې واخله ← بل چاپ کړه.'],
  ['9', 'شمېرو ته پام کوه', '<b>دفتر</b> ریښتینې ګټه ښیي، <b>راپورونه</b> هغه څه صادروي چې محاسب غواړي، او <b>ډشبورډ</b> مخکې له دې چې درمل خلاص شي خبرداری درکوي.'],
];

const PS_FAQ = [
  ['زما معلومات چېرې ساتل کیږي؟', 'یوازې پر همدې کمپیوټر، په یوه محلي ډیټابیس کې. هیڅ شی انټرنېټ ته نه لیږل کیږي؛ کله چې اړیکه ونه وي درملتون هماغسې کار کوي.'],
  ['بیک اپ یې څنګه واخلم؟', '<b>ترتیبات</b> ← <b>بیک اپ</b> د ډیټابیس یوه کاپي جوړوي چې په USB کې ساتلی شئ. هره اونۍ یې واخلئ.'],
  ['ډیټابیس پیرودونکي ته څنګه وسپارم؟', '<b>ترتیبات</b> ← <b>Data</b> ← <b>Save the database</b> ټول ډیټابیس په یوه کتلی شوې فایل کې ساتي چې هماغسې لیږل کیدای شي. په همدې پاڼه کې <b>Reset all data</b> دی، چې هر درمل، پلور، پیرودنه، لګښت، د کارکوونکو ریکارډ او د کار تاریخ ړنګوي او شمېرې بیا له ۱ پیلوي — لومړی بشپړ بیک اپ اخلي او د <b>RESET</b> کلمه ولیکل غواړي، خو ستاسو ننوتل، تنظیمات او جواز پاتې کیږي.'],
  ['جواز پای ته رسېدلی — اوس څه وکړم؟', 'له مالک څخه نوی جواز وغواړه. د ننوتلو په پاڼه کې <b>Renew Serial key</b> کېکاږه، نوی جواز ولیکه او مخکې ځه: درمل، پلور او پیرودونکي هماغسې پاتې کیږي.'],
  ['پیرودونکی ۱ میاشت واخلي او بیا ۱ کال ته بدل شي؟', 'هو. په جواز جنراتور کې د هغه پیرودونکي په قطار کې د <b>Actions</b> لاندې <b>✎ Edit</b> کېکاږه، نوې موده وټاکه او تایید کړه. جنراتور پیرودونکي ته وایي چې د نوي کیلي سره <b>Renew Serial key</b> وکړي؛ هیڅ شی بیا نه لیکل کیږي.'],
  ['په کومه ژبه پرانیستل کیږي؟', 'انګلیسي، پښتو یا دري — د پورتنۍ پټې له مخې، یا په <b>ترتیبات</b> کې ټاکل کیږي. ټول انټرفیس او چاپ شوي بلونه ورسره سم وي.'],
  ['آیا درملتون له بل کمپیوټر څخه کارولی شم؟', 'نن نه. دا د Windows ډیسکټاپ پروګرام دی او معلومات یې په همدې یوه کمپیوټر کې دي. د دوو کمپیوټرونو لپاره شبکه یا سرور ته اړتیا ده، چې بېل پروژه ده.'],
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

function build_(options = {}) {
  const ps = options.language === 'ps';
  const text = ps ? PDF_TEXT : null;
  const withShots = options.shots !== false;
  const t_ = (key, fallback) => (text ? text[key] : fallback);
  let real = 0;
  let pictures = 0;
  const shown = ps ? pages.map(([key]) => [key, ...PS_PAGES[key]]) : pages;
  const cards = shown.map(([key, title, what, how], index) => {
    // The PDF keeps one picture - the dashboard, in the opening block below - and
    // describes every other page in words.
    const shot = withShots ? picture(key, title) : { html: '', real: false };
    if (shot.real) real += 1;
    return `<section class="page-card" id="p-${key}">
      <header><span class="num">${index + 1}</span><h3>${esc(title)}</h3></header>
      <p class="what">${esc(what)}</p>
      ${shot.html}
      <p class="how">${esc(how)}</p>
    </section>`;
  }).join('\n');

  const stepsShown = ps ? PS_STEPS : steps;
  const faqShown = ps ? PS_FAQ : faq;
  const stepsHtml = stepsShown.map(([n, title, text]) => `<li><span class="step-n">${n}</span><div><h3>${esc(title)}</h3><p>${text}</p></div></li>`).join('\n');
  const faqHtml = faqShown.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join('\n');

  const lang = ps ? 'ps' : 'en';
  const dir = ps ? 'rtl' : 'ltr';
  // The one picture of the PDF: the dashboard, standing in the opening block.
  const cover = withShots ? '' : `<figure class="cover">${picture('dashboard', 'The dashboard').html}<figcaption>${esc(t_('caption', ''))}</figcaption></figure>`;
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Pharmacy Management ${esc(version)} — guide for the customer</title>
<style>
  :root{--primary:#07877b;--text:#172b3a;--muted:#6d7b8a;--border:#e8edf2;--bg:#f4f7fa;--surface:#fff;--soft:#e8f6f2}
  *{box-sizing:border-box}
  body{margin:0;font:15px/1.65 -apple-system,BlinkMacSystemFont,'Segoe UI',Tahoma,sans-serif;color:var(--text);background:var(--bg)}
  /* Pashto: the Windows fonts that really carry the letters, so the PDF is not
     full of empty boxes. */
  html[lang=ps] body{font-family:'Segoe UI','Noto Naskh Arabic','B Nazanin','Times New Roman',Tahoma,sans-serif;line-height:1.95}
  html[lang=ps] h1,html[lang=ps] h2,html[lang=ps] h3{letter-spacing:0;line-height:1.6}
  html[lang=ps] code{direction:ltr;unicode-bidi:embed}
  figure.cover{margin:0 0 24px;background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:16px 18px 12px;box-shadow:0 4px 18px #17344808}
  figure.cover img{display:block;width:100%;height:auto;border:1px solid var(--border);border-radius:11px;background:#fbfdfe}
  figure.cover figcaption{margin-top:9px;font-size:12px;letter-spacing:.4px;text-transform:uppercase;color:var(--muted)}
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
  <h1>${esc(t_('title','How to use your pharmacy program'))}</h1>
  <p>${esc(t_('subtitle','A short, picture-by-picture guide: what each page is for, how to set the program up on a new computer, and what to do when a licence ends.'))}</p>
  <div class="meta"><span>${ps ? 'نسخه' : 'Version'} ${esc(version)} · ${esc(build)}</span><span>${ps ? 'جنراتور' : 'Generator'} ${esc(generator)}</span><span>Windows 10 / 11</span><span>${pages.length} ${esc(t_('screens','screens'))}</span></div>
</div></header>
<div class="wrap">

  <h2>${esc(t_('startTitle','Start here'))}</h2>
  <p class="lead">${esc(t_('startLead','Nine steps from a new computer to the first invoice. Only step 1 needs the internet; everything after it works offline.'))}</p>
  <ol class="steps">${stepsHtml}</ol>
  <div class="box"><b>${esc(t_('oneThing','One thing to remember:'))}</b> ${t_('oneThingBody','the licence is what proves the pharmacy bought the program. Keep the licence file and the six-character key in a safe place — and take a backup from <b>Settings → Backup</b> every week.')}</div>

  ${cover}<h2>${esc(t_('screensTitle','Every screen, one by one'))}</h2>
  <p class="lead">${esc(t_('screensLead','The same order as the left menu, so the guide can be followed with the program open.'))}</p>
  <div class="toc">${shown.map(([key, title], i) => `<a href="#p-${key}"><span class="num">${i + 1}</span>${esc(title)}</a>`).join('')}</div>
  ${cards}

  <h2>${esc(t_('faqTitle','Questions customers ask'))}</h2>
  <p class="lead">${esc(t_('faqLead','Short answers, in plain words.'))}</p>
  ${faqHtml}

  <footer class="end"><span>${esc(t_('footer','Pharmaca — Pharmacy Management'))} ${esc(version)} (${esc(build)})</span><span>${ps ? `لارښود جوړ شو ${new Date().toISOString().slice(0, 10)} · ${real + (withShots ? 0 : 1)} عکس (ډﺵبورډ) او ${pages.length} پاڼې` : `Guide built ${new Date().toISOString().slice(0, 10)} · ${real} of ${pages.length} screens with a real screenshot`}</span></footer>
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
