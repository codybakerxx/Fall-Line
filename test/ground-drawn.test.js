import test from 'node:test'
import assert from 'node:assert/strict'
import { drawnHeight } from '../src/ground.js'
import { X0, Z0 } from '../src/world.js'

test('edge samples share three exact terrain corners, including across cache boundaries', () => {
  for (const cell of [80 / 24, 40 / 24, 40 / 32, 40 / 64]) {
    let calls = 0
    const h = (i, j) => 1200 + i * j + j * j / 7 + i / 13
    const sample = drawnHeight({
      height(x, z) {
        calls++
        return h(Math.round((x - X0) / cell), Math.round((z - Z0) / cell))
      },
    }, cell)
    for (const i of [0, 1, -8, 9272, 0]) {
      const j = 0
      const at = (u, v) => sample(X0 + (i + u) * cell, Z0 + (j + v) * cell)
      const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1)
      calls = 0
      for (let n = 0; n < 50; n++) {
        assert.ok(Math.abs(at(.25, .375) - ((i & 1) ? .375*a + .25*b + .375*c : .625*a + .125*c + .25*d)) < 1e-7)
      }
      assert.ok(calls <= 3)
      assert.ok(Math.abs(at(.75, .625) - ((i & 1) ? .375*b + .25*c + .375*d : .25*a + .125*b + .625*d)) < 1e-7)
      assert.ok(calls <= 4)
    }
  }
})
