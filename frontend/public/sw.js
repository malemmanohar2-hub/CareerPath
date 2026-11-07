/* CampusHire service worker.
 *
 *  - Precaches the app shell ('/' and '/offline.html', plus the tiny script its Retry button uses) when it installs.
 *  - /assets/* (Vite's hashed files, immutable by name): cache first.
 *  - Page navigations: network first, so people always get the newest build; when the network is down they get /offline.html.
 *  - It NEVER touches /api/* or any request that is not a GET. Sessions, CSRF cookies, live notifications (SSE),
 *    video-call signalling and every private response therefore always go straight to the server and are never stored.
 *
 * Bump VERSION to start a fresh cache; old caches of this app are deleted when the new worker activates.
 */
const VERSION = 'v1'
const CACHE_PREFIX = 'campushire-'
const SHELL_CACHE = `${CACHE_PREFIX}shell-${VERSION}`
const ASSET_CACHE = `${CACHE_PREFIX}assets-${VERSION}`
const SHELL_URLS = ['/', '/offline.html', '/offline.js']
const OFFLINE_URL = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_URLS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== SHELL_CACHE && k !== ASSET_CACHE).map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  )
})

/** True for requests this worker is allowed to answer: same-origin GETs outside /api. */
function handles(request) {
  if (request.method !== 'GET') return false
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return false
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return false
  return true
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSET_CACHE)
  const hit = await cache.match(request)
  if (hit) return hit
  const response = await fetch(request)
  if (response && response.ok && response.type === 'basic') cache.put(request, response.clone())
  return response
}

async function networkFirstPage(request) {
  try {
    return await fetch(request)
  } catch {
    const cache = await caches.open(SHELL_CACHE)
    return (await cache.match(OFFLINE_URL)) || new Response('You are offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } })
  }
}

/** The precached shell files (the offline page's own script, mainly): cache first, so the offline page works with no network. */
async function shellFile(request) {
  const cache = await caches.open(SHELL_CACHE)
  return (await cache.match(request)) || fetch(request)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (!handles(request)) return // not ours: the browser does its normal thing

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstPage(request))
    return
  }
  const { pathname } = new URL(request.url)
  if (pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request))
  } else if (SHELL_URLS.includes(pathname)) {
    event.respondWith(shellFile(request))
  }
})
