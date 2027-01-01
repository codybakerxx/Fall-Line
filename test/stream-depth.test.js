import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { addStream, planStream, waterside } from '../src/stream.js'
import { addRivers } from '../src/river.js'

const bend = [[0, 0, 2], [0.7, 4, 2.8], [1.3, 8, 2], [0.9, 12, 1.7], [0, 16, 2.3]]

test('a wader follows the actual triangles around a bend and across both banks', () => {
  const scene = new Scene(), world = { height: (x, z) => 150 - 0.06 * z + 0.03 * x }
  const plan = addStream(scene, world, [bend, [[0, 20, 2], [0, 24, 2]]])
  const { surface } = waterside([plan])
  const geometry = scene.children[0].geometry
  const p = geometry.attributes.position.array, indices = geometry.index.array
  // On a phone, Three drops the buffers and the rest of the plan can go.
  geometry.attributes.position.array = plan.p = plan.skin = null
  const centre = (i, k) => (p[3 * indices[i] + k] + p[3 * indices[i + 1] + k] + p[3 * indices[i + 2] + k]) / 3
  for (let i = 0; i < indices.length; i += 3)
    assert.ok(Math.abs(surface(centre(i, 0), centre(i, 2)) - centre(i, 1)) < 1e-5)
  assert.equal(surface(4, 15), 0, 'beyond the bank')
  assert.equal(surface(0, 18), 0, 'gap between courses')
  assert.equal(surface(2000, 0), 0, 'far from water')
})

test('a hanging fall is audible but cannot immerse the walker below it', () => {
  const fall = planStream([[0, 0, 2], [0, 6, 2], [0, 12, 2], [0, 18, 2], [0, 24, 2]], {
    height: (x, z) => 500 - 3 * Math.min(z, 12),
  })
  const hear = waterside([fall])
  assert.ok(hear(0, 480, 8).roar > 0)
  assert.equal(hear.surface(0, 8), 0)
  assert.ok(hear.surface(0, 23) > 464, 'calm water below the drop')
})

test('the high river still catches the camera at a waterfall but spares the walker', () => {
  const y = (z) => Math.max(180, 200 - 4 * Math.max(0, z - 10))
  const course = Array.from({ length: 16 }, (_, i) => [0, i * 2, 3, y(i * 2)])
  const high = addRivers(new Scene(), { height: (x, z) => y(z) - 1 }, [course])
  const hear = waterside([high])
  assert.ok(hear(0, 201, 8).brook > 0)
  assert.equal(hear.surface(0, 8), 0, 'the high river already has its own index')
  assert.ok(high.surface(0, 13) > 190)
  assert.equal(high.surface(0, 13, true), 0)
  assert.ok(high.surface(0, 20, true) > 179)
  assert.equal(high.surface(0, 20, true), high.surface(0, 20))
})
