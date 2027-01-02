import test from 'node:test'
import assert from 'node:assert/strict'
import { Run } from '../src/run.js'
import { STAIR, UP } from '../src/house.js'
import { furnish } from '../src/rooms.js'
import { places, scenery, world } from './mountain.js'

const { plan, built } = await scenery(2)
const { doors } = plan.village,
  // The lodge is a house too, with a test of its own in snowboard.test.js.
  homes = plan.village.homes.filter((H) => !H.grand)

test('every house is different, and stands where somebody could live', () => {
  assert.equal(homes.length, places.buildings.filter((b) => b[0] === 'house').length + 1 + places.cabins.length)
  assert.equal(new Set(homes.map((H) => H.name + H.i)).size, homes.length)
  assert.ok(new Set(homes.map((H) => H.theme + ' ' + H.side)).size > homes.length * 0.6)
  assert.ok(homes.filter((H) => H.high - H.low > 2.7).length <= 3, 'too many houses on a cliff')
  for (const H of homes) {
    // The balcony looks up at the mountain, over the ground.
    assert.ok(Math.cos(H.yaw) >= 0)
    const [x, z] = H.site.world(0, H.hd + 1)
    assert.ok(H.top + UP - world.height(x, z) > 1, H.name + ' has its balcony in the hill')
    assert.equal(doors.filter((d) => d.house === H).length, 2)
  }
})

test('rooms are built from sound numbers and have light', () => {
  for (const H of homes.slice(0, 16)) {
    const { site, glow, ...bare } = H,
      room = furnish(structuredClone(bare))
    for (const part of [room.solid, room.clear])
      for (const k of ['position', 'normal', 'paint', 'skin']) assert.ok(part[k].every(Number.isFinite), H.theme + ' ' + k)
    assert.ok(room.solid.index.length / 3 < 95000, H.theme + ' is too heavy')
    assert.ok(room.lamps.length >= 5 && room.lamps.length <= 7)
    assert.ok(room.panes.length === 8)
    const r = Math.hypot(H.hw, H.hd) + 0.2
    for (let i = 0; i < room.solid.position.length; i += 3) assert.ok(Math.hypot(room.solid.position[i] - H.x, room.solid.position[i + 2] - H.z) < r, 'something of the ' + H.theme + "'s sticks out of the house")
  }
})

test('he can walk in, go upstairs and step out on the balcony of every house', () => {
  const bad = []
  for (const H of homes) {
    const { site, glow, ...bare } = H
    for (const o of furnish(bare).blocks) plan.built.add({ ...o, soft: true })
    const [front, back] = doors.filter((d) => d.house === H),
      r = new Run(world, Object.assign(built.offLift, { sweep: built.sweep }))
    r.deck = built.level
    const { m, A, B, hw, hd } = H,
      sx = -m * (A - STAIR.wide / 2)
    const go = (u, v, limit = 900) => {
      const [x, z] = site.world(u, v)
      let i = 0
      for (; i < limit && Math.hypot(r.x - x, r.z - z) > 0.3; i++) {
        r.yaw = r.rig = Math.atan2(x - r.x, r.z - z)
        r.step(1 / 60, { forward: 0.6 })
      }
      return i < limit
    }
    // From the bottom of the steps.
    let out = 1.4
    while (out < 11 && Math.abs(built.level(...site.world(m * (hw + out), H.doorZ), Infinity) - world.height(...site.world(m * (hw + out), H.doorZ))) < 1e9 && built.level(...site.world(m * (hw + out), H.doorZ), Infinity) > world.height(...site.world(m * (hw + out), H.doorZ))) out += 0.3
    const [x, z] = site.world(m * (hw + out + 0.6), H.doorZ)
    Object.assign(r, { x, z, y: world.height(x, z) + 0.96, exploring: true })
    if (H.i < 3) {
      assert.equal(go(m * (A - 0.9), H.doorZ, 400), false, 'the closed door did not stop him')
      Object.assign(r, { x, z, y: world.height(x, z) + 0.96, mode: 'walk', leap: null })
    }
    front.solid.open = back.solid.open = true
    const steps = [
      ['in at the door', m * (A - 0.9), H.doorZ, 0],
      ['to the stairs', sx + m * 0.05, -0.72, 0],
      ['up the stairs', sx + m * 0.05, STAIR.to + 0.35, UP],
      ['along the landing', -m * 0.4, B - 0.9, UP],
      ['out on the balcony', 0, hd + 0.75 - 0.35, UP - 0.05],
    ]
    for (const [what, u, v, y] of steps) {
      if (go(u, v) && Math.abs(r.y - 0.96 - H.top - y) < 0.08) continue
      const [lu, lv] = site.local(r.x, r.z)
      bad.push(`${H.i} ${H.theme}/${H.side} ${what}: at ${lu.toFixed(2)}, ${lv.toFixed(2)}, ${(r.y - 0.96 - H.top).toFixed(2)} wants ${u.toFixed(2)}, ${v.toFixed(2)}`)
      break
    }
    front.solid.open = back.solid.open = false
  }
  assert.deepEqual(bad, [])
})

test('a roof stops a pilot from above and the rooms under it are empty', () => {
  const H = homes[3],
    at = (u, y, v) => {
      const [x, z] = H.site.world(u, v)
      return built.collide(x, H.top + y, z)
    }
  assert.ok(at(H.hw * 0.5, H.e + H.rise * 0.5 + 0.2, 1))
  assert.equal(at(H.hw * 0.4, H.e, 1.2), false)
  assert.equal(at(0, H.e + H.rise + 1.2, 1), false)
  const near = built.getColliders(H.x, H.top + 4, H.z, 5)
  assert.ok(near.filter((c) => c.roll).length >= 2)
})
