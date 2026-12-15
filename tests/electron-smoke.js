'use strict';
const {app,BrowserWindow,dialog}=require('electron');
// Native file dialogs would block an unattended test runner, so every dialog
// in this run answers immediately: save/open cancel, message boxes confirm.
dialog.showSaveDialog=async()=>({canceled:true,filePath:undefined});
dialog.showOpenDialog=async()=>({canceled:true,filePaths:[]});
dialog.showMessageBox=async()=>({response:1,checkboxChecked:false});
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const assert=require('node:assert/strict');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'pharmacy-electron-'));
app.setPath('userData',directory);
app.setPath('sessionData',path.join(directory,'session'));
const artifacts=path.join(__dirname,'..','artifacts');fs.mkdirSync(artifacts,{recursive:true});
// A licence exactly as the Windows setup writes it: a lifetime key plus the
// pharmacy name the customer typed into the wizard. The first-run screen must
// open with that name already in the field.
const setupkey=require('../TopInTech-LicenseGenerator/lib/setupkey');
const WIZARD_NAME='Kabul Care Pharmacy';
fs.writeFileSync(path.join(directory,'license.json'),JSON.stringify({version:1,key:setupkey.makeInstallKey('TIT1SMOKE.SERIAL', ''),days:0,pharmacy:WIZARD_NAME}));
require('../main');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(fn,label){let last;for(let i=0;i<100;i++){try{if(await fn())return;}catch(error){last=error.message;}await pause(100);}let body='';try{body=await BrowserWindow.getAllWindows()[0]?.webContents.executeJavaScript('document.body.innerText')}catch{}throw new Error('Timed out: '+label+'; '+last+'; '+body);}
app.whenReady().then(async()=>{
  let win;await until(async()=>{win=BrowserWindow.getAllWindows()[0];return win&&await win.webContents.executeJavaScript('!!window.pharmacy');},'preload');
  const run=code=>win.webContents.executeJavaScript(`(async()=>{${code}})()`);
  const errors=[];win.webContents.on('did-fail-load',(event,code,description,url)=>errors.push(url+' '+code+' '+description));win.webContents.on('console-message',event=>{const message=event.message||'';if(/TypeError|ReferenceError|SyntaxError|Failed to load module/.test(message))errors.push(message);});
  await until(()=>win.webContents.executeJavaScript("!!document.querySelector('#auth-form')"),'setup form');
  assert.equal(await run('return typeof window.require'), 'undefined');
  // The label follows src/scripts/version.js, so a build bump never leaves a
  // stale literal behind in the smoke test.
  const build=fs.readFileSync(path.join(__dirname,'..','src','scripts','version.js'),'utf8').match(/APP_BUILD='([^']+)'/)?.[1];
  assert.ok(build,'the app declares a build label');
  assert.ok(await run(`return document.body.innerText.includes('${build}')`),'visible build label '+build);
  // The name from the wizard is offered, so the customer does not type it twice.
  assert.equal(await run("return document.querySelector('[name=pharmacyName]').value"),WIZARD_NAME,'the setup form is prefilled with the wizard name');
  await run("document.querySelector('[name=pharmacyName]').value='Kabul Care Pharmacy';document.querySelector('[name=name]').value='Test Administrator';document.querySelector('[name=username]').value='admin';document.querySelector('[name=password]').value='SmokeTestPassword123!';(document.querySelector('[name=recoveryQuestion]')||{value:''}).value='My pet?';document.querySelector('[name=recoveryAnswer]').value='Mishi';document.querySelector('#auth-form').requestSubmit();return true;");
  await until(()=>win.webContents.executeJavaScript("!!document.querySelector('.app-shell')"),'shell');
  await run("const api=window.pharmacy.invoke;await api('save',{entity:'categories',record:{name:'Analgesics',active:1}});const m=await api('save',{entity:'medicines',record:{name:'Paracetamol 500mg',generic_name:'Acetaminophen',sku:'PAR-500',barcode:'PAR50001',unit:'tablet',price:10,cost:6,reorder_level:5,active:1}});const s=await api('save',{entity:'suppliers',record:{name:'Kabul Health Supplies',active:1}});await api('register',{action:'open',opening:1000});await api('purchase',{supplierId:s.id,invoiceNo:'PUR-1001',paymentMethod:'credit',items:[{medicineId:m.id,batchNo:'B-1001',expiry:'2030-12-31',quantity:100,cost:6,locationId:1}]});await api('expense',{category:'Rent',description:'Shop rent',amount:250,method:'cash',accountId:1});const soon=new Date(Date.now()+9*86400000).toISOString().slice(0,10);const low=await api('save',{entity:'medicines',record:{name:'Amoxicillin 250mg',sku:'AMO-250',unit:'capsule',price:15,cost:8,reorder_level:10,active:1}});await api('save',{entity:'medicines',record:{name:'Empty Shelf',sku:'EMP-000',unit:'tablet',price:3,cost:2,reorder_level:5,active:1}});await api('purchase',{supplierId:s.id,invoiceNo:'PUR-LOW',paymentMethod:'credit',items:[{medicineId:low.id,batchNo:'B-LOW',expiry:soon,quantity:4,cost:8,locationId:1}]});await api('sale',{items:[{medicineId:m.id,quantity:2}],paymentMethod:'cash',accountId:1});return true;");
  const pages=await run("return [...document.querySelectorAll('[data-page]')].map(x=>x.dataset.page)");
  assert.equal(pages.slice(0,6).join(','),'dashboard,pos,sales,returns,customers,customerpayments','overview group order, without the removed cash register');
  assert.equal(pages.slice(6,8).join(','),'medicines,inventory','medicines and inventory are separate modules');
  assert.equal(pages.slice(6,9).join(','),'medicines,inventory,pricelist','price list follows inventory');
  assert.equal(pages.slice(8,10).join(','),'pricelist,printlabels','print labels follows the price list');
  const groupLabels=await run("return [...document.querySelectorAll('.nav-group')].map(g=>g.textContent.trim())");
  assert.ok(groupLabels.includes('PURCHASING'),'purchasing is its own sidebar group');
  const purchasingPages=await run("const groups=[...document.querySelectorAll('.nav-group')];const heading=groups.find(g=>g.textContent.trim()==='PURCHASING');const items=[];let node=heading.nextElementSibling;while(node&&!node.classList.contains('nav-group')){if(node.dataset.page)items.push(node.dataset.page);node=node.nextElementSibling;}return items.join(',');");
  assert.equal(purchasingPages,'purchases,suppliers,supplierpayments','purchasing group holds purchases, suppliers and supplier payments');
  assert.equal(await run("const groups=[...document.querySelectorAll('.nav-group')].map(g=>g.textContent.trim());return groups.slice(1,5).join('|')"),'MANAGEMENT|PURCHASING|FINANCE|STAFF','finance follows purchasing and staff follows finance');
  assert.equal(await run("const items=[...document.querySelectorAll('[data-page]')].map(x=>x.dataset.page);return items.slice(0,10).join(',')"),'dashboard,pos,sales,returns,customers,customerpayments,medicines,inventory,pricelist,printlabels','print labels closes the medicines group');
  assert.equal(await run("const items=[...document.querySelectorAll('[data-page]')].map(x=>x.dataset.page);return items.slice(10,13).join(',')"),'purchases,suppliers,supplierpayments','purchasing comes right after print labels');
  assert.equal(await run("const items=[...document.querySelectorAll('[data-page]')].map(x=>x.dataset.page);return items.slice(13,16).join(',')"),'expenses,ledger,reports','finance holds expenses, ledger and reports');
  const financePages=await run("const groups=[...document.querySelectorAll('.nav-group')];const heading=groups.find(g=>g.textContent.trim()==='FINANCE');const items=[];let node=heading.nextElementSibling;while(node&&!node.classList.contains('nav-group')){if(node.dataset.page)items.push(node.dataset.page);node=node.nextElementSibling;}return items.join(',');");
  assert.equal(financePages,'expenses,ledger,reports','finance group order');
  assert.equal(await run("return [...document.querySelectorAll('.nav-group')].map(g=>g.textContent.trim()).includes('STOCK')"),false,'the stock group is removed from the sidebar');
  assert.equal(await run("return [...document.querySelectorAll('.nav-group')].map(g=>g.textContent.trim()).includes('OPERATIONS')"),false,'the operations group is removed from the sidebar');
  assert.equal(await run("return document.querySelectorAll('[data-page=finance],[data-page=banking],[data-page=register]').length"),0,'finance, banking and the removed cash register keep no sidebar item');
  assert.equal(await run("return document.querySelectorAll('[data-page=prescriptions],[data-page=stockcount],[data-page=locations],[data-page=transfers],[data-page=adjustments],[data-page=barcodes],[data-page=offers]').length"),0,'no stock page keeps a sidebar item');
  const staffPages=await run("const groups=[...document.querySelectorAll('.nav-group')];const heading=groups.find(g=>g.textContent.trim()==='STAFF');const items=[];let node=heading.nextElementSibling;while(node&&!node.classList.contains('nav-group')){if(node.dataset.page)items.push(node.dataset.page);node=node.nextElementSibling;}return items.join(',');");
  assert.equal(staffPages,'employees,salaries,advances','staff group holds employees, salaries and advances');
  assert.equal(await run("const items=[...document.querySelectorAll('[data-page]')].map(x=>x.dataset.page);return items.slice(16,19).join(',')"),'employees,salaries,advances','staff holds employees, salaries and advances right after the finance group');
  assert.equal(await run("const items=[...document.querySelectorAll('[data-page]')].map(x=>x.dataset.page);return items.slice(19).join(',')"),'audit,settings','administration holds only audit and settings');
  assert.equal(await run("return document.querySelectorAll('[data-page=backup]').length"),0,'backup keeps no sidebar item');
  await run("window.dispatchEvent(new CustomEvent('navigate',{detail:'backup'}));return true;");
  await until(()=>run("return !document.querySelector('.loading-state')&&document.querySelector('#page-content').innerText.length>20"),'backup page');
  assert.ok(await run("return document.querySelector('#page-content').innerText.includes('Backup')"),'the backup page stays routable');
  await run("window.dispatchEvent(new CustomEvent('navigate',{detail:'dashboard'}));return true;");
  await until(()=>run("return !!document.querySelector('.stat-grid,.insight-grid')"),'dashboard back');
  assert.equal(await run("return document.querySelectorAll('[data-page=categories],[data-page=patients],[data-page=manufacturers],[data-page=users]').length"),0,'categories, patients, manufacturers and users keep no sidebar item');
  assert.equal(await run("const groups=[...document.querySelectorAll('.nav-group')].map(g=>g.textContent.trim());return groups.slice(4,8).join('|')"),'STAFF|ADMINISTRATION','finance is directly above the staff group and operations is gone');
  for(const key of ['employees','salaries','advances','staffgroup']){
    assert.notEqual(await run(`return document.querySelector('[data-i18n=${key}]')?.textContent`),key,`${key} has a translated label`);
  }
  for(const key of ['printlabels','supplierpayments','purchasing']){
    assert.notEqual(await run(`return document.querySelector('[data-i18n=${key}]')?.textContent`),key,`${key} has a translated label`);
  }
  assert.ok(await run("const t=[...document.querySelectorAll('[data-page=supplierpayments] span')].map(s=>s.textContent).join('');return t==='Supplier Payments'"),'the supplier payments item is labelled');
  for(const page of pages){
    await run(`document.querySelector('[data-page="${page}"]').click();return true;`);await pause(180);
    await until(()=>run("return !document.querySelector('.loading-state')"),'page '+page);
    const text=await run("return document.querySelector('#page-content').innerText");
    assert.ok(!text.includes('Something went wrong'),page+': '+text);
    if(['dashboard','pos','inventory','reports'].includes(page)){const image=await win.webContents.capturePage();fs.writeFileSync(path.join(artifacts,`electron-${page}.png`),image.toPNG());}
  }
  // Settings rebuild: eight tabs, two profile cards, working profile and password forms.
  await run("document.querySelector('[data-page=settings]').click();return true;");
  await until(()=>run("return !!document.querySelector('.settings-tabs')"),'settings page');
  assert.equal(await run("return document.querySelectorAll('.settings-tab').length"),8,'settings shows eight tabs');
  assert.equal(await run("return [...document.querySelectorAll('.settings-tab')].map(x=>x.dataset.tab).join(',')"),'profile,pharmacy,receipt,notifications,appearance,users,data,license','settings tab order');
  assert.equal(await run("return [...document.querySelectorAll('.settings-tab')].map(x=>x.textContent.trim()).join('|')"),'Profile|Pharmacy|Receipt|Notifications|Appearance|Users|Data|License','settings tab labels');
  assert.equal(await run("return document.querySelector('#page-content h1').textContent"),'Settings','settings heading');
  assert.ok(await run("return document.querySelector('.settings-heading p').textContent.includes('preferences')"),'settings hint sits under the heading');
  assert.equal(await run("return document.querySelectorAll('.settings-card').length"),3,'profile tab: your profile, change password, and the way back in');
  assert.equal(await run("return [...document.querySelectorAll('.settings-card h2')].map(x=>x.textContent).join('|')"),'Your Profile|Change Password|Getting back in','profile cards are titled');
  // The recovery question is set here, so a forgotten password can be reset.
  assert.equal(await run("return [...document.querySelectorAll('#recovery-form [name]')].map(x=>x.name).join(',')"),'recoveryQuestion,recoveryAnswer','recovery form fields');
  assert.equal(await run("return [...document.querySelectorAll('#profile-form [name]')].map(x=>x.name).join(',')"),'name,username','profile form fields');
  assert.equal(await run("return [...document.querySelectorAll('#password-form [name]')].map(x=>x.name).join(',')"),'currentPassword,newPassword,confirmPassword','password form fields');
  assert.ok(await run("return document.querySelector('.settings-role').textContent.includes('Admin')"),'profile shows the role');
  await run("const f=document.querySelector('#profile-form');f.querySelector('[name=name]').value='Renamed Administrator';f.requestSubmit();return true;");
  await until(()=>run("return document.querySelector('.profile strong')?.textContent==='Renamed Administrator'"),'profile save');
  await run("const f=document.querySelector('#profile-form');f.querySelector('[name=name]').value='Test Administrator';f.requestSubmit();return true;");
  await until(()=>run("return document.querySelector('.profile strong')?.textContent==='Test Administrator'"),'profile restore');
  await run("const f=document.querySelector('#password-form');f.querySelector('[name=currentPassword]').value='SmokeTestPassword123!';f.querySelector('[name=newPassword]').value='AnotherPassword123';f.querySelector('[name=confirmPassword]').value='MismatchPassword123';f.requestSubmit();return true;");
  await until(()=>run("return document.querySelector('#password-form .form-error').textContent.length>0"),'password mismatch message');
  assert.ok(await run("return /do not match/i.test(document.querySelector('#password-form .form-error').textContent)"),'mismatched passwords are rejected');
  for(const [tabKey,needle] of [['pharmacy','Pharmacy details'],['receipt','Receipt Template'],['notifications','Alerts & Notifications'],['appearance','Theme'],['users','Users'],['data','Automatic local backups'],['license','Registered to']]){
    await run(`document.querySelector('[data-tab=${tabKey}]').click();return true;`);
    await pause(200);
    const tabText=await run("return document.querySelector('#settings-body').innerText");
    assert.ok(tabText.toLowerCase().includes(needle.toLowerCase()),tabKey+' tab renders '+needle+': '+tabText.slice(0,160));
  }
  // Data tab: emptying the books, with a live count of each, sits under the backups.
  await run("document.querySelector('[data-tab=data]').click();return true;");
  await pause(260);
  assert.ok(await run("return !!document.querySelector('#empty-books')"),'the reset button is on the Data tab');
  assert.equal(await run("return document.querySelectorAll('[id^=book-count-]').length"),6,'each book shows its own count, history included');
  await until(()=>run("return !/Checking/.test(document.querySelector('#book-count-medicines').textContent)"),'book counts fill in');
  // The client copy: the button is on the Data tab, next to the backups.
  assert.ok(await run("return !!document.querySelector('#export-db')"),'the database export button is on the Data tab');
  // License tab: the app reads the key the setup wrote and shows when it ends.
  await run("document.querySelector('[data-tab=license]').click();return true;");
  await pause(220);
  assert.equal(await run("return document.querySelectorAll('.license-grid > div').length"),8,'the license card lists eight rows, expiry and key included');
  assert.ok(await run("return document.querySelector('#license-until').textContent.length>0"),'the licence expiry row is filled');
  // The key this computer holds is shown, so "which key is used" is answerable
  // from inside the app. A smoke run has no setup licence, so it stays "—".
  assert.ok(await run("return document.querySelector('#license-key').textContent.length>0"),'the install-key row is filled');
  // The countdown sits under the key: this smoke run holds a licence for life,
  // so it says so instead of counting, but the block must be there and filled.
  assert.ok(await run("return !!document.querySelector('#licence-countdown')"),'the licence countdown block exists');
  assert.equal(await run("return document.querySelector('#licence-countdown').hidden"),false,'the countdown is visible');
  assert.ok(await run("return document.querySelector('#licence-count').textContent.trim().length>0"),'the countdown has a number');
  assert.ok(await run("return document.querySelector('#licence-count-hint').textContent.trim().length>0"),'the countdown has its sentence');
  // The bar is a share of the licence still to run, so it is never empty while
  // the licence is alive.
  assert.ok(await run("return parseFloat(document.querySelector('#licence-count-bar').style.width||'0')>0"),'the countdown bar is filled');
  // Appearance tab: three theme cards and three language rows.
  await run("document.querySelector('[data-tab=appearance]').click();return true;");
  await pause(220);
  assert.equal(await run("return document.querySelectorAll('.theme-card').length"),3,'three theme cards');
  assert.equal(await run("return [...document.querySelectorAll('.theme-card strong')].map(x=>x.textContent.trim()).join('|')"),'Light|Dark|System','theme names');
  assert.ok(await run("return document.querySelector('[data-theme-choice=light]').classList.contains('active')"),'light is selected');
  assert.equal(await run("return document.querySelectorAll('.language-row').length"),3,'three language rows');
  assert.equal(await run("return [...document.querySelectorAll('.language-row .language-native')].map(x=>x.textContent.trim()).join('|')"),'English|پښتو|دری','language rows show native names');
  assert.equal(await run("return [...document.querySelectorAll('.language-row .language-english')].map(x=>x.textContent.trim()).join('|')"),'English|Pashto|Dari','language rows show English names');
  assert.ok(await run("return document.querySelector('[data-language-choice=en]').classList.contains('active')"),'English is selected');
  await run("document.querySelector('[data-theme-choice=dark]').click();return true;");
  await until(()=>run("return document.documentElement.dataset.theme==='dark'"),'dark theme applies');
  await until(()=>run("return document.querySelector('[data-theme-choice=dark]').classList.contains('active')"),'dark card selected');
  await run("document.querySelector('[data-theme-choice=system]').click();return true;");
  await until(()=>run("const api=window.pharmacy.invoke;return api('preferences').then(p=>p.theme==='system')"),'system theme stored');
  await run("document.querySelector('[data-language-choice=ps]').click();return true;");
  await until(()=>run("return document.documentElement.lang==='ps'&&document.documentElement.dir==='rtl'"),'Pashto applies right to left');
  await until(()=>run("const api=window.pharmacy.invoke;return api('preferences').then(p=>p.language==='ps')"),'language stored');
  await run("document.querySelector('[data-language-choice=en]').click();return true;");
  await until(()=>run("return document.documentElement.lang==='en'"),'English restores');
  await run("const api=window.pharmacy.invoke;await api('preference',{theme:'light'});return true;");
  await until(()=>run("return document.documentElement.dataset.theme==='light'"),'light restores');
  // Data tab: the automatic backup card, with real copies written to disk.
  await run("document.querySelector('[data-tab=data]').click();return true;");
  await pause(320);
  assert.ok(await run("return !!document.querySelector('.data-card')"),'automatic backup card renders');
  assert.equal(await run("return document.querySelectorAll('.data-card .data-row .switch').length"),2,'two backup switches');
  assert.equal(await run("return [...document.querySelectorAll('.data-card .data-copy strong')].map(x=>x.textContent.trim()).join('|')"),'Enable automatic backups|Backup on app close','backup switch labels');
  assert.ok(await run("return document.querySelector('#backup-folder').value.includes('PharmaCare-Backups')"),'default backup folder is shown');
  assert.equal(await run("return document.querySelector('#backup-copies').value"),'14','default copies to keep');
  assert.equal(await run("return document.querySelector('[data-alert=auto_backup]').checked"),true,'automatic backups start on');
  assert.equal(await run("return document.querySelector('[data-alert=backup_on_close]').checked"),true,'backup on close starts on');
  const smokeFolder = path.join(directory, 'smoke-backups');
  await run(`const api=window.pharmacy.invoke;await api('settings',{backup_folder:${JSON.stringify(smokeFolder)}});return true;`);
  await run("document.querySelector('#backup-refresh').click();return true;");
  await until(()=>run(`return document.querySelector('#backup-folder').value===${JSON.stringify(smokeFolder)}`),'chosen backup folder shows');
  const beforeCount = await run("const api=window.pharmacy.invoke;const s=await api('backupStatus');return s.count");
  await run("document.querySelector('#backup-now').click();return true;");
  await until(async()=>{const count=await run("const api=window.pharmacy.invoke;const s=await api('backupStatus');return s.count");return count===beforeCount+1;},'backup now writes one copy');
  await until(()=>run("return document.querySelector('.backup-last').innerText.includes('Last backup')"),'last backup line shows the new copy');
  await run("const api=window.pharmacy.invoke;await api('settings',{backup_copies:7});return true;");
  await run("document.querySelector('#backup-refresh').click();return true;");
  await until(()=>run("return document.querySelector('#backup-copies').value==='7'"),'copies to keep reloads from the database');
  assert.equal(fs.readdirSync(smokeFolder).filter(name=>name.endsWith('.sqlite')).length,1,'exactly one copy on disk');
  await run("const api=window.pharmacy.invoke;await api('settings',{auto_backup:0,backup_copies:14});return true;");
  await run("document.querySelector('#backup-refresh').click();return true;");
  await until(()=>run("return document.querySelector('[data-alert=auto_backup]').checked===false"),'switching automatic backups off is stored');
  await run("const api=window.pharmacy.invoke;await api('settings',{auto_backup:1});return true;");
  assert.ok(await run("return !!document.querySelector('#restore-now')"),'restore stays available for an administrator');
  // Notifications tab: one switch row per alert, saving on the spot.
  await run("document.querySelector('[data-tab=notifications]').click();return true;");
  await pause(220);
  assert.equal(await run("return document.querySelectorAll('.alert-row').length"),6,'six alert rows');
  assert.equal(await run("return [...document.querySelectorAll('.alert-row strong')].map(x=>x.textContent.trim().split(' ')[0]).join('|')"),'Low|Out-of-stock|Expiry|Daily|Play|Desktop','alert row order');
  assert.equal(await run("return document.querySelectorAll('.alert-row .switch input').length"),6,'every row has a switch');
  assert.ok(await run("return document.querySelector('#page-content').innerText.includes('Control which alerts appear inside the app.')"),'notifications hint');
  assert.ok(await run("return document.querySelector('[data-alert=notify_low_stock]').checked"),'low stock alerts start on');
  assert.ok(await run("return !document.querySelector('[data-alert=notify_daily_summary]').checked"),'daily summary starts off');
  await run("const box=document.querySelector('[data-alert=notify_daily_summary]');box.checked=true;box.dispatchEvent(new Event('change'));return true;");
  await until(()=>run("const api=window.pharmacy.invoke;return api('preferences').then(p=>p.notify_daily_summary==='1')"),'daily summary saved');
  await run("const box=document.querySelector('[data-alert=notify_sound]');box.checked=true;box.dispatchEvent(new Event('change'));return true;");
  await until(()=>run("const api=window.pharmacy.invoke;return api('preferences').then(p=>p.notify_sound==='1')"),'sound saved');
  assert.ok(await run("return !!document.querySelector('#sound-preview')"),'sound row has a test button');
  assert.ok(await run("return document.querySelector('.permission-badge').textContent.length>0"),'desktop permission badge');
  assert.equal(await run("return document.querySelector('.permission-badge').dataset.permission"),'granted','desktop notifications report granted through the main process');
  await run("const box=document.querySelector('[data-alert=notify_desktop]');box.checked=true;box.dispatchEvent(new Event('change'));return true;");
  await until(()=>run("const api=window.pharmacy.invoke;return api('preferences').then(p=>p.notify_desktop==='1')"),'desktop notifications switch on');
  assert.ok(await run("return document.querySelector('[data-alert=notify_desktop]').checked"),'desktop switch stays on');
  const support=await run("const api=window.pharmacy.invoke;return api('notificationSupport')");
  assert.equal(typeof support.supported,'boolean','desktop notification support is reported');
  const sent=await run("const api=window.pharmacy.invoke;return api('notify',{title:'Smoke test',body:'Desktop notifications work'})");
  assert.equal(typeof sent.shown,'boolean','desktop notification call is answered');
  assert.ok(await run("return !!document.querySelector('#notify-test')"),'desktop row has a test button');
  const threshold=await run("const f=document.querySelector('.notifications-thresholds');f.querySelector('[name=low_stock_days]').value='30';document.querySelector('#threshold-save').click();return true;");
  await until(()=>run("const api=window.pharmacy.invoke;return api('preferences').then(p=>p.low_stock_days==='30')"),'threshold saved');
  assert.ok(await run("return document.querySelector('[data-alert=notify_low_stock]').checked"),'switches survive repaint');
  await run("const api=window.pharmacy.invoke;await api('settings',{notify_daily_summary:0,notify_sound:0,low_stock_days:90});return true;");
  // Receipt tab: template picker, paper/copies and the live preview.
  await run("document.querySelector('[data-tab=receipt]').click();return true;");
  await pause(200);
  assert.equal(await run("return document.querySelectorAll('.template-card').length"),3,'three receipt templates');
  assert.equal(await run("return [...document.querySelectorAll('.template-card strong')].map(x=>x.textContent.trim()).join('|')"),'Classic|Compact|Boxed','receipt template names');
  assert.equal(await run("return document.querySelector('.template-card.active').dataset.template"),'classic','classic is the default template');
  assert.ok(await run("return document.querySelector('#receipt-preview').innerText.includes('Grand Total')"),'preview shows the grand total');
  assert.ok(await run("return document.querySelector('.receipt-sheet .rwords').textContent.includes('Only')"),'preview prints the amount in words');
  assert.ok(await run("return document.querySelector('.receipt-sheet .rprinted').textContent.includes('Printed By')"),'preview prints who printed the bill');
  for(const label of ['#:','Name:','Date:','Time:','Dr:','Item:'])assert.ok(await run(`return document.querySelector('.receipt-sheet').innerText.includes(${JSON.stringify(label)})`),'preview meta '+label);
  assert.equal(await run("return [...document.querySelectorAll('.receipt-sheet .rtable th')].map(x=>x.textContent.trim()).join('|')"),'Description|Qty|Price|Total','bill columns');
  assert.ok(await run("const text=document.querySelector('.receipt-sheet').innerText;return text.includes('39.00 AFN')&&!text.includes('AFN 39.00')"),'preview totals put the currency after the amount, like the paper bill');
  assert.ok(await run("return document.querySelector('.receipt-sheet').classList.contains('t-classic')"),'preview follows the chosen template');
  assert.equal(await run("return document.querySelector('#receipt-paper').value"),'80mm','default paper size');
  assert.equal(await run("return document.querySelector('#receipt-copies').value"),'1','default copy count');
  await run("document.querySelector('[data-template=boxed]').click();return true;");
  await until(()=>run("return document.querySelector('.receipt-sheet')?.classList.contains('t-boxed')"),'boxed preview');
  await run("const paper=document.querySelector('#receipt-paper');paper.value='58mm';paper.dispatchEvent(new Event('change'));return true;");
  await until(()=>run("return document.querySelector('.receipt-sheet')?.classList.contains('p-58mm')"),'paper preview');
  await run("const copies=document.querySelector('#receipt-copies');copies.value='3';copies.dispatchEvent(new Event('change'));return true;");
  await until(()=>run("return document.querySelector('.settings-preview .settings-role')?.textContent.includes('3')"),'copies note');
  const saved=await run("const api=window.pharmacy.invoke;const p=await api('preferences');return [p.receipt_template,p.receipt_paper,p.receipt_copies].join(',');");
  assert.equal(saved,'boxed,58mm,3','receipt layout is stored');
  await run("const api=window.pharmacy.invoke;await api('settings',{receipt_template:'classic',receipt_paper:'80mm',receipt_copies:1});return true;");
  await run("document.querySelector('[data-tab=receipt]').click();return true;");
  await pause(200);
  assert.ok(await run("return document.querySelector('.receipt-sheet').classList.contains('t-classic')"),'receipt resets to classic');
  await run("document.querySelector('[data-tab=profile]').click();return true;");
  await pause(200);
  // Regression: submit the actual Purchase form, not only the camelCase IPC API.
  await run("const {refreshOptions}=await import('../components/ui.js');await refreshOptions();return true;");
  await run("document.querySelector('[data-page=purchases]').click();return true;");
  await until(()=>run("return !!document.querySelector('#new-purchase')"),'purchase page');
  await run("document.querySelector('#new-purchase').click();return true;");
  await until(()=>run("return !!document.querySelector('#pf-lines .pf-line')"),'purchase form');
  await run(`
    const modal=document.querySelector('#modal-root');
    const supplier=[...modal.querySelector('[name=supplier_id]').options].find(o=>o.textContent==='Kabul Health Supplies');
    const medicine=[...modal.querySelector('[name=medicine_id]').options].find(o=>o.textContent==='Paracetamol 500mg');
    if(!supplier||!medicine)throw new Error('Purchase options missing');
    modal.querySelector('[name=supplier_id]').value=supplier.value;
    modal.querySelector('[name=invoice_no]').value='PUR-UI-CREDIT';
    modal.querySelector('[name=medicine_id]').value=medicine.value;
    modal.querySelector('[name=location_id]').value='1';
    modal.querySelector('[name=batch_no]').value='B-UI-CREDIT';
    modal.querySelector('[name=expiry]').value='2030-12-31';
    modal.querySelector('[name=qty]').value='5';
    modal.querySelector('[name=cost]').value='6';
    modal.querySelector('[name=price]').value='10';
    modal.querySelector('[name=method]').value='credit';
    modal.querySelector('[name=method]').dispatchEvent(new Event('change'));
    modal.querySelector('form').requestSubmit();return true;`);
  // A refused save leaves the dialog open with a sentence in it: say that
  // instead of waiting a hundred times for a closed dialog.
  await until(()=>run("const modal=document.querySelector('#modal-root .modal');const error=modal?.querySelector('.form-error')?.textContent||'';if(error)throw new Error('form refused: '+error);return !modal && document.querySelector('#purchase-rows').innerText.includes('PUR-UI-CREDIT');"),'credit purchase saved through form');
  const creditPurchase=await run("const rows=await window.pharmacy.invoke('documents',{type:'purchases'});return rows.find(r=>r.invoice_no==='PUR-UI-CREDIT');");
  assert.ok(creditPurchase&&creditPurchase.supplier_id>0);assert.equal(creditPurchase.total,30);assert.equal(creditPurchase.paid,0);
  await run("document.querySelector('#new-purchase').click();return true;");
  await until(()=>run("return !!document.querySelector('#pf-lines .pf-line')"),'cash purchase form');
  await run(`
    const modal=document.querySelector('#modal-root');
    const supplier=[...modal.querySelector('[name=supplier_id]').options].find(o=>o.textContent==='Kabul Health Supplies');
    const medicine=[...modal.querySelector('[name=medicine_id]').options].find(o=>o.textContent==='Paracetamol 500mg');
    modal.querySelector('[name=supplier_id]').value=supplier.value;
    modal.querySelector('[name=invoice_no]').value='PUR-UI-CASH';
    modal.querySelector('[name=medicine_id]').value=medicine.value;
    modal.querySelector('[name=location_id]').value='1';
    modal.querySelector('[name=batch_no]').value='B-UI-CASH';
    modal.querySelector('[name=expiry]').value='2030-12-31';
    modal.querySelector('[name=qty]').value='2';
    modal.querySelector('[name=cost]').value='6';
    modal.querySelector('[name=price]').value='10';
    modal.querySelector('[name=method]').value='cash';
    modal.querySelector('[name=method]').dispatchEvent(new Event('change'));
    if(modal.querySelector('[name=account_id]').value!=='1')throw new Error('Cash account was not selected');
    modal.querySelector('form').requestSubmit();return true;`);
  await until(()=>run("const modal=document.querySelector('#modal-root .modal');const error=modal?.querySelector('.form-error')?.textContent||'';if(error)throw new Error('form refused: '+error);return !modal && document.querySelector('#purchase-rows').innerText.includes('PUR-UI-CASH');"),'cash purchase saved through form');
  const cashPurchase=await run("const rows=await window.pharmacy.invoke('documents',{type:'purchases'});return rows.find(r=>r.invoice_no==='PUR-UI-CASH');");
  assert.ok(cashPurchase);assert.equal(cashPurchase.total,12);assert.equal(cashPurchase.paid,12);assert.equal(cashPurchase.payment_method,'cash');
  await run("document.querySelector('#new-purchase').click();return true;");
  await until(()=>run("return !!document.querySelector('#pf-lines .pf-line')"),'bank purchase form');
  await run(`
    const modal=document.querySelector('#modal-root');
    const supplier=[...modal.querySelector('[name=supplier_id]').options].find(o=>o.textContent==='Kabul Health Supplies');
    const medicine=[...modal.querySelector('[name=medicine_id]').options].find(o=>o.textContent==='Paracetamol 500mg');
    modal.querySelector('[name=supplier_id]').value=supplier.value;
    modal.querySelector('[name=invoice_no]').value='PUR-UI-BANK';
    modal.querySelector('[name=medicine_id]').value=medicine.value;
    modal.querySelector('[name=location_id]').value='1';
    modal.querySelector('[name=batch_no]').value='B-UI-BANK';
    modal.querySelector('[name=expiry]').value='2030-12-31';
    modal.querySelector('[name=qty]').value='1';
    modal.querySelector('[name=cost]').value='6';
    modal.querySelector('[name=price]').value='10';
    modal.querySelector('[name=method]').value='bank';
    modal.querySelector('[name=method]').dispatchEvent(new Event('change'));
    if(modal.querySelector('[name=account_id]').value!=='2')throw new Error('Bank account was not selected');
    modal.querySelector('form').requestSubmit();return true;`);
  await until(()=>run("const modal=document.querySelector('#modal-root .modal');const error=modal?.querySelector('.form-error')?.textContent||'';if(error)throw new Error('form refused: '+error);return !modal && document.querySelector('#purchase-rows').innerText.includes('PUR-UI-BANK');"),'bank purchase saved through form');
  const bankPurchase=await run("const rows=await window.pharmacy.invoke('documents',{type:'purchases'});return rows.find(r=>r.invoice_no==='PUR-UI-BANK');");
  assert.ok(bankPurchase);assert.equal(bankPurchase.total,6);assert.equal(bankPurchase.paid,6);assert.equal(bankPurchase.payment_method,'bank');
  const purchaseShot=await win.webContents.capturePage();fs.writeFileSync(path.join(artifacts,'electron-purchase-form.png'),purchaseShot.toPNG());
  // The barcode generator keeps working even though the stock group left the sidebar.
  await run("window.dispatchEvent(new CustomEvent('navigate',{detail:'barcodes'}));return true;");
  await until(()=>run("return !!document.querySelector('#generate-barcode')"),'barcode generator icon');
  await run("document.querySelector('#generate-barcode').click();return true;");
  await until(()=>run("return /^MED-/.test(document.querySelector('[name=barcode]').value) && !!document.querySelector('#barcode-preview svg') && !document.querySelector('#print').disabled"),'automatic barcode preview');
  const barcodeShot=await win.webContents.capturePage();fs.writeFileSync(path.join(artifacts,'electron-barcode-generator.png'),barcodeShot.toPNG());
  // The expiry quick filters on the Medicines page: the chips exist, carry a
  // count, and one click narrows the table to those rows.
  await run("window.dispatchEvent(new CustomEvent('navigate',{detail:'medicines'}));return true;");
  await until(()=>run("return !!document.querySelector('.medicines-expiry [data-expiry=expiring]')"),'expiry filter chips');
  assert.equal(await run("return document.querySelectorAll('.medicines-expiry .expiry-chip').length"),2,'two expiry chips');
  await run("document.querySelector('[data-expiry=expiring]').click();return true;");
  await pause(200);
  assert.equal(await run("return document.querySelector('[data-expiry=expiring]').getAttribute('aria-pressed')"),'true','the chip shows it is on');
  assert.ok(await run("return document.querySelector('#medicine-count').innerText.includes('showing') || document.querySelector('#medicine-count').innerText.toLowerCase().includes('showing')"),'the footer says the list is filtered');
  await run("document.querySelector('[data-expiry=expiring]').click();return true;");
  await pause(200);
  assert.equal(await run("return document.querySelector('[data-expiry=expiring]').getAttribute('aria-pressed')"),'false','and off again');
  await run("document.querySelector('[data-page=pos]').click();return true;");
  await until(()=>run("return !!document.querySelector('#product-search')"),'POS search');
  assert.ok(await run("return document.body.innerText.includes('Cart is empty')"),'empty cart message');
  await run("const input=document.querySelector('#product-search');input.value='Paracetamol';input.dispatchEvent(new Event('input'));return true;");
  await until(()=>run("return !!document.querySelector('#pos-results [data-product]')"),'POS search results');
  await run("document.querySelector('#pos-results [data-product]').click();return true;");
  assert.equal(await run("return document.querySelectorAll('.cart-item').length"),1,'one cart line');
  assert.equal(await run("return document.querySelector('#cart-count').textContent"),'1','cart badge counts the line');
  // Half a piece: the + in the row moves by 0.5, and the typed field takes a
  // quantity such as 1.5. The owner asked for exactly this ("nema palta").
  await run("document.querySelector('.cart-item [data-plus]').click();return true;");
  assert.equal(await run("return document.querySelector('.cart-item .quantity-input').value"),'1.5','the + adds half a piece');
  assert.equal(await run("return document.querySelector('#cart-count').textContent"),'1.5','the badge counts 1.5');
  await run("const q=document.querySelector('.cart-item .quantity-input');q.value='2';q.dispatchEvent(new Event('change'));return true;");
  assert.equal(await run("return document.querySelector('#cart-count').textContent"),'2','a typed quantity is taken');
  await run("const q=document.querySelector('.cart-item .quantity-input');q.value='1.5';q.dispatchEvent(new Event('change'));return true;");
  assert.equal(await run("return document.querySelector('#cart-count').textContent"),'1.5','and half a piece can be typed too');
  assert.ok(await run("return /^AFN/.test(document.querySelector('#pos-subtotal').innerText.trim())"),'subtotal shows the currency');
  assert.equal(await run("return document.querySelector('#checkout').disabled"),false,'complete sale unlocks with a line');
  // A walk-in with a short payment is refused by the main process, then the full amount goes through.
  await run("const paid=document.querySelector('#pos-paid');paid.value='1';paid.dispatchEvent(new Event('input'));document.querySelector('#checkout').click();return true;");
  await pause(400);
  assert.ok(await run("return document.querySelector('#toasts').innerText.includes('Walk-in')"),'walk-in short payment is blocked');
  assert.equal(await run("return document.querySelectorAll('.cart-item').length"),1,'the cart survives a refused payment');
  const salesBefore=await run("const rows=await window.pharmacy.invoke('documents',{type:'sales'});return rows.length");
  await run("const input=document.querySelector('#pos-paid');input.value=document.querySelector('#pos-total').innerText.replace(/[^0-9.]/g,'');input.dispatchEvent(new Event('input'));document.querySelector('#checkout').click();return true;");
  await until(()=>run("return document.querySelectorAll('.cart-item').length===0"),'sale completes from the POS screen');
  await until(async()=>{const rows=await run("const rows=await window.pharmacy.invoke('documents',{type:'sales'});return rows.length");return rows===salesBefore+1;},'the sale is stored');
  const {renderPDF}=require('../database/pdf');
  const pdf=await renderPDF('printBarcode',{value:'PAR50001',svg:require('../database/barcode').code128('PAR50001')},{pharmacy_name:'Kabul Care Pharmacy'});
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');fs.writeFileSync(path.join(artifacts,'electron-barcode.pdf'),pdf);
  // Dashboard boxes: the four money boxes in one row, then the four warning
  // boxes, no record rows inside, and a click opens the module.
  await run("document.querySelector('[data-page=dashboard]').click();return true;");
  await until(()=>run("return document.querySelectorAll('.insight-card').length===4 && document.querySelectorAll('.dashboard-stat').length===4"),'four dashboard boxes');
  const statLabels=await run("return [...document.querySelectorAll('.dashboard-stat')].map(x=>x.dataset.go).join(',')");
  assert.equal(statLabels,'sales,reports,reports,inventory','four money boxes: Today, This Month, Profit, Inventory');
  assert.equal(await run("return [...document.querySelectorAll('.dashboard-stat .stat-value')].some(x=>x.textContent.includes('Estimated')) "),false,'a box is a figure, not a sentence');
  assert.equal(await run("return document.querySelectorAll('.insight-list, .insight-row, .insight-empty').length"),0,'dashboard boxes must not list records');
  const boxLabels=await run("return [...document.querySelectorAll('.insight-card')].map(x=>x.dataset.go).join(',')");
  assert.equal(boxLabels,'finance,inventory,reports,sales','the four warning boxes still open their pages');
  await run("document.querySelector('.insight-card[data-go=sales]').click();return true;");
  await until(()=>run("return !!document.querySelector('.sales-table') && document.querySelectorAll('[data-page=\"sales\"]').length>=0"),'sales page from dashboard box');
  await run("document.querySelector('[data-page=dashboard]').click();return true;");
  await until(()=>run("return document.querySelectorAll('.insight-card').length===4"),'dashboard again');
  await run("document.querySelector('.insight-card[data-go=reports]').click();return true;");
  await until(()=>run("return document.querySelectorAll('[data-tab]').length===9 && !!document.querySelector('#report-period')"),'reports page from dashboard box');
  // The Inventory Value box opens its own explanation instead of leaving the
  // dashboard: the figure is explained where it stands.
  await run("document.querySelector('[data-page=dashboard]').click();return true;");
  await until(()=>run("return document.querySelectorAll('.dashboard-stat').length===4"),'dashboard boxes again');
  await run("document.querySelector('.dashboard-stat[data-explain=inventory]').click();return true;");
  await until(()=>run("return !!document.querySelector('.iv-dialog')"),'inventory value explanation');
  assert.ok(await run("return /AFN/.test(document.querySelector('.iv-dialog').innerText)"),'the explanation shows the money');
  assert.equal(await run("return document.querySelectorAll('.iv-dialog .iv-steps li').length"),4,'four counted steps');
  assert.ok(await run("return document.querySelectorAll('.iv-dialog .iv-table').length>=1"),'the batches behind the figure are listed');
  await run("document.querySelector('.modal [data-close]')?.click();return true;");
  await until(()=>run("return !document.querySelector('.iv-dialog')"),'explanation closed');
  // Returns is its own sidebar module, separate from the sales history page.
  await run("document.querySelector('[data-page=returns]').click();return true;");
  await until(()=>run("return !!document.querySelector('#returns-rows') && !document.querySelector('.loading-state')"),'returns page from sidebar');
  await run("await window.pharmacy.invoke('return',{type:'sale',documentId:1,items:[{itemId:1,quantity:1,restock:1}],reason:'Smoke return',method:'cash'});return true;");
  await run("document.querySelector('[data-page=returns]').click();return true;");
  await until(()=>run("return document.querySelectorAll('#returns-rows tr[data-return]').length>0"),'returns reloaded with the new return');
  // Returns & Refunds layout: type buttons, then search + From + To + New return.
  assert.equal(await run("return [...document.querySelectorAll('.returns-table thead th')].map(x=>x.textContent.trim()).join('|')"),'Return #|Invoice|Date|Subtotal|Refund|Reason|Recorded by|Actions','returns columns');
  assert.ok(await run("return !!document.querySelector('#returns-search') && !!document.querySelector('#returns-from') && !!document.querySelector('#returns-to') && !!document.querySelector('#new-return')"),'returns toolbar renders');
  assert.ok(await run("return document.querySelector('#new-return').innerText.includes('New Sale Return')"),'new sale return button label');
  assert.ok(await run("return document.querySelector('#page-content').innerText.includes('Process customer and supplier returns with automatic stock adjustment.')"),'returns hint text');
  await run("const input=document.querySelector('#returns-search');input.value='Smoke return';input.dispatchEvent(new Event('input'));return true;");
  await until(()=>run("return document.querySelector('#returns-rows').innerText.includes('Smoke return')"),'return listed on the returns page');
  assert.ok(await run("return /^RET-\\d{4}$/.test(document.querySelector('#returns-rows tr[data-return] .mono').textContent.trim())"),'return numbers are shown');
  await run("const input=document.querySelector('#returns-search');input.value='';input.dispatchEvent(new Event('input'));return true;");
  await until(()=>run("return document.querySelectorAll('#returns-rows tr[data-return]').length>0"),'clearing the search restores the rows');
  // Sales are numbered 1001, 1002, ... so the returns page shows a four-digit
  // invoice number that belongs to the original sale.
  assert.ok(await run("return /\\b\\d{4,}\\b/.test(document.querySelector('#page-content').innerText)"),'returns page shows the original invoice number');
  // The picker behind New Sale Return lists invoices; a row opens the return detail.
  await run("document.querySelector('#new-return').click();return true;");
  await until(()=>run("return !!document.querySelector('#return-invoice-list .return-invoice')"),'invoice picker opens');
  await run("document.querySelector('#modal-root [data-close]').click();return true;");
  await until(()=>run("return !document.querySelector('#modal-root .modal')"),'invoice picker closed');
  await run("document.querySelector('#returns-rows tr[data-return]').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root .modal')"),'return detail from the returns page');
  await run("document.querySelector('#modal-root [data-close]').click();return true;");
  await until(()=>run("return !document.querySelector('#modal-root .modal')"),'return detail closed');
  // Customers page: the four money totals, search and the customer table.
  await run("document.querySelector('[data-page=customers]').click();return true;");
  await until(()=>run("return !!document.querySelector('#new-customer') && !!document.querySelector('#customer-rows')"),'customers page');
  assert.equal(await run("return document.querySelectorAll('.customer-stats .stat-value').length"),4,'four customer totals');
  for(const label of ['Total Paid','Total Credit Sales','Total Returned','Total Owed'])assert.ok(await run(`return document.querySelector('#page-content').innerText.includes('${label}')`),`${label} label`);
  // The count is filled in when the ledger arrives, so wait for it instead of
  // reading the empty placeholder right after the page markup appears.
  await until(()=>run("return /\\d+ customers/i.test(document.querySelector('#customer-count')?.textContent||'')"),'customer count next to the search');
  await run("await window.pharmacy.invoke('save',{entity:'customers',record:{name:'Email Customer',phone:'0700555666',email:'mail@example.com',opening_balance:0,credit_limit:0,active:1}});document.querySelector('#new-customer').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root form')"),'new customer form');
  assert.ok(await run("return !!document.querySelector('#modal-root [name=email]')"),'email field in the customer form');
  await run("document.querySelector('#modal-root [data-cancel]').click();return true;");
  await run("document.querySelector('#new-customer').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root [name=name]')"),'customer form again');
  await run(`const modal=document.querySelector('#modal-root');
    modal.querySelector('[name=name]').value='Form Customer';
    modal.querySelector('[name=phone]').value='0700777888';
    modal.querySelector('[name=email]').value='form@example.com';
    modal.querySelector('form').requestSubmit();return true;`);
  await until(()=>run("return !document.querySelector('#modal-root .modal') && document.querySelector('#customer-rows').innerText.includes('Form Customer')"),'customer saved from the form');
  assert.ok(await run("return document.querySelector('#customer-rows').innerText.includes('form@example.com')"),'email shown in the table');
  await run("document.querySelector('#customer-search').value='Form';document.querySelector('#customer-search').dispatchEvent(new Event('input'));return true;");
  await pause(250);
  assert.ok(await run("return document.querySelector('#customer-rows').innerText.includes('Form Customer')"),'search keeps the match');
  await run("document.querySelector('#customer-search').value='nothing-matches';document.querySelector('#customer-search').dispatchEvent(new Event('input'));return true;");
  await pause(250);
  assert.ok(!(await run("return document.querySelector('#customer-rows').innerText.includes('Form Customer')")),'search filters rows');
  await run("document.querySelector('#customer-search').value='';document.querySelector('#customer-search').dispatchEvent(new Event('input'));return true;");
  await pause(250);
  // A customer with an opening balance: the statement must show it as the first
  // ledger line, the running balance and the four totals for that one customer.
  const statementCustomer=await run("const created=await window.pharmacy.invoke('save',{entity:'customers',record:{name:'Statement Customer',phone:'0700999000',opening_balance:50,credit_limit:0,active:1}});return created.id");
  await run("document.querySelector('[data-page=customers]').click();return true;");
  await until(()=>run("return !!document.querySelector('[data-statement]')"),'statement buttons');
  await run(`document.querySelector('[data-statement="${statementCustomer}"]').click();return true;`);
  await until(()=>run("return !!document.querySelector('#modal-root .statement-table')"),'customer statement opens');
  assert.equal(await run("return document.querySelectorAll('#modal-root .statement-stats .stat-value').length"),4,'statement shows the four totals');
  assert.equal(await run("return document.querySelectorAll('#modal-root .statement-table tbody tr').length"),1,'the opening balance is the first ledger line');
  assert.ok(await run("return document.querySelector('#modal-root .statement-summary').innerText.includes('50.00')"),'the statement shows the opening balance');
  await run("document.querySelector('#modal-root [data-close]').click();return true;");
  await until(()=>run("return !document.querySelector('#modal-root .modal')"),'customer statement closed');
  // Medicines (catalogue) and Inventory (batches) are two different pages.
  await run("document.querySelector('[data-page=medicines]').click();return true;");
  await until(()=>run("return !!document.querySelector('#add-medicine') && !!document.querySelector('#medicine-rows')"),'medicines page');
  assert.equal(await run("return document.querySelectorAll('.medicines-table thead th').length"),9,'nine medicine columns');
  const headings=await run("return [...document.querySelectorAll('.medicines-table thead th')].map(t=>t.innerText.trim().toLowerCase()).join('|')");
  for(const heading of ['name','barcode','category','stock','purchase price','selling price','expiry','recorded by','actions'])assert.ok(headings.includes(heading),`column ${heading}`);
  assert.ok(await run("return !!document.querySelector('#category-filter') && document.querySelector('#category-filter').options.length>=1"),'category filter present');
  assert.ok(await run("return document.querySelector('#medicine-rows').innerText.includes('Paracetamol 500mg')"),'catalogue lists the medicine');
  assert.ok(await run("return document.querySelector('#medicine-rows').innerText.includes('PAR50001')"),'catalogue shows the barcode');
  assert.ok(await run("return document.querySelector('#medicine-rows').innerText.includes('2030-12-31')"),'catalogue shows the nearest expiry');
  assert.ok(await run("return document.querySelectorAll('#medicine-rows [data-edit]').length>=1"),'every row has an edit action');
  // The row follows the approved screen: pill mark, unit pill, three actions.
  assert.ok(await run("return !!document.querySelector('#medicine-rows .medicine-mark') && !!document.querySelector('#medicine-rows .table-sub')"),'rows carry the pill mark and the generic name');
  assert.ok(await run("return document.querySelectorAll('#medicine-rows tr:first-child .row-icon').length===4"),'four row actions: label, edit, correct the batch, archive');
  assert.equal(await run("return [...document.querySelectorAll('#medicine-rows tr:first-child .row-icon')].map(b=>b.dataset.label?'label':b.dataset.edit?'edit':b.dataset.batch?'batch':'archive').join(',')"),'label,edit,batch,archive','row action order');
  assert.ok(await run("return /^Showing all \\d+$/.test(document.querySelector('#medicine-count').textContent.trim())"),'the footer counts the catalogue');
  assert.ok(!(await run("return document.querySelector('#medicine-rows').innerText.includes('B-1001')")),'catalogue does not list batch numbers');
  await run("document.querySelector('#medicine-search').value='nothing-matches';document.querySelector('#medicine-search').dispatchEvent(new Event('input'));return true;");
  await pause(250);
  assert.ok(await run("return document.querySelector('#medicine-rows').innerText.toLowerCase().includes('no medicines match')"),'no-match state for the medicine search');
  await run("document.querySelector('#medicine-search').value='';document.querySelector('#medicine-search').dispatchEvent(new Event('input'));return true;");
  await pause(250);
  // New Medicine form: the reference layout, opening stock and Save & New.
  await run("document.querySelector('#add-medicine').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root form.medicine-form')"),'new medicine form');
  assert.ok(await run("return document.querySelector('#modal-root .modal').classList.contains('modal-medicine')"),'medicine modal uses its own width');
  for(const name of ['name','barcode','barcode_type','generic_name','brand','manufacturer_id','category_id','dosage_form','unit','reorder_level','reorder_qty']){
    assert.ok(await run(`return !!document.querySelector('#modal-root [name=${name}]')`),`form has ${name}`);
  }
  assert.ok(!(await run("return !!document.querySelector('#modal-root [name=cost]') || !!document.querySelector('#modal-root [name=price]')")),'prices live in opening stock for a new medicine');
  assert.ok(await run("return !!document.querySelector('#modal-root [data-generate-barcode]')"),'barcode icon beside the barcode field');
  assert.ok(await run("return !!document.querySelector('#modal-root .opening-stock')"),'opening stock section');
  const openingFields=await run("document.querySelector('#modal-root .opening-stock').open=true;return [...document.querySelectorAll('#modal-root .opening-grid .mf-field > span:first-child')].map(s=>s.textContent.trim().toLowerCase()).join('|')");
  assert.equal(openingFields,'quantity|expiry|purchase price|selling price','opening stock holds quantity, expiry and both prices');
  for(const name of ['opening_quantity','opening_expiry','opening_cost','opening_price']){
    assert.ok(await run(`return !!document.querySelector('#modal-root [name=${name}]')`),`opening stock has ${name}`);
  }
  const footer=await run("return [...document.querySelectorAll('#modal-root .medicine-form-footer .btn')].map(b=>b.innerText.trim()).join('|')");
  assert.equal(footer.split('|').length,3,'three footer buttons');
  assert.ok(footer.startsWith('Cancel|Save & New|'),'cancel, save and new, save order');
  await run("const f=document.querySelector('#modal-root form.medicine-form');f.querySelector('[name=name]').value='Form Medicine';f.querySelector('[name=generic_name]').value='Ibuprofen';f.querySelector('[name=brand]').value='GSK';f.querySelector('[name=dosage_form]').value='tablet';f.querySelector('[name=unit]').value='tablet';f.querySelector('[name=reorder_level]').value='20';f.querySelector('[name=reorder_qty]').value='100';f.querySelector('.opening-stock').open=true;f.querySelector('[name=opening_quantity]').value='25';f.querySelector('[name=opening_expiry]').value='2031-12-31';f.querySelector('[name=opening_cost]').value='5';f.querySelector('[name=opening_price]').value='9';return true;");
  await run("document.querySelector('#modal-root [data-save-new]').click();return true;");
  await pause(500);
  assert.equal(await run("return document.querySelector('#modal-root .form-error')?.textContent||''"),'','the form reports no error after saving');
  await until(()=>run("return document.querySelector('#medicine-rows').innerText.includes('Form Medicine')"),'saved medicine appears in the table');
  assert.ok(await run("return document.querySelector('#medicine-rows').innerText.includes('25')"),'opening stock shows as the medicine stock');
  assert.ok(await run("const row=[...document.querySelectorAll('#medicine-rows tr')].find(r=>r.innerText.includes('Form Medicine'));return row.innerText.includes('5.00')&&row.innerText.includes('9.00')"),'opening stock prices become the medicine purchase and selling price');
  assert.ok(await run("return !!document.querySelector('#modal-root [name=opening_quantity]') && document.querySelector('#modal-root [name=opening_quantity]').value===''"),'opening stock is cleared for the next medicine');
  assert.ok(await run("return !!document.querySelector('#modal-root form.medicine-form') && document.querySelector('#modal-root [name=name]').value===''"),'save and new clears the form and keeps it open');
  await run("document.querySelector('#modal-root [data-cancel]').click();return true;");
  await pause(200);
  assert.ok(!(await run("return !!document.querySelector('#modal-root form.medicine-form')")),'cancel closes the form');
  const rowsBeforeEdit=await run("return document.querySelectorAll('#medicine-rows tr').length");
  await run("const row=[...document.querySelectorAll('#medicine-rows tr')].find(r=>r.innerText.includes('Form Medicine'));row.querySelector('[data-edit]').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root form.medicine-form')"),'edit medicine form');
  assert.ok(await run("return !!document.querySelector('#modal-root [name=name]').value"),'edit form is prefilled');
  assert.ok(!(await run("return !!document.querySelector('#modal-root .opening-stock:not(.add-stock)')")),'opening stock is only offered for new medicines');
  assert.ok(await run("return !!document.querySelector('#modal-root [name=price]') && document.querySelector('#modal-root [name=price]').value!==''"),'editing keeps the selling price editable in the form');
  // The edit form also carries an Add stock section: a quantity with its expiry
  // turns into a new batch on top of the existing stock.
  assert.ok(await run("return !!document.querySelector('#modal-root .add-stock [name=add_quantity]') && !!document.querySelector('#modal-root .add-stock [name=add_expiry]')"),'edit form offers the stock input');
  assert.equal(await run("return document.querySelectorAll('#modal-root .add-stock .mf-field').length"),4,'stock section has quantity, expiry and both prices');
  const stockBeforeAdd=await run("const rows=await window.pharmacy.invoke('medicineBook');return Number(rows.rows.find(r=>r.name.startsWith('Form Medicine')).stock)");
  await run("const f=document.querySelector('#modal-root form.medicine-form');f.querySelector('[name=add_quantity]').value='12';f.querySelector('[name=add_expiry]').value='2033-06-30';f.querySelector('[name=add_cost]').value='4';f.querySelector('[name=add_price]').value='8';return true;");
  // Saving the edit must update that medicine, not insert a copy that collides on its barcode.
  await run("const f=document.querySelector('#modal-root form.medicine-form');f.querySelector('[name=name]').value='Form Medicine Edited';f.querySelector('[name=generic_name]').value='Ibuprofen 400';f.requestSubmit();return true;");
  await until(()=>run("return !document.querySelector('#modal-root .medicine-form')"),'edit form closes after saving');
  await until(()=>run("return document.querySelector('#medicine-rows').innerText.includes('Form Medicine Edited')"),'edited name shows in the catalogue');
  assert.ok(await run(`return document.querySelectorAll('#medicine-rows tr').length===${rowsBeforeEdit}`),'editing never adds a row');
  assert.ok(!(await run("return document.querySelector('#medicine-rows').innerText.includes('UNIQUE')")),'no unique-constraint error after editing');
  assert.ok(await run("const row=[...document.querySelectorAll('#medicine-rows tr')].find(r=>r.innerText.includes('Form Medicine Edited'));return row.innerText.includes('Ibuprofen 400')"),'the generic name follows the edit');
  const stockAfterAdd=await run("const rows=await window.pharmacy.invoke('medicineBook');return Number(rows.rows.find(r=>r.name.startsWith('Form Medicine')).stock)");
  assert.equal(stockAfterAdd,stockBeforeAdd+12,'the stock input adds the quantity to the medicine');
  assert.ok(await run("const rows=await window.pharmacy.invoke('medicineBook');const row=[...document.querySelectorAll('#medicine-rows tr')].find(r=>r.innerText.includes('Form Medicine Edited'));return Number(rows.rows.find(r=>r.name.startsWith('Form Medicine')).stock)==="+stockAfterAdd),'the catalogue shows the new stock');
  // A barcode that another medicine already uses is refused with a clear message.
  await run("const row=[...document.querySelectorAll('#medicine-rows tr')].find(r=>r.innerText.includes('Form Medicine Edited'));row.querySelector('[data-edit]').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root form.medicine-form')"),'edit form again');
  await run("const f=document.querySelector('#modal-root form.medicine-form');f.querySelector('[name=barcode]').value='PAR50001';f.requestSubmit();return true;");
  await until(()=>run("return document.querySelector('#modal-root .form-error').textContent.length>0"),'duplicate barcode is reported');
  assert.ok(await run("return /barcode is already used/i.test(document.querySelector('#modal-root .form-error').textContent)"),'the duplicate barcode message names the barcode');
  await run("document.querySelector('#modal-root [data-cancel]').click();return true;");
  await pause(150);
  // Removing a medicine hides it from the catalogue without touching history.
  const catalogueBefore=await run("return document.querySelectorAll('#medicine-rows tr').length");
  await run("document.querySelector('[data-page=medicines]').click();return true;");
  await until(()=>run("return !!document.querySelector('#medicine-rows [data-archive]')"),'medicines page again');
  await run("const row=[...document.querySelectorAll('#medicine-rows tr')].find(r=>r.innerText.includes('Form Medicine Edited'));row.querySelector('[data-archive]').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root #confirm-yes')"),'remove confirmation');
  await run("document.querySelector('#modal-root #confirm-yes').click();return true;");
  await until(()=>run("return ![...document.querySelectorAll('#medicine-rows tr')].some(r=>r.innerText.includes('Form Medicine Edited'))"),'removed medicine leaves the catalogue');
  assert.ok(await run(`return document.querySelectorAll('#medicine-rows tr').length===${catalogueBefore-1}`),'only that row is gone');
  await run("document.querySelector('[data-page=inventory]').click();return true;");
  await until(()=>run("return !!document.querySelector('#inventory-rows') && !!document.querySelector('#inventory-search')"),'inventory page');
  assert.ok(await run("return document.querySelector('#page-content h1').textContent==='Inventory'"),'page titled inventory');
  // The shelves' money is on this page too, with the same two figures the
  // dashboard boxes show, so the shopkeeper can check them against each other.
  assert.equal(await run("return document.querySelectorAll('.inventory-value-tile').length"),3,'three value tiles on the stock page');
  assert.ok(await run("return /AFN/.test(document.querySelector('.inventory-value')?.innerText||'')"),'the value is written with its currency');
  const stockHeadings=await run("return [...document.querySelectorAll('.inventory-table thead th')].map(t=>t.textContent.trim().toLowerCase()).join('|')");
  assert.equal(stockHeadings,'name|barcode|stock|expiry','inventory columns');
  assert.equal(await run("return document.querySelectorAll('.inventory-chip').length"),4,'four stock filters');
  assert.equal(await run("return [...document.querySelectorAll('.inventory-chip span')].map(s=>s.textContent.trim()).join('|')"),'All stock|Low Stock|Out of Stock|Expiring Soon','filter labels');
  assert.ok(await run("return document.querySelector('[data-filter=all]').classList.contains('active')"),'all stock is the default filter');
  const inventoryRow=await run("return [...document.querySelectorAll('#inventory-rows tr')].find(r=>r.textContent.includes('Paracetamol 500mg'))?.innerText||''");
  assert.match(inventoryRow,/PAR50001/,'inventory shows the barcode');
  assert.match(inventoryRow,/\d+ tablet/i,'inventory shows the quantity with its unit');
  assert.match(inventoryRow,/2030-12-31/,'inventory shows the nearest expiry');
  assert.ok(await run("return document.querySelector('#inventory-count').textContent.startsWith('Showing all')"),'showing all footer');
  await run("document.querySelector('[data-filter=out]').click();return true;");
  await pause(200);
  assert.ok(await run("return document.querySelector('[data-filter=out]').classList.contains('active')"),'out of stock chip becomes active');
  assert.ok(await run("return !document.querySelector('#inventory-rows').innerText.includes('Paracetamol 500mg')"),'out of stock hides medicines with stock');
  assert.ok(await run("return document.querySelector('#inventory-rows').innerText.includes('Empty Shelf')"),'out of stock keeps exhausted medicines');
  assert.match(await run("return document.querySelector('#inventory-rows').innerText"),/0 Tablet/i,'out of stock shows a zero quantity');
  await run("document.querySelector('[data-filter=low]').click();return true;");
  await pause(200);
  assert.ok(await run("return document.querySelector('#inventory-rows').innerText.includes('Amoxicillin 250mg')"),'low stock lists medicines under their reorder level');
  await run("document.querySelector('[data-filter=expiring]').click();return true;");
  await pause(200);
  assert.ok(await run("return document.querySelector('#inventory-rows').innerText.includes('Amoxicillin 250mg')"),'expiring soon lists the near-expiry batch');
  assert.ok(await run("return !document.querySelector('#inventory-rows').innerText.includes('Paracetamol 500mg')"),'expiring soon hides far-future stock');
  await run("document.querySelector('[data-filter=all]').click();return true;");
  await pause(200);
  await run("document.querySelector('#inventory-search').value='zzz-none';document.querySelector('#inventory-search').dispatchEvent(new Event('input'));return true;");
  await pause(250);
  assert.ok(await run("return document.querySelector('#inventory-rows').innerText.toLowerCase().includes('nothing in this view')"),'empty state for a search with no match');
  await run("const box=document.querySelector('#inventory-search');box.value='PAR50001';box.dispatchEvent(new Event('input'));box.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return true;");
  await pause(250);
  assert.ok(await run("return document.querySelector('#inventory-rows').innerText.includes('Paracetamol 500mg')"),'a scanned barcode finds its medicine');
  await run("document.querySelector('#inventory-search').value='';document.querySelector('#inventory-search').dispatchEvent(new Event('input'));return true;");
  await pause(250);
  // Print labels: filters, select-all, copies from stock and the print button.
  await run("document.querySelector('[data-page=printlabels]').click();return true;");
  await until(()=>run("return !!document.querySelector('#labels-rows') && !!document.querySelector('#print-labels')"),'print labels page');
  assert.ok(await run("return document.querySelector('#page-content h1').textContent==='Print Labels'"),'page titled print labels');
  assert.equal(await run("return document.querySelectorAll('.labels-table thead th').length"),7,'seven label columns');
  const labelHeadings=await run("return [...document.querySelectorAll('.labels-table thead th')].map(t=>t.textContent.trim().toLowerCase()).slice(1).join('|')");
  assert.equal(labelHeadings,'medicine|barcode|stock|selling price|expiry|copies','label column order');
  assert.equal(await run("return document.querySelectorAll('.labels-filter select').length"),3,'category, expiry and stock filters');
  assert.ok(await run("return document.querySelector('#labels-shown').textContent.endsWith('of')||/\d+ of/.test(document.querySelector('#labels-shown').textContent)"),'shown counter');
  assert.ok(await run("return document.querySelector('#print-labels').disabled"),'print is disabled until a label is chosen');
  assert.ok(await run("return document.querySelector('#labels-rows').innerText.includes('Paracetamol 500mg')"),'labels list the medicines');
  assert.match(await run("return document.querySelector('#labels-rows').innerText"),/PAR50001/,'labels show the barcode');
  assert.match(await run("return document.querySelector('#labels-rows').innerText"),/\d+ tablet/i,'labels show the stock badge');
  await run("document.querySelector('#copies-stock').click();return true;");
  await pause(200);
  const paracetamolStock=await run("const rows=await window.pharmacy.invoke('catalog',{search:'PAR-500'});return String(rows[0].stock)");
  assert.equal(await run("const row=[...document.querySelectorAll('#labels-rows tr')].find(r=>r.textContent.includes('Paracetamol 500mg'));return row.querySelector('.copies-input').value"),paracetamolStock,'copies from stock fills the current quantity');
  assert.ok(await run("return !document.querySelector('#print-labels').disabled"),'print is enabled once copies exist');
  assert.match(await run("return document.querySelector('#labels-total').textContent"),/\d+ labels/,'the bar counts the labels');
  const visibleCount=await run("return document.querySelectorAll('#labels-rows tr[data-row]').length");
  await run("document.querySelector('#select-all-visible').click();return true;");
  await pause(200);
  assert.equal(await run("return document.querySelectorAll('#labels-rows .labels-check.checked').length"),visibleCount,'select all ticks every visible row');
  assert.equal(await run("const row=[...document.querySelectorAll('#labels-rows tr')].find(r=>r.textContent.includes('Empty Shelf'));return row.querySelector('.copies-input').value"),'1','select all gives one copy to a row without stock');
  await run("document.querySelector('#select-all-visible').click();return true;");
  await pause(200);
  assert.equal(await run("return document.querySelectorAll('#labels-rows .labels-check.checked').length"),0,'select all toggles the visible rows off');
  await run("const box=document.querySelector('#labels-search');box.value='nothing-matches';box.dispatchEvent(new Event('input'));return true;");
  await pause(250);
  assert.ok(await run("return document.querySelector('#labels-rows').innerText.toLowerCase().includes('no medicines match')"),'empty state for a search with no match');
  await run("const box=document.querySelector('#labels-search');box.value='';box.dispatchEvent(new Event('input'));return true;");
  await pause(250);
  // The print channel opens a native save dialog, so the label sheet itself is
  // covered by the database tests instead of being invoked here.
  const sheet=await run("const r=await window.pharmacy.invoke('labelBook');return r.rows.length");
  assert.ok(sheet>=1,'the label book loads through the preload bridge');
  // Price list: name, stock, both prices, profit, a search box and the PDF export.
  await run("document.querySelector('[data-page=pricelist]').click();return true;");
  await until(()=>run("return !!document.querySelector('#price-rows') && !!document.querySelector('#price-search')"),'price list page');
  assert.ok(await run("return document.querySelector('#page-content').innerText.includes('Medicine Price List')"),'page titled medicine price list');
  assert.equal(await run("return document.querySelectorAll('.price-list-table thead th').length"),6,'six price list columns');
  const priceHeadings=await run("return [...document.querySelectorAll('.price-list-table thead th')].map(t=>t.textContent.trim().toLowerCase()).join('|')");
  assert.equal(priceHeadings,'name|stock|purchase price|selling price|profit|total profit','price list column order');
  const priceRow=await run("return [...document.querySelectorAll('#price-rows tr')].find(r=>r.textContent.includes('Paracetamol 500mg'))?.innerText||''");
  assert.match(priceRow,/\d+ tablet/i,"stock quantity with its unit");
  assert.ok(priceRow.includes('6.00')&&priceRow.includes('10.00'),'purchase and selling price');
  assert.ok(priceRow.includes('4.00'),'profit per unit');
  // Profit on the shelf is profit per unit × stock, and the table totals it.
  const profitOnShelf=await run("const r=await window.pharmacy.invoke('priceList');const m=r.rows.find(x=>x.name==='Paracetamol 500mg');return m.totalProfit.toFixed(2)");
  assert.equal(await run(`const r=await window.pharmacy.invoke('priceList');const m=r.rows.find(x=>x.name==='Paracetamol 500mg');return (m.profit*m.stock).toFixed(2)`),profitOnShelf,'total profit is the unit profit times the stock');
  assert.ok(priceRow.includes(profitOnShelf),'total profit for the row');
  // The table's last row is the grand total and must equal the summed rows.
  const totalsAgree=await run("const num=t=>Number(String(t).replace(/[^0-9.]/g,''))||0;const rows=[...document.querySelectorAll('#price-rows [data-total-profit]')].reduce((sum,c)=>sum+num(c.textContent),0);return String(Math.abs(num(document.querySelector('#price-total').textContent)-rows)<0.005)");
  assert.equal(totalsAgree,'true','the total profit row adds up every row');
  assert.ok(await run("return document.querySelector('#price-count').textContent.startsWith('Showing all')"),'showing all footer');
  assert.ok(await run("return !!document.querySelector('#export-price-list')"),'export PDF button');
  // The selling price shows a pencil only while its cell is hovered.
  assert.ok(await run("const row=[...document.querySelectorAll('#price-rows tr')].find(r=>r.textContent.includes('Paracetamol 500mg'));return !!row?.querySelector('.price-cell [data-edit-price]')"),'selling price has an edit icon');
  assert.equal(await run("const b=document.querySelector('.price-cell [data-edit-price]');return getComputedStyle(b).opacity"),'0','the edit icon is hidden until the cell is hovered');
  assert.ok((await run("return [...document.styleSheets].flatMap(sh=>{try{return [...sh.cssRules].map(r=>r.cssText)}catch{return []}}).join(' ')")).includes('.price-cell:hover .price-edit'),'hover reveals the icon');
  await run("const key=[...document.querySelectorAll('#price-rows tr')].find(r=>r.textContent.includes('Paracetamol 500mg'));key.querySelector('[data-edit-price]').click();return true;");
  await until(()=>run("return !!document.querySelector('#price-rows .price-input')"),'inline price editor');
  await run("const i=document.querySelector('#price-rows .price-input');i.value='12.5';i.dispatchEvent(new Event('input'));return true;");
  await run("document.querySelector('#price-rows [data-price-save]').click();return true;");
  await until(()=>run("return !document.querySelector('#price-rows .price-input')"),'editor closes after saving');
  await pause(400);
  const edited=await run("return [...document.querySelectorAll('#price-rows tr')].find(r=>r.textContent.includes('Paracetamol 500mg'))?.innerText||''");
  assert.ok(edited.includes('12.50'),'the new selling price is shown');
  assert.ok(edited.includes('6.50'),'profit follows the new selling price');
  const editedProfit=await run("const r=await window.pharmacy.invoke('priceList');const m=r.rows.find(x=>x.name==='Paracetamol 500mg');return m.totalProfit.toFixed(2)");
  assert.ok(edited.includes(editedProfit),'total profit follows the new selling price');
  assert.ok(edited.includes((12.5-6).toFixed(2)),'total profit is the new unit profit times the stock');
  assert.equal(await run("const r=await window.pharmacy.invoke('priceList');return r.rows.find(x=>x.name==='Paracetamol 500mg').price"),12.5,'the database stores the new price');
  await run("const key=[...document.querySelectorAll('#price-rows tr')].find(r=>r.textContent.includes('Paracetamol 500mg'));key.querySelector('[data-edit-price]').click();return true;");
  await until(()=>run("return !!document.querySelector('#price-rows .price-input')"),'inline price editor again');
  await run("const i=document.querySelector('#price-rows .price-input');i.value='99';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));return true;");
  await pause(250);
  assert.equal(await run("return document.querySelector('#price-rows')?.querySelector('.price-input')?1:0"),0,'escape closes the editor');
  assert.ok((await run("return [...document.querySelectorAll('#price-rows tr')].find(r=>r.textContent.includes('Paracetamol 500mg'))?.innerText||''")).includes('12.50'),'escape keeps the old price');
  // Put the original price back so later credit-sale totals stay predictable.
  await run("const r=await window.pharmacy.invoke('priceList');const m=r.rows.find(x=>x.name==='Paracetamol 500mg');await window.pharmacy.invoke('updatePrice',{id:m.id,price:10});return true;");

  await run("document.querySelector('#price-search').value='nothing-matches';document.querySelector('#price-search').dispatchEvent(new Event('input'));return true;");
  await pause(250);
  assert.ok(await run("return document.querySelector('#price-count').textContent.startsWith('Showing all 0')"),'search filters the price list');
  assert.ok(await run("return document.querySelector('#price-total').textContent.includes('0.00')"),'the total profit follows the search (no rows, no profit)');
  await run("document.querySelector('#price-search').value='';document.querySelector('#price-search').dispatchEvent(new Event('input'));return true;");
  await pause(250);
  // Customer payments page: a credit sale becomes a receivable, then the payment is recorded through the form.
  await run("const c=await window.pharmacy.invoke('save',{entity:'customers',record:{name:'Payment Customer',phone:'0700000000',opening_balance:0,credit_limit:0,active:1}});await window.pharmacy.invoke('sale',{customerId:c.id,items:[{medicineId:1,quantity:2}],paymentMethod:'credit'});return true;");
  await run("document.querySelector('[data-page=customerpayments]').click();return true;");
  await until(()=>run("return !!document.querySelector('#record-payment')"),'customer payments page');
  assert.ok(await run("return document.querySelector('#page-content').innerText.includes('Customer payments')"),'page titled customer payments');
  // Balances view: four totals, customer rows and the only-with-dues toggle.
  await until(()=>run("return document.querySelectorAll('.payment-stats .stat-value').length===4"),'four payment totals');
  assert.ok(await run("return document.querySelector('[data-view=balances]').classList.contains('active')"),'balances selected by default');
  await until(()=>run("return document.querySelector('#payment-body').innerText.includes('Payment Customer')"),'customer row in balances');
  assert.ok(await run("return document.querySelector('#payment-body').innerText.toLowerCase().includes('credit sales')"),'balances table header');
  await run("document.querySelector('#customer-search').value='Payment Customer';document.querySelector('#customer-search').dispatchEvent(new Event('input'));return true;");
  await pause(400);
  assert.ok(await run("return document.querySelector('#payment-body').innerText.includes('Payment Customer')"),'search keeps the matching customer');
  await run("document.querySelector('#customer-search').value='zzz-none';document.querySelector('#customer-search').dispatchEvent(new Event('input'));return true;");
  await pause(400);
  assert.ok(!(await run("return document.querySelector('#payment-body').innerText.includes('Payment Customer')")),'search filters customers out');
  await run("document.querySelector('#customer-search').value='';document.querySelector('#customer-search').dispatchEvent(new Event('input'));return true;");
  await pause(400);
  await run("const box=document.querySelector('#only-dues');box.checked=true;box.dispatchEvent(new Event('change'));return true;");
  await pause(300);
  assert.ok(await run("return document.querySelector('#payment-body').innerText.includes('Payment Customer')"),'only-with-dues keeps customers who owe money');
  await run("const box=document.querySelector('#only-dues');box.checked=false;box.dispatchEvent(new Event('change'));return true;");
  await pause(300);
  await run("document.querySelector('#record-payment').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root [name=party_id]')"),'payment form');
  await run(`const modal=document.querySelector('#modal-root');
    const option=[...modal.querySelector('[name=party_id]').options].find(o=>o.textContent==='Payment Customer');
    if(!option)throw new Error('customer option missing');
    modal.querySelector('[name=party_id]').value=option.value;
    modal.querySelector('[name=amount]').value='20';
    modal.querySelector('[name=method]').value='cash';
    modal.querySelector('[name=method]').dispatchEvent(new Event('change'));
    modal.querySelector('[name=reference]').value='SMOKE-PAY-1';
    modal.querySelector('form').requestSubmit();return true;`);
  await until(()=>run("return !document.querySelector('#modal-root .modal')"),'payment saved');
  assert.ok(await run("return document.querySelector('#payment-body').innerText.includes('Payment Customer')"),'balances refresh after the payment');
  await run("document.querySelector('[data-view=history]').click();return true;");
  await until(()=>run("return document.querySelector('#payment-body').innerText.includes('SMOKE-PAY-1')"),'payment listed in history');
  assert.ok(await run("return document.querySelector('[data-view=history]').classList.contains('active')"),'history selected');
  await run("document.querySelector('[data-view=balances]').click();return true;");
  await pause(300);
  await run("const box=document.querySelector('#only-dues');box.checked=true;box.dispatchEvent(new Event('change'));return true;");
  await pause(400);
  assert.ok(!(await run("return document.querySelector('#payment-body').innerText.includes('Payment Customer')")),'a settled customer is hidden by the dues filter');
  await run("const box=document.querySelector('#only-dues');box.checked=false;box.dispatchEvent(new Event('change'));return true;");
  await pause(200);
  // Purchasing: purchases, suppliers and supplier payments.
  await run(`await window.pharmacy.invoke('save',{entity:'suppliers',record:{name:'Genix Pharma',contact_person:'Shahid Ali',phone:'0799888777',opening_balance:0,active:1}});return true;`);
  await run("document.querySelector('[data-page=purchases]').click();return true;");
  await until(()=>run("return !!document.querySelector('#purchase-rows') && !!document.querySelector('#new-purchase')"),'purchases page');
  assert.ok(await run("return document.querySelector('#page-content h1').textContent==='Purchases'"),'page titled purchases');
  assert.equal(await run("return document.querySelectorAll('.purchase-table thead th').length"),7,'seven purchase columns');
  const purchaseHeadings=await run("return [...document.querySelectorAll('.purchase-table thead th')].map(t=>t.textContent.trim().toLowerCase()).join('|')");
  assert.equal(purchaseHeadings,'invoice #|supplier|date|total|balance due|recorded by|actions','purchase column order');
  const purchaseRow=await run("return [...document.querySelectorAll('#purchase-rows tr')].find(r=>r.textContent.includes('PUR-UI-CREDIT'))?.innerText||''");
  assert.ok(purchaseRow.includes('Kabul Health Supplies'),'purchases list the supplier');
  assert.ok(purchaseRow.includes('30.00'),'purchases show the total');
  assert.ok(purchaseRow.includes('Test Administrator'),'purchases show who recorded them');
  const beforePay=await run("return document.querySelectorAll('#purchase-rows tr').length");
  await run("const box=document.querySelector('#purchase-search');box.value='nothing-matches';box.dispatchEvent(new Event('input'));return true;");
  await pause(250);
  assert.ok(await run("return document.querySelector('#purchase-rows').innerText.toLowerCase().includes('no purchases')"),'empty search state');
  await run("const box=document.querySelector('#purchase-search');box.value='';box.dispatchEvent(new Event('input'));return true;");
  await pause(250);
  assert.equal(await run("return document.querySelectorAll('#purchase-rows tr').length"),beforePay,'clearing the search restores the rows');

  await run("document.querySelector('[data-page=suppliers]').click();return true;");
  await until(()=>run("return !!document.querySelector('#supplier-rows') && !!document.querySelector('#new-supplier')"),'suppliers page');
  assert.ok(await run("return document.querySelector('#page-content h1').textContent==='Suppliers'"),'page titled suppliers');
  const supplierHeadings=await run("return [...document.querySelectorAll('.supplier-table thead th')].map(t=>t.textContent.trim().toLowerCase()).join('|')");
  assert.equal(supplierHeadings,'supplier name|contact person|phone|purchases|total spent|last purchase|status|actions','supplier column order');
  const supplierRow=await run("return [...document.querySelectorAll('#supplier-rows tr')].find(r=>r.textContent.includes('Genix Pharma'))?.innerText||''");
  assert.ok(supplierRow.includes('Shahid Ali'),'suppliers show the contact person');
  assert.ok(supplierRow.includes('0799888777'),'suppliers show the phone');
  assert.ok(await run("return !!document.querySelector('#supplier-rows [data-payment]')"),'every supplier row offers a payment action');

  await run("document.querySelector('[data-page=supplierpayments]').click();return true;");
  await until(()=>run("return !!document.querySelector('#supplierpay-body') && !!document.querySelector('#record-supplier-payment')"),'supplier payments page');
  assert.ok(await run("return document.querySelector('#page-content').innerText.includes('Supplier Payments')"),'page titled supplier payments');
  await until(()=>run("return document.querySelectorAll('.supplierpay-stats .stat-value').length===4"),'four supplier payment totals');
  const supplierTotals=await run("return [...document.querySelectorAll('.supplierpay-stats .stat-value span')].map(v=>v.textContent).join('|')");
  assert.equal(supplierTotals.split('|').length,4,'four totals are filled in');
  assert.ok(await run("return document.querySelector('[data-view=balances]').classList.contains('active')"),'balances selected by default');
  assert.ok(await run("return document.querySelector('#supplierpay-body').innerText.includes('Kabul Health Supplies')"),'balances list the supplier');
  await run("document.querySelector('[data-view=history]').click();return true;");
  await until(()=>run("return document.querySelector('[data-view=history]').classList.contains('active')"),'history selected');
  assert.ok(await run("return !document.querySelector('#supplierpay-body').innerText.includes('Something went wrong')"),'history renders');
  await run("document.querySelector('[data-view=balances]').click();return true;");
  await pause(250);
  await run("document.querySelector('#record-supplier-payment').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root [name=party_id]')"),'supplier payment form');
  await run(`const modal=document.querySelector('#modal-root');
    const option=[...modal.querySelector('[name=party_id]').options].find(o=>o.textContent==='Kabul Health Supplies');
    if(!option)throw new Error('supplier option missing');
    modal.querySelector('[name=party_id]').value=option.value;
    modal.querySelector('[name=amount]').value='10';
    modal.querySelector('[name=method]').value='cash';
    modal.querySelector('[name=method]').dispatchEvent(new Event('change'));
    modal.querySelector('[name=reference]').value='SMOKE-SUP-1';
    modal.querySelector('form').requestSubmit();return true;`);
  await until(()=>run("return !document.querySelector('#modal-root .modal')"),'supplier payment saved');
  await pause(300);
  await run("document.querySelector('[data-view=history]').click();return true;");
  await until(()=>run("return document.querySelector('#supplierpay-body').innerText.includes('SMOKE-SUP-1')"),'supplier payment listed in history');
  await run("document.querySelector('[data-view=balances]').click();return true;");
  await pause(250);
  // The sales page holds only the sales history, with no returns table.
  // The returns page offers both lists behind two buttons.
  await run("document.querySelector('[data-page=returns]').click();return true;");
  await until(()=>run("return document.querySelectorAll('[data-kind]').length===2"),'two return type buttons');
  assert.equal(await run("return [...document.querySelectorAll('[data-kind]')].map(b=>b.dataset.kind).join(',')"),'sale,purchase');
  assert.ok(await run("return document.querySelector('[data-kind=sale]').classList.contains('active')"),'sales returns shown by default');
  await run("document.querySelector('[data-kind=purchase]').click();return true;");
  await pause(250);
  assert.ok(await run("return document.querySelector('[data-kind=purchase]').classList.contains('active')"),'purchase returns selected');
  assert.ok(!(await run("return document.querySelector('#page-content').innerText")).includes('Something went wrong'),'purchase returns list renders');
  assert.ok(await run("return document.querySelector('#new-return').innerText.includes('New Purchase Return')"),'the new-return button follows the selected list');
  assert.equal(await run("return [...document.querySelectorAll('.returns-table thead th')].map(x=>x.textContent.trim()).join('|')"),'Return #|Invoice|Supplier Name|Date|Subtotal|Credit|Recorded by|Actions','purchase return columns');
  assert.ok(await run("return document.querySelector('#returns-search').placeholder.startsWith('Search by return #, invoice # or supplier')"),'purchase search mentions the supplier');
  assert.ok(await run("return document.querySelector('#returns-empty').innerText.toLowerCase().includes('purchase')"),'empty state names the purchase list');
  assert.ok(await run("return document.querySelector('#returns-empty').innerText.includes('Process a return from a purchase to see it here.')"),'purchase empty hint mentions a purchase');
  await run("document.querySelector('[data-kind=sale]').click();return true;");
  await pause(250);
  assert.equal(await run("return [...document.querySelectorAll('.returns-table thead th')].map(x=>x.textContent.trim()).join('|')"),'Return #|Invoice|Date|Subtotal|Refund|Reason|Recorded by|Actions','sale return columns come back');
  assert.ok(await run("return document.querySelector('#new-return').innerText.includes('New Sale Return')"),'the button follows the list again');
  await run("document.querySelector('[data-page=sales]').click();return true;");
  await until(()=>run("return !!document.querySelector('.sales-table')"),'sales history table');
  // Sales history layout: search and period on one row, count and total under
  // them, and the nine columns of the design.
  assert.equal(await run("return [...document.querySelectorAll('.sales-table thead th')].map(x=>x.textContent.trim()).join('|')"),'Invoice #|Date|Subtotal|Discount|Total|Paid|Balance|Recorded by|Actions','sales history columns');
  assert.ok(await run("return !!document.querySelector('#sales-search') && !!document.querySelector('#sales-period')"),'sales filters render');
  assert.equal(await run("return document.querySelector('#sales-period').value"),'30','last 30 days by default');
  assert.ok(await run("return document.querySelectorAll('#sales-rows tr[data-sale]').length>0"),'completed sales are listed');
  assert.equal(await run("return document.querySelector('#sales-count').textContent"),String(await run("return document.querySelectorAll('#sales-rows tr[data-sale]').length")),'the count matches the rows');
  assert.ok(await run("return document.querySelector('#sales-sum').textContent!=='0.00'"),'the total follows the rows');
  const allSalesRows=await run("return document.querySelectorAll('#sales-rows tr[data-sale]').length");
  await run("const input=document.querySelector('#sales-search');input.value='INV-0000-nothing';input.dispatchEvent(new Event('input'));return true;");
  await until(()=>run("return document.querySelectorAll('#sales-rows tr[data-sale]').length===0"),'search filters the table');
  assert.ok(await run("return !document.querySelector('#sales-empty').hidden && document.querySelector('#sales-empty').innerText.length>0"),'empty state shows for no matches');
  assert.equal(await run("return document.querySelector('#sales-count').textContent"),'0','the count follows the filter');
  await run("const input=document.querySelector('#sales-search');input.value='';input.dispatchEvent(new Event('input'));return true;");
  await until(()=>run(`return document.querySelectorAll('#sales-rows tr[data-sale]').length===${allSalesRows}`),'clearing the search restores the rows');
  // A row opens the invoice preview.
  await run("document.querySelector('#sales-rows tr[data-sale]').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root .modal')"),'row opens the invoice');
  await run("document.querySelector('#modal-root [data-close]').click();return true;");
  await until(()=>run("return !document.querySelector('#modal-root .modal')"),'invoice closed');
  assert.equal(await run("return document.querySelectorAll('#returns-rows, #new-return').length"),0,'sales page must not contain the returns list');
  assert.ok(await run("return document.querySelector('#page-content').innerText.includes('Sales history')"),'sales page titled as sales history');
  // Finance: Expenses totals and filters, the Ledger statement and the Reports KPIs.
  await run("document.querySelector('[data-page=expenses]').click();return true;");
  await until(()=>run("return !!document.querySelector('#expense-rows') && !!document.querySelector('#new-expense')"),'expenses page');
  assert.equal(await run("return document.querySelectorAll('.expense-stats .stat-value').length"),3,'three expense totals');
  assert.ok(await run("return document.querySelector('#expense-rows').innerText.includes('Shop rent')"),'expense listed');
  assert.equal(await run("return document.querySelectorAll('#expense-rows tr').length"),1,'one expense row');
  assert.ok(await run("return document.querySelector('#expense-category').options.length===2"),'expense category filter is populated');
  await run("document.querySelector('#expense-search').value='nothing-matches';document.querySelector('#expense-search').dispatchEvent(new Event('input'));return true;");
  await pause(250);
  assert.ok(await run("return document.querySelector('#expense-rows').innerText.toLowerCase().includes('no expenses match')"),'no-match state for the expense search');
  await run("document.querySelector('#expense-search').value='';document.querySelector('#expense-search').dispatchEvent(new Event('input'));return true;");
  await pause(250);
  await run("document.querySelector('[data-page=ledger]').click();return true;");
  await until(()=>run("return !!document.querySelector('#ledger-panel .ledger-line') && !!document.querySelector('#ledger-from')"),'ledger statement');
  assert.ok(await run("return document.querySelector('#ledger-panel').innerText.includes('Net Revenue')"),'net revenue line');
  assert.ok(await run("return document.querySelector('#ledger-panel').innerText.includes('Net Profit')"),'net profit line');
  assert.equal(await run("return document.querySelectorAll('.ledger-side .ledger-card').length"),4,'four cash movement cards');
  assert.ok(await run("return document.querySelector('.ledger-side').innerText.toLowerCase().includes('cash in') && document.querySelector('.ledger-side').innerText.toLowerCase().includes('total purchases')"),'cash movement labels');
  await run("document.querySelector('[data-view=transactions]').click();return true;");
  await pause(300);
  assert.ok(await run("return document.querySelector('#ledger-panel').innerText.toLowerCase().includes('transactions')"),'transaction tab painted');
  await run("document.querySelector('[data-view=statement]').click();return true;");
  await pause(200);
  await run("document.querySelector('#ledger-export').click();return true;");
  assert.ok(await run("return !document.querySelector('#ledger-menu').hidden"),'export menu opens');
  await run("document.querySelector('[data-export=csv]').click();return true;");
  assert.ok(await run("return document.querySelector('#ledger-menu').hidden"),'export menu closes after choosing CSV');
  await run("document.querySelector('[data-page=reports]').click();return true;");
  await until(()=>run("return document.querySelectorAll('.kpi-card').length===8"),'eight report KPIs');
  assert.ok(await run("return !!document.querySelector('.report-chart svg')"),'revenue and profit trend chart renders');
  assert.ok(await run("return document.querySelector('#page-content').innerText.toLowerCase().includes('net profit')"),'net profit KPI label');
  await run("document.querySelector('#report-period').value='7';document.querySelector('#report-period').dispatchEvent(new Event('change'));return true;");
  await pause(400);
  assert.equal(await run("return document.querySelectorAll('.kpi-card').length"),8,'KPIs survive a period change');
  // Every report tab has its own filter row, KPI boxes and table.
  await run("document.querySelector('[data-tab=sales]').click();return true;");
  await until(()=>run("return !!document.querySelector('.report-filter') && !!document.querySelector('.report-table-card')"),'sales report tab');
  assert.equal(await run("return document.querySelectorAll('.report-filter [data-filter]').length"),3,'sales tab has cashier, customer and status filters');
  assert.equal(await run("return [...document.querySelectorAll('.report-filter [data-filter]')].map(s=>s.dataset.filter).join(',')"),'cashier,customer,status');
  assert.equal(await run("return document.querySelectorAll('.report-kpis .kpi-card, .kpi-card.plain').length"),4,'sales tab shows four KPI boxes');
  assert.ok(await run("const t=document.querySelector('#page-content').innerText.toLowerCase();return t.includes('revenue') && t.includes('discount') && t.includes('sale returns')"),'sales KPI labels');
  assert.ok(await run("return [...document.querySelectorAll('.kpi-card.plain .kpi-label')].map(x=>x.textContent.trim()).join('|')==='Revenue|Discount|Sale Returns|Orders'"),'sales KPI order matches the reference');
  assert.ok(await run("return !!document.querySelector('.report-table tbody tr')"),'sales table lists the smoke invoices');
  const salesRows=await run("return document.querySelectorAll('.report-table tbody tr').length");
  assert.ok(salesRows>=1,'sales report has rows');
  await run("document.querySelector('#report-search').value='no-such-invoice';document.querySelector('#report-search').dispatchEvent(new Event('input'));return true;");
  await pause(500);
  assert.ok(await run("return document.querySelector('.report-empty').innerText.toLowerCase().includes('no data for the selected filters')"),'filtered empty state');
  assert.equal(await run("return document.querySelectorAll('.report-table tbody tr').length"),0,'search filters the report rows');
  await run("document.querySelector('#report-search').value='';document.querySelector('#report-search').dispatchEvent(new Event('input'));return true;");
  await pause(500);
  assert.equal(await run("return document.querySelectorAll('.report-table tbody tr').length"),salesRows,'clearing the search restores the rows');
  await run("document.querySelector('[data-tab=profit]').click();return true;");
  await until(()=>run("return document.querySelectorAll('.kpi-card.plain').length===5"),'profit tab KPIs');
  assert.ok(await run("return [...document.querySelectorAll('.kpi-card.plain .kpi-label')].map(x=>x.textContent.trim()).join('|')==='Revenue|Cost of Goods|Gross Profit|Margin|Returned (Value)'"),'profit KPI order matches the reference');
  assert.equal(await run("return document.querySelectorAll('.report-filter [data-filter]').length"),0,'profit tab only has a search box');
  assert.ok(await run("return document.querySelector('#report-search').placeholder.toLowerCase().includes('medicine')"),'profit search is labelled for medicines');
  await run("document.querySelector('[data-tab=expenses]').click();return true;");
  await until(()=>run("return document.querySelectorAll('.report-filter [data-filter]').length===1"),'expenses tab filter');
  assert.ok(await run("return document.querySelector('.report-table-card').innerText.includes('Shop rent')"),'expenses report lists the expense');
  await run("document.querySelector('#report-export').click();return true;");
  assert.ok(await run("return !document.querySelector('#report-export-menu').hidden"),'report export menu opens');
  // An open menu that is clipped by the card it sits in is still invisible, and
  // a clipped element still reports a full box - so measuring alone proves
  // nothing. The real question is whether a click at the menu's centre lands on the
  // menu: a clipped menu is answered by the card instead. The numbers are printed
  // so a failure says which one was wrong.
  // run() already wraps the code in an async function, so the statements end with
  // a return: wrapping them in a second arrow body returns nothing at all.
  const box=await run(`
    const button=document.querySelector('#report-export');
    const menu=document.querySelector('#report-export-menu');
    if(!button||!menu)return {why:'missing',button:!!button,menu:!!menu};
    const b=button.getBoundingClientRect(),m=menu.getBoundingClientRect();
    const style=getComputedStyle(menu);
    const hit=document.elementFromPoint(m.left+m.width/2,m.top+Math.min(16,m.height/2));
    const round=rect=>({t:Math.round(rect.top),b:Math.round(rect.bottom),l:Math.round(rect.left),r:Math.round(rect.right),w:Math.round(rect.width),h:Math.round(rect.height)});
    const reasons=[];
    if(!(m.height>40&&m.width>100))reasons.push('too small');
    if(!(m.top>=b.top))reasons.push('not under the button');
    if(!(hit===menu||menu.contains(hit)))reasons.push('a click at its centre lands on '+(hit?(hit.id||hit.className||hit.tagName):'nothing'));
    if(style.visibility!=='visible')reasons.push('visibility:'+style.visibility);
    return {why:reasons.join('; ')||'ok',style:{position:style.position,display:style.display,z:style.zIndex},button:round(b),menu:round(m),hit:hit?(hit.id||hit.className||hit.tagName):null};
  `);
  if(box?.why!=='ok')console.log('export menu:',JSON.stringify(box));
  assert.equal(box && box.why,'ok',`the Export menu must be drawn under its button and answer clicks: ${JSON.stringify(box)}`);
  await run("document.querySelector('[data-export=csv]').click();return true;");
  assert.ok(await run("return document.querySelector('#report-export-menu').hidden"),'report export menu closes');
  await run("document.querySelector('[data-tab=overview]').click();return true;");
  await until(()=>run("return document.querySelectorAll('.kpi-card').length===8"),'overview tab again');
  for(const kind of ['expenses','ledger']){
    assert.notEqual(await run(`return document.querySelector('[data-page=${kind}] span')?.textContent`),kind,`${kind} has a translated label`);
  }
  assert.ok(await run("return document.querySelector('[data-i18n=financesection]')?.textContent==='FINANCE'"),'finance group heading is labelled');
  // Staff: Employees, Monthly Salaries and Salary Advances are three pages.
  await run("document.querySelector('[data-page=employees]').click();return true;");
  await until(()=>run("return !!document.querySelector('#employee-rows') && !!document.querySelector('#new-employee')"),'employees page');
  assert.equal(await run("return document.querySelectorAll('.employees-stats .stat-value').length"),2,'two employee totals');
  assert.ok(await run("return document.querySelector('#page-content').innerText.includes('Active Employees') && document.querySelector('#page-content').innerText.includes('Monthly Payroll')"),'employee total labels');
  assert.ok(await run("return document.querySelector('#employee-rows').innerText.toLowerCase().includes('no employees yet')"),'empty employee state');
  assert.ok(await run("return !!document.querySelector('#employee-filter')"),'active/all filter');
  await run("document.querySelector('#new-employee').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root [name=name]')"),'new employee form');
  await run(`const modal=document.querySelector('#modal-root');
    modal.querySelector('[name=name]').value='Smoke Employee';
    modal.querySelector('[name=position]').value='Cashier';
    modal.querySelector('[name=phone]').value='0700111222';
    modal.querySelector('[name=salary]').value='400';
    modal.querySelector('[name=hired_on]').value='2026-01-05';
    modal.querySelector('form').requestSubmit();return true;`);
  await until(()=>run("return !document.querySelector('#modal-root .modal') && document.querySelector('#employee-rows').innerText.includes('Smoke Employee')"),'employee saved from the form');
  assert.ok(await run("return document.querySelector('#employee-rows').innerText.includes('400')"),'employee salary shown');
  assert.ok(await run("return document.querySelector('.employees-stats').innerText.includes('400')"),'payroll total follows the new employee');
  await run("document.querySelector('[data-page=salaries]').click();return true;");
  await until(()=>run("return !!document.querySelector('#salary-rows') && !!document.querySelector('#issue-salary')"),'salaries page');
  assert.equal(await run("return document.querySelectorAll('.salaries-stats .stat-value').length"),2,'two salary totals');
  assert.ok(await run("return [...document.querySelectorAll('.salaries-table thead th')].map(x=>x.innerText.trim()).join('|').includes('Advance Deduction')"),'salary table has the advance deduction column');
  assert.ok(await run("return document.querySelector('#salary-rows').innerText.includes('Smoke Employee')"),'pending salary listed for the new employee');
  await run("document.querySelector('#issue-salary').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root [name=staff_id]')"),'issue salary form');
  await run(`const modal=document.querySelector('#modal-root');
    const option=[...modal.querySelector('[name=staff_id]').options].find(o=>o.textContent==='Smoke Employee');
    if(!option)throw new Error('employee option missing');
    modal.querySelector('[name=staff_id]').value=option.value;
    modal.querySelector('[name=staff_id]').dispatchEvent(new Event('change'));
    modal.querySelector('[name=additions]').value='50';
    modal.querySelector('[name=deductions]').value='20';
    modal.querySelector('[name=method]').value='cash';
    modal.querySelector('[name=method]').dispatchEvent(new Event('change'));
    modal.querySelector('form').requestSubmit();return true;`);
  await until(()=>run("return !document.querySelector('#modal-root .modal')"),'salary issued');
  await pause(300);
  assert.ok(await run("return document.querySelector('#salary-rows').innerText.toLowerCase().includes('paid')"),'issued salary is marked paid');
  assert.ok(await run("return document.querySelector('#salary-rows').innerText.includes('430')"),'net pay is base plus additions minus deductions');
  await run("document.querySelector('[data-page=advances]').click();return true;");
  await until(()=>run("return !!document.querySelector('#advance-rows') && !!document.querySelector('#new-advance')"),'advances page');
  assert.equal(await run("return document.querySelectorAll('.advances-stats .stat-value').length"),2,'two advance totals');
  assert.ok(await run("return document.querySelector('#advance-rows').innerText.toLowerCase().includes('no advances yet')"),'empty advance state');
  await run("document.querySelector('#new-advance').click();return true;");
  await until(()=>run("return !!document.querySelector('#modal-root [name=staff_id]')"),'new advance form');
  await run(`const modal=document.querySelector('#modal-root');
    const option=[...modal.querySelector('[name=staff_id]').options].find(o=>o.textContent==='Smoke Employee');
    modal.querySelector('[name=staff_id]').value=option.value;
    modal.querySelector('[name=amount]').value='60';
    modal.querySelector('[name=note]').value='Smoke advance';
    modal.querySelector('[name=method]').value='cash';
    modal.querySelector('[name=method]').dispatchEvent(new Event('change'));
    modal.querySelector('form').requestSubmit();return true;`);
  await until(()=>run("return !document.querySelector('#modal-root .modal')"),'advance saved');
  await pause(300);
  assert.ok(await run("return document.querySelector('#advance-rows').innerText.includes('Smoke advance')"),'advance listed');
  assert.ok(await run("return document.querySelector('.advances-stats').innerText.includes('60')"),'outstanding total follows the advance');
  await run("document.querySelector('#advance-status').value='settled';document.querySelector('#advance-status').dispatchEvent(new Event('change'));return true;");
  await pause(300);
  assert.ok(await run("return document.querySelector('#advance-rows').innerText.toLowerCase().includes('no advances yet')"),'settled filter hides active advances');
  await run("await window.pharmacy.invoke('preference',{language:'ps',theme:'dark'});return true;");
  await run("document.querySelector('#logout').click();return true;");
  await until(()=>run("return !!document.querySelector('#auth-form')"),'reload login');
  assert.equal(await run("return document.querySelector('#auth-form [name=password]').type"),'password','the sign-in password starts hidden');
  await run("document.querySelector('[data-password-toggle]').click();return true;");
  assert.equal(await run("return document.querySelector('#auth-form [name=password]').type"),'text','the eye reveals the password');
  assert.equal(await run("return document.querySelector('[data-password-toggle]').getAttribute('aria-pressed')"),'true','reveal state is announced accessibly');
  await run("document.querySelector('[data-password-toggle]').click();return true;");
  assert.equal(await run("return document.querySelector('#auth-form [name=password]').type"),'password','the second click hides it again');
  /* Forgot password, done the way a customer would: the link under the form,
     the username, the answer to the account's own question, and a new password.
     Then the new password signs in - and that is the whole feature. */
  assert.ok(await run("return !!document.querySelector('#auth-forgot')"),'the way back in is on the sign-in screen');
  await run("document.querySelector('#auth-forgot').click();return true;");
  await until(()=>run("return !!document.querySelector('.auth-recover')"),'recovery panel opened');
  await run("const input=document.querySelector('.auth-recover [name=username]');input.value='admin';document.querySelector('.auth-recover [data-find]').click();return true;");
  await until(()=>run("return !!document.querySelector('.auth-recover [name=password]')"),'question asked');
  assert.ok(await run("return document.querySelector('.auth-recover').innerText.toLowerCase().includes('question')"),'the account question is named');
  await run("document.querySelector('.auth-recover [name=answer]').value='Mishi';document.querySelector('.auth-recover [name=password]').value='RecoveredPass123!';document.querySelector('.auth-recover [name=repeat]').value='RecoveredPass123!';document.querySelector('.auth-recover [data-save]').click();return true;");
  await until(()=>run("return !!document.querySelector('.auth-recover-done')"),'password changed');
  await run("document.querySelector('.auth-recover-done [data-back]').click();return true;");
  await until(()=>run("return !!document.querySelector('#auth-form') && !document.querySelector('#auth-form').hidden"),'back to the sign-in form');
  await run("document.querySelector('[name=username]').value='admin';document.querySelector('[name=password]').value='RecoveredPass123!';document.querySelector('#auth-form').requestSubmit();return true;");
  await until(()=>run("return !!document.querySelector('.app-shell')"),'the recovered password signs in');
  assert.equal(await run('return document.documentElement.dir'),'rtl');
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(artifacts,'electron-smoke-result.json'),JSON.stringify({status:'passed',pages:pages.length,database:directory,pdfBytes:pdf.length,rendererNodeAccess:false,rtl:true,oneClickBarcode:true,purchaseFormCredit:true,purchaseFormCash:true,purchaseFormBank:true,visibleBuild:'build.71',autoBackup:true},null,2));
  console.log('ELECTRON_SMOKE_PASSED',pages.length,'pages; PDF bytes',pdf.length);
  app.exit(0);
}).catch(error=>{console.error('ELECTRON_SMOKE_FAILED',error);fs.writeFileSync(path.join(artifacts,'electron-smoke-error.txt'),error.stack);app.exit(1);});
setTimeout(()=>{console.error('Electron smoke timeout');app.exit(1);},130000).unref();
