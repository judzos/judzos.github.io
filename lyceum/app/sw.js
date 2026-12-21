const cacheName = 'lyceum-387c2dd918633cda'
const files = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './manifest.webmanifest',
  './192.png',
  './512.png',
  './180.png',
]
const assets = new Set(files.map((path) => new URL(path, self.registration.scope).href))
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(files.map((f) => new Request(f, { cache: 'reload' })))),
  ),
)
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('lyceum-') && key !== cacheName) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  ),
)
self.addEventListener('fetch', (event) => {
  // A lesson's #route uses the same cached app shell as the home page.
  const url = event.request.url.split('#')[0]
  if (event.request.method !== 'GET' || !assets.has(url)) return
  event.respondWith(
    caches.open(cacheName).then(async (cache) => (await cache.match(url)) || fetch(event.request)),
  )
})
