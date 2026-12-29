import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { slopeLayout, slopeMaps } from '../src/ground.js'
import { cascades, GROUND_SAMPLERS } from '../src/cascades.js'
import { survey as chart } from '../src/corner.js'
import { CELLS, FAR_CELLS, ROWS } from '../src/world.js'

function capture(layout) {
  const previous = {}, draws = []
  let target = previous, layer
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget(t, l) { target = t; layer = l },
    render(quad) {
      const { uniforms } = quad.material
      draws.push({ target, layer, h: uniforms.h.value, wide: uniforms.wide.value, mips: target.texture.generateMipmaps })
    },
  }
  const survey = { value: {} }, ranges = { value: {} }
  const uniforms = slopeMaps(renderer, { survey, ranges }, layout)
  assert.equal(target, previous)
  assert.equal(draws.length, 2)
  assert.equal(draws[0].h, survey.value)
  assert.equal(draws[1].h, ranges.value)
  assert.equal(draws[0].wide, 125)
  assert.equal(draws[1].wide, 125)
  const shared = chart({ survey: { survey, ranges } }, uniforms)
  for (const key of ['slopes', 'farSlopes', 'separateSlopes', 'slopeScale']) assert.equal(shared[key], uniforms[key])
  const textures = new Set([uniforms.slopes.value, uniforms.farSlopes.value])
  let bytes = 0
  for (const texture of textures) {
    assert.equal(texture.format, T.RGFormat)
    assert.equal(texture.type, layout.scale ? T.UnsignedByteType : T.HalfFloatType)
    assert.equal(texture.minFilter, T.LinearMipmapLinearFilter)
    assert.equal(texture.anisotropy, 4)
    const { width, height, depth } = texture.image
    for (let i = 0; i <= Math.floor(Math.log2(Math.max(width, height))); i++)
      bytes += Math.max(1, width >> i) * Math.max(1, height >> i) * depth * (layout.scale ? 2 : 4)
  }
  return { draws, bytes }
}

test('the split slope textures fit the fragment budget and keep both original survey grids', () => {
  const layout = slopeLayout(16, 1, 1)
  assert.ok(layout.split)
  const { draws: [near, far], bytes } = capture(layout)
  assert.equal(bytes, 55924048)
  assert.notEqual(near.target, far.target)
  assert.equal(near.target.width, CELLS)
  assert.equal(near.target.height, ROWS)
  assert.equal(far.target.width, FAR_CELLS)
  assert.equal(far.target.height, FAR_CELLS)
  assert.ok(near.mips && far.mips)
  assert.equal(near.layer, 0)
  assert.equal(far.layer, 0)
  for (let j = 0; j < FAR_CELLS; j++) {
    const v = (j + 0.5) / FAR_CELLS
    assert.ok(Math.abs(v * (FAR_CELLS / ROWS) * ROWS - v * FAR_CELLS) < 1e-9)
  }
})

test('the shared array remains available when all fragment slots are occupied', () => {
  const layout = slopeLayout(16, 2, 2)
  assert.ok(!layout.split)
  const { draws: [near, far], bytes } = capture(layout)
  assert.equal(bytes, 67108856)
  assert.equal(near.target, far.target)
  assert.equal(near.layer, 0)
  assert.equal(far.layer, 1)
  assert.ok(!near.mips && far.mips)
  assert.equal(slopeLayout(32, 3, 2, 'array').split, false)
})

test('the byte precision experiment is opt-in on Low and preserves the flat normal', () => {
  const layout = slopeLayout(16, 0, 0, 'rg8')
  assert.equal(capture(layout).bytes, 27962024)
  assert.equal(slopeLayout(16, 0, 0).scale, 0)
  assert.equal(slopeLayout(32, 3, 3, 'rg8').scale, 0)
  for (let i = -127; i <= 127; i++) {
    const value = i / layout.scale
    assert.equal((Math.round(value * layout.scale + 128) - 128) / layout.scale, value)
  }
})

test('High and Ultra keep the ground program within the fragment sampler budget', () => {
  for (const tier of [2, 3]) for (const maxTextures of [16, 17, 18, 32]) {
    const renderer = { capabilities: { maxTextures } }
    const shadows = cascades(renderer, new T.Scene(), tier, {})
    const n = shadows.sizes.length
    const { split } = slopeLayout(maxTextures, n, tier)
    assert.equal(n, maxTextures === 16 ? 2 : 3)
    assert.deepEqual(shadows.sizes.slice(0, 2), [15, 62])
    assert.equal(split, maxTextures >= 18)
    assert.equal(shadows.glsl.match(/sampler2DShadow/g).length, n)
    assert.equal('shadowMap2' in shadows.uniforms, n === 3)
    assert.ok(GROUND_SAMPLERS + n + Number(split) <= maxTextures)
  }
})
