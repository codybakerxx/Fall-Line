// Bounded, per-activity samples. Percentiles are sorted only for reports.
export function distribution(samples) {
  const sorted = Array.from(samples).sort((a, b) => a - b)
  const at = q => sorted[Math.ceil(sorted.length * q) - 1] || 0
  return {
    count: sorted.length, p50: at(.5), p95: at(.95), p99: at(.99),
    stalls: sorted.filter(t => t > 50).length,
  }
}
export function frameStats(limit = 240) {
  const groups = new Map()
  function sample(name, ms) {
    if (!groups.has(name)) groups.set(name, { slots: new Float32Array(limit), n: 0 })
    const group = groups.get(name)
    group.slots[group.n++ % limit] = ms
  }
  function report(name) {
    const group = groups.get(name)
    return distribution(group ? group.slots.subarray(0, Math.min(limit, group.n)) : [])
  }
  return { sample, report, all: () => Object.fromEntries([...groups.keys()].map(name => [name, report(name)])) }
}

// Never wait on a graphics command. One sample per eight frames, with only
// one outstanding query. If a clock changes mid-query discard the result.
export function gpuClock(gl, sample) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  if (!ext) return null
  let pending, running = false, frame = 0
  function clear() {
    if (pending) gl.deleteQuery(pending)
    pending = null
  }
  return {
    begin() {
      if (++frame % 8 || gl.isContextLost()) return
      if (pending) {
        const ready = gl.getQueryParameter(pending, gl.QUERY_RESULT_AVAILABLE)
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) clear()
        else if (ready) {
          sample(gl.getQueryParameter(pending, gl.QUERY_RESULT) / 1e6)
          clear()
        } else return
      }
      if (gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return
      pending = gl.createQuery()
      if (!pending) return
      gl.beginQuery(ext.TIME_ELAPSED_EXT, pending)
      running = true
    },
    end() {
      if (!running) return
      gl.endQuery(ext.TIME_ELAPSED_EXT)
      running = false
    },
    dispose: clear,
  }
}
