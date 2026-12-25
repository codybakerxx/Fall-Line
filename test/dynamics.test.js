import test from 'node:test'
import assert from 'node:assert/strict'
import { launch, stepFlight } from '../src/flight.js'
import { Run } from '../src/run.js'

const dt = 1 / 120
const airspeed = (f) => Math.hypot(f.speed, f.vy)
function advance(f, seconds, input = {}) {
  for (let i = 0; i < Math.round(seconds / dt); i++) stepFlight(f, dt, input)
}

function cruise() {
  const f = launch()
  advance(f, 60)
  return f
}

test('Full bank builds progressively, still carves hard and dissipates energy', () => {
  const f = cruise()
  advance(f, dt, { turn: 1 })
  assert.ok(f.bank > 0 && f.bank < 0.002)
  // Nothing snaps: a quarter of a second in, he is only leaning into it.
  advance(f, 0.25 - dt, { turn: 1 })
  assert.ok(f.bank > 0.3 && f.bank < 0.65)
  advance(f, 0.75, { turn: 1 })
  assert.ok(f.bank > 1.1)
  advance(f, 2, { turn: 1 })
  assert.ok(f.yaw > 0.45 * Math.PI && f.yaw < 0.65 * Math.PI && airspeed(f) < 58)
  const bank = f.bank
  advance(f, dt, { turn: -1 })
  assert.ok(f.bank > bank - 0.03)
  advance(f, 1.1, { turn: -1 })
  assert.ok(f.bank < -1)
})

test('The stick is fine near its centre, and speed widens the turn', () => {
  const rate = (f, turn) => {
    const g = { ...f }
    advance(g, 2, { turn })
    const yaw = g.yaw
    advance(g, 0.1, { turn })
    return (g.yaw - yaw) / 0.1
  }
  const f = cruise()
  const [tiny, quarter, half, full] = [0.05, 0.25, 0.5, 1].map((x) => rate(f, x))
  assert.equal(tiny, 0, 'a thumb resting off centre flies straight')
  assert.ok(quarter < full * 0.18 && half < full * 0.42 && full > 0.55 && full < 0.75)
  const fast = { ...f },
    slow = { ...f }
  advance(fast, 5, { pitch: -1 })
  advance(slow, 3.2, { pitch: 1 })
  assert.ok(airspeed(fast) > 85 && airspeed(slow) < 42)
  assert.ok(rate(fast, 1) < full * 0.78 && rate(slow, 1) > full * 1.08)
})

test('Body incidence follows the dive and the subsequent flare trades that speed for altitude', () => {
  const f = cruise()
  advance(f, 4, { pitch: -1 })
  assert.ok(f.pitch < -0.85 && f.vy < -42 && airspeed(f) > 56)
  advance(f, 6, { pitch: -1 })
  const fast = airspeed(f)
  advance(f, 4, { pitch: 1 })
  assert.ok(f.pitch > 0 && f.vy > 0 && airspeed(f) < fast * 0.6)
})

function runningExit() {
  const r = new Run({ height: (x, z) => (z > 6 ? 1000 : 0) })
  for (let i = 0; i < 100; i++) r.step(dt, { forward: 1, run: true })
  assert.ok(r.ready && r.walk > 0.95)
  const last = [r.x, r.y, r.z, r.yaw, r.walk]
  assert.equal(r.action(), true)
  assert.deepEqual([r.x, r.y, r.z, r.yaw, r.walk], last)
  return r
}

test('A running jump carries stride, momentum and steering through inflation', () => {
  const r = runningExit()
  assert.ok(r.f.speed > 10)
  let stride = r.walk
  for (let i = 0; i < 180; i++) {
    const { x, y, z } = r
    r.step(dt, { turn: 0.7, forward: 1 })
    assert.ok(stride >= r.walk && stride - r.walk < 0.03)
    assert.ok(Math.hypot(r.x - x, r.y - y, r.z - z) < 0.15)
    stride = r.walk
    if (i === 24) {
      assert.ok(r.walk > 0.45 && r.walk < 0.6)
      assert.ok(r.yaw > 0 && r.f.bank > 0.015 && r.f.trim < -0.7)
    }
  }
  assert.equal(r.mode, 'air')
  assert.equal(r.walk, 0)
  assert.equal(r.f.spread, 1)
})

// Straight down turns him over. The tornado is a diagonal.
const flip = { stunt: true, pitch: 1 }
const tornado = { stunt: true, pitch: -1, turn: 1 }
const rev = 2 * Math.PI

