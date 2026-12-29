import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, PerspectiveCamera } from 'three'
import { sow } from '../src/plants.js'
import { thrift } from '../src/thrift.js'

test('plants only reserve instances in a visited biome and reuse them on return', () => {
  const old = thrift.on
  thrift.on = true
  try {
    const scene = new Scene()
    const camera = new PerspectiveCamera()
    const shape = b => b.box(0, 0, 0, 1, 1, 1, [.5, .4, .2], 0)
    const plants = sow(scene, { quality: 0, height: () => 0 }, {}, { add() {} }, {
      kinds: [{ name: 'test', builds: [shape, shape], step: 4, reach: [10], share: 1 }],
      planted: (_, k, i, j) => !i && !j && { pick: 0, x: 0, y: 1, z: 0, yaw: 0, size: 1, tone: 1 },
      away: x => x > 50,
    })
    const [plant, unused] = scene.children
    const { geometry } = plant
    assert(geometry.isInstancedBufferGeometry)
    assert(!geometry.attributes.skin)
    camera.position.set(100, 0, 0)
    plants.update(camera)
    assert(!geometry.attributes.spot)
    camera.position.set(0, 100, 0)
    plants.update(camera)
    assert(!geometry.attributes.spot)
    camera.position.set(0, 0, 0)
    plants.update(camera)
    const { position, spot, more } = geometry.attributes
    assert.equal(geometry.instanceCount, 1)
    assert.deepEqual(Array.from(spot.array.slice(0, 4)), [0, 1, 0, 80])
    for (const a of [position, spot, more]) a.onUploadCallback()
    assert.equal(position.array, null)
    camera.position.x = 100
    plants.update(camera)
    assert(!plant.visible)
    camera.position.x = 1
    plants.update(camera)
    assert(plant.visible && spot.array && more.array)
    assert.equal(geometry.attributes.spot, spot)
    camera.position.y = 100
    plants.update(camera)
    assert(!plant.visible)
    camera.position.y = 1
    plants.update(camera)
    assert(plant.visible)
    assert(!unused.geometry.attributes.spot && !unused.visible)
  } finally {
    thrift.on = old
  }
})

test('vertical zoom finishes planting without further input even on slow frames', t => {
  let ms = 0
  t.mock.method(performance, 'now', () => ms += 5)
  const camera = new PerspectiveCamera()
  const scene = new Scene()
  const kind = {
    name: 'bush', step: 4, share: 1, reach: [20],
    builds: [b => b.box(0, 0, 0, 1, 1, 1, [.5, .4, .2], 0)],
  }
  const plants = sow(scene, { quality: 0, height: () => 0 }, {}, { add() {} }, {
    kinds: [kind, kind],
    planted: (_, k, i, j) => !i && !j && { pick: 0, x: 0, y: 0, z: 0, yaw: 0, size: 1, tone: 1 },
    away: () => false,
  })
  camera.position.y = 100
  plants.update(camera)
  camera.position.y = 3
  plants.update(camera)
  assert(plants.needsMapDraw())
  for (let i = 0; i < 12 && plants.needsMapDraw(); i++) plants.update(camera)
  assert(!plants.needsMapDraw())
  assert(scene.children.every(m => m.visible && m.geometry.instanceCount === 1))
})

test('meadow shadows compile the shared flower vertex program at the same graphics level', () => {
  for (const quality of [0, 1, 2, 3]) {
    const scene = new Scene()
    let count = 0
    const shadows = {
      add(mesh, depth) {
        assert.equal(depth.vertexShader, mesh.material.vertexShader)
        assert.equal(depth.defines.LEVEL, quality)
        assert.equal(mesh.material.defines.LEVEL, quality)
        count++
      },
    }
    const kind = {
      name: 'meadow', step: 4, share: 1, reach: [20, 30, 40, 50],
      builds: [b => b.box(0, 0, 0, 1, 1, 1, [.5, .4, .2], 0)],
    }
    sow(scene, { quality }, {}, shadows, { kinds: [kind], soft: true })
    assert.ok(count > 0)
  }
})
