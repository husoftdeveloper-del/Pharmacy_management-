## Build 71 — version 1.0.1 so the icon build cannot be confused with the old one

Build 70 shipped as `Pharmacy-1.0.0-x64.exe`, the same file name as build 69, so
an old download (or a cached Explorer icon for the same path) could still be
installed and keep showing the previous icon. The version is now 1.0.1 and the
build label build.71: the files, the release tag and the shortcut target are all
unmistakably new.

- **Setup**: `Pharmacy-1.0.1-x64.exe`
- **Portable**: `Pharmacy-1.0.1-Portable.exe`
- **Release**: https://github.com/husoftdeveloper-del/Pharmacy_management-/releases/tag/v1.0.1-build.71

Icon wiring is unchanged from build 70 (`build/icon.ico` from the uploaded logo
for the setup, uninstaller, setup header, installed exe, desktop and Start-menu
shortcuts and the taskbar; `build/icon.png` for the window). Application pages,
UI, database, IPC and features are untouched.

If Windows still paints an old icon after installing, it is the icon cache, not
the build: close the app, delete the old shortcuts and reinstall, then run
`ie4uinit.exe -show`, or restart Explorer.

## Build 70 — the owner's uploaded logo is the icon everywhere

- **Setup**: `Pharmacy-1.0.0-x64.exe` — 103,020,649 B, sha256 `de6ca4e80a47b2a6bc2d81447eef4a7b8335cc5009a49ac8e52bb5005f984b2c`
- **Portable**: `Pharmacy-1.0.0-Portable.exe` — 94,750,375 B, sha256 `2ffec1d86d57f5eb97dfb4a6e24598c1a863be9d9c81bfafd37ba77444ee45c5`
- **Release**: https://github.com/husoftdeveloper-del/Pharmacy_management-/releases/tag/v1.0.0-build.70
- **CI**: run 43826673514 — check, 43/43 tests, Electron smoke, installer build and release publishing all passed.

The icon set was rebuilt from the logo image the owner uploaded
(`image-2.jpeg`, 736x736). Only the white margin was cropped to the artwork's
own bounding box and 4 % breathing space was added; the drawing, colours and
proportions are untouched.

| Place | File |
| --- | --- |
| Setup.exe, uninstaller, setup header | `build/icon.ico` (`nsis.installerIcon`, `nsis.uninstallerIcon`, `nsis.installerHeaderIcon`) |
| Program file (installed exe), desktop/Start-menu shortcuts, taskbar button | `build/icon.ico` (`win.icon`, stamped into the exe) |
| Window and taskbar icon at runtime | `build/icon.png` (512 px, now shipped inside the app) |

Icon frames: 16, 24, 32, 48, 64, 128, 256 px, 32-bit.

