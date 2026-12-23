// Service worker: makes the site installable and lets it open without a connection.
// Stamped files (?v=<version>) never change, so they come straight from the cache. The page itself is asked for on
// every open, but only waited for a moment: on a bad connection the saved one opens instead and the next open has the new one.
// supabase-js is self-hosted in /vendor (version in the file name). Supabase API calls are never cached.
const V = ''; // filled in by scripts/build-site.mjs
const CACHE = `dsa-mates-v2${V}`;
const CODE = ['style.css', 'theme.js', 'steps.js', 'app.js', 'config.js', 'core.js', 'data.js', 'sheet.js', 'details.js', 'palette.js', 'progress.js', 'links.js', 'social.js', 'home.js', 'nudge.js', 'boot.js', 'data/problems.json'];
const SHELL = ['/', '/how.html', ...CODE.map((f) => `/${f}${V}`), '/fonts/anek-latin-latin.woff2', '/manifest.json', '/icons/icon-192.png', '/vendor/supabase-js-2.120.0.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const keep = (req, res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; };
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/_vercel/')) return;

  if (url.searchParams.has('v') || /^\/(vendor|fonts|icons)\//.test(url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => keep(req, res)).catch(() => caches.match(req, { ignoreSearch: true }).then((old) => old || Response.error()))));
    return;
  }
  const saved = () => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/') : undefined));
  const fresh = (req.mode === 'navigate' ? fetch(req) : fetch(req, { cache: 'no-cache' })).then((res) => keep(req, res));
  const slow = new Promise((r) => setTimeout(r, 2500)).then(saved);
  e.respondWith(Promise.race([fresh, slow.then((hit) => hit || fresh)]).catch(() => saved().then((hit) => hit || Response.error())));
});
