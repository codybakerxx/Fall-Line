import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { mapProbe } from '../src/map-probe.js'
import { CELLS, ROWS } from '../src/world.js'

test('light and cover retain every north and south sample after the image is released', async t => {
  for (const [name, channel] of [['light', 0], ['cover', 3]]) {
    const data = new Uint8Array(CELLS * ROWS * 4)
    let at = channel
    // The four grayscale sheets in each file supply the R, G, B, A planes.
    for (const suffix of ['', '-south']) {
      const file = new URL('../public/world/' + name + suffix + '.webp', import.meta.url)
      const image = sharp(fileURLToPath(file))
      const { width, height } = await image.metadata()
      const plane = await image.extract({ left: 0, top: channel * height / 4, width, height: height / 4 })
        .extractChannel(0).raw().toBuffer()
      for (const pixel of plane) {
        data[at] = pixel
        at += 4
      }
    }
    assert.equal(at, data.length + channel)
    const image = { data, width: CELLS, height: ROWS }
    const direct = mapProbe(image, channel, false), packed = mapProbe(image, channel, true)
    assert.equal(direct.extraBytes, 0)
    assert.ok(packed.extraBytes < CELLS * ROWS * .6)
    t.diagnostic(name + ' probe uses ' + packed.extraBytes + ' bytes')
    for (let y = 0, i = channel; y < ROWS; y++)
      for (let x = 0; x < CELLS; x++, i += 4) {
        const u = (x + .5) / CELLS, v = (y + .5) / ROWS
        const expected = data[i] / 255
        data[i] ^= 255
        if (packed(u, v) !== expected || direct(u, v) !== data[i] / 255)
          assert.fail(name + ' changed at ' + x + ', ' + y)
      }
  }
})

test('constant values, a single changed corner and clamped coordinates survive packing', () => {
  const width = 16, height = 8, data = new Uint8Array(width * height * 4).fill(255)
  data[data.length - 1] = 0
  const read = mapProbe({ data, width, height }, 3, true)
  assert.equal(read.extraBytes, 2 * 2 + 64)
  data.fill(11)
  assert.equal(read(-1, -1), 1)
  assert.equal(read(.5, 1), 1)
  assert.equal(read(15 / 16, 7 / 8), 0)
  assert.equal(read(2, 2), 0)
  const solid = mapProbe({ data, width, height }, 0, true)
  assert.equal(solid.extraBytes, 4)
  assert.equal(solid(.5, 0), 11 / 255)
})

test('unaligned, dense or overflowing sheets fall back to a detached byte per sample', () => {
  for (const [width, height] of [[11, 3], [16, 16], [2048, 2304]]) {
    const data = new Uint8Array(width * height * 4)
    // At least 65,281 varied tiles in the large map, but enough uniform
    // tiles that the density limit alone would not catch a wrapped code.
    for (let i = 0; i < width * Math.min(height, 2048); i++) data[i * 4] = i & 255
    const read = mapProbe({ data, width, height }, 0, true)
    assert.equal(read.extraBytes, width * height)
    data.fill(128)
    assert.equal(read(0, 0), 0)
    assert.equal(read(1, 0), ((width - 1) & 255) / 255)
    if (height > 2048) assert.equal(read(1, 1), 0)
  }
})
