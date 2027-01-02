import assert from 'node:assert/strict'
import test from 'node:test'
import { bikeContact } from '../src/bike-contact.js'
import { planRiders } from '../src/bikes.js'
import { Run } from '../src/run.js'

const world = { height: () => 10 }
const dt = 1 / 120
function trail(features = []) {
  const trails = [{ features, points: Array.from({ length: 100 }, (_, i) => [0, i * 3]) }]
  const [rider] = planRiders({ trails }, () => -Infinity, world)
  const cycling = bikeContact([rider], trails),
    run = new Run(world)
  const at = t => ({ ...cycling.riders[0].at(t) })
  const step = t => cycling.bump([run.x, run.y, run.z], run, t)
  run.moveTo({ x: 0, z: 20, yaw: 0 })
  return { run, rider, cycling, at, step, trails }
}

test('a stopped walker draws a smooth stop, a wait and a restart that can be replayed backwards', () => {
  const { run, cycling, at, step } = trail()
  const before = at(0.95)
  let previous = at(0)
  for (let i = 1; i <= 1200; i++) {
    const t = i * dt
    if (i === 840) run.x = 4
    assert.equal(step(t), undefined)
    const state = at(t)
    assert.ok(Math.abs((state.z - previous.z) / dt - state.speed) < 0.04)
    if (t > 3 && t < 7) {
      assert.ok(state.z > 12 && state.z < run.z - 2)
      assert.equal(state.speed, 0)
      assert.equal(state.brake, 1)
    }
    previous = state
  }
  assert.ok(previous.z > run.z && previous.speed > 7)
  assert.deepEqual(at(6), at(3))
  assert.deepEqual(at(0.95), before)
  cycling.clear()
  assert.ok(at(3).z > run.z && at(3).speed > 7)
})

test('a rider checks a crossing, but keeps rolling under a high pass or beside a clear line', () => {
  for (const [x, y, crossing] of [
    [5, 0, true],
    [2, 0, false],
    [0, 4, false],
  ]) {
    const { run, cycling, at } = trail()
    run.x = x
    run.y += y
    run.z = at(2.3).z
    cycling.bump([x + (crossing ? 4 * dt : 0), run.y, run.z], run, 1)
    assert.equal(at(2).brake > 0.5, crossing)
    assert.ok(at(5).speed > 7)
  }
})

test('a blocked landing is anticipated before takeoff and the jump runs at full speed after release', () => {
  const { run, rider, step, at } = trail([['jump', 12, 1.2]])
  run.z = 45
  let air = 0
  for (let i = 0; i <= 1800; i++) {
    const t = i * dt
    if (i === 960) run.x = 4
    assert.equal(step(t), undefined)
    const o = at(t)
    if (i === 950) assert.ok(o.speed === 0 && o.z < 36)
    if (o.air) {
      air++
      assert.ok(i > 960)
      assert.equal(o.speed, rider.at(5.5).speed)
    }
  }
  assert.ok(air > 50)
})

test('a late cut-in at the front tyre interrupts a walk and rocks the bike', () => {
  const { run, step, at } = trail()
  run.z = at(2).z + 1.13
  const hit = step(2)
  assert.ok(hit.t > 0 && hit.t < 1)
  assert.equal(run.mode, 'crashed')
  assert.equal(run.reason, 'Hit a mountain biker')
  assert.ok(run.f && at(2.2).crouch > 0.6)
  assert.equal(at(2.5).speed, 0)
  assert.ok(at(6).speed > 7)
})

test('a swept wing catches a rider, a higher flight clears and the end of a route never sweeps uphill', () => {
  for (const [y, t, contact] of [
    [11.35, 2, true],
    [12.6, 2, false],
    [11.35, 0, false],
  ]) {
    const { run, cycling, at } = trail()
    run.moveTo({ x: 0.2, yaw: Math.PI / 2, z: at(t).z - 0.78 })
    run.fallIn(0)
    run.y = y
    Object.assign(run.f, { time: 4, flight: 1, spread: 1, speed: 120, vy: 0 })
    const hit = cycling.bump([-0.8, y, run.z], run, t)
    assert.equal(run.mode, contact ? 'crashed' : 'air')
    if (contact) assert.ok(hit.t > 0 && hit.t < 1 && run.x < 0)
    else assert.equal(hit, undefined)
  }
})

test('a hard collision on a board respects the no-fall setting', () => {
  for (const safe of [false, true]) {
    const { run, cycling, at } = trail()
    run.z = at(2).z + 1.05
    run.ride = { ground: world.height, safe }
    run.strapIn()
    run.b.vz = -8
    const hit = cycling.bump([0, run.y, run.z + 0.08], run, 2)
    assert.ok(hit.speed > 10)
    assert.equal(run.mode, safe ? 'board' : 'crashed')
    assert.equal(run.z, run.sole.z)
    if (safe) assert.ok(run.b.wobble > 0 && run.b.vz > -8)
  }
})

test('the physics clock never samples distant trails or continuously scans all riders', () => {
  const { run, trails, rider } = trail()
  let calls = 0
  const cycling = bikeContact(
    [
      {
        ...rider,
        at(...args) {
          calls++
          return rider.at(...args)
        },
      },
    ],
    trails,
  )
  const step = i => cycling.bump([run.x, run.y, run.z], run, i * dt)
  run.x = 300
  for (let i = 0; i < 120; i++) step(i)
  assert.equal(calls, 0)
  run.x = 0
  run.z = 200
  for (let i = 120; i < 240; i++) step(i)
  assert.ok(calls > 0 && calls <= 11)
})

test('a walker can slide along the tyre without passing through the waiting rider', () => {
  const { run, cycling, at } = trail()
  let taps = 0
  const sound = {
    event() {
      taps++
    },
  }
  for (let i = 1; i <= 1400; i++) {
    const from = [run.x, run.y, run.z]
    run.step(dt, { forward: i > 620 ? 1 : 0 })
    cycling.bump(from, run, i * dt, sound)
    const o = at(i * dt)
    assert.equal(run.mode, 'walk')
    assert.ok(Math.hypot(run.x - o.x, run.z - o.z) > 0.6)
    if (i <= 960) assert.ok(run.z > o.z + 1)
  }
  assert.equal(at(11).speed, 0)
  assert.ok(taps > 0 && taps < 4)
})
