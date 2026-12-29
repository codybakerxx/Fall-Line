import { download, latest, saved, packFor, releaseOf, previousWorld } from './download.js'

// Each release embeds its catalog version in the worker. A browser with
// the old cache-first worker can upgrade even before it loads the new UI.
const root = new URL(self.registration.scope)
const catalog = new URL('offline.json', root).href
let updating
async function refresh() {
  const network = navigator.connection
  if (!navigator.onLine || network?.saveData || network?.type === 'cellular' || !navigator.locks) return
  const { ready, pending } = await saved()
  if (!ready || pending || releaseOf(ready) === __PACK_VERSION__) return
  const next = await latest()
  if (next.version !== __PACK_VERSION__) return
  const pack = await packFor(next, ready.pack === 'low')
  const done = await download(pack, new AbortController().signal, () => {}, true)
  if (done) {
    for (const page of await self.clients.matchAll({ includeUncontrolled: true }))
      page.postMessage('fall-line:updated')
  }
}
function check() {
  // Never delay a ride or disable the saved copy on flaky airport Wi-Fi.
  return updating ??= refresh().catch(() => {}).finally(() => { updating = null })
}
self.addEventListener('install', event => event.waitUntil(check().then(() => self.skipWaiting())))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('message', event => {
  if (event.data === 'fall-line:check') event.waitUntil(check())
})

// A burst of asset requests shares just the outstanding receipt read.
// Forget it as soon as it resolves, including a miss or storage error.
// A subsequent launch or repair always observes the current installation.
let reading
function receipt() {
  return reading ??= caches.match(catalog, { cacheName: 'fall-line:state' })
    .finally(() => { reading = null })
}

async function serve(request, key, installer, path, revision) {
  try {
    const record = await receipt()
    const version = record?.headers.get('X-Fall-Line-Version')
    if (version) {
      // A tab may still be loading the previous ride's binary and index.
      // Only old groomers lacked a recorded input revision on disk.
      if (revision && path.startsWith('world/')) {
        const pair = previousWorld(record)?.[path]
        if (pair && (pair[0] === revision || (!pair[0] && pair[1] && pair[1] !== revision)))
          key += '?v=' + (pair[0] ?? 'legacy')
      }
      const saved = await caches.match(key, { cacheName: 'fall-line:pack:' + version, ignoreVary: true })
      // An old entry point may import an evicted chunk that no longer
      // exists online. Keep the repair screen reachable after a deploy.
      if (installer && (record.headers.get('X-Fall-Line-Release') ?? version) !== __PACK_VERSION__ && navigator.onLine) {
        try {
          const current = await fetch(request, { cache: 'no-store', signal: AbortSignal.timeout(3000) })
          if (current.ok && current.headers.get('content-type')?.includes('text/html')) return current
        } catch { /* The saved installer still works on flaky Wi-Fi. */ }
      }
      if (saved) return saved
      // Optional graphics must not hang a saved Low start on captive Wi-Fi.
      // An interrupted High load can fall back to the installed textures.
      const low = (record.headers.get('X-Fall-Line-Release') ?? version) !== version
      if (low && /^(?:(?:world|pilot)\/.+\.webp|(?:rider|pilot)-hi\.glb)$/.test(path) && AbortSignal.timeout)
        return fetch(request, { signal: AbortSignal.timeout(15000) })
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
  const installer = shell && request.mode === 'navigate' && url.searchParams.has('download')
  if (shell && request.mode === 'navigate' && !installer) event.waitUntil(check())
  event.respondWith(serve(request, shell ? root.href : url.origin + url.pathname, installer, path, url.searchParams.get('v')))
})
