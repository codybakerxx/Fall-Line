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

// A pause-time snapshot for devices without a connected web inspector.
// Keep the screen overlay small and leave the detailed numbers in Settings.
export function timingPanel(stats, saver) {
  const data = stats.all()
  const rows = [
    ['frame', 'Play'], ['simulation', 'Physics'], ['scene', 'Scenery'],
    ['submit', 'Draw calls'], ['gpu', 'GPU'], ['board', 'Riding'],
    ['jump', 'Airborne'], ['air', 'Flight'], ['walk', 'Walking'],
    ['impact', 'Impact'], ['replay', 'Replay'], ['menu', 'Menu'],
  ].filter(([key]) => data[key]?.count).map(([key, label]) => {
    const { count, p50, p95, p99 } = data[key]
    return '<tr><th scope="row">' + label + '</th><td>' + count + '</td><td>' +
      [p50, p95, p99].map(t => t.toFixed(1)).join('</td><td>') + '</td></tr>'
  })
  const summary = data.frame ? data.frame.stalls + ' of the last ' + data.frame.count +
    ' play frames took over 50 ms.' : 'Start a run to measure play.'
  return '<details class="timings"><summary>Performance report</summary><p>' +
    (saver ? 'Battery saver · 30 fps' : 'Target · 60 fps') + '</p><p>' + summary + '</p>' +
    (rows.length ? '<table><caption>Time per sample in milliseconds</caption>' +
    '<thead><tr><th>Activity</th><th>Count</th><th>Median</th><th>P95</th><th>P99</th></tr></thead>' +
    '<tbody>' + rows.join('') + '</tbody></table><p>95% of samples finish within P95. Lower times are better.</p>' : '') +
    (!data.gpu ? '<p>GPU timing unavailable.</p>' : '') + '</details>'
}
