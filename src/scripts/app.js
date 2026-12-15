import {api,state,money,escapeHTML as e,today,dateTime} from './api.js';
import {t,setLanguage,translatePage,getLanguage} from './i18n.js';
import {icon,toast,run,refreshOptions} from '../components/ui.js';
import {navigation,pageDescriptions} from './navigation.js';
import {APP_BUILD,APP_LABEL} from './version.js';
import {dailySummary} from './alerts.js';
import {recoveryScreen} from './recovery.js';
// A "system" theme follows the Windows setting, so the windows light/dark
// preference wins until the user picks a fixed theme.
const systemDark=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
function resolveTheme(value){return value==='system'?(systemDark?.matches?'dark':'light'):(value==='dark'?'dark':'light');}
function applyTheme(value){document.documentElement.dataset.theme=resolveTheme(value);}
if(systemDark&&systemDark.addEventListener)systemDark.addEventListener('change',()=>{if(state.preferences?.theme==='system')applyTheme('system');});
const app=document.querySelector('#app');
let currentPageCleanup=null,navigateTimer=null;
// The programme's own name. It is the name printed in the sidebar and on the
// sign-in screen; the owner changes it in Settings and both places follow. Until
// a name is chosen the original one is shown, so nothing looks half-built.
const DEFAULT_APP_NAME='Pharmaca';
function appName(){const chosen=String(state.preferences?.app_name||'').trim();return chosen||DEFAULT_APP_NAME;}
// The owner may put a picture in the corner instead of the original cross mark.
// Only what service.settings() accepted can come back out of the database, but it
// is checked once more here so a hand-edited row can never draw anything else.
function appLogo(){const value=String(state.preferences?.app_logo||'');return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)?value:'';}
function brandMark(){
  return appLogo()?`<img src="${e(appLogo())}" alt="">`:icon('plus',28);
}
function brand(){
  const name=appName();
  // The original two-line lock-up (Pharmaca / MANAGEMENT SYSTEM) is kept when the
  // owner has not renamed it; a chosen name is one line and wraps if it is long.
  const custom=name!==DEFAULT_APP_NAME;
  return `<div class="brand"><div class="brand-mark${appLogo()?' has-logo':''}">${brandMark()}</div><div class="brand-name">${e(name)}${custom?'':`<small>MANAGEMENT SYSTEM</small>`}</div></div>`;
}
function languageButtons(){return `<div class="auth-language">${[['en','English'],['ps','پښتو'],['fa-AF','دری']].map(([value,label])=>`<button data-lang="${value}" class="${getLanguage()===value?'active':''}">${label}</button>`).join('')}</div>`;}
async function authScreen(setup=false,suggestedPharmacy='',licenceMessage=''){
  state.user=null;state.permissions=[];stopStatusClock();
  app.innerHTML=`
    <main class="auth-screen">
      <section class="auth-art">
        ${brand()}
        <div class="auth-art-copy">
          <div class="auth-art-badge">${icon('shield',14)}<span data-i18n="${setup?'firstRun':'secure'}"></span></div>
          <h1 data-i18n="${setup?'setupTitle':'welcomeTitle'}"></h1>
          <p data-i18n="${setup?'setupSubtitle':'loginSubtitle'}"></p>
          <div class="auth-illustration" aria-hidden="true">
            <div class="auth-dashboard-preview">
              <div class="auth-preview-top"><span class="auth-preview-brand"><i>${icon('pill',15)}</i><b></b></span><i class="auth-preview-dot"></i></div>
              <div class="auth-preview-content">
                <div class="auth-preview-side"><i></i><i></i><i></i><i></i></div>
                <div class="auth-preview-main">
                  <div class="auth-preview-cards"><i></i><i></i><i></i></div>
                  <div class="auth-preview-chart"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
                  <div class="auth-preview-rows"><i></i><i></i><i></i></div>
                </div>
              </div>
            </div>
            <div class="auth-float-card"><span class="auth-float-icon">${icon('lock',16)}</span><span><strong data-i18n="offline"></strong><small data-i18n="localData"></small></span></div>
          </div>
        </div>
        <div class="auth-art-bottom"><span>${icon('shield',16)}<span data-i18n="offline"></span></span><span>${icon('lock',16)}<span data-i18n="localData"></span></span></div>
      </section>
      <section class="auth-panel">
        <div class="auth-form-wrap">
          <div class="auth-form-heading"><div class="eyebrow" data-i18n="${setup?'firstRun':'welcomeBack'}"></div><h2 data-i18n="${setup?'setup':'login'}"></h2><p data-i18n="${setup?'setupSubtitle':'loginSubtitle'}"></p></div>
          <form id="auth-form">
            <div class="form-grid">
              ${setup?`<label class="field"><span data-i18n="pharmacyName"></span><input name="pharmacyName" required maxlength="120"></label><label class="field"><span data-i18n="name"></span><input name="name" required maxlength="100" autocomplete="name"></label><label class="field"><span data-i18n="recoveryQuestionLabel"></span><input name="recoveryQuestion" maxlength="120" placeholder="${e(t('recoveryQuestionPlaceholder'))}"></label><label class="field"><span data-i18n="recoveryAnswerLabel"></span><input name="recoveryAnswer" maxlength="60" placeholder="${e(t('recoveryAnswerPlaceholder'))}"></label>`:''}
              <label class="field"><span data-i18n="username"></span><input name="username" required minlength="3" maxlength="40" autocomplete="username" pattern="[A-Za-z0-9._\\-]+"></label>
              <label class="field auth-password-field"><span data-i18n="password"></span><span class="auth-password-control"><input name="password" type="password" required minlength="${setup?10:1}" maxlength="128" autocomplete="${setup?'new-password':'current-password'}"><button class="auth-password-toggle" type="button" data-password-toggle aria-label="${e(t('showPassword'))}" aria-pressed="false">${icon('eye',18)}</button></span>${setup?'<small>At least 10 characters. There is no default password.</small>':''}</label>
            </div>
            <div class="form-error" role="alert"></div>
            <div class="form-footer"><button class="btn btn-primary" type="submit"><span data-i18n="${setup?'setup':'login'}"></span>${icon('arrow',18)}</button></div>
          </form>
          ${setup?'':`<button class="auth-forgot" type="button" id="auth-forgot">${icon('lock',14)}<span>${e(t('forgotPassword'))}</span></button>`}
          ${languageButtons()}
          <div class="auth-privacy">${icon('shield')}<span data-i18n="privacy"></span><small class="app-build">${APP_BUILD}</small></div>
        </div>
      </section>
    </main>`;
  translatePage(app);
  // The Windows setup already asked for the pharmacy name: offer it here so the
  // first-run screen only needs the administrator account. It stays editable.
  const nameField=app.querySelector('[name=pharmacyName]');
  if(nameField&&suggestedPharmacy)nameField.value=suggestedPharmacy;
  app.querySelectorAll('[data-lang]').forEach(b=>b.onclick=()=>{setLanguage(b.dataset.lang);authScreen(setup,suggestedPharmacy,licenceMessage);});
  const passwordInput=app.querySelector('[name=password]');
  const passwordToggle=app.querySelector('[data-password-toggle]');
  passwordToggle?.addEventListener('click',()=>{
    const reveal=passwordInput.type==='password';
    passwordInput.type=reveal?'text':'password';
    passwordToggle.innerHTML=icon(reveal?'eyeOff':'eye',18);
    passwordToggle.setAttribute('aria-pressed',String(reveal));
    passwordToggle.setAttribute('aria-label',t(reveal?'hidePassword':'showPassword'));
    passwordInput.focus();
  });
  // A renewal that lands on the sign-in screen says so, so the returned form
  // never looks like the renewal failed.
  if(justRenewed){
   justRenewed=false;
   const note=document.createElement('small');
   note.className='licence-renewed';
   note.textContent=t('renewedSignIn');
   app.querySelector('#auth-form .form-footer')?.before(note);
  }
  // A licence that has run out is visible the moment the screen opens, not only
  // after a sign-in attempt, so the Renew button is always reachable.
  licenceNotice=setup?null:renewPanel();
  renewEntry();
  if(licenceNotice)licenceStatus(licenceMessage);
  // Forgot the password: the way back in, without an email address. It replaces
  // the form in place, so nothing else on the screen moves.
  app.querySelector('#auth-forgot')?.addEventListener('click',()=>run(recoveryScreen));
  app.querySelector('form').onsubmit=async ev=>{ev.preventDefault();const form=ev.currentTarget,button=form.querySelector('[type=submit]');button.disabled=true;try{const data=Object.fromEntries(new FormData(form));const result=await api(setup?'setup':'login',data);await startSession(result);}catch(error){if(error.code==='LICENSE_EXPIRED'&&!setup){licenceEnded(error.message);return;}form.querySelector('.form-error').textContent=error.message;button.disabled=false;}};
}
async function startSession(result){
  justRenewed=false;licenceNotice=null;
  state.user=result.user;state.permissions=result.permissions||[];
  // Preferences and reference data are shell-level: open the app even when the
  // signed-in account has lost a module permission, instead of blocking login.
  state.preferences=await api('preferences');
  // Whether this account already has a way back in, shown by the Profile tab.
  try{state.recovery=await api('recoveryStatus');}catch{state.recovery=null;}
  setLanguage(state.preferences.language);applyTheme(state.preferences.theme);
  try{await refreshOptions();}catch{}
  renderShell();
  const landing=state.permissions.includes('dashboard')?'dashboard':state.permissions[0];
  if(landing)await navigate(landing);
  else toast(t('noAccess'),'error');
  dailySummary().catch(()=>{});
}
function renderShell(){
 app.innerHTML=`<div class="app-shell"><aside class="sidebar">${brand()}<nav class="sidebar-scroll" aria-label="Main navigation">${navigation.map(group=>{const items=group.items.filter(([key])=>state.permissions.includes(key));return items.length?`<div class="nav-group" data-i18n="${group.group}"></div>${items.map(([key,symbol])=>`<button class="nav-item" data-page="${key}">${icon(symbol)}<span data-i18n="${key}"></span>${key==='pos'?'<i class="nav-dot"></i>':''}</button>`).join('')}`:'';}).join('')}</nav><div class="sidebar-bottom"><i class="status-dot"></i><div><strong data-i18n="offline"></strong><small data-i18n="localData"></small><small class="app-build" title="${APP_LABEL}">${APP_BUILD}</small></div></div></aside><div class="workspace"><header class="topbar"><button class="icon-btn mobile-menu" id="mobile-menu" aria-label="Menu">${icon('menu')}</button><div class="breadcrumb"><span data-i18n="overview"></span>${icon('chevron',12)}<strong id="breadcrumb-page"></strong></div><label class="topbar-search">${icon('search',16)}<input id="global-search" data-i18n-placeholder="search" aria-label="Search"><kbd>Ctrl K</kbd></label><div class="topbar-tools"><select id="language-select" aria-label="Language" class="language-select"><option value="en">EN</option><option value="ps">پښتو</option><option value="fa-AF">دری</option></select><button class="icon-btn" id="theme-toggle" aria-label="Toggle theme">${icon(state.preferences.theme==='dark'?'sun':'moon',19)}</button><div class="profile"><div class="avatar">${e(state.user.name.split(' ').map(x=>x[0]).slice(0,2).join(''))}</div><div><strong>${e(state.user.name)}</strong><small>${e(t(state.user.role))}</small></div><button class="icon-btn" id="logout" aria-label="${e(t('logout'))}">${icon('logout',17)}</button></div></div></header><main class="content" id="page-content"></main>${statusBarHTML()}</div></div>`;
 startStatusClock();
 const style=document.createElement('style');style.textContent='.language-select{border:0;background:transparent;color:var(--muted);font-size:11px;max-width:65px;padding:5px;cursor:pointer}';document.head.append(style);
 translatePage(app);app.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page));
 app.querySelector('#language-select').value=getLanguage();
 app.querySelector('#language-select').onchange=async ev=>{await run(async()=>{await api('preference',{language:ev.target.value});state.preferences.language=ev.target.value;setLanguage(ev.target.value);renderShell();await navigate(state.page);});};
 app.querySelector('#theme-toggle').onclick=()=>run(async()=>{const theme=resolveTheme(state.preferences.theme)==='dark'?'light':'dark';await api('preference',{theme});state.preferences.theme=theme;applyTheme(theme);app.querySelector('#theme-toggle').innerHTML=icon(theme==='dark'?'sun':'moon',19);});
 app.querySelector('#logout').onclick=()=>run(async()=>{await api('logout');await authScreen(!((await api('bootstrap')).initialized));});
 app.querySelector('#mobile-menu').onclick=()=>app.querySelector('.sidebar').classList.toggle('open');
 // The top search box is a way in. Words that name a view open that view: the
 // owner types "expired" or "expiring" and lands on the Medicines page with the
 // expiry filter already on, which is where the lists live.
 app.querySelector('#global-search').onkeydown=ev=>{
  if(ev.key!=='Enter')return;
  const query=ev.target.value.trim();
  const word=query.toLowerCase();
  const expiry=/^(expi?r(ed|ing)|expired|expiring|ختم|ختمېدونکي|منقضی|منقضی‌شده)$/i.test(word)?(/^(expired|منقضی‌شده)$/i.test(word)?'expired':'expiring'):'';
  if(expiry&&state.permissions.includes('medicines')){ev.target.value='';navigate('medicines',{expiry});return;}
  navigate(state.permissions.includes('inventory')?'inventory':'pos',{search:query});
 };
}
// Each page owns a stylesheet slot in src/styles; load the one for the page we
// are about to render so page-specific rules apply (and do not leak elsewhere).
function loadPageStyles(page){
 let link=document.querySelector('#page-styles');
 if(!link){link=document.createElement('link');link.id='page-styles';link.rel='stylesheet';document.head.append(link);}
 const href=`../styles/${page}.css`;
 if(link.getAttribute('href')!==href)link.setAttribute('href',href);
}
export async function navigate(page,params={}){
 if(!state.permissions.includes(page)){toast(t('noAccess'),'error');return;}
 clearTimeout(navigateTimer);currentPageCleanup?.();currentPageCleanup=null;state.page=page;
 app.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page));app.querySelector('.sidebar').classList.remove('open');
 const breadcrumb=app.querySelector('#breadcrumb-page');if(breadcrumb)breadcrumb.textContent=t(page);
 const content=app.querySelector('#page-content');content.innerHTML=`<div class="loading-state"><div class="spinner"></div>${e(t('loading'))}</div>`;
 const requested=page;
 loadPageStyles(page);
 try{
  let html='';try{const response=await fetch(`./${page}.html`);if(response.ok)html=await response.text();}catch{}
  if(state.page!==requested)return;
  content.innerHTML=`<div class="page-enter">${html||'<div data-page-root></div>'}</div>`;translatePage(content);
  const module=await import(`../pages/${page}.js`);if(state.page!==requested)return;
  const root=content.querySelector('[data-page-root]')||content.firstElementChild;
  currentPageCleanup=await module.render(root,params)||null;
 }catch(error){content.innerHTML=`<div class="card"><div class="empty-state"><h3>${e(t('error'))}</h3><p>${e(error.message)}</p></div></div>`;if(error.code==='SESSION_EXPIRED')authScreen(false);else if(error.code==='LICENSE_EXPIRED')licenceEnded(error.message);}
}
/* The window's status line. The left end names who built the programme and how
   to reach them; the right end repeats the session, the language, that nothing
   needs the internet, the date and the computer clock. It is drawn once with
   the shell, and only the clock is re-read, so the rest of the window is never
   touched. */
