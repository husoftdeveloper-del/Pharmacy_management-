'use strict';
/**
 * Turns the one-file guide into a printable PDF, for customers who prefer paper
 * or whose e-mail blocks `.html` attachments.
 *
 *   npx electron scripts/build-guide-pdf.js
 *
 * It loads manual/pharmacy-management-guide.html (pictures included, so nothing
 * is fetched from the internet) and prints it A4.
 */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../manual/build.js');

// The customer's printed guide is in Pashto and shows one picture - the dashboard.
// The HTML file stays the English 22-screen guide, so nothing that already worked
// is taken away; the two are built from the same file, in the same fonts and
// colours, and only the PDF is written in Pashto.
const guide = path.join(os.tmpdir(), 'pharmacy-guide-ps.html');
const pdf = path.join(__dirname, '..', 'manual', 'pharmacy-management-guide.pdf');
if (!process.env.GUIDE_LANGUAGE || process.env.GUIDE_LANGUAGE === 'ps') {
  fs.writeFileSync(guide, build({ language: 'ps', shots: false }).replace(/\r\n/g, '\n'), 'utf8');
}

app.whenReady().then(async () => {
  if (!fs.existsSync(guide)) {
    console.error('the guide could not be built: check manual/build.js');
    app.exit(1);
    return;
  }
  const win = new BrowserWindow({ show: false, width: 1100, height: 800 });
  await win.loadFile(guide);
  // A moment for the embedded pictures to be decoded, so no page is blank.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const data = await win.webContents.printToPDF({
    pageSize: 'A4',
    printBackground: true,
    margins: { marginType: 'custom', top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
  });
  fs.writeFileSync(pdf, data);
  console.log(`wrote ${path.relative(process.cwd(), pdf)} (${(data.length / 1048576).toFixed(2)} MB)`);
  app.exit(0);
}).catch((error) => {
  console.error(`pdf failed: ${error.stack || error.message}`);
  app.exit(1);
});
