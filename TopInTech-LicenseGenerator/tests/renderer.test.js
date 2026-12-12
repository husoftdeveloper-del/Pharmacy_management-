'use strict';
/* Runs the real renderer script (src/scripts/app.js) against a tiny DOM stub
   and a fake preload bridge. Electron cannot start inside a headless test
   runner, so this is the closest thing to opening the window: it proves the
   page wiring, the table rendering, generation, copying, filtering, status
   changes and error toasts all work with the payloads main.js sends.        */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const rendererSource = fs.readFileSync(path.join(root, 'src/scripts/app.js'), 'utf8');

class Element {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.attributes = new Map();
    this.listeners = new Map();
    this.style = {};
    this.dataset = {};
    this.className = '';
    this.value = '';
    this.title = '';
    this.placeholder = '';
    this.hidden = false;
    this.disabled = false;
    this.selected = false;
    this.scrollTop = 0;
    this._text = '';
  }
  get textContent() { return this._text; }
  set textContent(value) { this._text = String(value); }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = [...nodes]; }
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }
  dispatch(type, extra = {}) {
    const event = { type, target: this, preventDefault() {}, key: '', ...extra };
    for (const handler of this.listeners.get(type) || []) handler(event);
    return event;
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name); }
  focus() { this.focused = true; }
  select() { this.selectedText = true; }
  remove() { this.removed = true; }
}

function buildDocument() {
  const elements = new Map();
  // Every opening tag that carries an id becomes one element, with its real tag
  // name and any boolean attribute the page set (hidden matters: the settings
  // window and the sign-in form both start hidden on purpose).
  for (const match of html.matchAll(/<([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g)) {
    const id = /\bid="([^"]+)"/.exec(match[2]);
    if (!id) continue;
    const element = new Element(match[1]);
    element.hidden = /(^|\s)hidden(\s|=|$)/.test(match[2]);
    if (/(^|\s)disabled(\s|=|$)/.test(match[2])) element.disabled = true;
    elements.set(id[1], element);
  }
  // A browser select uses its first option as the value until the user picks.
  for (const select of html.matchAll(/<select id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    const first = select[2].match(/<option value="([^"]*)"/);
    if (first) elements.get(select[1]).value = first[1];
  }
  const documentListeners = new Map();
  const document = {
    elements,
    body: new Element('body'),
    querySelector(selector) {
      const id = selector.startsWith('#') ? selector.slice(1) : '';
      if (!elements.has(id)) throw new Error(`the renderer asked for ${selector}, which the page does not have`);
      return elements.get(id);
    },
    createElement(tag) { return new Element(tag); },
    addEventListener(type, handler) {
      if (!documentListeners.has(type)) documentListeners.set(type, []);
      documentListeners.get(type).push(handler);
    },
    dispatch(type, extra = {}) {
      for (const handler of documentListeners.get(type) || []) handler({ type, preventDefault() {}, ...extra });
    },
    execCommand() { return true; }
  };
  return { document, elements };
}

const LICENSE_ROWS = [
  {
    id: 2, serial: 'TIT1AAAA.BBBB', product: 'Pharmacy Management', plan: 'Y',
    issued_on: '2026-11-15', expires_on: '2027-11-15', key_id: 'KID1234567', status: 'unused',
    assigned_to: '', note: '', created_at: '2026-11-15 08:00:00', updated_at: '2026-11-15 08:00:00',
    planId: '1y', planLabel: '1 Year', formatted: 'TIT1AAAAA-BBBBB.CCCCC-DDDDD', plain: 'TIT1AAAA.BBBB'
  },
  {
    id: 1, serial: 'TIT1CCCC.DDDD', product: 'Clinic Manager', plan: 'L',
    issued_on: '2026-10-01', expires_on: '', key_id: 'KID1234567', status: 'assigned',
    assigned_to: 'Kabul Pharmacy', note: 'paid', created_at: '2026-10-01 09:00:00', updated_at: '2026-10-01 09:00:00',
    planId: 'lifetime', planLabel: 'Lifetime', formatted: 'TIT1CCCCC-DDDDD.EEEEE-FFFFF', plain: 'TIT1CCCC.DDDD'
  }
];

