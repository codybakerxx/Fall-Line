import test from 'node:test'
import assert from 'node:assert/strict'
import { Run, JOG, SPRINT, strideLength } from '../src/run.js'
import { Orbit } from '../src/view.js'

const flat = { height: () => 100 }
const dt = 1 / 120
function go(run, seconds, input, each) {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    run.step(dt, input)
    each?.(run)
  }
  return run
}
const start = (world = flat) => {
  const run = new Run(world)
  Object.assign(run, { x: 0, z: 0, yaw: 0, rig: 0, y: world.height(0, 0) + 0.96, exploring: true })
  return run
}

test('a stick strolls, jogs and sprints, and only its rim or Shift sprints', () => {
  const speed = (input) => go(start(), 2, input).speed
  const walk = speed({ forward: 0.5, analog: true }),
    jog = speed({ forward: 0.9, analog: true }),
    sprint = speed({ forward: 1, analog: true })
  assert.ok(walk > 1.3 && walk < 2.1 && jog > 3 && jog < 4.5)
  assert.ok(Math.abs(sprint - SPRINT) < 0.1)
  assert.ok(Math.abs(speed({ forward: 1 }) - JOG) < 0.1, 'a key alone jogs')
  assert.ok(Math.abs(speed({ forward: 1, run: true }) - SPRINT) < 0.1)
  // A thumb that slips a little off the rim keeps sprinting.
  const run = go(start(), 1, { forward: 1, analog: true })
  assert.ok(go(run, 1, { forward: 0.9, analog: true }).sprinting)
  assert.ok(!go(run, 0.5, { forward: 0.7, analog: true }).sprinting)
})

test('footfalls follow distance through starts, corners, braking and a blocked step', () => {
  const r = start()
  let x = r.x, z = r.z, cycle = r.cycle
  const check = () => {
    const step = Math.hypot(r.x - x, r.z - z)
    assert.ok(Math.abs((r.cycle - cycle) * strideLength(r.pace) - step) < 1e-10)
    x = r.x
    z = r.z
    cycle = r.cycle
  }
  go(r, 1.25, { forward: 1, run: true }, check)
  go(r, 0.5, { turn: 0.7, forward: 0.7, run: true }, check)
  go(r, 1.25, {}, check)
  assert.ok(cycle > 1 && r.walk < 0.01)
  go(r, 1, { forward: 1 }, check)
  // Keep pressing forward into a wall, then walk clear.
  const last = cycle
  r.blocked = () => true
  go(r, 1, { forward: 1 }, check)
  assert.equal(r.cycle, last)
  assert.ok(r.walk < 0.01 && r.pace < 0.01)
  r.blocked = () => false
  go(r, 0.5, { forward: 1 }, check)
  assert.ok(r.cycle > last && r.walk > 0.9)
})

test('steering turns the body smoothly and the camera rig follows it', () => {
  const run = start()
  let last = 0,
    jerk = 0
  go(run, 2, { turn: 0.7, forward: 0.7, run: true }, (r) => {
    jerk = Math.max(jerk, Math.abs(r.yawRate - last))
    last = r.yawRate
  })
  assert.ok(run.yaw > 1.4 && run.yaw < 4, 'turned right: ' + run.yaw)
  assert.ok(run.rig > 0.6 && run.rig < run.yaw)
  assert.ok(jerk < 1.2, 'no sudden snap: ' + jerk)
  // Running towards the camera must not spin it round.
  const back = go(start(), 2, { forward: -1 })
  assert.ok(Math.cos(back.yaw - back.rig) < -0.99, 'faces the camera')
  assert.ok(back.z > 3 && Math.abs(back.rig) < 0.6, 'the camera barely moved: ' + back.rig)
  // Standing still, the view settles behind the pilot again.
  go(back, 6, {})
  assert.ok(Math.cos(back.rig - back.yaw) > 0.98)
})

test('looking around is free, never steers, and drifts back after a moment', () => {
  const look = new Orbit()
  look.drag(2.2, 0.3)
  for (let i = 0; i < 60; i++) look.update(1 / 60)
  assert.ok(Math.abs(look.yaw - 2.2) < 0.01, 'holds first')
  for (let i = 0; i < 300; i++) look.update(1 / 60, true)
  assert.ok(Math.abs(look.yaw - 2.2) < 0.01, 'holds for as long as a finger is down')
  let last = look.yaw
  for (let i = 0; i < 300; i++) {
    look.update(1 / 60)
    assert.ok(look.yaw <= last + 1e-9 && last - look.yaw < 0.12, 'eases back')
    last = look.yaw
  }
  assert.ok(Math.abs(look.yaw) < 0.02 && Math.abs(look.pitch) < 0.02)
})

test('a jump on level ground is a belly flop: slide, lie, get up and walk on', () => {
  for (const input of [{}, { forward: 1, run: true }]) {
    const run = go(start(), 1.5, input)
    assert.ok(!run.ready && run.action(), 'you can always jump')
    const seen = []
    go(run, 6, {}, (r) => seen.at(-1) !== r.mode && seen.push(r.mode))
    assert.deepEqual(seen, ['air', 'flop', 'walk'])
    assert.ok(run.exploring && !run.f && Math.abs(run.y - 100.96) < 0.01)
    assert.ok(go(run, 1, { forward: 1 }).speed > 3)
  }
})

test('a flop that slides over an edge becomes a flight, and a wall only stops it', () => {
  const cliff = { height: (x, z) => (z < -14 ? 100 - 400 * Math.min(1, (-14 - z) / 30) : 100) }
  const run = go(start(cliff), 1.2, { forward: 1, run: true })
  assert.ok(run.action())
  const seen = []
  go(run, 4, {}, (r) => seen.at(-1) !== r.mode && seen.push(r.mode))
  assert.ok(seen.includes('air') && !seen.includes('crashed'), seen.join())
  const wall = new Run(flat, (x, y, z) => z < -3)
  Object.assign(wall, { x: 0, z: 0, yaw: 0, rig: 0, y: 100.96, exploring: true })
  wall.action()
  go(wall, 6, {})
  assert.equal(wall.mode, 'walk')
  assert.ok(wall.z > -3.01)
})
