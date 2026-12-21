import test from 'node:test'
import assert from 'node:assert/strict'
import { terrain, starts } from '../src/world.js'
import { landIndices, talus } from '../src/talus.js'

test('far mountain tiles keep the same boundary and winding with no cracks', () => {
  const width = 65,
    depth = 65,
    p = new Float32Array(width * depth * 3).fill(5)
  const { index, count } = landIndices(width, depth, p)
  assert.equal(count, (width - 1) * (depth - 1) * 6)
  assert.ok(index.length - count < count / 3)
  function perimeter(triangles) {
    const edges = new Map()
    for (let i = 0; i < triangles.length; i += 3) {
      const [a, b, c] = triangles.subarray(i, i + 3)
      const ab = (b % width) - (a % width),
        ac = (c % width) - (a % width)
      assert.ok(ab * ((c - ac - a) / width) - ac * ((b - ab - a) / width) < 0)
      for (const [s, t] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        const key = Math.min(s, t) * width * depth + Math.max(s, t)
        edges.set(key, (edges.get(key) || 0) + 1)
      }
    }
    assert.ok([...edges.values()].every((n) => n <= 2))
    return new Set([...edges].filter(([, n]) => n === 1).map(([key]) => key))
  }
  const near = perimeter(index.subarray(0, count)),
    far = perimeter(index.subarray(count))
  assert.equal(near.size, 2 * (width + depth - 2))
  assert.deepEqual(near, far)
  p[3 * 146 + 1] = -1
  assert.equal(
    landIndices(width, depth, p).index.length,
    count,
    'shore tiles always retain all seabed vertices',
  )
})

test('talus packs reproducible, nonflat normals with local cavity shade', () => {
  const data = talus(128)
  assert.equal(data.length, 128 * 128 * 4)
  assert.deepEqual(data, talus(128))
  for (const channel of [0, 1, 2, 3]) {
    const values = new Set()
    for (let i = channel; i < data.length; i += 4) values.add(data[i])
    assert.ok(values.size > 64)
  }
})

test('quarter-metre launch paths and real cliff geometry agree with the Ultra collision mesh', () => {
  const w = terrain(false, 3)
  assert.equal(w.quality, 3)
  for (const site of starts) {
    const i = w.xs.indexOf(site.x),
      j = w.zs.indexOf(0)
    assert.ok(i >= 0 && j >= 0)
    assert.equal(w.xs[i + 1], site.x + 0.25)
    assert.equal(w.zs[j + 1], 0.25)
    const q = i + j * w.nx
    assert.equal(w.height(site.x, 0), w.h[q])
    assert.equal(w.height(site.x + 0.125, 0.125), (w.h[q + 1] + w.h[q + w.nx]) / 2)
    assert.ok(w.height(site.x, 0) - w.height(site.x, -6) > 200)
    for (let z = 0; z < site.z; z += 0.25)
      assert.ok(Math.abs(w.height(site.x, z) - w.height(site.x, z + 0.25)) < 0.15)
  }
  const x = starts[2].x
  assert.ok(w.height(x - 100, -770) > w.height(x, -770) + 225)
  assert.ok(w.height(x + 100, -1040) > w.height(x, -1040) + 225)
})
