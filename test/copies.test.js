import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFor, thin } from '../src/crags.js'
import { gunzip } from '../src/world.js'
import { formations, read, scenery } from './mountain.js'

test('the far copy of every rock is a few hundred faces of the rock itself', async () => {
  assert.ok(formations.length)
  const { stone } = await scenery(0),
    bytes = await gunzip(await read('stone.bin'))
  for (const s of stone.shapes.values()) {
    const l = s.lods.at(-1),
      v = new Int16Array(bytes.slice(l.v, l.v + l.nv * 12).buffer),
      index = new Uint16Array(bytes.slice(l.i, l.i + l.ni * 2).buffer),
      few = thin(v, index, s.half, 9)
    assert.ok(few.length / 3 >= 36 && few.length / 3 <= 450, s.name + ' has ' + few.length / 3)
    assert.ok(few.length <= index.length)
    // It is as large as the one it stands for.
    for (let k = 0; k < 3; k++) {
      const span = (list) => {
        let lo = Infinity,
          hi = -Infinity
        for (const i of list) (lo = Math.min(lo, v[i * 6 + k])), (hi = Math.max(hi, v[i * 6 + k]))
        return (hi - lo) * s.half[k]
      }
      assert.ok(span(few) > span(index) - 0.3 * 32767 * Math.max(...s.half), s.name + ' shrank')
    }
  }
})
test('a rock gets finer all the way in, and is finished well before he is there', () => {
  for (const r of [1, 4, 16, 60]) {
    let last = 3
    for (let d = 5000; d > r; d *= 0.98) {
      const c = copyFor(d, r, 72)
      assert.ok(c <= last)
      last = c
    }
    assert.equal(last, 0)
  }
  // A crag at 80 m, a boulder at 15.
  assert.equal(copyFor(80, 16, 72), 0)
  assert.equal(copyFor(15, 1.5, 72), 0)
})
