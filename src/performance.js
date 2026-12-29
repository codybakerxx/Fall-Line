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
  return { sample, report, reset: () => groups.clear(), all: () => Object.fromEntries([...groups.keys()].map(name => [name, report(name)])) }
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
export function timingPanel(stats, saver, log) {
  const data = stats.all()
  const rows = [
    ['frame', 'Play'], ['simulation', 'Physics'], ['scene', 'Scenery'],
    ['submit', 'CPU submit'], ['gpu', 'GPU'], ['board', 'Riding'],
    ['jump', 'Airborne'], ['air', 'Flight'], ['walk', 'Walking'],
    ['impact', 'Impact'], ['replay', 'Replay'], ['menu', 'Menu'],
  ].filter(([key]) => data[key]?.count).map(([key, label]) => {
    const { count, p50, p95, p99 } = data[key]
    return '<tr><th scope="row">' + label + '</th><td>' + count + '</td><td>' +
      [p50, p95, p99].map(t => t.toFixed(1)).join('</td><td>') + '</td></tr>'
  })
  const summary = data.frame ? data.frame.stalls + ' of the last ' + data.frame.count +
    ' play frames took over 50 ms.' : 'Start a run to measure play.'
  const minutes = log?.minutes()
  const compare = minutes?.length ? '<p class="playTime">' + minutes.map(s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')).join('<br>') + '</p>' : ''
  return '<details class="timings"><summary>Performance report</summary><p>' +
    (saver ? 'Battery saver · 30 fps' : 'Target · 60 fps') + '</p><p>' + summary + '</p>' +
    (rows.length ? '<table><caption>Time per sample in milliseconds</caption>' +
    '<thead><tr><th>Activity</th><th>Count</th><th>Median</th><th>P95</th><th>P99</th></tr></thead>' +
    '<tbody>' + rows.join('') + '</tbody></table><p>95% of samples finish within P95. Lower times are better.</p>' : '') +
    (!data.gpu ? '<p>GPU timing unavailable.</p>' : '') + compare +
    (rows.length ? '<div class="timingActions"><button id="copyTimes">Copy report</button>' +
      '<button id="resetTimes">Clear samples</button></div><p id="copyStatus" role="status"></p>' +
      '<textarea hidden readonly aria-label="Performance report text"></textarea>' : '') + '</details>'
}

function percentile(row, q) {
  let n = Math.ceil(row.frames * q)
  for (let i = 0; i < 1000; i++) if ((n -= row.bins[i]) <= 0) return (i / 2).toFixed(1)
  return '≥499.75'
}

// Keep one short histogram per recent start. Even if the rider crosses a
// finish and restarts, only compare like equipment and power settings.
// The first and latest whole minutes become text, not a history of frames.
function minuteSummary(row) {
  const stalls = (100 * row.stalls / row.frames).toFixed(1)
  const pixels = row.min === row.max ? row.low : row.low + '–' + row.high
  return 'Min ' + row.count + ' · ' + percentile(row, .95) + ' ms P95 · ' + stalls + '% over 50 ms · ' + pixels
}

function sampleWindow(row, ms, width, height) {
  row.elapsed += ms
  row.frames++
  if (ms > 50) row.stalls++
  row.longest = Math.max(row.longest, ms)
  row.bins[Math.min(1000, Math.round(ms * 2))]++
  const pixels = width * height
  if (pixels < row.min) {
    row.min = pixels
    row.low = width + '×' + height
  }
  if (pixels > row.max) {
    row.max = pixels
    row.high = width + '×' + height
  }
}

function interval(start, gear, saver, from) {
  return { start, gear, saver, from, elapsed: 0, frames: 0, stalls: 0, longest: 0,
    min: Infinity, max: 0, bins: new Uint32Array(1001) }
}

// Keep a long run measurable without recording a frame history. Preserve
// the first window for comparison with the last five. The intervals cover
// play only. A new start, gear choice or power mode gets its own window.
export function playLog() {
  const windows = [], runs = []
  let total = 0
  function record(ms, start, gear, saver, width, height) {
    if (!(ms > 0 && Number.isFinite(ms))) return
    let row = windows.at(-1)
    if (!row || row.elapsed >= 300000 || start !== row.start || gear !== row.gear || saver !== row.saver) {
      if (windows.length === 6) windows.splice(1, 1)
      row = interval(start, gear, saver, total)
      windows.push(row)
      const at = runs.findIndex(r => r.start === start && r.gear === gear && r.saver === saver)
      if (at >= 0) runs.unshift(runs.splice(at, 1)[0])
      else {
        if (runs.length >= 8) runs.pop()
        runs.unshift({ ...interval(start, gear, saver, 0), count: 0 })
      }
    }
    total += ms
    sampleWindow(row, ms, width, height)
    const run = runs[0]
    sampleWindow(run, ms, width, height)
    if (run.elapsed >= 60000) {
      run.count += Math.floor(run.elapsed / 60000)
      run.last = minuteSummary(run)
      run.first ??= run.last
      run.elapsed %= 60000
      run.frames = run.stalls = run.longest = run.max = 0
      run.min = Infinity
      run.bins.fill(0)
    }
  }
  function minutes(current = runs[0]) {
    if (!current) return []
    const gear = current.gear === 'board' ? 'Snowboard' : current.gear === 'ski' ? 'Skis' : current.gear
    const label = [current.start, gear, current.saver ? 'battery saver' : 'normal power'].join(' · ') + ' · ' +
      (current.count * 60 + Math.floor(current.elapsed / 1000)) + ' s played'
    if (!current.count) return [label, 'Compare full minutes after two minutes of play.']
    return [label, current.first, ...(current.count > 1 ? [current.last] : [])]
  }
  function comparisons() {
    // A chairlift or a short walk back to the menu must not replace
    // the completed comparisons in the copied report.
    return runs.flatMap((row, i) => i && !row.count ? [] : minutes(row))
  }
  function lines() {
    return windows.map(row => {
      const pixels = row.min === row.max ? row.low : row.low + '–' + row.high
      return [(row.from / 1000).toFixed(1) + 's', row.start, row.gear, row.saver ? 'Saver' : 'Normal',
        pixels, (row.elapsed / 1000).toFixed(1) + 's', row.frames, (row.frames * 1000 / row.elapsed).toFixed(1),
        percentile(row, .5), percentile(row, .95), percentile(row, .99), row.stalls, row.longest.toFixed(1)].join(' | ')
    })
  }
  return { record, lines, minutes, comparisons, reset() { windows.length = runs.length = 0; total = 0 } }
}

export function timingText(stats, log, preset) {
  const lines = ['Fall Line · ' + preset, 'Play windows · first and five most recent · times in ms',
    'Offset | Start | Gear | Power | Render size | Duration | Frames | FPS | Median | P95 | P99 | Over 50 | Worst',
    ...log.lines(), '', ...log.comparisons(), '', 'Recent samples · up to 240 per category · times in ms',
    'Category | Count | Median | P95 | P99 | Over 50']
  for (const [name, { count, p50, p95, p99, stalls }] of Object.entries(stats.all()))
    lines.push([name, count, p50.toFixed(1), p95.toFixed(1), p99.toFixed(1), stalls].join(' | '))
  return lines.join('\n')
}
