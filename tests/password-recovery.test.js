'use strict';
// "If a customer forgets the password, they must get back in by themselves."
// There is no email address on this computer, so the proof is the account's own
// question or the pharmacy's Serial key - and nothing else about the shop may
// change when a password is reset.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { openDatabase } = require('../database/database');
const { PharmacyService } = require('../database/service');

const root = path.resolve(__dirname, '..');

function fixture(t, options = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pharmacy-recovery-'));
  const db = openDatabase(directory);
  const s = new PharmacyService(db);
  s.setup({ username: 'admin', name: 'Administrator', password: 'CorrectHorse42!', pharmacyName: 'Kabul Care Pharmacy', recoveryQuestion: options.question ?? "What is my mother's name?", recoveryAnswer: options.answer ?? 'Zarmina' });
  const admin = s.get('SELECT * FROM users WHERE id=1');
  t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
  return { s, admin };
}

test('the question is stored hashed, never as the words that were typed', (t) => {
  const { s } = fixture(t);
  const row = s.get('SELECT recovery_question,recovery_hash FROM users WHERE id=1');
  assert.equal(row.recovery_question, "What is my mother's name?");
  assert.match(row.recovery_hash, /^scrypt:32768:[a-f0-9]{32}:[a-f0-9]{128}$/, 'the answer is a hash');
  assert.ok(!row.recovery_hash.includes('zarmina'), 'the answer itself is not on disk');
});

test('the account can be found by username, and shows only its own question', (t) => {
  const { s } = fixture(t);
  const found = s.resetLookup({ username: 'ADMIN' });
  assert.equal(found.username, 'admin', 'the username is matched without case');
  assert.equal(found.question, "What is my mother's name?");
  assert.equal(found.ownerKey, true, 'the Serial key door is always offered');
  assert.equal(found.hash, undefined, 'nothing secret is handed to the screen');
  assert.throws(() => s.resetLookup({ username: 'nobody' }), /no account/i);
});

test('the right answer sets a new password, the wrong one changes nothing', (t) => {
  const { s } = fixture(t);
  assert.throws(() => s.resetPassword({ username: 'admin', password: 'newpass123', mode: 'question', answer: 'Zarminaa' }), /not correct/i);
  assert.doesNotThrow(() => s.login({ username: 'admin', password: 'CorrectHorse42!' }), 'the old password still works');
  // Case and stray spaces must not matter: nobody types an answer twice the same.
  s.resetPassword({ username: 'admin', password: 'newpass123', mode: 'question', answer: '  ZARMINA ' });
  assert.equal(s.login({ username: 'admin', password: 'newpass123' }).user.username, 'admin');
  assert.throws(() => s.login({ username: 'admin', password: 'CorrectHorse42!' }), /invalid/i, 'the old password is gone');
});

test('a reset touches the password and nothing else', (t) => {
  const { s, admin } = fixture(t);
  s.saveEntity(admin, 'medicines', { name: 'Panadol', sku: 'PAN-1', unit: 'tablet', price: 25, cost: 15, reorder_level: 0, active: 1 });
  const before = s.get('SELECT COUNT(*) AS n FROM medicines').n;
  s.resetPassword({ username: 'admin', password: 'newpass123', mode: 'question', answer: 'Zarmina' });
  assert.equal(s.get('SELECT COUNT(*) AS n FROM medicines').n, before, 'the medicines are untouched');
  assert.equal(s.get('SELECT name,role,active FROM users WHERE id=1').role, 'admin', 'the role is untouched');
  assert.equal(s.get('SELECT name FROM users WHERE id=1').name, 'Administrator');
});

test('the password rules are the same as everywhere else', (t) => {
  const { s } = fixture(t);
  assert.throws(() => s.resetPassword({ username: 'admin', password: '12345', mode: 'question', answer: 'Zarmina' }), /6/i);
  assert.throws(() => s.resetPassword({ username: 'admin', password: 'x'.repeat(129), mode: 'question', answer: 'Zarmina' }), /6/i);
});

test('an account with no question can only be opened by the pharmacy key', (t) => {
  const { s } = fixture(t, { question: '', answer: '' });
  const found = s.resetLookup({ username: 'admin' });
  assert.equal(found.question, '');
  // Without the desktop's licence check installed, the key door is shut: no
  // caller can talk its way past it.
  assert.throws(() => s.resetPassword({ username: 'admin', password: 'newpass123', mode: 'owner', ownerKey: '7M2K4X' }), /Serial key/i);
  // With the check installed (main.js installs it for that one request), the
  // same call goes through.
  s.ownerKeyValid = (key) => key === '7M2K4X';
  assert.doesNotThrow(() => s.resetPassword({ username: 'admin', password: 'newpass123', mode: 'owner', ownerKey: '7M2K4X' }));
  assert.equal(s.login({ username: 'admin', password: 'newpass123' }).user.username, 'admin');
});

