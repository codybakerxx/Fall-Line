import test from 'node:test'
import assert from 'node:assert/strict'
import { Ride, fresh, snowOf } from '../src/board.js'
import { planPark } from '../src/park.js'
import { touchWall } from '../src/walls.js'
import { places, world } from './mountain.js'

const park = planPark(places, world.base)
const powder = snowOf(places, world)
const wall = touchWall(world)

test('ride across both edges of the old resort strip and past the cliff shoulders', () => {
  for (const gear of ['board', 'ski']) {
    for (const [x, z, yaw] of [[-3537, -3348, -0.82], [-2803, -3146, 0.82]]) {
      const b = fresh(yaw, gear)
      const sole = { x, z, y: park.top(x, z), yaw, b }
      const ride = new Ride({ ground: park.top, park, powder, blocked: wall })
      b.vx = 13 * Math.sin(yaw)
      b.vz = -13 * Math.cos(yaw)
      ride.normal(b, x, z)
      b.vy = -(b.nx * b.vx + b.nz * b.vz) / b.ny
      for (let i = 0; i < 180; i++) {
        assert.equal(ride.step(sole, 1 / 120), '')
        assert.equal(sole.y, park.top(sole.x, sole.z))
      }
      assert.ok((sole.x - x) * Math.sign(yaw) > 9)
    }
  }
})

test('the off-piste bank remains rideable while sheer faces and rock beyond the resort stay solid', () => {
  const contact = (x, z, slope) => touchWall({
    top: u => 1000 + (u - x) * slope,
    onIce: () => false,
  })(x, 1000.3, z)
  assert.equal(contact(-3542, -3354, 1.6), false)
  assert.equal(contact(-3542, -3354, 3.5), true)
  assert.equal(contact(496, -4032, 1.6), true)
})

test('the smooth snow surface follows open crevasses but stays over ice roofs', () => {
  let openings = 0, roofs = 0
  for (const path of Object.values(places.tunnels)) {
    for (const [x, z] of path) {
      if (world.hollows.depth(x, z) < 4) continue
      if (world.hollows.roofed(x, z)) {
        assert.ok(Math.abs(park.top(x, z) - world.top(x, z)) < 0.4)
        roofs++
      } else {
        assert.ok(Math.abs(park.top(x, z) - world.height(x, z)) < 1e-6)
        openings++
      }
    }
  }
  assert.ok(roofs > 0 && openings > 0)
})
