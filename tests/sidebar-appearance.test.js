'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openDatabase}=require('../database/database');
const {PharmacyService}=require('../database/service');

test('sidebar appearance validates values and persists with preferences',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pharmacy-sidebar-'));
  const db=openDatabase(dir),service=new PharmacyService(db);
  t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
  const setup=service.setup({username:'admin',name:'Admin',password:'TestPassword123!',pharmacyName:'Test'});
  const user=service.get('SELECT * FROM users WHERE id=?',setup.user.id);
  const appearance={sidebar_style:'glass',sidebar_color:'#123456',sidebar_glass_color:'#654321',sidebar_accent:'#abcdef',sidebar_glass_opacity:'72',sidebar_blur:'0'};
  service.settings(user,appearance);
  const saved=service.preferences(user);
  for(const [key,value] of Object.entries(appearance))assert.equal(saved[key],value);
  assert.throws(()=>service.settings(user,{sidebar_color:'not a color'}));
  assert.throws(()=>service.settings(user,{sidebar_blur:'31'}));
  assert.equal(service.preferences(user).sidebar_color,'#123456');
});

test('sidebar preview uses safe defaults for invalid stored values',async()=>{
  const {sidebarAppearance,sidebarVariables}=await import('../src/scripts/sidebar-appearance.js');
  const values={};
  const target={dataset:{},style:{setProperty:(key,value)=>{values[key]=value;}}};
  sidebarVariables(target,{sidebar_style:'glass',sidebar_color:'bad',sidebar_glass_color:'bad',sidebar_blur:'99'});
  assert.equal(target.dataset.sidebarStyle,'glass');
  assert.equal(values['--sidebar-blur'],'30px');
  assert.equal(sidebarAppearance({sidebar_color:'bad'}).sidebar_color,'#102e32');
});