function createApp() {
  const { document, elements } = buildDocument();
  const calls = [];
  const clipboard = [];
  const timers = [];
  // Tests flip this to pretend the desktop icon was missing or portable.
  const shortcut = { result: { created: false, reason: 'exists' } };
  const bridge = {
    call(channel, payload) {
      calls.push({ channel, payload });
      const respond = value => Promise.resolve(value);
      switch (channel) {
        case 'authState':
          return respond({
            configured: this.configured !== false, username: 'mynewpharmacy', signedIn: this.signedIn !== false,
            locked: false, retryInSeconds: 0, hasRecovery: true, hasRemembered: Boolean(this.remembered)
          });
        case 'signIn':
          if (this.rejectSignIn) return Promise.reject(new Error(this.rejectSignIn));
          return respond({ configured: true, signedIn: true, signedInAs: payload.username, locked: false });
        case 'register':
          return respond({ configured: true, signedIn: true, signedInAs: payload.username, locked: false, recoveryCode: 'ABCDE-23456' });
        case 'status':
          return respond({
            keyId: 'KID1234567',
            publicKey: '-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----\n',
            folder: 'C:\\Data\\keys', privateKeyFile: 'C:\\Data\\keys\\private.pem',
            publicKeyFile: 'C:\\Data\\keys\\public.pem', createdAt: '2026-11-01T06:30:00.000Z',
            created: '2026-11-01T06:30:00.000Z',
            version: '1.0.0', userData: 'C:\\Data', database: 'C:\\Data\\licenses.sqlite',
            counts: { total: 2, unused: 1, assigned: 1, used: 0 }
          });
        case 'licenses':
          return respond({ licenses: LICENSE_ROWS, stats: { total: 2, unused: 1, assigned: 1, used: 0 } });
        case 'generate':
          return respond({
            license: {
              ...LICENSE_ROWS[0], id: 3, product: payload.product, plan: 'Y', status: 'unused',
              issued_on: '2026-11-15', expires_on: '2027-11-15',
              planLabel: '1 Year', formatted: 'TIT1NEWKE-Y1234.ABCDE-FGHJK'
            },
            counts: { total: 3, unused: 2, assigned: 1, used: 0 },
            payload: {}
          });
        case 'verify':
          return respond({ valid: true, reason: '', product: payload.serial.includes('BAD') ? '' : 'Pharmacy Management', plan: '1 Year', issued: '2026-11-15', expires: '2027-11-15' });
        case 'setStatus': {
          assert.equal(payload.status, 'used');
          return respond({ license: { ...LICENSE_ROWS[0], status: 'used' }, counts: {} });
        }
        case 'removeLicense':
          return Promise.reject(new Error('A used license cannot be deleted.'));
        case 'export':
          return respond({ path: 'C:\\Exports\\licenses.csv', count: 2 });
        case 'backupKeys':
          return respond({ path: 'C:\\Backups\\keys' });
        case 'createShortcut':
          return respond(shortcut.result);
        case 'showShortcut':
          return respond({ shown: true, path: payload.path });
        case 'settingsInfo':
          if (this.rejectSettingsInfo) return Promise.reject(new Error(this.rejectSettingsInfo));
          return respond({
            // After a rename the main process reads the new name from the
            // database, so the fake does the same.
            username: this.username || 'mynewpharmacy', createdAt: '2026-11-01T06:30:00.000Z', maxAttempts: 5,
            passwordMin: 6, passwordMax: 128, signedInAs: this.username || 'mynewpharmacy',
            version: '2.3.8', dataFolder: 'C:\\Data', databaseFile: 'C:\\Data\\licenses.sqlite',
            databaseBytes: 40960, keyId: 'KID1234567',
            counts: { total: 2, unused: 1, assigned: 1, used: 0 },
            platform: 'win32 x64', electron: '39.8.10', node: '22.22.3'
          });
        case 'changePassword':
          if (this.rejectPassword === true) return Promise.reject(new Error(this.rejectPasswordMessage || 'The current password is not correct.'));
          return respond({ username: 'mynewpharmacy', changed: true, signedIn: true, signedInAs: 'mynewpharmacy', configured: true, locked: false });
        case 'changeUsername':
          if (this.rejectUsername === true) return Promise.reject(new Error(this.rejectUsernameMessage || 'The password is not correct.'));
          this.username = payload.username;
          return respond({ username: payload.username, changed: true, signedIn: true, signedInAs: payload.username, configured: true, locked: false });
        case 'signOut':
          return respond({ signedIn: false });
        case 'resetPassword':
          if (this.rejectReset) return Promise.reject(new Error(this.rejectReset));
          return respond({ configured: true, signedIn: true, signedInAs: 'mynewpharmacy', locked: false, reset: true, hasRecovery: true });
        case 'rememberComputer':
          this.remembered = payload.remember !== false;
          return respond({ remembered: payload.remember !== false, devices: payload.remember ? 1 : 0, expiresAt: '2027-01-01T00:00:00.000Z' });
        case 'openWithPass':
          if (this.rejectRemembered) return Promise.reject(new Error('This computer is not remembered any more. Sign in with the password.'));
          return respond({ configured: true, signedIn: true, signedInAs: 'mynewpharmacy', locked: false });
        case 'newRecoveryCode':
          if (this.rejectRecovery === true) return Promise.reject(new Error('The current password is not correct.'));
          return respond({ recoveryCode: 'ABCDE-23456' });
        default:
          return respond({});
      }
    }
  };

  const sandbox = {
    window: { generator: bridge },
    document,
    navigator: { clipboard: { writeText: text => { clipboard.push(text); return Promise.resolve(); } } },
    console,
    setTimeout: (fn, delay) => { timers.push({ fn, delay }); return timers.length; },
    clearTimeout: () => {},
    __result: undefined
  };
  vm.createContext(sandbox);
  vm.runInContext(rendererSource, sandbox, { filename: 'src/scripts/app.js' });

  const settle = async () => {
    for (let i = 0; i < 6; i += 1) await new Promise(resolve => setImmediate(resolve));
  };

  return { document, elements, calls, clipboard, timers, sandbox, settle, shortcut, bridge };
}

