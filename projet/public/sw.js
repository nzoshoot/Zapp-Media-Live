// Seulement un filet : si le PC ne répond pas à l'ouverture, une page d'aide au lieu d'un écran noir.
// L'appli elle-même n'est jamais gardée en mémoire : toujours la version du PC.
const C = 'zapp-aide-2', AIDE = '/hors-ligne.html';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.add(new Request(AIDE, { cache: 'reload' })))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== C).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate' || new URL(e.request.url).pathname !== '/') return;
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 6000);
  e.respondWith(fetch(e.request.url, { signal: stop.signal, cache: 'no-store' }).then((r) => { clearTimeout(t); return r; }).catch(() => caches.match(AIDE).then((r) => r || Response.error())));
});
