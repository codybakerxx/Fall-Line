import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import sharp from 'sharp'
import { driftMap } from '../src/air.js'
import { canopyProbe, soilProbe, trailProbe } from '../src/soil.js'
import { CELLS, ROWS } from '../src/world.js'

test('the compact trail lookup agrees with the shipped path offsets after graphics upload', async t => {
  const file = fileURLToPath(new URL('../public/world/ways.webp', import.meta.url))
  const image = { width: CELLS, height: ROWS, data: await sharp(file).ensureAlpha().raw().toBuffer() }
  const full = trailProbe(image, false), packed = trailProbe(image, true)
  assert.equal(full.extraBytes, 0)
  assert.ok(packed.extraBytes < 850000)
  t.diagnostic('Trail samples retain ' + packed.extraBytes + ' bytes')
  const shots = []
  // Two bike trails, a mountain footpath, a farm road and an open meadow.
  for (const [x, z, high, surface] of [
    [-228.7, -1528.33, 0, 'path'], [-162.57, -2955.43, 0, 'path'],
    [40.4, 4337.8, 1, 'path'], [-900, -4800, 0, 'road'], [310, -4620, 0, 'grass'],
  ]) {
    const center = {}
    full(x, z, high, 0, center)
    assert.equal(center.road > .5 ? 'road' : center.path > .5 ? 'path' : 'grass', surface)
    for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) {
      const p = [x + i * .56, z + j * .75, high, j * .02], expected = {}
      full(...p, expected)
      shots.push({ p, expected })
    }
  }
  image.data.fill(0)
  for (const { p, expected } of shots) {
    const actual = {}
    packed(...p, actual)
    assert.deepEqual(actual, expected)
  }
})

test('a canopy probe owns two bits per ten-metre square and ignores the other light channels', () => {
  const width = 8, height = 4, data = new Uint8Array(width * height * 4).fill(255)
  for (let z = 0; z < height; z++) for (let x = 0; x < width; x++)
    data[4 * (z * width + x) + 2] = ((x >> 1) + (z >> 1)) % 4 * 85
  const canopy = canopyProbe({ data, width, height })
  assert.equal(canopy.extraBytes, 2)
  data.fill(0)
  const row = v => [-1, .27, .55, 1].map(u => canopy(u, v))
  assert.deepEqual(row(0), [0, 1 / 3, 2 / 3, 1])
  assert.deepEqual(row(1), [1 / 3, 2 / 3, 1, 0])
})

test('exposed soil is world-fixed, patchy in a meadow, damper in shade and absent under snow', () => {
  const drift = driftMap()
  const ways = { probe(x, z, high, grain, out) { out.edge = 9; out.path = out.road = 0 } }
  let wooded = 0, bed = 'earth'
  const light = { image: {}, canopy: () => wooded }, cover = { image: {}, probe: { bed: () => bed } }
  const sample = soilProbe({ ways, light, cover }, drift), scratch = {}
  let bare = 0, grass = 0
  for (let k = 0; k < 256; k++) {
    const x = -239 + k * .17, z = -1027 + k * .09
    wooded = 0
    const open = sample(x, z, 1700)
    if (open.bare > .8) bare++
    if (open.bare < .2) grass++
    wooded = 1
    const forest = sample(x, z, 1700, scratch)
    assert.equal(forest, scratch)
    assert.ok(forest.dry <= open.dry && forest.bare >= open.bare)
    wooded = 0
    assert.deepEqual(sample(x, z, 1700, scratch), open)
  }
  assert.ok(bare > 4 && grass > 64)
  wooded = 1
  assert.equal(sample(-3150, -1462, 2200).bare, 0)
  assert.equal(sample(3100, -4245, 10).bare, 0)
  bed = 'snow'
  assert.equal(sample(-239, -1027, 1700).bare, 0)
})
