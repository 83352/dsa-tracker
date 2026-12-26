// The site on this computer: npm run dev. Only the site's own files, only for this computer, nothing cached.
//   /dev.html  made-up data, no backend (flags: see README)      /  the real page, with the live backend
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', woff2: 'font/woff2', png: 'image/png' };
const OURS = /^\/(?:[\w-]+\.(?:html|js|css|json)|(?:data|fonts|icons|vendor)\/[\w.-]+|test\/mock-supabase\.js)$/;
// The real service worker would keep serving saved files after an edit. This one removes itself and what an older one saved.
const NO_WORKER = "self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.map((x) => caches.delete(x)))).then(() => self.registration.unregister())));";

// index.html with supabase-js swapped for test/mock-supabase.js. The import map comes first: it has no say over a file
// that a preload link has already asked for.
function devPage() {
  const lib = fs.readFileSync(`${root}core.js`, 'utf8').match(/'(\.\/vendor\/[^']+)'/)[1];
  const page = fs.readFileSync(`${root}index.html`, 'utf8'), preload = new RegExp(`^.*modulepreload" href="${lib.slice(2)}.*\\r?\\n`, 'm');
  if (!preload.test(page)) throw new Error(`index.html does not preload ${lib}`);
  return page.replace(preload, '').replace('<head>', `<head>\n<script type="importmap">${JSON.stringify({ imports: { [lib]: './test/mock-supabase.js' } })}</script>`);
}

export const serve = (port) => new Promise((ok, no) => {
  const server = http.createServer((req, res) => {
    let p = '';
    try { p = decodeURIComponent(req.url.split('?')[0]); } catch { /* not found, below */ }
    if (p === '/') p = '/index.html';
    try {
      if (!OURS.test(p)) throw new Error('not ours');
      const body = p === '/dev.html' ? devPage() : p === '/sw.js' ? NO_WORKER : fs.readFileSync(root + p.slice(1));
      res.writeHead(200, { 'Content-Type': TYPES[p.split('.').pop()] ?? 'application/octet-stream', 'Cache-Control': 'no-store',
        ...(p === '/dev.html' && { 'Content-Security-Policy': "connect-src 'self'" }) }); // so it can't reach the live backend, whatever goes wrong
      res.end(body);
    } catch (err) {
      if (p === '/dev.html') console.error(err.message);
      res.writeHead(404).end();
    }
  });
  server.once('error', no).listen(port, '127.0.0.1', () => ok(server));
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await serve(5500).catch((err) => { console.error(err.code === 'EADDRINUSE' ? 'Port 5500 is in use: stop the other server first (the functions only answer this port).' : err); process.exit(1); });
  console.log('http://localhost:5500/dev.html?rich   made-up data\nhttp://localhost:5500/                the live backend');
}
