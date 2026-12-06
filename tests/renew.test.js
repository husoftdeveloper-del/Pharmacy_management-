'use strict';
/* Renewing the Serial key from the sign-in screen.

   The owner prints a serial in the License Generator, sends it to the pharmacy,
   and the pharmacist types it on the sign-in screen that says the licence ended.
   These tests use the generator's own code (buildPayload + signPayload) with a
   key pair made here, which is exactly what the owner's copy does with the key
   pair in %APPDATA%\Top In Tech License Generator\keys. */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const licence = require('../license');
const setupkey = require('../TopInTech-LicenseGenerator/lib/setupkey');
const serialLib = require('../TopInTech-LicenseGenerator/lib/serial');
const renew = require('../renew');

const root = path.join(__dirname, '..');
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
const otherPair = crypto.generateKeyPairSync('ed25519');
const otherPublicPem = otherPair.publicKey.export({ type: 'spki', format: 'pem' });

// The tests set the clock themselves: they must give the same answers on a
// laptop whose date is wrong, and they do not depend on the day they run.
const NOW = Date.parse('2030-06-01T09:00:00Z');
const LATER = '2031-06-01';

function serialFor({ expires = LATER, plan = '1y', product = 'Pharmacy Management', id = 'PH1234' } = {}) {
  // buildPayload works out the expiry from a plan and an issue date; the tests
  // need an exact date, so the payload is built the same way and x is set.
  const payload = {
    v: 1,
    k: serialLib.keyId(publicPem),
    id,
    pr: product,
    d: plan,
    i: '2030-06-01',
    x: expires
  };
  return serialLib.signPayload(payload, privatePem);
}

function temporaryDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-renew-'));
}

// ---- The serial is read back as the generator wrote it --------------------
test('a renewal reads the serial the owner printed', () => {
  const serial = serialFor();
  const checked = renew.readSerial(serial, publicPem);
  assert.equal(checked.valid, true, checked.reason);
  assert.equal(checked.signed, true);
  assert.equal(checked.payload.pr, 'Pharmacy Management');
  assert.equal(checked.payload.x, LATER);
  // The grouping the generator prints (dashes, lower case, spaces) is ignored.
  assert.equal(renew.readSerial(serialLib.formatSerial(serial).toLowerCase(), publicPem).valid, true);
  assert.equal(renew.readSerial(serial.replace(/x/g, 'X').replace(/(.{9})/g, '$1 '), publicPem).valid, true);
});

test('a serial that is not a serial is refused with a reason the screen can show', () => {
  for (const [serial, code] of [
    ['', 'serial-required'],
    ['7M2K4X', 'serial-key-invalid'],
    ['TIT1ABCDEF', 'serial-key-incomplete'],
    ['TIT1AB.CD', 'serial-key-invalid']
  ]) {
    const result = renew.readSerial(serial, publicPem);
    assert.equal(result.valid, false, serial);
    assert.equal(result.reason, code, serial);
  }
  // Every reason code the screen translates is one this module can produce.
  const screen = fs.readFileSync(path.join(root, 'src', 'scripts', 'app.js'), 'utf8');
  for (const code of ['serial-required', 'serial-key-incomplete', 'serial-key-invalid', 'serial-other-key-pair', 'serial-signature-invalid', 'serial-already-ended', 'serial-not-longer', 'pharmacy-required']) {
    assert.ok(screen.includes(`'${code}'`), `${code} has a sentence on the screen`);
  }
});

