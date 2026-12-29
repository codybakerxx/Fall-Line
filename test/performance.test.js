import { test } from 'node:test'
import assert from 'node:assert/strict'
import { frameStats, gpuClock } from '../src/performance.js'

test('percentiles use only the latest frames in each activity', () => {
  const stats = frameStats(100)
  stats.sample('snow', 300)
  stats.sample('jump', 80)
  for (let i = 100; i > 0; i--) stats.sample('snow', i)
  assert.deepEqual(stats.report('snow'), { count: 100, p50: 50, p95: 95, p99: 99, stalls: 50 })
  assert.equal(stats.report('jump').p95, 80)
  assert.equal(stats.report('empty').p95, 0)
})
test('unavailable, pending and disjoint GPU results never count as render time', () => {
  assert.equal(gpuClock({ getExtension: () => null }), null)
  let ready = false, disjoint = false, queries = 0
  const samples = []
  const clock = gpuClock({
    getExtension: () => ({}), isContextLost: () => false,
    createQuery: () => ++queries, deleteQuery() {}, getQuery: () => null,
    beginQuery() {}, endQuery() {}, getParameter: () => disjoint,
    QUERY_RESULT_AVAILABLE: 1, getQueryParameter: (_, key) => key === 1 ? ready : 14500000,
  }, ms => samples.push(ms))
  const tick = () => { for (let i = 0; i < 8; i++) { clock.begin(); clock.end() } }
  tick()
  tick()
  assert.equal(queries, 1)
  ready = disjoint = true
  tick()
  assert.equal(samples.length, 0)
  disjoint = false
  tick()
  assert.deepEqual(samples, [14.5])
})

test('on-device report keeps slow frames separate from optional GPU timing', async () => {
  const { timingPanel, frameStats } = await import('../src/performance.js')
  const stats = frameStats(3)
  assert.match(timingPanel(stats, false), /Start a run/)
  for (const ms of [54, 16, 19, 51]) stats.sample('frame', ms)
  const panel = timingPanel(stats, true)
  assert.match(panel, /30 fps/)
  assert.match(panel, /1 of the last 3 play frames/)
  assert.match(panel, /GPU timing unavailable/)
  stats.sample('gpu', 10)
  assert.doesNotMatch(timingPanel(stats, false), /GPU timing unavailable/)
})

test('copyable report preserves the first interval and bounds later samples by play time, gear and power', async () => {
  const { playLog, timingText } = await import('../src/performance.js')
  const log = playLog(), stats = frameStats()
  const sample = (ms, gear, w = 390, saver = false) => {
    log.record(ms, 'Terrain park', gear, saver, w, 844)
    stats.sample('frame', ms)
  }
  for (let i = 0; i < 15000; i++) sample(20, 'board', i ? 390 : 350)
  sample(64, 'board')
  sample(20, 'ski')
  sample(20, 'ski', 390, true)
  assert.equal(log.lines().length, 4)
  const first = log.lines()[0]
  assert.match(first, /350×844–390×844 \| 300.0s \| 15000 \| 50.0/)
  assert.match(log.lines()[1], /300.0s .*64.0 \| 1 \| 64.0$/)
  assert.match(log.lines()[3], /ski \| Saver/)
  for (let i = 0; i < 12; i++) sample(50, i % 2 ? 'board' : 'ski')
  assert.equal(log.lines().length, 6)
  assert.equal(log.lines()[0], first)
  const text = timingText(stats, log, 'Low')
  assert.match(text, /Fall Line · Low/)
  assert.match(text, /frame \| 240/)
  assert.match(text, /Terrain park/)
  log.reset()
  stats.reset()
  assert.deepEqual(log.lines(), [])
  assert.deepEqual(stats.all(), {})
})

test('minute summaries separate starts, gear and power while aggregating repeat laps', async () => {
  const { playLog, timingText, frameStats } = await import('../src/performance.js')
  const log = playLog()
  const lap = (ms, name = 'Glades', gear = 'ski', saver = false) => {
    for (let i = 0; i < 60000 / ms; i++) log.record(ms, name, gear, saver, 390, 844)
  }
  lap(20)
  lap(30, 'Park')
  lap(60, 'Glades', 'board')
  lap(60, 'Glades', 'ski', true)
  assert.equal(log.minutes().length, 2)
  assert.match(log.minutes()[0], /battery saver/)
  for (let i = 0; i < 19; i++) lap(40)
  assert.match(log.minutes()[1], /Min 1 · 20.0 ms P95/)
  assert.match(log.minutes()[2], /Min 20 · 40.0 ms P95 · 0.0% over 50 ms · 390×844/)
  log.record(30, 'Glades', 'On foot', false, 390, 844)
  const copy = timingText(frameStats(), log, 'Low')
  assert.match(copy, /1200 s played/)
  assert.match(copy, /Min 20 · 40.0 ms/)
  assert.match(copy, /Glades · On foot · normal power/)
  log.reset()
  assert.deepEqual(log.minutes(), [])
})

test('a stall crossing the minute boundary does not shorten the next recorded lap', async () => {
  const { playLog } = await import('../src/performance.js')
  const log = playLog()
  const sample = ms => log.record(ms, 'Ridge', 'Flight', false, 390, 844)
  for (let i = 0; i < 5999; i++) sample(10)
  sample(2000)
  for (let i = 0; i < 5801; i++) sample(10)
  assert.match(log.minutes()[0], /120 s played/)
  assert.match(log.minutes()[2], /Min 2 · 10.0 ms/)
})
