import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { passengers } from '../src/guests.js'
import { CABIN_FLOOR, carTurn } from '../src/ropeway.js'
import { Run } from '../src/run.js'
import { GAUGE, cabinParts, mirrored } from '../src/gondola.js'
import { places, scenery, world } from './mountain.js'

const { plan, built } = await scenery(2)
const { lift } = plan
const spot = (k, x, z) => {
  const t = lift.stations[k],
    c = Math.cos(t.yaw),
    s = Math.sin(t.yaw)
  return [t.x + x * c + z * s, t.z - x * s + z * c]
}

test('towers are of a sensible height and spacing', () => {
  const towers = places.lift.flatMap((line) => line.slice(1, -1))
  assert.ok(towers.length > 14)
  for (const [, , , h] of towers) assert.ok(h >= 6 && h <= 32, 'a tower of ' + h + ' m')
  for (const line of places.lift)
    for (let i = 1; i < line.length; i++) assert.ok(Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]) < 240)
})

test('every cabin goes round without a jump, slows for the platforms and opens its doors there', () => {
  const a = {},
    b = {},
    seen = new Set()
  let widest = 0
  for (let t = 0; t < lift.period; t += 0.5) {
    lift.cabin(3, t, a)
    lift.cabin(3, t + 0.05, b)
    const v = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.05
    assert.ok(v < 9.5, 'it leaps at ' + t + ': ' + v)
    const turn = Math.abs(Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)))
    assert.ok(turn < 0.25)
    if (a.door > 0) {
      assert.ok(v < 0.9 && a.stop >= 0)
      seen.add(a.stop + (a.l < lift.loop / 2 ? ' up' : ' down'))
    }
    widest = Math.max(widest, a.door)
    assert.ok(a.floor > world.height(a.x, a.z) + (a.stop >= 0 || lift.stations.some((q) => Math.hypot(q.x - a.x, q.z - a.z) < 20) ? 0.3 : 1), 'too low at ' + t)
  }
  assert.equal(widest, 1)
  assert.deepEqual([...new Set([...seen].map((s) => s[0]))].sort(), ['0', '1', '2'])
  assert.ok(seen.has('1 up') && seen.has('1 down'))
  // The gap between two cabins never closes.
  for (const t of [0, 100, 333])
    for (let i = 1; i < lift.count; i++) {
      lift.cabin(i, t, a)
      lift.cabin(i - 1, t, b)
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 2.5 * 0.9, 'cabins touch')
    }
})

test('he can walk up the ramp, along the platform and through an open door', () => {
  for (const [k, from, to] of [[2, [6.3, 19], [6.3, 9]], [0, [-6.3, -19], [-6.3, -9]]]) {
    const r = new Run(world, built.collide)
    r.deck = built.level
    const [x, z] = spot(k, ...from),
      [tx, tz] = spot(k, ...to)
    const yaw = Math.atan2(tx - x, z - tz)
    Object.assign(r, { x, z, yaw, rig: yaw, y: world.height(x, z) + 0.96, exploring: true })
    for (let i = 0; i < 1200 && Math.hypot(r.x - tx, r.z - tz) > 0.6; i++) r.step(1 / 120, { forward: 1 })
    assert.ok(Math.hypot(r.x - tx, r.z - tz) < 0.7, 'stuck on the way in at station ' + k)
    assert.ok(Math.abs(r.y - 0.96 - lift.stations[k].ground - 0.55) < 0.02, 'not on the platform')
    // The first cabin with its doors open takes him.
    const car = Array.from({ length: lift.count }, (_, i) => lift.cabin(i, 40, {})).find((c) => c.stop === k && c.door === 1)
    r.board(car)
    assert.equal(r.mode, 'ride')
    for (let t = 40; t < 40 + 60; t += 0.1) {
      lift.cabin(car.i, t, car)
      r.step(0.1, {})
      // Invert the rendered transform. The floor swings with the car.
      const foot = new Vector3(r.x - car.x, r.y - 0.96 - car.y, r.z - car.z)
        .applyQuaternion(carTurn(car, new Quaternion()).invert())
      assert.ok(Math.abs(foot.y - CABIN_FLOOR - 0.03) < 1e-9)
      assert.ok(Math.hypot(foot.x - r.seat.u, foot.z - r.seat.v) < 1e-9)
    }
    assert.ok(car.stop < 0 && r.speed > 5, 'under way')
    // Out of the door a long way up.
    const high = r.y - world.height(r.x, r.z)
    if (high > 4) {
      assert.ok(r.action() && r.mode === 'air' && r.f.speed > 4)
      assert.ok(Math.hypot(r.x - car.x, r.z - car.z) > 1.8)
    }
  }
})