test('an edited serial and a foreign serial do not pass signature checking', () => {
  const serial = serialFor();
  // A payload character changed: the bytes no longer read as a serial, so it is
  // refused as not valid before the signature is even considered.
  const at = serial.indexOf('.') - 1;
  const broken = serial.slice(0, at) + (serial[at] === 'A' ? 'B' : 'A') + serial.slice(at + 1);
  const edited = renew.readSerial(broken, publicPem);
  assert.equal(edited.valid, false);
  assert.equal(edited.reason, 'serial-key-invalid');
  // A signature changed instead: the payload reads back, and the signature is
  // what refuses it.
  const dot = serial.indexOf('.');
  const sigAt = dot + 5;
  const resigned = serial.slice(0, sigAt) + (serial[sigAt] === 'A' ? 'B' : 'A') + serial.slice(sigAt + 1);
  assert.equal(renew.readSerial(resigned, publicPem).reason, 'serial-signature-invalid');
  // A serial signed by another key pair (another generator) is named as such.
  const foreign = renew.readSerial(serial, otherPublicPem);
  assert.equal(foreign.valid, false);
  assert.equal(foreign.reason, 'serial-other-key-pair');
  // And a serial made up by hand, without any signature, never passes.
  const madeUp = `TIT1${serialLib.base32Encode(Buffer.from(JSON.stringify({ v: 1, k: serialLib.keyId(publicPem), id: 'X', pr: 'Pharmacy Management', d: 'Y', i: '2030-06-01', x: '2031-01-01' })))}.${serialLib.base32Encode(crypto.randomBytes(64))}`;
  assert.equal(renew.readSerial(madeUp, publicPem).reason, 'serial-signature-invalid');
});

test('without the public key file a renewal still works, and says it was unchecked', () => {
  const serial = serialFor();
  const check = renew.readSerial(serial, '');
  assert.equal(check.valid, true);
  assert.equal(check.signed, false);
  const result = renew.renewal({ serial, pharmacy: 'Kabul Care Pharmacy', publicKeyPem: '', now: NOW });
  assert.equal(result.expiresOn, LATER);
  assert.equal(result.signed, false);
});

// ---- What the renewal writes ---------------------------------------------
test('the renewal produces the licence the sign-in screen and the License tab read', () => {
  const serial = serialFor({ expires: LATER });
  const result = renew.renewal({ serial, pharmacy: '  Kabul Care Pharmacy  ', publicKeyPem: publicPem, now: NOW });
  // The short key the Windows setup uses, with the same last valid day.
  assert.equal(result.key, setupkey.makeInstallKey(serial, LATER));
  assert.equal(result.key.length, 6, 'six characters, like 7M2K4X');
  const parsed = licence.parseKey(result.key);
  assert.ok(parsed, 'the key checks out');
  assert.equal(parsed.days, licence.dayNumberFrom(LATER));
  assert.equal(licence.expiresOn(parsed.days), LATER);
  assert.equal(result.pharmacy, 'Kabul Care Pharmacy', 'the name is trimmed');

  // Written where the setup writes it, and read back by the application.
  const dir = temporaryDir();
  const file = path.join(dir, 'license.json');
  fs.writeFileSync(file, JSON.stringify({ version: 1, key: result.key, days: result.days, pharmacy: result.pharmacy }));
  const state = licence.status({ files: [file], now: new Date(NOW) });
  assert.equal(state.found, true);
  assert.equal(state.key, result.key);
  assert.equal(state.pharmacy, 'Kabul Care Pharmacy');
  assert.equal(state.expired, false);
  assert.equal(state.expiresOn, LATER);
  // It lasts until the last moment of that day and no longer.
  assert.doesNotThrow(() => licence.assertUsable({ files: [file], now: new Date('2031-06-01T23:59:00Z') }));
  assert.throws(() => licence.assertUsable({ files: [file], now: new Date('2031-06-02T00:00:01Z') }), /Renew Serial key on the Owner/);
});

test('a lifetime serial needs no date, and a short one keeps its minute', () => {
  const life = renew.renewal({ serial: serialFor({ expires: '' }), pharmacy: 'A', publicKeyPem: publicPem, now: NOW });
  assert.equal(life.expiresOn, '');
  assert.equal(life.days, 0);
  assert.equal(licence.parseKey(life.key).days, 0, 'the key says "never ends"');
  assert.equal(licence.status({ files: [path.join(temporaryDir(), 'none.json')] }).found, false);

  const shortSerial = serialFor({ expires: '2030-06-01T07:40:00Z', plan: 'Q' });
  const short = renew.renewal({ serial: shortSerial, pharmacy: 'A', publicKeyPem: publicPem, now: Date.parse('2030-06-01T07:00:00Z') });
  assert.equal(short.expiresOn, '2030-06-01');
  assert.equal(short.minutes, 460);
  assert.equal(short.key.length, 12, 'the minute plan keeps the long key');
  assert.equal(short.key, setupkey.makeInstallKey(shortSerial, '2030-06-01T07:40:00Z').replace(/-/g, ''));
  // That licence really does end at 07:40, not at midnight.
  const dir = temporaryDir();
  const file = path.join(dir, 'minute.json');
  fs.writeFileSync(file, JSON.stringify({ version: 1, key: short.key, days: short.days, pharmacy: 'A' }));
  assert.doesNotThrow(() => licence.assertUsable({ files: [file], now: new Date('2030-06-01T07:39:00Z') }));
  assert.throws(() => licence.assertUsable({ files: [file], now: new Date('2030-06-01T07:41:00Z') }), /Renew Serial key on the Owner/);
});

