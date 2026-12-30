'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {openDatabase}=require('../database/database');
const {PharmacyService}=require('../database/service');

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pharmacy-units-'));
  const db=openDatabase(dir),s=new PharmacyService(db);
  const setup=s.setup({username:'admin',name:'Admin',password:'TestPassword123!',pharmacyName:'Test'});
  const user=s.get('SELECT * FROM users WHERE id=?',setup.user.id);
  s.register(user,'open',{opening:1000});
  t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
  const config={name:'Test tablets',sku:'UNIT-1',unit:'Strip',price:20,cost:10,active:1,
    conversion_enabled:1,purchase_unit:'Box',sale_unit:'Strip',smallest_unit:'Tablet',
    purchase_to_sale:10,sale_to_smallest:10};
  const medicine=s.saveEntity(user,'medicines',config);
  const supplier=s.saveEntity(user,'suppliers',{name:'Supplier',active:1});
  const quantity=()=>s.get('SELECT COALESCE(SUM(quantity),0) AS n FROM batches WHERE medicine_id=?',medicine.id).n;
  return {s,user,medicine,supplier,quantity,config};
}

test('POS stock breakdown shows whole packages and remaining units',async()=>{
  const {stockParts}=await import('../src/scripts/unit-labels.js');
  assert.deepEqual(stockParts({conversion_enabled:1,purchase_unit:'Box',sale_unit:'Strip',smallest_unit:'Tablet',
    purchase_to_sale:10,sale_to_smallest:10},2299),[
    {name:'Box',quantity:22},{name:'Strip',quantity:9},{name:'Tablet',quantity:9}]);
});

test('boxes received, strips and tablets sold, and returns use smallest units',t=>{
  const {s,user,medicine,supplier,quantity}=fixture(t);
  const purchase=s.receivePurchase(user,{supplierId:supplier.id,paymentMethod:'credit',items:[
    {medicineId:medicine.id,quantity:5,unit:'purchase',cost:100,price:20,batchNo:'B1',expiry:'2099-12-31'}]});
  assert.equal(purchase.total,500);
  assert.equal(quantity(),500);
  const bought=s.document(user,'purchase',purchase.id).items[0];
  assert.equal(bought.unit_factor,100);assert.equal(bought.entered_quantity,5);
  const tablet=s.sale(user,{paymentMethod:'cash',accountId:1,items:[{medicineId:medicine.id,quantity:1,unit:'smallest'}]});
  assert.equal(tablet.total,2);assert.equal(quantity(),499);
  const strip=s.sale(user,{paymentMethod:'cash',accountId:1,items:[{medicineId:medicine.id,quantity:1,unit:'sale'}]});
  assert.equal(strip.total,20);assert.equal(quantity(),489);
  const line=s.document(user,'sale',strip.id).items[0];
  assert.equal(line.entered_unit,'Strip');assert.equal(line.unit_factor,10);
  s.returnDocument(user,'sale',{documentId:strip.id,reason:'Returned',method:'cash',accountId:1,
    items:[{itemId:line.id,quantity:0.5,entered:true,restock:1}]});
  assert.equal(quantity(),494);
  assert.throws(()=>s.sale(user,{paymentMethod:'cash',accountId:1,items:[{medicineId:medicine.id,quantity:5,unit:'purchase'}]}),/Insufficient/);
  assert.equal(quantity(),494);
  assert.throws(()=>s.sale(user,{paymentMethod:'cash',accountId:1,items:[{medicineId:medicine.id,quantity:0.5,unit:'smallest'}]}),/whole/);
  assert.equal(s.get('SELECT COUNT(*) AS n FROM journals j WHERE EXISTS (SELECT 1 FROM journal_lines l WHERE l.journal_id=j.id GROUP BY l.journal_id HAVING ABS(SUM(l.debit)-SUM(l.credit))>0.005)').n,0);
});

test('opening stock converts purchase units and refuses changing recorded units',t=>{
  const {s,user,medicine,quantity,config}=fixture(t);
  s.openingStock(user,medicine.id,{quantity:2,unit:'purchase',cost:100,price:20,expiry:'2099-12-31'});
  assert.equal(quantity(),200);
  assert.throws(()=>s.saveEntity(user,'medicines',{...config,id:medicine.id,sale_to_smallest:20}),/cannot change/);
  const value=s.inventoryValue(user);
  assert.equal(value.totals.inventoryValue,200);
});

test('invalid ratios and invalid unit choices are rejected',t=>{
  const {s,user,config,medicine}=fixture(t);
  assert.throws(()=>s.saveEntity(user,'medicines',{...config,sku:'BAD',sale_to_smallest:0}),/ratios/);
  assert.throws(()=>s.openingStock(user,medicine.id,{quantity:1,unit:'unknown',cost:1,expiry:'2099-12-31'}),/unit/);
});

