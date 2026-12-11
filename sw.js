// Service worker: makes the tracker installable and lets it open without a connection.
// Same-origin files: network first (so a deploy shows up on the next open), cache as fallback.
// supabase-js is self-hosted in /vendor (pinned version in the file name). Supabase API calls are never cached.
const CACHE = 'dsa-tracker-v3';
const SHELL = ['/', '/index.html', '/style.css', '/app.js', '/fonts/anek-latin-latin.woff2', '/config.js', '/data/problems.json', '/manifest.json', '/icons/icon-192.png', '/vendor/supabase-js-2.120.0.js'];
const CDN = 'https://cdn.jsdelivr.net/';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === location.origin) {
    e.respondWith(
      // no-cache: revalidate with the server, never run a stale copy from the browser's HTTP cache
      (req.mode === 'navigate' ? fetch(req) : fetch(req, { cache: 'no-cache' }))
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('/') : Response.error()))),
    );
    return;
  }

  if (req.url.startsWith(CDN)) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
  }
});
