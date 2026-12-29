import test from 'node:test'
import assert from 'node:assert/strict'
import { CornerMap } from '../src/corner.js'

function setup(t) {
  const pending = [], saved = [], painted = []
  const before = globalThis.ImageData
  globalThis.ImageData = class { constructor(bytes) { this.bytes = bytes } }
  t.after(() => { if (before) globalThis.ImageData = before; else delete globalThis.ImageData })
  const map = Object.assign(Object.create(CornerMap.prototype), {
    n: 4, target: 'paper', uniforms: { view: { value: { set() {} } } },
    sheet: { getContext: () => ({ putImageData(image) { saved.push(image.bytes[0]) } }) },
    quad: { render() {} },
    renderer: {
      target: 'game',
      getRenderTarget() { return this.target },
      setRenderTarget(v) { this.target = v },
      readRenderTargetPixelsAsync(_, x, z, w, h, data) {
        return new Promise((resolve, reject) => pending.push({ finish: v => { data[0] = v; resolve() }, reject }))
      },
    },
    draw(...args) { painted.push(args) },
  })
  return { map, pending, saved, painted }
}

test('a quick series of map jumps keeps one GPU read and publishes only the final location', async t => {
  const { map, pending, saved, painted } = setup(t)
  const first = map.print(0, 0, 1600)
  map.prepare(1000, 2000, 760)
  map.prepare(-3000, 6000, 1150)
  map.redraw = [-3000, 6000, .4, 1150, null, 84, 64]
  assert.equal(map.renderer.target, 'game')
  assert.equal(pending.length, 1)
  pending[0].finish(1)
  await Promise.resolve()
  assert.deepEqual(saved, [])
  assert.equal(pending.length, 2)
  pending[1].finish(2)
  await first
  assert.deepEqual(saved, [2])
  assert.equal(map.at.x, -3000)
  assert.deepEqual(painted, [[-3000, 6000, .4, 1150, null, 84, 64, true]])
  assert(!map.busy)
})

test('hiding the map drops pending travel and a failed read cannot block later expansion', async t => {
  const { map, pending, saved } = setup(t)
  const first = map.print(0, 0, 1600)
  map.prepare(1000, 2000, 760)
  map.reset()
  pending[0].finish(1)
  await first
  assert.equal(pending.length, 1)
  assert.deepEqual(saved, [])
  const fail = map.print(0, 0, 1600)
  pending[1].reject(new Error('context lost'))
  await fail
  assert(!map.busy)
  const done = map.print(0, 0, 1600)
  pending[2].finish(3)
  await done
  assert.deepEqual(saved, [3])
})
