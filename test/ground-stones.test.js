import test from 'node:test'
import assert from 'node:assert/strict'
import { read, world } from './mountain.js'
import { gunzip } from '../src/world.js'
import { addBoulders, readStone, rockHeight } from '../src/crags.js'
import { coarseSurvey, drawnHeight, terrainGrid } from '../src/ground.js'

const bytes = await gunzip(await read('stone.bin'))
const rocks = await gunzip(await read('rocks.bin'))

// Inspect the real collider vertices, independent of the anchor calculation.
// At least one has to enter the terrain, even on the downhill side of a crest.
function grounded(o, y, ground) {
  const { v } = o.shape.hull, [hx, hy, hz] = o.shape.half,
    c = Math.cos(o.lean), s = Math.sin(o.lean), scale = o.scale / 32767
  for (let i = 0; i < v.length; i += 3) {
    const u = v[i] * hx * scale * o.flip,
      a = v[i + 1] * hy * scale, b = v[i + 2] * hz * scale,
      w = s * a + c * b
    if (y + c * a - s * b <= ground(o.x + o.cos * u + o.sin * w, o.z - o.sin * u + o.cos * w)) return true
  }
  return false
}

for (const quality of [0, 3]) test('the loose stones touch both the survey and the visible ground at tier ' + quality, async () => {
  const stone = readStone(bytes, JSON.parse(new TextDecoder().decode(await read('stone.json'))))
  const terrain = { ...world, quality }, [leaf, grid, reach] = terrainGrid[quality]
  const boulders = addBoulders(stone, rocks, terrain), ground = drawnHeight(terrain, leaf / grid)
  assert.ok(boulders.length > 22000)
  for (const o of boulders) {
    assert.ok(grounded(o, o.y, ground), 'detached at ' + o.x + ', ' + o.z)
    assert.ok(grounded(o, o.y, terrain.height), 'detached from physics at ' + o.x + ', ' + o.z)
  }
  const display = rockHeight(terrain, stone.all)
  const coarse = { height: coarseSurvey(terrain) }
  for (const level of [1, 2, 4]) {
    const distance = reach * 2 ** (level - 1),
      surface = drawnHeight(level === 1 ? terrain : coarse, leaf / grid * 2 ** level)
    let lowered = 0
    for (let i = 0; i < stone.all.length; i++) {
      const o = stone.all[i]
      if (o.r < .0026 * distance || o.y <= 0) continue
      const y = o.y, far = display(i, distance)
      if (far < y) lowered++
      assert.ok(grounded(o, far, surface), 'above level ' + level + ' at ' + o.x + ', ' + o.z)
      assert.equal(display(i, 5), y)
      assert.equal(o.y, y)
      assert.equal(display(i, distance), far)
    }
    assert.ok(lowered > 0)
  }
})

test('a loose stone follows the moving terrain grid continuously, without moving its collider', () => {
  const terrain = { quality: 0, height: () => 75 },
    o = { shape: { half: [1, 1, 1] }, x: 0, y: 78, z: 0, scale: 1 },
    display = rockHeight(terrain, [o]), reach = terrainGrid[0][2]
  const a = display(0, reach * .6), b = display(0, reach * .94)
  assert.equal(a, 78)
  assert.ok(b < 75)
  assert.ok(Math.abs(display(0, reach * .77) - (a + b) / 2) < 1e-8)
  assert.equal(display(0, 0), 78)
})
