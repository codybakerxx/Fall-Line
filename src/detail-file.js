// Shared by the loader worker and its fallback. Stop a stalled transfer,
// but keep decompression separate from the network deadline.
export async function readDetail(url, signal) {
  if (signal.aborted) throw signal.reason
  const timeout = new AbortController()
  const abort = () => timeout.abort()
  signal.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, 30000)
  let blob
  try {
    const response = await fetch(url, { signal: timeout.signal, priority: 'low' })
    if (!response.ok) throw Error(url + ' unavailable')
    blob = await response.blob()
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
  if (signal.aborted) throw signal.reason
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
