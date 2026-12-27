import test from 'node:test'
import assert from 'node:assert/strict'
import { PARK_SNOW } from '../src/build.js'
import { drawnHeight } from '../src/ground.js'
import { planPark } from '../src/park.js'
import { buildPark } from '../src/parkview.js'
import { X0, Z0 } from '../src/world.js'
import { places, world } from './mountain.js'

test('edge samples share three exact terrain corners, including across cache boundaries', () => {
  for (const cell of [80 / 24, 40 / 24, 40 / 32, 40 / 64]) {
    let calls = 0
    const h = (i, j) => 1200 + i * j + (j * j) / 7 + i / 13
    const sample = drawnHeight(
      {
        height(x, z) {
          calls++
          return h(Math.round((x - X0) / cell), Math.round((z - Z0) / cell))
        },
      },
      cell,
    )
    for (const i of [0, 1, -8, 9272, 0]) {
      const j = 0
      const at = (u, v) => sample(X0 + (i + u) * cell, Z0 + (j + v) * cell)
      const a = h(i, j),
        b = h(i + 1, j),
        c = h(i, j + 1),
        d = h(i + 1, j + 1)
      calls = 0
      for (let n = 0; n < 50; n++) {
        const expected = i & 1 ? 0.375 * a + 0.25 * b + 0.375 * c : 0.625 * a + 0.125 * c + 0.25 * d
        assert.ok(Math.abs(at(0.25, 0.375) - expected) < 1e-7)
      }
      assert.ok(calls <= 3)
      const other = i & 1 ? 0.375 * b + 0.25 * c + 0.375 * d : 0.25 * a + 0.125 * b + 0.625 * d
      assert.ok(Math.abs(at(0.75, 0.625) - other) < 1e-7)
      assert.ok(calls <= 4)
    }
  }
})

for (const low of [false, true]) test('park contact matches every emitted snow triangle, including kicker lips and half pipe on ' + (low ? 'Low' : 'High'), () => {
  const park = planPark(places, world.base)
  const meshes = buildPark(park, world.height, low)
  let triangles = 0
  for (const b of meshes) {
    for (let k = 0; k < b.i.length; k += 3) {
      const a = b.i[k] * 3,
        c = b.i[k + 1] * 3,
        d = b.i[k + 2] * 3
      if (b.s[a + 2] !== PARK_SNOW) continue
      const [x, y, z] = [0, 1, 2].map((i) => (b.p[a + i] + b.p[c + i] + b.p[d + i]) / 3)
      assert.ok(Math.abs(park.drawn(x, z) - y) < 0.0001, 'gap at ' + x + ', ' + z)
      triangles++
    }
  }
  assert.ok(triangles > 40000)
  assert.equal(park.drawn(0, 0), -Infinity)
})