test('the window opens on the sign-in form, not on the tool', async () => {
  const app = createApp();
  app.bridge.signedIn = false;
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  assert.equal(app.elements.get('login-screen').hidden, false, 'the form is visible');
  assert.equal(app.elements.get('app-main').hidden, true, 'the tool stays behind it');
  assert.match(app.elements.get('login-lead').textContent, /Owner sign-in/);
  assert.equal(app.elements.get('login-submit-label').textContent, 'Sign in');
  // Nothing sensitive is fetched before sign-in.
  assert.equal(app.calls.some(call => call.channel === 'status'), false);
  assert.equal(app.calls.some(call => call.channel === 'licenses'), false);
});

test('a wrong password keeps the window locked and shows the reason', async () => {
  const app = createApp();
  app.bridge.signedIn = false;
  app.bridge.rejectSignIn = 'Wrong username or password. 4 attempts left.';
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  app.elements.get('login-username').value = 'mynewpharmacy';
  app.elements.get('login-password').value = 'wrong-pass';
  app.elements.get('login-form').dispatch('submit');
  await app.settle();
  assert.match(app.elements.get('login-error').textContent, /4 attempts left/);
  assert.equal(app.elements.get('app-main').hidden, true, 'still locked');
  assert.equal(app.calls.some(call => call.channel === 'licenses'), false);
});

test('the right password opens the tool', async () => {
  const app = createApp();
  app.bridge.signedIn = false;
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  app.elements.get('login-username').value = 'mynewpharmacy';
  app.elements.get('login-password').value = 'HKDEVELOPER2';
  app.elements.get('login-form').dispatch('submit');
  await app.settle();
  assert.equal(app.elements.get('login-screen').hidden, true);
  assert.equal(app.elements.get('app-main').hidden, false);
  assert.equal(app.elements.get('key-id').textContent, 'KID1234567');
});

test('the first run asks to create the owner account instead of signing in', async () => {
  const app = createApp();
  app.bridge.configured = false;
  app.bridge.signedIn = false;
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  assert.equal(app.elements.get('login-confirm-field').hidden, false, 'confirm password is shown');
  assert.equal(app.elements.get('login-submit-label').textContent, 'Create owner account');
  app.elements.get('login-username').value = 'mynewpharmacy';
  app.elements.get('login-password').value = 'HKDEVELOPER2';
  app.elements.get('login-confirm').value = 'HKDEVELOPER3';
  app.elements.get('login-form').dispatch('submit');
  await app.settle();
  assert.match(app.elements.get('login-error').textContent, /do not match/);
  assert.equal(app.elements.get('app-main').hidden, true);

  app.elements.get('login-confirm').value = 'HKDEVELOPER2';
  app.elements.get('login-form').dispatch('submit');
  await app.settle();
  // A new account comes with a recovery code: it is shown once, over the closed
  // tool, and the tool opens when the owner says it is written down.
  assert.equal(app.elements.get('login-code').hidden, false, 'the recovery code is shown once');
  assert.equal(app.elements.get('login-code-value').textContent, 'ABCDE-23456');
  assert.equal(app.elements.get('app-main').hidden, true, 'the tool waits until the code is written down');
  app.elements.get('login-code-done').dispatch('click');
  await app.settle();
  assert.equal(app.elements.get('app-main').hidden, false, 'then the account is created and the tool opens');
});