const STATUS_DEVELOPERS='Hafiz Ullah, Muslim Yar';
// Two ways to reach the makers: the person who wrote it, and the institute that
// sells and supports it. A click starts a call on a machine with a calling app.
const STATUS_CONTACTS=[['Developer-Contact','+93772693122'],['Institute-Contact','+93782626294']];
let statusTimer=null;
const statusPad=number=>String(number).padStart(2,'0');
// The two figures on the right end: the day the window is open, and the clock
// of this computer, ticking every second, so a sale taken at 13:10:22 can be
// checked against the bill without opening another screen.
const statusDay=()=>new Intl.DateTimeFormat(getLanguage(),{month:'short',day:'numeric',year:'numeric'}).format(new Date());
const statusClock=()=>{const now=new Date();return `${statusPad(now.getHours())}:${statusPad(now.getMinutes())}:${statusPad(now.getSeconds())}`;};
function stopStatusClock(){clearInterval(statusTimer);statusTimer=null;}
function startStatusClock(){
  stopStatusClock();
  statusTimer=setInterval(()=>{
    const day=document.querySelector('#status-date span'),clock=document.querySelector('#status-clock span');
    if(!day||!clock){stopStatusClock();return;}
    day.textContent=statusDay();clock.textContent=statusClock();
  },1000);
}
function statusBarHTML(){
  return `<footer class="status-bar" id="status-bar" aria-label="Application status">
    <span class="status-made">${icon('code',13)}<span>${e(t('developerLine'))}</span><b>${e(STATUS_DEVELOPERS)}</b>${STATUS_CONTACTS.map(([label,phone])=>`<i></i>${icon('phone',13)}<span>${e(label)}</span><a href="tel:${e(phone)}">${e(phone)}</a>`).join('')}</span>
    <span class="status-items">
      <span class="status-item">${icon('shield',13)}<span>${e(state.user?.name||'')}</span></span>
      <span class="status-item">${icon('globe',13)}<span>${e(getLanguage()==='en'?'EN':getLanguage()==='ps'?'پښتو':'دری')}</span></span>
      <span class="status-item">${icon('check',13)}<span>${e(t('offline'))}</span></span>
      <span class="status-item" id="status-date">${icon('calendar',13)}<span>${e(statusDay())}</span></span>
      <span class="status-item" id="status-clock">${icon('clock',13)}<span>${e(statusClock())}</span></span>
    </span>
  </footer>`;
}
/* The window sat untouched longer than the owner's limit: the sign-in screen
   comes back, and says why, so it is never mistaken for a crash or a lost
   password. Nothing on this computer is lost — only the open window. */
