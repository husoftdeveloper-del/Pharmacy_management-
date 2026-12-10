/* Serve the local preview on http://localhost:4173.

   `npm run preview` builds it, `npm run preview:serve` builds it and serves it.
   The server listens on 0.0.0.0 so it also opens from a preview pane or another
   device on the same network; nothing but the files in preview-app/ is exposed,
   and it is for looking, never for the pharmacy's real data (there is none here:
   the preview has no database). */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const port = Number(process.env.PORT || 4173);
const dir = path.resolve(__dirname, '..', 'preview-app');
execFileSync(process.execPath, [path.join(__dirname, 'build-preview.js')], { stdio: 'inherit' });

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8'
};

http.createServer((request, response) => {
  const asked = decodeURIComponent((request.url || '/').split('?')[0]);
  const target = path.join(dir, asked === '/' ? 'index.html' : asked);
  // Nothing outside preview-app/ may be read, whatever the URL says.
  if (!target.startsWith(dir + path.sep) && target !== path.join(dir, 'index.html')) {
    response.writeHead(403).end('Not found');
    return;
  }
  fs.readFile(target, (error, body) => {
    if (error) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    response.writeHead(200, {
      'Content-Type': types[path.extname(target)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    response.end(body);
  });
}).listen(port, '0.0.0.0', () => {
  console.log(`Local preview: http://localhost:${port}`);
  console.log('Edit src/, then reload the page (the files are rebuilt on every start).');
});