test('at a platform the door is the way out, and the walls are not', () => {
  const r = new Run(world, built.collide)
  r.deck = built.level
  let car = null
  for (let i = 0; i < lift.count && !car; i++) {
    const c = lift.cabin(i, 0, {})
    if (c.stop === 2 && c.door === 1 && c.leaves > 6) car = c
  }
  r.board(car)
  const door = Math.atan2(-Math.cos(car.yaw), -Math.sin(car.yaw))
  r.rig = door + Math.PI
  for (let i = 0; i < 240; i++) r.step(1 / 120, { forward: 1 })
  assert.equal(r.mode, 'ride', 'he went out through a window')
  assert.ok(!r.action(), 'no diving inside the station')
  r.rig = door
  for (let i = 0; i < 240 && r.mode === 'ride'; i++) r.step(1 / 120, { forward: 1 })
  assert.equal(r.mode, 'walk')
  assert.ok(r.y - 0.96 > lift.stations[2].ground + 0.15)
})

test('the cabin has a door side, glass and matching leaves', () => {
  const { body, glass, far, leaf, D } = cabinParts()
  assert.ok(body.i.length / 3 < 2500 && far.i.length / 3 < 420 && glass.i.length > 40)
  const m = mirrored(leaf)
  assert.equal(m.p.length, leaf.p.length)
  const span = (b, axis) => {
    const v = b.p.filter((_, i) => i % 3 === axis)
    return [Math.min(...v), Math.max(...v)]
  }
  assert.ok(Math.abs(span(m, 2)[0] + span(leaf, 2)[1]) < 1e-9)
  assert.ok(span(leaf, 2)[1] < D + 0.03 && span(leaf, 0)[1] < -0.8)
  assert.ok(GAUGE > 2.5)
  for (const b of [body, glass, far, leaf]) assert.ok(b.p.every(Number.isFinite) && b.n.every(Number.isFinite))
})

test('the guests keep their feet on the mat and leave an aisle for boarding and turning', () => {
  for (const [i, count] of [[0, 2], [2, 2], [4, 3]]) {
    const car = lift.cabin(i, 0, {})
    const { position, index, seatPivot } = passengers(car.party)
    assert.equal(position.length, seatPivot.length)
    assert.ok(index.length / 3 < 2400 * count)
    assert.ok(position.every(Number.isFinite) && seatPivot.every(Number.isFinite))
    const heads = new Set()
    let feet = Infinity, aisle = Infinity
    for (let j = 0; j < position.length; j += 3) {
      if (seatPivot[j + 2]) heads.add(seatPivot[j])
      feet = Math.min(feet, position[j + 1])
      aisle = Math.min(aisle, Math.abs(position[j + 2]))
      assert.ok(Math.abs(position[j]) < 0.85 && Math.abs(position[j + 2]) < 1.04)
    }
    assert.equal(heads.size, count)
    assert.ok(Math.abs(feet - CABIN_FLOOR - 0.03) < 1e-6)
    const r = new Run(world, built.collide)
    r.board(car)
    for (const dir of [-1, 1]) {
      r.rig = -car.yaw
      r.carried(0.5, 0, dir)
      if (car.party !== 0 || r.seat.v > 0) assert.ok(Math.abs(r.seat.v) + 0.16 < aisle)
    }
  }
})
