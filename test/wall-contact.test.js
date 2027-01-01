import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PerspectiveCamera, Ray, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Impact, preparePhysics } from '../src/impact.js'
import { createPilot } from '../src/pilot.js'
import { addWalls, touchWall, wallColliders } from '../src/walls.js'
import { world } from './mountain.js'

test('cliff contacts agree before and after the renderer visits Storegg', () => {
  const walls = addWalls({ add() {} }, world, { add() {} }, { uniforms: {}, fragment: '' }, 0)
  const eye = new PerspectiveCamera(65, 1)
  const where = [0, 2304.54, -12]
  const [cold] = walls.getColliders(...where)
  assert.deepEqual(walls.live(), [0, 0, 0])
  assert.ok(cold.vertices.byteLength + cold.indices.byteLength < 100 * 1024)
  assert.ok(cold.indices.length > 3000 && cold.indices.every(i => i < cold.vertices.length / 3))
  assert.ok(cold.vertices.every(a => Math.abs(a) < 24))
  eye.position.set(0, 2304, -20)
  eye.lookAt(...where)
  eye.updateMatrixWorld()
  walls.update(eye, 0, null, true)
  const live = walls.live()
  assert.ok(live[0] > 0)
  assert.deepEqual(walls.getColliders(...where), [cold])
  assert.deepEqual(walls.live(), live)
  assert.deepEqual(walls.getColliders(-3173, 1266, -1561), [])
})

test('all four faces at the Storegg seam appear together on the first impact frame', t => {
  // Force the normal patch budget to expire after a single weave.
  let clock = 0
  t.mock.method(performance, 'now', () => (clock += 5))
  const walls = addWalls({ add() {} }, world, { add() {} }, { uniforms: {}, fragment: '' }, 0)
  const eye = new PerspectiveCamera(65, 1.78)
  eye.position.set(0, 2306, -17)
  eye.lookAt(0, 2304.54, -12)
  eye.updateMatrixWorld()
  function draw(all) {
    walls.update(eye, 0, null, all)
    const { attributes: { position, push }, index, drawRange } = walls.meshes[0].geometry
    const close = new Set()
    for (let i = 0; i < drawRange.count; i++) {
      const j = index.array[i]
      const x = position.getX(j) + push.getX(j), y = position.getY(j) + push.getY(j), z = position.getZ(j) + push.getZ(j)
      if (x * x + (y - 2304.54) ** 2 + (z + 12) ** 2 < 9) close.add([x, y, z].join())
    }
    return close
  }
  walls.getColliders(0, 2304.54, -12)
  const first = draw(false)
  assert.ok(first.size > 24)
  assert.deepEqual(draw(false), first)
  assert.deepEqual(draw(true), first)
})

test('both sides of either cliff axis face out and meet across the tile seam', () => {
  const ray = new Ray(), a = new Vector3(), b = new Vector3(), c = new Vector3(), hit = new Vector3()
  for (const axis of ['x', 'z']) for (const slope of [-5, 5]) {
    const top = (x, z) => 640 + (axis === 'x' ? x : z) * slope
    const [patch] = wallColliders({ top, onIce: () => false })(0, 640, 0)
    const { vertices, indices } = patch
    ray.direction.set(0, 0, 0)[axis] = Math.sign(slope)
    for (const u of [-0.11, 0.11]) for (const v of [-0.12, 0.12]) {
      ray.origin.set(u, v, u)[axis] = v / slope - 4 * Math.sign(slope)
      let count = 0
      for (let j = 0; j < indices.length; j += 3) {
        a.fromArray(vertices, 3 * indices[j])
        b.fromArray(vertices, 3 * indices[j + 1])
        c.fromArray(vertices, 3 * indices[j + 2])
        if (ray.intersectTriangle(a, b, c, true, hit)) count++
      }
      assert.equal(count, 1)
    }
  }
})

test('a 58 m/s frontal hit on Storegg stops every limb at the relief in front of the survey', async t => {
  await preparePhysics()
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function () {
    const bytes = await readFile(new URL('../public/pilot.glb', import.meta.url))
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  })
  const pilot = await createPilot(), inside = touchWall(world)
  const x = 0, y = 2304.54, z = -12, yaw = Math.PI, speed = 58
  assert.ok(inside(x, y, z) && world.height(x, z) < y - 20)
  pilot.root.position.set(x, y, z)
  pilot.root.rotation.set(0, -yaw, 0, 'YXZ')
  pilot.update({ flight: 1, spread: 1 })
  const run = { world, x, y, z, speed, f: { speed, vy: 0, yaw } }
  const impact = new Impact(pilot, run, [{ getColliders: wallColliders(world, 0) }])
  t.after(() => impact.dispose())
  const { ShinL, ShinR, BootL, BootR } = impact.limbs
  const gap = (a, b) => new Vector3().copy(a.translation()).distanceTo(b.translation())
  const check = () => {
    assert.ok(gap(ShinL, ShinR) < .68, 'leg wing stretched at the knees')
    assert.ok(gap(BootL, BootR) < 1.02, 'leg wing stretched at the boots')
    for (const { name, body } of impact.parts) {
      const p = body.worldCom()
      assert.ok(!inside(p.x + x, p.y + y, p.z + z), name + ' passed the cliff')
    }
  }
  check()
  impact.advance(0.48, check)
  assert.ok(impact.speed < 12)
  assert.ok(impact.center.y < y - 0.1)
})