// A picture chosen in Settings shows in the corner of the window at once.
window.addEventListener('app-logo-changed',event=>{
  const logo=String(event.detail?.logo||'');
  state.preferences.app_logo=logo;
  const mark=app.querySelector('.brand-mark');
  if(!mark)return;
  mark.classList.toggle('has-logo',Boolean(logo));
  mark.innerHTML=logo?`<img src="${e(logo)}" alt="">`:icon('plus',28);
});
// A name saved in Settings shows up in the sidebar immediately, without signing
// out and in again.
window.addEventListener('app-name-changed',event=>{
  const name=String(event.detail?.name||'').trim();
  state.preferences.app_name=name;
  const node=app.querySelector('.brand-name');
  if(node)node.innerHTML=`${e(name||DEFAULT_APP_NAME)}${name&&name!==DEFAULT_APP_NAME?'':'<small>MANAGEMENT SYSTEM</small>'}`;
});
window.addEventListener('session-expired',async()=>{
  await authScreen(false);
  const form=app.querySelector('#auth-form');
  if(!form)return;
  const note=document.createElement('small');
  note.className='session-expired-note';
  note.textContent=t('sessionExpired');
  form.before(note);
});
document.addEventListener('keydown',ev=>{if((ev.ctrlKey||ev.metaKey)&&ev.key==='k'){ev.preventDefault();app.querySelector('#global-search')?.focus();}if(ev.key==='F2'&&state.user)navigate('pos');});
/* The setup's key has run out: the sign-in screen says so and carries the Renew
   Serial key button. Nothing else changes, so the sentence is never mistaken for
   a broken program: a 10 Minutes key really does end ten minutes after it was
   issued.

   With the button the pharmacist types the pharmacy name and the new Serial key
   the owner sent (two fields, Enter), sees "Congratulation For the new Serial
   key", and the dashboard opens with the data that is already on this computer.
   Nothing is installed again, and no password is lost or changed. */