test('a forgotten password is reset from the sign-in screen with the recovery code', async () => {
  const app = createApp();
  app.bridge.signedIn = false;
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  assert.equal(app.elements.get('login-forgot').hidden, false, 'the way back in is offered');
  app.elements.get('login-forgot').dispatch('click');
  assert.equal(app.elements.get('login-recover').hidden, false, 'the small form opens');
  assert.equal(app.elements.get('login-submit').hidden, true, 'and the sign-in button steps aside');

  // A wrong code says so and keeps the tool locked.
  app.bridge.rejectReset = 'That recovery code is not right. 4 attempts left.';
  app.elements.get('recover-code').value = 'AAAAA-AAAAA';
  app.elements.get('recover-password').value = 'NewSecret9';
  app.elements.get('recover-confirm').value = 'NewSecret9';
  app.elements.get('recover-submit').dispatch('click');
  await app.settle();
  assert.match(app.elements.get('recover-error').textContent, /4 attempts left/);
  assert.equal(app.elements.get('app-main').hidden, true);

  assert.equal(app.elements.get('recover-code').value, '', 'the wrong code is cleared out');
  assert.equal(app.elements.get('recover-password').value, '', 'and so is the password');

  // Two different new passwords are caught before anything is sent.
  app.bridge.rejectReset = '';
  app.elements.get('recover-code').value = 'ABCDE-23456';
  app.elements.get('recover-password').value = 'NewSecret9';
  app.elements.get('recover-confirm').value = 'Different9';
  app.elements.get('recover-submit').dispatch('click');
  await app.settle();
  assert.match(app.elements.get('recover-error').textContent, /do not match/);

  // The right code opens the tool.
  app.elements.get('recover-code').value = 'ABCDE-23456';
  app.elements.get('recover-confirm').value = 'NewSecret9';
  app.elements.get('recover-submit').dispatch('click');
  await app.settle();
  assert.equal(app.elements.get('app-main').hidden, false, 'the tool opens');
  const sent = app.calls.filter(call => call.channel === 'resetPassword').pop();
  assert.equal(sent.payload.code, 'ABCDE-23456');
  assert.equal(sent.payload.password, 'NewSecret9');
});

test('the renderer boots, fills the key badge, paths and statistics', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  assert.equal(app.elements.get('key-id').textContent, 'KID1234567');
  assert.equal(app.elements.get('app-version').textContent, '1.0.0');
  assert.match(app.elements.get('paths').textContent, /Data: C:\\Data/);
  assert.match(app.elements.get('public-key').value, /BEGIN PUBLIC KEY/);
  assert.match(app.elements.get('key-note').textContent, /Created 2026-11-01/);
  assert.equal(app.elements.get('stat-total').textContent, '2');
  assert.equal(app.elements.get('stat-unused').textContent, '1');
  assert.equal(app.elements.get('stat-assigned').textContent, '1');
  assert.equal(app.elements.get('stat-used').textContent, '0');
  assert.equal(app.elements.get('product').focused, true);
});

test('the table shows one row per license with status, plan and customer', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  const rows = app.elements.get('license-rows').children;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].children.length, 8, 'each row has eight cells');
  // Serial cell holds the grouped key and a copy button.
  assert.equal(rows[0].children[0].children[0].children[0].textContent, LICENSE_ROWS[0].formatted);
  // Duration tag, expiry and status select.
  assert.equal(rows[0].children[2].children[0].textContent, '1 Year');
  assert.equal(rows[0].children[4].textContent, '2027-11-15');
  assert.equal(rows[1].children[4].textContent, 'Never');
  assert.equal(rows[0].children[5].children[0].className, 'status-select');
  assert.equal(rows[1].children[5].children[0].className, 'status-select assigned');
  assert.equal(rows[1].children[6].children[0].value, 'Kabul Pharmacy');
  assert.equal(app.elements.get('empty-state').hidden, true);
  // Products already issued become suggestions for the next key.
  const suggestions = app.elements.get('product-list').children.map(option => option.value);
  assert.equal(JSON.stringify(suggestions), JSON.stringify(['Pharmacy Management', 'Clinic Manager']));
});

test('the customer field is empty-with-placeholder and the row actions are present', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  const first = app.elements.get('license-rows').children[0];
  assert.equal(first.children[6].children[0].value, '');
  assert.equal(first.children[6].children[0].placeholder, 'Unassigned');
  // Edit, copy, save and delete: the first button changes the duration.
  assert.equal(first.children[7].children[0].children.length, 4, 'edit, copy, save and delete');
  assert.equal(first.children[7].children[0].children[0].textContent, '✎', 'edit comes first');
});

