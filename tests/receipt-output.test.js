'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const main=fs.readFileSync(path.join(root,'main.js'),'utf8');
const pdf=fs.readFileSync(path.join(root,'database/pdf.js'),'utf8');
const pos=fs.readFileSync(path.join(root,'src/pages/pos.js'),'utf8');

test('Complete sale sends the receipt to the default printer, not a PDF save dialog',()=>{
  const receiptRoute=main.match(/if\(c==='receipt'\)\{([\s\S]*?)\n  \}/)?.[1]||'';
  assert.ok(receiptRoute,'receipt has its own IPC route');
  assert.match(receiptRoute,/printReceiptToPrinter\(sale,service\.preferences\(user\)\)/);
  assert.match(receiptRoute,/return \{printed:true\}/);
  assert.doesNotMatch(receiptRoute,/showSaveDialog|renderPDF|\.pdf/);
  assert.match(pdf,/webContents\.print\(\{silent:true,printBackground:true,pageSize,marginsType:1\}/);
  assert.match(pdf,/document\.body\.scrollHeight[\s\S]*?25400\/96/,'thermal roll height follows the receipt content');
  assert.match(pos,/await api\('receipt',\{id:result\.id\}\)/);
  assert.doesNotMatch(pos,/pdf\.path/);
});

test('manual receipt/report PDF export remains available separately',()=>{
  assert.match(main,/if\(c==='pdf'\|\|c==='printBarcode'\|\|c==='printLabels'\)/);
  assert.match(main,/dialog\.showSaveDialog\(win,\{title:'Save PDF'/);
  assert.match(pdf,/webContents\.printToPDF\(/);
});
