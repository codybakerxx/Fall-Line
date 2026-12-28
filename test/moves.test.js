import test from 'node:test'
import assert from 'node:assert/strict'
import { Run, SPRINT } from '../src/run.js'
import { bodyPitch } from '../src/flight.js'

const dt = 1 / 120,
  turn = Math.PI * 2
const flat = { height: () => 100 }
const cliff = { height: (x, z) => (z < -10 ? -200 : 100) }
function start(world = flat, blocked) {
  const run = new Run(world, blocked)
  return Object.assign(run, { x: 0, z: 0, yaw: 0, rig: 0, y: world.height(0, 0) + 0.96, exploring: true })
}
function go(run, seconds, input = {}, each) {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    run.step(dt, input)
    if (each?.(run) === false) break
  }
  return run
}
const until = (run, mode, input, most = 6) => go(run, most, input, (r) => r.mode === mode)

test('a jump leaves the ground, keeps its speed and ends on his feet', () => {
  for (const [input, far] of [[{}, 0.2], [{ forward: 1, run: true }, 6]]) {
    const run = go(start(), 1.5, input)
    const from = run.z,
      speed = run.speed
    assert.ok(run.jump() && run.mode === 'hop' && !run.jump(), 'no second jump in the air')
    let high = 0,
      air = 0
    go(run, 3, input, (r) => {
      high = Math.max(high, r.y - 100.96)
      if (r.mode === 'hop') air += dt
      return r.mode === 'hop'
    })
    assert.equal(run.mode, 'walk')
    assert.ok(high > 1.2 && high < 1.7 && air > 0.8 && air < 1.1, high + ' m, ' + air + ' s')
    assert.ok(Math.abs(run.y - 100.96) < 1e-9 && Math.abs(from - run.z) >= far - 0.2)
    assert.ok(Math.abs(run.speed - speed) < 0.5, 'the stride goes on')
    go(run, 1, input)
    assert.ok(Math.abs(run.lift) < 1e-3 && run.curl < 1e-3 && run.spring < 1e-3 && !run.squash)
  }
})

test('a longer preload raises the apex and preserves the landing', () => {
  const heights = [0, 0.5, 1, 2].map(load => {
    const run = start()
    let peak = run.y
    run.jump(load)
    go(run, 2, {}, r => { peak = Math.max(peak, r.y) })
    assert.equal(run.mode, 'walk')
    return peak
  })
  assert.ok(heights[0] + 0.3 < heights[1])
  assert.ok(heights[1] + 0.3 < heights[2])
  assert.equal(heights[2], heights[3])
})

test('preloaded legs extend through takeoff, or ease back after cancellation', () => {
  for (const release of [false, true]) {
    const run = go(start(), 0.6, { preload: 1 })
    assert.equal(run.preload, 1)
    if (release) run.jump(1)
    go(run, 0.05)
    assert.ok(run.preload > 0 && run.preload < 1)
    go(run, 0.1)
    assert.equal(run.preload, 0)
  }
})

test('one tap in the air is a whole flip, the way the stick points', () => {
  for (const [stick, axis, sign] of [[[0, 0], 'loop', -1], [[0, 1], 'loop', -1], [[0, -1], 'loop', 1], [[1, 0], 'roll', 1], [[-1, 0], 'roll', -1]]) {
    const run = start()
    run.jump()
    go(run, 0.1)
    assert.ok(run.flip(...stick), 'could not flip')
    assert.ok(!run.flip(...stick), 'one at a time')
    let last = 0
    go(run, 2, {}, (r) => {
      if (r.leap?.spin) {
        const a = r.leap[axis] * sign
        assert.ok(a >= last - 1e-9 && a - last < 0.2)
        last = a
      }
      return r.mode === 'hop'
    })
    assert.ok(last > turn * 0.98, 'came round ' + last)
    assert.equal(run.mode, 'walk')
    assert.equal(run.landedFlips, 1)
  }
})

