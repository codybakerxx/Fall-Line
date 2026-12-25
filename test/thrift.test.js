import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { BOARDS, Builder, wood } from '../src/build.js'
import { meshOf } from '../src/skins.js'
import { release, thrift } from '../src/thrift.js'

const fence = (b, stop = () => {}) => {
  for (let i = 0; i < 40; i++) {
    b.frame(i * 3, 0, 5, i / 7)
    b.box(0, 0, 0, 1, 2, 0.2, wood[i % 4], BOARDS, 1)
    stop()
  }
  return b
}
test('packing a builder between two things changes nothing about the mesh', () => {
  const plain = fence(new Builder()).arrays(),
    b = new Builder(),
    packed = fence(b, () => b.flush()).arrays()
  assert.ok(plain.position.length > 1000)
  for (const k in plain) {
    assert.equal(packed[k].constructor, plain[k].constructor, k)
    assert.deepEqual(packed[k], plain[k], k)
  }
  // Asking twice gives the same arrays and not a second copy.
  assert.equal(b.arrays().position, packed.position)
})
test('a released mesh lets go of its arrays once uploaded, except those written again', () => {
  const make = () => {
    const g = meshOf(fence(new Builder()))
    g.setAttribute('spot', new T.InstancedBufferAttribute(new Float32Array(8), 4))
    return g
  }
  const upload = (g) => [g.index, ...Object.values(g.attributes)].forEach((a) => a.onUploadCallback())
  try {
    thrift.on = true
    const g = release(make(), ['spot']),
      count = g.attributes.position.count
    upload(g)
    assert.equal(g.attributes.position.array, null)
    assert.equal(g.index.array, null)
    assert.equal(g.attributes.position.count, count)
    assert.ok(g.attributes.spot.array)
    assert.ok(g.boundingSphere.radius > 0)
    thrift.on = false
    const kept = release(make())
    upload(kept)
    assert.ok(kept.attributes.position.array)
  } finally {
    thrift.on = false
  }
})
