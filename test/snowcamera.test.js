import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { SnowFollow } from '../src/snowview.js'
import { fresh, Ride } from '../src/board.js'
import { planPark } from '../src/park.js'
import { touchWall } from '../src/walls.js'
import { starts } from '../src/world.js'
import { places, world } from './mountain.js'

const park = planPark(places, world.base),
  floor = (x, z) => Math.max(world.height(x, z), park.top(x, z)),
  solid = touchWall(world),
  ride = new Ride({ ground: park.top, park, powder: () => 0, blocked: solid })

// Ride the actual slope at 120 Hz and compose a phone frame every other tick.
// The old wall probes closed all the way to 5 cm on the traverse below the
// summit and again at the edge of the Bowl.
test('uphill snow cannot push the chase camera into the helmet', () => {
  for (const [site, gear, frames] of [[30, 'ski', 1020], [32, 'ski', 1020], [31, 'board', 1120]]) {
    const { x, z, yaw } = starts[site],
      b = fresh(yaw, gear),
      r = { x, y: park.top(x, z), z, yaw, b },
      view = new SnowFollow(),
      camera = new PerspectiveCamera(),
      pivot = new Vector3(),
      last = new Vector3()
    ride.normal(b, x, z)
    const fall = (Math.cos(yaw) * b.nz - Math.sin(yaw) * b.nx) / b.ny,
      v = 15 / Math.hypot(1, fall)
    b.vx = Math.sin(yaw) * v
    b.vy = fall * v
    b.vz = -Math.cos(yaw) * v
    let offset = 0
    for (let i = 0; i < frames; i++) {
      for (let n = 0; n < 2; n++) {
        const result = ride.step(r, 1 / 120, { y: 1 })
        assert.ok(['', 'air', 'land', 'rail', 'off'].includes(result), result)
      }
      view.update(b, r.y + 0.96, 1 / 60)
      pivot.set(r.x, view.y - 0.085 * view.dip, r.z)
      const pitch = -0.195 + 0.84 * view.pitch + 0.22 * Math.min(0, view.pitch + 0.48),
        reach = 5.4 + 0.46 * view.speed + 0.35 * view.float,
        room = view.chase(camera, pivot, b.way - view.lead * 0.145, pitch, reach, floor, solid, 1 / 60),
        eye = camera.position
      assert.ok(room > 5, 'boom at ' + [site, i, room])
      assert.ok(eye.y > floor(eye.x, eye.z) + 0.18)
      if (i) assert.ok(eye.distanceTo(last) < 0.8, 'camera jumped at ' + [site, i])
      assert.ok(Math.abs(pivot.y - r.y - 0.96 - offset) < 0.08, 'vertical snap at ' + [site, i])
      last.copy(eye)
      offset = pivot.y - r.y - 0.96
    }
  }
})

test('a stopped rider sees over a steep grade, while an enclosed camera respects the roof', () => {
  const view = new SnowFollow(), camera = new PerspectiveCamera(),
    goal = new Vector3(0, 0.96, 0), hill = (x, z) => 1.25 * z + 0.45 * x
  view.update(fresh(), goal.y, 0)
  const reach = view.chase(camera, goal, 0, -0.195, 5, hill, null, 0)
  assert.equal(reach, 5)
  assert.ok(camera.position.y > hill(camera.position.x, camera.position.z) + 0.2)
  const low = view.chase(camera, goal, 0, -0.6, 5, () => 0, (x, y) => y >= 2.4, 0.016, 0, true)
  assert.ok(low > 2 && low < 3 && camera.position.y < 2.4)
})

test('touchdown never drops the camera allowance in one frame, even on a fast descent', () => {
  for (const hz of [30, 60, 90, 120]) {
    const view = new SnowFollow(), b = fresh()
    b.vz = -19
    b.vy = -9
    let y = 150
    view.update(b, y, 0)
    for (let i = 0; i < hz; i++) {
      b.air = (i + 1) / hz
      b.vy = -16
      view.update(b, y += b.vy / hz, 1 / hz)
    }
    const offset = view.y - y
    assert.ok(offset > 0.5)
    b.air = 0
    b.vy = -8
    view.update(b, y += b.vy / hz, 1 / hz)
    assert.ok(Math.abs(view.y - y - offset) < 3.5 / hz)
  }
})

test('a 120 Hz downhill run stays level in the frame at different display refresh rates', () => {
  for (const hz of [50, 90, 144]) {
    const view = new SnowFollow(), b = fresh()
    b.vy = -14
    b.vz = -18
    view.update(b, 400, 0)
    for (let i = 1; i <= hz; i++) {
      b.time = Math.floor(i * 120 / hz) / 120
      const y = 400 + b.vy * b.time
      view.update(b, y, 1 / hz)
      assert.ok(Math.abs(view.y - y) < 1e-5, [hz, i, view.y - y])
    }
  }
})

test('clear an exposed rock lip and let go of the compensation when orbiting in the air', () => {
  const view = new SnowFollow(), camera = new PerspectiveCamera(), goal = new Vector3(0, 1, 0)
  view.update(fresh(), goal.y, 0)
  const open = view.chase(camera, goal, 0, -0.2, 5, () => 0, (x, y, z) => z > 2 && y < 1.96, 1 / 60)
  assert.equal(open, 5)
  assert.ok(camera.position.y > 1.96)
  const p = camera.position.clone()
  view.chase(camera, goal, 0, -0.2, 5, () => 0, (x, y, z) => z > 2 && y < 1.96, 0)
  assert.ok(camera.position.distanceTo(p) < 1e-6)
  goal.y = 80
  view.update(fresh(), goal.y, 0)
  for (let i = -180; i <= 180; i++) {
    const angle = i * Math.PI / 180
    view.chase(camera, goal, angle, -0.4 + angle, 5, () => 0, null, 1 / 60, angle)
    assert.equal(camera.rotation.x, -0.4 + angle)
    assert.ok(Math.abs(camera.position.distanceTo(goal) - 5) < 1e-5)
  }
})
