import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { addWalls } from '../src/walls.js'

// One long, steep face with flat ground a kilometre away. Enough patches to
// cross the 16-bit index boundary in the widest net.
const terrain = {
  top: (x) => Math.min(1200, Math.max(10, 600 + 2 * (x - 1000))),
  onIce: () => false,
}

// Compare the triangles actually drawn, irrespective of their buffer slots.
function surface({ geometry: g }) {
  const { position, push, facing } = g.attributes
  const data = new Float32Array(g.drawRange.count * 10)
  for (let i = 0; i < g.drawRange.count; i++) {
    const p = g.index.array[i]
    assert.ok(p < position.count && position.getY(p) > 0)
    for (let c = 0; c < 3; c++) {
      data[i * 10 + c] = position.array[p * 3 + c]
      data[i * 10 + c + 3] = push.array[p * 3 + c]
    }
    for (let c = 0; c < 4; c++) data[i * 10 + c + 6] = facing.array[p * 4 + c]
  }
  return data
}

test('cliff buffers grow on demand, survive a look back and compact without losing a face', () => {
  const scene = new T.Scene(), casters = [], camera = new T.PerspectiveCamera(65, 0.5)
  const walls = addWalls(scene, terrain, { add: (m) => casters.push(m) }, { uniforms: {}, fragment: '' }, 0)
  const { meshes } = walls
  function look(x, direction = 1) {
    camera.position.set(x, 600, 0)
    camera.lookAt(x + direction, 600, 0)
    camera.updateMatrixWorld()
    walls.update(camera, 0, null, true)
    assert.deepEqual(walls.missing(), [Infinity, Infinity, Infinity])
  }
  const sizes = () => meshes.map((m) => m.geometry.attributes.position.count)
  const counts = () => meshes.map((m) => m.geometry.drawRange.count)
  const versions = () => meshes.map((m) => m.geometry.index.version)
  const wait = () => {
    for (let i = 0; i < 310; i++) walls.update(camera, 0, null)
  }

  look(0)
  const cold = sizes()
  assert.ok(cold.reduce((a, b) => a + b) <= 50 * 21 ** 2)
  assert.deepEqual(counts(), [0, 0, 0])
  assert.equal(walls.collide(1000, 600, 0), true)
  assert.equal(walls.collide(1000, 610, 0), false)
  let retired = 0
  for (const m of meshes) m.geometry.addEventListener('dispose', () => retired++)

  look(990)
  assert.equal(retired, 3)
  assert.ok(sizes().every((v, i) => v > cold[i]))
  assert.ok(meshes[2].geometry.index.array instanceof Uint32Array)
  assert.equal(scene.children.length, 3)
  assert.equal(casters.length, 2)
  for (let i = 0; i < casters.length; i++) assert.equal(casters[i], meshes[i])
  const front = counts(), uploaded = versions()
  assert.ok(front.every((n) => n > 0))
  look(990)
  assert.deepEqual(versions(), uploaded)
  look(990, -1)
  assert.notDeepEqual(counts(), front)
  look(990)
  assert.deepEqual(counts(), front)

  look(925)
  const near = sizes()[0], before = surface(meshes[0])
  assert.ok(before.length > 0)
  wait()
  assert.ok(sizes()[0] < near)
  assert.deepEqual(surface(meshes[0]), before)
  look(0)
  wait()
  assert.deepEqual(sizes(), cold)
  assert.deepEqual(walls.live(), [0, 0, 0])
  assert.equal(walls.collide(1000, 600, 0), true)
  look(990)
  assert.deepEqual(counts(), front)
})