const RENEW_ERRORS={
 'pharmacy-required':'renewPharmacyRequired','serial-required':'renewSerialRequired',
 'serial-key-incomplete':'renewSerialIncomplete','serial-key-invalid':'renewSerialInvalid',
 'serial-other-key-pair':'renewSerialOtherKeyPair','serial-signature-invalid':'renewSerialSignature',
 'serial-already-ended':'renewSerialAlreadyEnded','serial-not-longer':'renewSerialNotLonger',
 'licence-write-failed':'renewWriteFailed'
};
function renewMessage(error){
 const key=RENEW_ERRORS[error&&error.code];
 return key?t(key):((error&&error.message)||t('renewSerialInvalid'));
}
let licenceNotice=null;      // the notice on the current sign-in screen
let licenceEntry=null;       // the always-there Renew button above the footer
let justRenewed=false;       // shown once on the screen after a renewal
// The notice, once per screen. Returns the element the caller fills in.
function renewPanel(){
 const form=app.querySelector('#auth-form');
 if(!form)return null;
 const notice=document.createElement('div');
 notice.className='licence-notice';
 notice.hidden=true;
 notice.setAttribute('role','status');
 notice.innerHTML=`<p class="licence-message"></p><small class="licence-ended" hidden></small><div class="licence-renew"><button class="btn btn-primary" type="button" id="renew-open">${icon('key',17)}<span>${e(t('renewSerialKey'))}</span></button><small>${e(t('keyboardEnter'))}</small></div>`;
 form.after(notice);
 notice.querySelector('#renew-open').onclick=()=>openRenewForm();
 // Enter on the sign-in screen opens the form too: once the licence has ended
 // the button is the only way forward, so one key press is enough. This is a
 // keydown, not a submit: the sign-in fields are required, so the browser would
 // not let an empty form submit at all.
 form.addEventListener('keydown',ev=>{
  if(ev.key!=='Enter'||notice.hidden)return;
  ev.preventDefault();
  openRenewForm();
 });
  return notice;
}
/* The same button when the licence still has time left. The owner renews a
   10-day key for a year while the pharmacy is still working, so the button has
   to be reachable at any time, not only after the key has ended: it sits above
   the two footer lines on the sign-in screen. One place opens the form. */
