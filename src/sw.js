// The build fills in the version and file list.
const CACHE = 'passnotes-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all(FILES.map(async (url) => {
    const res = await fetch(url, { cache: 'reload' });
    if (!res.ok) throw new Error(`Could not store ${url}`);
    // Some hosts redirect page addresses; browsers reject a stored redirect, so keep a plain copy.
    await cache.put(url, res.redirected ? new Response(await res.blob(), { headers: res.headers }) : res);
  }));
})()));

// A new version waits until the old one is closed, so an open page never loses files it still needs.
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('passnotes-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith((async () => (await (await caches.open(CACHE)).match(event.request, { ignoreSearch: true, ignoreVary: true })) ?? fetch(event.request))());
});