test('generating a license fills the result panel and clears the note', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  app.elements.get('product').value = '  Pharmacy Management  ';
  app.elements.get('plan').value = '1y';
  app.elements.get('assigned-to').value = 'Kabul Pharmacy';
  app.elements.get('note').value = 'invoice 42';
  app.elements.get('generate-form').dispatch('submit');
  await app.settle();

  const generate = app.calls.find(entry => entry.channel === 'generate');
  // The payload object is built inside the vm realm, so compare its JSON.
  assert.equal(JSON.stringify(generate.payload),
    JSON.stringify({ product: 'Pharmacy Management', plan: '1y', assignedTo: 'Kabul Pharmacy', note: 'invoice 42' }));
  assert.equal(app.elements.get('result').hidden, false);
  assert.equal(app.elements.get('result-serial').value, 'TIT1NEWKE-Y1234.ABCDE-FGHJK');
  assert.match(app.elements.get('result-meta').textContent, /Pharmacy Management · 1 Year · expires 2027-11-15/);
  assert.equal(app.elements.get('note').value, '');
  assert.equal(app.elements.get('generate-error').textContent, '');
});

test('a product name shorter than two characters is stopped before any IPC call', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  app.elements.get('product').value = 'x';
  app.elements.get('generate-form').dispatch('submit');
  await app.settle();
  assert.equal(app.calls.some(entry => entry.channel === 'generate'), false);
  assert.match(app.elements.get('generate-error').textContent, /product name/);
  assert.equal(app.elements.get('product').focused, true);
});

test('copy buttons put the grouped and the bare serial on the clipboard', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  app.elements.get('result').hidden = false;
  app.elements.get('result-serial').value = 'TIT1AAAAA-BBBBB.CCCCC';
  app.elements.get('copy-serial').dispatch('click');
  app.elements.get('copy-plain').dispatch('click');
  await app.settle();
  assert.equal(JSON.stringify(app.clipboard), JSON.stringify(['TIT1AAAAA-BBBBB.CCCCC', 'TIT1AAAAABBBBBCCCCC']));
});

test('search and the status filter narrow the table without touching the database', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  const before = app.calls.length;

  app.elements.get('search').value = 'clinic';
  app.elements.get('search').dispatch('input');
  assert.equal(app.elements.get('license-rows').children.length, 1);
  assert.match(app.elements.get('license-rows').children[0].children[1].textContent, /Clinic Manager/);

  app.elements.get('search').value = 'kabul';
  app.elements.get('search').dispatch('input');
  assert.equal(app.elements.get('license-rows').children.length, 1, 'customer names are searchable');

  app.elements.get('search').value = 'zzz-no-match';
  app.elements.get('search').dispatch('input');
  assert.equal(app.elements.get('license-rows').children.length, 0);
  assert.equal(app.elements.get('empty-state').hidden, false);

  app.elements.get('search').value = '';
  app.elements.get('search').dispatch('input');
  app.elements.get('status-filter').value = 'unused';
  app.elements.get('status-filter').dispatch('change');
  assert.equal(app.elements.get('license-rows').children.length, 1);
  assert.equal(app.calls.length, before, 'filtering happens in the window');
});

test('changing a status select saves it and refreshes the list', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  const select = app.elements.get('license-rows').children[0].children[5].children[0];
  select.value = 'used';
  select.dispatch('change');
  await app.settle();
  const call = app.calls.find(entry => entry.channel === 'setStatus');
  assert.equal(JSON.stringify(call.payload), JSON.stringify({ id: 2, status: 'used' }));
  const licenses = app.calls.filter(entry => entry.channel === 'licenses');
  assert.ok(licenses.length >= 2, 'the list is reloaded after the change');
});

test('a refused delete shows a readable error toast and keeps the row', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  // Edit, copy, save, delete: delete is the fourth button now.
  const deleteButton = app.elements.get('license-rows').children[0].children[7].children[0].children[3];
  deleteButton.dispatch('click');
  await app.settle();
  const toasts = app.elements.get('toasts').children;
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].className, 'toast error');
  assert.match(toasts[0].children[1].textContent, /used license cannot be deleted/);
  assert.equal(app.elements.get('license-rows').children.length, 2);
});

test('verifying a serial reports it as genuine, and a damaged one as invalid', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  app.elements.get('verify-input').value = 'TIT1AAAAA-BBBBB.CCCCC';
  app.elements.get('verify-input').dispatch('keydown', { key: 'Enter' });
  await app.settle();
  const out = app.elements.get('verify-out');
  assert.equal(out.className, 'verify-out good');
  assert.match(out.textContent, /Genuine · Pharmacy Management · 1 Year · expires 2027-11-15/);

  app.elements.get('verify-input').value = '';
  app.elements.get('verify-button').dispatch('click');
  assert.equal(out.className, 'verify-out bad');
  assert.match(out.textContent, /Paste a serial key first/);
});

