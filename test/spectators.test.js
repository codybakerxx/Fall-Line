import assert from 'node:assert/strict'
import { test } from 'node:test'
import { places, world } from './mountain.js'
import { planPark } from '../src/park.js'
import { buildPark } from '../src/parkview.js'
import { outfit, pose } from '../src/ski-suits.js'

test('the pipe audience stays on deck, in groups behind the barriers', () => {
  const park = planPark(places, world.base), fans = []
  buildPark(park, world.height, true, fans)
  const p = park.superpipe
  const onDeck = fans.filter(f => f.z < p.z && f.z > p.z - p.to)
  assert.ok(onDeck.length > 50)
  for (const f of onDeck) {
    const offset = Math.abs(f.x - p.x)
    assert.ok(offset > p.rim + 1.6 && offset < 11.9)
    assert.ok(Math.sin(Math.PI - f.yaw) * (p.x - f.x) > 0)
  }
  assert.equal(new Set(fans.map(f => f.gesture)).size, 4)
  assert.equal(new Set(fans.map(f => f.seed)).size, fans.length)
})

test('watching, waving, filming and clapping keep the boots planted and joints continuous', () => {
  const target = { x: 1, z: 8, y: 2 }
  for (const [seed, gesture] of ['wave', 'watch', 'phone', 'clap'].entries()) {
    const p = { kind: 'fan', hand: 1, x: 0, y: 0, z: 0, pitch: 0, yaw: Math.PI, seed, gesture, pom: seed % 2 }
    p.suit = outfit(p)
    const data = new Float32Array(320)
    const at = (id, buffer = data) => buffer.slice(id * 16 + 12, id * 16 + 15)
    let last, largest = 0
    for (let frame = 0; frame <= 180; frame++) {
      target.x = frame / 5 - 18
      pose(data, 0, p, p, 0, frame / 60, target)
      assert.ok(data.every(Number.isFinite))
      assert.equal(data[8 * 16 + 15], Number(gesture === 'phone'))
      assert.equal(data[14 * 16 + 15], p.pom)
      if (last) {
        for (const id of [9, 15]) assert.deepEqual(at(id), at(id, last))
        for (const id of [1, 7, 8, 13]) {
          const before = at(id, last)
          const d = Math.hypot(...at(id).map((v, j) => v - before[j]))
          largest = Math.max(largest, d)
          assert.ok(d < .05, gesture + ' joint ' + id + ' moved ' + d)
        }
      }
      last = data.slice()
    }
    assert.ok(largest > .001)
  }
})
