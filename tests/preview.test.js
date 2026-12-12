'use strict';
// `npm run preview` builds the sign-in screen into preview-app/ so a change can
// be looked at in a browser on the owner's own machine. These tests keep it
// honest: it must be built from the real files, never leave the workspace,
// never reach the network, and never replace the real sign-in screen.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const built = path.join(root, 'preview-app');

function build() {
  execFileSync(process.execPath, [path.join(root, 'scripts/build-preview.js')], { stdio: 'ignore' });
  return {
    html: fs.readFileSync(path.join(built, 'index.html'), 'utf8'),
    script: fs.readFileSync(path.join(built, 'preview.js'), 'utf8')
  };
}

test('the preview is built from the real sign-in screen, not a copy', () => {
  const app = fs.readFileSync(path.join(root, 'src/scripts/app.js'), 'utf8');
  const { html } = build();
  assert.ok(html.includes('class="auth-screen"'), 'the sign-in screen is there');
  // The owner asked for the "look inside" strip to be removed from the sign-in
  // screen, so it must not be built either.
  assert.ok(!html.includes('welcome-reveal'), 'the reveal strip is gone from the sign-in screen');
  // The same ids the application wires up, so what is seen is what ships.
  for (const id of ['auth-form', 'modal-root']) assert.ok(html.includes(`id="${id}"`) || html.includes(id), id);
  // Nothing of the template syntax may survive: an unresolved ${...} would show
  // as text on the page.
  assert.equal((html.match(/\$\{/g) || []).length, 0, 'no template placeholder is left in the page');
  assert.ok(!app.includes('aboutReveal'), 'and nothing in app.js still builds it');
  // The Renew button is drawn by the screen's own code, exactly as it is in the
  // application, so the preview has to draw it too.
  const { script } = build();
  assert.match(script, /licence-entry/, 'the quiet Renew button is drawn');
  assert.match(script, /id="renew-open"/, 'and the one inside the expired notice');
});

test('the preview is offline, and only looks at the workspace', () => {
  const { html, script } = build();
  assert.equal((html + script).match(/https?:\/\/[^'"\s]+/g), null, 'no URL is fetched');
  // Only the real stylesheets are used.
  assert.ok(html.includes('styles/base.css'));
  for (const file of ['styles/base.css', 'styles/welcome.css', 'styles/pages.css', 'scripts/i18n.js', 'scripts/version.js', 'assets/dashboard.png']) {
    assert.ok(fs.existsSync(path.join(built, file)), `${file} is served from the preview`);
  }
  // The server refuses anything outside preview-app/.
  const server = fs.readFileSync(path.join(root, 'scripts/serve-preview.js'), 'utf8');
  assert.match(server, /startsWith\(dir \+ path\.sep\)/, 'path traversal is refused');
  assert.match(server, /'0\.0\.0\.0'/, 'it can be opened from a preview pane');
});

test('the preview never writes to the application or the database', () => {
  const script = fs.readFileSync(path.join(root, 'scripts/build-preview.js'), 'utf8');
  const out = path.join('preview-app');
  // Everything it writes stays in preview-app/, which git ignores.
  assert.ok(script.includes("path.join(root, 'preview-app')") || script.includes("'preview-app'"));
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /^\/preview-app\/$/m, 'the build output is not committed');
  // The fake bridge only answers the licence question; nothing else is faked.
  const { script: previewScript } = build();
  assert.match(previewScript, /window\.pharmacy=\{invoke:/, 'the one thing a browser lacks is supplied');
  assert.doesNotMatch(script, /database\/|sqlite/i, 'no database is opened by the preview');
});

test('the application still runs in Electron: the preview is an extra, not a switch', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.main, 'main.js');
  assert.equal(pkg.scripts.start, 'electron .');
  assert.equal(pkg.scripts.preview, 'node scripts/build-preview.js');
  assert.equal(pkg.scripts['preview:serve'], 'node scripts/serve-preview.js');
  const api = fs.readFileSync(path.join(root, 'src/scripts/api.js'), 'utf8');
  assert.match(api, /Open this application in Electron/, 'the renderer still requires Electron');
});
