import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// Rest transforms are shared by the animation, fabric anchors and impact shapes.
// Check against the rig itself so a drift in both exports cannot mask a mismatch.
const rest = {
  Pelvis: [null, 0, 0, 0],
  Torso: ['Pelvis', 0, 0.081, 0],
  Helmet: ['Torso', 0, 0.5, -0.013],
  Visor: ['Helmet', 0, 0, 0],
  Container: ['Torso', 0, 0, 0],
}
for (const [side, sign] of [['L', -1], ['R', 1]]) {
  rest['Upper' + side] = ['Torso', sign * 0.213, 0.366, 0]
  rest['Lower' + side] = ['Upper' + side, 0, -0.302, 0]
  rest['Glove' + side] = ['Lower' + side, 0, -0.267, 0]
  rest['Thigh' + side] = ['Pelvis', sign * 0.096, -0.026, 0]
  rest['Shin' + side] = ['Thigh' + side, 0, -0.42, 0]
  rest['Boot' + side] = ['Shin' + side, 0, -0.406, 0]
}

async function inspect(file) {
  const bytes = await readFile(new URL('../public/' + file, import.meta.url))
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const { scene } = await new GLTFLoader().parseAsync(buffer, '')
  const meshes = new Map()
  scene.traverse((obj) => {
    if (!obj.isMesh) return
    const { name, geometry, material } = obj
    const label = file + ' ' + name
    assert.ok(rest[name] && !meshes.has(name) && !Array.isArray(material), label)
    const [parent, x, y, z] = rest[name]
    assert.equal(obj.parent, parent ? scene.getObjectByName(parent) : scene, label)
    assert.ok(obj.position.distanceTo(new Vector3(x, y, z)) < 1e-6, label)
    assert.ok(obj.scale.equals(new Vector3(1, 1, 1)) && Math.abs(obj.quaternion.w) === 1, label)
    const { position, normal, color, uv } = geometry.attributes
    for (const attr of [position, normal, color, uv]) {
      assert.equal(attr.count, position.count, label)
      assert.ok(attr.array.every(Number.isFinite), label)
    }
    const n = new Vector3()
    for (let i = 0; i < normal.count; i++) {
      assert.ok(Math.abs(n.fromBufferAttribute(normal, i).lengthSq() - 1) < 1e-4, label)
    }
    assert.ok(geometry.index.array.every((index) => index < position.count), label)
    meshes.set(name, { faces: geometry.index.count / 3, material: material.name })
  })
  assert.equal(meshes.size, Object.keys(rest).length, file)
  return meshes
}

test('both Blender exports preserve all pilot pivots, UVs, shading and individual mesh LODs', async () => {
  const low = await inspect('pilot.glb')
  const high = await inspect('pilot-hi.glb')
  for (const [name, mesh] of high) {
    assert.equal(mesh.material, low.get(name).material, name)
    assert.ok(mesh.faces >= 3 * low.get(name).faces, name)
  }
})
