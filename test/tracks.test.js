import assert from 'node:assert/strict'
import test from 'node:test'
import { Track } from '../src/tracks.js'

const row = x => [x, 100, -30, 1, 0, 0, 1, 0, 0.65, 1]

// Inspect what WebGL actually draws, including the two triangles at the wrap.
function lengths(track) {
  track.flush()
  const { index, drawRange } = track.geometry
  const result = []
  for (let i = drawRange.start; i < drawRange.start + drawRange.count; i += 6) {
    const a = index.getX(i), b = index.getX(i + 1)
    result.push(track.at.getX(b) - track.at.getX(a))
  }
  return result
}

test('a live powder groove never joins its moving tip to old snow, even after repeated wraps', () => {
  const track = new Track(420)
  for (let step = 0; step < 1050; step++) {
    const x = 2000 + step * 0.36
    track.add(...row(x))
    track.tip(...row(x + 0.17))
    const segments = lengths(track)
    assert.equal(segments.length, Math.min(step + 1, 419))
    assert.ok(segments.every(d => d > 0 && d < 0.37), 'stretched at sample ' + step)
    assert.ok(Math.abs(segments.at(-1) - 0.17) < 0.001)
  }
  track.clear()
  assert.deepEqual(lengths(track), [])
  track.add(...row(-20))
  track.tip(...row(-19.75))
  assert.deepEqual(lengths(track), [0.25])
})

test('a completed ski track has open ends without a moving tip', () => {
  const track = new Track(5)
  for (let i = 0; i < 4; i++) track.add(...row(i), 1)
  assert.deepEqual(lengths(track), [1, 1, 1])
})