What was wrong in build 69: `win.signAndEditExecutable` was `false`, so
electron-builder skipped resource editing ("executable resource editing and code
signing skipped") and the exe kept the **default Electron icon**; `build/icon.png`
had also been replaced by an 11 KB placeholder. Build 70 removes that flag (code
signing is still skipped with `signExecutable: false`, which needs no
certificate), regenerates the PNG from the logo, points the NSIS installer,
uninstaller and header at the same ICO, and ships `build/icon.png` in the package
so the window icon resolves after installation. `tests/icon.test.js` now fails the
build if any of that regresses.

Application pages, UI, database, IPC and features were not touched; the only
code change is the visible build label (`build.70`).

## Build 69 — the delivered pharmacy logo is the application icon

- **Setup**: `Pharmacy-1.0.0-x64.exe` — 102,734,059 B, sha256 `bde39472c6adc9b8e4d37c7928c724f8c67678422b84bbcc317cc542b52104b0`
- **Portable**: `Pharmacy-1.0.0-Portable.exe` — 94,544,255 B, sha256 `1eefe0702373d2c36bd436033ee82e8257dfd5f961ea2c2298762292f27290ba`
- **Release**: https://github.com/husoftdeveloper-del/Pharmacy_management-/releases/tag/v1.0.0-build.69
- **CI**: run 43710517158 — check, 40/40 tests, Electron smoke, installer build and release publishing all passed. The follow-up step that copies the installer into `src/pages/` failed to push in that run, so the downloadable files come from the release above.

The icon the owner supplied (leaf, capsule and cross) replaces the old placeholder
everywhere Windows shows one:

| Place | File |
| --- | --- |
| Installer, program file, desktop shortcut, taskbar | `build/icon.ico` (16, 32, 48, 64, 128, 256 px) |
| Window icon in `main.js` | `build/icon.png` |
| Page icon | `src/assets/pharmacy-logo.png` + `<link rel="icon">` in `src/pages/index.html` |

No application code, database schema, dependency or installer setting changed:
`package.json` already pointed `win.icon` at `build/icon.ico`, so the new build
picks the logo up through that existing setting.

# Pharmacy Management — delivery

## Windows downloads

Verified release: **v1.0.0-build.68**

- Setup installer (release asset, not in git): https://github.com/husoftdeveloper-del/Pharmacy_management-/releases/latest
- Release page: https://github.com/husoftdeveloper-del/Pharmacy_management-/releases/tag/v1.0.0-build.68
- Setup installer: https://github.com/husoftdeveloper-del/Pharmacy_management-/releases/download/v1.0.0-build.68/Pharmacy-1.0.0-x64.exe
- Portable EXE: https://github.com/husoftdeveloper-del/Pharmacy_management-/releases/download/v1.0.0-build.68/Pharmacy-1.0.0-Portable.exe

These are Windows x64, unsigned builds. Verify the download source and checksums. The installer creates Desktop and Start Menu shortcuts. Application data is stored outside the installation directory.

### GitHub release asset SHA-256

```text
276fa434483cc50dc7b2529ae7e4191634ff8b6a568e63cc76eb699e54a255d5  Pharmacy-1.0.0-x64.exe
e2e0b7e8e246a5402184ce1a74765b22c4afa11220940f14806edcea0b2f544e  Pharmacy-1.0.0-Portable.exe
```

The setup is downloaded from the release page (or by `installer/get-latest.bat`); it is no longer committed, so a `git pull` stays small.

Check in PowerShell, in the folder `get-latest.bat` downloaded into:

```powershell
Get-FileHash .\Pharmacy-Setup-build100.exe -Algorithm SHA256
```

## Source

Complete source is on branch `arena/17a27247-pharmacy-management`. Application source commit: `e3d2b17`. The branch also contains the refreshed installer commit `8f95b5f`.

```powershell
git clone --branch arena/17a27247-pharmacy-management https://github.com/husoftdeveloper-del/Pharmacy_management-.git Pharmacy_management-
cd .\Pharmacy_management-
npm ci
npm start
```

See `README.md` for architecture, all modules, security boundaries, operating instructions, build commands and known limitations.

## Sales history and Returns (separate modules since build 27)

The **Sales & returns** module now has two tabs:

- **Sales history** (`sales`) — its own sidebar entry: invoices with customer, total, paid, date, status and the amount already returned per invoice, plus View / Return / PDF per row and a footer total.
- **Returns** (`returns`) — a separate sidebar entry under Overview with two buttons: **Sales return** and **Purchase return**. Each list shows the date, original invoice, the customer or supplier, returned quantity, negative amount, refund method and reason, with View (opens the original invoice) and Return (starts another return for that document) per row, a footer total and the same date filter. Purchase returns are served by a `purchasereturns` history on the existing `purchases` permission.

Returns are still created from the sales history (Return) or from an invoice's detail dialog. The `returns` module is a real permission: it is granted to administrator, pharmacist, cashier and accountant by default and can be toggled per user on the Users page. Returns are still created from a sale row (**Return**) or from an invoice's detail dialog. The returns list is served by a permission-checked `salereturns` history on the existing `sales` permission, and is covered by database tests and the Windows Electron smoke test.

## Sidebar order in build 29 (extended in build 30)

The **Overview** group is now `Dashboard · Point of sale · Sales history · Returns · Customers · Customer payments · Cash register`, so customers sit directly below the returns module and their payments directly below them. Customers was removed from the Management group (it still uses the `customers` permission and its page is unchanged). The sidebar order is asserted by the Windows Electron smoke test.

## Customer payments page (build 30)

The new **Customer payments** module (`customerpayments`, sidebar right below Customers) lists money received from customers: date, customer, amount, method, reference, how much was allocated to open invoices and who recorded it. The footer totals the received amount and the allocated amount for the selected date range.

**Record payment** opens the same validated form as the Finance page (customer, amount, cash/bank account, reference) and refreshes the customer list first, so a customer added on another page can be paid immediately. Payments are stored in the existing `payments` table and allocated to the oldest open invoices by the main process; the server requires the `customers` permission for customer payments, so pharmacists, cashiers and accountants can use the page without gaining finance access.

## Customer payments layout (build 31)

The page now opens with four totals — **Total Credit Sales, Total Paid, Total Returned, Total Owed** (owed in red) — then two views:

- **Balances** — one row per active customer with name/phone, credit sales, paid, returned, balance and last payment, plus a customer search box and an **Only with dues** toggle. When nothing is owed it shows “No customer balances — Balances will appear once you record credit sales.”
- **History** — every recorded payment with amount, method, reference, allocated amount and the user who recorded it, filtered by the same search box.

All figures come from the new permission-checked `customerAccounts` IPC call (aggregates over `sales`, `sale_returns` and `payments`, with each balance computed from the customer ledger), so the totals always match the Finance report. **Record Payment** keeps the validated cash/bank form and refreshes the customer list first.

## Customers page layout (build 32)

The Customers page now has **Total Customers** and **Outstanding Credit** cards, a full-width search box (name, phone or email) and one table: **Name, Phone, Email, Credit Balance, Status, Actions** with Edit and Payment per row. An empty pharmacy shows “No customers yet. Add one to keep track of buyers.”

- **Email** is a real customer field: added to the record form, validated by the server and stored in a new `customers.email` column. Existing databases are migrated automatically on start (`PRAGMA table_info` + `ALTER TABLE … ADD COLUMN`), so no data is lost.
- Balances come from a new permission-checked `customerBook` call that returns every customer (active and inactive) with the ledger balance (opening balance + unpaid invoices − returns − payments) plus the totals used by the cards.

## Adding stock from the Edit Medicine form (build 68)

The Edit Medicine form now carries an **Add stock** section, so stock can be
topped up without leaving the catalogue or opening the Purchases page.

```
Edit medicine
Name            [ Panadol                    ]
Barcode         [ 2040798152855        ] [barcode icon]
…
Add stock                                                    +
Use this to add stock that did not come through a purchase. It is
recorded as a stock adjustment with its own batch and expiry.
Quantity [ 40 ]   Expiry [ 2032-04-30 ]
Purchase price [ 6.5 ]   Selling price [ 13 ]
```

- The four inputs are the same four as Opening Stock: **Quantity**, **Expiry**,
  **Purchase price** and **Selling price**. A quantity of 0 (the default) saves
  the medicine without touching stock, so the section can be ignored.
- A quantity above 0 books a **new batch** with its own `ADD-1`, `ADD-2`… number
  and expiry, on top of what is already on the shelf.
- It is a real stock adjustment, not a silent edit: a stock movement, an
  `adjustments` row and a balanced journal entry (inventory up, stock adjustment
  gain up) are written and audited.
- Expiry is required and must be in the future; purchase and selling price are
  optional and update the medicine when filled in.
- Every addition shows up in Inventory, the batch list, Reports and the audit
  log like any other stock movement.

## Edit medicine no longer fails on the barcode (build 67)

**Symptom:** opening a medicine, changing something and pressing Save showed
`UNIQUE constraint failed: medicines.barcode` and the medicine was not updated.

**Cause:** the New/Edit Medicine form is a plain set of inputs and never posted the
medicine **id**. The main process therefore treated the save as a brand-new
medicine, generated a fresh SKU and tried to insert a second row — which the
unique index on `medicines.barcode` refused because the original row already had
that barcode.

**Fix:** the form now keeps the id of the medicine it was opened for and sends it
with the record, so an edit updates that row and keeps its barcode, stock,
batches and history. Nothing else in the medicine flow changed.

Also in this build:

- A barcode that belongs to another medicine now reads **"That barcode is already
  used by another medicine. Clear it or enter a different one."** instead of the
  raw SQLite text. Username, SKU, customer, supplier, category, manufacturer,
  location, staff and account-code conflicts each have their own message too.
- An empty barcode is stored as `NULL`, so any number of medicines may have no
  barcode at all.
- Database test: editing keeps the same row and its stock, a duplicate barcode is
  refused, and two medicines may both have no barcode.
- Smoke test: opens a medicine, renames it and saves, then checks the row count is
  unchanged, the new name and generic name show, and a duplicate barcode produces
  the friendly message.

## Medicines table rebuilt to the approved screen (build 66)

```
Medicines                                                     [+ New Medicine]

[ Search by name, barcode, generic, or brand… ]        [ All categories  v]

Name              Barcode          Category  Stock        Purchase  Selling  Expiry      Recorded by  Actions
[💊] Panadol      2040798152855    Antacid   [0] Tablet      —         —        —          admin       🏷 ✏ 🗑
    Paracetamol
----------------------------------------------------------------------------------
                                        Showing all 1
```

- **Name** — a small pill mark, the medicine name and its generic name underneath.
- **Stock** — the quantity badge beside a pink unit pill (Tablet, Capsule, Syrup…), so the unit is visible without opening the medicine.
- **Prices** — purchase and selling price print an em dash while they are not set, instead of a misleading 0.00.
- **Actions** — three quiet icon buttons: **print a label** (runs the Print Labels module for that medicine), **edit** (the medicine form), and **remove** (hides the medicine from the catalogue, the point of sale and the label list). Removing only deactivates the row, so past sales, batches and stock history stay exactly as they were.
- **Footer** — the centred "Showing all N" line, which becomes "Showing X of N" while a search or a category filter is active.
- The search box, the category picker and the nine columns are unchanged, so the page still reads like the approved screen at any width.

## Returns & Refunds rebuilt to the approved screen (build 64)

```
Returns & Refunds
Process customer and supplier returns with automatic stock adjustment.

[ Sale Returns ] [ Purchase Returns ]

[ Search by return # or invoice # ... ]  [From  ] [To  ]   [New Sale Return]

Return #     Invoice       Date          Subtotal  Refund  Reason       Recorded by  Actions
RET-0001     INV-1731-482  28/10/2026     40.00    40.00  Damaged box  Administrator    >
```

- **Heading + hint** — "Process customer and supplier returns with automatic stock adjustment." with the two type buttons underneath.
- **One toolbar row** — search by return number, invoice, reason or cashier; **From** and **To** dates reload the list; **New Sale Return** / **New Purchase Return** follows the selected type.
- **Sale Returns columns** — Return #, Invoice, Date, Subtotal, **Refund**, Reason, Recorded by, Actions. Refund shows only the money actually handed back; the rest of a return is credited against the customer balance, so the two figures are honest.
- **Purchase Returns columns (build 65)** — Return #, Invoice, **Supplier Name**, Date, Subtotal, **Credit**, Recorded by, Actions, exactly as designed. Credit is the amount posted to the supplier's account by the return. Switching the type also swaps the search hint ("… invoice # or supplier"), the **New Purchase Return** button and the empty state ("No purchase returns yet / Process a return from a purchase to see it here.").
- **New return** — the button opens an invoice picker (searchable), and choosing an invoice opens the familiar return form; the list refreshes when it is saved.
- **Row detail** — clicking a return shows the original invoice, the amounts and the returned lines, and can start another return from the same invoice.
- **Empty state** — "No sale returns yet / Process a return from an invoice to see it here." inside the card, with a clear-filters hint while searching.

## Sales history rebuilt to the approved screen (build 63)

```
Sales History

[ Search by invoice # ... ]                          [ Last 30 days  v]
Sales: 12      Total: 4,250.00
---------------------------------------------------------------------------
Invoice #        Date         Subtotal  Discount  Total  Paid  Balance  Recorded by  Actions
INV-1731-482     28/10/2026      40.00      0.00   40.00  40.00  Settled  Administrator    >
```

- **Filters** — a search field for the invoice number (it also matches the customer and the cashier) and a period picker: Today, Last 7 days, **Last 30 days** (default), Last 90 days and All time. The count and the total under the row follow both filters.
- **Columns** — Invoice #, Date, Subtotal, Discount, Total, Paid, **Balance**, Recorded by and Actions, exactly as the design. The balance is computed from the total minus what was paid and minus any returned amount, and a fully paid invoice reads **Settled**.
- **Actions** — the whole row opens the invoice preview, where the return and the PDF live, so the table keeps the nine compact columns of the design.
- **Empty state** — the card shows "No sales yet / Completed sales will appear here." when there is nothing to list, and a no-match message while searching.
- Coming from a dashboard box with an invoice shortcut still highlights that row and opens the invoice.

## Point of sale rebuilt to the approved screen (build 62)

**Sales / POS** now matches the design: one search field over a cart table, and a single Total card on the right.

```
Sales / POS                                                    [Shortcuts]

[ search a medicine or scan a barcode ]

 Cart (0)                                    Total
 Item            Qty   Price   Total         Subtotal          AFN 0
                                             Discount   [ 0        ]
 Cart is empty. Scan or search a             Customer   [ Walk-in  v]
 medicine to begin.                          Paid Amount [ 0       ]
                                             Walk-in sales require full payment.
                                             Select a customer to allow credit.
                                             ----------------------------
                                             Total            AFN 0
                                             [      Complete Sale      ]
```

- **Search** — typing shows the matching medicines in a drop-down (name, generic or SKU, price and remaining stock). Clicking a result adds it to the cart. A barcode scanner still works: the exact barcode (or SKU) typed into the field and followed by Enter drops the medicine straight into the cart.
- **Cart** — a four-column table (Item, Qty, Price, Total) with the quantity stepper on each line and a remove button; the badge next to "Cart" counts the units.
- **Total card** — subtotal, discount, customer, paid amount, the payment hint, the grand total and **Complete Sale**, in the order of the design.
- **Paid amount works now.** A walk-in sale must be paid in full; choosing a customer allows a part payment and the remainder is posted as that customer's balance. The service used to reject anything that was not the exact total — it now records the part payment and the outstanding amount on the customer account, keeping the books balanced.
- **More details** (collapsed) holds the payment method, cash/bank account, patient, prescription and offer, so the everyday screen stays clean. A cart with prescription-only medicines opens it automatically and asks for the patient and the prescription before the sale can be completed.
- **Shortcuts** — `F2` jumps to the search, `Enter` adds the first result, `F4` completes the sale, `Esc` closes the drop-down. The Shortcuts button lists them.

## Data tab rebuilt as automatic local backups (build 61)

**Settings → Data** is now the designed card, and the backups it promises are real:

```
Automatic local backups
A silent copy of your database is saved to this computer once a day and again when you close the app. Works with no internet.

Enable automatic backups                          [on]
Daily snapshot, plus one every time the app closes.

Backup on app close                                [on]
Takes a few seconds before the app exits.

Backup folder
C:\Users\<you>\Documents\PharmaCare-Backups        [Change] [Open]

Copies to keep
[14]   Older copies are deleted automatically (default 14 days).
--------------------------------------------------------------
[Back up now] [Refresh]
Last backup: 10/28/2026, 12:28:26 PM (daily)
```

- **What actually happens** — the main process writes `pharmacy-YYYY-MM-DD.sqlite` once per calendar day (checked on launch and every hour), `pharmacy-close-YYYY-MM-DD_HH-mm-ss.sqlite` as the app exits, and `pharmacy-manual-…` when **Back up now** is pressed. Each copy is a consistent SQLite snapshot made through `node:sqlite`'s backup API and passes an integrity check before it is kept.
- **Retention** — copies older than the chosen number (default **14**) are deleted automatically. Files the app did not create are never touched.
- **Backup folder** — defaults to `Documents\PharmaCare-Backups`. **Change** opens a folder picker and stores the choice; **Open** shows the folder in Explorer.
- **Switches** — both are stored in the database, so they survive updates. With automatic backups off, no timed copy runs at all.
- **Last backup** — shows the newest copy on disk with its date, time and kind (daily / on close / manual), so the card never claims a backup that is not there.
- A failed silent backup is logged and never interrupts work; **Back up now** reports its own error.
- **Restore** keeps its own card underneath: it validates the file, keeps a safety copy and restarts the app.

## Appearance rebuilt as theme cards and language rows (build 60)

**Settings → Appearance** is now two cards side by side, exactly as designed:

```
Theme                              Language
Choose how the app looks.          Interface language and text direction.

[☀ Light]  [☾ Dark]  [🖥 System]    [ English            English ]  <- solid teal
                                    [ پښتو                Pashto ]
                                    [ دری                 Dari   ]
```

- **Theme** — three tiles: **Light**, **Dark** and **System**. The active tile gets a teal border, a pale teal fill and a teal icon. **System** follows the Windows light/dark preference through `prefers-color-scheme` and re-applies live when Windows changes, so the app can follow the desktop without a restart.
- **Language** — three full-width rows showing the native name on the left and the English name on the right. The active row is a solid teal bar with white text, like the design.
- **No Save button** — choosing a theme or language saves it, applies it to the whole window at once and re-translates the shell (including RTL for Pashto and Dari).
- The top-bar moon/sun button now respects the resolved system theme, and the service accepts `light`, `dark` and `system` (older databases simply keep their stored value).

## Desktop notifications switch works (build 59)

The switch in **Settings → Notifications → Desktop notifications** refused to turn on. The cause was in the app itself, not in Windows: the window session answers every browser permission request with “no” (`setPermissionRequestHandler(() => false)`), so the page's `Notification` API could never reach `granted`, and the row reverted the switch.

The fix moves notifications to where they belong — the Electron main process:

- New `notify` IPC call raises the notification with Electron's `Notification` class, focuses the window when the toast is clicked and records a `notify_desktop` audit row. A companion `notificationSupport` call reports whether the OS supports it.
- The page still owns the preference: nothing is sent when the switch is off.
- `src/scripts/alerts.js` now reports `granted` whenever the secure bridge is present, so flipping the switch saves immediately; the browser permission path remains only for a plain-browser preview.
- Turning the switch on sends one confirmation notification, and the row has a **bell** button to send a test notification at any time.
- If Windows itself blocks notifications (Focus assist or a disabled app entry), the app now says so instead of failing silently.

## The printed bill follows the pharmacy's own paper (build 58)

Every receipt the app generates now looks like the bill the pharmacy already hands out:

```
                Ibne Sina Pharmacy
            Arzan Qemat · Phone: 493 711900100

#:     INV-1001        Name:  Bilal
Date:  2026-10-28      Time:  13:11
Dr:    Dr. Karimi      Item:  4

Description              Qty   Price    Total     <- boxed table
ZEDSON 0.4mg(10)           1   70.00    70.00
CRANBERRY                  1   70.00    70.00
SNOBUFEN 400MG             1   20.00    20.00
CLARITEC 500MG             1  110.00   110.00

Total Amount:                             270.00 AFN
Total Discount:                             0.00 AFN
Grand Total:                              270.00 AFN
-------------------------------------------------
Two Hundred Seventy Only
-------------------------------------------------
Printed By: Ahmad Nadeem
```

- **Header** — the pharmacy name in bold, then address and `Phone:` from Settings → Pharmacy.
- **Meta block** — invoice `#`, buyer `Name` (patient or customer, `Walk-in` when none), `Date`, `Time`, prescribing `Dr` (`General` when the sale has no prescription) and the `Item` count.
- **Item table** — four ruled columns, Description / Qty / Price / Total, one row per medicine.
- **Totals** — Total Amount, an extra Tax row only when tax was charged, Total Discount and a bolder Grand Total, with the currency *after* the amount as on the paper.
- **Amount in words** — the grand total spelled out (`Two Hundred Seventy Only`).
- **Printed By** — the signed-in cashier, then the receipt footer.

Templates keep their meaning: **Classic** is the bill above, **Compact** drops the rules and tightens the rows for 58 mm paper, and **Boxed** frames the header, meta and totals. The Settings → Receipt preview renders the same structure with sample data, so what is on screen is what comes out of the printer.

Amount words are converted by `database/words.js` for the PDF and `src/scripts/words.js` for the preview, and both the bill and the converter are unit-tested (0, 18, 270, 1005, 1234, 100000, millions).

## Backup & restore removed from the sidebar (build 57)

**ADMINISTRATION** now holds only **Audit** and **Settings**:

```
MANAGEMENT      Medicines · Inventory · Price list · Print Labels
PURCHASING      Purchases · Suppliers · Supplier Payments
FINANCE         Expenses · Ledger & P&L · Reports
STAFF           Employees · Monthly Salaries · Salary Advances
ADMINISTRATION  Audit · Settings
```

Nothing was lost — backups are still one click away:

- The **Settings → Data** tab still has **Back up database** and **Restore database** with the same confirmation and safety copy, so the daily workflow does not need a separate page.
- The backup **module, permission, page and every record** stay in place; the page is still reachable through the router (`window.dispatchEvent(new CustomEvent('navigate',{detail:'backup'}))`), which the smoke test now checks on every build.
- Restoring still requires an administrator, and any account whose permission set includes `backup` keeps it.

Restoring the sidebar entry is one line in `src/scripts/navigation.js`.

## Alerts & Notifications rebuilt (build 56)

**Settings → Notifications** is now a list of switches, one row per alert, exactly as designed. Each switch saves the moment it is flipped — there is no Save button on the list:

| Row | Switch saves |
| --- | --- |
| **Low stock alerts** — Warn when a medicine falls below the threshold. | `notify_low_stock` (on) |
| **Out-of-stock alerts** — Highlight medicines with zero stock on hand. | `notify_out_of_stock` (on) |
| **Expiry alerts** — Warn about batches nearing their expiry date. | `notify_expiry` (on) |
| **Daily sales summary** — Show a toast summarizing yesterday’s sales. | `notify_daily_summary` (off) |
| **Play sound on completed sale** — Audible confirmation when a sale is saved. | `notify_sound` (off) |
| **Desktop notifications** — Send a system notification when the window is in the background. | `notify_desktop` (off) |

The switches do real work:

- **Dashboard** — the Low stock box counts only what its switch still covers (an empty shelf belongs to *Out-of-stock*, everything else below the reorder level to *Low stock*), and the Expiring soon box disappears when expiry alerts are off.
- **Sound** — a short two-note chime is generated in the page (no audio file to ship) and plays after every completed sale in the POS. The row has a speaker button to audition it.
- **Daily summary** — after sign-in the app reads the same seven-day trend the dashboard chart uses and toasts “Yesterday’s sales: N invoices · total”.
- **Desktop notifications** — the row shows the real permission state as a badge (`granted`, `blocked`, `not set`, `not supported`), asks Windows for permission before switching on, and refuses with an explanation when permission is blocked.

Below the list, an **Alert thresholds** card keeps the expiry-warning window (1–3650 days) editable.

New preference keys land through `INSERT … ON CONFLICT DO UPDATE`, so databases created by earlier builds gain the switches with the defaults above and keep every stored value.

## Receipt tab matches the design pixel-for-pixel (build 55)

Build 54 rebuilt the tab; build 55 closes the remaining visual gaps against the approved screenshot:

- **Amounts carry no currency prefix.** Item totals, subtotal, discount and TOTAL print as plain numbers (`6.00`, `12.00`, `18.00`, `- 1.00`, `17.00`) in both the live preview and the printed PDF, exactly as drawn. `TOTAL` is capitalised.
- **Paper and panel.** The live preview sits on a pale panel with a white receipt sheet inside it, hairline border and a soft shadow; the sheet keeps the dashed rules of the Classic template.
- **Tab strip.** Pale track, white active pill with a hairline border and a 1 px shadow — the design's active state rather than an inverted one.
- **Card copy.** The Live Preview card drops its icon, the page hint now reads “Manage your profile, pharmacy details, users and preferences.”, and the role line reads `Role: Admin`.

Everything from build 54 stays: three templates, paper size, copies, the editable footer and the cashier name on the receipt.

## Receipt tab rebuilt (build 54)

**Settings → Receipt** now works like a small receipt designer, and the printed PDF follows the same design:

```
Receipt Template   Classic · Compact · Boxed      (picked card: teal border + tick)
Receipt Layout     Paper Size 80mm / 58mm / A4 · Copies to Print 1-5 · Receipt footer
Live Preview       the actual layout, item lines, totals and footer
```

- **Classic** keeps dashed dividers and one line per item (the default). **Compact** drops the dividers and tightens rows so more items fit. **Boxed** frames the header, meta, items and totals for a formal invoice look.
- **Paper Size** is a real print setting: 58mm and 80mm receipts use narrow pages with zero margins, A4 uses a normal page. **Copies to Print** repeats the receipt, one per page, up to five.
- **Live Preview** is rebuilt from the same preferences the printer reads, so what you see is what comes out. Every change saves immediately.
- The **receipt footer** stays editable on the same tab and appears in the preview.
- Printed receipts now show the **cashier** name from the sale alongside invoice number and date; medicine names are XML-escaped.
- `database/pdf.js` exports `receiptHTML()` so the template logic is unit-tested without Electron.

### Password rule is now 6 characters

At the request of the user, the minimum password length dropped from 10 to **6** characters (maximum stays 128) in `changePassword`, `saveUser`, the three language hints and the database tests. The Change Password card explains it: “Use a strong password of at least 6 characters.”

### Settings look

The tab strip, cards, inputs and buttons were tightened to match the approved screenshot: slim white strip with small tab icons, 38px inputs with a teal focus ring, teal action buttons and 12px cards.

## Settings page rebuilt (build 53)

**Settings** now opens on a page shaped like the approved design: a **Settings** heading with one line of explanation under a rule, then a horizontal strip of eight pill tabs, each with an icon:

```
Profile · Pharmacy · Receipt · Notifications · Appearance · Users · Data · License
```

The active pill is a white card on the light grey track (it inverts in the dark theme), and the page keeps the chosen tab in the URL state, so `settings` always reopens where you were.

**Profile** is two cards side by side:

- **Your Profile** — Full Name, Username and a `Role: Administrator` line, with **Save**. Saving goes through a new permission-free `profile` IPC call: it only ever edits the signed-in account, rejects names that are too short and usernames that already exist, writes an audit row and refreshes the name in the top bar.
- **Change Password** — Current, New and Confirm Password with **Update Password**. The new `changePassword` call proves the current password, enforces 10–128 characters, refuses to reuse the same password, re-hashes with the existing scrypt helper and records `change_password` in the audit log. Mismatched confirmation is caught before anything is sent.

The other tabs keep real data:

| Tab | What it saves |
| --- | --- |
| Pharmacy | Name, phone, currency, tax percent and address — printed on receipts and reports. |
| Receipt | Receipt footer text, beside a live receipt preview. |
| Notifications | Expiry warning days plus three workplace switches (low stock, expiry, register), stored as `'1'`/`'0'`. |
| Appearance | Light/dark theme cards and the language picker; the whole shell re-translates immediately. |
| Users | The same team-account table as the Users page (add/edit, role defaults, administrator boxes locked) — shared from `src/components/user-admin.js`. |
| Data | Back up the database and restore it, with the existing confirmation. |
| License | Application, version, build, registered pharmacy, license status and the signed-in account. |

Preference rows are now written with `INSERT … ON CONFLICT DO UPDATE`, so notification keys added by this build appear in databases created by earlier builds without losing any stored setting.

## Administration trimmed (build 52)

**Categories**, **Patients**, **Manufacturers** and **Users & permissions** no longer appear in the sidebar, so **ADMINISTRATION** now holds only **Audit**, **Settings** and **Backup**:

```
MANAGEMENT      Medicines · Inventory · Price list · Print Labels
PURCHASING      Purchases · Suppliers · Supplier Payments
FINANCE         Expenses · Ledger & P&L · Reports
STAFF           Employees · Monthly Salaries · Salary Advances
ADMINISTRATION  Audit · Settings · Backup
```

The categories, patients, manufacturers and users modules, their permissions, pages and every record stay in place, because other screens read them:

- **Categories** and **Manufacturers** are the pickers on the New Medicine form, and categories drive the medicine filter.
- **Patients** is used by the point of sale and by prescriptions.
- **Users** still holds every account, role and permission — an administrator keeps all modules (build 50) and can still reach the page through the router, for example `window.dispatchEvent(new CustomEvent('navigate',{detail:'users'}))`.

Restoring any of them is one line in `src/scripts/navigation.js`.

## OPERATIONS group removed (build 51)

The **OPERATIONS** group is gone too: **Finance** (payments and journals) and **Banking** no longer appear in the sidebar. The sidebar is now five groups:

```
MANAGEMENT      Medicines · Inventory · Price list · Print Labels
PURCHASING      Purchases · Suppliers · Supplier Payments
FINANCE         Expenses · Ledger & P&L · Reports
STAFF           Employees · Monthly Salaries · Salary Advances
ADMINISTRATION  Audit · Settings · Backup
```

As with the stock pages, nothing was deleted:

- The `finance` and `banking` modules, their permissions, pages and every journal/account record stay, because the rest of the app depends on the double-entry ledger — sales, purchases, expenses, salaries and advances all post to it, and **Ledger & P&L** and **Reports** read the same accounts.
- Bank and cash accounts are still chosen on every payment form (customer payments, supplier payments, expenses, salaries, advances).
- The pages remain reachable through the router (`window.dispatchEvent(new CustomEvent('navigate',{detail:'banking'}))`), so a custom role that still has the permission is not blocked, only the sidebar entry is hidden.

## Login no longer blocked by a saved permission set (build 50)

Signing in could fail with **“You do not have permission for this action.”** and never open the app. The login screen itself was fine — the shell then asked for preferences and reference data, and that call required the `dashboard` module. An account whose saved permission set had Dashboard switched off (for example a set stored by an older build, or a user edited on the Users page) could therefore never get past the login screen, with no way back in.

Three changes fix that:

1. **Preferences and reference data are shell-level.** `preferences` and `options` now only require a signed-in, active account, so the window always opens. Each list inside `options` is still filtered by permission.
2. **An administrator always keeps every module.** A stored permission set can no longer strip modules from an administrator — the account that can repair permissions can never lock itself out. The Users page shows the administrator's boxes ticked and disabled, and `saveUser` stores all modules for that role.
3. **The shell picks a landing page.** After sign-in the app opens the Dashboard if it is allowed, otherwise the first permitted module, and only shows a “no access” toast when the account genuinely has no module at all.

Also hardened while there: a corrupt `permissions` JSON payload now falls back to the role defaults instead of throwing during sign-in.

## STOCK group removed (build 49)

The **STOCK** sidebar group is gone. Prescriptions, Stock count, Locations, Transfers, Adjustments, Barcodes and Offers no longer appear in the sidebar, so the app reads:

```
MANAGEMENT      Medicines · Inventory · Price list · Print Labels
PURCHASING      Purchases · Suppliers · Supplier Payments
FINANCE         Expenses · Ledger & P&L · Reports
STAFF           Employees · Monthly Salaries · Salary Advances
ADMINISTRATION  Audit · Settings · Backup
```

Nothing was deleted from the database or from the business logic:

- The tables (`prescriptions`, `stock_counts`, `transfers`, `adjustments`, `locations`, `offers`) and every stored record are untouched, so no history is lost.
- The modules, permissions and page files still exist because other screens depend on them: the point of sale lists prescriptions and active offers, and receiving a purchase picks a stock location. Removing their permissions would have broken those flows, so they stay available to existing roles.
- Barcode generation is still one click from the **New Medicine** form, and **Print Labels** still prints barcode labels.

Restoring the section later is a one-line change in `src/scripts/navigation.js` — the page files and permissions were kept for exactly that reason. The Windows smoke test now asserts that no stock page keeps a sidebar item and that the barcode page still renders when reached through the router.

## Staff group moved under Finance (build 48)

The **STAFF** group (Employees · Monthly Salaries · Salary Advances) now sits directly below **FINANCE**, so the money sections read top to bottom: Purchases → Finance → Staff. The stock pages (Prescriptions, Stock count, Locations, Transfers, Adjustments, Barcodes, Offers) moved down one step into their own **STOCK** group above **OPERATIONS**; builds 49 and 51 removed those groups again.

```
MANAGEMENT   Medicines · Inventory · Price list · Print Labels
PURCHASING   Purchases · Suppliers · Supplier Payments
FINANCE      Expenses · Ledger & P&L · Reports
STAFF        Employees · Monthly Salaries · Salary Advances
ADMINISTRATION  Audit · Settings · Backup
```

Only the sidebar order changed — no page, permission or database change. The Windows Electron smoke test asserts the heading order (`MANAGEMENT|PURCHASING|FINANCE|STAFF`) and that Employees, Monthly Salaries and Salary Advances are the three pages directly after the finance pages.

## Staff section (build 47)

A new **STAFF** group sits directly below **FINANCE** with three pages:

1. **Employees** (`employees`) — the Employees title with **New Employee**, two totals (**Active Employees**, **Monthly Payroll**), a search box with an **Active only / All employees** picker, and the table **Name · Position · Phone · Monthly Salary · Join Date · Status · Actions** (Advance, Edit). Empty state: “No employees yet” / “Add your team members to track salaries and advances.”
2. **Monthly Salaries** (`salaries`) — the Monthly Salaries title with **Export PDF** and **Issue Salary**, two totals (**Monthly Payroll**, **Pending Salaries**), a filter row (**All Years**, month, All / Paid / Pending) and the payroll table **Month · Employee · Base · Additions · Deductions · Advance Deduction · Net Pay · Status · Paid Date · Actions**. Staff without a salary record for the selected month are listed as **Pending** with a **Pay** action, so the pending card and the list always agree. Empty state: “No salary records for this filter” / “Use “Issue Salary” to create a payroll entry.”
3. **Salary Advances** (`advances`) — the Salary Advances title with **New Advance**, two totals (**Outstanding Advances**, **Active Employees**), an **Active / Settled / All** filter and the table **Date · Employee · Amount · Remaining · Reason · Status · Actions**. Empty state: “No advances yet” / “Advances are deducted from the next monthly salary.”

Supporting changes:

- New permission-checked calls `employeeBook`, `salaryBook` and `advanceBook`; the new `employees`, `salaries` and `advances` permissions are granted to administrators, pharmacists and accountants by default and can be toggled per user. Writes (`save` staff, `salary`, `advance`) still use the `staff` permission.
- `salaries` gained **additions** and **deductions** columns (existing databases get them through the automatic migration). Net pay is now `base + additions − deductions − advance recovery`, and the monthly journal stays balanced. Issuing a salary still recovers every outstanding advance first and refuses to pay the same person twice in one month.
- The first save on a new employee is reachable from the three new pages; the old tabbed Staff page is no longer in the sidebar.

## Report tabs (build 46)

Every Reports tab now behaves like its own page: the tab owns its filter row, its KPI boxes and its table, all served by one permission-checked `reportBook` call, and a tab with no matching rows says **“No data for the selected filters.”**

| Tab | Filter row | KPI boxes | Table |
| --- | --- | --- | --- |
| **Sales** | Search invoice #, All cashiers, All customers, All statuses | Revenue, Discount, Sale Returns, Orders | Invoice #, Date, Customer, Cashier, Total, Discount, Returned, Status |
| **Profit** | Search medicine | Revenue, Cost of Goods, Gross Profit, Margin, Returned (Value) | Medicine, Quantity, Revenue, Cost of Goods, Profit, Margin, Returned (Value) |
| **Inventory** | Search medicine or batch | Batches, Units, Stock Value, Low Stock | Medicine, Batch, Expiry, Location, Quantity, Cost, Value |
| **Expiry** | Search medicine or batch, Any expiry (expired / ≤ 30 / ≤ 90) | Expired, Expiring ≤ 30 days, Expiring ≤ 90 days, Value at Risk | Medicine, Batch, Expiry, Days Left, Quantity, Value |
| **Purchases** | Search invoice #, All suppliers, All statuses | Invoices, Total Purchases, Paid, Balance Due | Invoice #, Date, Supplier, Recorded by, Total, Paid, Balance Due, Status |
| **Expenses** | Search expense, All categories | Total, Entries, Largest Expense, Categories | Date, Category, Description, Amount, Account, Recorded by |
| **Customers** | Search customer | Customers, Credit Sales, Paid, Outstanding | Customer, Phone, Orders, Credit, Paid, Returned, Balance |
| **Suppliers** | Search supplier | Suppliers, Total Purchases, Paid, Balance Due | Supplier, Phone, Orders, Purchased, Paid, Returned, Balance |

Filtering happens in the main process, so the KPI boxes, the table and the CSV always describe the same rows. The **Export** button on the period card writes the current tab as CSV (translated column titles) or PDF. Profit figures come from the same `profitFigures` helper the Ledger page uses, so the Profit tab and the P&L statement can never disagree.

## Finance section (build 45)

A new **FINANCE** group sits directly after **PURCHASING**, with three pages:

1. **Expenses** (`expenses`) — the Expenses title with **New Expense**, three totals (**This Month**, **Total**, **Entries**), one filter card (search, **All categories**, From, To) and the table **Date · Category · Description · Amount · Recorded by · Actions** with a view dialog per row. Empty state: “No expenses recorded yet.” / “Log rent, salaries, and other costs to track profit.”; a search with no hits says “No expenses match these filters.”
2. **Ledger & P&L** (`ledger`) — the Ledger & P&L title with its subtitle and an **Export** menu (CSV, PDF), a From/To card, **P&L Statement / Transactions** tabs, the statement panel (Sales revenue, Less: Sale returns, Net Revenue, Cost of goods sold, Add: COGS returned, Net COGS, Operating expenses, Net Profit) beside four cards (**Cash In**, **Cash Out**, **Net Cash Flow**, **Total Purchases**).
3. **Reports** (`reports`) — nine tabs (Overview, Sales, Profit, Inventory, Expiry, Purchases, Expenses, Customers, Suppliers), a period picker (Last 7 / 30 / 90 days, This month) with From/To dates, eight KPI cards (Revenue, Gross Profit, Expenses, Net Profit, Orders, Items Sold, Cost of Goods, Avg Order Value) and the **Revenue & Profit Trend** chart. Every tab exports CSV or PDF.

Both new pages are permission-checked in the main process (`expenseBook`, `ledgerBook`, `reportOverview`) and the new `expenses` / `ledger` permissions can be toggled per user; administrators, pharmacists and accountants get them by default. Creating an expense now needs the `expenses` permission instead of `finance`. The Reports page still reads the existing `report` call for its detail tabs, so no report data was duplicated.

## Sidebar groups (builds 43–45)

Purchases, Suppliers and Supplier Payments no longer sit inside **MANAGEMENT**. They are grouped under a new uppercase heading, **PURCHASING**, placed directly after Management in the sidebar, so the three pages read as one section:

```
MANAGEMENT   Medicines · Inventory · Price list · Print Labels
PURCHASING   Purchases · Suppliers · Supplier Payments
FINANCE      Expenses · Ledger & P&L · Reports
STAFF        Employees · Monthly Salaries · Salary Advances
ADMINISTRATION  Audit · Settings · Backup
```

Build 44 trimmed the medicines group so **PURCHASING starts straight after Print Labels**, and moved the remaining stock pages (Prescriptions, Stock count, Locations, Transfers, Adjustments, Barcodes, Offers) into their own **STOCK** group below it. It also fixed two sidebar items that were printing their raw keys — `printlabels` → **Print Labels** and `supplierpayments` → **Supplier Payments** — in English, Pashto and Dari.

The heading is translated (English *PURCHASING*, Pashto *اخیستنې*, Dari *خریدها*) and follows the same permission rules as the pages it holds — a user without those permissions simply never sees the group.

Build 45 added the **FINANCE** group with Expenses, Ledger & P&L and Reports, and build 48 placed the **STAFF** group directly underneath it (see the build 48 note above). Reports moved out of OPERATIONS, and build 51 removed that group as well. Every heading is translated and only rendered when the signed-in user has at least one page in that group.

## Purchasing section rebuilt (build 42)

Three pages now follow one another in the Management group, each rebuilt to the agreed reference:

1. **Purchases** — title with **New Purchase**, a full-width search card, and a table of **Invoice #** (with its status badge), **Supplier**, **Date**, **Total**, **Balance Due**, **Recorded by** and **Actions** (view / return). The empty state reads “No purchases recorded yet.” / “Record your first purchase to add stock.” The receiving form is unchanged: supplier, invoice number, batch lines and cash / bank / credit.
2. **Suppliers** — title with **New Supplier**, a search card, and a table of **Supplier Name**, **Contact Person**, **Phone**, **Purchases**, **Total Spent**, **Last Purchase**, **Status** and **Actions** (Payment / Edit). Empty state: “No suppliers yet. Add one to start recording purchases.”
3. **Supplier Payments** — the title with its subtitle and **Record Payment**, four totals (**Total Purchased**, **Total Paid**, **Total Credited (returns)**, **Total Owed**), **Balances / History** tabs, a supplier search with an **Only with dues** switch, and a table of **Supplier Name**, **Purchased**, **Paid**, **Credited**, **Balance** (red pill when owed), **Last Payment** and a **Pay** button.

Supporting changes:

- New `purchaseBook`, `supplierBook` and `supplierAccounts` calls; balance due subtracts returns **and** payment allocations, so a purchase settled later shows the real amount left.
- A supplier payment now needs the `suppliers` permission for writes (previously `finance`), matching customer payments; the new `supplierpayments` permission covers the payments page and is granted to administrators, pharmacists and accountants.
- `suppliers.contact_person` is a new column, added to existing databases by the automatic migration.
- `documents('supplierpayments')` lists supplier payments with supplier, method, allocation and the user who recorded them.

## Print Labels page (build 41)

A **Print Labels** page sits directly after **Price list** in the Management group:

1. The **Print Labels** title with the subtitle “Filter your medicines and quickly print barcode labels in bulk.”
2. A filter card: search by name, barcode, generic or brand, plus **All categories**, **Any expiry** (any / expiring soon / expired / no expiry) and **Any stock** (any / in stock / low stock / out of stock), then **Select all visible**, **Copies = current stock** and an “N of M” counter.
3. A table with a tick box per row, **Medicine** (name with generic name under it and a pill icon), **Barcode**, **Stock** (badge with the unit), **Selling Price**, **Expiry** and a **Copies** box, plus the centred *Showing all N* footer.
4. A pinned bar at the bottom with the label count and the **Print** button, disabled until at least one label is chosen.

Printing goes through a new `printLabels` channel: it validates every medicine and copy count (1–200 copies each, 500 labels per run), builds CODE128 barcodes locally, and lays them out on an A4 sheet (three 60 × 32 mm labels per row, dashed cut guides). Medicines without a barcode print their SKU instead. Like the other exports, the PDF is written wherever you choose in the save dialog and an `export_pdf` audit entry is recorded.

The page has its own **printlabels** permission, granted to administrators and pharmacists by default and available as a checkbox on the Users page.

## Editing prices from the price list (build 40)

The **Selling Price** column of the price list now has a pencil button that stays invisible until you point at that price — hover (or focus it with the keyboard) and it fades in; move away and it fades out. On touch screens, where there is no hover, the pencil is always visible.

Clicking it turns the price into a small editor in place: type the new amount and press **Enter** or the tick to save, or **Esc** / the cross to leave it unchanged. A value of zero or an empty box is refused with “Enter a price greater than zero.” After saving, the row, the profit and the *Showing all* footer refresh immediately.

Behind it sits a new `updatePrice` channel that requires the **pricelist** permission with write access, changes only `medicines.price`, refuses prices below 0.01, and writes a `price_change` audit entry with the old and new amount. The point of sale, the medicines table and the price list all read that same column, so the next sale uses the new price.

## Inventory page rebuilt (build 39)

The Inventory page now follows the agreed reference:

- The **Inventory** title with a **Scan or search barcode…** box on the right (barcode icon). Typing filters by name, barcode, SKU or generic name; scanning a barcode and pressing Enter jumps straight to that medicine.
- Four filter chips in one rounded strip — **All stock**, **Low Stock**, **Out of Stock**, **Expiring Soon** — each showing its count, with the selected chip highlighted. Low stock means more than zero but at or below the reorder level; out of stock means zero on the shelf; expiring soon uses the pharmacy's expiry-warning setting (90 days by default).
- One table — **Name** (generic name underneath), **Barcode**, **Stock** (badge with the unit, e.g. `20 Tablet`; amber when low, grey when empty) and **Expiry** (nearest in-stock batch) — with a centred *Showing all N* footer.

The data comes from one permission-checked call (`inventoryBook`), which now returns medicine-level rows with the summed quantity, nearest expiry and low/out/expiring flags instead of raw batches. Batch-level detail (batch numbers, locations, stock value) is still available in Reports → Inventory value and on the Stock adjustments, Transfers and Physical stock count pages.

## Medicine Price List page (build 38)

A new **Price list** page sits directly after **Inventory** in the Management group, laid out like the agreed reference:

1. The **Medicine Price List** title, with an **Export PDF** button on the right.
2. A card holding one wide **Search medicine…** box.
3. A card holding the table — **Name** (generic name underneath), **Stock** (amber badge such as `20 Tablet`), **Purchase Price**, **Selling Price** and **Profit** in green — and a centred *Showing all N* footer.

Details:

- Only active medicines are listed, one row each, with the quantity summed from every batch.
- Profit is the selling price minus the purchase price for one unit; prices show with the currency code in front (`AFN 15`).
- **Export PDF** builds a local A4 PDF through the existing main-process print pipeline (`pdf` channel with `kind: 'pricelist'`), which now accepts the `pricelist` permission instead of `reports`. Nothing leaves the computer; the file is written wherever you choose in the save dialog.
- The page has its own permission, `pricelist`, granted to administrators, pharmacists and accountants by default and available as a separate checkbox on the Users page.

## New Medicine form rebuilt (build 35–36)

The **New Medicine** dialog now follows the reference layout:

| Row | Fields |
| --- | --- |
| 1 | **Name** (full width) |
| 2 | **Barcode** with the side-icon generator · **Barcode Type** (Internal / Manufacturer) |
| 3 | **Generic Name** · **Brand** |
| 4 | **Company** (manufacturer) · **Category** |
| 5 | **Dosage Form** (tablet, capsule, syrup, suspension, injection, cream, ointment, drops, inhaler, sachet, powder, spray, other) · **Unit** (piece, tablet, capsule, bottle, box, strip, sachet, ml, g, tube, vial, ampoule) |
| 6 | **Reorder Level** (with the hint “Alert when total stock falls to or below this quantity.”) · **Reorder Qty** |
| 7 | **Storage instructions** |
| 8 | **Opening Stock** collapsible: **Quantity**, **Expiry**, **Purchase Price**, **Selling Price** |

Footer: **Cancel · Save & New · Save**. *Save & New* stores the medicine, refreshes the table and clears the form for the next entry.

Build 37 trimmed the Opening Stock block to the four fields asked for — Quantity, Expiry, Purchase Price and Selling Price — and moved both prices there for a new medicine. Opening stock no longer asks for a batch number (it is stored as `OPEN-1`) or a location (it goes to the default Main pharmacy). The purchase price becomes the batch cost and the medicine's cost; the selling price becomes the medicine's price, so the catalogue and the point of sale show the same numbers. When editing an existing medicine both prices stay editable in the main grid, because there is no opening stock at that point.

Supporting changes:

- New medicine columns `brand`, `dosage_form`, `barcode_type` and `reorder_qty`, added to existing databases by the automatic migration.
- The SKU is generated automatically (`MED-00001`, `MED-00002`, …) because the reference form does not ask for one; the number stays unique.
- A new `saveMedicine` channel writes the catalogue entry **and** its opening batch in one transaction: `batches` row, an `opening` stock movement and a balanced journal entry (Inventory debit / Opening balance equity credit). Opening stock is only offered for a new medicine — later stock comes from purchases, adjustments or transfers.
- Editing an existing medicine reuses the same dialog, prefilled, without the Opening Stock section.
- The sidebar entry for Customer payments had no translation key and printed `customerpayments`; it is now labelled in English, Pashto and Dari.

## Medicines page rebuilt (build 34)

The Medicines page now follows the agreed reference layout:

- A plain **Medicines** title with a rule underneath and a **New Medicine** button on the right.
- One card holding the search box (“Search by name, barcode, generic, or brand…”) and an **All categories** picker.
- One card holding the table: **Name** (with generic name below), **Barcode**, **Category**, **Stock**, **Purchase Price**, **Selling Price**, **Expiry**, **Recorded by** and **Actions**, with the pill empty state (“No medicines match your search.”).

Two supporting changes made the reference possible:

1. `medicines.created_by` records who entered each medicine (existing databases get the column through the automatic migration), and the page reads it as *Recorded by*; the nearest in-stock batch expiry is shown as *Expiry* (amber when it is inside the expiry-warning window).
2. Every page stylesheet in `src/styles` is now actually loaded when its page opens (`loadPageStyles` in `app.js`). Until this build only `base.css` was linked, so page-specific rules in `customers.css`, `customerpayments.css`, `barcodes.css`, `returns.css` and the new `medicines.css` / `inventory.css` were never applied. The shared only-with-dues / only-expiring switch moved into `base.css` so both pages can use it.

The medicine form also has the barcode side-icon: one click creates a unique code and fills the field.

## Medicines and Inventory split (build 33)

The former “Medicines & inventory” module is now two pages at the top of the **Management** group, in this order:

| Page | Permission | Shows |
| --- | --- | --- |
| **Medicines** | `medicines` | Catalogue only: Total medicines, Low stock and Stock value cards, search, and a table of name/generic name, SKU, category, price and unit, stock, reorder level and status with Edit |
| **Inventory** | `inventory` | The stock itself: Batches, Stock value, Low stock and Expiring cards, search plus an “expiring” toggle, and a batch table of medicine, batch, expiry, location, quantity, cost and value, with a shortcut to Stock adjustments |

Both read the same SQLite data through two permission-checked calls (`medicineBook`, `inventoryBook`), so editing a medicine on one page is visible on the other. The medicine entity accepts **either** permission (`['medicines','inventory']`), so existing custom roles keep working; administrators and pharmacists get both by default, and both are separate checkboxes on the Users page. Stock adjustments, transfers, physical counts and barcodes are unchanged.

## Renderer caching fixed in build 24

The app loads its screens through a custom `pharmacy://` protocol. Chromium was allowed to cache those responses, so after an update the window could keep rendering the previous build (for example the old dashboard with record lists inside the boxes).

From build 24 every renderer file is read from disk on each request, sent with an explicit content type and `cache-control: no-store`, and the session cache is cleared before the window loads. An update therefore always shows the new screens. The build label in the sidebar footer and on the login screen tells you which version is really running.

## Dashboard boxes (single row since build 19, deep links since build 20)

The dashboard now shows four equal data-driven boxes in one responsive grid, each clickable to its full page:

| Box | Main figure | Details |
| --- | --- | --- |
| Expenses | This month's total | Today's spend, latest three expenses, expense count |
| Low stock | Number of medicines at or below the reorder level | Latest three medicines with their stock and reorder level |
| Expiring soon | Number of batches inside the expiry-warning window | Batch number, remaining quantity and days left (or Expired) |
| Recent sales | Today's sales total (or the number of recent invoices for roles without finance access) | Latest three invoices with customer and total |

Build 19 places the four boxes side by side in one row of four equal columns (two columns below 1180 px, one below 650 px). Each box is one large click target: the card shows a pointer cursor, lifts on hover, moves its arrow, is focusable with Tab and opens with Enter or Space. Each detail line inside a box is its own button, so a click opens that exact record instead of just the module:

| Clicked row | Where it goes | What you see |
| --- | --- | --- |
| An invoice in Recent sales | Sales & returns | The invoice detail dialog opens immediately and the row is highlighted |
| An expense in Expenses | Finance & expenses | Expenses tab with that expense highlighted and scrolled into view |
| A medicine in Low stock | Medicines & inventory | The inventory table opens filtered to that medicine |
| A batch in Expiring soon | Reports | The near-expiry report opens with the batch row highlighted |

The footer of each box still opens the module itself. Release tags now follow the in-app build label (`v1.0.0-build.68` = `build.53` shown in the app).

The four boxes follow the same card, spacing, hover and focus styling, work in light/dark themes and in LTR/RTL, and degrade gracefully by role: pharmacists see three boxes (no finance), cashiers see the recent-sales box only. The sales-trend chart remains below the boxes.

## Purchase form fix

Build 14 fixed the purchase form so receiving a purchase no longer fails with `Invalid record ID`; build 15 added the visible build label and field-specific ID errors. The purchase form explicitly maps supplier, medicine, location, invoice, payment method and account fields to the secure IPC contract. The same naming mismatch was corrected in related payment, expense, staff, transfer, stock-count and prescription forms. Cash/bank account choices now follow the selected payment method, and credit purchases hide the irrelevant account field.

## Live-reload development mode

Run `npm run dev` (or double-click `dev.bat` on Windows) after one `npm ci`. Saving `src/` files refreshes the open window; saving `main.js`, `preload.js`, `package.json` or `database/` restarts Electron. Build 17 ignores read-only Windows file-watch events and resumes the dev session after a renderer refresh, so navigating between pages no longer forces logout. Dev mode uses a separate `Pharmacy Management Dev` data folder and is disabled in packaged EXEs.

## Barcode update

Barcode Management now has an icon button inside the barcode input. Clicking it generates a unique `MED-…` barcode through the secure main process, fills the input, and shows the CODE128-B preview immediately. Choose a medicine and press Save to assign it; Print remains available after preview. The action is permission-checked in the main process and covered by database and Electron smoke tests.

## Verification completed

- 28 database/business-rule and form-payload tests passed, including the purchase-form regression, barcode uniqueness, permission checks, the finance queries, every report tab and the three staff pages.
- JavaScript syntax and strict technology checks passed.
- Real Electron smoke test on Windows passed: 37 module screens, renderer Node isolation, one-click barcode generation/preview, visible build label, purchase form submissions for credit/cash/bank, POS cart and sale, PDF generation, persistent login data, Pashto RTL and dark preferences.
- Electron Builder produced both Windows Setup and Portable EXEs.
- Successful Windows workflow: https://github.com/husoftdeveloper-del/Pharmacy_management-/actions/runs/42989314985

The EXEs were built and verified by the Windows CI job. Interactive installation, physical scanner/printer testing, native file-picker workflows and a real-pharmacy acceptance run remain required; they are not claimed as completed here.

This is a working first release with documented boundaries, not certified medical/accounting software. Review README before production use.
