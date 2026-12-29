import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import sharp from 'sharp'
import * as T from 'three'
import { foliageSheet } from '../src/assets.js'
import { addForest } from '../src/forest.js'
import { handOver, thrift } from '../src/thrift.js'
import { CELLS } from '../src/world.js'

test('both Low and Medium foliage pairs fit the strip canvas and the decode reservations', async () => {
  for (const [name, pixels] of [['trees', 6], ['boughs', 3]]) {
    for (const suffix of ['-low', '-a-low']) {
      const file = new URL('../public/world/' + name + suffix + '.webp', import.meta.url)
      const { width, height, hasAlpha } = await sharp(fileURLToPath(file)).metadata()
      assert.equal(width, CELLS)
      assert.equal(width * height, pixels * 1024 ** 2)
      assert.equal(hasAlpha, false)
    }
  }
})

test('only one source is live and colour survives even zero coverage through upload', async t => {
  const events = []
  t.mock.method(T.ImageLoader.prototype, 'loadAsync', async name => {
    events.push(name)
    return { name, width: 2, height: 257, tagName: 'IMG', removeAttribute: () => events.push('release ' + name) }
  })
  let pixels
  const canvas = {
    drawImage({ name }, x, y, width, height) {
      assert.ok(height <= 256)
      pixels = new Uint8ClampedArray(width * height * 4)
      for (let i = 0; i < pixels.length; i += 8) {
        pixels.set(name === 'colour' ? [1, 2, 3, 255, 4, 5, 6, 255] : [0, 77, 88, 255, y ? 128 : 255, 66, 55, 255], i)
      }
    },
    getImageData: () => ({ data: pixels }),
  }
  const texture = await foliageSheet(canvas, 'colour', 'mask', 2)
  assert.deepEqual(events, ['colour', 'release colour', 'mask', 'release mask'])
  assert.equal(texture.colorSpace, T.SRGBColorSpace)
  assert.equal(texture.premultiplyAlpha, false)
  assert.equal(texture.flipY, false)
  assert.equal(texture.generateMipmaps, true)
  assert.equal(texture.anisotropy, 2)
  const before = thrift.on
  try {
    thrift.on = true
    const renderer = { initTexture({ image: { data } }) {
      assert.equal(data.length, 257 * 8)
      assert.deepEqual([...data.slice(0, 8)], [1, 2, 3, 0, 4, 5, 6, 255])
      assert.deepEqual([...data.slice(-8)], [1, 2, 3, 0, 4, 5, 6, 128])
      events.push('upload')
    } }
    handOver(renderer, texture)
    assert.equal(events.at(-1), 'upload')
    assert.equal(texture.image.data, undefined)
    assert.equal(texture.image.height, 257)
  } finally { thrift.on = before }
})

test('photographs, close boughs and their shadows use the mask paired with their colour', async () => {
  const cards = await readFile(new URL('../public/world/boughs.bin', import.meta.url))
  const read = async name => name === 'trees.bin' ? gzipSync(new Uint8Array()) : cards
  // Low may also have a separate mask with the experimental KTX2 build.
  for (const [quality, packed] of [[0, true], [1, true], [0, false], [2, false], [3, false]]) {
    const scene = new T.Scene()
    const maps = { treesAlpha: packed ? null : new T.Texture(), boughsAlpha: packed ? null : new T.Texture() }
    let depth
    await addForest(scene, { quality, height: () => 0 }, maps, { add(mesh, material) { depth = material } }, read)
    const photo = scene.children.find(m => !m.geometry.attributes.touchAt).material
    const near = scene.children.find(m => m.geometry.attributes.touchAt).material
    assert.equal(photo.defines.BLEND, quality ? 1 : 0)
    if (packed) {
      assert.ok(!photo.uniforms.treeAlpha && !near.uniforms.boughAlpha)
      assert.doesNotMatch(photo.fragmentShader, /treeAlpha/)
      for (const uv of ['A', 'B', 'C', 'M']) assert.equal(photo.fragmentShader.split('SEE(treeColor,' + uv + ')').length, 2)
      for (const pass of [near, depth].filter(Boolean)) {
        assert.doesNotMatch(pass.fragmentShader, /boughAlpha/)
        assert.equal(pass.fragmentShader.split('texture2D(boughColor,').length, 2)
        assert.match(pass.fragmentShader, /float al=q\.a/)
      }
    } else {
      assert.equal(photo.uniforms.treeAlpha.value, maps.treesAlpha)
      assert.equal(near.uniforms.boughAlpha.value, maps.boughsAlpha)
      assert.match(photo.fragmentShader, /SEE\(treeAlpha,/)
      assert.match(near.fragmentShader, /float al=q\.r/)
    }
  }
})
