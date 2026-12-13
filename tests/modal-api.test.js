'use strict';
/* "body.querySelector is not a function" — the Reset all data dialog was written
   as if `modal()` returned the content element. It returns `{ root, close }`, so
   every lookup has to go through `.root`. That mistake cost the customer a
   silent reset button, so this test refuses it anywhere in the program. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function sources(directory) {
  const found = [];
  for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...sources(relative));
    else if (entry.name.endsWith('.js')) found.push(relative);
  }
  return found;
}

test('a dialog is always used through the object modal() returns', () => {
  for (const file of [...sources('src/pages'), ...sources('src/components')]) {
    const source = read(file);
    // const m = modal(...) / const dialog = modal(...): remember the name.
    for (const match of source.matchAll(/(?:const|let)\s+(\w+)\s*=\s*modal\(/g)) {
      const name = match[1];
      // Using it as an element (name.querySelector, name.innerHTML = ...) is the
      // bug: those live on name.root. name.close() is correct.
      const asElement = new RegExp(`\\b${name}\\.(querySelector|querySelectorAll|innerHTML|append|prepend|classList|onclick|addEventListener)`);
      assert.ok(!asElement.test(source), `${file}: ${name} is a dialog ({root, close}), not an element — use ${name}.root`);
    }
  }
});

test('modal() still answers with a root and a close', () => {
  const ui = read('src/components/ui.js');
  assert.match(ui, /export function modal\(title,content,wide=false\)/, 'the one dialog helper');
  assert.match(ui, /return \{root,close\};/, 'and what it returns');
});

test('the two reset dialogs are wired to their own root', () => {
  const settings = read('src/pages/settings.js');
  const ask = settings.slice(settings.indexOf('const askReset = '), settings.indexOf('const confirmResetBackup'));
  assert.match(ask, /const root = dialog\.root;/, 'the first dialog keeps its root');
  for (const id of ['#reset-word', '#reset-go', '.form-error', '[data-cancel]']) {
    assert.ok(ask.includes(`root.querySelector('${id}')`), `${id} is looked up in the dialog`);
  }
  assert.match(ask, /const finish = answer => \{ dialog\.close\(\); resolve\(answer\); \};/, 'and the dialog is closed, so its Escape key goes with it');
  // The RESET word still gates the button.
  assert.match(ask, /go\.disabled = !matches;/, 'the button stays disabled until the word is typed');

  const second = settings.slice(settings.indexOf('const confirmResetBackup = '), settings.indexOf('const paintData'));
  assert.match(second, /const root = dialog\.root;/, 'the second dialog keeps its root');
  assert.match(second, /root\.querySelector\('#reset-confirm'\)\.onclick = \(\) => finish\(true\);/, 'its confirm button answers yes');
  assert.match(second, /root\.querySelector\('\[data-cancel\]'\)\.onclick = \(\) => finish\(false\);/, 'and Cancel removes nothing');
});

test('no handler empties the shared modal root by hand', () => {
  // Emptying #modal-root directly leaves the Escape listener and the focus trap
  // behind, and the next dialog inherits them. close() is the only way out.
  for (const file of [...sources('src/pages'), ...sources('src/components')]) {
    const source = read(file);
    assert.ok(!/querySelector\('#modal-root'\)\.innerHTML\s*=\s*''/.test(source), `${file} closes dialogs through close()`);
  }
});