test('too late for a flip is no flip, and a flip cut short by the ground is a flop', () => {
  const late = start()
  late.jump()
  go(late, 0.8)
  assert.equal(late.flip(), false)
  // The ground comes up to meet him before he is round.
  let h = 100
  const run = start({ height: () => h })
  run.jump()
  go(run, 0.05)
  run.flip()
  h = 101.38
  until(run, 'hop', { forward: 1 })
  assert.equal(run.mode, 'flop')
  assert.equal(until(run, 'flop').mode, 'walk')
})

test('jump, flip and dive off the edge run together without a break', () => {
  const run = go(start(cliff), 3, { forward: 1, run: true }, (r) => !r.ready)
  assert.ok(run.ready)
  run.jump()
  assert.ok(run.speed > 10, 'he pushes off hard')
  go(run, 0.15)
  run.flip()
  go(run, 0.25)
  const angle = run.leap.loop,
    { y, speed } = run
  assert.ok(run.action() && run.mode === 'air')
  assert.equal(run.f.loop, angle)
  assert.equal(run.f.stunt, 'frontflip')
  let last = angle
  go(run, 1.5, {}, (r) => {
    assert.ok(r.f.loop <= last + 1e-9 && last - r.f.loop < 0.16, 'the turn goes on')
    last = r.f.loop
  })
  assert.ok(Math.abs(run.f.loop + turn) < 1e-9 && run.f.tricks === 1)
  assert.ok(Math.abs(run.y - y) < 14 && speed > 10)
  assert.ok(Math.abs(Math.cos(run.f.loop) - 1) < 1e-9 && Number.isFinite(bodyPitch(run.f)))
})

test('a jump off a cliff becomes a flight by itself, and one off a ledge does not', () => {
  const run = go(start(cliff), 3, { forward: 1, run: true }, (r) => !r.ready)
  run.jump()
  until(run, 'hop')
  assert.equal(run.mode, 'air')
  assert.ok(run.f.vy < 0 && !run.exploring)
  const ledge = { height: (x, z) => (z < -6 ? 97 : 100) }
  const low = go(start(ledge), 1.2, { forward: 1, run: true }, (r) => r.z > -4)
  low.jump()
  until(low, 'hop', { forward: 1, run: true })
  assert.ok(['walk', 'tumble'].includes(low.mode), low.mode)
  assert.ok(Math.abs(low.y - 97.96) < 0.01)
})

test('a roll covers ground, stays low and comes up running', () => {
  const run = go(start(), 1.5, { forward: 1, run: true })
  const z = run.z
  assert.ok(run.roll() && run.mode === 'tumble')
  let low = 0
  go(run, 2, { forward: 1, run: true }, (r) => {
    low = Math.min(low, r.lift)
    return r.mode === 'tumble'
  })
  assert.ok(low < -0.55 && z - run.z > 4 && run.mode === 'walk')
  assert.ok(run.speed > SPRINT - 0.4)
  // Asked for in the air, he rolls out of the landing.
  run.jump()
  run.roll()
  until(run, 'hop')
  assert.equal(run.mode, 'tumble')
})

test('floors and stairs carry him over the ground, and he steps off their end', () => {
  const run = start(flat, (x, y, z) => z < -9)
  // A ramp from 100 to 102 between z = -2 and -6, then a deck to z = -8.
  run.deck = (x, z, feet) => {
    const h = z > -2 || z < -8 ? -Infinity : z > -6 ? 100 + (-2 - z) / 2 : 102
    return h <= feet ? h : -Infinity
  }
  go(run, 6, { forward: 1 }, (r) => r.z > -7)
  assert.ok(Math.abs(run.y - 102.96) < 0.01, 'up the ramp to ' + run.y)
  const seen = new Set()
  go(run, 3, { forward: 1 }, (r) => void seen.add(r.mode))
  assert.ok(seen.has('hop') && run.mode === 'walk')
  assert.ok(Math.abs(run.y - 100.96) < 0.01 && run.z > -9)
})
