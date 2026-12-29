// This module runs on the lightweight download screen, without starting
// WebGL. Only a verified, complete cache is visible to the service worker.
const stateName = 'fall-line:state', prefix = 'fall-line:pack:'
const root = new URL('./', location.href)
const catalogURL = new URL('offline.json', root).href
const pendingURL = catalogURL + '?pending'
const urlFor = path => path === 'index.html' ? root.href : new URL(path, root).href
const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
  b => b.toString(16).padStart(2, '0')).join('')

// A Low selection has its own verified cache and commit receipt. Keep the
// full release ID separately for update comparisons and legacy installs.
export const releaseOf = catalog => catalog.release ?? catalog.version
export async function packFor(catalog, low) {
  if (!low || catalog.pack === 'low') return catalog
  const files = catalog.files.filter(f => !f.high)
  if (files.length === catalog.files.length) return catalog
  const version = await digest(new TextEncoder().encode(JSON.stringify({ release: catalog.version, files })))
  return { version, release: catalog.version, pack: 'low', files, bytes: sizeOf(files) }
}

let installedLow = false
export const lowOnly = () => installedLow && !navigator.onLine

export function parallelDownloads(connection) {
  if (connection?.saveData || /^(slow-2g|2g)$/.test(connection?.effectiveType) || connection?.downlink < 1) return 1
  if (connection?.type === 'cellular' || connection?.effectiveType === '3g' || connection?.downlink < 4) return 2
  return 3
}

export function supported() {
  try {
    return !!(window.isSecureContext && navigator.serviceWorker && window.caches && crypto.subtle)
  } catch {
    return false
  }
}

async function register() {
  const service = navigator.serviceWorker
  if (service.controller?.scriptURL === new URL('sw.js', root).href) return
  let timeout, changed
  try {
    await Promise.race([
      (async () => {
        await service.register('./sw.js', { scope: './', updateViaCache: 'none' })
        await service.ready
        if (!service.controller) await new Promise(resolve => {
          changed = resolve
          service.addEventListener('controllerchange', changed, { once: true })
        })
      })(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(Error('Could not enable offline play. Try again in Safari or Chrome.')), 20000)
      }),
    ])
  } finally {
    clearTimeout(timeout)
    if (changed) service.removeEventListener('controllerchange', changed)
  }
}

// End a stalled transfer even if the connection still claims to be online.
// Reset the timer on every chunk so a slow but working connection can finish.
async function transfer(url, file, signal, progress) {
  signal?.throwIfAborted()
  const request = new AbortController()
  const stop = () => request.abort()
  signal?.addEventListener('abort', stop, { once: true })
  let timeout
  function watch() {
    clearTimeout(timeout)
    timeout = setTimeout(stop, file ? 30000 : 10000)
  }
  try {
    watch()
    const response = await fetch(url, {
      cache: 'no-store', redirect: 'error', signal: request.signal, headers: { 'X-Fall-Line-Download': '1' },
    })
    if (response.status !== 200) throw Error('Download unavailable')
    if (!file) return await response.json()
    const reader = response.body?.getReader()
    if (!reader) return [await response.arrayBuffer(), response.headers]
    const bytes = new Uint8Array(file.bytes)
    let at = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      watch()
      if (at + value.length > file.bytes) {
        await reader.cancel()
        throw Error('Unexpected file size')
      }
      bytes.set(value, at)
      at += value.length
      progress(at)
    }
    if (at !== file.bytes) throw Error('Incomplete file')
    return [bytes, response.headers]
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', stop)
  }
}

export async function latest(signal) {
  const catalog = await transfer(catalogURL, null, signal)
  const { files, bytes, version } = catalog
  const paths = new Set()
  let total = 0
  for (const file of files) {
    if (!/^[\w./-]+$/.test(file.path) || file.path.startsWith('/') || file.path.includes('..') ||
        paths.has(file.path) || !Number.isInteger(file.bytes) || file.bytes < 1 || file.bytes > 25 * 1024 ** 2 ||
        !/^[a-f0-9]{64}$/.test(file.sha256) ||
        (file.revision !== undefined && (file.path !== 'world/groom.bin' ||
          typeof file.revision !== 'string' || !/^[a-f0-9]{16}$/.test(file.revision))))
      throw Error('Invalid game file')
    paths.add(file.path)
    total += file.bytes
  }
  if (!paths.has('index.html') || !paths.has('world/places.json') || catalog.pack || catalog.release || total !== bytes ||
      version !== await digest(new TextEncoder().encode(JSON.stringify(files)))) throw Error('Incomplete release')
  for (const { path, high } of files) if (high) {
    const required = /^(pilot|rider)-hi\.glb$/.test(path) ? path.replace('-hi.glb', '.glb')
      : /^(pilot|world)\/.+\.webp$/.test(path) ? path.replace('.webp', '-low.webp') : null
    if (!required || !paths.has(required)) throw Error('Incomplete Low pack')
  }
  return catalog
}

