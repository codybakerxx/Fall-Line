import assert from 'node:assert/strict'
import test from 'node:test'
import { readStone, rockCopies, thin } from '../src/crags.js'
import { makeBounds } from '../src/ground.js'
import { release, thrift } from '../src/thrift.js'
import { CELLS, FAR_CELLS, FAR_STEP, NEAR_STEP, ROWS, SPAN, gunzip } from '../src/world.js'
import { read, world } from './mountain.js'

// Independent reference: scatter each graded sample into the leaves reached
// from it at offsets -2, 0 and 2. Include the empty part of the square tree.
function checkBounds(h, metres, n, rows, width) {
  const tree = makeBounds(h, metres, n, rows, 16, width),
    w = 2 ** Math.ceil(Math.log2(Math.max(n, rows) / 16)),
    lo = new Float32Array(w * w).fill(1e9),
    hi = new Float32Array(w * w).fill(-1e9)
  assert.equal(tree.block, width * 16)
  for (let z = 0; z < rows; z++)
    for (let x = 0; x < n; x++) {
      const value = h[z * n + x] * metres - 512
      for (let j = z - 2; j <= z + 2; j += 2) {
        if (j < 0 || j >= rows) continue
        for (let i = x - 2; i <= x + 2; i += 2) {
          if (i < 0 || i >= n) continue
          const k = (j >> 4) * w + (i >> 4)
          if (value < lo[k]) lo[k] = value
          if (value > hi[k]) hi[k] = value
        }
      }
    }
  const out = [0, 0]
  for (let size = 1; size <= w; size *= 2)
    for (let z = 0; z < w; z += size)
      for (let x = 0; x < w; x += size) {
        let min = 1e9,
          max = -1e9
        for (let j = z; j < z + size; j++)
          for (let i = x; i < x + size; i++) {
            min = Math.min(min, lo[j * w + i])
            max = Math.max(max, hi[j * w + i])
          }
        tree.range(x, z, size, out)
        assert.equal(out[0], min)
        assert.equal(out[1], max)
      }
}

test('all near and far quadtree bounds match the graded terrain, including the outer border', () => {
  checkBounds(world.near, NEAR_STEP, CELLS, ROWS, SPAN / CELLS)
  checkBounds(world.far, FAR_STEP, FAR_CELLS, FAR_CELLS, (5 * SPAN) / FAR_CELLS)
})

test('rock contact flags and static vertex data match the source at every level and survive deferred uploads', async () => {
  const bytes = await gunzip(await read('stone.bin')),
    table = JSON.parse(new TextDecoder().decode(await read('stone.json'))),
    stone = readStone(bytes, table)
  let flags = 0,
    packed = 0
  const previous = thrift.on
  try {
    thrift.on = true
    for (const s of stone.shapes.values()) {
      if (s.volume) {
        const { at, size, field } = s.volume,
          count = size[0] * size[1] * size[2]
        assert.notEqual(field.buffer, bytes.buffer)
        assert.equal(field.byteLength, Math.ceil(count / 8))
        for (let i = 0; i < count; i++) {
          const v = bytes[at + i],
            inside = (v > 127 ? v - 256 : v) < 4
          if (Boolean(field[i >>> 3] & (1 << (i & 7))) !== inside) assert.fail(s.name + ' occupancy at ' + i)
        }
        flags += count
        packed += field.byteLength
      }
      const copies = rockCopies(bytes, s)
      assert.equal(copies.length, s.lods.length + 1)
      for (const [level, l] of s.lods.entries()) {
        const g = copies[level],
          { position, facing, cavityAt } = g.attributes,
          raw = new Int16Array(bytes.buffer, bytes.byteOffset + l.v, l.nv * 6),
          lighting = new Int8Array(bytes.buffer, bytes.byteOffset + l.v, l.nv * 12),
          faces = new Uint16Array(bytes.buffer, bytes.byteOffset + l.i, l.ni)
        assert.notEqual(position.array.buffer, bytes.buffer)
        assert.notEqual(facing.data.array.buffer, bytes.buffer)
        assert.notEqual(g.index.array.buffer, bytes.buffer)
        assert.equal(facing.data, cavityAt.data)
        assert.ok(position.normalized && facing.normalized && cavityAt.normalized)
        assert.equal(position.count, l.nv)
        for (let j = 0; j < l.nv; j++) {
          for (let k = 0; k < 3; k++) if (position.array[j * 3 + k] !== raw[j * 6 + k]) assert.fail(s.name + ' vertex ' + j)
          for (let k = 0; k < 4; k++) if (facing.data.array[j * 4 + k] !== lighting[j * 12 + k + 8]) assert.fail(s.name + ' lighting ' + j)
        }
        assert.deepEqual(g.index.array, faces)
        if (level === s.lods.length - 1) {
          const far = copies.at(-1)
          for (const key of Object.keys(g.attributes)) assert.equal(far.attributes[key], g.attributes[key])
          assert.deepEqual(far.index.array, thin(raw, faces, s.half, 9))
        }
        release(g)
      }
      release(copies.at(-1))
      assert.equal(copies[1].attributes.position.array, s.hull.v)
      assert.equal(copies[1].index.array, s.hull.i)
      for (const g of copies.reverse()) {
        g.index.onUploadCallback()
        g.attributes.position.onUploadCallback()
        g.attributes.facing.data.onUploadCallback()
        assert.ok(g.boundingSphere.radius > 0)
      }
      assert.equal(s.hull.v.length, s.hull.nv * 3)
      assert.equal(s.hull.i.length, s.lods[1].ni)
    }
  } finally {
    thrift.on = previous
  }
  assert.ok(flags > 17e6 && packed < flags * 0.126)
})
