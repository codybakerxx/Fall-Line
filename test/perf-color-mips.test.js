import test from 'node:test'
import assert from 'node:assert/strict'
import { filtering } from '../src/assets.js'
import { supportsColorMips } from '../src/color-mips.js'
import { colorMaps } from '../tools/bake-colors.mjs'

test('ETC1S is opt-in for hardware with a matching compressed sRGB target', () => {
  const supported = (...formats) => supportsColorMips(new Set(formats))
  assert.ok(!supported())
  assert.ok(!supported('WEBGL_compressed_texture_pvrtc', 'WEBGL_compressed_texture_etc1'))
  assert.ok(!supported('WEBGL_compressed_texture_s3tc'))
  assert.ok(supported('WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_s3tc_srgb'))
  assert.ok(supported('WEBGL_compressed_texture_etc'))
  assert.ok(supported('EXT_texture_compression_bptc'))
  assert.deepEqual(colorMaps, ['ground-low', 'far-ground', 'trees-low', 'boughs-low', 'sky-low'])
})

test('the near ground and detail keep full filtering while far and branch maps use a smaller budget', () => {
  for (let tier = 0; tier < 4; tier++) {
    const { ground, far, bough, relief } = filtering(tier)
    assert.equal(ground, 2 << tier)
    assert.ok(far >= 1 && far < ground)
    assert.ok(bough >= 2 && bough <= ground)
    assert.ok(relief >= 2 && relief <= ground)
  }
})
