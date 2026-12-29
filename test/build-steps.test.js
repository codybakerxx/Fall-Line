import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildInSlices, buildNow } from '../src/build-steps.js'

test('time-sliced geometry preserves input order, progress and the synchronous result', async () => {
  let now = 0, pauses = 0
  function* sections() {
    const heights = []
    for (let i = 0; i < 8; i++) {
      heights.push(i * 2)
      now += 4
      yield (i + 1) / 8
    }
    return heights
  }
  const progress = []
  const data = await buildInSlices(sections(), value => progress.push(value),
    async () => { pauses++; now += 50 }, () => now)
  assert.equal(pauses, 2)
  assert.deepEqual(progress, [3/8, 6/8])
  assert.deepEqual(data, buildNow(sections()))
})