test('export and backup report the saved path in a toast', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  app.elements.get('export-csv').dispatch('click');
  app.elements.get('backup-keys').dispatch('click');
  await app.settle();
  const messages = app.elements.get('toasts').children.map(node => node.children[1].textContent);
  assert.ok(messages.some(text => /Exported 2 license\(s\) to C:\\Exports\\licenses\.csv/.test(text)));
  assert.ok(messages.some(text => /Keys backed up to C:\\Backups\\keys/.test(text)));
  assert.ok(app.calls.some(entry => entry.channel === 'export' && entry.payload.format === 'csv'));
});

test('the app checks the desktop icon on start-up and reports one it had to create', async () => {
  const app = createApp();
  app.shortcut.result = {
    created: true, allExisted: false,
    path: 'C:\\Users\\Owner\\OneDrive\\Desktop\\Top In Tech License Generator.lnk',
    paths: ['C:\\Users\\Owner\\OneDrive\\Desktop\\Top In Tech License Generator.lnk']
  };
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  const call = app.calls.find(entry => entry.channel === 'createShortcut');
  assert.ok(call, 'the window must ask main for the shortcut on start-up');
  const messages = app.elements.get('toasts').children.map(node => node.children[1].textContent);
  assert.ok(messages.some(text => text.startsWith('Desktop icon created in C:\\Users\\Owner\\OneDrive\\Desktop')),
    `toasts were ${JSON.stringify(messages)}`);
});

test('an icon that is already there produces no toast', async () => {
  const app = createApp();
  app.shortcut.result = { created: true, allExisted: true, path: 'C:\\Users\\Owner\\Desktop\\x.lnk', paths: ['C:\\Users\\Owner\\Desktop\\x.lnk'] };
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  assert.equal(app.elements.get('toasts').children.length, 0);
});

test('the Desktop shortcut button explains what happened and opens the folder', async () => {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  const before = app.calls.filter(entry => entry.channel === 'showShortcut').length;

  app.shortcut.result = {
    created: true, allExisted: false, path: 'C:\\Users\\Owner\\OneDrive\\Desktop\\Top In Tech License Generator.lnk',
    paths: ['C:\\Users\\Owner\\OneDrive\\Desktop\\Top In Tech License Generator.lnk', 'C:\\Users\\Owner\\Desktop\\Top In Tech License Generator.lnk']
  };
  app.elements.get('desktop-shortcut').dispatch('click');
  await app.settle();
  const shown = app.calls.filter(entry => entry.channel === 'showShortcut');
  assert.equal(shown.length, before + 1, 'the folder is opened so the icon can be confirmed by eye');

  app.shortcut.result = { created: true, allExisted: true, path: 'C:\\Users\\Owner\\Desktop\\x.lnk', paths: ['C:\\Users\\Owner\\Desktop\\x.lnk'] };
  app.elements.get('desktop-shortcut').dispatch('click');
  await app.settle();

  app.shortcut.result = { created: false, reason: 'portable' };
  app.elements.get('desktop-shortcut').dispatch('click');
  await app.settle();

  app.shortcut.result = {
    created: false, reason: 'Windows refused to write the desktop icon.',
    checked: ['C:\\Users\\Owner\\Desktop', 'C:\\Users\\Owner\\OneDrive\\Desktop'],
    exe: 'C:\\Users\\Owner\\AppData\\Local\\Programs\\Top In Tech License Generator\\Top In Tech License Generator.exe'
  };
  const shownBefore = app.calls.filter(entry => entry.channel === 'showShortcut').length;
  app.elements.get('desktop-shortcut').dispatch('click');
  await app.settle();
  const shownAfter = app.calls.filter(entry => entry.channel === 'showShortcut');
  assert.equal(shownAfter.length, shownBefore + 1, 'the program file is shown so the icon can be made by hand');
  assert.match(shownAfter[shownAfter.length - 1].payload.path, /Top In Tech License Generator\.exe$/);

  const messages = app.elements.get('toasts').children.map(node => node.children[1].textContent);
  assert.ok(messages.some(text => text.startsWith('Desktop icon created in 2 desktop folders')), JSON.stringify(messages));
  assert.ok(messages.some(text => text.startsWith('The desktop icon is already in')));
  assert.ok(messages.includes('The portable copy does not add a desktop icon'));
  const failure = messages.find(text => text.startsWith('Windows refused'));
  assert.ok(failure, JSON.stringify(messages));
  assert.match(failure, /Checked: .*OneDrive/);
});

/* ---- Settings ---------------------------------------------------------- */
async function signedInApp() {
  const app = createApp();
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  return app;
}

