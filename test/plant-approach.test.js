import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene } from 'three'
import { groundOf, kinds } from '../src/alpine.js'
import { sow } from '../src/plants.js'
import { addTurf } from '../src/turf.js'
import { X0 } from '../src/world.js'

test('large flowers are ready before a dive, stay put on approach, and turn with the view', () => {
  const scene = new Scene(), camera = new PerspectiveCamera()
  const meadow = sow(scene, { quality: 0, height: () => 0 }, {}, {}, {
    kinds: [{
      name: 'flower', flat: true, step: 1, share: 1, reach: [20], size: [1, 2],
      builds: [b => b.box(0, 0, 0, 1, 1, 1, [.5, .4, .2], 0)],
    }],
    away: () => false,
    planted: (_, k, i, j) => !i && (Math.abs(j) === 22 || !j) && {
      pick: 0, x: i, y: 0, z: j, yaw: 1, size: j ? 2 : 1, tone: 1,
    },
  })
  const [mesh] = scene.children
  const frame = y => {
    camera.position.y = y
    meadow.update(camera)
    const { attributes, instanceCount } = mesh.geometry
    return Array.from({ length: instanceCount }, (_, i) => attributes.spot.getZ(i))
  }
  assert.deepEqual(frame(35), [-22, 0])
  assert(!mesh.visible)
  const { spot } = mesh.geometry.attributes
  assert.equal(spot.count, Math.ceil(Math.PI * 20 ** 2) + 8)
  assert.equal(spot.getW(0), 28 * 8 + 1)
  const version = spot.version
  assert.deepEqual(frame(2), [-22, 0])
  assert(mesh.visible)
  assert.equal(mesh.material.uniforms.clearance.value, 2)
  assert.equal(spot.version, version)
  camera.rotation.y = Math.PI
  assert.deepEqual(frame(2), [0, 22])
  assert.equal(meadow.needsMapDraw(), false)
})

test('the outer turf is already present above the old ground clearance cut', () => {
  for (const [quality, altitude] of [[1, 30], [2, 64], [3, 90]]) {
    const scene = new Scene(), camera = new PerspectiveCamera()
    const turf = addTurf(scene, { quality, height: () => 10 }, { cover: {} }, {})
    camera.position.set(X0 - 100, 10 + altitude, 2000)
    turf.update(camera, 0)
    const [near, far] = scene.children
    assert(!near.visible && far.visible)
    assert.equal(far.material.uniforms.clearance.value, altitude)
    const patches = far.geometry.attributes.patchAt
    const version = patches.version
    camera.position.y = 11
    turf.update(camera, 1)
    assert(near.visible && far.visible)
    assert.equal(patches.version, version)
    assert.equal(far.material.uniforms.clearance.value, 1)
  }
})

test('early meadow rejection never underestimates the habitat of any species', () => {
  for (const kind of kinds)
    for (const cover of [.2, .4, .48, .53, .58, .8]) {
      const g = groundOf(cover)
      const best = kind.where(g, -9, kind.peak ?? 3000)
      for (const wet of [-9, -.5, 0, 1, 4, 16, 40])
        for (let altitude = 1200; altitude <= 4400; altitude += 100)
          assert(kind.where(g, wet, altitude) <= best, kind.name)
    }
})