// ---- The rules that protect the customer ---------------------------------
test('an ended serial cannot renew, and a renewal never shortens a licence', () => {
  const ended = serialFor({ expires: '2030-05-01' });
  assert.throws(
    () => renew.renewal({ serial: ended, pharmacy: 'A', publicKeyPem: publicPem, now: NOW }),
    error => error.code === 'serial-already-ended'
  );
  // This computer still has a licence until 2031; a serial that ends in 2030
  // would take a year away, so it is refused instead of quietly applied.
  const earlier = serialFor({ expires: '2030-12-01' });
  assert.throws(
    () => renew.renewal({
      serial: earlier, pharmacy: 'A', publicKeyPem: publicPem,
      current: { found: true, days: licence.dayNumberFrom('2031-12-31'), minutes: null },
      now: NOW
    }),
    error => error.code === 'serial-not-longer'
  );
  // The same rule uses the day remembered in the database when the file is gone.
  const kept = licence.dayNumberFrom('2031-12-31');
  assert.throws(
    () => renew.renewal({
      serial: earlier, pharmacy: 'A', publicKeyPem: publicPem,
      current: { found: false }, remembered: { days: kept, minutes: null },
      now: NOW
    }),
    error => error.code === 'serial-not-longer'
  );
  // A later serial is accepted, and a lifetime licence is never shortened.
  assert.equal(renew.renewal({
    serial: serialFor({ expires: '2032-01-01' }), pharmacy: 'A', publicKeyPem: publicPem,
    current: { found: true, days: licence.dayNumberFrom('2031-12-31'), minutes: null }, now: NOW
  }).expiresOn, '2032-01-01');
  assert.throws(
    () => renew.renewal({
      serial: serialFor({ expires: '2032-01-01' }), pharmacy: 'A', publicKeyPem: publicPem,
      current: { found: true, days: 0, minutes: null }, now: NOW
    }),
    error => error.code === 'serial-not-longer',
    'a licence for life cannot be renewed into a dated one'
  );
});

test('a renewal after the expiry date is the one the customer needs', () => {
  // The ten days the owner sold have run out; the renewal arrives afterwards.
  const old = setupkey.makeInstallKey(serialLib.signPayload({ v: 1, k: serialLib.keyId(publicPem), id: 'OLD', pr: 'Pharmacy Management', d: 'T', i: '2030-05-21', x: '2030-05-30' }, privatePem), '2030-05-30');
  const dir = temporaryDir();
  const file = path.join(dir, 'license.json');
  fs.writeFileSync(file, JSON.stringify({ version: 1, key: old, days: licence.dayNumberFrom('2030-05-30'), pharmacy: 'Kabul Care Pharmacy' }));
  const now = new Date('2030-06-01T09:00:00Z');
  assert.throws(() => licence.assertUsable({ files: [file], now }), /Renew Serial key on the Owner/);

  const result = renew.renewal({
    serial: serialFor({ expires: LATER }), pharmacy: 'Kabul Care Pharmacy',
    publicKeyPem: publicPem, current: licence.status({ files: [file], now }), now: now.getTime()
  });
  fs.writeFileSync(file, JSON.stringify({ version: 1, key: result.key, days: result.days, pharmacy: result.pharmacy }));
  // The sign-in screen works again, with the name and key it had before.
  assert.doesNotThrow(() => licence.assertUsable({ files: [file], now }));
  const state = licence.status({ files: [file], now });
  assert.equal(state.pharmacy, 'Kabul Care Pharmacy');
  assert.equal(state.expiresOn, LATER);
});

