import assert from 'node:assert/strict'
import test from 'node:test'
import { Ride, fresh } from '../src/board.js'
import { planPark } from '../src/park.js'
import { sweepBlocked } from '../src/sweep.js'
import { places, world } from './mountain.js'

const dt = 1 / 120, park = planPark(places, world.base)
const flat = () => 0
function approach(gear, air, ground = flat, blocked = () => false, x = 0, z = 0, yaw = 0) {
  const ride = new Ride({ ground, blocked, powder: flat, park: ground === park.top ? park : null })
  const b = fresh(yaw, gear)
  const r = { x, y: ground(x, z) + air, z, yaw, b }
  if (air) ride.leave(r, 0, false)
  b.vx = 36 * Math.sin(yaw)
  b.vz = -36 * Math.cos(yaw)
  return { ride, r, b }
}

test('the sweep visits a short path once and the first of two thin obstacles in travel order', () => {
  let calls = 0
  assert.equal(sweepBlocked(() => { calls++; return false }, 0, 1, 2, 0, 1.07, 2), null)
  assert.equal(calls, 1)
  const hit = sweepBlocked((x, y, z) => x > .19 && x < .32 || z > .8, 0, 1, 0, 1, 2, 1)
  assert.ok(hit > .19 && hit < .32)
})

test('skiers and boarders cannot pass a thin barrier or snap up a vertical rise in one tick', () => {
  for (const gear of ['board', 'ski']) for (const air of [0, 1.2]) {
    const strip = z => z < -.07 && z > -.21
    const obstacle = approach(gear, air, flat, (_, y, z) => strip(z) && y > air + 1.1)
    assert.equal(obstacle.ride.step(obstacle.r, dt), 'Hit something solid')
    assert.equal(obstacle.b.hitSolid, true)
    assert.equal(obstacle.r.z, 0)
    for (const wall of [strip, z => z < -.07]) {
      const { ride, r, b } = approach(gear, air, (_, z) => wall(z) ? 25 : 0)
      assert.equal(ride.step(r, dt), 'Hit a steep face')
      assert.equal(b.hitSolid, false)
      assert.equal(r.z, 0)
      assert.equal(r.y, air)
      assert.ok(b.vz < -34)
    }
  }
})

test('the steep back of Big Air stops the nose without blocking the approach above it', () => {
  const { x, z } = park.bigAir
  for (const gear of ['board', 'ski']) {
    const { ride, r, b } = approach(gear, 0, park.top, undefined, x, z - 2.2, Math.PI)
    assert.equal(ride.step(r, dt), 'Hit a steep face')
    assert.equal(r.y, park.top(x, z - 2.2))
    assert.equal(b.vz, 36)
    const fly = approach(gear, 12, park.top, undefined, x, z - 2.2, Math.PI)
    assert.equal(fly.ride.step(fly.r, dt), '')
    assert.ok(fly.r.z > z - 2.2)
  }
})

test('the pipe also checks the full path through a barrier on the flat', () => {
  const { x, z } = park.superpipe, at = z - 60
  const { ride, r } = approach('ski', 0, park.top, (_, y, z) => z < at - .07 && z > at - .21, x, at)
  assert.equal(ride.step(r, dt), 'Hit something solid')
  assert.equal(r.z, at)
})

test('failed landings hand the incoming pose and velocity to impact, safe riding absorbs the blow', () => {
  for (const safe of [false, true]) {
    const { ride, r, b } = approach('board', .05)
    ride.safe = safe
    Object.assign(b, { air: .8, vy: -23, flip: Math.PI, flipping: 4.2, spinning: 2 })
    assert.equal(ride.touch(r, 0), safe ? 'land' : 'Landed too hard')
    assert.equal(b.air, safe ? 0 : .8)
    assert.equal(b.vy, safe ? 0 : -23)
    assert.equal(b.flip, safe ? 0 : Math.PI)
    assert.equal(b.flipping, safe ? 0 : 4.2)
    assert.equal(b.spinning, safe ? 0 : 2)
  }
})