function renewEntry(){
 const wrap=app.querySelector('.auth-privacy');
 if(!wrap)return null;
 const entry=document.createElement('div');
 entry.className='licence-entry';
 entry.innerHTML=`<button class="btn btn-secondary" type="button" id="renew-open">${icon('key',16)}<span>${e(t('renewSerialKey'))}</span></button><small>${e(t('renewSerialHint'))}</small>`;
 wrap.before(entry);
 entry.querySelector('#renew-open').onclick=()=>openRenewForm();
 licenceEntry=entry;
 return entry;
}
function showLicenceEnded(message,info){
 if(!licenceNotice)return;
 licenceNotice.hidden=false;
 // The notice carries its own button and sentence: one button on the screen,
 // never two, so the owner cannot wonder which one to press.
 if(licenceEntry)licenceEntry.hidden=true;
 if(message)licenceNotice.dataset.message=message;
 // The sentence is the owner's, word for word, until main.js sends its own.
 licenceNotice.querySelector('.licence-message').textContent=message||'Your Serial key has expired, please Renew Serial key on the Owner.';
 const line=licenceNotice.querySelector('.licence-ended');
 if(info&&info.found&&info.expiresAt){
  const when=info.expiresAt.replace('T',' ').replace(/\.000Z$/,'').replace(/Z$/,'');
  line.textContent=`${t('licenceEndedAt')} ${when} UTC${info.key?` · ${t('licenceKeyUsed')} ${info.key}`:''}`;
  line.hidden=false;
 }else{
  line.textContent='';
  line.hidden=true;
 }
}
// Is the licence on this computer spent? If so the notice appears by itself.
// A key that still has time is not an error: the button above the footer is
// already there, and renewing early is normal, so nothing red is shown for it.
async function licenceStatus(message){
 try{
  const info=await api('licence');
  if(!licenceNotice)return info;
  if(info&&info.found)licenceNotice.dataset.pharmacy=String(info.pharmacy||'');
  if(info&&info.expired)showLicenceEnded(message||'',info);
  else if(message)showLicenceEnded(message,info);
  return info;
 }catch{ return null; }
}
function openRenewForm(){
 const root=document.querySelector('#modal-root');
 const known=(licenceNotice&&licenceNotice.dataset.pharmacy)||'';
 root.innerHTML=`<div class="modal-backdrop"><section class="modal licence-modal" role="dialog" aria-modal="true" aria-labelledby="renew-title"><header class="modal-header"><h2 id="renew-title">${e(t('renewSerialTitle'))}</h2><button class="icon-btn" type="button" data-close aria-label="${e(t('close'))}">${icon('close')}</button></header><div class="modal-body"><p class="renew-intro">${e(t('renewSerialIntro'))}</p><form id="renew-form" class="renew-form" novalidate><label class="field"><span>${e(t('pharmacyNameLabel'))}</span><input name="pharmacy" required maxlength="120" autocomplete="organization" value="${e(known)}"></label><label class="field"><span>${e(t('serialKeyLabel'))}</span><textarea name="serial" rows="3" required spellcheck="false" autocomplete="off" autocapitalize="characters" placeholder="TIT1…"></textarea><small>${e(t('serialKeyHint'))}</small></label><div class="form-error" role="alert"></div><div class="form-footer"><button class="btn btn-secondary" type="button" data-close>${e(t('renewBack'))}</button><button class="btn btn-primary" type="submit">${icon('key',17)}<span>${e(t('renewSerialSubmit'))}</span></button></div></form></div></section></div>`;
 const form=root.querySelector('#renew-form');
 const errorSlot=form.querySelector('.form-error');
 const submit=form.querySelector('[type=submit]');
 const close=()=>{
  root.innerHTML='';
  document.removeEventListener('keydown',onKey);
  app.querySelector('#renew-open')?.focus();
 };
 const send=async()=>{
  if(submit.disabled)return;
  submit.disabled=true;
  errorSlot.textContent='';
  try{
   const values=Object.fromEntries(new FormData(form));
   const pharmacy=String(values.pharmacy||'').trim();
   const serial=String(values.serial||'').trim();
   if(!pharmacy)throw Object.assign(new Error(t('renewPharmacyRequired')),{code:'pharmacy-required'});
   if(!serial)throw Object.assign(new Error(t('renewSerialRequired')),{code:'serial-required'});
   const result=await api('renewLicence',{pharmacy,serial});
   await congratulation(result||{});
  }catch(error){
   errorSlot.textContent=renewMessage(error);
   submit.disabled=false;
  }
 };
 form.onsubmit=ev=>{ev.preventDefault();send();};
 // Enter sends from either field. In the serial box it must not insert a line:
 // a serial pasted over several lines is still one key.
 form.addEventListener('keydown',ev=>{
  if(ev.key!=='Enter'||ev.shiftKey)return;
  ev.preventDefault();
  send();
 });
 root.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);
 root.querySelector('.modal-backdrop').onclick=ev=>{if(ev.target.classList.contains('modal-backdrop'))close();};
 const onKey=ev=>{if(ev.key==='Escape')close();};
 document.addEventListener('keydown',onKey);
 // The name is already known from the licence file, so the cursor starts in the
 // serial key: it is the only thing left to type.
 setTimeout(()=>{((known?form.querySelector('textarea[name=serial]'):form.querySelector('input[name=pharmacy]')))?.focus();},30);
 return {root,close};
}
/* The new key is saved: say so in the words the owner asked for, then open the
   program exactly as a normal start would, with the database that is already
   here. Enter continues; so does the button, and so does waiting. */
