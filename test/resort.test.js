import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { bikeFleet } from '../src/bike-kit.js'
import { axle } from '../src/bikes.js'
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
  const riders = planRiders(places, plan.trail, world)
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

test('each tabletop clears both tyres under gravity and the suspension takes the landing', () => {
  const riders = planRiders(places, plan.trail, world)
  for (const r of riders) {
    let jumps = 0, airborne = false, maxPress = 0, minPress = 0
    const dt = 1 / 30
    for (let i = 0; i * dt < r.period; i++) {
      const t = i * dt
      const { x, y, z, yaw, pitch, air, ridge, compress } = r.at(t)
      for (const along of [-axle, axle]) {
        const d = along * Math.cos(pitch)
        const top = r.ground(x + d * Math.sin(yaw), z + d * Math.cos(yaw))
        const height = y - ridge - along * Math.sin(pitch) - top
        assert.ok(height > -.012, 'wheel sank into a ramp')
        if (!air && along < 0) assert.ok(height < .019, 'rear wheel lifted off the trail')
      }
      if (air && !airborne) jumps++
      airborne = !!air
      if (air > .15 && air < .85) {
        const before = r.at(t - dt).y, after = r.at(t + dt).y
        assert.ok(Math.abs((before - 2 * y + after) / (dt * dt) + 9.81) < .001)
        minPress = Math.min(minPress, compress)
      }
      if (!air) maxPress = Math.max(maxPress, compress)
    }
    const trail = places.trails[Math.floor(r.id / 5)]
    assert.equal(jumps, trail.features.filter(([type]) => type === 'jump').length)
    assert.ok(maxPress > .72 && minPress < -.33)
  }
})

test('the rider stays on the turning grips and pedals through a jump and a replay seek', () => {
  const rider = planRiders(places, plan.trail, world)[0]
  let texture
  const skins = {
    flex(shader, vars) { texture = vars.visitorPoses.value },
    fleet(b) {
      assert.ok(b.p.every(Number.isFinite) && b.n.every(Number.isFinite))
      assert.ok(b.i.length / 3 < 8000)
      return { mesh: new T.Mesh(new T.InstancedBufferGeometry()), spot: new T.InstancedBufferAttribute(new Float32Array(4), 4) }
    },
  }
  const update = bikeFleet(new T.Scene(), skins, [rider], true)
  const data = texture.image.data
  const point = (bone, ...p) => new T.Vector3(...p).applyMatrix4(new T.Matrix4().fromArray(data, bone * 16))
  let saved
  for (const t of [3, 4.6, 4.9, 5.4, 5.65, 9, 3]) {
    update(t, rider.at(t))
    assert.ok(data.every(Number.isFinite))
    for (const e of [-1,1]) {
      const side = e < 0 ? 11 : 16
      const hand = point(side + 4, 0, .298, 0)
      const pedal = point(6, .141 * e, 0, .166 * e)
      assert.ok(hand.distanceTo(point(4, .348 * e, .061, .009)) < .0001)
      assert.ok(pedal.distanceTo(point(side + 2, 0, 0, 0)) < .0001)
    }
    if (t === 3 && saved) assert.deepEqual(data, saved)
    saved ??= data.slice()
  }
})
