import test from 'node:test'
import assert from 'node:assert/strict'
import { TILT, bodyRoll, launch, stepFlight } from '../src/flight.js'
import { FlightTape } from '../src/replay.js'
import { Run } from '../src/run.js'

const fly = (f, seconds, input) => {
  for (let i = 0; i < seconds * 120; i++) stepFlight(f, 1 / 120, input)
  return f
}

test('a tilt lays him on his side and leaves the flight alone', () => {
  const a = fly(launch(), 4, {}),
    b = fly(launch(), 4, {})
  fly(a, 3, { tilt: 1 })
  fly(b, 3, {})
  assert.ok(Math.abs(bodyRoll(a) - TILT) < 0.01)
  for (const k of ['yaw', 'speed', 'vy', 'pitch', 'bank']) assert.equal(a[k], b[k], k)
  // Let go, and he is level again within a second.
  fly(a, 1, {})
  assert.ok(Math.abs(a.tilt) < 0.01)
})

test('a tilt goes smoothly to either side and never past it', () => {
  const f = fly(launch(), 3, {})
  let last = f.tilt,
    most = 0
  for (let i = 0; i < 240; i++) {
    stepFlight(f, 1 / 120, { tilt: i < 120 ? 1 : -1 })
    assert.ok(Math.abs(f.tilt) < TILT * 1.01)
    most = Math.max(most, Math.abs(f.tilt - last))
    last = f.tilt
  }
  assert.ok(most < 0.09, 'jumps by ' + most)
  assert.ok(f.tilt < -TILT * 0.95)
})

test('he can steer while he lies on his side, and does not end up on his back', () => {
  const f = fly(launch(), 3, {})
  fly(f, 3, { tilt: 1, turn: 1 })
  assert.ok(f.yaw > 0.5)
  assert.ok(bodyRoll(f) < Math.PI / 2 + 0.2, bodyRoll(f))
})

test('stunts interrupt tilt and a held wing tilt must be released after deployment', () => {
  const f = fly(launch(), 3, {})
  fly(f, 1, { tilt: 1 })
  fly(f, 1, { tilt: 1, stunt: true, turn: 1 })
  assert.ok(Math.abs(f.tilt) < 0.05)
  const g = fly(launch(), 3, {})
  fly(g, 1, { tilt: 1 })
  fly(g, 2, { tilt: 1, deploy: true })
  assert.ok(Math.abs(g.tilt) < 0.05)
  fly(g, 1, { tilt: 1 })
  assert.ok(Math.abs(g.tilt) < 0.01)
  fly(g, 0.1, {})
  fly(g, 1, { tilt: 1 })
  assert.ok(g.tilt > 0.4)
  fly(g, 1, { tilt: 1, stunt: true, turn: -1 })
  assert.equal(g.stunt, 'roll')
  assert.ok(Math.abs(g.tilt) < 0.01)
})

test('canopy tilt eases to both sides and leaves steering and flare independent', () => {
  const f = fly(launch(), 5, { deploy: true })
  for (const tilt of [-1, 1]) {
    const straight = { ...f }
    for (let i = 0; i < 120; i++) {
      const prev = bodyRoll(f)
      stepFlight(f, 1 / 120, { tilt })
      assert.ok(Math.abs(bodyRoll(f) - prev) < 0.026)
    }
    const angle = tilt * bodyRoll(f)
    assert.ok(angle > 0.4 && angle < 0.5)
    fly(straight, 1, {})
    for (const k of ['yaw', 'speed', 'vy', 'pitch', 'bank']) assert.equal(f[k], straight[k], k)
  }
  const held = { ...f }
  fly(f, 1, { turn: 1, pitch: 1 })
  fly(held, 1, { tilt: 1, turn: 1, pitch: 1 })
  for (const k of ['yaw', 'speed', 'vy', 'pitch', 'bank']) assert.equal(f[k], held[k], k)
  assert.ok(Math.abs(f.tilt) < 0.01)
  assert.ok(bodyRoll(held) > bodyRoll(f) && bodyRoll(held) < Math.PI / 3)
})

test('canopy collision and replay use the same tilt as live flight', () => {
  const r = new Run({ height: () => 0 })
  r.f = fly(launch(), 5, { deploy: true })
  r.y = 100
  r.blocked = x => x > r.x + 4.4
  assert.equal(r.canopyStrike(), false)
  fly(r.f, 1, { tilt: 1 })
  assert.equal(r.canopyStrike(), true)
  const tape = new FlightTape()
  tape.record(r)
  const roll = bodyRoll(r.f)
  fly(r.f, 1, { tilt: -1 })
  assert.equal(r.canopyStrike(), false)
  tape.record(r)
  assert.equal(bodyRoll(tape.sample(6)), roll)
})

test('a replay remembers it', () => {
  const tape = new FlightTape(),
    f = fly(launch(), 3, {}),
    run = { f, x: 0, y: 0, z: 0, speed: 0 }
  tape.record(run)
  fly(f, 1, { tilt: -1 })
  tape.record(run)
  assert.ok(Math.abs(tape.sample(4).tilt - f.tilt) < 1e-9)
})