async function congratulation(result){
 const root=document.querySelector('#modal-root');
 const until=result.expiresOn?`${t('renewSuccessUntil')} ${result.expiresOn}`:t('renewSuccessForLife');
 root.innerHTML=`<div class="modal-backdrop"><section class="modal licence-modal" role="dialog" aria-modal="true" aria-labelledby="renew-done"><header class="modal-header"><h2 id="renew-done">${e(t('renewSerialKey'))}</h2></header><div class="modal-body"><div class="renew-success">${icon('check',30)}<h3>${e(t('renewSuccessTitle'))}</h3><p>${e(t('renewSuccessBody'))}</p><small>${e(until)}${result.key?` · ${e(result.key)}`:''}</small></div><div class="form-footer"><button class="btn btn-primary" type="button" id="renew-continue">${icon('arrow',18)}<span>${e(t('renewOpening'))}</span></button></div></div></section></div>`;
 let opened=false;
 const open=()=>{
  if(opened)return;
  opened=true;
  clearTimeout(timer);
  document.removeEventListener('keydown',onKey);
  continueToDashboard();
 };
 const onKey=ev=>{if(ev.key==='Enter'||ev.key==='Escape'){ev.preventDefault();open();}};
 const timer=setTimeout(open,2500);
 root.querySelector('#renew-continue').onclick=open;
 document.addEventListener('keydown',onKey);
 root.querySelector('#renew-continue').focus();
}
/* The licence is renewed: start the program the ordinary way. If the session
   survived (the licence ended under a signed-in user but the calls are checked
   per request) the dashboard opens directly; if the old session was dropped the
   sign-in screen returns with a note saying the key is renewed, and signing in
   opens the same dashboard with the data that was always here. */
