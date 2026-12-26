// Service worker: makes the site installable and lets it open without a connection.
// The cache holds exactly one version of the site, complete: the page and its stamped files (?v=<version>), which never
// change, so they come straight from there. The page itself is asked for on every open, but only waited for a moment: on
// a bad connection the saved one opens instead. A new version comes in as a whole, with its own service worker.
// supabase-js is self-hosted in /vendor (version in the file name). Supabase API calls are never cached.
const V = ''; // filled in by scripts/build-site.mjs
const CACHE = `dsa-mates-v2${V}`;
const CODE = ['style.css', 'theme.js', 'steps.js', 'app.js', 'config.js', 'core.js', 'data.js', 'sheet.js', 'details.js', 'palette.js', 'progress.js', 'links.js', 'social.js', 'home.js', 'nudge.js', 'boot.js', 'data/problems.json'];
const SHELL = ['/', '/how.html', '/privacy.html', '/terms.html', ...CODE.map((f) => `/${f}${V}`), '/fonts/anek-latin-latin.woff2', '/manifest.json', '/icons/icon-192.png', '/vendor/supabase-js-2.120.0.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const keep = (req, res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; };
let missed = 0; // when a file of a newer version last didn't arrive: for a minute the saved version opens instead
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/_vercel/')) return;

  const stamped = url.searchParams.has('v'), newer = stamped && url.search !== V; // newer: the next worker keeps that one
  if (stamped || /^\/(vendor|fonts|icons)\//.test(url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => (newer ? res : keep(req, res))).catch(async (err) => {
      if (newer && Date.now() - missed > 60000) {
        missed = Date.now();
        const page = await clients.get(e.clientId);
        page?.navigate(page.url).catch(() => {});
      }
      throw err;
    })));
    return;
  }
  const saved = () => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/') : undefined));
  // A page of a newer version isn't kept: its files aren't here yet. A broken answer from the host opens the saved one.
  const fresh = req.mode === 'navigate'
    ? fetch(req).then((res) => (res.status < 500 ? res : saved().then((hit) => hit || res)))
    : fetch(req, { cache: 'no-cache' }).then((res) => keep(req, res));
  const slow = new Promise((r) => setTimeout(r, Date.now() - missed < 60000 ? 0 : 2500)).then(saved);
  e.respondWith(Promise.race([fresh, slow.then((hit) => hit || fresh)]).catch(() => saved().then((hit) => hit || Response.error())));
});
