import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { ICE, readHollows } from '../src/hollows.js'

test('the compact glacier preserves the survey, including interpolation across block edges', async () => {
  const read = name => readFile(new URL('../public/world/' + name, import.meta.url))
  const table = JSON.parse(await read('ice.json'))
  const bytes = gunzipSync(await read('ice.bin'))
  const ice = readHollows(bytes, table)
  const { nx, nz } = ICE, size = nx * nz
  const { dig, roof, glow, gap } = table.maps
  assert.deepEqual(ice.openings, bytes.subarray(gap, gap + size))
  // Decode directly from the shipped row deltas, without a block index.
  for (let j = 0; j < nz; j++) {
    let cm = 0
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = ICE.x + i + 0.5, z = ICE.z + j + 0.5
      const prev = cm, delta = bytes[dig + k] + bytes[dig + size + k] * 256
      cm += delta % 2 ? -(delta + 1) / 2 : delta / 2
      const open = bytes[roof + k] === 255
      const inside = i > 0 && j > 0 && i < nx - 1 && j < nz - 1 && cm > 0
      const room = !inside ? 0 : open ? Infinity : bytes[roof + k] / 4
      if (ice.depth(x, z) !== (inside ? cm / 100 : 0) || ice.room(x, z) !== room ||
          ice.roofed(x, z) !== (inside && !open)) assert.fail('floor or roof at ' + k)
      if (!(i % 2) && !(j % 2) && ice.glow(x, z) !== bytes[glow + j * nx / 4 + i / 2] / 255)
        assert.fail('daylight at ' + k)
      if (inside && i % 32 === 0) {
        const depth = Math.abs(prev - cm) < 260 ? 0.25 * prev + 0.75 * cm : cm
        assert.equal(ice.depth(x - 0.25, z), depth / 100)
      }
    }
  }
})
