'use strict';
/* Renderer for the License Generator. It never touches the filesystem, the
   database or the private key — everything goes through window.generator.call. */

const $ = selector => document.querySelector(selector);

const state = {
  licenses: [],
  stats: { total: 0, unused: 0, assigned: 0, used: 0 },
  search: '',
  status: '',
  busy: false,
  lockTimer: 0,
  settings: null
};

let toastTimer = 0;

function toast(message, kind = 'ok') {
  const host = $('#toasts');
  const node = document.createElement('div');
  node.className = `toast${kind === 'error' ? ' error' : ''}`;
  const mark = document.createElement('span');
  mark.className = 'mark';
  const text = document.createElement('span');
  text.textContent = message;
  node.append(mark, text);
  host.append(node);
  setTimeout(() => node.remove(), 2600);
  clearTimeout(toastTimer);
}

function setError(message) {
  $('#generate-error').textContent = message || '';
}

function plain(serial) {
  return String(serial || '').replace(/[^0-9A-Z]/gi, '');
}

async function call(channel, payload) {
  return window.generator.call(channel, payload);
}

/* ---- Copying ---------------------------------------------------------- */
async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} copied`);
  } catch {
    // Clipboard can be blocked on some Windows setups: fall back to a temp
    // textarea, still without touching anything but the DOM.
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.style.position = 'fixed';
    helper.style.opacity = '0';
    document.body.append(helper);
    helper.select();
    const done = document.execCommand('copy');
    helper.remove();
    toast(done ? `${label} copied` : 'Copy failed — select the text and press Ctrl+C', done ? 'ok' : 'error');
  }
}

/* ---- Rendering -------------------------------------------------------- */
function statusLabel(status) {
  return { unused: 'Unused', assigned: 'Assigned', used: 'Used' }[status] || 'Unused';
}

function pill(status) {
  const span = document.createElement('span');
  span.className = `status-pill${status === 'unused' ? '' : ` ${status}`}`;
  span.textContent = statusLabel(status);
  return span;
}

function iconButton(label, title, onClick, className = '') {
  const button = document.createElement('button');
  button.type = 'button';
  const disabled = className === 'disabled';
  button.className = `icon-btn${className ? ` ${className}` : ''}`;
  button.title = title;
  button.setAttribute('aria-label', title);
  button.textContent = label;
  if (disabled) {
    // A license that was already re-issued (or was itself a re-issue) has
    // nothing left to edit; the tooltip says why instead of failing on click.
    button.disabled = true;
    button.title = `${title} — already re-issued`;
  }
  button.addEventListener('click', onClick);
  return button;
}

function renderStats() {
  $('#stat-total').textContent = state.stats.total;
  $('#stat-unused').textContent = state.stats.unused;
  $('#stat-assigned').textContent = state.stats.assigned;
  $('#stat-used').textContent = state.stats.used;
}

// Products already used become suggestions, so the second key for the same
// product is typed exactly like the first.
function renderProductOptions() {
  const list = $('#product-list');
  const names = [...new Set(state.licenses.map(row => row.product).filter(Boolean))].slice(0, 25);
  list.replaceChildren(...names.map(name => {
    const option = document.createElement('option');
    option.value = name;
    return option;
  }));
}

function renderRows() {
  const body = $('#license-rows');
  body.replaceChildren();
  const term = state.search.trim().toLowerCase();
  const rows = state.licenses.filter(row => {
    if (state.status && row.status !== state.status) return false;
    if (!term) return true;
    return [row.serial, row.plain, row.product, row.assigned_to, row.note, row.planLabel]
      .filter(Boolean).some(value => String(value).toLowerCase().includes(term));
  });

  for (const row of rows) {
    const tr = document.createElement('tr');

    const serialCell = document.createElement('td');
    const wrap = document.createElement('div');
    wrap.className = 'serial-cell';
    const code = document.createElement('code');
    code.textContent = row.formatted;
    code.title = row.formatted;
    wrap.append(code);
    wrap.append(iconButton('⧉', 'Copy serial key', () => copyText(row.formatted, 'Serial key')));
    // The short key the customer typed into the setup, for a license sold earlier.
    wrap.append(iconButton('⌨', 'Copy install key for the setup', () => copyText(row.installKey, 'Install key')));
    serialCell.append(wrap);

    const product = document.createElement('td');
    product.textContent = row.product;
    product.title = row.product;

    const plan = document.createElement('td');
    const tag = document.createElement('span');
    tag.className = `plan-tag${row.planId === 'lifetime' ? ' lifetime' : ''}`;
    tag.textContent = row.planLabel;
    plan.append(tag);

    const issued = document.createElement('td');
    issued.className = 'muted';
    issued.textContent = String(row.issued_on || '').slice(0, 10);

    const expires = document.createElement('td');
    expires.className = 'muted';
    expires.textContent = row.expiresLabel || row.expires_on || 'Never';

    const status = document.createElement('td');
    const select = document.createElement('select');
    select.className = `status-select${row.status === 'unused' ? '' : ` ${row.status}`}`;
    select.setAttribute('aria-label', `Status for ${row.formatted}`);
    for (const value of ['unused', 'assigned', 'used']) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = statusLabel(value);
      option.selected = row.status === value;
      select.append(option);
    }
    select.addEventListener('change', async () => {
      select.disabled = true;
      try {
        await call('setStatus', { id: row.id, status: select.value });
        toast(`Marked ${statusLabel(select.value).toLowerCase()}`);
        await refresh();
      } catch (error) {
        toast(error.message, 'error');
        await refresh();
      }
    });
    status.append(select);

    const customer = document.createElement('td');
    const input = document.createElement('input');
    input.className = 'customer-input';
    input.value = row.assigned_to || '';
    input.placeholder = 'Unassigned';
    input.maxLength = 120;
    input.setAttribute('aria-label', `Customer for ${row.formatted}`);
    const commit = async () => {
      if ((row.assigned_to || '') === input.value.trim()) return;
      try {
        await call('saveNote', { id: row.id, assignedTo: input.value.trim(), note: row.note || '' });
        await refresh();
      } catch (error) {
        toast(error.message, 'error');
      }
    };
    input.addEventListener('blur', commit);
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') input.blur();
    });
    customer.append(input);

    const actions = document.createElement('td');
    const group = document.createElement('div');
    group.className = 'actions-cell';
    group.append(
      // Edit: change how long this customer's licence lasts. The serial is
      // signed, so the tool signs a new one for the new duration instead.
      iconButton('✎', 'Edit the duration of this license', () => openEdit(row.id), row.canEdit === false ? 'disabled' : 'edit'),
      iconButton('⧉', 'Copy serial key', () => copyText(row.formatted, 'Serial key')),
      iconButton('↧', 'Save this serial as a text file', async () => {
        try {
          const saved = await call('export', { format: 'txt', ids: [row.id] });
          if (saved?.path) toast(`Saved to ${saved.path}`);
        } catch (error) {
          toast(error.message, 'error');
        }
      }),
      iconButton('✕', 'Delete this unused license', async () => {
        try {
          await call('removeLicense', { id: row.id });
          toast('License deleted');
          await refresh();
        } catch (error) {
          toast(error.message, 'error');
        }
      }, 'danger')
    );
    actions.append(group);

    tr.append(serialCell, product, plan, issued, expires, status, customer, actions);
    body.append(tr);
  }

  $('#empty-state').hidden = rows.length > 0;
}

async function refresh() {
  const data = await call('licenses', { search: '', status: '' });
  state.licenses = data.licenses;
  state.stats = data.stats;
  renderStats();
  renderRows();
  renderProductOptions();
}

/* ---- Status / keys ---------------------------------------------------- */
async function loadStatus() {
  const info = await call('status', {});
  $('#key-id').textContent = info.keyId;
  $('#app-version').textContent = info.version;
  $('#paths').textContent = `Data: ${info.userData}  ·  DB: ${info.database}`;
  if (Array.isArray(info.desktop) && info.desktop.length) {
    $('#paths').title = `Desktop folders checked for the icon:\n${info.desktop.join('\n')}`;
  }
  $('#public-key').value = info.publicKey;
  $('#key-note').textContent = info.created
    ? `Created ${String(info.created).slice(0, 10)} · private key stays in ${info.keyFolder}`
    : 'A new key pair was just created on this computer.';
  return info;
}

/* ---- Generate --------------------------------------------------------- */
async function generate(event) {
  event.preventDefault();
  if (state.busy) return;
  setError('');
  const product = $('#product').value.trim();
  if (product.length < 2) {
    setError('Enter a product name (at least 2 characters).');
    $('#product').focus();
    return;
  }
  state.busy = true;
  $('#generate').disabled = true;
  try {
    const { license } = await call('generate', {
      product,
      plan: $('#plan').value,
      assignedTo: $('#assigned-to').value.trim(),
      note: $('#note').value.trim()
    });
    showResult(license);
    $('#note').value = '';
    await refresh();
    toast('Serial key generated');
  } catch (error) {
    setError(error.message);
    toast(error.message, 'error');
  } finally {
    state.busy = false;
    $('#generate').disabled = false;
  }
}

function showResult(license) {
  $('#result').hidden = false;
  $('#result-serial').value = license.formatted;
  const expiry = license.expires_on ? `expires ${license.expiresLabel || license.expires_on}` : 'never expires';
  $('#result-meta').textContent = `${license.product} · ${license.planLabel} · ${expiry}`;
  const pillHost = $('#result-status');
  pillHost.className = `status-pill${license.status === 'unused' ? '' : ` ${license.status}`}`;
  pillHost.textContent = statusLabel(license.status);
  $('#result-serial').scrollTop = 0;
  $('#result-install-key').textContent = license.installKey || '—';
  // The key carries the last valid day: say it plainly, because this is when the
  // customer's application will stop signing in until the licence is renewed.
  // A minute licence prints its clock time too (2026-11-19 07:40 UTC), so
  // nobody has to work out what "10 Minutes" means in their own time zone.
  $('#result-install-expiry').textContent = license.installKeyExpires
    ? `The application stops at sign-in after ${license.installKeyExpires}.`
    : 'Lifetime key: the application never stops at sign-in.';
}

/* ---- Verify ----------------------------------------------------------- */
async function verify() {
  const out = $('#verify-out');
  const raw = $('#verify-input').value.trim();
  if (!raw) {
    out.className = 'verify-out bad';
    out.textContent = 'Paste a serial key first.';
    return;
  }
  try {
    const result = await call('verify', { serial: raw });
    if (result.valid) {
      out.className = 'verify-out good';
      out.textContent = `Genuine · ${result.product} · ${result.plan} · ${result.expires ? `expires ${result.expires}` : 'lifetime (never expires)'}`;
    } else {
      out.className = 'verify-out bad';
      out.textContent = `Not valid: ${result.reason}`;
    }
  } catch (error) {
    out.className = 'verify-out bad';
    out.textContent = error.message;
  }
}

/* ---- Wiring ----------------------------------------------------------- */
function wire() {
  $('#generate-form').addEventListener('submit', generate);
  $('#copy-serial').addEventListener('click', () => copyText($('#result-serial').value, 'Serial key'));
  $('#copy-install-key').addEventListener('click', () => copyText($('#result-install-key').textContent.trim(), 'Install key'));
  $('#copy-plain').addEventListener('click', () => copyText(plain($('#result-serial').value), 'Serial key'));
  $('#copy-json').addEventListener('click', () => {
    const [productLine, planLine] = ['#result-meta', '#result-status'];
    copyText(JSON.stringify({
      serial: $('#result-serial').value,
      meta: $(productLine).textContent,
      status: $(planLine).textContent
    }, null, 2), 'License JSON');
  });
  $('#verify-button').addEventListener('click', verify);
  $('#verify-input').addEventListener('keydown', event => {
    if (event.key === 'Enter') verify();
  });

  $('#search').addEventListener('input', event => {
    state.search = event.target.value;
    renderRows();
  });
  $('#status-filter').addEventListener('change', event => {
    state.status = event.target.value;
    renderRows();
  });

  for (const [selector, format] of [['#export-csv', 'csv'], ['#export-json', 'json'], ['#export-txt', 'txt']]) {
    $(selector).addEventListener('click', async () => {
      try {
        const saved = await call('export', { format, ids: [] });
        if (saved?.path) toast(`Exported ${saved.count} license(s) to ${saved.path}`);
      } catch (error) {
        toast(error.message, 'error');
      }
    });
  }

  $('#open-folder').addEventListener('click', async () => {
    try {
      await call('openDataFolder', {});
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  $('#copy-public').addEventListener('click', () => copyText($('#public-key').value, 'Public key'));
  $('#desktop-shortcut').addEventListener('click', async () => {
    try {
      const result = await call('createShortcut', {});
      state.shortcut = result;
      if (result.created) {
        const places = result.paths.length > 1 ? `${result.paths.length} desktop folders` : result.path;
        toast(result.allExisted
          ? `The desktop icon is already in ${places}`
          : `Desktop icon created in ${places}`);
        // Show the owner where it went, so it can be confirmed by eye.
        await call('showShortcut', { path: result.path });
      } else if (result.reason === 'portable') {
        toast('The portable copy does not add a desktop icon');
      } else {
        toast(`${result.reason} Checked: ${(result.checked || []).join(', ')}`, 'error');
        // Nothing could be written: show the program file itself, so the icon
        // can be made by hand with right-click → Send to → Desktop.
        if (result.exe) await call('showShortcut', { path: result.exe });
      }
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  $('#backup-keys').addEventListener('click', async () => {
    try {
      const saved = await call('backupKeys', {});
      if (saved?.path) toast(`Keys backed up to ${saved.path}`);
    } catch (error) {
      toast(error.message, 'error');
    }
  });
}

/* ---- Editing a license's duration --------------------------------------
   Add this at the very bottom of the file, after the existing wiring.
   The owner opens Edit on a sold license, chooses the new duration, and the
   tool signs a NEW serial for it. The customer then renews with the new key on
   the app's sign-in screen (Renew Serial key) and keeps every sale and record. */

function editOpen() {
  return $('#edit-window') && $('#edit-window').hidden === false;
}

function closeEdit() {
  const win = $('#edit-window');
  if (!win) return;
  win.hidden = true;
  $('#edit-error').textContent = '';
  $('#edit-result').hidden = true;
  $('#edit-form').hidden = false;
}

/* Open the window for one row. `id` lets the main process re-read the row, so a
   stale table can never re-issue something twice. */
async function openEdit(id) {
  const row = state.licenses.find(item => item.id === id);
  const win = $('#edit-window');
  if (!win) { toast('The edit window is missing from this build.', 'error'); return; }
  $('#edit-error').textContent = '';
  $('#edit-result').hidden = true;
  $('#edit-form').hidden = false;
  $('#edit-serial').textContent = row ? row.formatted : '';
  $('#edit-customer').textContent = row && row.assigned_to ? row.assigned_to : 'Unassigned';
  $('#edit-expires').textContent = row ? (row.expiresLabel || row.expires_on || 'Never') : '';
  $('#edit-plan').replaceChildren();
  $('#edit-plan').append(new Option('Loading…', ''));
  win.hidden = false;
  try {
    const info = await call('licenseForEdit', { id });
    $('#edit-serial').textContent = info.license.formatted;
    $('#edit-customer').textContent = info.license.assigned_to || 'Unassigned';
    $('#edit-expires').textContent = info.license.expiresLabel || info.license.expires_on || 'Never';
    $('#edit-plan').replaceChildren();
    for (const plan of info.plans) {
      $('#edit-plan').append(new Option(plan.label, plan.id, false, plan.id === info.license.planId));
    }
    // The row being edited lives on the select, so a table repaint cannot
    // lose track of it.
    $('#edit-plan').dataset.id = String(id);
    $('#edit-plan').focus();
  } catch (error) {
    $('#edit-error').textContent = error.message;
    $('#edit-plan').replaceChildren();
    $('#edit-confirm').disabled = true;
  }
}

async function saveEdit(event) {
  event.preventDefault();
  const win = $('#edit-window');
  const button = $('#edit-confirm');
  const id = Number($('#edit-plan').dataset.id || 0);
  const plan = $('#edit-plan').value;
  if (!id || !plan) { $('#edit-error').textContent = 'Choose a duration.'; return; }
  button.disabled = true;
  $('#edit-error').textContent = '';
  try {
    const result = await call('renewLicense', { id, plan });
    // The new key, ready to copy or save, and the day it ends.
    $('#edit-new-serial').value = result.license.formatted;
    $('#edit-new-install').value = result.license.installKey;
    $('#edit-new-expires').textContent = result.license.installKeyExpires
      ? `Ends ${result.license.installKeyExpires}`
      : 'Never expires';
    $('#edit-old-note').textContent = `The old serial is kept in the history, marked Used, so the customer list still shows what was sold first.`;
    $('#edit-form').hidden = true;
    $('#edit-result').hidden = false;
    $('#edit-copy-install').focus();
    toast('License re-issued — send the new key to the customer');
    await refresh();
  } catch (error) {
    $('#edit-error').textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

function wireEditWindow() {
  if (!$('#edit-window')) return;
  $('#edit-close').addEventListener('click', closeEdit);
  $('#edit-cancel').addEventListener('click', closeEdit);
  $('#edit-form').addEventListener('submit', saveEdit);
  $('#edit-window').addEventListener('mousedown', event => {
    if (event.target === $('#edit-window')) closeEdit();
  });
  $('#edit-copy-install').addEventListener('click', () => copyText($('#edit-new-install').value, 'Install key'));
  $('#edit-copy-serial').addEventListener('click', () => copyText($('#edit-new-serial').value, 'Serial key'));
  $('#edit-done').addEventListener('click', closeEdit);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && editOpen()) { event.preventDefault(); closeEdit(); }
  });
}

/* ---- Settings ----------------------------------------------------------
   One window for the owner: the account (password and username), where the data
   and keys live, and the running version. Nothing here writes a file directly:
   the current password is checked by the main process on every change.       */

function settingsError(id, message) {
  const slot = $(id);
  if (slot) slot.textContent = message || '';
}

function settingsOpen() {
  return $('#settings-window').hidden === false;
}

async function loadSettings() {
  const info = await call('settingsInfo', {});
  state.settings = info;
  $('#settings-user').textContent = info.username || info.signedInAs || '—';
  $('#settings-created').textContent = info.createdAt
    ? `· account created ${String(info.createdAt).slice(0, 10)}`
    : '';
  $('#account-name').textContent = info.signedInAs || info.username || 'Owner';
  $('#settings-folder').textContent = info.dataFolder || '—';
  const kb = info.databaseBytes ? ` · ${(info.databaseBytes / 1024).toFixed(0)} KB` : '';
  $('#settings-database').textContent = `${info.databaseFile || '—'}${kb}`;
  const counts = info.counts || {};
  $('#settings-counts').textContent = `${counts.total || 0} total · ${counts.unused || 0} unused · ${counts.assigned || 0} assigned · ${counts.used || 0} used`;
  $('#settings-key').textContent = info.keyId || '—';
  $('#settings-version').textContent = `${info.version || '—'} · Electron ${info.electron || '—'} · Node ${info.node || '—'}`;
  if ($('#settings-remembered')) {
    $('#settings-remembered').textContent = info.remembered
      ? 'Remembered — the password is not asked next time'
      : 'Not remembered — the password is asked every time';
  }
  $('#settings-platform').textContent = info.platform || '—';
  $('#password-hint').textContent = `${info.passwordMin || 6}–${info.passwordMax || 128} characters, and not the same as the username.`;
  if ($('#recovery-state')) {
    $('#recovery-state').textContent = info.hasRecovery
      ? `A recovery code exists${info.recoveryCreatedAt ? ` (made ${String(info.recoveryCreatedAt).slice(0, 10)})` : ''}. A new one replaces it.`
      : 'No recovery code yet. Make one now: it is the only way back in if the password is forgotten.';
  }
  return info;
}

async function openSettings() {
  settingsError('#password-error', '');
  settingsError('#username-error', '');
  for (const selector of ['#current-password', '#new-password', '#confirm-password', '#username-password']) {
    $(selector).value = '';
  }
  $('#settings-window').hidden = false;
  try {
    const info = await loadSettings();
    $('#new-username').value = info.username || '';
  } catch (error) {
    toast(error.message, 'error');
  }
  $('#current-password').focus();
}

function closeSettings() {
  $('#settings-window').hidden = true;
  $('#settings-recovery').hidden = true;
  $('#recovery-password').value = '';
  settingsError('#recovery-error', '');
  settingsError('#password-error', '');
  settingsError('#username-error', '');
}

async function savePassword(event) {
  event.preventDefault();
  const button = $('#save-password');
  const current = $('#current-password').value;
  const password = $('#new-password').value;
  const confirm = $('#confirm-password').value;
  settingsError('#password-error', '');
  if (!current) { settingsError('#password-error', 'Enter your current password.'); $('#current-password').focus(); return; }
  if (!password) { settingsError('#password-error', 'Enter a new password.'); $('#new-password').focus(); return; }
  if (password !== confirm) { settingsError('#password-error', 'The two new passwords do not match.'); $('#confirm-password').focus(); return; }
  button.disabled = true;
  try {
    await call('changePassword', { current, password, confirm });
    for (const selector of ['#current-password', '#new-password', '#confirm-password']) $(selector).value = '';
    toast('Password changed — use the new one next time');
    await loadSettings();
  } catch (error) {
    settingsError('#password-error', error.message);
    $('#current-password').select();
  } finally {
    button.disabled = false;
  }
}

async function saveUsername(event) {
  event.preventDefault();
  const button = $('#save-username');
  const username = $('#new-username').value.trim();
  const password = $('#username-password').value;
  settingsError('#username-error', '');
  if (!username) { settingsError('#username-error', 'Enter a username.'); $('#new-username').focus(); return; }
  if (!password) { settingsError('#username-error', 'Enter your password to confirm.'); $('#username-password').focus(); return; }
  button.disabled = true;
  try {
    const result = await call('changeUsername', { username, password });
    $('#username-password').value = '';
    toast(result.changed ? `Username changed to ${result.username}` : 'That is already your username');
    await loadSettings();
  } catch (error) {
    settingsError('#username-error', error.message);
  } finally {
    button.disabled = false;
  }
}

/* A fresh recovery code, shown once in the Settings window. The current password
   is checked by the main process, so an open window on a desk is not enough. */
async function saveRecovery(event) {
  event.preventDefault();
  const button = $('#save-recovery');
  const current = $('#recovery-password').value;
  settingsError('#recovery-error', '');
  if (!current) { settingsError('#recovery-error', 'Enter your current password.'); $('#recovery-password').focus(); return; }
  button.disabled = true;
  try {
    const result = await call('newRecoveryCode', { current });
    $('#recovery-password').value = '';
    $('#settings-recovery-code').textContent = result.recoveryCode || '';
    $('#settings-recovery').hidden = false;
    toast('A new recovery code is shown — write it down now');
    await loadSettings();
  } catch (error) {
    settingsError('#recovery-error', error.message);
  } finally {
    button.disabled = false;
  }
}

async function signOutFromSettings() {
  // Signing out is the owner saying "ask me again": the main process forgets the
  // remembered computer in the same call.
  try {
    await call('signOut', {});
  } catch (error) {
    toast(error.message, 'error');
    return;
  }
  closeSettings();
  auth = { ...auth, signedIn: false };
  state.licenses = [];
  renderRows();
  showLogin({ configured: true, signedIn: false });
  $('#login-password').value = '';
  toast('Signed out');
}

function wireSettings() {
  $('#settings-button').addEventListener('click', openSettings);
  $('#account-chip').addEventListener('click', openSettings);
  $('#settings-close').addEventListener('click', closeSettings);
  $('#settings-window').addEventListener('mousedown', event => {
    // Clicking the dark area outside the card closes the window; clicks inside
    // it are left alone.
    if (event.target === $('#settings-window')) closeSettings();
  });
  $('#password-form').addEventListener('submit', savePassword);
  $('#recovery-form').addEventListener('submit', saveRecovery);
  $('#username-form').addEventListener('submit', saveUsername);
  $('#settings-signout').addEventListener('click', signOutFromSettings);
  $('#settings-open-folder').addEventListener('click', async () => {
    try { await call('openDataFolder', {}); } catch (error) { toast(error.message, 'error'); }
  });
  $('#settings-backup-keys').addEventListener('click', async () => {
    try {
      const saved = await call('backupKeys', {});
      if (saved?.path) toast(`Keys backed up to ${saved.path}`);
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  $('#settings-shortcut').addEventListener('click', async () => {
    try {
      const result = await call('createShortcut', {});
      if (result.created) toast(`Desktop icon created in ${result.path}`);
      else if (result.reason === 'portable') toast('The portable copy does not add a desktop icon');
      else toast(`The desktop icon is already in ${result.path || 'place'}`);
    } catch (error) {
      toast(error.message, 'error');
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && settingsOpen()) { event.preventDefault(); closeSettings(); }
    // Ctrl+, is the usual Settings shortcut on Windows applications.
    if ((event.ctrlKey || event.metaKey) && event.key === ',') { event.preventDefault(); if (!settingsOpen()) openSettings(); }
  });
}

/* ---- Owner sign-in ------------------------------------------------------
   The window opens locked. Until signIn/register succeeds the main process
   refuses every other operation, so hiding the tool here is only the visible
   half of the lock.                                                        */
let auth = { configured: false, signedIn: false, locked: false, retryInSeconds: 0 };

function showLogin(options = {}) {
  auth = { ...auth, ...options };
  $('#app-main').hidden = true;
  $('#login-screen').hidden = false;
  const firstRun = !auth.configured;
  $('#login-title').textContent = 'Top In Tech License Generator';
  $('#login-lead').textContent = firstRun
    ? 'First run · create the owner account for this computer'
    : `Owner sign-in${auth.username ? ` · ${auth.username}` : ''}`;
  $('#login-confirm-field').hidden = !firstRun;
  $('#login-hint').hidden = !firstRun;
  // The recovery form and the one-time code start closed; the "Forgot the
  // password?" link only exists once an account does.
  $('#login-form').hidden = false;
  $('#login-submit').hidden = false;
  $('#login-recover').hidden = true;
  $('#login-code').hidden = true;
  $('#recover-error').textContent = '';
  $('#login-forgot').hidden = firstRun || !auth.hasRecovery;
  // A brand-new account has nothing to remember yet, so the box waits for the
  // second start.
  if ($('#login-remember-field')) $('#login-remember-field').hidden = firstRun;
  if ($('#login-remember')) $('#login-remember').checked = true;
  $('#login-submit-label').textContent = firstRun ? 'Create owner account' : 'Sign in';
  $('#login-error').textContent = '';
  $('#login-password').value = '';
  $('#login-confirm').value = '';
  if (!firstRun) $('#login-username').value = auth.username || '';
  if (auth.locked) {
    lockSubmit(`Too many attempts. Try again in ${auth.retryInSeconds || 60} seconds.`);
  } else {
    unlockSubmit();
  }
  ($('#login-username').value ? $('#login-password') : $('#login-username')).focus();
}

function lockSubmit(message) {
  const button = $('#login-submit');
  button.disabled = true;
  $('#login-error').textContent = message;
  const until = Date.now() + Math.max(1000, (auth.retryInSeconds || 60) * 1000);
  clearTimeout(state.lockTimer);
  const tick = () => {
    const left = Math.ceil((until - Date.now()) / 1000);
    if (left <= 0) {
      $('#login-error').textContent = '';
      unlockSubmit();
      return;
    }
    $('#login-error').textContent = `Too many attempts. Try again in ${left} seconds.`;
    state.lockTimer = setTimeout(tick, 1000);
  };
  state.lockTimer = setTimeout(tick, 1000);
}

function unlockSubmit() {
  $('#login-submit').disabled = false;
}

async function enterTool() {
  $('#login-screen').hidden = true;
  $('#app-main').hidden = false;
  try {
    await loadStatus();
    await refresh();
    // The top bar shows who is signed in, so the owner never wonders.
    try { const info = await call('settingsInfo', {}); $('#account-name').textContent = info.signedInAs || info.username || 'Owner'; } catch {}
    // The installer may have written the icon into a Desktop folder Windows no
    // longer shows (OneDrive redirects it), so make sure it exists.
    const shortcut = await call('createShortcut', {});
    state.shortcut = shortcut;
    if (shortcut.created && !shortcut.allExisted) {
      toast(`Desktop icon created in ${shortcut.path}`);
    }
  } catch (error) {
    toast(error.message, 'error');
  }
  $('#product').focus();
}

async function submitLogin(event) {
  event.preventDefault();
  const username = $('#login-username').value.trim();
  const password = $('#login-password').value;
  const confirm = $('#login-confirm').value;
  unlockSubmit();
  $('#login-error').textContent = '';
  if (!username) { $('#login-error').textContent = 'Enter a username.'; $('#login-username').focus(); return; }
  if (!password) { $('#login-error').textContent = 'Enter your password.'; $('#login-password').focus(); return; }
  const firstRun = !auth.configured;
  if (firstRun && password !== confirm) {
    $('#login-error').textContent = 'The two passwords do not match.';
    $('#login-confirm').focus();
    return;
  }
  $('#login-submit').disabled = true;
  try {
    const result = firstRun
      ? await call('register', { username, password, confirm })
      : await call('signIn', { username, password });
    auth = { ...auth, ...result, configured: true, signedIn: true };
    // A brand-new account comes back with its recovery code: show it once, and
    // open the tool when the owner has written it down.
    if (result.recoveryCode) showRecoveryCode(result.recoveryCode);
    else {
      await rememberThisComputer();
      await enterTool();
    }
  } catch (error) {
    $('#login-error').textContent = error.message;
    $('#login-password').value = '';
    if (/Too many attempts/i.test(error.message)) {
      const seconds = Number((error.message.match(/(\d+) seconds/) || [])[1] || 60);
      auth.retryInSeconds = seconds;
      lockSubmit(error.message);
    } else {
      unlockSubmit();
    }
    $('#login-password').focus();
  }
}

/* ---- Remember this computer ---------------------------------------------
   The owner opens this tool every morning and should not type a password each
   time. Ticking the box asks the main process to remember this computer: the
   pass it makes is kept encrypted by the operating system in the data folder,
   and only its hash is in the database. Nothing is kept in the page. Sign out
   forgets it, and so does unticking the box.                               */
async function rememberThisComputer() {
  const ticked = Boolean($('#login-remember') && $('#login-remember').checked);
  try {
    await call('rememberComputer', { remember: ticked });
  } catch { /* a locked-down profile simply asks again next time */ }
}

/* ---- The way back in ----------------------------------------------------
   A forgotten password must not cost the owner the tool that issues every
   serial. The recovery code made with the account, plus a new password, opens
   it again; a wrong code counts as a failed attempt, the same as a wrong
   password. The licenses are never touched.                                  */
function showRecover(show) {
  $('#login-recover').hidden = !show;
  $('#login-forgot').hidden = show || !auth.hasRecovery || !auth.configured;
  $('#login-submit').hidden = show;
  $('#recover-error').textContent = '';
  for (const id of ['#recover-code', '#recover-password', '#recover-confirm']) $(id).value = '';
  if (show) $('#recover-code').focus();
  else $('#login-password').focus();
}

async function submitRecover() {
  const code = $('#recover-code').value.trim();
  const password = $('#recover-password').value;
  const confirm = $('#recover-confirm').value;
  $('#recover-error').textContent = '';
  if (!code) { $('#recover-error').textContent = 'Type the recovery code.'; $('#recover-code').focus(); return; }
  if (!password) { $('#recover-error').textContent = 'Choose a new password.'; $('#recover-password').focus(); return; }
  if (password !== confirm) { $('#recover-error').textContent = 'The two new passwords do not match.'; $('#recover-confirm').focus(); return; }
  const button = $('#recover-submit');
  button.disabled = true;
  try {
    const result = await call('resetPassword', { code, password, confirm });
    auth = { ...auth, ...result, configured: true, signedIn: true, hasRecovery: true };
    $('#recover-password').value = '';
    $('#recover-confirm').value = '';
    $('#recover-code').value = '';
    await rememberThisComputer();
    await enterTool();
    toast('The new password is saved. Use it next time.');
  } catch (error) {
    $('#recover-error').textContent = error.message;
    $('#recover-password').value = '';
    $('#recover-confirm').value = '';
    // A wrong code is cleared out, so it has to be typed again on purpose.
    if (/code/i.test(error.message)) $('#recover-code').value = '';
    if (/Too many attempts/i.test(error.message)) {
      const seconds = Number((error.message.match(/(\d+) seconds/) || [])[1] || 60);
      auth.retryInSeconds = seconds;
      lockSubmit(error.message);
      $('#recover-submit').disabled = true;
      setTimeout(() => { $('#recover-submit').disabled = false; }, Math.max(1000, seconds * 1000));
    }
  } finally {
    button.disabled = false;
  }
}

/* The code is shown once, over the sign-in screen, with the button that closes
   it. The owner cannot walk past it by accident: the tool behind it stays
   hidden until it is acknowledged. */
function showRecoveryCode(code) {
  $('#login-screen').hidden = false;
  $('#app-main').hidden = true;
  $('#login-form').hidden = true;
  $('#login-code-value').textContent = code;
  $('#login-code').hidden = false;
  $('#login-code-done').focus();
}

function wireLogin() {
  $('#login-form').addEventListener('submit', submitLogin);
  $('#login-forgot').addEventListener('click', () => showRecover(true));
  $('#recover-cancel').addEventListener('click', () => showRecover(false));
  $('#recover-submit').addEventListener('click', submitRecover);
  $('#login-code-done').addEventListener('click', async () => {
    $('#login-code').hidden = true;
    $('#login-form').hidden = false;
    await rememberThisComputer();
    enterTool();
  });
}

async function boot() {
  wire();
  wireLogin();
  wireSettings();
  wireEditWindow();
  let stateInfo = { configured: true, signedIn: false };
  try {
    stateInfo = await call('authState', {});
  } catch (error) {
    toast(error.message, 'error');
  }
  if (stateInfo.signedIn) {
    auth = { ...auth, ...stateInfo };
    await enterTool();
    return;
  }
  // A computer the owner ticked "Remember" on opens straight into the tool, with
  // no form and no password. If the pass has been retired, the form appears.
  if (stateInfo.configured && (stateInfo.hasRemembered || stateInfo.remembered)) {
    try {
      const opened = await call('openWithPass', {});
      auth = { ...auth, ...opened };
      await enterTool();
      return;
    } catch { /* fall through to the form */ }
  }
  showLogin(stateInfo);
}

document.addEventListener('DOMContentLoaded', boot);
