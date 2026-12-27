// The download screen publishes a single pointer after verifying every file.
// An interrupted update never replaces the last playable mountain.
const root = new URL(self.registration.scope)
const catalog = new URL('offline.json', root).href
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))

async function serve(request, key) {
  try {
    const record = await caches.match(catalog, { cacheName: 'fall-line:state' })
    const version = record?.headers.get('X-Fall-Line-Version')
    if (version) {
      const saved = await caches.match(key, { cacheName: 'fall-line:pack:' + version, ignoreVary: true })
      if (saved) return saved
    }
  } catch {
    // Storage can become unavailable even after a successful install.
  }
  return fetch(request)
}

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('X-Fall-Line-Download') || request.headers.has('Range')) return
  const url = new URL(request.url)
  if (!url.href.startsWith(root.href)) return
  const path = url.pathname.slice(root.pathname.length)
  // The catalog and worker are release checks. Never answer from an old pack.
  if (path === 'sw.js' || path === 'offline.json') return
  // Keep the real URL (including start, quality and line) in the browser.
  // Unknown routes still go to the normal 404 page.
  const shell = path === '' || path === 'index.html'
  if (!shell && request.mode === 'navigate') return
  event.respondWith(serve(request, shell ? root.href : url.origin + url.pathname))
})
