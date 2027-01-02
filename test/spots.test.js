import test from 'node:test'
import assert from 'node:assert/strict'
import { Run } from '../src/run.js'
import { rng, field, SPAN, starts, X0, Z0 } from '../src/world.js'
import { describe, downhill, fromAbove, onFoot, recoverySpot, standing, steepness } from '../src/spots.js'
import { scenery, world } from './mountain.js'

const { built, blocked, forest } = await scenery(3)
const level = built.level
const begin = (start) => {
  const r = new Run(world, blocked)
  r.deck = level
  r.reset(start)
  return r
}

test('every cliff start is a short run from an edge he can fly from', () => {
  for (const s of starts.filter((s) => !s.foot && !s.air)) {
    const r = begin(s)
    assert.equal(r.mode, 'walk')
    let t = 0
    for (; t < 9 * 120 && !r.ready; t++) r.step(1 / 120, { forward: 1 })
    assert.ok(r.ready, s.name + ' never reaches the edge')
    assert.ok(Math.hypot(r.x - s.x, r.z - s.z) < 18, s.name + ' is far from the edge')
    assert.ok(Math.abs(r.y - s.altitude) < 14, s.name + ' is at ' + r.y)
    r.action()
    for (let i = 0; i < (s.short ? 6 : 10) * 120 && r.mode === 'air'; i++) r.step(1 / 120, {})
    assert.equal(r.mode, 'air', s.name + ': ' + r.reason)
    assert.ok(r.clearance > 40, s.name + ' leaves no room')
  }
})

test('a drop from the air is a flight at once', () => {
  const s = starts.find((s) => s.air),
    r = begin(s)
  assert.equal(r.mode, 'air')
  assert.ok(Math.abs(r.clearance - s.air) < 1)
  for (let i = 0; i < 8 * 120; i++) r.step(1 / 120, {})
  assert.equal(r.mode, 'air')
  assert.ok(r.f.flight > 0.95)
  // The title picture still has him standing.
  r.reset(s, true)
  assert.equal(r.mode, 'walk')
})

test('a pin finds firm ground, clear of trees, rock and houses, and water has none', () => {
  const r = rng(5)
  let found = 0,
    tried = 0
  for (let i = 0; i < 260; i++) {
    const x = X0 + 300 + r() * (SPAN - 600),
      z = Z0 + 300 + r() * (SPAN - 600)
    if (world.height(x, z) < 1) continue
    tried++
    const spot = standing(world, blocked, level, x, z)
    if (!spot) continue
    found++
    assert.ok(Math.hypot(spot.x - x, spot.z - z) <= 41)
    assert.ok(steepness(world, spot.x, spot.z) <= 0.85)
    const run = begin(onFoot(world, spot))
    assert.equal(run.mode, 'walk')
    assert.equal(run.index, -1)
    assert.ok(Math.abs(run.y - 0.96 - world.height(spot.x, spot.z)) < 1e-6)
    for (let k = 0; k < 60; k++) run.step(1 / 120, { forward: 0.5 })
    assert.notEqual(run.mode, 'crashed')
  }
  assert.ok(found > tried * 0.6, found + ' of ' + tried)
  assert.equal(standing(world, blocked, level, 700, -5500), null)
  assert.match(describe(world, 700, -5500), /^Water/)
  assert.match(describe(world, -240, -1040), /from Ridge hut$/)
})

test('an on-foot map start keeps the pin and looks past a nearby tree', () => {
  const spot = { x: 771.80369, z: -2094.05721 }
  const eye = world.height(spot.x, spot.z) + 1.64
  const initial = onFoot(world, spot)
  assert.ok(!forest.clearView(spot.x, eye, spot.z, initial.yaw))
  const start = onFoot(world, spot, forest.clearView)
  assert.equal(start.x, spot.x)
  assert.equal(start.z, spot.z)
  assert.ok(forest.clearView(start.x, eye, start.z, start.yaw))
  assert.ok(Math.abs(start.yaw - initial.yaw) < Math.PI / 2)
  assert.ok(world.height(start.x + 10 * Math.sin(start.yaw), start.z - 10 * Math.cos(start.yaw)) < eye - 1.64)
  assert.deepEqual(onFoot(world, spot, () => true), initial)
})

test('he looks downhill, or at the landing field on the flat', () => {
  const y = downhill(world, 0, -400)
  assert.ok(world.height(Math.sin(y) * 30, -400 - Math.cos(y) * 30) < world.height(0, -400))
  const a = fromAbove(world, 700, -5500, 800)
  assert.ok(Math.abs(a.yaw - Math.atan2(field.x - 700, -5500 - field.z)) < 0.01 && a.air === 800)
})

test('a dry elevated roof allows getting up in place with support and headroom', () => {
  const land = { height: () => 1400 }
  const level = (x, z, feet) => feet >= 1410 && Math.abs(x) < 3 ? 1410 : -Infinity
  assert.deepEqual(recoverySpot(land, () => false, level, 0, 1410.2, 2), { x: 0, z: 2, y: 1410.02 })
  assert.equal(recoverySpot(land, () => false, level, 2.96, 1410.2, 2), null)
  assert.equal(recoverySpot(land, (x,y) => y >= 1411, level, 0, 1410.2, 2), null)
  assert.equal(recoverySpot(land, () => false, level, 0, 1409.3, 2), null)
})
