// Service worker: runs in the background between the app and the network.
// Every request the page makes passes through the 'fetch' handler below, and
// we decide per request type where the answer comes from.
//
//   /api/...     → network only. Ratings and teams must always be fresh, and
//                  caching them could show stale or someone else's data.
//   page (HTML)  → network first, cache as fallback: a new deploy shows up
//                  immediately; the cached copy only matters offline.
//   /assets/...  → cache first. Vite puts a content hash in these file names,
//                  so a given URL never changes and a cached copy is always
//                  right.
//   icons etc.   → cache, refreshed in the background.
//
// Bump VERSION to drop old caches (the activate step deletes them).
const VERSION = 'v1'
const CACHE = `kohot-${VERSION}`
const APP_SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/favicon.svg']

// Install: download the minimum needed to open the app offline.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)))
  self.skipWaiting() // activate right away instead of waiting for old tabs to close
})

// Activate: delete caches from older versions, take control of open pages.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kohot-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return // let the browser handle it
  if (url.pathname.startsWith('/api/')) return // never cache the API

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request))
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request))
  } else {
    event.respondWith(staleWhileRevalidate(request))
  }
})

async function networkFirst(request) {
  const cache = await caches.open(CACHE)
  try {
    const response = await fetch(request)
    if (response.ok) cache.put('/', response.clone()) // one SPA page serves every route
    return response
  } catch {
    return (await cache.match('/')) ?? Response.error()
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone())
  return response
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(request)
  const fresh = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone())
      return response
    })
    .catch(() => cached)
  return cached ?? fresh
}
