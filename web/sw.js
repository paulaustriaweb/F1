// Keeps a copy of the game on the device so it opens without internet. The network is always asked first, so updates arrive by themselves.
const STORE = 'apex26', FILES = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(STORE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url), home = new URL('./', self.registration.scope), page = q.mode === 'navigate'; if (q.method !== 'GET' || u.origin !== home.origin) return;
  if (page && u.pathname !== home.pathname && u.pathname !== home.pathname + 'index.html') return; const key = page ? home.href : u.origin + u.pathname;
  const net = caches.open(STORE).then(async c => { const r = await fetch(q); if (r.ok && !r.redirected && r.type === 'basic' && (page || await c.match(key))) await c.put(key, r.clone()); return r; }); e.waitUntil(net.catch(() => { }));
  e.respondWith((async () => {
    const old = await (await caches.open(STORE)).match(key); if (!old) return net;
    return Promise.race([net.then(r => r.status >= 500 ? old : r, () => old), new Promise(r => setTimeout(r, 3000, old))]); // a very slow connection gets the saved copy
  })());
});
