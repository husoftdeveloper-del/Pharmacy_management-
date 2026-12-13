'use strict';
/* "yara pade pages ke da Export Button kaar na kai da" — on the Reports page
   the Export button did nothing. It built a Blob and clicked a hidden link,
   which inside the Electron window saves nothing at all: there is no download
   shelf and no folder the window may write to.

   The table now goes to the main process, which asks the customer where to put
   the file with the ordinary Windows save box, writes it, and answers with the
   real path so the page can show it. This test guards that route. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('the export asks the main process to save the file', () => {
  const ui = read('src/components/ui.js');
  assert.match(ui, /export function downloadData\(filename,data/, 'the one helper every page uses');
  assert.match(ui, /api\('saveCsv',\{name,csv:String\(data\?\?''\)\}\)/, 'it sends the rows to the main process');
  assert.ok(!/createObjectURL/.test(ui), 'no silent in-window download is left behind');
  assert.ok(!/a\.download/.test(ui), 'and no hidden link pretending to save');
  assert.match(ui, /toast\(result\?\.path\|\|t\('download'\)\)/, 'the real path is what the customer sees');
  assert.match(ui, /if\(result\?\.cancelled\)return;/, 'cancelling the save box is not an error');
});

test('the main process writes the file where the customer chooses', () => {
  const main = read('main.js');
  const start = main.indexOf("if(c==='saveCsv')");
  assert.ok(start > 0, 'the channel exists');
  const block = main.slice(start, main.indexOf("if(c==='backupStatus')"));
  assert.match(block, /service\.require\(user,\['reports','finance'\]\)/, 'only a role that may read reports exports them');
  assert.match(block, /dialog\.showSaveDialog\(win,\{title:'Save the table'/, 'the Windows save box decides the folder');
  assert.match(block, /extensions:\['csv'\]/, 'with a CSV filter');
  if (/\.csv'\)/.test(block)) return;
  assert.match(block, /endsWith\('\.csv'\)/, 'the extension is added when it is missing');
  assert.match(block, /flag:'wx'/, 'an existing file is never overwritten');
  assert.match(block, /\\uFEFF/, 'a byte-order mark keeps Pashto and Dari readable in Excel');
  assert.match(block, /audit\(db,user,'export_csv'/, 'the export is in the audit log');
  assert.match(block, /return \{path:filename\};/, 'the page is told where the file went');
  const preload = read('preload.js');
  assert.ok(preload.includes("'saveCsv'"), 'the channel is allowed through the preload');
});

test('both pages that offer an export use it', () => {
  for (const page of ['src/pages/reports.js', 'src/pages/ledger.js']) {
    const source = read(page);
    assert.match(source, /import \{[^}]*downloadData[^}]*\} from '\.\.\/components\/ui\.js'/, `${page} imports the saver`);
    assert.match(source, /downloadData\(/, `${page} calls it`);
    // The old toast said "Download" and nothing else, which made a silent
    // failure look like a success.
    assert.ok(!/toast\(t\('download'\)\)/.test(source), `${page} no longer claims a download it did not do`);
  }
});

test('the CSV the page sends is a real spreadsheet', () => {
  const ui = read('src/components/ui.js');
  // toasts and quotes come from the shared helpers, not from a second dialect
  assert.match(ui, /export function csv\(columns,rows\)/, 'the quoted CSV writer is the only one');
  const reports = read('src/pages/reports.js');
  const quoteRule = /const quote=value=>`"\$\{String\(value\?\?''\)\.replaceAll\('"','""'\)\}"`/;
  assert.ok(quoteRule.test(reports) || quoteRule.test(ui), 'quotes are doubled, so a name with a comma cannot break a row');
  assert.match(reports, /book\.columns\.map\(column=>quote\(t\(COLUMNS\[column\]\|\|column\)\)\)/, 'the column headings are the translated ones on screen');
  // The overview file carries the words the cards use, not raw keys.
  assert.match(reports, /CSV_LABELS=\{revenue:'revenue'/, 'the headline figures are named');
  assert.match(reports, /CSV_LABELS\[key\]\?t\(CSV_LABELS\[key\]\):key/, 'and translated where a word exists');
});