// ---- The application is wired to it --------------------------------------
test('the sign-in screen offers the button, the form, the message and the dashboard', () => {
  const app = fs.readFileSync(path.join(root, 'src', 'scripts', 'app.js'), 'utf8');
  // One button on the licence-ended screen.
  assert.match(app, /id="renew-open"/, 'the Renew Serial key button exists');
  assert.match(app, /t\('renewSerialKey'\)/, 'its label is translated');
  // One form with exactly two inputs: the pharmacy name and the serial key.
  const form = app.slice(app.indexOf('id="renew-form"'), app.indexOf('</form>', app.indexOf('id="renew-form"')));
  const inputs = form.match(/<(input|textarea)\b[^>]*name="/g) || [];
  assert.equal(inputs.length, 2, 'two fields only');
  assert.match(form, /name="pharmacy"/);
  assert.match(form, /name="serial"/);
  // Enter sends it, and the textarea does not take a new line instead.
  assert.match(app, /if\(ev\.key!=='Enter'\|\|ev\.shiftKey\)return;/, 'Enter submits');
  // Enter on the sign-in screen opens the form as well, without a submit event
  // the required fields would block.
  assert.match(app, /if\(ev\.key!=='Enter'\|\|notice\.hidden\)return;/, 'Enter opens the form');
  assert.match(app, /api\('renewLicence',\{pharmacy,serial\}\)/, 'it asks the main process to renew');
  // The exact sentence, then the dashboard with the old data.
  assert.ok(app.includes("t('renewSuccessTitle')"), 'the congratulations line is shown');
  assert.match(app, /async function continueToDashboard\(\)\{[^}]*await boot\(\);/, 'the program starts again with the same database');
  const i18n = fs.readFileSync(path.join(root, 'src', 'scripts', 'i18n.js'), 'utf8');
  assert.match(i18n, /renewSuccessTitle:'Congratulation For the new Serial key'/, 'word for word, in English');
  for (const key of ['renewSerialKey', 'pharmacyNameLabel', 'serialKeyLabel', 'renewSuccessTitle', 'renewedSignIn', 'licenceKeyUsed', 'licenceEndedAt', 'renewOpening', 'renewSerialNotLonger']) {
    assert.equal((i18n.match(new RegExp(`${key}:'`, 'g')) || []).length, 3, `${key} in all three languages`);
  }
  // Every sentence the renewal asks for exists: a missing key would show its own
  // name to the pharmacist instead of the sentence.
  global.document = { documentElement: { dataset: {}, lang: '', dir: '' } };
  const source = i18n.replace(/^export /gm, '') + '\nmodule.exports={t,setLanguage};\n';
  const scratch = path.join(temporaryDir(), 'i18n.cjs');
  fs.writeFileSync(scratch, source);
  const dictionary = require(scratch);
  for (const language of ['en', 'ps', 'fa-AF']) {
    dictionary.setLanguage(language);
    for (const key of ['renewSerialKey', 'renewSerialTitle', 'renewSerialIntro', 'pharmacyNameLabel', 'serialKeyLabel', 'serialKeyHint', 'renewSerialSubmit', 'renewBack', 'keyboardEnter', 'renewSuccessTitle', 'renewSuccessBody', 'renewSuccessUntil', 'renewSuccessForLife', 'renewOpening', 'renewedSignIn', 'renewPharmacyRequired', 'renewSerialRequired', 'renewSerialIncomplete', 'renewSerialInvalid', 'renewSerialOtherKeyPair', 'renewSerialSignature', 'renewSerialAlreadyEnded', 'renewSerialNotLonger', 'renewWriteFailed', 'licenceEndedAt', 'licenceKeyUsed']) {
      assert.notEqual(dictionary.t(key), key, `${key} is translated in ${language}`);
    }
  }
  // The licence is checked when the sign-in screen opens, not only on sign-in.
  assert.match(app, /licenceNotice=setup\?null:renewPanel\(\);/, 'the screen checks the licence as it opens');
  assert.match(app, /if\(info&&info\.expired\)showLicenceEnded/, 'an expired licence shows the notice');
  assert.match(app, /if\(licenceNotice\)licenceStatus\(licenceMessage\);/, 'the check runs after the screen is drawn');
});

test('the main process renews without touching the pharmacy data', () => {
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  assert.match(main, /const renew = requireLocal\('\.\/renew'\)/);
  // Public, like the sign-in screen: an expired licence cannot sign in.
  assert.match(main, /if \(c==='renewLicence'\) return renewLicence\(p\);/, 'the request is public');
  assert.match(main, /function renewLicence\(payload\)/);
  // It writes the setup's file in the setup's two places, and nothing else.
  assert.match(main, /function writeLicenceFile\(key, days, pharmacy\)/);
  assert.match(main, /JSON\.stringify\(\{ version: 1, key, days, pharmacy: String\(pharmacy \|\| ''\) \}\)/);
  assert.match(main, /path\.dirname\(process\.execPath\), licence\.FILE_NAME/);
  assert.match(main, /'Pharmacy Management', licence\.FILE_NAME/);
  assert.match(main, /rememberLicence\(\{ days: result\.days, minutes: result\.minutes \}\)/, 'the database copy is refreshed');
  // No SQL of the pharmacy is involved, and the file is never deleted.
  const body = main.slice(main.indexOf('function renewLicence(payload)'), main.indexOf('function assertLicence()'));
  assert.doesNotMatch(body, /DELETE|DROP|TRUNCATE|fs\.rmSync|unlinkSync/, 'a renewal never removes anything');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  assert.match(preload, /'renewLicence'/, 'the renderer may call it');
  // The public key, when installed, is part of the installed payload.
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('renew.js'), 'renew.js is packaged');
  assert.ok(pkg.build.files.includes('build/license-public.pem'), 'the public key is packaged when present');
  const guard = fs.readFileSync(path.join(root, 'scripts', 'payload-check.js'), 'utf8');
  assert.match(guard, /\/renew\.js/);
  assert.match(guard, /build', 'license-public\.pem/);
});