test('A flick is one barrel roll, holding on keeps rolling, and both end the right way up', () => {
  const left = cruise()
  const right = { ...left }
  let peak = 0
  const both = (steps, turn) => {
    for (let i = 0; i < steps; i++) {
      const before = right.roll
      stepFlight(right, dt, { stunt: !!turn, turn })
      stepFlight(left, dt, { stunt: !!turn, turn: -turn })
      peak = Math.max(peak, right.stuntRate)
      assert.ok(right.roll >= before && right.roll - before < 0.1)
      assert.ok(Math.abs(right.roll + left.roll) < 1e-10)
      assert.ok(Math.abs(right.yaw + left.yaw) < 1e-10)
      assert.ok(Math.abs(right.vy - left.vy) < 1e-10)
    }
  }
  both(24, 1)
  both(200, 0)
  assert.equal(right.roll, rev)
  assert.equal(left.roll, -rev)
  assert.ok(right.stuntRate === 0 && right.stunt === '' && right.tricks === 1)
  assert.ok(peak > 6)
  // Three seconds on the stick: no pause between one roll and the next.
  both(30, 1)
  let slowest = 99
  for (let i = 0; i < 330; i++) {
    both(1, 1)
    slowest = Math.min(slowest, right.stuntRate)
  }
  assert.ok(slowest > 5, 'it paused: ' + slowest)
  both(200, 0)
  const turns = right.roll / rev
  assert.ok(turns >= 4 && turns === Math.round(turns), 'turns: ' + turns)
  assert.ok(right.stunt === '' && right.bestChain >= 3)
})

test('Flips and rolls run into each other and overlap as one movement', () => {
  const f = cruise()
  const seen = new Set()
  for (const [seconds, input] of [[1, { pitch: 1, turn: 1 }], [1.2, { turn: 1 }], [1, { pitch: -1 }], [2, {}]])
    for (let i = 0; i < seconds / dt; i++) {
      const { roll, loop } = f
      stepFlight(f, dt, { ...input, stunt: seconds < 2 })
      seen.add(f.stunt)
      assert.ok(Math.abs(f.roll - roll) < 0.1 && Math.abs(f.loop - loop) < 0.1)
    }
  for (const name of ['backflip', 'roll', 'cork', 'frontflip']) assert.ok(seen.has(name), 'no ' + name)
  assert.ok(f.stunt === '' && f.bestChain >= 3, 'one chain of ' + f.bestChain)
  for (const a of [f.roll, f.loop]) assert.ok(Math.abs(a / rev - Math.round(a / rev)) < 1e-9)
  advance(f, 1)
  assert.equal(f.chain, 0)
})

test('A persistent half-flip reverses both axes and the next one restores them', () => {
  const f = cruise()
  advance(f, 2.5, flip)
  assert.ok(Math.abs(f.roll - Math.PI) < 1e-9)
  assert.equal(f.inverted, true)
  assert.equal(f.stunt, '')
  const yaw = f.yaw
  const a = { ...f }
  const b = { ...f }
  advance(a, 1, { turn: 1, pitch: 1 })
  advance(b, 1, { turn: -1, pitch: -1 })
  assert.ok(a.bank < -1 && a.yaw < yaw && a.trim < -0.9)
  assert.ok(b.bank > 1 && b.yaw > yaw && b.trim > 0.9)
  assert.ok(a.pitch < b.pitch && a.vy < b.vy)
  advance(f, dt)
  advance(f, 1, flip)
  assert.equal(f.roll, 0)
  assert.equal(f.inverted, false)
  advance(f, 1, { turn: 1, pitch: 1 })
  assert.ok(f.bank > 1 && f.trim > 0.9)
})

test('A spiral dive rotates faster than a barrel roll and curves the actual descent', () => {
  const f = cruise()
  advance(f, 4, tornado)
  assert.equal(f.stunt, 'tornado')
  assert.ok(f.roll > 6 * rev && f.stuntRate > 11)
  assert.ok(f.yaw > Math.PI / 2 && f.vy < -42 && airspeed(f) > 58)
  for (let i = 0; i < 180; i++) {
    const angle = f.roll
    stepFlight(f, dt)
    assert.ok(f.roll >= angle && f.roll - angle < 0.12)
  }
  assert.equal(f.stunt, '')
  assert.equal(f.stuntRate, 0)
  assert.equal(f.roll / rev, Math.round(f.roll / rev))
  assert.ok(airspeed(f) > 55)
})

test('Sprint held from launch leaves flight controls live and cannot accidentally trigger a trick', () => {
  const r = runningExit()
  for (let i = 0; i < 350; i++) r.step(dt, { forward: 1, run: true, stunt: true, turn: 0.4 })
  assert.equal(r.f.stunt, '')
  assert.equal(r.f.roll, 0)
  assert.ok(r.f.trim < -0.9 && r.f.bank > 0.2)
  r.step(dt)
  r.step(dt, { forward: 1, stunt: true })
  assert.equal(r.f.stunt, 'frontflip')
})

