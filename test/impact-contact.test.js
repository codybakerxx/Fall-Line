import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Impact, preparePhysics } from '../src/impact.js'
import { Run } from '../src/run.js'
import { createPilot } from '../src/pilot.js'
import { planPark } from '../src/park.js'
import { places, world } from './mountain.js'

await preparePhysics()
const park = planPark(places, world.base)

async function model(t) {
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function () {
    const bytes = await readFile(new URL('../public/pilot.glb', import.meta.url))
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  })
  return createPilot()
}

test('a wipeout keeps the incoming velocity instead of following the chase camera', () => {
  const run = new Run(world)
  run.b = { vx: -9, vy: -6, vz: 5, way: 0, spinning: 1, flipping: 2 }
  run.wipeOut('Caught an edge')
  assert.ok(Math.abs(Math.sin(run.f.yaw) * run.f.speed + 9) < 1e-8)
  assert.ok(Math.abs(-Math.cos(run.f.yaw) * run.f.speed - 5) < 1e-8)
  assert.equal(run.f.vy, -6)
})

test('every joint stays above the raised Big Air lip, even with the board upside down', async t => {
  const pilot = await model(t)
  const x = -3173, z = -1561, y = park.top(x, z) + .96
  assert.ok(y - world.height(x, z) > 10)
  for (const flip of [0, Math.PI]) {
    pilot.root.position.set(x, y - .12, z)
    pilot.root.rotation.set(flip, 0, 0)
    pilot.update({ flight: 0 })
    const run = { world, x, y, z, b: {}, ride: { park }, speed: 5, f: { yaw: Math.PI / 2, speed: 4, vy: -3 } }
    const hit = new Impact(pilot, run, [{ getColliders: () => [] }])
    t.after(() => hit.dispose())
    assert.equal(hit.origin.y, y - .12)
    const point = new Vector3()
    const check = () => {
      for (const { name, body } of hit.parts) {
        point.copy(body.worldCom()).add(hit.origin)
        assert.ok(point.y >= park.top(point.x, point.z) - .04, name + ' passed through the jump')
      }
    }
    check()
    hit.advance(1.6, check)
    assert.ok(hit.center.x > x, 'kept lateral motion')
  }
})

test('a fast impact on a thin vertical wall keeps the whole pose on the approach side', async t => {
  const pilot = await model(t)
  const x = 3, z = -0.04, y = 180
  pilot.root.position.set(x, y, z)
  pilot.root.rotation.set(0, 0, .42)
  pilot.update({ flight: 1, spread: 1 })
  const run = { world: { height: () => 120 }, x, y, z, f: { speed: 78, yaw: 0, vy: -2 }, speed: 78 }
  const wall = { x, y, z: 0, hx: 20, hy: 20, hz: .045 }
  const hit = new Impact(pilot, run, [{ getColliders: () => [wall] }])
  t.after(() => hit.dispose())
  const check = () => {
    for (const { name, body } of hit.parts)
      assert.ok(body.worldCom().z + z > wall.hz, name + ' crossed the wall')
  }
  check()
  hit.advance(.65, check)
  assert.ok(hit.speed < 32)
})

test('a grazing approach keeps the far arm outside a wall without killing lateral speed', async t => {
  const pilot = await model(t)
  const x = 3, z = .045, y = 180, yaw = 85 * Math.PI / 180
  pilot.root.position.set(x, y, z)
  pilot.root.rotation.set(0, -yaw, 0, 'YXZ')
  pilot.update({ flight: 1, spread: 1 })
  const run = { world: { height: () => 120 }, x, y, z, f: { speed: 78, yaw, vy: -2 }, speed: 78 }
  const wall = { x, y, z: 0, hx: 20, hy: 20, hz: z }
  const hit = new Impact(pilot, run, [{ getColliders: () => [wall] }])
  t.after(() => hit.dispose())
  const check = () => {
    for (const { name, body } of hit.parts) assert.ok(body.worldCom().z > 0, name + ' crossed the wall')
  }
  check()
  hit.advance(.22, check)
  assert.ok(hit.center.x > x + 4)
})
