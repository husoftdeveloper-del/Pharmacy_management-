'use strict';

// Windows exposes fax, PDF, XPS and note-taking destinations alongside real
// printers. Receipts must go to a physical printer, never open a fax wizard or
// disappear into a virtual PDF printer.
const VIRTUAL_PRINTER = /\b(fax|microsoft print to pdf|print to pdf|adobe pdf|cute.?pdf|pdfcreator|xps|onenote|send to onenote|document writer)\b/i;

function selectReceiptPrinter(printers) {
  if (!Array.isArray(printers)) return null;
  const usable = printers.filter(printer => {
    const name = String(printer && (printer.name || printer.displayName) || '').trim();
    return name && !VIRTUAL_PRINTER.test(name);
  });
  return usable.find(printer => printer.isDefault) || usable[0] || null;
}

// Electron custom print sizes are measured in microns. A roll receipt uses a
// content-sized page rather than A4/Letter, avoiding a long blank paper feed.
function receiptPageSize(paper, data) {
  if (paper === 'A4') return 'A4';
  const narrow = paper === '58mm';
  const items = Array.isArray(data && data.items) ? data.items : [];
  const charsPerLine = narrow ? 15 : 23;
  const lines = items.reduce((sum, item) => {
    const name = String(item && item.name || '');
    return sum + Math.max(1, Math.ceil(name.length / charsPerLine));
  }, 0);
  const extraLines = Math.max(0, lines - items.length);
  const width = narrow ? 58000 : 80000;
  const height = (narrow ? 85000 : 75000) + items.length * 6500 + extraLines * 5000;
  return {width, height};
}

module.exports = { selectReceiptPrinter, receiptPageSize };
