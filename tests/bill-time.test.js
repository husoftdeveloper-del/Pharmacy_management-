'use strict';
/* "Da sale history ke che da kam time we da rata pa bill khom print kawa yara"
   — the owner points at one invoice in Sales history and asks why the printed
   bill shows a different time.

   The sale is stored once, in UTC (datetime('now')), and the history reads it
   back with this computer's clock. The bill now does the same, so the invoice
   in the list and the paper in the customer's hand carry one time. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

// The bill is built in a child process so the timezone can be the pharmacy's
// own (Kabul, +04:30) without disturbing the machine running the tests.
function billIn(timezone, date) {
  const script = `
    const { receiptHTML } = require(${JSON.stringify(path.join(root, 'database/pdf.js'))});
    const date = ${JSON.stringify(date)};
    const bill = receiptHTML({ invoice_no: '1010', date, items: [], subtotal: 20, discount: 0, total: 20 }, { receipt_template: 'classic' });
    const pick = label => new RegExp('<span>' + label + ':<\\\\/span><b>([^<]*)<').exec(bill)[1];
    const history = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      .format(new Date(date.replace(' ', 'T') + 'Z'));
    console.log(JSON.stringify({ date: pick('Date'), time: pick('Time'), history }));
  `;
  const output = execFileSync(process.execPath, ['-e', script], { env: { ...process.env, TZ: timezone }, encoding: 'utf8' });
  return JSON.parse(output);
}

test('the printed bill and the sales history show one time for one sale', () => {
  const kabul = billIn('Asia/Kabul', '2026-12-12 08:21:00');
  // 08:21 UTC is the 12:51 sale the owner pointed at, in Kabul.
  // The bill is a 12-hour clock (the owner asked for that), so 12:51 PM is the
  // same moment the history shows as 12:51 PM.
  assert.equal(kabul.time, '12:51 PM', 'the bill shows the local hour');
  assert.equal(kabul.date, '2026-12-12', 'and the local day');
  assert.ok(kabul.history.includes('12:51'), `the history shows the same moment (${kabul.history})`);
  assert.ok(kabul.history.includes('Dec 12, 2026'), 'and the same day');
});

test('a sale that happens after midnight in Kabul keeps the local day on the bill', () => {
  // 20:10 UTC is already the next morning in Kabul (00:40).
  const late = billIn('Asia/Kabul', '2026-12-12 20:10:00');
  assert.equal(late.date, '2026-12-13', 'the bill carries the day the customer signed it');
  assert.equal(late.time, '12:40 AM', 'the bill says 12:40 AM, the history 12:40 AM');
  assert.ok(late.history.includes('12:40 AM'), 'the history agrees');
  // On a UTC computer the same stored sale prints exactly as stored.
  const utc = billIn('UTC', '2026-12-12 20:10:00');
  assert.equal(utc.date, '2026-12-12');
  assert.equal(utc.time, '08:10 PM');
});

test('a day without a time is printed as it is', () => {
  const plain = billIn('Asia/Kabul', '2026-12-12');
  assert.equal(plain.date, '2026-12-12');
});
