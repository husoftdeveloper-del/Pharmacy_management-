import {api,state,escapeHTML as e} from '../scripts/api.js';
import {t,setLanguage,translatePage} from '../scripts/i18n.js';
import {icon,button,form,field,bindForm,toast,run,confirmAction,modal} from '../components/ui.js';
import {renderUsers} from '../components/user-admin.js';
import {APP_LABEL,APP_BUILD,APP_VERSION} from '../scripts/version.js';
import {alertEnabled,desktopPermission,requestDesktopPermission,playSaleSound,notifyDesktop} from '../scripts/alerts.js';
import {amountInWords} from '../scripts/words.js';
import {countdown,countdownText} from '../scripts/licence-countdown.js';
import {SIDEBAR_DEFAULTS,sidebarAppearance,sidebarVariables} from '../scripts/sidebar-appearance.js';

/* Settings: eight tabs in one page — Profile, Pharmacy, Receipt, Notifications,
   Appearance, Users, Data and License. Each tab owns its card and its own save
   action, so nothing is saved by accident from another tab. */
const TABS=[
  {key:'profile',label:'tabProfile',symbol:'users'},
  {key:'pharmacy',label:'tabPharmacy',symbol:'box'},
  {key:'receipt',label:'tabReceipt',symbol:'file'},
  {key:'notifications',label:'tabNotifications',symbol:'bell'},
  {key:'appearance',label:'tabAppearance',symbol:'sun'},
  {key:'users',label:'tabUsers',symbol:'shield'},
  {key:'data',label:'tabData',symbol:'download'},
  {key:'license',label:'tabLicense',symbol:'lock'},
  {key:'sidebar',label:'sidebarDesign',symbol:'grid'}
];

