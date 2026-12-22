// Only keep public pages for offline use. Let the browser manage hashed assets and API requests.
const CACHE_NAME = 'adf-shell-v2';
const pages = new Set(['/en', '/hi', '/en/emergency', '/hi/emergency']);

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([caches.delete('adf-shell-v1'), self.clients.claim()]));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !pages.has(url.pathname) || url.search) return;

  const live = fetch(request);
  event.waitUntil(live.then(response => {
    if (response.ok && !response.redirected) {
      const copy = response.clone();
      return caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
    }
  }).catch(() => {}));
  event.respondWith(live.catch(async () => (await caches.match(request)) || Response.error()));
});
