import { worldURL } from './world-url.js'

// Only optional surface detail travels here. Collision, entrances and
// silhouettes are part of the initial survey, even with the network down.
function pageLoader() {
  let worker, idle, serial = 0, disabled = false
  const waiting = new Map()
  const local = async blob => new Uint8Array(await new Response(
    blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  function stop() {
    clearTimeout(idle)
    worker?.terminate()
    worker = null
    for (const finish of waiting.values()) finish()
  }
  function fallback() {
    disabled = true
    stop()
  }
  function decode(blob, rock, signal) {
    if (disabled || typeof Worker === 'undefined') return local(blob)
    clearTimeout(idle)
    try {
      if (!worker) {
        worker = new Worker(new URL('./inflate.worker.js', import.meta.url), { type: 'module' })
        worker.onmessage = ({ data: { id, data } }) => waiting.get(id)?.(data)
        worker.onerror = worker.onmessageerror = fallback
      }
      const id = ++serial
      worker.postMessage({ id, blob, rock })
      return new Promise((resolve, reject) => {
        // Aborting a fetch after blob() cannot cancel a posted worker job.
        // Free the slot immediately and ignore a late reply. If a worker
        // silently hangs, retry its live jobs locally and retire the worker.
        const timer = setTimeout(fallback, 10000)
        const cancel = () => finish()
        function finish(data) {
          clearTimeout(timer)
          signal.removeEventListener('abort', cancel)
          waiting.delete(id)
          if (worker && !waiting.size) idle = setTimeout(stop, 10000)
          if (signal.aborted) reject(signal.reason)
          else resolve(data ?? local(blob))
        }
        waiting.set(id, finish)
        signal.addEventListener('abort', cancel, { once: true })
      })
    } catch {
      fallback()
      return local(blob)
    }
  }
  return async (name, signal, rock) => {
    const timeout = new AbortController()
    const abort = () => timeout.abort()
    signal.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, 30000)
    try {
      const response = await fetch(worldURL(name), { signal: timeout.signal, priority: 'low' })
      if (!response.ok) throw Error(name + ' unavailable')
      const blob = await response.blob()
      if (signal.aborted) throw signal.reason
      return decode(blob, rock, signal)
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
  }
}

const MiB = 1024 * 1024
export function detailStream({ low = true, parallel = 2, load = pageLoader(), wake, now = () => performance.now() } = {}) {
  const pages = new Map(), active = new Set(), limit = (low ? 16 : 32) * MiB
  const ahead = { x: 0, y: 0, z: 0 }, previous = { ...ahead }, lead = { ...ahead }
  let frame = 0, last = NaN, resident = 0, pending = 0, failures = 0, cancelled = 0, installed = 0
  function begin(position, time) {
    frame++
    const dt = time - last
    last = time
    const dx = position.x - previous.x, dy = position.y - previous.y, dz = position.z - previous.z
    const distance = Math.hypot(dx, dy, dz)
    // Never extrapolate a teleport, menu orbit jump or a replay seek.
    const scale = dt > 0 && dt < .4 && distance < 180 * dt + .5 ? Math.min(1.6 / dt, 225 / distance) : 0
    // Use a steadier, longer forecast only for optional formation detail.
    // Dampen small chase-camera swings so they don't churn pending requests.
    const far = scale ? Math.min(3 / dt, 320 / distance) : 0,
      blend = far && distance > 0 ? 1 - Math.exp(-dt / .11) : 1
    lead.x += (dx * far - lead.x) * blend
    lead.y += (dy * far - lead.y) * blend
    lead.z += (dz * far - lead.z) * blend
    ahead.x = (previous.x = position.x) + dx * scale
    ahead.y = (previous.y = position.y) + dy * scale
    ahead.z = (previous.z = position.z) + dz * scale
  }
  function want(name, priority, install, evict, rock) {
    let page = pages.get(name)
    if (!page) {
      page = { name, install, evict, rock, state: 'queued', retry: 0 }
      pages.set(name, page)
    }
    page.priority = page.frame === frame ? Math.min(page.priority, priority) : priority
    page.frame = frame
    page.seen = now()
  }
  function discard(page) {
    pages.delete(page.name)
    if (page.state === 'ready') {
      page.evict()
      resident -= page.size
    } else if (page.state === 'pending') pending -= page.size
    else if (page.state === 'loading') {
      page.controller.abort()
      cancelled++
    }
  }
  function fail(page) {
    page.state = 'queued'
    page.retry = now() + 15000
    failures++
  }
  function start(page) {
    page.state = 'loading'
    const controller = page.controller = new AbortController()
    const job = load(page.name, controller.signal, page.rock).then(bytes => {
      // A cancelled fetch, or a transfer already in flight, can still finish.
      if (pages.get(page.name) !== page) return
      page.state = 'pending'
      page.bytes = bytes
      pending += page.size = bytes.byteLength
    }).catch(() => {
      if (!controller.signal.aborted) fail(page)
    }).finally(() => {
      active.delete(job)
      // Also wake after a cancellation or error if it freed a slot for
      // another request. A failed page waiting for retry cannot spin.
      if (wake && (pending || closest('queued', now()))) wake()
    })
    active.add(job)
  }
  function closest(state, clock) {
    let next
    for (const p of pages.values()) {
      if (p.frame === frame && p.state === state && p.retry <= clock &&
          (!next || p.priority < next.priority)) next = p
    }
    return next
  }
  function end() {
    const clock = now()
    for (const page of pages.values()) {
      if (page.frame !== frame && (page.state !== 'ready' || clock - page.seen >= 8000)) discard(page)
    }
    // Publish one page per draw. Three then uploads only the newly visible
    // meshes. Decode at most two more while waiting for the next frame.
    const page = closest('pending', clock)
    if (page) {
      pending -= page.size
      try {
        page.install(page.bytes)
        page.state = 'ready'
        resident += page.size
        installed++
      } catch (error) {
        fail(page)
        console.warn('Could not show detail for ' + page.name, error)
      }
      page.bytes = null
      // Mesh selection runs before installation, including on a still map.
      wake?.()
    }
    while (resident > limit) {
      let oldest
      for (const p of pages.values()) if (p.frame !== frame && (!oldest || p.seen < oldest.seen)) oldest = p
      if (!oldest) break
      discard(oldest)
    }
    while (active.size < parallel && pending < 2 * MiB) {
      const next = closest('queued', clock)
      if (!next) break
      start(next)
    }
  }
  const report = () => ({ resident, pending, failures, cancelled, installed, active: active.size, pages: pages.size })
  async function settle() {
    // Deterministic harness only. Real frames never block on a detail fetch.
    do {
      await Promise.all(active)
      end()
    } while (active.size || pending)
    return report()
  }
  return { begin, want, end, ahead, lead, report, settle }
}
