import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { drawnHeight, terrainGrid } from '../src/ground.js'
import { addTurf } from '../src/turf.js'

function field(quality, options = {}, economy) {
  const scene = new Scene(), camera = new PerspectiveCamera(67, .6, .1, 5000)
  const world = { quality, height: () => 10, ...options }
  const turf = addTurf(scene, world, { cover: {} }, {}, economy)
  const frame = (x, z, time = 0, yaw = 0, up = 1.5) => {
    camera.position.set(x, world.height(x, z) + up, z)
    camera.rotation.y = yaw
    camera.updateMatrixWorld()
    turf.update(camera, time)
  }
  return { world, frame, camera, scene, meshes: scene.children }
}

// Reconstruct the same positions as the vertex shader from a batch of
// visible patches. We check the ground under each bunch, including Low.
function roots({ geometry, material }) {
  const { root, patchAt } = geometry.attributes
  const { value: origin } = material.uniforms.origin
  const spacing = Number(material.defines.SPACING)
  const points = new Map()
  for (let i = 0; i < geometry.instanceCount; i++) {
    if (root.getX(i) < 0) continue
    const patch = Math.floor(i / patchAt.meshPerAttribute), seed = root.getW(i)
    const x = (origin.x + patchAt.getX(patch) + i % 8 + (seed & 4095) / 4096) * spacing
    const z = (origin.y + patchAt.getY(patch) + (i >> 3) % 8 + (seed >>> 12) / 4096) * spacing
    points.set(x + ',' + z, new Vector3(x, root.getX(i), z))
  }
  return points
}

test('grass uses the visible terrain triangles and stays put across patch boundaries and seeks', () => {
  for (const quality of [0, 1, 2, 3]) {
    const { frame, world, meshes: [near, far] } = field(quality, {
      height: (x, z) => 25 + Math.sin(x) * .28 + Math.sin(z * .8) * .6,
    })
    const [leaf, grid] = terrainGrid[quality], drawn = drawnHeight(world, leaf / grid)
    frame(-20, -14)
    assert(near.visible && far.visible)
    const start = roots(near)
    assert(start.size > 100)
    for (const { x, y, z } of start.values()) assert(Math.abs(y - drawn(x, z)) < .00001)
    const { root } = near.geometry.attributes, version = root.version
    frame(-20, -14, .1)
    assert.equal(root.version, version)
    frame(-17, -14, .7)
    const advanced = roots(near)
    assert([...start.keys()].filter(key => advanced.has(key)).length > 100)
    frame(143, 780, 6)
    frame(-20, -14)
    assert.deepEqual(roots(near), start)
  }
})

test('a Low phone omits patches behind the view and never draws through floors, lake or streams', () => {
  const { frame, meshes: [near, far] } = field(0, {
    halls: [{ x: 0, z: -3, cos: 0, sin: 1, w: 1.2, d: .5 }],
    water: x => x > 1 ? 11 : 0,
    wadeLevel: x => x < -1.5 ? 10.2 : 0,
  })
  frame(0, 0)
  for (const mesh of [near, far]) {
    const points = roots(mesh)
    assert(points.size > 10)
    for (const { x, z } of points.values()) {
      assert(x <= 1 && x >= -1.5)
      assert(Math.abs(z + 3) >= 1.2 || Math.abs(x) >= .5)
    }
  }
  const before = [...roots(near).values()]
  assert(before.some(p => p.z < -5) && !before.some(p => p.z > 5))
  frame(0, 0, .5, Math.PI)
  const after = [...roots(near).values()]
  assert(after.some(p => p.z > 5) && !after.some(p => p.z < -5))
  frame(0, 0, 1, 0, 100)
  assert(!near.visible && !far.visible)
})

test('battery saver gradually shortens both draws and restores the original patches', () => {
  let economy = false
  const { frame, meshes } = field(0, {}, () => economy)
  frame(0, 0)
  const counts = () => meshes.map(mesh => mesh.geometry.instanceCount)
  const full = counts(), range = meshes[0].material.uniforms.range
  economy = true
  frame(0, 0, .01)
  assert(range.value < 1 && range.value > .98)
  for (let i = 1; i <= 30; i++) frame(0, 0, i / 30)
  assert(counts().every((n, i) => n > 0 && n < full[i]))
  economy = false
  for (let i = 31; i <= 60; i++) frame(0, 0, i / 30)
  assert.deepEqual(counts(), full)
  assert.equal(range.value, 1)
})

test('a complete ridge hides distant grass, but a gap or a higher view reveals it', () => {
  function visible(up, gap) {
    const { frame, meshes: [, far] } = field(1, {
      height: (x, z) => z < -2 && z > -13 && Math.abs(x) >= gap ? 14 : 10,
    })
    frame(0, 0, 0, 0, up)
    return [...roots(far).values()].some(({ x, z }) => z < -27 && Math.abs(x) < 1)
  }
  assert(!visible(1.5, 0))
  assert(visible(1.5, 1))
  assert(visible(6, 0))
})

test('the lower leaves fit the original triangle budget and filter at the drawn pixel size', () => {
  for (const quality of [0, 1, 2, 3]) {
    const { frame, camera, scene, meshes: [near, far] } = field(quality)
    const { position } = near.geometry.attributes
    const tips = new Set(), starts = new Map()
    for (let i = 0; i < position.count; i++) {
      const blade = position.getZ(i)
      if (position.getY(i) === 0) starts.set(blade, (starts.get(blade) ?? 0) + 1)
      if (position.getY(i) === 1) {
        assert.equal(position.getX(i), 0)
        tips.add(blade)
      }
    }
    assert(tips.size >= 10 && tips.size > Number(near.material.defines.TALL))
    for (const blade of tips) assert.equal(starts.get(blade), 2)
    assert(near.geometry.index.count / 3 <= [40, 45, 77, 91][quality])
    assert(far.geometry.index.count / 3 <= [12, 15, 15, 21][quality])
    for (const [x, y, fov] of [[390, 844, 77], [960, 540, 63]]) {
      scene.userData.size = { x, y }
      camera.aspect = x / y
      camera.fov = fov
      camera.updateProjectionMatrix()
      frame(0, 0)
      const pixel = 2 * Math.tan(fov * Math.PI / 360) / y
      for (const mesh of [near, far]) assert(Math.abs(mesh.material.uniforms.pixel.value - pixel) < 1e-9)
    }
  }
})
