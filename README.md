# Pharmaca — Pharmacy Management System

An offline Windows desktop application built with **pure HTML5, CSS3, Vanilla JavaScript (ES modules), Electron.js and SQLite**. No React, Next, Vue, Angular, TypeScript, JSX, Tailwind, frontend framework, CDN, or hosted database is used.

> This is a working first release of the modules listed below, not a claim of certified medical, tax, or accounting software. The earlier repository contained only a README, so the module list in the current request is the available specification. Review the operational boundaries before using it with real patients or money.

## Install on Windows

1. Open the repository's **Releases** page and download the installer from the latest successful Windows build:
   - `Pharmacy-1.0.1-x64.exe`: Setup installer, with Desktop and Start Menu shortcuts.
   - `Pharmacy-1.0.1-Portable.exe`: portable application.
2. Run the installer. These builds are **unsigned**; verify that you downloaded them from this repository. Windows SmartScreen may warn about an unknown publisher. A production deployment should use the organization's code-signing certificate.
3. **Enter your Pharmacy Name and your serial key.** The setup opens with Welcome → Software Activation → Installation Location → Install → Finish, and it asks on every run, including a reinstall or an upgrade. Type your pharmacy name, then the install key the seller generated in **Top In Tech License Generator** and copied with **Copy Install Key** (six characters, letters and digits, for example `7M2K4X`). A wrong or empty key keeps you on the page with the message *Invalid Serial Key! / Application Not Installed.* and nothing is installed. See [Setup serial key](#setup-serial-key) for the whole flow.
4. Launch **Pharmacy Management**.
5. Complete first-run setup: the pharmacy name you typed into the setup is already filled in (editable), so add your name, the administrator username, and a password of at least 10 characters. **There is no default password.**
6. Open Settings to fill in your profile, pharmacy details, receipt footer, notifications, language and theme.
7. Add categories, manufacturers, suppliers, customers, staff, and medicines.
8. Open the cash register with its actual opening float.
9. Receive a purchase to create batch stock. Then use Point of Sale.

The application does not need internet access after installation. Do not delete the application-data directory when upgrading.

## Setup serial key

The Pharmacy setup is gated by a key, so a copied `Pharmacy-Setup.exe` is useless without one.

1. On your own PC, open **Top In Tech License Generator** and sign in (`mynewpharmacy`).
2. Create the customer's licence: enter the customer name, the plan and the serial is signed with your private key.
3. The result card shows two things: the **serial key** (the licence, 170 characters, kept in the generator database) and the short **install key** (six characters, letters and digits mixed, `7M2K4X`, shown first, right under the button). Press **Copy Install Key**. The line under the key says the last day the customer may use the application: *The application stops at sign-in after 28 November 2026.* A Lifetime licence says it never stops. A **10 Minutes** licence prints the longer 12-character key (`ABC-123-456-789`), because six characters cannot hold a time of day.
4. Send the customer the setup file and that install key. One licence, one key: the key is derived from the serial, and the same serial always shows the same install key, so you can find it again in the licences table with the ⌨ button.
5. The customer runs the setup, types their pharmacy name and the key on the **Pharmacy Management Activation** page and presses **Continue**. The key is accepted with or without the dashes, in lower or upper case.

A wrong, invented or empty key shows

> **Invalid Serial Key!**
> **Application Not Installed.**

and the wizard stays on the same page: nothing is installed, nothing is written to the disk and the application folder is never created. **Cancel** closes the setup without installing anything.

**Every run of `Setup.exe` asks for the key** — the first installation, a repair, a reinstall, an upgrade, and an installation after the app was uninstalled on the same computer. The setup keeps no activation record anywhere (no registry value, no marker file, nothing readable that says "already activated"), so an earlier installation can never be used to skip the page. The only thing it writes is the licence file described below, which the application reads and a later setup never looks at. Silent installs (`setup.exe /S`) prove the key through the `PHARMACY_SETUP_KEY` environment variable and stop with exit code 2 when it is missing, wrong, or when the machine already has the application but no key is given.

The key is typed once, at install time. The setup then writes a small licence file next to the program and in `%APPDATA%\Pharmacy Management`:

```json
{ "version": 1, "key": "7M2K4X", "days": 696, "pharmacy": "Kabul Care Pharmacy" }
```

The key itself is the truth: the application reads the day (and, for a 10 Minute
licence, the minute) out of it. A new Serial key can also be added later from the
sign-in screen, without a new setup — see *Renewing without reinstalling* below. `pharmacy` is the name the customer typed into
the setup; the first-run screen offers it so nobody types the same name twice.
It is only a suggestion — the name is stored in the database when the owner
finishes the setup, and Settings → Pharmacy can change it at any time.

`days` is the last valid day counted from 2025-01-01 in UTC (the last three characters of the key carry the same number, so a hand-edited `days` cannot extend anything). The application reads that file and nothing else; the only key prompt it ever shows is the renewal on the sign-in screen described below.

**A licence that runs out stops the sign-in screen.** With a 10-Day plan the customer can sign in for ten days. With the generator's **10 Minutes** plan the same rule bites ten minutes after the key was issued — the quickest way to see the whole chain work without waiting a week. On the first moment after the end, sign-in is refused before the password is checked, with:

> Your Serial key has expired, please Renew Serial key on the Owner.

Settings → License also shows the **install key this computer holds** and *Valid until* — a date for day plans, a date and time (UTC) for the 10 Minutes plan — with the days or minutes left while the licence is running. A Lifetime licence (`L`) and both older key shapes never expire. The sign-in screen tells you *when* it ended and *which key* it was, under the message, so a 10 Minutes key that has simply run its course is never mistaken for a fault. When a machine holds more than one licence file (an older folder, a portable copy, a renewal), the app uses the one that lasts longest: a renewed key is never outvoted by an exhausted copy beside it.

### Renewing without reinstalling

When the sentence above appears, the pharmacist does not reinstall anything. The
sign-in screen shows one button, **Renew Serial key**:

1. Click it (or press Enter) — a form opens with **two fields only**.
2. Type the **Pharmacy name** and the **new Serial key** the owner sends (the
   whole `TIT1…` line; dashes, spaces and lower case are all fine).
3. Press Enter. The screen answers **Congratulation For the new Serial key** and
   the program starts the ordinary way, so the dashboard opens with the same
   database, sales, customers and password: nothing was installed, moved or
   deleted.

A renewal is checked before anything is written:

| Refused when | Why |
| --- | --- |
| the signature does not match the owner's key | the Serial key was edited, forged or printed by another generator |
| the serial has already ended | the owner has to print a new one |
| the serial ends before the licence on this computer | a renewal moves the end date forward; it never shortens a licence that still has time |

The public half of the owner's key pair makes the signature check possible. Copy
it once into the repository before a build, from the generator window
(**Copy public key**), so every setup carries it:

```powershell
# In Top In Tech License Generator: Source / Keys -> Copy public key
Set-Content -Path build\license-public.pem -Value (Get-Clipboard) -Encoding ascii
```

`build/license-public.pem` holds only the public key (it can verify a serial and
nothing else) and travels inside the installed payload; the private key never
leaves the owner's computer. A build made without the file still installs and
renews from the serial's own expiry, but then the issuer cannot be confirmed, so
ship the file.

### Getting the newest setup onto your own computer

**One file, one double-click.** Open
`https://github.com/husoftdeveloper-del/Pharmacy_management-/blob/main/installer/get-latest.bat`,
press **Download raw file**, put it in a folder of your own (for example
`Desktop\Pharmacy_Pro_installer\`), and double-click it. It downloads the newest
**Pharmacy setup** and **License Generator** right beside itself:

```
Pharmacy-Setup-build100.exe          <- install this on the pharmacy PCs
Generator-Setup-2.3.12.exe         <- install this on the owner's PC
old\                               <- any older copies, never deleted
```

That is the whole update: the setup is a release asset, so **no `git clone` and
no `git pull` is needed** to get a new build. The script asks GitHub which build
is newest, always downloads again (a copy already in the folder is replaced,
never skipped), and downloads through a `.part` file so a broken download never
destroys the setup that was already there. `-WithPortable` adds the portable
copy, `-KeepOld` keeps older files in place, `-Check` only reports which build it
would fetch, `-NoPause` closes the window by itself.

**Only if you keep a full checkout of the source** (`git clone`, for working on
the code): the same double-click pulls that checkout first (fast-forward only; it
refuses and lists them when there are unsaved changes; nothing is ever discarded)
and then downloads. `-NoPull` skips that step.

A report is always written beside the file as `get-latest-log.txt`; when
something fails the window prints it, including whether GitHub could be reached
at all.

### Sending a guide to the customer

`manual/pharmacy-management-guide.html` is **one file**: every screen of the
program with a real screenshot of it, the eight setup steps, and the questions
customers ask. Open it in a browser and print it, mail it as an attachment, or
copy it to a USB stick — it needs no internet, no image folder and no other file.

Regenerate it after a change to the application:

```powershell
npx electron scripts/capture-manual.js   # photographs every page (Windows, once)
npm test                                  # fails if the committed guide is stale
```

CI does both on every build and attaches the file to the release as
`Pharmacy-Guide-<version>-<build>.html`; `get-latest.bat` also downloads it beside
the two setup files.

### Changing a customer's duration from the Generator
### Changing a customer's duration from the Generator

When a customer bought **1 Month** and later pays for **1 Year**, the owner does
not print an unrelated key. In **Top In Tech License Generator** (2.3.12 and
later) the records table has an **✎ Edit** button in the **Actions** column:

1. click **✎** on the customer's row, choose **1 Year**, press **Change duration**;
2. the window prints the **new install key** — press **Copy Install Key**;
3. the customer presses **Renew Serial key** on the sign-in screen, types the
   pharmacy name and that key, presses Enter, and carries on with the same data;
4. the old serial is kept in the records, marked **Used**, noting which serial
   replaced it.

A serial is signed, so it is never edited in place: the Generator signs a new one
with the new expiry, and the application checks it like any other renewal (the new
licence must end later than the one on the computer, which is exactly what a
1 Month → 1 Year change does). The button is disabled once a row has been
re-issued, so the same licence cannot be handed two different durations.

### The countdown in Settings → License

The License tab shows the days that are left, right under the key, so nobody has
to work them out from a date. A customer with a 10-Day key sees:

| Day | The card reads |
| --- | --- |
| the day it is installed | **10 days left** · *Your Serial key expires on 2026-11-28* |
| the next day | **9 days left** — and so on, one less every day |
| the last valid day | **1 day left** · *Your Serial key expires today* |
| the day after | **Expired** — with the sentence and the Renew button on the sign-in screen |

The last three days turn amber, like a low-stock row, so a licence that is about
to end is noticed before it does. A licence for life shows **Lifetime**, and a
licence that ends at a time (the 10 Minutes plan) counts in **minutes**, refreshed
once a minute while the tab is open: a ten-minute key never says "1 day left".
The number comes from the same `license.js` arithmetic the sign-in screen uses, so
both can never disagree.

Deleting `license.json` does not restart a licence: the first time the application reads a valid licence it copies the same last valid day into its own database (`settings.licence_days`), and that copy decides when the file is gone. Losing the database means losing every sale, so the date cannot be reset without paying the price.

A damaged `license.json`, or a machine that never had one (a development run, a portable copy, an installation made before licences carried an expiry), is treated as no restriction, so an update never locks a paying pharmacy out. The check is repeated on every request, so closing and reopening the window does not help once the date has passed.

Every key shape this project has ever printed is accepted by the setup:

| Shape | Printed by | Expiry carried |
| --- | --- | --- |
| `7M2K4X` (6: 2 data + 3 day + 1 check) | generator 2.3.9 and later | the last valid day |
| `ABC-123-456` (9: 5 data + 3 day + 1 check) | generator 2.3.6 – 2.3.8 | the last valid day |
| `ABC-123-456-789` (12: 5 data + 3 day + 3 minute + 1 check) | the **10 Minutes** plan | the exact minute |
| `WXYZ-1234-5678-9ABC` (16) | generator 2.3.2 | none — read as lifetime |

The 6-character key is what the owner hands out: short enough to read over the
telephone, and it still carries the date, so a 10-Day licence prints a key that
says day 10. The 16-character shape was issued before keys carried a date, so it
is read as lifetime, and a key made by an older generator still installs.
`tests/installer.test.js` proves the setup and the generator agree about every
shape. If the customer pastes the long serial by mistake, the setup still refuses
it but adds a line saying the short install key is the one it wants.

The key check is a self-check, not cryptography: NSIS has no crypto library, so `build/installer.nsh`, `license.js` and `TopInTech-LicenseGenerator/lib/setupkey.js` share one small arithmetic check (same alphabet, same salt, same modulus) that refuses a mistyped key. A 6-character key is short by design — about one random guess in thirty-two passes the check — so it stops copying, not a determined person. Use the Setup installer together with the signed serial if you need a real gate. It stops casual copying; the signed 170-character serial in the generator remains the real licence record, and `tests/installer.test.js` proves both files accept and refuse exactly the same keys. If you want the setup to verify the Ed25519 signature of the full serial instead, that needs a cryptographic verifier shipped with the installer — say so and it can be added as a small helper executable.

The **Portable.exe** build is the same application without the setup wizard, so it does not ask for the key. Ship the Setup installer to customers and keep the portable build for your own testing on machines you control.

## Run the source

Requires **Node.js 22.13 or newer** and npm. Electron 39.8.10 is pinned in the lockfile. SQLite is provided by Electron/Node's built-in `node:sqlite`; there is no native third-party database addon to rebuild.

```powershell
git clone --branch arena/0746dde2-pharmacy-management https://github.com/husoftdeveloper-del/Pharmacy_management-.git Pharmacy_management-
cd .\Pharmacy_management-
npm ci
npm start
```

`npm ci` downloads Electron from GitHub, so installation requires internet access. On a managed network, allow the official Electron download host or configure your organization's approved Electron mirror. Do not disable TLS verification.

### Live-reload development mode

Install dependencies once, then start the app in development mode:

```powershell
npm ci
npm run dev
```

On Windows you can also double-click `dev.bat`; it installs dependencies if needed and starts live-reload mode.

While `npm run dev` is running:

- Save changes in `src/` (HTML, CSS, JavaScript, images) and the open window refreshes automatically after a short debounce. Read-only file access events are ignored, and the dev session is resumed after a renderer refresh, so normal page navigation does not log you out.
- Save changes to `main.js`, `preload.js`, `package.json`, or `database/` and the Electron app restarts automatically.
- Press `F5` or `Ctrl+R` to force a renderer refresh; press `F12` to toggle DevTools.
- Development mode uses a separate database folder, `Pharmacy Management Dev`, so experiments do not modify the installed production database. Complete first-run setup again in that dev profile if it is empty.
- Live reload is disabled in packaged Setup/Portable EXEs. To deliver a change to an installed app, build a new EXE with `npm run dist:win` and install it over the old one; application data is preserved.

### Build Windows EXEs

On Windows x64:

```powershell
npm ci
npm run check
npm test
npx electron tests/electron-smoke.js
npm run dist:win
```

Outputs are written to `release/`:

- Setup: `Pharmacy-1.0.0-x64.exe`
- Portable: `Pharmacy-1.0.0-Portable.exe`
- Checksum blockmaps and `latest.yml`

Electron Builder creates both targets. The installer permits per-user installation and an installation-directory choice. Uninstall does **not** delete application data. The portable EXE uses the same persistent application-data location; it is not a database-on-USB mode.

The GitHub workflow `.github/workflows/windows.yml` runs the checks, database tests, real Electron smoke test and Windows packaging on `windows-latest`. Successful builds on the session branch publish a prerelease with downloadable EXEs. Workflow artifacts also retain test results for 14 days. The build is unsigned.

## Included modules

| Area | Working functionality |
|---|---|
| Authentication | First-run administrator creation, salted scrypt password hashes, login throttling, a session that lasts until sign-out or the window closes, logout, active-user checks |
| Dashboard | Sales totals, seven-day chart, stock value, plus four clickable boxes side by side in one row (expenses this month, low stock, expiring soon, recent sales) that show a headline figure and open their module on click; boxes appear only for the permissions the signed-in role has |
| POS | Medicine/barcode/SKU search, stock-aware cart, FEFO batch allocation, prescription checks, server-calculated discounts/tax, cash/bank/credit sales, receipt PDF |
| Sales history | Date filters, invoice details, quantity-limited returns (restock/damaged choice, cash/bank refund or customer credit), PDF receipts, amount already returned per invoice |
| Returns | Separate module with two buttons — sales returns and purchase returns: invoice, customer/supplier, returned quantity, negative amount, refund method, reason; View the original document or start another return |
| Customers | Total customers and outstanding-credit cards, full-width search (name/phone/email), table of Name, Phone, Email, Credit Balance and Status with Edit and Payment per row, New Customer form (sidebar: Overview, right below Returns) |
| Customer payments | Four totals (credit sales, paid, returned, owed), **Balances** view with per-customer credit sales/paid/returned/balance/last payment plus search and “only with dues”, **History** view of every payment with allocation and user, and a Record Payment form |
| Medicines | Name, barcode and barcode type, generic name, brand, company, category, dosage form, unit, cost/price, reorder level and reorder quantity, Rx flag, storage instructions, active/inactive status, and an opening stock block (quantity, expiry, purchase price, selling price) that creates the first batch when the medicine is created; the calendar button on each row corrects that batch's expiry date, batch number or shelf after the fact, with the quantity left to purchases, sales and stock counts |
| Print labels | Pick medicines, add copies (or “copies = current stock”) and print a sheet of CODE128 barcode labels as a local PDF |
| Price list | A printable list of every active medicine with its shelf quantity, purchase price, selling price and profit per unit, searchable, with inline price editing (a pencil that appears on hover) and a one-click local PDF export |
| Inventory | Shelf stock per medicine with barcode search/scan, quantity, nearest expiry, and All stock / Low Stock / Out of Stock / Expiring Soon filters |
| Barcode | One-click unique barcode generation from the icon beside the input, instant preview, unique assignment, local CODE128-B SVG with checksum, printable PDF; keyboard-wedge scanner input in POS |
| Purchases | Supplier invoices, multi-item receiving, batch/expiry/cost/location, discounts, cash/bank/credit payment, purchase returns |
| Suppliers | Supplier name, contact person, phone, purchase count, total spent, last purchase date, status, with edit and payment actions |
| Supplier payments | Four totals (purchased / paid / credited / owed), Balances and History views, supplier search, an only-with-dues switch, and a Pay action per supplier |
| Expenses | New Expense form (category, description, amount, cash/bank account), this-month/total/entries totals, search, category and date filters, table with date, category, description, amount, recorded by and a detail dialog |
| Ledger & P&L | From/To range, P&L Statement and Transactions tabs, sales revenue, sale returns, net revenue, COGS, COGS returned, net COGS, operating expenses and net profit, with Cash In (what stayed in the drawer after any refund, with the refunded amount named underneath) / Cash Out / Net Cash Flow / Total Purchases cards and CSV/PDF export |
| Finance | Party payments, double-entry journals, profit and loss, trial balance |
| Employees | Team list with position, phone, monthly salary, join date and status; search plus an active/all filter; Active Employees and Monthly Payroll totals; New/Edit employee form |
| Monthly Salaries | Payroll table (base, additions, deductions, advance deduction, net pay, status, paid date), All Years / month / status filters, Pending rows for anyone not yet paid this month, Export PDF and an Issue Salary form |
| Salary Advances | Advance list with amount, remaining balance, reason and Active/Settled status, Outstanding Advances and Active Employees totals, and a New Advance form |
| Cash register | One shared open register, opening float, cash in/out, expected cash from ledger, counted close and over/short entry |
| Prescriptions | Patient/doctor/date/notes, PNG/JPEG/PDF attachment up to 5 MB, pending/dispensed/cancelled states, sale linkage |
| Reference data | Medicine categories, patients, manufacturers |
| Stock operations | Location transfers, signed stock adjustments, physical count sheets, count completion with stock/audit updates |
| Banking | System cash/bank accounts, additional bank accounts, accounting balances |
| Offers | Percentage/fixed discounts, minimum sale, date range, active flag; validated again at checkout |
| Reports | Nine tabs (Overview, Sales, Profit, Inventory, Expiry, Purchases, Expenses, Customers, Suppliers). Overview has a period picker, eight KPI cards and a revenue/profit trend chart. Every other tab has its own filter row (invoice/customer/cashier/status, medicine, category, expiry window), its own KPI boxes and its own table, with a live search and an Empty “No data for the selected filters.” state; the whole tab exports PDF and CSV |
| Users/permissions | Administrator, pharmacist, cashier, accountant defaults; per-module overrides; password changes; last-admin/self-demotion protection; an administrator always keeps every module, and sign-in never depends on a single module permission |
| Audit | Append-only application audit records, including logins, changes, transactions, exports and backups |
| Settings | Eight tabs — Profile (name, username, password), Pharmacy details, Receipt (Classic/Compact/Boxed template, paper size, copies, live preview), Notifications (low stock, out-of-stock, expiry, daily summary, sale sound, desktop alerts), Appearance (English/Pashto/Dari, light/dark), Users, Data backup/restore and License |
| Backup/restore | Consistent online SQLite backup, integrity/relationship/journal validation before restore, administrator-only restore, safety copy and restart |

## Daily workflow

1. **Open register:** enter the counted opening cash. Cash sales/payments require an open register.
2. **Receive stock:** add a supplier, medicine and purchase invoice. Every line needs a batch number, future expiry, quantity and unit cost. A batch already in stock cannot silently change cost; use a distinct batch for a different delivery cost.
3. **Sell:** scan a barcode or select a medicine. The server chooses the earliest-expiring unexpired batch. Expired stock is never sold. Rx medicines require a matching pending patient prescription.
4. **Take payments:** record customer/supplier payments from their screens or Finance. Payments allocate to the oldest outstanding invoices; any remainder reduces the opening balance.
5. **Returns:** open the original invoice, enter unreturned quantities and a reason. Sales can be restocked or written off. Purchase returns remove available batch stock. Refunds/credits and inventory accounting are recorded transactionally.
6. **Count stock:** start a location count, enter every batch count, save, then complete. Completion adjusts current stock and records the reason. Pause stock activity while counting.
7. **Close register:** count the drawer, compare with expected cash, and record the difference.
8. **Back up:** save a `.sqlite` backup to separate protected storage. Test restore on a spare installation.

## Renderer cache

Screens are served by the main process from `src/` with `cache-control: no-store`, and the session cache is cleared on launch, so a new build always replaces the old UI. If the dashboard ever looks outdated, check the `build.NN` label in the sidebar footer.

## Architecture

```text
.
├── package.json                 Electron Builder targets and scripts
├── package-lock.json            Pinned development dependencies
├── main.js                      Window lifecycle, trusted IPC, native dialogs, restore
├── preload.js                   Narrow contextBridge API; session token stays here
├── database/
│   ├── schema.sql               SQLite tables, constraints, indexes, audit triggers
│   ├── database.js              Connection, scrypt, transactions, backup validation
│   ├── catalog.js               Server-owned entity fields and role defaults
│   ├── service.js               Business rules and transactional module services
│   ├── barcode.js               Local CODE128-B generator
│   └── pdf.js                   Electron printToPDF (no PDF framework)
├── src/
│   ├── pages/                   37 module HTML files + matching JavaScript modules
│   ├── components/              Reusable Vanilla JS forms, tables, dialogs, documents
│   ├── styles/                  Shared design system and per-page stylesheet files
│   ├── scripts/                 Shell, API adapter, navigation, translations
│   └── assets/                  Local-only assets (pharmacy-logo.png)
├── build/                       Logo icon: icon.ico (16/24/32/48/64/128/256), icon.png, icon.svg
├── tests/                       Database invariants and Electron smoke test
├── scripts/check.js             Syntax and technology-rule checks
└── .github/workflows/windows.yml
```

The shared shell loads each page's HTML and JavaScript module. Reusable record screens share a form/table component; complex workflows have dedicated modules. Shared visual rules live in `base.css` and `pages.css`; each page's own rules live in its `src/styles/<page>.css` file, which `navigate()` links in when the page opens.

### Security boundaries

- Renderer: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- Preload exposes one allowlisted request method, not `ipcRenderer`, Node, filesystem, or SQL.
- Main accepts requests only from the application window's exact trusted page URL.
- Session tokens are random 256-bit values held in the preload closure and main-process session map, not localStorage.
- Every business operation checks the current active user and permissions in the main process.
- Table/field identifiers come from server-owned catalogs; values use prepared statements.
- Renderer totals are never authoritative. Checkout recalculates prices, discounts, tax, credit and stock.
- Stock/financial operations use immediate SQLite transactions and rollback on failure.
- Passwords use random salts and scrypt (`N=32768, r=8, p=1`); plaintext passwords are not stored or audited.
- CSP blocks remote scripts, frames, objects and connections. New windows/navigation and browser permissions are denied.
- Audit records have database triggers preventing update/delete through the application connection.

**Not a compliance certification:** SQLite files, backups and safety copies are not encrypted. Use Windows access controls, BitLocker/another encrypted volume, restricted backup access, and appropriate patient-data policies. A local administrator with filesystem access can bypass application-level audit protections. There is no central password-recovery service; keep a second trusted administrator and protected backups.

### Persistent data

Electron's `app.getPath('userData')` stores `pharmacy.sqlite`. On a normal Windows installation the directory is:

```text
C:\Users\<you>\AppData\Roaming\Pharmacy Management\
```

SQLite WAL files may exist while running. Use the in-app Backup command rather than copying only the live `.sqlite` file. Restore validates the candidate, keeps a `.before-restore-<timestamp>` safety copy, replaces the database, and restarts. Backups include sensitive attachments and password hashes.

## Verification

```powershell
npm run check
npm test
npx electron tests/electron-smoke.js
```

Database tests cover setup/passwords/permissions, purchases, FEFO sales, stock conservation, credit limits, payment allocation, sales/purchase returns, expenses, advances/salaries, transfers, adjustments, stock counts, offers, Rx attachments, register reconciliation, audit immutability, search escaping, barcode generation, backup integrity and balanced journals.

The Electron smoke test launches the real desktop application against a temporary database, checks renderer Node isolation, visits every module, exercises POS, generates a PDF, checks persistence after logout/login and verifies Pashto RTL/dark preferences. It writes screenshots and a result file to ignored `artifacts/`. Native file-picker interactions and installer execution still require the Windows acceptance checklist below.

## Operational boundaries / next phases

This release implements the listed modules as an integrated local application. The following are deliberate boundaries, not hidden claims:

- Single-pharmacy, one shared cash session; multiple stock locations are supported, but there is no multi-tenant/cloud synchronization.
- Whole-unit inventory quantities; no decimal pack conversion, serial numbers, controlled-drug registers, drug-interaction checking, or clinical decision support.
- One payment method per invoice; no split tender, cash change/tender workflow, payment cards/gateway integration, or automatic bank reconciliation.
- Cash-register expected cash tracks the system Cash account. Bank accounts have journals and balances but no statement import.
- Batch cost is preserved for in-stock batches. This is batch-cost accounting, not a weighted-average or FIFO perpetual cost revaluation system.
- P&L uses posted income/expense accounts. There is no period lock, tax filing, certified payroll, statutory accounting localization, or accountant-approved chart migration.
- Reports show up to 500 recent history rows; use date filters for older records. Reference selectors load up to 1,000 records and batch selectors up to 2,000; larger deployments need paged selectors.
- PDF export uses native Save dialogs. Receipt PDFs use A4, not thermal-printer-specific layouts. CSV is also available for reports.
- Core navigation, forms and common actions are translated into English, Pashto and Dari with RTL layout. Some advanced explanations and database-entered business values remain English/original text; professional translation review is recommended.
- Barcode output is CODE128-B, not EAN/UPC or GS1 DataMatrix. Validate print size and scanner compatibility.
- No sample patients, medicines, sales or credentials are inserted. The database starts empty except for reference accounts, settings and Main pharmacy.
- Schema creation is idempotent for this first release. Future schema changes require explicit versioned migrations before upgrading a production database.

Before production: have a pharmacist/accountant review workflows and reports, test the actual scanner/printer, perform a restore drill, configure encrypted storage and backups, and complete a supervised parallel-run period.

## Windows acceptance checklist

- [ ] Install Setup EXE; verify Desktop and Start Menu shortcuts.
- [ ] Create administrator; close/reopen and verify login/data persistence.
- [ ] Receive stock; complete cash and credit sales; print receipt PDF.
- [ ] Test return, customer payment, supplier payment, expense and salary advance.
- [ ] Close/reconcile register; test a restricted cashier account.
- [ ] Switch English/Pashto/Dari and light/dark themes.
- [ ] Back up, restore into a test installation, verify counts and balances.
- [ ] Upgrade without deleting application data; verify the portable EXE separately.

## Source and downloads

Repository: <https://github.com/husoftdeveloper-del/Pharmacy_management->

Session branch: `arena/f53501dc-pharmacy-management`

Windows binaries are published under **Releases** by the verified build workflow. Source ZIP/TAR links on each release are generated by GitHub. `node_modules`, local databases, test artifacts and `release` output are intentionally excluded from Git.
