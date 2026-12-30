import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gzipSync, gunzipSync } from 'node:zlib'
import * as T from 'three'
import { addForest, ridgeScreen, trimCards } from '../src/forest.js'
import kinds from '../src/trees.json' with { type: 'json' }
import { X0 } from '../src/world.js'

const cards = await readFile(new URL('../public/world/boughs.bin', import.meta.url))

test('a ridge must cover the full tree block, including the side of a gap and the crowns', () => {
  const eye = new T.Vector3(0, 20, 0)
  const box = new T.Box3(new T.Vector3(-320, 0, 2600), new T.Vector3(320, 30, 3240))
  const screen = gap => ridgeScreen({
    block: 80,
    range(x, z, size, out) {
      out[0] = out[1] = gap && x * 80 + X0 === 80 ? 0 : 160
    },
  })
  const blocked = screen(false)
  assert.ok(blocked(eye, box))
  assert.ok(!screen(true)(eye, box))
  box.max.y = 1400
  assert.ok(!blocked(eye, box))
  eye.y = 1620
  assert.ok(!blocked(eye, box))
})

test('only the empty upper edge of side cards moves on either detail level', () => {
  const data = gunzipSync(cards)
  let count = 0
  for (const kind of kinds) for (const [level, l] of kind.lods.entries()) {
    const source = data.buffer.slice(data.byteOffset + l.v, data.byteOffset + l.v + l.nv * 16)
    const before = new Uint16Array(source.slice(0)), after = new Uint16Array(source)
    trimCards(source, level === 0)
    for (let k = 0; k < before.length; k += 8) {
      if (before[k + 5] === after[k + 5]) continue
      const rows = level ? 2 : 4, i = k / 8 % (5 * rows)
      assert.ok(i >= 3 * rows && i % 2 === 0)
      assert.ok(after[k + 5] > before[k + 5] && after[k + 5] < before[k + 13])
      for (const p of [3, 4, 6, 7]) assert.equal(before[k + p], after[k + p])
      count++
    }
  }
  assert.ok(count > 1000)
})

test('near instances survive a still frame, update on contact, clear after recoil and restore after a lake view', async () => {
  const scene = new T.Scene()
  const forest = await addForest(scene, { quality: 0, height: () => 0 }, {}, {},
    async name => name === 'trees.bin' ? gzipSync(new Uint8Array()) : cards)
  const camera = new T.PerspectiveCamera(80, 1, .1, 20000)
  camera.position.set(-3150, 2, -1450)
  camera.updateMatrixWorld()
  forest.update(camera, 0)
  const b = scene.children.find(m => m.visible && m.geometry.attributes.touchAt)
  assert.ok(b)
  const list = b.geometry.attributes.root.data, initial = list.version
  const visible = () => scene.children.map(m => m.visible)
  const main = visible()
  forest.mirrored(true, new T.Vector3(0, 10000, 0))
  assert.notDeepEqual(visible(), main)
  forest.mirrored(false, camera.position)
  assert.deepEqual(visible(), main)
  camera.position.x += .3
  forest.update(camera, .01)
  assert.equal(list.version, initial)
  const id = forest.data.findIndex((v, i) => i % 8 === 0 && v === list.array[0] && forest.data[i + 2] === list.array[2])
  const contacts = new Map([[id, { x: 0, y: 2, z: 0, dx: .5, dy: 0, dz: 0 }]])
  forest.brush.sample = () => contacts
  forest.update(camera, .02)
  assert.equal(list.array[11], .5)
  contacts.clear()
  forest.update(camera, .03)
  assert.equal(list.array[11], 0)
  camera.rotateY(Math.PI)
  camera.updateMatrixWorld()
  forest.update(camera, .04)
  assert.ok(!b.visible || list.version > initial + 2)
})

test('dense aspens reserve nearest branches in every direction and keep the other crowns', async () => {
  const { world, read } = await import('./mountain.js')
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(76, 844 / 390, .1, 20000)
  const forest = await addForest(scene, { ...world, quality: 0 }, {}, {}, read)
  const photo = scene.children.find(m => m.geometry.attributes.root && !m.geometry.attributes.touchAt)
  const { modelRange, nearLimit } = photo.material.uniforms
  const x = 160, z = 6100, y = world.height(x, z) + 16
  camera.position.set(x, y, z)
  const target = new T.Vector3(), expected = new Set()
  let radius, checked = 0
  for (const dx of [-1, 1]) {
    camera.lookAt(x + dx, y - .25, z)
    camera.updateMatrixWorld()
    forest.update(camera, 0)
    const limit = modelRange.value[11]
    assert.ok(limit > 30 && limit < nearLimit.value)
    if (radius) assert.equal(limit, radius, 'turns must not change model distance')
    radius = limit
    const frustum = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const d = forest.data
    forest.around(x, z, limit, o => {
      if ((d[o + 5] & 15) !== 11) return
      target.fromArray(d, o)
      if (target.distanceTo(camera.position) < .88 * limit && frustum.containsPoint(target)) expected.add(target.toArray().join())
    })
    checked += expected.size
    for (const mesh of scene.children) {
      const g = mesh.geometry
      if (!mesh.visible || !g.attributes.touchAt) continue
      assert.equal(mesh.material.uniforms.modelRange, modelRange)
      for (let i = 0; i < g.instanceCount; i++)
        expected.delete(target.fromBufferAttribute(g.attributes.root, i).toArray().join())
    }
    assert.equal(expected.size, 0, 'a tree with its photograph hidden also lost its branches')
  }
  // This camera is on the edge of the stand. One direction faces the clearing.
  assert.ok(checked > 100, `only ${checked} aspens covered by the two views`)
  camera.position.y += 1000
  forest.update(camera, 0)
  assert.equal(modelRange.value[11], nearLimit.value)
})
