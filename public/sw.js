// Vigilance Homes Residency service worker: makes the site installable as an app and keeps it usable on
// a weak connection. Strategy:
//  - Page navigations: network first, falling back to the cached app shell (index.html) when offline.
//  - Our own code, styles, fonts and images: served from cache, refreshed in the background.
//  - Never cached: /api (money, accounts, chat), and anything from other sites (Firebase talks to
//    Google directly and has its own offline handling).
const VERSION = 'vhr-v6';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/theme-init.js', '/assets/brand/icon-192.png', '/assets/brand/logo-dark.png', '/assets/brand/mark-dark.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put('/index.html', copy)).catch(() => {});
      return res;
    }).catch(() => caches.match('/index.html').then((r) => r || caches.match('/'))));
    return;
  }

  // Code and styles: always the latest from the network (so a new release never mixes with old files),
  // the cached copy only when offline.
  if (/^\/(src|styles)\//.test(url.pathname) || url.pathname === '/theme-init.js') {
    // cache: 'no-cache' makes the browser check with the server every time, even when a CDN setting
    // (e.g. Cloudflare's Browser Cache TTL) tells it to keep the old file for hours.
    e.respondWith(caches.open(VERSION).then((c) => fetch(req, { cache: 'no-cache' }).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => c.match(req))));
    return;
  }
  // Images, icons and vendor libraries: cache first, refreshed in the background.
  if (/^\/(assets|vendor)\//.test(url.pathname)) {
    e.respondWith(caches.open(VERSION).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});

// ── Notifications (Web Push from the VHR server) ─────────────────────────
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { title: 'Vigilance Homes', body: e.data?.text() || '' }; }
  const title = m.title || 'Vigilance Homes';
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, { body: m.body || '', icon: '/assets/brand/icon-192.png', badge: '/assets/brand/icon-192.png', tag: m.tag || undefined, renotify: Boolean(m.tag), requireInteraction: Boolean(m.urgent), data: { url: m.url || '/' } }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => list.forEach((c) => c.postMessage({ type: 'vhr-push' }))),
  ]));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.location.origin));
    if (open) { open.focus(); return open.navigate ? open.navigate(url).catch(() => self.clients.openWindow(url)) : self.clients.openWindow(url); }
    return self.clients.openWindow(url);
  }));
});
