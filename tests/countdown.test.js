'use strict';
/* The licence countdown in Settings → License.

   The owner asked for a plain countdown: a customer with a 10-Day key sees
   "10 days left" on the day it is installed, "9 days left" the next day, and so
   on until the key expires. These tests pin that sequence, the 1-day wording,
   the expired state, a lifetime licence and the 10-minutes plan. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const licence = require('../license');
const setupkey = require('../TopInTech-LicenseGenerator/lib/setupkey');
const countdownModule = require('../src/scripts/licence-countdown.js');

const { countdown, countdownText, dayNumber } = countdownModule;

// A licence file exactly as the Windows setup writes it, read back the way the
// app reads it: the key carries the last valid day, so the tests cannot drift
// from the real arithmetic.
function licenceState(expiresOn, minutes = null) {
  const key = minutes === null
    ? setupkey.makeInstallKey('TIT1COUNTDOWN.SERIAL', expiresOn)
    : setupkey.makeInstallKey('TIT1COUNTDOWN.SERIAL', `${expiresOn}T${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00Z`);
  const file = path.join(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pharmacy-countdown-')), 'license.json');
  fs.writeFileSync(file, JSON.stringify({ version: 1, key, days: licence.dayNumberFrom(expiresOn), pharmacy: 'Kabul Care Pharmacy' }));
  return licence.status({ files: [file], now: new Date(`${expiresOn}T08:00:00Z`) });
}

const at = day => new Date(`${day}T08:00:00Z`);
// A plain translator: the tests check which sentence is chosen, not its wording.
const t = key => `<${key}>`;

test('ten days left on day one, then nine, eight ... the countdown the owner asked for', () => {
  // The owner sells a 10-Day key on 2026-11-19; the setup writes the last valid
  // day (2026-11-28) into license.json.
  const info = licenceState('2026-11-28');
  assert.equal(info.expiresOn, '2026-11-28');
  assert.equal(info.expired, false);

  const seen = [];
  for (const day of ['2026-11-19', '2026-11-20', '2026-11-21', '2026-11-27', '2026-11-28']) {
    const state = countdown(info, at(day));
    assert.equal(state.state, 'running', day);
    seen.push(state.days);
  }
  assert.deepEqual(seen, [10, 9, 8, 2, 1], 'the number goes down by one each day');
  // The day after the last valid day the licence is over.
  assert.equal(countdown(info, at('2026-11-29')).state, 'expired');
});

test('the sentences are the ones a pharmacist reads', () => {
  const info = licenceState('2026-11-28');
  const dayOne = countdownText(countdown(info, at('2026-11-19')), t);
  assert.equal(dayOne.value, '10 <daysLeft>');
  assert.equal(dayOne.label, '<licenceDaysLeft>');
  assert.equal(dayOne.hint, '<licenceKeyExpires> <licenceExpiresOnText> 2026-11-28', 'the date it ends is the date in the licence file');

  const second = countdownText(countdown(info, at('2026-11-20')), t);
  assert.equal(second.value, '9 <daysLeft>');

  // The last day says "1 day left" in words, not "1 days left".
  const last = countdownText(countdown(info, at('2026-11-28')), t);
  assert.equal(last.value, '<dayLeft>');
  assert.equal(last.hint, '<licenceKeyExpires> <licenceExpiresToday>');

  const over = countdownText(countdown(info, at('2026-11-29')), t);
  assert.equal(over.value, '<licenceExpiredShort>');
  assert.equal(over.hint, '<licenceExpiredHint>');
});

test('a lifetime licence and a licence ending at a time', () => {
  // Lifetime: never counted down, and never "0 days left".
  const life = licenceState('');
  const lifeState = countdown(life, at('2031-01-01'));
  assert.equal(lifeState.state, 'lifetime');

  // The 10 Minutes plan: minutes, because "1 day left" would be a lie.
  const short = licenceState('2030-06-01', 460); // ends 07:40 UTC
  const before = countdown(short, new Date('2030-06-01T07:30:00Z'));
  assert.equal(before.state, 'running');
  assert.equal(before.minutes, 10);
  const text = countdownText(before, t);
  assert.equal(text.value, '10 <minutesLeft>');
  assert.equal(text.hint, '<licenceExpiresOn> 2030-06-01 07:40:00 UTC');
  // And it is over at the minute, not at midnight.
  assert.equal(countdown(short, new Date('2030-06-01T07:41:00Z')).state, 'expired');
});

test('a machine with no licence says nothing rather than "0 days left"', () => {
  assert.equal(countdown({ found: false }, new Date()).state, 'none');
  assert.equal(countdown(null, new Date()).state, 'none');
  assert.deepEqual(countdownText({ state: 'none' }, t), { value: '—', label: '', hint: '' });
});

test('the days are counted by UTC day number, so a late evening is still that day', () => {
  const info = licenceState('2026-11-28');
  assert.equal(countdown(info, new Date('2026-11-19T23:50:00Z')).days, 10);
  assert.equal(countdown(info, new Date('2026-11-20T00:10:00Z')).days, 9);
  assert.equal(dayNumber('2026-11-19T00:00:00Z'), dayNumber('2026-11-19T23:59:59Z'));
});

test('the Settings page shows it, under the key, in every language', () => {
  const settings = fs.readFileSync(path.join(root, 'src', 'pages', 'settings.js'), 'utf8');
  // One block, fed by the module, inside the License card.
  assert.match(settings, /id="licence-countdown"/, 'the countdown block exists');
  assert.match(settings, /id="licence-count"/);
  assert.match(settings, /id="licence-count-label"/);
  assert.match(settings, /id="licence-count-hint"/);
  assert.match(settings, /import \{countdown,countdownText\} from '\.\.\/scripts\/licence-countdown\.js'/, 'the page uses the tested module');
  // It sits after the key and the date, and it refreshes while the tab is open.
  assert.ok(settings.indexOf('id="license-key"') < settings.indexOf('id="licence-countdown"'), 'the countdown follows the key');
  assert.match(settings, /setInterval\(/, 'a licence ending at a time counts down');
  assert.match(settings, /clearClock\(\)/, 'the clock stops when the page goes');
  // The page reads the same numbers the sign-in screen does.
  assert.match(settings, /api\('licence'\)/);

  const i18n = fs.readFileSync(path.join(root, 'src', 'scripts', 'i18n.js'), 'utf8');
  for (const key of ['licenceDaysLeft', 'dayLeft', 'daysLeft', 'hoursLeft', 'minutesLeft', 'licenceTimeLeft', 'licenceKeyExpires', 'licenceExpiresToday', 'licenceExpiresOn', 'licenceExpiredShort', 'licenceExpiredHint', 'licenceNeverExpires']) {
    assert.equal((i18n.match(new RegExp(`${key}:'`, 'g')) || []).length, 3, `${key} in all three languages`);
  }

  // The styles draw it: a number, a sentence, and a bar that empties.
  const css = fs.readFileSync(path.join(root, 'src', 'styles', 'settings.css'), 'utf8');
  for (const rule of ['.licence-countdown{', '.licence-countdown-number strong{', '.licence-countdown-bar i{', '.licence-countdown.is-soon']) {
    assert.ok(css.includes(rule), rule);
  }
});