test('the flow works with the app as installed: pick a serial, type it, sign in', () => {
  // End to end inside one folder, with the real status/assert path the app uses.
  const dir = temporaryDir();
  const file = path.join(dir, 'license.json');
  const serial = serialFor({ expires: LATER });
  const now = new Date(NOW);
  // Day one: the ten-day licence the customer bought has already run out.
  const old = setupkey.makeInstallKey(serialLib.signPayload({ v: 1, k: serialLib.keyId(publicPem), id: 'OLD', pr: 'Pharmacy Management', d: 'T', i: '2030-05-21', x: '2030-05-30' }, privatePem), '2030-05-30');
  fs.writeFileSync(file, JSON.stringify({ version: 1, key: old, days: licence.dayNumberFrom('2030-05-30'), pharmacy: 'Kabul Care Pharmacy' }));
  // Typed the way the owner sends it: grouped, lower case, with a space.
  const request = { serial: ` ${serialLib.formatSerial(serial).toLowerCase()} `, pharmacy: 'Kabul Care Pharmacy' };
  assert.throws(() => licence.assertUsable({ files: [file], now }), /Renew Serial key on the Owner/);
  // The button sends exactly this request; renew.js answers it.
  const before = licence.status({ files: [file], now });
  assert.equal(before.expired, true, 'this computer is out of licence');
  assert.equal(before.pharmacy, 'Kabul Care Pharmacy');
  const result = renew.renewal({ ...request, publicKeyPem: publicPem, current: before, now: NOW });
  fs.writeFileSync(file, JSON.stringify({ version: 1, key: result.key, days: result.days, pharmacy: result.pharmacy }));
  // Signing in now passes the licence gate and reaches the password check.
  assert.doesNotThrow(() => licence.assertUsable({ files: [file], now: new Date('2031-06-01T20:00:00Z') }));
  // The same key is what Settings -> License shows.
  assert.equal(licence.status({ files: [file], now }).key, result.key);
  // A second press of the button with the same serial changes nothing: the
  // licence already ends on that day, and it is not shortened.
  assert.doesNotThrow(() => renew.renewal({ ...request, publicKeyPem: publicPem, current: licence.status({ files: [file], now }), now: NOW }));
});
