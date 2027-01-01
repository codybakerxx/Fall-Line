import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Ray, Vector3 } from 'three'
import { iceColliders } from '../src/ice.js'
import { Impact, preparePhysics } from '../src/impact.js'
import { createPilot } from '../src/pilot.js'
import { world } from './mountain.js'

test('the local ice shell stops at open shafts and leaves room to fly through the tunnel', () => {
  const getColliders = iceColliders({
    top: () => 100,
    hollows: { depth: () => 40, room: (x, z) => Math.abs(x + 3900) > 5 ? 0 : z > -1380 ? Infinity : 20 },
  })
  assert.deepEqual(getColliders(0, 100, 0), [])
  const [patch] = getColliders(-3900, 70, -1385)
  const { vertices, indices } = patch
  const a = new Vector3(), b = a.clone(), c = a.clone(), hit = a.clone()
  const distance = (origin, dir) => {
    const ray = new Ray(new Vector3(...origin), new Vector3(...dir))
    let first = Infinity
    for (let i = 0; i < indices.length; i += 3) {
      a.fromArray(vertices, indices[i] * 3)
      b.fromArray(vertices, indices[i + 1] * 3)
      c.fromArray(vertices, indices[i + 2] * 3)
      if (ray.intersectTriangle(a, b, c, true, hit)) first = Math.min(first, hit.distanceTo(ray.origin))
    }
    return first
  }
  assert.equal(distance([0, 0, 0], [0, 1, 0]), 10)
  assert.equal(distance([0, 0, 0], [1, 0, 0]), 5)
  assert.equal(distance([0, 0, 0], [0, 0, 1]), Infinity)
  assert.equal(distance([0, 0, 6], [0, 1, 0]), Infinity)
  assert.equal(distance([0, 12, 6], [0, 0, -1]), 1)
})

test('a rising collision in Blue Hall rebounds beneath the actual tunnel roof', async t => {
  await preparePhysics()
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function () {
    const bytes = await readFile(new URL('../public/pilot.glb', import.meta.url))
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  })
  const pilot = await createPilot(), getColliders = iceColliders(world)
  const x = -3936, z = -1385
  const roof = (a, b) => world.top(a, b) - world.hollows.depth(a, b) + world.hollows.room(a, b)
  const y = roof(x, z) + .02
  assert.ok(world.buried(x, y, z))
  const [patch] = getColliders(x, y, z)
  assert.ok(patch.vertices.byteLength + patch.indices.byteLength < 100 * 1024)
  assert.ok(patch.vertices.every(Number.isFinite))
  pilot.root.position.set(x, y, z)
  pilot.update({ flight: 1, spread: 1 })
  const run = { x, y, z, world, f: { yaw: 0, speed: 4, vy: 25 }, speed: Math.hypot(4, 25) }
  const impact = new Impact(pilot, run, [{ getColliders }])
  t.after(() => impact.dispose())
  const check = () => {
    for (const { name, body } of impact.parts) {
      const p = body.worldCom()
      assert.ok(y + p.y < roof(x + p.x, z + p.z) + .25, name + ' crossed the ceiling')
    }
  }
  check()
  impact.advance(1, check)
  assert.ok(impact.center.y < y - .4)
})
