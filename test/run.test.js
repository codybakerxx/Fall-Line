import test from 'node:test'
import assert from 'node:assert/strict'
import { Run } from '../src/run.js'
import { starts, terrain } from '../src/world.js'

// Use the same fixed integration step as the browser, independent of rendering.
const hz = 120
function advance(r, seconds, input = {}) {
  for (let frame = 0; frame < seconds * hz; frame++) r.step(1 / hz, input)
}

function takeOff(r) {
  advance(r, 6, { forward: 1 })
  assert.equal(r.action(), true)
  assert.equal(r.mode, 'air')
}

for (const low of [true, false]) {
  const level = low ? 'low' : 'high'
  const world = terrain(low)

  for (const [index, site] of starts.entries()) {
    test(level + ' / ' + site.name + ' · approach, ledge protection, jump and glide', () => {
      const r = new Run(world)
      r.reset(index)
      assert.equal(r.ready, false)
      assert.equal(r.action(), false)
      assert.equal(r.mode, 'walk')

      advance(r, 1.5, { forward: 1 })
      assert.ok(r.z < site.z && r.z > site.edge)
      assert.equal(r.ready, true)
      // Continuing forward must leave the pilot standing on the lip.
      advance(r, 5, { forward: 1 })
      assert.equal(r.mode, 'walk')
      assert.ok(Math.abs(r.z - site.edge) < 1)
      assert.ok(Math.abs(r.y - site.altitude) < 2)
      assert.equal(r.ready, true)
      assert.ok(r.clearance < 0.01)

      assert.equal(r.action(), true)
      assert.equal(r.action(), false, 'a second tap at launch cannot open the canopy')
      advance(r, 10)
      assert.equal(r.mode, 'air')
      assert.equal(r.f.spread, 1)
      assert.ok(r.clearance > 100 && r.distance > 200)
      assert.ok(r.max > 150)
    })
  }

  test(level + ' · Eagle Rock crosses the fjord, lands on target and restarts', () => {
    const r = new Run(world)
    takeOff(r)
    advance(r, 38.4)
    assert.equal(r.mode, 'air')
    assert.equal(r.action(), true)
    assert.equal(r.action(), false, 'deployment is latched')
    advance(r, 2)
    assert.equal(r.f.chute, 1)
    advance(r, 38)
    assert.equal(r.mode, 'landed')
    assert.equal(r.reason, 'On target')
    assert.ok(Math.hypot(r.x, r.z + 2300) < 25)
    const end = [r.x, r.y, r.z, r.distance, r.f.time]
    assert.equal(r.action(), false)
    advance(r, 2, { forward: 1, turn: 1 })
    assert.deepEqual([r.x, r.y, r.z, r.distance, r.f.time], end)
    r.reset()
    assert.equal(r.mode, 'walk')
    assert.equal(r.z, starts[0].z)
    assert.equal(r.f, null)
    assert.equal(r.reason, '')
    assert.equal(r.max, 0)
    assert.equal(r.distance, 0)
  })

  test(level + ' · steering changes the actual track in the air and under canopy', () => {
    const r = new Run(world)
    takeOff(r)
    advance(r, 10)
    advance(r, 1, { turn: 1 })
    assert.ok(r.x > 1 && r.yaw > 0)
    assert.equal(r.action(), true)
    advance(r, 3)
    const x = r.x
    advance(r, 4, { turn: -1 })
    assert.equal(r.mode, 'air')
    assert.ok(r.x < x && r.yaw < 0)
  })

  test(level + ' · obstruction prevents walking through it and ends an airborne run', () => {
    const r = new Run(world, (_x, _y, z) => z < 5)
    advance(r, 3, { forward: 1, run: true })
    assert.ok(r.z >= 5 && r.z < 5.1)
    r.blocked = (_x, _y, z) => z < -100
    takeOff(r)
    advance(r, 10)
    assert.equal(r.mode, 'crashed')
    assert.equal(r.reason, 'Clipped an obstacle')
    assert.ok(r.clearance > 100)
  })

  test(level + ' · a hard landing and a dive into the fjord are distinct crashes', () => {
    const r = new Run(world)
    takeOff(r)
    advance(r, 70)
    assert.equal(r.mode, 'crashed')
    assert.equal(r.reason, 'Hard landing')
    r.reset()
    takeOff(r)
    advance(r, 30, { forward: 1 })
    assert.equal(r.mode, 'crashed')
    assert.equal(r.reason, 'Water landing')
  })
}