export async function saved() {
  const [ready, pending] = await Promise.all([catalogURL, pendingURL].map(async key => {
    const record = await caches.match(key, { cacheName: stateName })
    return record ? record.json() : null
  }))
  // The page may have closed between committing and clearing the pending receipt.
  installedLow = ready?.pack === 'low'
  return { ready, pending: pending?.version === ready?.version ? null : pending }
}

async function present(cache, files) {
  const keys = new Set((await cache.keys()).map(req => req.url))
  return new Set(files.filter(f => keys.has(urlFor(f.path))))
}

function sizeOf(files) {
  let size = 0
  for (const f of files) size += f.bytes
  return size
}

async function scan(catalog) {
  if (!catalog || !(await caches.has(prefix + catalog.version))) return 0
  const cache = await caches.open(prefix + catalog.version)
  return sizeOf(await present(cache, catalog.files))
}

// Reconnect, focus and visibility events often arrive together. Only the
// passive title badge can reuse a recent success. Installation, repair and
// the commit check always read the current contents of Cache Storage.
let recent
export function inventory(catalog, badge = false) {
  if (!badge) return scan(catalog)
  if (recent?.version === catalog.version && performance.now() < recent.until) return recent.result
  const result = scan(catalog)
  recent = { version: catalog.version, until: performance.now() + 60000, result }
  result.then(size => {
    if (size !== catalog.bytes && recent?.result === result) recent = null
  }, () => { if (recent?.result === result) recent = null })
  return result
}

const lock = async task => navigator.locks
  ? navigator.locks.request('fall-line:download', { ifAvailable: true }, held => {
    if (!held) throw Error('A download is running in another tab.')
    return task()
  })
  : task()

async function prune(keep) {
  for (const name of await caches.keys()) {
    if (name.startsWith(prefix) && !keep.includes(name.slice(prefix.length))) await caches.delete(name)
  }
}

export const removePack = () => lock(async () => {
  await caches.delete(stateName)
  installedLow = false
  recent = null
  await prune([])
})

export const versionedAsset = path => path.startsWith('assets/') ||
  /^world\/(?:rock-|ice-fine-[\w-]+-|(?:ice|stone)-core-)[a-f0-9]{16}\.(?:bin|json)$/.test(path)

// Keep the current pack at its ordinary URLs, including for older workers.
// Only changed files need a second key to finish a run across an update.
function worldRevision(file) {
  if (!file) return null
  if (file.path === 'world/groom.bin') return file.revision ?? null
  return file.sha256.slice(0, 16)
}
export function previousWorld(record) {
  const prior = record?.headers.get('X-Fall-Line-Previous')
  return prior ? JSON.parse(prior) : null
}

