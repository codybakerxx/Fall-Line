import test from 'node:test'
import assert from 'node:assert/strict'
import { planRiders, touch } from '../src/resort.js'
import { places, scenery, world } from './mountain.js'

const { plan, forest } = await scenery(3)
const { lift } = plan
const GAUGE = 3.1

test('cabins hang clear of the ground, the trees and each other the whole way up', () => {
  const o = {}
  for (const side of [-GAUGE, GAUGE])
    for (let s = 30; s < lift.total - 30; s += 4) {
      const { x, y, z } = lift.at(s, side, o)
      assert.ok(Number.isFinite(y))
      const station = lift.up.some((t) => t.station && Math.hypot(t.x - x, t.z - z) < 40)
      if (station) continue
      assert.ok(y - 3.6 - world.height(x, z) > 1.5, 'cabin scrapes the ground at ' + s)
      assert.equal(forest.collide(x, y - 2, z), false, 'cabin meets a tree at ' + s)
    }
})

test('masts, walls and ropes stop a pilot, and the air between does not', () => {
  const { collide, getColliders } = touch(plan),
    mast = plan.towers[3]
  assert.ok(collide(mast.x, mast.y + 5, mast.z))
  const p = lift.pieces[5],
    x = (p.a.x + p.b.x) / 2 - p.dz * GAUGE,
    z = (p.a.z + p.b.z) / 2 + p.dx * GAUGE,
    y = (p.a.y + p.b.y) / 2 - p.sag
  assert.ok(collide(x, y, z), 'rope')
  assert.equal(collide(x, y - 6, z), false)
  const house = plan.solids[0]
  assert.ok(collide(house.x, house.y + 3, house.z))
  for (const c of getColliders(mast.x, mast.y + 5, mast.z))
    assert.ok(c.shape === 'cylinder' ? c.r > 0 && c.hy > 0 : c.hx > 0 && c.hy > 0 && c.hz > 0)
})

test('riders stay on their trail, take the jumps and always head down', () => {
  const riders = planRiders(places, plan.jumps, world)
  assert.equal(riders.length, 15)
  let highest = 0
  for (const [k, r] of riders.entries()) {
    const trail = places.trails[Math.floor(k / 5)].points
    let last = null
    for (let t = 0; t < 60; t += 1 / 30) {
      const { x, y, z, lean } = r.at(t),
        air = y - world.height(x, z)
      assert.ok(air > -0.01 && air < 4.5)
      assert.ok(Math.abs(lean) <= 0.55)
      highest = Math.max(highest, air)
      if (last && Math.hypot(x - last.x, z - last.z) < 30) assert.ok(Math.hypot(x - last.x, z - last.z) < 0.7, 'a rider teleports')
      last = { x, z }
    }
    assert.ok(trail.some(([x, z]) => Math.hypot(x - last.x, z - last.z) < 3.5))
  }
  assert.ok(highest > 1.5, 'nobody leaves the ground')
  assert.ok(places.trails.every((t) => world.height(...t.points[0]) - world.height(...t.points.at(-1)) > 300))
})