test('the settings window opens from the gear button and shows the owner account', async () => {
  const app = await signedInApp();
  assert.equal(app.elements.get('settings-window').hidden, true, 'it starts closed');
  app.elements.get('settings-button').dispatch('click');
  await app.settle();

  assert.equal(app.elements.get('settings-window').hidden, false, 'the gear opens it');
  assert.equal(app.elements.get('settings-user').textContent, 'mynewpharmacy');
  assert.match(app.elements.get('settings-created').textContent, /2026-11-01/);
  assert.equal(app.elements.get('settings-folder').textContent, 'C:\\Data');
  assert.match(app.elements.get('settings-database').textContent, /licenses\.sqlite/);
  assert.match(app.elements.get('settings-database').textContent, /40 KB/);
  assert.match(app.elements.get('settings-counts').textContent, /2 total/);
  assert.equal(app.elements.get('settings-key').textContent, 'KID1234567');
  assert.match(app.elements.get('settings-version').textContent, /2\.3\.8/);
  assert.equal(app.elements.get('new-username').value, 'mynewpharmacy', 'the current name is filled in');
  assert.equal(app.elements.get('current-password').focused, true, 'the password field is ready');
});

test('the account chip opens settings too, and Esc closes it', async () => {
  const app = await signedInApp();
  assert.equal(app.elements.get('account-name').textContent, 'mynewpharmacy', 'the top bar names the owner');
  app.elements.get('account-chip').dispatch('click');
  await app.settle();
  assert.equal(app.elements.get('settings-window').hidden, false);

  app.document.dispatch('keydown', { key: 'Escape' });
  assert.equal(app.elements.get('settings-window').hidden, true, 'Esc closes it');
  // The close button does the same.
  app.elements.get('settings-button').dispatch('click');
  await app.settle();
  app.elements.get('settings-close').dispatch('click');
  assert.equal(app.elements.get('settings-window').hidden, true);
});

test('changing the password sends the three fields and clears them', async () => {
  const app = await signedInApp();
  app.elements.get('settings-button').dispatch('click');
  await app.settle();
  app.elements.get('current-password').value = 'HKDEVELOPER2';
  app.elements.get('new-password').value = 'newSecret-2026';
  app.elements.get('confirm-password').value = 'newSecret-2026';
  app.elements.get('password-form').dispatch('submit', { preventDefault() {} });
  await app.settle();

  const sent = app.calls.find(call => call.channel === 'changePassword');
  assert.ok(sent, 'the change goes through the main process');
  assert.deepEqual({ ...sent.payload }, { current: 'HKDEVELOPER2', password: 'newSecret-2026', confirm: 'newSecret-2026' });
  assert.equal(app.elements.get('password-error').textContent, '', 'no error');
  assert.equal(app.elements.get('current-password').value, '', 'the fields are cleared');
  assert.equal(app.elements.get('new-password').value, '');
  assert.equal(app.elements.get('confirm-password').value, '');
});

test('the password form refuses an empty or mismatched change before any call', async () => {
  const app = await signedInApp();
  app.elements.get('settings-button').dispatch('click');
  await app.settle();
  const before = app.calls.filter(call => call.channel === 'changePassword').length;

  app.elements.get('password-form').dispatch('submit', { preventDefault() {} });
  await app.settle();
  assert.match(app.elements.get('password-error').textContent, /current password/i);

  app.elements.get('current-password').value = 'HKDEVELOPER2';
  app.elements.get('new-password').value = 'newSecret-2026';
  app.elements.get('confirm-password').value = 'different-2026';
  app.elements.get('password-form').dispatch('submit', { preventDefault() {} });
  await app.settle();
  assert.match(app.elements.get('password-error').textContent, /do not match/i);
  assert.equal(app.calls.filter(call => call.channel === 'changePassword').length, before, 'nothing was sent');
});

test('a refused password change keeps the window open and shows the reason', async () => {
  const app = await signedInApp();
  app.bridge.rejectPassword = true;
  app.elements.get('settings-button').dispatch('click');
  await app.settle();
  app.elements.get('current-password').value = 'wrong-one';
  app.elements.get('new-password').value = 'newSecret-2026';
  app.elements.get('confirm-password').value = 'newSecret-2026';
  app.elements.get('password-form').dispatch('submit', { preventDefault() {} });
  await app.settle();
  assert.equal(app.elements.get('password-error').textContent, 'The current password is not correct.');
  assert.equal(app.elements.get('settings-window').hidden, false, 'settings stays open for another try');
});