export function download(catalog, signal, report, background = false) {
  return lock(async () => {
    if (!background) await register()
    signal.throwIfAborted()
    const { ready, pending } = await saved()
    const { version, bytes, files } = catalog
    const old = new Map(ready?.files.map(f => [f.path, f.sha256]))
    if (background) {
      // Only refresh an existing, complete download. Respect a pause and
      // leave large updates or repairs to the progress screen.
      if (!ready || pending || version === ready.version || ready.pack !== catalog.pack) return false
      const changed = files.filter(f => old.get(f.path) !== f.sha256)
      if (sizeOf(changed) > 8 * 1024 ** 2 || await inventory(ready) !== ready.bytes) return false
    }
    const state = await caches.open(stateName)
    // Repair and adding High to the same release must keep the old URLs.
    const sameRelease = ready && releaseOf(ready) === releaseOf(catalog)
    const retained = sameRelease ? previousWorld(await state.match(catalogURL)) : null
    const earlier = Object.create(null)
    if (ready?.version === version) Object.assign(earlier, retained)
    const receipt = () => new Response(JSON.stringify(catalog), {
      headers: {
        'Content-Type': 'application/json', 'X-Fall-Line-Version': version, 'X-Fall-Line-Release': releaseOf(catalog),
        ...(Object.keys(earlier).length ? { 'X-Fall-Line-Previous': JSON.stringify(earlier) } : {}),
      },
    })
    if (!background) await state.put(pendingURL, receipt())
    await prune([version, ready?.version])
    const dest = await caches.open(prefix + version)
    const previous = ready && ready.version !== version ? await caches.open(prefix + ready.version) : null
    // Count finished files while they are rechecked so Resume doesn't
    // appear to start over. Only verified bytes can complete the install.
    const cached = await present(dest, files)
    let remaining = sizeOf(cached), verified = 0
    // One large terrain tile at a time. Parallelize the many small photos.
    const live = new Map()
    let inFlight = 0
    const progress = (f, n) => {
      if (background) return
      inFlight += n - (live.get(f) ?? 0)
      if (n) live.set(f, n)
      else live.delete(f)
      report(verified + remaining + inFlight, bytes, f.path)
    }
    const stop = new AbortController()
    const cancel = () => stop.abort()
    signal.addEventListener('abort', cancel, { once: true })
    const save = async f => {
      signal.throwIfAborted()
      stop.signal.throwIfAborted()
      const url = urlFor(f.path)
      // The resume inventory already told us which keys can be present.
      // A fresh install needs no per-file destination lookups.
      const prior = cached.has(f) && await dest.match(url)
      const copy = prior || (previous && old.get(f.path) === f.sha256 && await previous.match(url))
      let stored = false
      if (copy) {
        const data = await copy.arrayBuffer()
        if (data.byteLength === f.bytes && await digest(data) === f.sha256) {
          if (!prior) await dest.put(url, new Response(data, { headers: copy.headers }))
          stored = true
        } else if (prior) await dest.delete(url)
      }
      if (cached.has(f)) remaining -= f.bytes
      if (!stored) {
        if (background && old.get(f.path) === f.sha256) throw Error('Needs repair')
        stop.signal.throwIfAborted()
        const [data, headers] = await transfer(url, f, stop.signal, n => progress(f, n))
        if (data.byteLength !== f.bytes || await digest(data) !== f.sha256) {
          throw Error('A file changed during download. Retry to get the latest game.')
        }
        stop.signal.throwIfAborted()
        // The fetch stream is already decoded. Carrying Content-Encoding
        // into a new response would decode a second time in some browsers.
        await dest.put(url, new Response(data, {
          headers: { 'Content-Type': headers.get('content-type') || 'application/octet-stream' },
        }))
      }
      verified += f.bytes
      progress(f, 0)
    }
    try {
      const small = files.filter(f => f.bytes <= 512 * 1024)
      const next = async () => {
        while (small.length) await save(small.shift())
      }
      const jobs = Array.from({ length: parallelDownloads(navigator.connection) }, next)
      try { await Promise.all(jobs) }
      catch (e) {
        cancel()
        await Promise.allSettled(jobs)
        throw e
      }
      for (const f of files) if (f.bytes > 512 * 1024) await save(f)
      if (verified !== bytes || await inventory(catalog) !== bytes) throw Error('Some files could not be saved.')
      signal.throwIfAborted()
      if (!background && !navigator.serviceWorker.controller) throw Error('Offline mode is unavailable in this browser.')
      if (previous) {
        // A tab already riding can still import the previous build's lazy
        // chunks after the switch. Keep one generation of those hashes.
        const current = new Map(files.map(f => [f.path, f]))
        for (const file of ready.files) {
          signal.throwIfAborted()
          const { path } = file, next = current.get(path)
          if (versionedAsset(path)) {
            if (next) continue
            const url = urlFor(path), prior = await previous.match(url)
            if (prior) await dest.put(url, prior)
          } else if (path.startsWith('world/') && file.sha256 !== next?.sha256) {
            const url = urlFor(path), prior = await previous.match(url)
            if (!prior) continue
            const from = worldRevision(file)
            await dest.put(url + '?v=' + (from ?? 'legacy'), prior)
            earlier[path] = [from, worldRevision(next)]
          }
        }
        // An upgrade from Low to All graphics changes caches but does
        // not retire the previous release. Its lazy chunks and terrain
        // pages were copied as extras and are absent from ready.files.
        if (sameRelease) {
          for (const { url } of await previous.keys()) {
            if (!url.startsWith(root.href)) continue
            const path = url.slice(root.href.length)
            if (current.has(path) || old.has(path) || !versionedAsset(path)) continue
            signal.throwIfAborted()
            const prior = await previous.match(url)
            if (prior) await dest.put(url, prior)
          }
        }
        for (const [path, pair] of Object.entries(retained ?? {})) {
          signal.throwIfAborted()
          const url = urlFor(path) + '?v=' + (pair[0] ?? 'legacy')
          const prior = await previous.match(url)
          if (prior) {
            await dest.put(url, prior)
            earlier[path] = pair
          }
        }
        signal.throwIfAborted()
      }
      await state.put(catalogURL, receipt())
      installedLow = catalog.pack === 'low'
      recent = null
      // An interruption during cleanup must not mark the committed copy as failed.
      await state.delete(pendingURL).catch(() => {})
      await prune([version]).catch(() => {})
      return true
    } finally {
      signal.removeEventListener('abort', cancel)
    }
  })
}
