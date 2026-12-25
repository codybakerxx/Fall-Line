import test from 'node:test'
import assert from 'node:assert/strict'
import kinds from '../src/trees.json' with { type: 'json' }
import { places, scenery, world } from './mountain.js'

const { forest } = await scenery(3)
const tree = (i) => forest.data.subarray(i * 8, i * 8 + 8)

test('the forest is mixed: many sizes, every species, rooted in the ground', () => {
  assert.ok(forest.count > 250000)
  const sizes = [],
    seen = new Set()
  for (let i = 0; i < forest.count; i += 7) {
    const [x, y, z, size, , kind] = tree(i)
    sizes.push(size)
    seen.add(kind & 15)
    // The willows of the high creeks stand sunk to the crown.
    if (i % 91 === 0) assert.ok(Math.abs(world.height(x, z) - y) < 1.2 + (size < 4.5 ? 0.3 * size : 0))
  }
  sizes.sort((a, b) => a - b)
  const at = (q) => sizes[Math.floor(q * sizes.length)]
  assert.ok(at(0.05) < 7 && at(0.95) > 24, 'too uniform: ' + at(0.05) + ' to ' + at(0.95))
  assert.equal(seen.size, kinds.length)
})

test('lighter presets plant a subset of the same trees', async () => {
  let more = forest.count
  for (const q of [2, 1, 0]) {
    const { forest: f } = await scenery(q)
    assert.ok(f.count < more && f.count > 60000)
    more = f.count
    // Whatever Low draws, High also has standing in the same place.
    for (let i = 0; i < f.count; i += 9001) {
      const [x, , z] = f.data.subarray(i * 8, i * 8 + 3)
      let found = false
      forest.around(x, z, 1, (o) => (found ||= Math.abs(forest.data[o] - x) < 1e-3 && Math.abs(forest.data[o + 2] - z) < 1e-3))
      assert.ok(found)
    }
  }
})

test('trunks stop a pilot, branch tips and trails do not', () => {
  for (let i = 100; i < forest.count; i += 40009) {
    const [x, y, z, size] = tree(i)
    assert.ok(forest.collide(x, y + size * 0.3, z))
    assert.equal(forest.collide(x, y + size + 3, z) && size > 30, false)
    assert.ok(forest.getColliders(x, y, z).every((c) => c.shape === 'cylinder' && c.r > 0 && c.hy > 0))
  }
  for (const { points } of places.trails)
    for (const [x, z] of points.slice(4, -4)) assert.equal(forest.collide(x, world.height(x, z) + 1.2, z), false, 'a tree on the trail at ' + x + ', ' + z)
})
