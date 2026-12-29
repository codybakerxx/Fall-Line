// Hold only the compressed file while earlier parts of the world are built.
// A speculative miss must not reject startup. Retry via the regular loader.
export function staging(fetchFile = (url, options) => fetch(url, options)) {
  const waiting = new Map()
  function start(url) {
    if (waiting.has(url)) return
    const controller = new AbortController()
    const result = fetchFile(url, { priority: 'low', signal: controller.signal })
      .then(r => r.ok ? r.blob() : null)
      .catch(() => null)
    waiting.set(url, { controller, result })
  }
  function take(url) {
    const entry = waiting.get(url)
    waiting.delete(url)
    return entry?.result
  }
  function clear() {
    // A job already taken by a loader now belongs to that loader.
    for (const entry of waiting.values()) entry.controller.abort()
    waiting.clear()
  }
  return { start, take, clear }
}

// Load the winter outfit only for a snow start or an explicit choice.
// The GLB is self-contained. Keep object URLs local to their decoding job.
const winter = staging()
export const riderPath = tier => tier ? './rider-hi.glb' : './rider.glb'
export function warmWinter(tier) {
  winter.start(riderPath(tier))
  for (const file of ['snow', 'snow-n', 'snow-s'])
    winter.start('./pilot/' + file + (tier ? '' : '-low') + '.webp')
}
export const clearWinter = winter.clear

export async function winterFile(path, decode) {
  const pending = winter.take(path)
  const blob = pending && await pending
  if (!blob) return decode(path)
  const url = URL.createObjectURL(blob)
  try {
    return await decode(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}