export async function render(root,params={}){
  root.innerHTML=`
    <header class="page-heading settings-heading">
      <div><h1>${e(t('settings'))}</h1><p>${e(t('settingsHint'))}</p></div>
    </header>
    <div class="settings-tabs" role="tablist">
      ${TABS.map(tab=>`<button class="settings-tab" role="tab" aria-selected="false" data-tab="${tab.key}">${icon(tab.symbol,15)}<span>${e(t(tab.label))}</span></button>`).join('')}
    </div>
    <div id="settings-body"></div>`;

  let tab=TABS.some(item=>item.key===params.tab)?params.tab:'profile';

  // Re-apply the stored theme to the window without reloading the shell.
  const renderTheme=()=>{
    const prefersDark=window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme=state.preferences.theme==='system'?(prefersDark?'dark':'light'):(state.preferences.theme==='dark'?'dark':'light');
    document.documentElement.dataset.theme=theme;
    const toggle=document.querySelector('#theme-toggle');
    if(toggle)toggle.innerHTML=icon(theme==='dark'?'sun':'moon',19);
  };
  const refreshPreferences=async()=>{
    state.preferences=await api('preferences');
    setLanguage(state.preferences.language);translatePage(document);const crumb=document.querySelector('#breadcrumb-page');if(crumb)crumb.textContent=t(state.page);
    const select=document.querySelector('#language-select');if(select)select.value=state.preferences.language;
  };

  const saveSettings=async payload=>{
    await api('settings',payload);
    await refreshPreferences();
    toast(t('recordSaved'));
  };

  const paintProfile=()=>{
    const p=state.preferences;
    return `<div class="settings-grid">
      <section class="card settings-card">
        <header class="settings-card-head">${icon('users',18)}<div><h2>${e(t('yourProfile'))}</h2><p>${e(t('yourProfileHint'))}</p></div></header>
        <form class="record-form" id="profile-form">
          <div class="form-grid">
            ${field('name',state.user.name,{required:true,label:'fullName'})}
            ${field('username',state.user.username,{required:true,label:'username'})}
          </div>
          <p class="settings-role">${e(t('role'))}: <strong>${e(t(state.user.role))}</strong></p>
          <div class="form-error" role="alert"></div>
          <footer class="form-footer"><button class="btn btn-primary" type="submit"><span>${e(t('save'))}</span></button></footer>
        </form>
      </section>
      <section class="card settings-card">
        <header class="settings-card-head">${icon('lock',18)}<div><h2>${e(t('changePassword'))}</h2><p>${e(t('changePasswordHint'))}</p></div></header>
        <form class="record-form" id="password-form">
          <div class="form-grid">
            ${field('currentPassword','',{type:'password',required:true,label:'currentPassword'})}
            ${field('newPassword','',{type:'password',required:true,label:'newPassword'})}
            ${field('confirmPassword','',{type:'password',required:true,label:'confirmPassword'})}
          </div>
          <div class="form-error" role="alert"></div>
          <footer class="form-footer"><button class="btn btn-primary" type="submit"><span>${e(t('updatePassword'))}</span></button></footer>
        </form>
      </section>
      <!-- How this account gets back in on a computer with no email address. -->
      <section class="card settings-card">
        <header class="settings-card-head">${icon('key',18)}<div><h2>${e(t('recoverySection'))}</h2><p>${e(t('recoverySectionHint'))}</p></div></header>
        <form class="record-form" id="recovery-form">
          <div class="form-grid">
            ${field('recoveryQuestion',state.recovery?.question||'',{label:'recoveryQuestionLabel',placeholder:t('recoveryQuestionPlaceholder')})}
            ${field('recoveryAnswer','',{label:'recoveryAnswerLabel',placeholder:t('recoveryAnswerPlaceholder')})}
          </div>
          <p class="settings-role" id="recovery-state">${e(state.recovery?.question?t('recoverySaved'):t('recoveryNone'))}</p>
          <div class="form-error" role="alert"></div>
          <footer class="form-footer"><button class="btn btn-primary" type="submit"><span>${e(t('createRecovery'))}</span></button></footer>
          <p class="settings-note">${e(t('recoveryOwnerDoor'))}</p>
        </form>
      </section>
    </div>`;
  };

  const paintPharmacy=()=>{
    const p=state.preferences;
    return `<section class="card settings-card">
      <header class="settings-card-head">${icon('box',18)}<div><h2>${e(t('pharmacyDetails'))}</h2><p>${e(t('pharmacyDetailsHint'))}</p></div></header>
      <form class="record-form" id="pharmacy-form">
        <div class="form-grid">
          ${field('app_name',p.app_name,{label:'appName',hint:t('appNameHint')})}
          <div class="field app-logo-field">
            <span>${e(t('appLogo'))}</span>
            <div class="app-logo-row">
              <div class="app-logo-box" id="app-logo-box">${appLogoThumb(p.app_logo)}</div>
              <div class="app-logo-actions">
                <input type="file" id="app-logo-file" accept="image/png,image/jpeg,image/webp" hidden>
                <button type="button" class="btn btn-secondary btn-sm" id="app-logo-choose">${icon('file',14)}<span>${e(t('appLogoChoose'))}</span></button>
                <button type="button" class="btn btn-ghost btn-sm" id="app-logo-remove"${p.app_logo?'':' hidden'}>${e(t('appLogoRemove'))}</button>
              </div>
            </div>
            <small>${e(t('appLogoHint'))}</small>
          </div>
          ${field('pharmacy_name',p.pharmacy_name,{required:true,label:'pharmacyName'})}
          ${field('phone',p.phone,{label:'phone'})}
          ${field('currency',p.currency,{required:true,label:'currency',hint:t('currencyHint')})}
          ${field('tax_percent',p.tax_percent,{type:'number',step:'0.01',label:'taxPercent'})}
          ${field('address',p.address,{type:'textarea',label:'address'})}
        </div>
        <div class="form-error" role="alert"></div>
        <footer class="form-footer"><button class="btn btn-primary" type="submit"><span>${e(t('save'))}</span></button></footer>
      </form>
    </section>`;
  };

  // Receipt: a printed layout picker, the paper and copy count, and a live
  // preview that is rebuilt from the same preferences the PDF renderer reads.
  const RECEIPT_TEMPLATES=[
    {key:'classic',label:'templateClassic',hint:'templateClassicHint'},
    {key:'compact',label:'templateCompact',hint:'templateCompactHint'},
    {key:'boxed',label:'templateBoxed',hint:'templateBoxedHint'}
  ];
  const RECEIPT_PAPERS=['80mm','58mm','A4'];
  const receiptConfig=()=>{
    const p=state.preferences;
    return {
      template:RECEIPT_TEMPLATES.some(item=>item.key===p.receipt_template)?p.receipt_template:'classic',
      paper:RECEIPT_PAPERS.includes(p.receipt_paper)?p.receipt_paper:'80mm',
      copies:Math.min(5,Math.max(1,Number(p.receipt_copies)||1))
    };
  };
  // The chosen logo, shown as a small picture in the form. Nothing is read from
  // the disk directly: the picture is stored inside the database as a data: URI
  // by service.settings(), which is also what the printed bill reads.
  const logoThumb=value=>value
    ?`<img src="${e(value)}" alt="${e(t('receiptLogo'))}">`
    :`<span class="muted">${e(t('receiptLogoNone'))}</span>`;
  // The programme's mark, kept beside its name. It is the same kind of picture,
  // so it is read and shrunk by the same code, and the mark in the corner of the
  // window is redrawn from it at once.
  const appLogoThumb=value=>value
    ?`<img src="${e(value)}" alt="${e(t('appLogo'))}">`
    :`<span class="muted">${icon('plus',22)}</span>`;
  // A picked file is checked and shrunk here, before it is sent: the database
  // keeps at most 200 KB, so a photo from a phone is not stored as it arrived.
  const readLogo=file=>new Promise((resolve,reject)=>{
    if(!/^image\/(png|jpeg|webp)$/.test(file.type))return reject(new Error(t('receiptLogoType')));
    const url=URL.createObjectURL(file),image=new Image();
    image.onload=()=>{
      const scale=Math.min(1,600/Math.max(image.width,image.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(image.width*scale));
      canvas.height=Math.max(1,Math.round(image.height*scale));
      const context=canvas.getContext('2d');
      context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(image,0,0,canvas.width,canvas.height);
      URL.revokeObjectURL(url);
      let data=canvas.toDataURL('image/png');
      if(data.length>260000)data=canvas.toDataURL('image/jpeg',0.85);
      if(data.length>260000)return reject(new Error(t('receiptLogoSize')));
      resolve(data);
    };
    image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error(t('receiptLogoType')));};
    image.src=url;
  });
  // The preview mirrors database/pdf.js field for field: header, the #/Name/
  // Date/Time/Dr block, the item table, the totals and the words line.
  const receiptPreview=(config)=>{
    const p=state.preferences,currency=p.currency||'';
    const money=value=>Number(value).toFixed(2);
    const withCurrency=value=>`${money(value)}${currency?` ${currency}`:''}`;
    const now=new Date();
    const date=now.toISOString().slice(0,10);
    const time=now.toTimeString().slice(0,5);
    const items=[{name:'Paracetamol 500mg',quantity:2,price:10},{name:'Amoxicillin 500mg',quantity:1,price:20}];
    const subtotal=items.reduce((sum,item)=>sum+item.quantity*item.price,0);
    const discount=1,total=subtotal-discount;
    return `<div class="receipt-sheet t-${config.template} p-${config.paper}">
        <header class="rhead">
          <div class="rhead-top">
            <span class="rhead-logo">${p.receipt_logo?`<img class="rlogo" src="${e(p.receipt_logo)}" alt="">`:''}</span>
            <span class="rhead-name"><strong>${e(p.pharmacy_name||'Pharmacy Management')}</strong></span>
          </div>
          <div class="rhead-info">
            ${p.address?`<small>${e(p.address)}</small>`:''}
            ${p.phone?`<small class="rphone"><b>Phone: ${e(p.phone)}</b></small>`:''}
            <small class="rtime">${e(`${date} ${time}`)}</small>
          </div>
        </header>
        <div class="rmeta">
          <div><span>#:</span><b>1001</b></div>
          <div><span>Name:</span><b>Walk-in</b></div>
          <div><span>Date:</span><b>${e(date)}</b></div>
          <div><span>Time:</span><b>${e(time)}</b></div>
          <div><span>Dr:</span><b>General</b></div>
          <div><span>Item:</span><b>${items.length}</b></div>
        </div>
        <table class="rtable">
          <colgroup><col class="c-desc"><col class="c-qty"><col class="c-price"><col class="c-total"></colgroup>
          <thead><tr><th>${e(t('description'))}</th><th class="num">${e(t('qtyShort'))}</th><th class="num">${e(t('price'))}</th><th class="num">${e(t('total'))}</th></tr></thead>
          <tbody>${items.map(item=>`<tr><td>${e(item.name)}</td><td class="num">${item.quantity}</td><td class="num">${money(item.price)}</td><td class="num">${money(item.quantity*item.price)}</td></tr>`).join('')}</tbody>
        </table>
        <div class="rtotals">
          <div><span>${e(t('totalAmount'))}:</span><b>${withCurrency(subtotal)}</b></div>
          <div><span>${e(t('totalDiscount'))}:</span><b>${withCurrency(discount)}</b></div>
          <div class="rgrand"><span>${e(t('grandTotal'))}:</span><b>${withCurrency(total)}</b></div>
        </div>
        <div class="rwords">${e(amountInWords(total))} Only</div>
        <div class="rrule"></div>
        <div class="rprinted">${e(t('printedBy'))}: <b>${e(state.user.name)}</b></div>
        <div class="rfoot">${e(p.receipt_footer||'')}</div>
      </div>`;
  };

  const paintReceipt=()=>{
    const config=receiptConfig();
    return `<div class="settings-grid receipt-grid">
      <div class="settings-stack">
        <section class="card settings-card">
          <header class="settings-card-head">${icon('file',18)}<div><h2>${e(t('receiptTemplate'))}</h2><p>${e(t('receiptTemplateHint'))}</p></div></header>
          <div class="template-row" role="radiogroup" aria-label="${e(t('receiptTemplate'))}">
            ${RECEIPT_TEMPLATES.map(item=>`<button type="button" class="template-card ${item.key===config.template?'active':''}" role="radio" aria-checked="${item.key===config.template}" data-template="${item.key}">
              <span class="template-check">${icon('check',13)}</span>
              <strong>${e(t(item.label))}</strong>
              <small>${e(t(item.hint))}</small>
            </button>`).join('')}
          </div>
        </section>
        <section class="card settings-card">
          <header class="settings-card-head">${icon('printer',18)}<div><h2>${e(t('receiptLayout'))}</h2><p>${e(t('receiptLayoutHint'))}</p></div></header>
          <div class="form-grid receipt-fields">
            <label class="field"><span>${e(t('paperSize'))}</span>
              <select name="receipt_paper" id="receipt-paper">${RECEIPT_PAPERS.map(paper=>`<option value="${paper}" ${paper===config.paper?'selected':''}>${paper}</option>`).join('')}</select>
            </label>
            <label class="field"><span>${e(t('copiesToPrint'))}</span>
              <input name="receipt_copies" id="receipt-copies" type="number" min="1" max="5" step="1" value="${config.copies}">
            </label>
            <div class="field full receipt-logo-field">
              <span>${e(t('receiptLogo'))}</span>
              <div class="receipt-logo-row">
                <div class="receipt-logo-box" id="receipt-logo-box">${logoThumb(state.preferences.receipt_logo)}</div>
                <div class="receipt-logo-actions">
                  <input type="file" id="receipt-logo-file" accept="image/png,image/jpeg,image/webp" hidden>
                  <button type="button" class="btn btn-secondary btn-sm" id="receipt-logo-choose">${icon('file',14)}<span>${e(t('receiptLogoChoose'))}</span></button>
                  <button type="button" class="btn btn-ghost btn-sm" id="receipt-logo-remove"${state.preferences.receipt_logo?'':' hidden'}>${e(t('receiptLogoRemove'))}</button>
                </div>
              </div>
              <small>${e(t('receiptLogoHint'))}</small>
            </div>
            <label class="field full"><span>${e(t('receiptFooter'))}</span>
              <textarea name="receipt_footer" id="receipt-footer" rows="2" maxlength="400">${e(state.preferences.receipt_footer||'')}</textarea>
              <small>${e(t('receiptFooterHint'))}</small>
            </label>
          </div>
          <p class="settings-note">${icon('lock',15)}<span>${e(t('receiptAutoHint'))}</span></p>
        </section>
      </div>
      <section class="card settings-card settings-preview">
        <header class="settings-card-head"><div><h2>${e(t('livePreview'))}</h2><p>${e(t('livePreviewHint'))}</p></div></header>
        <div class="receipt-preview" id="receipt-preview">${receiptPreview(config)}</div>
        <p class="settings-role">${e(t('receiptCopiesNote'))}: <strong>${config.copies}</strong> · ${e(config.paper)}</p>
      </section>
    </div>`;
  };

  // Notifications: one row per alert with a real switch on the right. Every
  // switch saves on the spot, so the list behaves like a settings panel rather
  // than a form to submit.
  const NOTIFICATION_ROWS=[
    {key:'notify_low_stock',label:'notifyLowStock',hint:'notifyLowStockHint'},
    {key:'notify_out_of_stock',label:'notifyOutOfStock',hint:'notifyOutOfStockHint'},
    {key:'notify_expiry',label:'notifyExpiry',hint:'notifyExpiryHint'},
    {key:'notify_daily_summary',label:'notifyDailySummary',hint:'notifyDailySummaryHint'},
    {key:'notify_sound',label:'notifySound',hint:'notifySoundHint'}
  ];
  const permissionLabel=permission=>({
    granted:'permissionGranted',
    denied:'permissionDenied',
    default:'permissionAsk',
    unsupported:'permissionUnsupported'
  }[permission]||'permissionAsk');

  const alertSwitch=(key,checked,label)=>`<span class="switch"><input type="checkbox" role="switch" aria-label="${e(label)}" data-alert="${key}" ${checked?'checked':''}><span class="switch-track"></span></span>`;

  const paintNotifications=()=>{
    const p=state.preferences;
    const enabled=key=>alertEnabled(key);
    const permission=desktopPermission();
    const desktopOn=enabled('notify_desktop');
    return `<div class="settings-stack">
      <section class="card settings-card notifications-card">
        <header class="settings-card-head">${icon('bell',18)}<div><h2>${e(t('alertsNotifications'))}</h2><p>${e(t('alertsNotificationsHint'))}</p></div></header>
        <div class="alert-rows">
          ${NOTIFICATION_ROWS.map(row=>`<div class="alert-row" data-row="${row.key}">
            <div class="alert-copy"><strong>${e(t(row.label))}</strong><small>${e(t(row.hint))}</small></div>
            ${row.key==='notify_sound'?`<button type="button" class="icon-btn sound-preview" id="sound-preview" title="${e(t('testSound'))}" aria-label="${e(t('testSound'))}">${icon('volume',17)}</button>`:''}
            ${alertSwitch(row.key,enabled(row.key),t(row.label))}
          </div>`).join('')}
          <div class="alert-row" data-row="notify_desktop">
            <div class="alert-copy"><strong>${e(t('notifyDesktop'))}<span class="badge good permission-badge" data-permission="${permission}">${e(t(permissionLabel(permission)))}</span></strong><small>${e(t('notifyDesktopHint'))}</small></div>
            <button type="button" class="icon-btn sound-preview" id="notify-test" title="${e(t('testNotification'))}" aria-label="${e(t('testNotification'))}">${icon('bell',17)}</button>
            ${alertSwitch('notify_desktop',desktopOn,t('notifyDesktop'))}
          </div>
        </div>
      </section>
      <section class="card settings-card notifications-thresholds">
        <header class="settings-card-head">${icon('clock',18)}<div><h2>${e(t('alertThresholds'))}</h2><p>${e(t('alertThresholdsHint'))}</p></div></header>
        <div class="form-grid">
          ${field('low_stock_days',p.low_stock_days,{type:'number',label:'expiryDays',hint:t('expiryDaysHint')})}
        </div>
        <div class="form-error" role="alert"></div>
        <footer class="form-footer"><button class="btn btn-primary" type="submit" id="threshold-save"><span>${e(t('save'))}</span></button></footer>
      </section>
    </div>`;
  };

  // Appearance: the theme cards and the language rows from the design. Both
  // save the moment they are picked and apply to the whole window at once.
  const THEMES=[
    {key:'light',label:'light',symbol:'sun'},
    {key:'dark',label:'dark',symbol:'moon'},
    {key:'system',label:'systemTheme',symbol:'monitor'}
  ];
  const LANGUAGES=[
    {key:'en',native:'English',english:'English'},
    {key:'ps',native:'پښتو',english:'Pashto'},
    {key:'fa-AF',native:'دری',english:'Dari'}
  ];
  const currentTheme=()=>THEMES.some(item=>item.key===state.preferences.theme)?state.preferences.theme:'light';
  const paintSidebar=()=>{
    const p=sidebarAppearance(state.preferences);
    return `<div class="settings-grid sidebar-design-grid">
      <section class="card settings-card"><header class="settings-card-head">${icon('grid',18)}<div><h2>${e(t('sidebarDesign'))}</h2><p>${e(t('sidebarDesignHint'))}</p></div></header>
        <form id="sidebar-design-form" class="record-form">
          <label class="field"><span>${e(t('sidebarStyle'))}</span><select name="sidebar_style"><option value="solid" ${p.sidebar_style==='solid'?'selected':''}>${e(t('sidebarSolid'))}</option><option value="glass" ${p.sidebar_style==='glass'?'selected':''}>${e(t('sidebarGlass'))}</option></select></label>
          <div class="sidebar-color-fields">${[['sidebar_color','sidebarBaseColor'],['sidebar_glass_color','sidebarGlassColor'],['sidebar_accent','sidebarAccent']].map(([key,label])=>`<label class="sidebar-color-field"><span>${e(t(label))}</span><input type="color" name="${key}" value="${p[key]}"></label>`).join('')}</div>
          <label class="field"><span>${e(t('sidebarOpacity'))} <b data-value="sidebar_glass_opacity">${p.sidebar_glass_opacity}%</b></span><input type="range" name="sidebar_glass_opacity" min="35" max="100" value="${p.sidebar_glass_opacity}"></label>
          <label class="field"><span>${e(t('sidebarBlur'))} <b data-value="sidebar_blur">${p.sidebar_blur}px</b></span><input type="range" name="sidebar_blur" min="0" max="30" value="${p.sidebar_blur}"></label>
          <div class="form-footer"><button class="btn btn-secondary" type="button" data-sidebar-reset>${e(t('sidebarReset'))}</button><button class="btn btn-primary" type="submit">${e(t('save'))}</button></div>
        </form>
      </section>
      <section class="card settings-card"><header class="settings-card-head">${icon('monitor',18)}<div><h2>${e(t('sidebarPreview'))}</h2></div></header>
        <div class="sidebar-preview-stage"><div class="sidebar-preview" id="sidebar-preview"><strong>${e(t('dashboard'))}</strong><span>${e(t('medicines'))}</span><span>${e(t('settings'))}</span></div></div>
      </section></div>`;
  };
  const paintAppearance=()=>{
    const theme=currentTheme();
    const language=state.preferences.language||'en';
    return `<div class="settings-grid appearance-grid">
      <section class="card settings-card">
        <header class="settings-card-head">${icon('sun',18)}<div><h2>${e(t('theme'))}</h2><p>${e(t('themeHint'))}</p></div></header>
        <div class="theme-row" role="radiogroup" aria-label="${e(t('theme'))}">
          ${THEMES.map(item=>`<button type="button" class="theme-card ${item.key===theme?'active':''}" role="radio" aria-checked="${item.key===theme}" data-theme-choice="${item.key}">
            <span class="theme-icon">${icon(item.symbol,18)}</span>
            <strong>${e(t(item.label))}</strong>
          </button>`).join('')}
        </div>
      </section>
      <section class="card settings-card">
        <header class="settings-card-head">${icon('language',18)}<div><h2>${e(t('language'))}</h2><p>${e(t('languageHint'))}</p></div></header>
        <div class="language-list" role="radiogroup" aria-label="${e(t('language'))}">
          ${LANGUAGES.map(item=>`<button type="button" class="language-row ${item.key===language?'active':''}" role="radio" aria-checked="${item.key===language}" data-language-choice="${item.key}">
            <span class="language-native">${e(item.native)}</span>
            <span class="language-english">${e(item.english)}</span>
          </button>`).join('')}
        </div>
      </section>
    </div>`;
  };

  // Data tab: the automatic local backup card from the design, plus a second
  // card for restoring a file. The folder and last-backup details come from the
  // main process, which owns the schedule and the copies on disk.
  let backupInfo=null;
  const loadBackupInfo=async()=>{
    try{backupInfo=await api('backupStatus');}catch{backupInfo=null;}
    return backupInfo;
  };
  const kindLabel=kind=>t(kind==='close'?'backupCloseKind':kind==='manual'?'backupManualKind':'backupDailyKind');
  const backupTime=value=>{
    if(!value)return '';
    try{return new Intl.DateTimeFormat(state.preferences.language==='en'?'en-GB':state.preferences.language,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date(value));}
    catch{return value;}
  };
  /* The books the owner can empty, with how many rows each one holds right now.
     The counts are a report, not a guess: the removal reads the same groups in
     the database, so what the card says is what is deleted. */
  const BOOK_KEYS = ['medicines','sales','purchases','money','staff','history'];
  let bookCounts = null;
  const bookLabel = key => t(key==='history'?'bookHistory':`book${key[0].toUpperCase()}${key.slice(1)}`);
  const bookLine = key => {
    const n = bookCounts ? Number(bookCounts[key] || 0) : null;
    return n === null ? t('removeDemoChecking') : n ? `${n} ${t('records')}` : t('removeDemoNone');
  };
  const loadBookCounts = () => run(async()=>{
    bookCounts = await api('bookCounts');
    for(const key of BOOK_KEYS){
      const line = root.querySelector(`#book-count-${key}`);
      if(line) line.textContent = bookLine(key);
    }
  });

  /* The last gate before everything goes: the administrator types the word that
     the dialog asks for. A yes/no is too easy to hit by accident, and this is the
     one action in the program that cannot be undone from inside it - only from
     the copy taken a moment earlier. */
  const RESET_WORD = 'RESET';
  const askReset = () => new Promise(resolve => {
    const dialog = modal(t('emptyConfirmTitle'), `
      <div class="confirm-message">
        <p>${e(t('emptyConfirmBody'))}</p>
        <ul class="reset-keeps">
          <li>${e(t('emptyKeepsUsers'))}</li>
          <li>${e(t('emptyKeepsSettings'))}</li>
          <li>${e(t('emptyKeepsLicence'))}</li>
        </ul>
        <p class="reset-warn">${e(t('emptyWarnIrreversible'))}</p>
      </div>
      <label class="field"><span>${e(t('emptyTypeWord'))} <b class="mono">${RESET_WORD}</b></span>
        <input id="reset-word" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${RESET_WORD}">
      </label>
      <div class="form-error" role="alert"></div>
      <footer class="form-footer">${button(t('cancel'),'','secondary','data-cancel')}${button(t('emptyNow'),'trash','primary','id="reset-go" disabled')}</footer>`);
    // modal() answers with the dialog it made, not the content: everything is
    // looked up inside its root, which is where the inputs actually live.
    const root = dialog.root;
    const input = root.querySelector('#reset-word');
    const go = root.querySelector('#reset-go');
    const error = root.querySelector('.form-error');
    const finish = answer => { dialog.close(); resolve(answer); };
    input.oninput = () => {
      const matches = input.value.trim().toUpperCase() === RESET_WORD;
      go.disabled = !matches;
      error.textContent = '';
      if (matches) input.dataset.ok = '1'; else delete input.dataset.ok;
    };
    root.querySelector('[data-cancel]').onclick = () => finish(false);
    go.onclick = () => {
      if (input.value.trim().toUpperCase() !== RESET_WORD) { error.textContent = t('emptyTypeWordWrong'); return; }
      finish(true);
    };
    input.focus();
  });

  /* The last word before the books are emptied: the copy that was written, its
     path in full, and what stays. Nothing is removed until this is answered. */
  const askDeleteChallenge = async () => {
    const recovery = await api('recoveryStatus');
    if (!recovery?.question) throw new Error(t('deleteRecoveryMissing'));
    return new Promise(resolve => {
      const dialog = modal(t('deleteChallengeTitle'), `
        <div class="confirm-message"><p>${e(t('deleteChallengeHint'))}</p></div>
        <div class="form-grid">
          <label class="field"><span>${e(t('recoveryQuestionLabel'))}</span><input id="delete-question" type="text" autocomplete="off" placeholder="${e(recovery.question)}"></label>
          <label class="field"><span>${e(t('recoveryAnswerLabel'))}</span><input id="delete-answer" type="password" autocomplete="off" placeholder="${e(t('deleteAnswerPlaceholder'))}"></label>
        </div>
        <div class="form-error" role="alert"></div>
        <footer class="form-footer">${button(t('cancel'),'','secondary','data-cancel')}${button(t('confirm'),'shield','primary','id="delete-challenge-go"')}</footer>`);
      const root = dialog.root;
      const finish = value => { dialog.close(); resolve(value); };
      root.querySelector('[data-cancel]').onclick = () => finish(null);
      root.querySelector('#delete-challenge-go').onclick = () => finish({
        question: root.querySelector('#delete-question').value,
        answer: root.querySelector('#delete-answer').value
      });
      root.querySelector('#delete-question').focus();
    });
  };

  const confirmResetBackup = backup => new Promise(resolve => {
    const dialog = modal(t('emptyConfirmBackup'), `
      <div class="confirm-message">
        <p>${e(t('emptyBackupWritten'))}</p>
        <p class="reset-path mono">${e(backup || t('emptyBackupFolder'))}</p>
        <p>${e(t('emptyKeepsUsers'))} ${e(t('emptyKeepsSettings'))} ${e(t('emptyKeepsLicence'))}</p>
      </div>
      <div class="form-footer">${button(t('cancel'),'','secondary','data-cancel')}${button(t('emptyNow'),'trash','primary','id="reset-confirm"')}</div>`);
    const root = dialog.root;
    const finish = answer => { dialog.close(); resolve(answer); };
    root.querySelector('[data-cancel]').onclick = () => finish(false);
    root.querySelector('#reset-confirm').onclick = () => finish(true);
  });

  const paintData=()=>{
    const admin=state.user.role==='admin';
    const status=backupInfo||{auto:true,onClose:true,folder:'',copies:14,count:0,last:null,lastKind:''};
    const lastLine=status.last?`${t('lastBackup')}: ${backupTime(status.last.at)} (${kindLabel(status.lastKind)})`:t('noBackupYet');
    return `<div class="settings-stack"><section class="card settings-card data-card">
      <header class="settings-card-head">${icon('box',18)}<div><h2>${e(t('autoBackups'))}</h2><p>${e(t('autoBackupsHint'))}</p></div></header>
      <div class="data-rows">
        <div class="data-row">
          <div class="data-copy"><strong>${e(t('enableAutoBackups'))}</strong><small>${e(t('enableAutoBackupsHint'))}</small></div>
          ${alertSwitch('auto_backup',status.auto,t('enableAutoBackups'))}
        </div>
        <div class="data-row">
          <div class="data-copy"><strong>${e(t('backupOnClose'))}</strong><small>${e(t('backupOnCloseHint'))}</small></div>
          ${alertSwitch('backup_on_close',status.onClose,t('backupOnClose'))}
        </div>
        <div class="data-block">
          <label class="data-label" for="backup-folder">${e(t('backupFolder'))}</label>
          <div class="backup-folder-row">
            <input id="backup-folder" class="backup-path" type="text" value="${e(status.folder)}" readonly aria-label="${e(t('backupFolder'))}">
            <button type="button" class="btn btn-secondary" id="backup-folder-change"><span>${e(t('changeFolder'))}</span></button>
            <button type="button" class="btn btn-secondary" id="backup-folder-open">${icon('folder',16)}<span>${e(t('openFolder'))}</span></button>
          </div>
        </div>
        <div class="data-block">
          <label class="data-label" for="backup-copies">${e(t('copiesToKeep'))}</label>
          <div class="backup-copies-row">
            <input id="backup-copies" type="number" min="1" max="365" step="1" value="${Number(status.copies)||14}" aria-label="${e(t('copiesToKeep'))}">
            <small>${e(t('copiesToKeepHint'))}</small>
          </div>
        </div>
      </div>
      <div class="data-divider"></div>
      <div class="data-actions">
        ${button(t('backupNowRun'),'download','primary','id="backup-now"')}
        ${button(t('refresh'),'refresh','secondary','id="backup-refresh"')}
      </div>
      <p class="backup-last"><em>${e(lastLine)}</em></p>
    </section>
    <section class="card settings-card restore-card">
      <header class="settings-card-head">${icon('shield',18)}<div><h2>${e(t('restoreTitle'))}</h2><p>${e(t('restoreHint'))}</p></div></header>
      <div class="data-rows">
        <div class="data-row">
          <div class="data-copy"><strong>${e(t('restoreDataHint'))}</strong><small>${e(t('backupWarning'))}</small></div>
          ${admin?button(t('restore'),'shield','secondary','id="restore-now"'):`<span class="badge muted">${e(t('adminOnly'))}</span>`}
        </div>
      </div>
    </section>
    <!-- Emptying the books. A database that was used for practice can be handed
         on as a clean start: every row of the books is removed, children before
         parents, and the word counts are there so the owner sees what goes. -->
    <section class="card settings-card demo-card">
      <header class="settings-card-head">${icon('trash',18)}<div><h2>${e(t('emptyTitle'))}</h2><p>${e(t('emptyHint'))}</p></div></header>
      <div class="data-rows">
        ${BOOK_KEYS.map(key=>`<div class="data-row">
          <div class="data-copy"><strong>${e(bookLabel(key))}</strong><small id="book-count-${key}">${e(bookLine(key))}</small></div>
          ${admin?button(t('deleteBook'),'trash','secondary',`data-empty-book="${key}"`):''}
        </div>`).join('')}
      </div>
      <p class="backup-last"><em>${e(t('emptyBackup'))}</em></p>
      <div class="form-footer">${admin?button(t('emptyNow'),'trash','secondary','id="empty-books"'):`<span class="badge muted">${e(t('adminOnly'))}</span>`}</div>
    </section>
    <!-- The copy that goes to the client: the whole database in one file, saved
         wherever the owner chooses, so it can be sent as it is. -->
    <section class="card settings-card export-card">
      <header class="settings-card-head">${icon('download',18)}<div><h2>${e(t('exportDbTitle'))}</h2><p>${e(t('exportDbHint'))}</p></div></header>
      <div class="data-rows">
        <div class="data-row">
          <div class="data-copy"><strong>${e(t('exportDbWhat'))}</strong><small>${e(t('exportDbNote'))}</small></div>
          ${admin?button(t('exportDbNow'),'download','primary','id="export-db"'):`<span class="badge muted">${e(t('adminOnly'))}</span>`}
        </div>
      </div>
    </section></div>`;
  };

  // One interval for the open License tab: repainting the tab replaces it.
  let clock=null;
  const clearClock=()=>{ if(clock){clearInterval(clock);clock=null;} };

  // Who made the programme, and how to reach him. One place, so the number and
  // the email can never drift apart from the status line.
  const DEVELOPER={name:'Hafiz Ullah',number:'+93772693122',email:'hafizislamian17@gmail.com'};

  const paintLicense=()=>`<section class="card settings-card settings-license">
      <header class="settings-card-head">${icon('lock',18)}<div><h2>${e(t('license'))}</h2><p>${e(t('licenseHint'))}</p></div></header>
      <div class="license-grid">
        <div><span>${e(t('application'))}</span><strong>Pharmacy Management</strong></div>
        <div><span>${e(t('version'))}</span><strong>${e(APP_VERSION)}</strong></div>
        <div><span>${e(t('build'))}</span><strong class="mono">${e(APP_BUILD)}</strong></div>
        <div><span>${e(t('registeredTo'))}</span><strong>${e(state.preferences.pharmacy_name||'')}</strong></div>
        <div><span>${e(t('licenseStatus'))}</span><strong id="license-status">${e(t('singleInstallation'))}</strong></div>
        <div><span>${e(t('licenseValidUntil'))}</span><strong id="license-until" class="mono">—</strong></div>
        <div><span>${e(t('licenceKeyUsed'))}</span><strong id="license-key" class="mono">—</strong></div>
        <div><span>${e(t('signInAs'))}</span><strong>${e(state.user.name)}</strong></div>
      </div>
      <!-- How long the key has left, in days, so the owner never has to work it
           out from the date: 10 days left, then 9, then 1, then expired. -->
      <div class="licence-countdown" id="licence-countdown" hidden>
        <div class="licence-countdown-number"><strong id="licence-count">—</strong><small id="licence-count-label"></small></div>
        <p id="licence-count-hint" class="licence-countdown-hint"></p>
        <div class="licence-countdown-bar"><i id="licence-count-bar"></i></div>
      </div>
      <p class="settings-note">${e(t('licenseNote'))}</p>
      <p class="app-build-info">${e(APP_LABEL)}</p>
    </section>
    <!-- One box with the developer's contact, so the owner can call or write
         for support or a new Serial key without hunting for the number. -->
    <section class="card settings-card settings-developer">
      <header class="settings-card-head">${icon('phone',18)}<div><h2>${e(t('developerContact'))}</h2><p>${e(t('developerBoxHint'))}</p></div></header>
      <div class="developer-rows">
        <div class="developer-row">
          <span>${icon('users',15)}<b>${e(t('developerLine'))}</b></span>
          <strong>${e(DEVELOPER.name)}</strong>
        </div>
        <div class="developer-row">
          <span>${icon('phone',15)}<b>${e(t('developerNumber'))}</b></span>
          <a class="mono" href="tel:${e(DEVELOPER.number)}" dir="ltr">${e(DEVELOPER.number)}</a>
          <button type="button" class="developer-copy" data-copy="${e(DEVELOPER.number)}" title="${e(t('copy'))}">${icon('clipboard',14)}</button>
        </div>
        <div class="developer-row">
          <span>${icon('file',15)}<b>${e(t('developerEmail'))}</b></span>
          <a class="mono" href="mailto:${e(DEVELOPER.email)}" dir="ltr">${e(DEVELOPER.email)}</a>
          <button type="button" class="developer-copy" data-copy="${e(DEVELOPER.email)}" title="${e(t('copy'))}">${icon('clipboard',14)}</button>
        </div>
      </div>
    </section>`;

  const bind=()=>{
    const body=root.querySelector('#settings-body');
    if(tab==='sidebar'){
      const form=body.querySelector('#sidebar-design-form');
      const preview=body.querySelector('#sidebar-preview');
      const update=()=>{
        const values=Object.fromEntries(new FormData(form));
        sidebarVariables(preview,values);
        for(const [key,suffix] of [['sidebar_glass_opacity','%'],['sidebar_blur','px']])body.querySelector(`[data-value="${key}"]`).textContent=values[key]+suffix;
      };
      form.oninput=update;
      form.querySelector('[data-sidebar-reset]').onclick=()=>{
        for(const [key,value] of Object.entries(SIDEBAR_DEFAULTS))form.elements.namedItem(key).value=value;
        update();
      };
      form.onsubmit=event=>{event.preventDefault();run(async()=>{
        const values=Object.fromEntries(new FormData(form));
        await saveSettings(values);
        sidebarVariables(document.documentElement,state.preferences);
      });};
      update();
      return;
    }
    if(tab==='profile'){
      body.querySelector('#profile-form').onsubmit=async event=>{
        event.preventDefault();
        const formEl=event.currentTarget;
        const data=Object.fromEntries(new FormData(formEl));
        try{
          const updated=await api('profile',{name:data.name,username:data.username});
          state.user={...state.user,...updated};
          formEl.querySelector('.form-error').textContent='';
          toast(t('recordSaved'));
          const chip=document.querySelector('.profile strong');if(chip)chip.textContent=state.user.name;
          const avatar=document.querySelector('.profile .avatar');if(avatar)avatar.textContent=state.user.name.split(' ').filter(Boolean).map(part=>part[0]).slice(0,2).join('').toUpperCase();
        }catch(error){formEl.querySelector('.form-error').textContent=error.message;}
      };
      body.querySelector('#password-form').onsubmit=async event=>{
        event.preventDefault();
        const formEl=event.currentTarget;
        const data=Object.fromEntries(new FormData(formEl));
        try{
          if(data.newPassword!==data.confirmPassword)throw new Error(t('passwordMismatch'));
          await api('changePassword',{currentPassword:data.currentPassword,newPassword:data.newPassword});
          formEl.reset();
          formEl.querySelector('.form-error').textContent='';
          toast(t('passwordChanged'));
        }catch(error){formEl.querySelector('.form-error').textContent=error.message;}
      };
      body.querySelector('#recovery-form').onsubmit=async event=>{
        event.preventDefault();
        const formEl=event.currentTarget;
        const data=Object.fromEntries(new FormData(formEl));
        try{
          await api('saveRecovery',{question:data.recoveryQuestion,answer:data.recoveryAnswer});
          state.recovery={question:data.recoveryQuestion};
          formEl.querySelector('[name=recoveryAnswer]').value='';
          formEl.querySelector('.form-error').textContent='';
          const line=body.querySelector('#recovery-state');
          if(line)line.textContent=t('recoverySaved');
          toast(t('recoverySaved'));
        }catch(error){formEl.querySelector('.form-error').textContent=error.message;}
      };
      return;
    }
    if(tab==='pharmacy'){
      bindSettingsForm('#pharmacy-form',()=>{
        // A renamed programme is shown at once in the sidebar and on the sign-in
        // screen: the window redraws itself with the name just saved.
        if(state.preferences.app_name!==undefined)window.dispatchEvent(new CustomEvent('app-name-changed',{detail:{name:String(state.preferences.app_name||'')}}));
        if(state.preferences.app_logo!==undefined)window.dispatchEvent(new CustomEvent('app-logo-changed',{detail:{logo:String(state.preferences.app_logo||'')}}));
      });
      // The mark in the corner of the window: pick a picture, or remove it.
      const logoBox=root.querySelector('#app-logo-box'),logoRemove=root.querySelector('#app-logo-remove'),logoFile=root.querySelector('#app-logo-file');
      const paintLogo=()=>{
        logoBox.innerHTML=appLogoThumb(state.preferences.app_logo);
        logoRemove.hidden=!state.preferences.app_logo;
        window.dispatchEvent(new CustomEvent('app-logo-changed',{detail:{logo:String(state.preferences.app_logo||'')}}));
      };
      root.querySelector('#app-logo-choose').onclick=()=>logoFile.click();
      logoFile.onchange=async()=>{
        const file=logoFile.files&&logoFile.files[0];
        logoFile.value='';
        if(!file)return;
        await run(async()=>{
          const data=await readLogo(file);
          await saveSettings({app_logo:data});
          paintLogo();
        });
      };
      logoRemove.onclick=()=>run(async()=>{
        await saveSettings({app_logo:''});
        paintLogo();
      });
    }
    if(tab==='receipt'){
      const body=root.querySelector('#settings-body');
      const config=receiptConfig();
      let pending=null;
      const repaint=()=>{
        const next=receiptConfig();
        body.querySelectorAll('[data-template]').forEach(node=>{
          const active=node.dataset.template===next.template;
          node.classList.toggle('active',active);
          node.setAttribute('aria-checked',String(active));
        });
        body.querySelector('#receipt-preview').innerHTML=receiptPreview(next);
        const note=body.querySelector('.settings-preview .settings-role');
        if(note)note.innerHTML=`${e(t('receiptCopiesNote'))}: <strong>${next.copies}</strong> · ${e(next.paper)}`;
      };
      const save=async(patch)=>{
        try{
          await api('settings',patch);
          await refreshPreferences();
          repaint();
          toast(t('recordSaved'));
        }catch(error){toast(error.message);}
      };
      body.querySelectorAll('[data-template]').forEach(node=>node.onclick=()=>save({receipt_template:node.dataset.template}));
      body.querySelector('#receipt-paper').onchange=event=>save({receipt_paper:event.target.value});
      const logoBox=body.querySelector('#receipt-logo-box');
      const logoRemove=body.querySelector('#receipt-logo-remove');
      const logoFile=body.querySelector('#receipt-logo-file');
      const paintLogo=()=>{
        logoBox.innerHTML=logoThumb(state.preferences.receipt_logo);
        logoRemove.hidden=!state.preferences.receipt_logo;
      };
      body.querySelector('#receipt-logo-choose').onclick=()=>logoFile.click();
      logoFile.onchange=()=>run(async()=>{
        const file=logoFile.files&&logoFile.files[0];
        logoFile.value='';
        if(!file)return;
        const data=await readLogo(file);
        await save({receipt_logo:data});
        paintLogo();
      });
      logoRemove.onclick=()=>run(async()=>{
        await save({receipt_logo:''});
        paintLogo();
      });
      const footer=body.querySelector('#receipt-footer');
      footer.onchange=()=>save({receipt_footer:footer.value});
      const copies=body.querySelector('#receipt-copies');
      copies.onchange=()=>{
        const value=Math.min(5,Math.max(1,Number(copies.value)||config.copies));
        copies.value=String(value);
        save({receipt_copies:value});
      };
      return;
    }
    if(tab==='appearance'){
      const body=root.querySelector('#settings-body');
      const paintSelection=()=>{
        body.querySelectorAll('[data-theme-choice]').forEach(node=>{
          const active=node.dataset.themeChoice===currentTheme();
          node.classList.toggle('active',active);
          node.setAttribute('aria-checked',String(active));
        });
        body.querySelectorAll('[data-language-choice]').forEach(node=>{
          const active=node.dataset.languageChoice===(state.preferences.language||'en');
          node.classList.toggle('active',active);
          node.setAttribute('aria-checked',String(active));
        });
      };
      // The theme applies to the window immediately, then saves; the language
      // re-translates the shell through the same path the top bar uses.
      body.querySelectorAll('[data-theme-choice]').forEach(node=>node.onclick=()=>run(async()=>{
        await api('preference',{theme:node.dataset.themeChoice});
        await refreshPreferences();
        paintSelection();
        renderTheme();
        toast(t('recordSaved'));
      }));
      body.querySelectorAll('[data-language-choice]').forEach(node=>node.onclick=()=>run(async()=>{
        await api('preference',{language:node.dataset.languageChoice});
        await refreshPreferences();
        setLanguage(state.preferences.language);
        translatePage(document);
        paintSelection();
        await paint();
        toast(t('recordSaved'));
      }));
      return;
    }
    if(tab==='notifications'){
      const body=root.querySelector('#settings-body');
      const save=async(patch,formEl)=>{
        try{
          await api('settings',patch);
          await refreshPreferences();
          if(formEl)formEl.querySelector('.form-error').textContent='';
          toast(t('recordSaved'));
        }catch(error){
          if(formEl)formEl.querySelector('.form-error').textContent=error.message;
          else toast(error.message,'error');
        }
      };
      body.querySelectorAll('[data-alert]').forEach(node=>node.onchange=async()=>{
        const key=node.dataset.alert;
        if(key==='notify_desktop'&&node.checked){
          const permission=await requestDesktopPermission();
          const badge=body.querySelector('.permission-badge');
          if(badge){badge.dataset.permission=permission;badge.textContent=t({granted:'permissionGranted',denied:'permissionDenied',default:'permissionAsk',unsupported:'permissionUnsupported'}[permission]||'permissionAsk');}
          if(permission!=='granted'){
            node.checked=false;
            toast(t(permission==='denied'?'permissionDeniedHint':'permissionAskHint'),'error');
            return;
          }
          await save({notify_desktop:1});
          const shown=await notifyDesktop(t('notifyDesktop'),t('notifyDesktopTestBody'));
          if(!shown)toast(t('notificationBlockedByWindows'),'error');
          return;
        }
        await save({[key]:node.checked?1:0});
      });
      body.querySelector('#notify-test').onclick=()=>run(async()=>{
        const previous=state.preferences.notify_desktop;
        state.preferences.notify_desktop='1';
        const shown=await notifyDesktop(t('notifyDesktop'),t('notifyDesktopTestBody'));
        state.preferences.notify_desktop=previous;
        toast(shown?t('notificationSent'):t('notificationBlockedByWindows'),shown?'success':'error');
      });
      body.querySelector('#sound-preview').onclick=()=>{
        const previous=state.preferences.notify_sound;
        state.preferences.notify_sound='1';
        const played=playSaleSound();
        state.preferences.notify_sound=previous;
        if(!played)toast(t('soundUnavailable'),'error');
      };
      const thresholdForm=body.querySelector('.notifications-thresholds');
      thresholdForm.querySelector('#threshold-save').onclick=event=>{
        event.preventDefault();
        save({low_stock_days:thresholdForm.querySelector('[name=low_stock_days]').value},thresholdForm);
      };
      return;
    }
    if(tab==='users'){
      renderUsers(body.querySelector('#settings-users'));
      return;
    }
    if(tab==='data'){
      const saveBackupPref=async patch=>{await api('settings',patch);await refreshPreferences();return loadBackupInfo();};
      body.querySelectorAll('[data-alert]').forEach(node=>node.onchange=()=>run(async()=>{
        await saveBackupPref({[node.dataset.alert]:node.checked});
        await paint();
      }));
      body.querySelector('#backup-copies').onchange=event=>run(async()=>{
        const keep=Math.max(1,Math.min(365,Number(event.target.value)||14));
        event.target.value=keep;
        await saveBackupPref({backup_copies:keep});
        toast(t('success'));
      });
      body.querySelector('#backup-folder-change').onclick=()=>run(async()=>{
        const picked=await api('backupChooseFolder');
        if(picked.cancelled)return;
        await loadBackupInfo();
        toast(t('backupSavedTo')+': '+picked.folder);
        await paint();
      });
      body.querySelector('#backup-folder-open').onclick=()=>run(async()=>{await api('backupOpenFolder');});
      body.querySelector('#backup-now').onclick=()=>run(async()=>{
        const result=await api('backupNow');
        await loadBackupInfo();
        if(result.path)toast(t('backupSavedTo')+': '+result.path);
        await paint();
      });
      body.querySelector('#backup-refresh').onclick=()=>run(async()=>{
        await loadBackupInfo();
        await paint();
        toast(t('success'));
      });
      body.querySelector('#restore-now')?.addEventListener('click',()=>run(async()=>{
        if(await confirmAction(t('restore'),t('restoreConfirm'))){const result=await api('restore');if(!result.cancelled)toast(t('success'));}
      }));
      /* Each book can be removed on its own. The shell verifies the saved
         Getting back in question and answer, writes a full backup, and only then
         accepts the one-time ticket for the selected section. */
      loadBookCounts();
      const deleteBook = async (book, challenge) => {
        if(bookCounts && !Number(bookCounts[book]||0)){ toast(t('emptyNothing'),'error'); return; }
        const first = await api('emptyBooks',{book,...challenge});
        if(first?.step==='empty'){ toast(t('emptyNothing'),'error'); return; }
        if(first?.step!=='backup')return;
        if(!await confirmResetBackup(first.backup)) return;
        const result = await api('emptyBooks',{book,backup:first.backup});
        if(result?.step!=='done')return;
        const removed=Number(result.total)||0;
        toast(`${removed} ${t('records')}${result.preserved?` · ${t('deleteBookPreserved')}`:''}`);
        bookCounts = null;
        await loadBackupInfo();
        await paint();
      };
      body.querySelector('#empty-books')?.addEventListener('click',()=>run(async()=>{
        if(bookCounts && !Object.values(bookCounts).some(n=>Number(n)>0)){ toast(t('emptyNothing'),'error'); return; }
        if(!await askReset()) return;
        const challenge=await askDeleteChallenge();
        if(!challenge)return;
        await deleteBook('all',challenge);
      }));
      body.querySelectorAll('[data-empty-book]').forEach(buttonEl=>buttonEl.addEventListener('click',()=>run(async()=>{
        const challenge=await askDeleteChallenge();
        if(!challenge)return;
        await deleteBook(buttonEl.dataset.emptyBook,challenge);
      })));
      body.querySelector('#export-db')?.addEventListener('click',()=>run(async()=>{
        const result=await api('exportDatabase');
        if(result.cancelled)return;
        toast(t('exportDbSaved')+': '+result.path);
      }));
    }
  };

  const bindSettingsForm=(selector,after)=>{
    const formEl=root.querySelector(selector);
    formEl.onsubmit=async event=>{
      event.preventDefault();
      const data=Object.fromEntries(new FormData(formEl));
      try{
        await saveSettings(data);
        formEl.querySelector('.form-error').textContent='';
        after?.();
      }catch(error){formEl.querySelector('.form-error').textContent=error.message;}
    };
  };

  const paint=async()=>{
    clearClock();
    if(tab==='receipt')await refreshPreferences();
    if(tab==='data')await loadBackupInfo();
    root.querySelectorAll('[data-tab]').forEach(node=>{const active=node.dataset.tab===tab;node.classList.toggle('active',active);node.setAttribute('aria-selected',String(active));});
    const body=root.querySelector('#settings-body');
    if(tab==='users'){
      body.innerHTML=`<section class="card settings-card">
        <header class="settings-card-head">${icon('users',18)}<div><h2>${e(t('users'))}</h2><p>${e(t('usersHint'))}</p></div></header>
        <div id="settings-users"></div>
      </section>`;
    }else if(tab==='data'){
      body.innerHTML=paintData();
    }else if(tab==='license'){
      body.innerHTML=paintLicense();
      // The number and the email can be copied with one click, so they can be
      // pasted into a message instead of being typed from the screen.
      body.querySelectorAll('.developer-copy').forEach(copy=>{
        copy.addEventListener('click',async()=>{
          const text=copy.dataset.copy||'';
          try{ await navigator.clipboard.writeText(text); toast(t('copied')+': '+text); }
          catch{ toast(text); }
        });
      });
      // The setup writes the key; the app only reads it back to show the date.
      const paintCountdown=info=>{
        const box=body.querySelector('#licence-countdown');
        if(!box) return;
        const state=countdown(info,new Date());
        const text=countdownText(state,t);
        if(state.state==='none'){ box.hidden=true; return; }
        box.hidden=false;
        box.dataset.state=state.state;
        // Amber once the last three days are running: the same warning colour a
        // low-stock row uses.
        box.classList.toggle('is-soon',state.state==='running'&&(state.days!==undefined?state.days<=3:state.minutes<=30));
        body.querySelector('#licence-count').textContent=text.value;
        body.querySelector('#licence-count-label').textContent=text.label||'';
        body.querySelector('#licence-count-hint').textContent=text.hint||'';
        // The bar is the share of the licence still to run: a 10-Day key starts
        // full and empties day by day, so the same number is also a picture.
        const bar=body.querySelector('#licence-count-bar');
        if(bar){
          const share=state.state==='lifetime'?1:(state.state==='expired'?0:(state.days!==undefined?Math.min(1,state.days/(state.total||state.days||1)):Math.min(1,state.minutes/1440)));
          bar.style.width=`${Math.round(share*100)}%`;
        }
        return state;
      };
      const readLicence=()=>api('licence').then(info=>{
        const until=body.querySelector('#license-until'), status=body.querySelector('#license-status'), keyRow=body.querySelector('#license-key');
        if(!until||!status||!info||!info.found) return;
        // The key this computer holds, so support can match it to the licence
        // record without opening any file.
        if(keyRow) keyRow.textContent=info.key||'—';
        if(!info.days){ status.textContent=t('licenseLifetime'); until.textContent='—'; paintCountdown(info); return; }
        // A licence measured in minutes (the 10 Minutes plan) ends at a time,
        // so the card shows the clock too instead of only the date.
        const withTime=info.minutes!==null&&info.minutes!==undefined&&info.expiresAt;
        until.textContent=withTime?info.expiresAt.replace('T',' ').replace(/\.000Z$/,' UTC').replace(/Z$/,' UTC'):(info.expiresOn||'—');
        if(info.expired){ status.textContent=t('expired'); paintCountdown(info); return; }
        status.textContent=withTime?`${info.minutesLeft} ${t('minutesLeft')}`:`${info.daysLeft} ${t('daysLeft')}`;
        paintCountdown(info);
      }).catch(()=>{});
      readLicence();
      // A licence that ends at a time counts down while the tab is open; a
      // whole-day one changes at midnight, so checking once a minute is enough
      // for both and costs nothing.
      clearClock();
      clock=setInterval(()=>{ if(!document.body.contains(body)){clearClock();return;} readLicence(); },60000);
    }else if(tab==='profile'){
      body.innerHTML=paintProfile();
    }else if(tab==='pharmacy'){
      body.innerHTML=paintPharmacy();
    }else if(tab==='receipt'){
      body.innerHTML=paintReceipt();
    }else if(tab==='notifications'){
      body.innerHTML=paintNotifications();
    }else if(tab==='sidebar'){
      body.innerHTML=paintSidebar();
    }else{
      body.innerHTML=paintAppearance();
    }
    bind();
  };

  root.querySelectorAll('[data-tab]').forEach(node=>node.onclick=()=>{tab=node.dataset.tab;run(paint);});
  await run(paint);
  // Navigate away and the minute clock goes with the page.
  return ()=>clearClock();
}