test('purchase returns use the recorded unit and discounts preserve batch cost',t=>{
  const {s,user,medicine,supplier,quantity}=fixture(t);
  const purchase=s.receivePurchase(user,{supplierId:supplier.id,paymentMethod:'credit',discount:20,items:[
    {medicineId:medicine.id,quantity:2,unit:'purchase',cost:100,batchNo:'B2',expiry:'2099-12-31'}]});
  assert.equal(purchase.total,180);
  assert.equal(quantity(),200);
  const line=s.document(user,'purchase',purchase.id).items[0];
  s.returnDocument(user,'purchase',{documentId:purchase.id,reason:'Supplier return',
    items:[{itemId:line.id,quantity:1,entered:true}]});
  assert.equal(quantity(),100);
  assert.equal(s.inventoryValue(user).totals.inventoryValue,90);
});

test('non-even sale ratios retain precision until the invoice total',t=>{
  const {s,user,supplier,config}=fixture(t);
  const medicine=s.saveEntity(user,'medicines',{...config,sku:'THIRDS',sale_to_smallest:3,price:1});
  s.receivePurchase(user,{supplierId:supplier.id,paymentMethod:'credit',items:[
    {medicineId:medicine.id,quantity:1,unit:'sale',cost:1,batchNo:'B3',expiry:'2099-12-31'}]});
  const sale=s.sale(user,{paymentMethod:'cash',accountId:1,items:[{medicineId:medicine.id,quantity:3,unit:'smallest'}]});
  assert.equal(sale.total,1);
});

test('each unit has its own selling price and profit uses the actual batch cost',t=>{
  const {s,user,supplier,quantity,config}=fixture(t);
  const medicine=s.saveEntity(user,'medicines',{...config,sku:'INDEPENDENT',
    cost:100,price:10,purchase_unit_cost:1000,purchase_unit_price:1000,smallest_unit_price:1});
  const stock=()=>s.get('SELECT SUM(quantity) AS n FROM batches WHERE medicine_id=?',medicine.id).n;
  const purchase=s.receivePurchase(user,{supplierId:supplier.id,paymentMethod:'credit',items:[
    {medicineId:medicine.id,quantity:2,unit:'purchase',cost:1000,batchNo:'PRICE',expiry:'2099-12-31'}]});
  assert.equal(purchase.total,2000);assert.equal(stock(),200);
  const sales=[];
  for(const [unit,total,remaining,profit] of [['purchase',1000,100,0],['sale',10,90,-90],['smallest',1,89,-9]]){
    const sale=s.sale(user,{paymentMethod:'cash',accountId:1,items:[{medicineId:medicine.id,unit,quantity:1,price:99999}]});
    assert.equal(sale.total,total);assert.equal(sale.profit,profit);assert.equal(stock(),remaining);sales.push(sale.id);
  }
  const lines=s.all('SELECT quantity,price,cost FROM sale_items WHERE medicine_id=? ORDER BY id',medicine.id);
  assert.deepEqual(lines.map(x=>x.quantity),[100,10,1]);
  assert.deepEqual(lines.map(x=>x.price),[10,1,1]);
  assert.deepEqual(lines.map(x=>Math.round(x.quantity*(x.price-x.cost))),[0,-90,-9]);
  assert.throws(()=>s.sale(user,{paymentMethod:'cash',accountId:1,items:[
    {medicineId:medicine.id,unit:'sale',quantity:5},{medicineId:medicine.id,unit:'smallest',quantity:50}]}),/Insufficient/);
  assert.equal(stock(),89,'a rejected multi-line sale rolls back all deductions');
});

test('receiving can update all three selling rates independently',t=>{
  const {s,user,supplier,medicine}=fixture(t);
  const item={medicineId:medicine.id,quantity:1,unit:'purchase',cost:1000,batchNo:'RATES',expiry:'2099-12-31',
    unitPrices:{purchase:1200,sale:125,smallest:13}};
  s.receivePurchase(user,{supplierId:supplier.id,paymentMethod:'credit',items:[item]});
  const row=s.get('SELECT * FROM medicines WHERE id=?',medicine.id);
  assert.deepEqual([row.purchase_unit_price,row.price,row.smallest_unit_price],[1200,125,13]);
  assert.throws(()=>s.receivePurchase(user,{supplierId:supplier.id,paymentMethod:'credit',items:[
    {...item,batchNo:'INVALID',unitPrices:{purchase:1200,sale:-1,smallest:13}}]}));
  assert.equal(s.get('SELECT SUM(quantity) AS n FROM batches WHERE medicine_id=?',medicine.id).n,100);
});
