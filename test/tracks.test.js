import assert from 'node:assert/strict'
import test from 'node:test'
import { Track, spray } from '../src/tracks.js'
import { fresh } from '../src/board.js'
import { snowSpray } from '../src/snow-spray.js'
import { rng } from '../src/world.js'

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

function sample(input, yaw = 0, low = true) {
  const particles = []
  const dust = { puff(t, x, y, z, vx, vy, vz, size) { particles.push({ t, x, y, z, vx, vy, vz, size }) } }
  const spray = snowSpray(dust, () => 0, low, rng(781))
  const run = { sole: { x: 0, z: 0, yaw }, b: { ...fresh(), vz: -15, deep: 1, ...input } }
  for (let i = 1; i <= 120; i++) spray.step(run, i / 120, 1 / 120)
  return particles
}

const mean = (particles, key) => particles.reduce((sum, p) => sum + p[key], 0) / particles.length

test('straight powder comes off both sides behind the board and keeps moving downhill', () => {
  const spray = sample({})
  assert.ok(spray.length > 100)
  assert.ok(spray.every(p => p.z > 0 && p.vz < 0 && p.vz > -15 && p.vy > 0))
  assert.ok(Math.abs(mean(spray, 'vx')) < 0.35)
  assert.ok(spray.some(p => p.size < 0.25) && spray.some(p => p.size > 0.45))
  assert.ok(spray.every((p, i) => !i || p.t > spray[i - 1].t))
  assert.ok(sample({ deep: 0 }).length < spray.length / 5)
  assert.ok(sample({ vz: -3 }).length < spray.length / 3)
  for (const state of [{ vz: 0 }, { air: 0.1 }, { rail: {} }]) assert.equal(sample(state).length, 0)
})

test('loaded carves throw a higher fan to the outside, even switch, and braking sprays across the board', () => {
  const straight = sample({})
  for (const dir of [-1, 1]) {
    const input = { edge: dir, bend: 0.72 * dir, pressure: 0.76, scrape: 0.4 }
    for (const yaw of [0, Math.PI]) {
      const turn = sample(input, yaw)
      assert.ok(turn.length > 2 * straight.length)
      assert.ok(mean(turn, 'vy') > 1.9 * mean(straight, 'vy'))
      assert.ok(turn.filter(p => p.vx * dir < 0).length > turn.length * 0.9)
      assert.ok(turn.every(p => p.z > 0))
    }
  }
  const brake = sample({ brake: 1, slip: 1.46, edge: -0.0001 }, 1.46)
  assert.ok(mean(brake, 'vx') < -2)
  assert.ok(brake.some(p => p.x < -0.4) && brake.some(p => p.x > 0.4))
})

test('steep snow launches particles above the local surface, with two separate ski tails', () => {
  const snow = sample({ gear: 'ski', ny: 0.8, nz: -0.6, vy: -11.25 }, 0, false)
  assert.ok(snow.length > 0)
  for (const p of snow) {
    assert.ok(Math.abs(p.x) >= 0.19 && Math.abs(p.x) <= 0.25)
    assert.ok(Math.abs(p.y - 0.75 * p.z - 0.04) < 0.00001)
    assert.ok(p.vy > 0.75 * p.vz)
  }
})

test('a detached puff can finish flying with no new input and clears on restart', () => {
  const dust = spray(4)
  dust.update(1)
  assert.equal(dust.mesh.visible, false)
  dust.puff(1, 10, 9, 8, 0, 3, -5, 1)
  dust.update(1.25)
  assert.equal(dust.mesh.visible, true)
  assert.equal(dust.mesh.material.uniforms.now.value, 1.25)
  dust.update(2.5)
  assert.equal(dust.mesh.visible, false)
  dust.puff(3, 0, 0, 0, 0, 2, 3, 0.5)
  dust.clear()
  dust.update(3.1)
  assert.equal(dust.mesh.visible, false)
})
