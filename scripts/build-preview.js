/* Build a preview that runs in a browser, with no Electron and no database.

   `npm run preview` calls this file: it writes everything into `preview-app/`
   (git-ignored) and serves nothing on its own. The page it produces uses the
   real stylesheets and the real sign-in screen markup from src/scripts/app.js;
   only the bridge `window.pharmacy.invoke` is faked, because that is the one
   thing a browser does not have.

   Nothing in src/ is changed and nothing is committed: this is a looking glass
   for checking a change, not a second version of the application. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'preview-app');

function read(relative) {
  return fs.readFileSync(path.join(root, relative), 'utf8');
}

// The sign-in markup is built by authScreen(); the template literal it uses is
// lifted out of app.js so the preview shows exactly what ships, not a copy that
// can drift. Any edit to the sign-in screen therefore shows up here for free.
function signInMarkup(appSource) {
  const authStart = appSource.indexOf('async function authScreen(');
  const start = authStart < 0 ? -1 : appSource.indexOf('app.innerHTML=`', authStart);
  if (start < 0) throw new Error('the sign-in screen markup was not found in src/scripts/app.js');
  const literalStart = appSource.indexOf('`', start) + 1;
  const literalEnd = appSource.indexOf('`;', literalStart);
  if (literalEnd < 0) throw new Error('the sign-in screen markup is not closed');
  return appSource.slice(literalStart, literalEnd);
}

// Turn the template into ready HTML: the pieces a browser cannot supply (icons,
// the brand, the evaluation of ${setup ? ... : ...}) are resolved here.
function toHTML(template) {
  let html = template;
  // The first-run-only fields (pharmacy name, administrator name) are a nested
  // template literal; the preview is the sign-in screen, so they go first.
  html = html.replace(/\$\{setup\?`[\s\S]*?`:''\}/g, '');
  // Every remaining choice keeps its sign-in branch: ${setup?'a':'b'} -> b.
  html = html.replace(/\$\{setup\?'([^']*)':'([^']*)'\}/g, (_, first, second) => second);
  html = html.replace(/\$\{setup\?10:1\}/g, '1');
  // The Forgot password link is not shown on the first-run screen, so its whole
  // ${setup ? '' : `...`} branch is dropped here - and the browser preview keeps
  // the link that ships, drawn from the same markup.
  html = html.replace(/\$\{setup\?'':`[\s\S]*?`\}/g, (match) => match.slice(match.indexOf('`') + 1, match.lastIndexOf('`')));
  html = html.replace(/\$\{brand\(\)\}/g, BRAND);
  html = html.replace(/\$\{icon\('([a-zA-Z]+)',?\s*\d*\)\}/g, (_, name) => `<span class="preview-icon" data-icon="${name}"></span>`);
  html = html.replace(/\$\{brandMark\(\)\}/g, '<span class="preview-icon" data-icon="plus"></span>');
  html = html.replace(/\$\{e\(appName\(\)\)\}/g, 'Pharmaca');
  html = html.replace(/\$\{languageButtons\(\)\}/g, LANGUAGES);
  // The build tag comes from src/scripts/version.js, never from a copy of it.
  const build = (read('src/scripts/version.js').match(/APP_BUILD='(build\.[0-9]+)'/) || [])[1];
  if (!build) throw new Error('src/scripts/version.js has no APP_BUILD');
  html = html.replace(/\$\{APP_BUILD\}/g, build);
  // Paths are written for src/scripts/app.js; the preview page sits next to assets/.
  html = html.replace(/src="\.\.\/assets\//g, 'src="assets/');
  // Wording inside the delivered markup is resolved from the real dictionary,
  // so the preview says exactly what the program says.
  const i18n = read('src/scripts/i18n.js');
  html = html.replace(/\$\{e\(t\('([a-zA-Z]+)'\)\)\}/g, (_, key) => {
    const found = i18n.match(new RegExp(`(?:^|[,{\\s])${key}:'([^']*)'`, 'm'));
    return found ? found[1] : key;
  });
  const left = html.match(/\$\{[^}]*\}/g);
  if (left) throw new Error(`the preview does not know how to draw: ${left.join(', ')}`);
  return html;
}

const BRAND = '<div class="brand"><div class="brand-mark"><span class="preview-icon" data-icon="plus"></span></div><div class="brand-name">Pharmaca<small>MANAGEMENT SYSTEM</small></div></div>';
const LANGUAGES = '<div class="auth-language"><button data-lang="en" class="active">English</button><button data-lang="ps">پښتو</button><button data-lang="fa-AF">دری</button></div>';

function build() {
  const appSource = read('src/scripts/app.js');
  const markup = toHTML(signInMarkup(appSource));
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'pages'), { recursive: true });
  fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(out, 'styles'), { recursive: true });
  fs.mkdirSync(path.join(out, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(out, 'components'), { recursive: true });

  // The application's own files, untouched, are copied across so the page is
  // built from them; only index.html and preview.js below are new.
  for (const name of fs.readdirSync(path.join(root, 'src/styles'))) {
    fs.copyFileSync(path.join(root, 'src/styles', name), path.join(out, 'styles', name));
  }
  for (const name of ['scripts/i18n.js', 'scripts/version.js']) {
    fs.copyFileSync(path.join(root, 'src', name), path.join(out, name));
  }
  fs.copyFileSync(path.join(root, 'src/assets/pharmacy-logo.png'), path.join(out, 'assets/pharmacy-logo.png'));
  fs.copyFileSync(path.join(root, 'src/assets/dashboard.png'), path.join(out, 'assets/dashboard.png'));

  fs.writeFileSync(path.join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Pharmacy Management · local preview</title>
<link rel="icon" href="assets/pharmacy-logo.png">
<link rel="stylesheet" href="styles/base.css">
<style>
  body{padding-bottom:64px}
  .preview-banner{position:fixed;inset-block-end:0;inset-inline:0;margin:0;padding:9px 16px;background:#103c3d;color:#cfe9e4;font-size:11px;text-align:center;z-index:40}
  .preview-banner code{background:#ffffff1a;padding:1px 5px;border-radius:4px}
  .preview-bar{position:fixed;inset-block-start:16px;inset-inline-end:16px;display:flex;gap:8px;z-index:41}
  .preview-bar button{font:inherit;font-size:11px;padding:8px 13px;border:1px solid var(--border);border-radius:20px;background:var(--surface);color:var(--text);box-shadow:var(--shadow);cursor:pointer}
  .preview-narrow .auth-screen{grid-template-columns:1fr}
  .preview-narrow .auth-art{display:none}
</style>
</head>
<body>
<!-- Built by scripts/build-preview.js from src/scripts/app.js. Everything in
     this page is the real sign-in screen; only the database is a stand-in. -->
<div id="app">${markup}</div>
<div id="modal-root"></div>
<div id="toasts" aria-live="polite"></div>
<p class="preview-banner">Local preview · no database, no Electron · changes to <code>src/</code> appear after <code>npm run preview</code></p>
<script type="module" src="preview.js"></script>
</body>
</html>
`);

  fs.writeFileSync(path.join(out, 'preview.js'), PREVIEW_SCRIPT);
  return out;
}

const PREVIEW_SCRIPT = `import {t,setLanguage,translatePage,getLanguage} from './scripts/i18n.js';
import {APP_BUILD} from './scripts/version.js';
// The same words the sign-in screen shows, so a change to a sentence is checked
// here first. Nothing else of the application is needed to look at it.
const notice={
  found:true, expired:false, pharmacy:'Kabul Care Pharmacy',
  key:'K4M2XQ', expiresOn:(()=>{const d=new Date();d.setUTCDate(d.getUTCDate()+10);return d.toISOString().slice(0,10);})()
};
window.pharmacy={invoke:async channel=>{ if(channel==='licence')return notice; return {}; }};
setLanguage('en');
translatePage(document);
// Icons are drawn by src/components/ui.js in the application; the preview only
// needs their shape, so it uses the same SVG for the few places it appears.
document.querySelectorAll('.preview-icon').forEach(node=>{
  const paths={eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',eyeOff:'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.5 10.5 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-4.2 5.2M6.2 6.2A16 16 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 2.1-.2',plus:'M12 5v14M5 12h14',key:'M15 7a4 4 0 1 1-3.2 6.4L4 21l-2-2 2-2-2-2 2-2 2 2 2-2 2 2 3.6-3.6A4 4 0 0 1 15 7zM16.5 8.5h.01',shield:'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z',lock:'M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3',arrow:'M5 12h14M13 6l6 6-6 6',close:'M6 6l12 12M18 6L6 18',check:'M20 6L9 17l-5-5',file:'M6 3h8l4 4v14H6z'};
  node.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(paths[node.dataset.icon]||paths.file)+'"/></svg>';
});
// The buttons the screen wires up in app.js. Here they only have to react, so
// the look and the motion can be judged.
const root=document.querySelector('#app');
const passwordInput=root.querySelector('[name=password]');
const passwordToggle=root.querySelector('[data-password-toggle]');
passwordToggle?.addEventListener('click',()=>{
  const reveal=passwordInput.type==='password';
  passwordInput.type=reveal?'text':'password';
  const path=reveal?'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.5 10.5 0 0 1 12 5c6.5 0 10 7 10 7a16 16 0 0 1-4.2 5.2M6.2 6.2A16 16 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 2.1-.2':'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6';
  passwordToggle.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
  passwordToggle.setAttribute('aria-pressed',String(reveal));
  passwordToggle.setAttribute('aria-label',t(reveal?'hidePassword':'showPassword'));
});
document.querySelectorAll('[data-lang]').forEach(button=>button.onclick=()=>{
  setLanguage(button.dataset.lang);
  document.querySelectorAll('[data-lang]').forEach(other=>other.classList.toggle('active',other===button));
  translatePage(document);
  paintNotice();
});
let noticeNode=null;
function paintNotice(){
  const form=root.querySelector('#auth-form');
  if(!form)return;
  const reduce=window.matchMedia('(prefers-reduced-motion:reduce)').matches;
  if(!noticeNode){
    noticeNode=document.createElement('div');
    noticeNode.className='licence-notice';
    noticeNode.hidden=true;
    noticeNode.innerHTML='<p class="licence-message"></p><small class="licence-ended" hidden></small><div class="licence-renew"><button class="btn btn-primary" type="button" id="renew-open"><span class="preview-icon" data-icon="key"></span><span>'+t('renewSerialKey')+'</span></button></div>';
    form.after(noticeNode);
    noticeNode.querySelector('#renew-open').onclick=openRenew;
  }
  // The real screen offers the quiet button above the footer at all times.
  let entry=root.querySelector('.licence-entry');
  if(!entry){
    entry=document.createElement('div');
    entry.className='licence-entry';
    entry.innerHTML='<button class="btn btn-secondary" type="button" id="renew-quiet"><span class="preview-icon" data-icon="key"></span><span>'+t('renewSerialKey')+'</span></button><small>'+t('renewSerialHint')+'</small>';
    root.querySelector('.auth-privacy').before(entry);
    entry.querySelector('#renew-quiet').onclick=openRenew;
    entry.querySelector('.preview-icon').innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M15 7a4 4 0 1 1-3.2 6.4L4 21l-2-2 2-2-2-2 2-2 2 2 2-2 2 2 3.6-3.6A4 4 0 0 1 15 7zM16.5 8.5h.01"/></svg>';
  } else {
    entry.querySelector('small').textContent=t('renewSerialHint');
    entry.querySelector('#renew-quiet span:last-child').textContent=t('renewSerialKey');
  }
}
// The renewal form: the same two inputs, in the same modal, so the fields are
// checked here. It says what the application would do; it writes nothing.
function openRenew(){
  const modal=document.querySelector('#modal-root');
  modal.innerHTML='<div class="modal-backdrop"><section class="modal licence-modal" role="dialog" aria-modal="true" aria-labelledby="renew-title"><header class="modal-header"><h2 id="renew-title">'+t('renewSerialTitle')+'</h2><button class="icon-btn" type="button" data-close aria-label="'+t('close')+'"><span class="preview-icon" data-icon="close"></span></button></header><div class="modal-body"><p class="renew-intro">'+t('renewSerialIntro')+'</p><form id="renew-form" class="renew-form" novalidate><label class="field"><span>'+t('pharmacyNameLabel')+'</span><input name="pharmacy" required maxlength="120" value="Kabul Care Pharmacy"></label><label class="field"><span>'+t('serialKeyLabel')+'</span><textarea name="serial" rows="3" required spellcheck="false" placeholder="TIT1…"></textarea><small>'+t('serialKeyHint')+'</small></label><div class="form-error" role="alert"></div><div class="form-footer"><button class="btn btn-secondary" type="button" data-close>'+t('renewBack')+'</button><button class="btn btn-primary" type="submit"><span class="preview-icon" data-icon="key"></span><span>'+t('renewSerialSubmit')+'</span></button></div></form></div></section></div>';
  document.querySelectorAll('#modal-root .preview-icon').forEach(node=>{
    const paths={close:'M6 6l12 12M18 6L6 18',key:'M15 7a4 4 0 1 1-3.2 6.4L4 21l-2-2 2-2-2-2 2-2 2 2 2-2 2 2 3.6-3.6A4 4 0 0 1 15 7zM16.5 8.5h.01'};
    node.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[node.dataset.icon]+'"/></svg>';
  });
  const close=()=>{modal.innerHTML='';document.removeEventListener('keydown',onKey);};
  const onKey=ev=>{if(ev.key==='Escape')close();};
  document.addEventListener('keydown',onKey);
  modal.querySelectorAll('[data-close]').forEach(button=>button.onclick=close);
  modal.querySelector('.modal-backdrop').onclick=ev=>{if(ev.target.classList.contains('modal-backdrop'))close();};
  const form=modal.querySelector('#renew-form');
  form.onsubmit=ev=>{
    ev.preventDefault();
    const values=Object.fromEntries(new FormData(form));
    form.querySelector('.form-error').textContent=String(values.serial||'').trim()
      ? 'Preview: the real application checks this key with the owner\\'s public key and saves it. Nothing is saved here.'
      : t('renewSerialRequired');
  };
  form.querySelector('textarea[name=serial]').focus();
}
paintNotice();
// A small bar so the picture can be replayed and the narrow layout checked.
const bar=document.createElement('div');
bar.className='preview-bar';
bar.innerHTML='<button type="button" id="preview-replay">Replay animation</button><button type="button" id="preview-narrow">Narrow window</button>';
document.body.append(bar);
bar.querySelector('#preview-replay').onclick=()=>window.replayReveal&&window.replayReveal();
bar.querySelector('#preview-narrow').onclick=()=>document.documentElement.classList.toggle('preview-narrow');
`;

if (require.main === module) {
  const built = build();
  const files = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) walk(full);
      else files.push(path.relative(built, full).split(path.sep).join('/'));
    }
  };
  walk(built);
  console.log(`Local preview built in preview-app (${files.length} files).`);
  console.log('Open it with: npm run preview:serve   (or open preview-app/index.html directly)');
}

module.exports = { build, signInMarkup, toHTML };