test('a switched-off account cannot be taken over', (t) => {
  const { s, admin } = fixture(t);
  s.saveUser(admin, { username: 'cashier', name: 'Cashier', password: 'CashierPass1', role: 'cashier', active: 0, permissions: {}, recoveryQuestion: 'My pet?', recoveryAnswer: 'Mishi' });
  assert.throws(() => s.resetPassword({ username: 'cashier', password: 'newpass123', mode: 'question', answer: 'Mishi' }), /switched off/i);
});

test('every attempt is written to the audit log', (t) => {
  const { s } = fixture(t);
  s.resetLookup({ username: 'admin' });
  assert.throws(() => s.resetPassword({ username: 'admin', password: 'newpass123', mode: 'question', answer: 'Wrong' }));
  s.resetPassword({ username: 'admin', password: 'newpass123', mode: 'question', answer: 'Zarmina' });
  const actions = s.all("SELECT action FROM audit_logs WHERE action LIKE 'password_reset%' ORDER BY id").map((row) => row.action);
  assert.deepEqual(actions, ['password_reset_started', 'password_reset_refused', 'password_reset']);
});

test('the signed-in account can set its own question later', (t) => {
  const { s } = fixture(t, { question: '', answer: '' });
  const admin = s.get('SELECT * FROM users WHERE id=1');
  assert.equal(s.recoveryStatus(admin).question, '');
  s.saveRecovery(admin, { question: 'My first school?', answer: 'Istiqlal' });
  assert.equal(s.recoveryStatus(admin).question, 'My first school?');
  // And it works: the answer typed at the sign-in screen opens the account.
  s.resetPassword({ username: 'admin', password: 'newpass123', mode: 'question', answer: 'istiqlal' });
  assert.equal(s.login({ username: 'admin', password: 'newpass123' }).user.username, 'admin');
});

test('the sign-in screen carries the way back in, in all three languages', () => {
  const app = fs.readFileSync(path.join(root, 'src/scripts/app.js'), 'utf8');
  const recovery = fs.readFileSync(path.join(root, 'src/scripts/recovery.js'), 'utf8');
  const i18n = fs.readFileSync(path.join(root, 'src/scripts/i18n.js'), 'utf8');
  const preload = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
  // Keep the brand welcome on the left; give the form a clear, concise action heading.
  assert.match(app, /data-i18n="\$\{setup\?'firstRun':'welcomeBack'\}"/, 'Welcome back above the form');
  assert.match(app, /data-i18n="\$\{setup\?'setup':'login'\}"/, 'Sign in is the form heading');
  assert.match(app, /data-i18n="\$\{setup\?'setupTitle':'welcomeTitle'\}"/, 'the welcome remains on the brand panel');
  assert.match(i18n, /welcomeBack:'Welcome back'/);
  assert.match(i18n, /welcomeTitle:'Welcome to your pharmacy'/);
  // The link and the two steps.
  assert.match(app, /id="auth-forgot"/, 'the link is on the sign-in screen');
  assert.match(app, /recoveryScreen/, 'and it opens the way back in');
  assert.match(recovery, /recoverQuestion/, 'step one names the question');
  assert.match(recovery, /recoverOwner/, 'step two offers the Serial key');
  assert.match(recovery, /resetLookup/, 'it asks the service who the account is');
  assert.match(recovery, /resetPassword/, 'and sets the new password');
  assert.doesNotMatch(recovery, /name="email"|resetByEmail|mailto:/i, 'no email address is needed anywhere');
  // The channels exist on both sides, or nothing works on the owner's desktop.
  assert.match(main, /c==='resetLookup'\) return service\.resetLookup/);
  assert.match(main, /c==='resetPassword'\) \{/);
  for (const channel of ['resetLookup', 'resetPassword', 'recoveryStatus', 'saveRecovery']) {
    assert.ok(preload.includes(`'${channel}'`), `${channel} is allowed through the preload`);
  }
  // Every sentence the panel prints is translated three times.
  const keys = [...recovery.matchAll(/t\('([a-zA-Z]+)'\)/g)].map((m) => m[1]).filter((key) => !['div', 'createElement'].includes(key));
  for (const key of new Set(keys)) {
    const count = (i18n.match(new RegExp(`(^|[,{\\s])${key}:'`, 'gm')) || []).length;
    assert.equal(count, 3, `${key} is in en, ps and fa-AF`);
  }
});

test('every module the sign-in screen imports really exists where it says', () => {
  // A wrong relative path stops the whole screen before anything draws: the
  // window then sits on "Preparing your workspace…" for ever. Only the file
  // system can prove the path is right, so it is walked here.
  const files = ['src/scripts/app.js', 'src/scripts/recovery.js', 'src/components/ui.js', 'src/scripts/i18n.js'];
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    for (const [, target] of source.matchAll(/from '(\.[^']+)'/g)) {
      const resolved = path.resolve(path.dirname(path.join(root, file)), target);
      assert.ok(fs.existsSync(resolved), `${file} imports ${target}, which exists`);
    }
  }
});
