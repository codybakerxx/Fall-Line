import test from 'node:test'
import assert from 'node:assert/strict'
import { Line, trainMotion } from '../src/railway.js'

const straight = () => new Line([[0, 0, 100], [0, 1000, 100]])

test('the same engine reaches and leaves a fixed point on the same ticks at every draw rate', () => {
  // At 20 seconds the engine's leading face is at z = 111.8. This point
  // is 4 cm ahead, just over half a physics tick at 8.6 m/s.
  for (const interval of [1, 2, 4, 18]) {
    const train = trainMotion(straight())
    const hits = []
    train.sample(20)
    assert.equal(train.collide(0, 103.2, 111.84), false)
    for (let i = 1; i <= 144; i++) {
      const time = 20 + i / 120
      train.tick(time)
      if (train.collide(0, 103.2, 111.84)) hits.push(i)
      if (i % interval === 0) train.sample(time)
    }
    assert.deepEqual(hits, Array.from({ length: 123 }, (_, i) => i + 1))
  }
})

test('high flight skips train poses and the body, canopy and same-time draw reuse them', () => {
  const line = straight(), train = trainMotion(line)
  const at = line.at.bind(line)
  let calls = 0
  line.at = (s, out) => {
    calls++
    return at(s, out)
  }
  train.tick(20)
  assert.equal(train.collide(0, 105, 107), false)
  assert.equal(calls, 0)
  assert.equal(train.collide(0, 101, 107), true)
  const first = calls
  assert.ok(first > 0)
  const engine = train.rolling[0], z = engine.z
  assert.equal(train.collide(1.29, 103.5, 107), true)
  assert.equal(train.collide(1.31, 103.5, 107), false)
  train.sample(20)
  assert.equal(calls, first)
  train.tick(20 + 1 / 120)
  assert.equal(train.collide(0, 101, 107), true)
  assert.equal(calls, first * 2)
  assert.equal(train.rolling[0], engine)
  assert.ok(engine.z > z)
})

test('portals hide a carriage only when both ends are underground, including after a seek', () => {
  const train = trainMotion(straight())
  const time = center => (center + 60 + 4.6) / 8.6
  // The engine samples its bogies 2.944 m ahead of and behind centre.
  for (const center of [-3, -2, 1002, 1003, -2, -3]) {
    train.tick(time(center))
    assert.equal(train.collide(0, 101, center), center === -2 || center === 1002)
  }
})
