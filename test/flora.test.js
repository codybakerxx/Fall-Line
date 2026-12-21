import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Matrix4, Texture } from 'three'
import { treeGeometry, addGroves, groveRadius } from '../src/groves.js'
import { addScree, chipGeometry, pathCentre } from '../src/scree.js'
import { starts, noise } from '../src/world.js'

test('Close trees and talus have complete geometry at each detail level', () => {
  for (const quality of [1, 2, 3]) {
    for (const geo of [
      treeGeometry(false, quality),
      treeGeometry(true, quality),
      chipGeometry(quality),
    ]) {
      const { position, normal, color, uv } = geo.attributes
      for (const a of [position, normal, color, uv]) {
        assert.equal(a.count, position.count)
        assert.ok(a.array.every(Number.isFinite))
      }
      for (let i = 0; i < normal.count; i++) {
        assert.ok(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > 0.99)
      }
      if (geo.index) {
        assert.ok(geo.index.array.every((i) => i < position.count))
        geo.computeBoundingBox()
        assert.ok(geo.boundingBox.max.y >= 0.99)
        assert.ok(geo.boundingBox.min.y < 0)
      }
    }
  }
  assert.equal(
    chipGeometry(2).attributes.position.count,
    chipGeometry(0).attributes.position.count * 4,
  )
})

test('A grove upgrades at its exact physical roots and retires at altitude', () => {
  const rows = new Float32Array([
    1, 50, 2, 10, 0.7, 0.8, 0.9, 2, 0, 0, 4, 49, 2, 14, 0.7, 0.8, 0.9, 6, 0, 0,
  ])
  const cells = [{ x: 72, z: 72, rows }]
  for (const quality of [0, 1, 2, 3]) {
    const scene = new Scene()
    const move = addGroves(scene, quality, cells, 10, { value: 0 }, new Texture())
    move(1, 55, 2)
    assert.equal(scene.children.length, quality ? 2 : 0)
    for (const [i, mesh] of scene.children.entries()) {
      const matrix = new Matrix4()
      assert.ok(mesh.visible)
      assert.equal(mesh.count, 1)
      mesh.getMatrixAt(0, matrix)
      assert.deepEqual(matrix.elements.slice(12, 15), Array.from(rows.slice(i * 10, i * 10 + 3)))
      assert.equal(matrix.elements[5], rows[i * 10 + 3])
    }
    move(1, 70 + groveRadius[quality], 2)
    for (const mesh of scene.children) assert.equal(mesh.count, 0)
  }
})

test('Scree placement is deterministic on replay and clear of the approach path', () => {
  const scene = new Scene()
  const move = addScree(scene, { starts, noise, height: () => 1060, shade: () => 1 }, 2)
  move(0, 1063, 7)
  const mesh = scene.children[0],
    n = mesh.count
  assert.ok(n > 0 && n <= mesh.instanceMatrix.count)
  const first = mesh.instanceMatrix.array.slice(0, n * 16)
  for (let i = 0; i < first.length; i += 16) {
    const x = first[i + 12],
      z = first[i + 14]
    if (z >= 0 && z < 26) assert.ok(Math.abs(x - pathCentre(starts[0], z)) > 1.47)
  }
  move(0, 1400, 7)
  assert.equal(mesh.visible, false)
  move(602, 1063, 47)
  move(0, 1063, 7)
  assert.equal(mesh.count, n)
  assert.deepEqual(mesh.instanceMatrix.array.slice(0, n * 16), first)
})