async function continueToDashboard(){
 document.querySelector('#modal-root').innerHTML='';
 justRenewed=true;
 await boot();
}
/* Called when a page's request was refused with LICENSE_EXPIRED: the sign-in
   screen again, with the owner's sentence, the moment the old key ended, and the
   Renew Serial key button. The session is kept, so nothing else has to be typed
   once the key is renewed. */
async function licenceEnded(message){
 await authScreen(false,'',message||'');
}
async function boot(){try{const info=await api('bootstrap');if(info.appName)state.preferences.appName=info.appName;if(info.appLogo!==undefined)state.preferences.appLogo=info.appLogo;if(!info.initialized){await authScreen(true,info.installerPharmacy||'');return;}try{const session=await api('session');await startSession(session);}catch(error){if(error.code==='LICENSE_EXPIRED'){await licenceEnded(error.message);return;}await authScreen(false);}}catch(error){app.innerHTML=`<main class="auth-panel"><div class="auth-form-wrap"><h2>Pharmacy Management</h2><p>${e(error.message)}</p><p>Install dependencies with npm install, then launch with npm start.</p></div></main>`;}}
boot();
window.addEventListener('navigate',event=>{const detail=event.detail;if(detail&&typeof detail==='object'&&detail.page)navigate(detail.page,detail.params||{});else navigate(detail);});
