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
