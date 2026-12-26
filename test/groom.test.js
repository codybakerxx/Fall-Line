import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GROOM, groomRuns, snowOf } from '../src/groom.js'
import { CELLS, ROWS, smooth } from '../src/world.js'

const places = JSON.parse(await readFile(new URL('../public/world/places.json', import.meta.url), 'utf8'))
const ways = new Uint8Array(CELLS * ROWS * 4).fill(79)
const groom = groomRuns(places, ways)
const loose = snowOf(places, {}, groom)

test('the groomer follows the whole width between stations, including narrow traverses', () => {
  for (const { name, points, half } of [...places.pistes, places.park]) {
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1], [bx, bz] = points[i]
      const dx = bx - ax, dz = bz - az
      const length = Math.hypot(dx, dz)
      if (!length) continue
      for (const across of [2 - half, 0, half - 2]) {
        const x = (ax + bx) / 2 - across * dz / length
        const z = (az + bz) / 2 + across * dx / length
        assert.ok(loose(x, z) < 0.04, name + ' at ' + i)
      }
    }
  }
  for (const lift of places.lifts) for (const end of lift) assert.equal(loose(...end), 0)
})

test('powder day covers pistes, with a machine cut into the park and no phantom runs elsewhere', () => {
  assert.equal(loose.fresh(...places.pistes[0].points[0]), 0.62)
  for (const [x, z] of places.park.points)
    for (const offset of [-24, 0, 21]) assert.equal(loose.fresh(x + offset, z), 0)
  for (const { points } of places.powder) assert.equal(loose(...points[points.length >> 1]), 1)
  assert.equal(loose(-4040, -3200), 1)
  assert.equal(snowOf(places, { onIce: () => true }, groom)(-4040, -3200), 0.25)
  assert.equal(loose.fresh(0, -350), 0)
  assert.equal(loose(-3150, -9900), 0)
})

test('the packed alpha strips agree with the snow under the board at either feathered bank', () => {
  const { x, z, width, step, feather } = GROOM
  assert.ok(3 * width <= CELLS)
  function alpha(i, j, band) {
    const k = ((j * CELLS) + i + band * width) * 4
    assert.equal(ways[k], 79)
    assert.equal(ways[k + 1], 79)
    assert.equal(ways[k + 2], 79)
    return ways[k + 3]
  }
  const [center, near, far, half] = groom.park
  const j = Math.floor(((near + far) / 2 - z) / step)
  for (const side of [-1, 1]) {
    let previous = 0
    for (let n = -36; n <= 36; n++) {
      const worldX = center + side * (half + 0.08 * n)
      const u = (worldX - x) / step, i = Math.floor(u)
      const margin = ((1 - (u - i)) * alpha(i, j, 0) + (u - i) * alpha(i + 1, j, 0)) * 0.2 - 6
      const off = (alpha(i, j, 1) - 128 + alpha(i, j, 2) / 255) * 0.4
      const powder = loose(worldX, z + j * step)
      assert.ok(Math.abs(off - (x + i * step - center)) < 0.001)
      assert.ok(Math.abs(powder - (1 - smooth(-feather, feather, margin))) < 1e-8)
      assert.ok(powder >= previous && powder - previous < 0.075)
      previous = powder
    }
    assert.equal(previous, 1)
  }
})