test('the username can be changed from settings, with the password', async () => {
  const app = await signedInApp();
  app.elements.get('settings-button').dispatch('click');
  await app.settle();
  app.elements.get('new-username').value = 'kabul-owner';
  app.elements.get('username-password').value = 'HKDEVELOPER2';
  app.elements.get('username-form').dispatch('submit', { preventDefault() {} });
  await app.settle();

  const sent = app.calls.find(call => call.channel === 'changeUsername');
  assert.ok(sent);
  assert.deepEqual({ ...sent.payload }, { username: 'kabul-owner', password: 'HKDEVELOPER2' });
  assert.equal(app.elements.get('username-password').value, '', 'the password field is cleared');
  assert.equal(app.elements.get('username-error').textContent, '');
  assert.equal(app.elements.get('settings-user').textContent, 'kabul-owner', 'the window shows the new name');
});

test('an empty username or missing password is stopped locally', async () => {
  const app = await signedInApp();
  app.elements.get('settings-button').dispatch('click');
  await app.settle();
  app.elements.get('new-username').value = '';
  app.elements.get('username-form').dispatch('submit', { preventDefault() {} });
  await app.settle();
  assert.match(app.elements.get('username-error').textContent, /Enter a username/i);
  app.elements.get('new-username').value = 'something';
  app.elements.get('username-form').dispatch('submit', { preventDefault() {} });
  await app.settle();
  assert.match(app.elements.get('username-error').textContent, /password/i);
  assert.equal(app.calls.some(call => call.channel === 'changeUsername'), false);
});

test('signing out from settings locks the window again', async () => {
  const app = await signedInApp();
  app.elements.get('settings-button').dispatch('click');
  await app.settle();
  app.elements.get('settings-signout').dispatch('click');
  await app.settle();

  assert.ok(app.calls.some(call => call.channel === 'signOut'), 'the main process ends the session');
  assert.equal(app.elements.get('settings-window').hidden, true, 'settings closes');
  assert.equal(app.elements.get('login-screen').hidden, false, 'the sign-in form is back');
  assert.equal(app.elements.get('app-main').hidden, true, 'the tool is hidden');
});

test('the settings buttons reach the same operations as the main window', async () => {
  const app = await signedInApp();
  app.elements.get('settings-button').dispatch('click');
  await app.settle();
  for (const [button, channel] of [['settings-open-folder', 'openDataFolder'], ['settings-backup-keys', 'backupKeys'], ['settings-shortcut', 'createShortcut']]) {
    app.elements.get(button).dispatch('click');
    await app.settle();
    assert.ok(app.calls.some(call => call.channel === channel), `${button} calls ${channel}`);
  }
});

/* ---- remember this computer --------------------------------------------
   The owner said the password prompt every morning is the problem. Ticking the
   box must sign him in without a password on the next start, and Sign out must
   bring the form back. */
test('a remembered computer opens the tool without a password or a form', async () => {
  const app = createApp();
  app.bridge.signedIn = false;
  app.bridge.remembered = true;
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  assert.equal(app.elements.get('app-main').hidden, false, 'the tool opens by itself');
  assert.equal(app.elements.get('login-screen').hidden, true, 'no form is shown');
  assert.equal(app.calls.some(call => call.channel === 'openWithPass'), true, 'the remembered pass is used');
});

test('a retired remembered pass falls back to the sign-in form', async () => {
  const app = createApp();
  app.bridge.signedIn = false;
  app.bridge.remembered = true;
  app.bridge.rejectRemembered = true;
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  assert.equal(app.elements.get('app-main').hidden, true);
  assert.equal(app.elements.get('login-screen').hidden, false, 'the form is back');
});

test('signing in with the box ticked asks the tool to remember this computer', async () => {
  const app = createApp();
  app.bridge.signedIn = false;
  app.document.dispatch('DOMContentLoaded');
  await app.settle();
  assert.equal(app.elements.get('login-remember').checked, true, 'the box starts ticked');
  app.elements.get('login-username').value = 'mynewpharmacy';
  app.elements.get('login-password').value = 'HKDEVELOPER2';
  app.elements.get('login-form').dispatch('submit');
  await app.settle();
  const sent = app.calls.filter(call => call.channel === 'rememberComputer').pop();
  assert.ok(sent, 'rememberComputer was called');
  assert.equal(sent.payload.remember, true);
  assert.equal(app.elements.get('app-main').hidden, false);

  // Unticked, the same sign-in leaves the computer unremembered.
  const other = createApp();
  other.bridge.signedIn = false;
  other.document.dispatch('DOMContentLoaded');
  await other.settle();
  other.elements.get('login-remember').checked = false;
  other.elements.get('login-username').value = 'mynewpharmacy';
  other.elements.get('login-password').value = 'HKDEVELOPER2';
  other.elements.get('login-form').dispatch('submit');
  await other.settle();
  assert.equal(other.calls.filter(call => call.channel === 'rememberComputer').pop().payload.remember, false);
});
