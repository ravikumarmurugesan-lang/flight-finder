// Holiday Flight Finder service worker: makes the site installable and usable offline.
// Pages: network first (fresh fares and visas), falling back to the last copy, then offline.html.
// Same-site files (CSS, JS, images, visa rules): served from cache and refreshed in the background.
// Other sites (the price helper, booking sites, fonts, translation) are never intercepted, so prices
// are always fetched live and nothing about them is stored here.
const VER = new URL(self.location).searchParams.get('v') || '0';
const STATIC = 'hff-static-' + VER, PAGES = 'hff-pages-v1';
const SHELL = ['/', '/offline.html', '/css/app.css', '/css/shortlist.css', '/js/data.js', '/js/core.js', '/js/places.js', '/js/app.js', '/affiliates.js', '/img/logo.svg', '/img/world.svg', '/img/icon-192.png', '/site.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(STATIC).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('hff-static-') && k !== STATIC).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function page(req) {
  const cache = await caches.open(PAGES);
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch(req, { signal: ctl.signal }); clearTimeout(t);
    if (res.ok && res.type === 'basic') cache.put(req.url.split('#')[0].split('?')[0], res.clone());
    return res;
  } catch (e) {
    return (await cache.match(req.url.split('#')[0].split('?')[0])) || (await caches.match(req, { ignoreSearch: true })) || (await caches.match('/offline.html', { ignoreSearch: true }));
  }
}
async function asset(req, ev) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req) || await cache.match(req, { ignoreSearch: true });
  const net = fetch(req).then(res => { if (res.ok && res.type === 'basic') cache.put(req, res.clone()); return res; }).catch(() => null);
  if (hit) { ev.waitUntil(net); return hit; }
  return (await net) || new Response('', { status: 504, statusText: 'Offline' });
}
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js') return;
  if (req.mode === 'navigate') return e.respondWith(page(req));
  e.respondWith(asset(req, e));
});
