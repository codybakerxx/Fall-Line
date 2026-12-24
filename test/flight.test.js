import test from 'node:test'
import assert from 'node:assert/strict'
import { launch, stepFlight } from '../src/flight.js'

function fly(f, duration, control = {}, hz = 60) {
  let distance = 0,
    elevation = 0
  for (let i = 0; i < Math.round(duration * hz); i++) {
    stepFlight(f, 1 / hz, control)
    distance += f.speed / hz
    elevation += f.vy / hz
  }
  return { distance, elevation }
}

function near(actual, expected, tolerance) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    'Expected ' + expected + ' ± ' + tolerance + ', got ' + actual,
  )
}

test('Jump starts ballistic and rolls smoothly into a prone flight pose', () => {
  const f = launch(7)
  assert.equal(f.vy, 3.5)
  assert.equal(f.speed, 7)
  assert.equal(f.flight, 0)
  assert.equal(f.spread, 0)
  assert.ok(fly(f, 0.4).elevation > 0)
  assert.ok(f.flight > f.spread && f.flight < 1)
  fly(f, 1)
  assert.equal(f.flight, 1)
  assert.equal(f.spread, 1)
  assert.ok(f.vy < 0)
})

test('Neutral launch clears a steep wall and approaches the design glide ratio', () => {
  const f = launch(8)
  const { distance, elevation } = fly(f, 10)
  near(distance, 256, 2)
  near(elevation, -259, 2)
  fly(f, 50)
  near(Math.hypot(f.speed, f.vy), 60, 0.1)
  near(-f.speed / f.vy, 2.65, 0.02)
  assert.equal(f.yaw, 0)
})

test('Dive builds airspeed, pulling up trades speed for lift, and holding cannot hover', () => {
  const f = launch()
  fly(f, 12, { pitch: -1 })
  const fast = Math.hypot(f.speed, f.vy)
  assert.ok(fast > 70 && f.pitch < -1)
  fly(f, 4.5, { pitch: 1 })
  assert.ok(Math.hypot(f.speed, f.vy) < fast * 0.6 && f.vy > 0)
  fly(f, 8, { pitch: 1 })
  assert.ok(f.vy < -8)
})

test('Full bank is mirrored, costs altitude and eases back to level', () => {
  const right = launch()
  fly(right, 60)
  const left = { ...right },
    neutral = { ...right }
  const descent = fly(right, 3, { turn: 1 })
  fly(left, 3, { turn: -1 })
  assert.ok(descent.elevation < fly(neutral, 3).elevation)
  near(right.yaw, -left.yaw, 1e-8)
  near(right.bank, -left.bank, 1e-8)
  assert.ok(right.yaw > 0.6 && right.bank > 1)
  fly(right, 3)
  near(right.bank, 0, 0.001)
})

test('Canopy latches on a single input and inflates progressively', () => {
  const f = launch()
  fly(f, 9)
  stepFlight(f, 1 / 60, { deploy: true })
  assert.equal(f.chute, 0)
  fly(f, 0.9)
  assert.ok(f.chute > 0 && f.chute < 1)
  fly(f, 2)
  assert.equal(f.chute, 1)
  assert.equal(f.flight, 0)
  assert.equal(f.spread, 0)
  assert.ok(f.speed < 15 && f.vy > -6)
  fly(f, 3, { deploy: true })
  near(f.speed, 14, 0.1)
  near(f.vy, -5.6, 0.1)
  const turn = { ...f }
  fly(turn, 3, { turn: -1 })
  assert.ok(turn.yaw < -1)
  // A flare from the glide levels off and floats, it does not balloon.
  const { elevation } = fly(f, 0.8, { pitch: 1 })
  assert.ok(f.vy > -1 && f.speed < 13 && elevation > -2 && elevation < 1)
  fly(f, 4, { pitch: 1 })
  near(f.speed, 7.7, 0.2)
  near(f.vy, -2.4, 0.15)
})

test('No energy injection in wingsuit manoeuvres', () => {
  const f = launch()
  let energy = (f.speed ** 2 + f.vy ** 2) / 2
  let altitude = 0
  for (let i = 0; i < 3600; i++) {
    stepFlight(f, 1 / 60, { pitch: Math.sin(i / 45), turn: Math.sin(i / 75) })
    altitude += f.vy / 60
    const next = (f.speed ** 2 + f.vy ** 2) / 2 + altitude * 9.81
    assert.ok(next < energy)
    energy = next
  }
})

test('Trajectory is stable across 60 Hz and 120 Hz integration', () => {
  const a = launch(6.5),
    b = launch(6.5)
  for (const control of [{}, { turn: 0.5 }, { pitch: -1 }, { pitch: 1 }, { deploy: true }]) {
    const first = fly(a, 5, control)
    const second = fly(b, 5, control, 120)
    near(first.distance, second.distance, 1)
    near(first.elevation, second.elevation, 1)
    near(a.yaw, b.yaw, 0.01)
  }
})
