import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { addCrags, copyFor, rockHeight } from '../src/crags.js'
import { addTurf, barren } from '../src/turf.js'
import { smooth } from '../src/world.js'
import { read, world } from './mountain.js'

test('rock batches match the exhaustive draw order, detail and transforms in front and rear views', async () => {
  const scene = new T.Scene(),
    stone = await addCrags(scene, world, {}, { add() {} }, read),
    height = rockHeight(world, stone.all),
    camera = new T.PerspectiveCamera(65, 0.55, 0.1, 50000),
    frustum = new T.Frustum(),
    ball = new T.Sphere(),
    outputs = new Map()
  for (const mesh of scene.children) {
    const key = mesh.name.slice(6)
    if (!outputs.has(key)) outputs.set(key, [])
    outputs.get(key).push({ g: mesh.geometry, n: 0 })
  }
  assert.ok(stone.all.length > 20000)
  const rows = [...stone.shapes.keys()].filter(name => ['crag', 'ledge', 'face'].includes(name) || /^[bg]\d$/.test(name))
  let visible = 0, early = 0, collapsing = 0
  for (let j = 0; j <= 16; j++) {
    const z = -300 * j, x = 190 * Math.sin(j / 8)
    camera.position.set(x, Math.max(world.height(x, z) + 20, 2420 - j * 145), z)
    for (const sign of [-1, 1]) {
      camera.lookAt(x, camera.position.y - 40, z + sign * 100)
      camera.updateMatrixWorld()
      stone.update(camera)
      frustum.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      const eye = camera.position
      for (const [id, o] of stone.all.entries()) {
        const name = o.shape.name,
          d = Math.hypot(o.x - eye.x, o.y - eye.y, o.z - eye.z),
          row = rows.indexOf(name),
          old = ['crag', 'ledge', 'face'].includes(name) ? 0.0015 * 1.65 : 0.0015,
          small = row === -1 ? old : old / 2,
          span = o.r / d
        if (span < small) continue
        const y = height(id, d)
        ball.center.set(o.x, y + o.shape.half[1] * o.scale * 0.5, o.z)
        ball.radius = o.r
        if (d > 90 + o.r && !frustum.intersectsSphere(ball)) continue
        const tier = row >= 0 && span < 0.011 ? 3 : copyFor(d, o.r, 110),
          collapse = row >= 0 && tier === 3,
          far = collapse && span < 0.007,
          scale = far ? o.scale * smooth(small, 1.85 * small, span) : o.scale,
          morph = far ? row : collapse ? 1 - smooth(0.007, 0.011, span) : 0,
          batch = far ? outputs.get('scree')[0] : outputs.get(name)[tier],
          data = batch.g.attributes.place.data
        if (batch.n === data.count) continue
        const start = 8 * batch.n++
        if (far) visible++
        if (span < old) early++
        if (!far && morph > 0) collapsing++
        assert.deepEqual(data.array.subarray(start, start + 8), new Float32Array([o.x, y, o.z, scale, o.yaw, o.lean, o.flip, morph]))
      }
      for (const levels of outputs.values())
        for (const output of levels) {
          assert.equal(output.g.instanceCount, output.n)
          output.n = 0
        }
    }
  }
  assert.ok(visible > 0 && early > 0 && collapsing > 0)
})

test('grass patches drop only certain snow, rock or submerged interiors, and recover after travel', () => {
  const near = new Uint16Array(world.near.length).fill(6000)
  assert.ok(barren(near, null, 0, 0, 8))
  near.fill(6600)
  assert.ok(!barren(near, null, 0, 0, 8))
  const mask = new Uint8Array(near.length * 4).fill(194)
  assert.ok(barren(near, mask, 0, 0, 8))
  mask.fill(190)
  assert.ok(!barren(near, mask, 0, 0, 8))
  assert.ok(!barren(near, null, -2735, -2000, 30))
  const camera = new T.PerspectiveCamera(),
    scene = new T.Scene(),
    turf = addTurf(scene, { near, quality: 3, height: () => 10 }, { cover: {} }, {})
  for (const x of [0, -3400, 0]) {
    camera.position.set(x, 11, -2000)
    turf.update(camera, 1)
    for (const mesh of scene.children) {
      assert.equal(mesh.visible, x === 0)
      if (!mesh.visible) continue
      const g = mesh.geometry, attr = g.attributes.patchAt,
        half = mesh === scene.children[0] ? 76 : 100,
        seen = new Set()
      assert.equal(attr.meshPerAttribute, 64)
      for (let i = 0; i < g.instanceCount / 64; i++) seen.add(attr.getX(i) + 512 * attr.getY(i))
      assert.equal(seen.size, g.instanceCount / 64)
      for (let j = 0; j < 2 * half; j++)
        for (let i = 0; i < 2 * half; i++)
          if (Math.hypot(i - half, j - half) < half) assert.ok(seen.has((i & ~7) + (j & ~7) * 512))
    }
  }
})
