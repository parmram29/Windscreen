/*
 * Windscreen offline worker. The bus network never changes between releases, so once a rider has
 * opened the app it keeps working with no signal: pages and assets are served from the cache and
 * refreshed in the background. Bump VERSION to drop everything older.
 */
const VERSION = 'v5';
const CACHE = `windscreen-${VERSION}`;
const SHELL = [
  '/',
  '/taxi',
  '/bus',
  '/bus/routes',
  '/drive',
  '/drive/verify',
  '/drivers',
  '/account',
  '/icon.svg',
  '/icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Only same-origin GETs. Anything else (a future API, payments) always goes to the network.
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Sign-in redirects, the API and shared-trip links are never cached: they depend on who is asking.
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/auth/') ||
    url.pathname.startsWith('/ride/')
  )
    return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
      const network = fetch(request)
        .then((response) => {
          if (response.ok) void cache.put(request, response.clone());
          return response;
        })
        .catch(() => undefined);
      if (cached) {
        void network;
        return cached;
      }
      return (await network) ?? (await cache.match('/')) ?? Response.error();
    }),
  );
});
