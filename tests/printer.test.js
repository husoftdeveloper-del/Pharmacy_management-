'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {selectReceiptPrinter,receiptPageSize}=require('../database/printer');

test('receipt printing prefers the default physical bill printer',()=>{
  const printer={name:'USB Thermal Printer',isDefault:true};
  assert.equal(selectReceiptPrinter([
    {name:'Fax',isDefault:false},
    {name:'Microsoft Print to PDF',isDefault:false},
    printer
  ]),printer);
});

test('receipt printing skips Fax and virtual printers to use a connected physical printer',()=>{
  const printer={name:'POS-80 Series',isDefault:false};
  assert.equal(selectReceiptPrinter([
    {name:'Microsoft Fax',isDefault:true},
    {name:'Microsoft XPS Document Writer',isDefault:false},
    {name:'OneNote (Desktop)',isDefault:false},
    printer
  ]),printer);
});

test('receipt printing does not use Fax or PDF if no physical printer is available',()=>{
  assert.equal(selectReceiptPrinter([
    {name:'Fax',isDefault:true},
    {name:'Microsoft Print to PDF',isDefault:false}
  ]),null);
  assert.equal(selectReceiptPrinter([]),null);
});

test('thermal receipts use roll-width pages sized to the bill, while A4 stays A4',()=>{
  const bill={items:[{name:'Amoxicillin 500 mg'}, {name:'A longer medicine description that wraps'}]};
  const narrow=receiptPageSize('58mm',bill);
  const wide=receiptPageSize('80mm',bill);
  assert.equal(narrow.width,58000);
  assert.equal(wide.width,80000);
  assert.ok(narrow.height>wide.height);
  assert.ok(wide.height<297000);
  assert.equal(receiptPageSize('A4',bill),'A4');
});