test('Live run supplies continuous roll velocity on impact during a stunt', () => {
  const r = runningExit()
  for (let i = 0; i < 900; i++) r.step(dt)
  for (let i = 0; i < 50; i++) r.step(dt, { stunt: true, turn: -1 })
  r.blocked = () => true
  r.step(dt, { stunt: true, turn: -1 })
  assert.equal(r.mode, 'crashed')
  assert.ok(r.rollRate < -6)
  assert.ok(Math.abs(r.rollRate - r.f.stuntRate) < 0.2)
})

test('Deploying at any phase of a stunt eases upright and latches the canopy', () => {
  for (const maneuver of [flip, tornado, { stunt: true, turn: -1 }]) {
    const start = cruise()
    for (let phase = 1; phase < 250; phase++) {
      stepFlight(start, dt, maneuver)
      const f = { ...start }
      for (let i = 0; i < 224; i++) {
        const angle = f.roll
        const rate = f.stuntRate
        stepFlight(f, dt, { deploy: i === 0 })
        assert.ok(Math.abs(f.roll - angle) < 0.12)
        assert.ok(Math.abs(f.stuntRate - rate) < 1.35)
      }
      assert.ok(Math.abs(Math.cos(f.roll) - 1) < 1e-8)
      assert.equal(f.inverted, false)
      assert.equal(f.stunt, '')
      assert.equal(f.chute, 1)
    }
  }
})

test('Airborne stunts cannot inject mechanical energy', () => {
  const f = cruise()
  for (const input of [{ stunt: true, turn: 1 }, {}, flip, {}, tornado, {}, flip]) {
    for (let i = 0; i < 280; i++) {
      const energy = airspeed(f) ** 2 / 2
      stepFlight(f, dt, input)
      assert.ok(airspeed(f) ** 2 / 2 + 9.81 * f.vy * dt < energy)
    }
  }
})

test('A tornado started on the back exits on the same side and deployment then rights the pilot', () => {
  const f = cruise()
  advance(f, 1, flip)
  advance(f, dt)
  advance(f, 1.6, tornado)
  assert.ok(f.stuntRate < -10)
  advance(f, 1.5)
  assert.equal(f.stunt, '')
  assert.equal(f.inverted, true)
  assert.ok(Math.cos(f.roll) < -0.999)
  advance(f, 2, { deploy: true })
  assert.equal(f.inverted, false)
  assert.ok(Math.cos(f.roll) > 0.999)
})

test('only the stunt button with the stick straight down leaves him upside down', () => {
  for (let k = 0; k < 32; k++) {
    const a = (k / 32) * rev,
      stick = { turn: Math.cos(a), pitch: Math.sin(a) },
      down = Math.abs(a - Math.PI / 2) < 0.45
    for (const held of [0.05, 0.3, 0.8, 1.7]) {
      const f = cruise()
      advance(f, held, { ...stick, stunt: true })
      advance(f, 3)
      assert.equal(f.stunt, '')
      assert.equal(f.inverted, down, `${k}/32 held for ${held} s`)
      // Without the button the stick flies him and nothing more.
      const g = cruise()
      advance(g, held, stick)
      assert.ok(!g.inverted && g.roll === 0 && g.loop === 0)
    }
  }
  // And the same again brings him back.
  const f = cruise()
  for (const over of [true, false, true]) {
    advance(f, 0.4, flip)
    advance(f, 1.2)
    assert.equal(f.inverted, over)
  }
})

test('Pressure changes roll duration and thumb stick jitter does not trigger repeated flips', () => {
  const slow = cruise()
  const fast = { ...slow }
  advance(fast, 8, { pitch: -1 })
  const roll = (f) => {
    advance(f, 0.1, { turn: 1, stunt: true })
    let t = 0.1
    for (; f.stunt; t += dt) stepFlight(f, dt)
    return t
  }
  const [quick, easy] = [roll(fast), roll(slow)]
  assert.ok(quick < easy * 0.95 && easy < 1.5, quick + ' ' + easy)
  // Onto his back, with a thumb that shakes around the threshold.
  advance(slow, 1, { stunt: true, pitch: 0.58, turn: 0.05 })
  for (let i = 0; i < 250; i++) stepFlight(slow, dt, { stunt: true, pitch: 0.54 + 0.12 * Math.sin(i), turn: 0.05 })
  assert.equal(slow.inverted, true)
  assert.ok(Math.abs(slow.roll - rev - Math.PI) < 1e-9)
})
