import assert from 'node:assert/strict'
import test from 'node:test'
import { Run } from '../src/run.js'
import { scenery, world } from './mountain.js'

const { blocked } = await scenery(2)
const LEVEL = 1494
const at = (x, z, yaw) => {
  const r = new Run(world, blocked)
  r.reset({ name: 'Mirror Lake', x, z, yaw, foot: true })
  return r
}

test('he wades into a lake up to his knees and no farther, and gets out again', () => {
  const r = at(60, 7490, 0)
  let wet = 0
  for (let i = 0; i < 1800; i++) {
    r.step(1 / 120, { forward: 1 })
    const depth = LEVEL - (r.y - 0.96)
    wet = Math.max(wet, depth)
    assert.ok(depth < 0.75, 'too deep: ' + depth)
  }
  assert.equal(r.mode, 'walk')
  assert.ok(wet > 0.2, 'his boots stay dry: ' + wet)
  for (let i = 0; i < 1800; i++) r.step(1 / 120, { forward: -1 })
  assert.ok(r.y - 0.96 > LEVEL, 'he cannot get out')
})

test('a jump into deep water ends with a splash, not with him standing on it', () => {
  const r = at(60, 7490, 0)
  // Over the middle of the lake, as if off a boat.
  Object.assign(r, { x: 0, z: 7300, y: LEVEL + 2.4, speed: 3 })
  r.airborne(1)
  for (let i = 0; i < 240 && r.mode === 'hop'; i++) r.step(1 / 120, { forward: 1 })
  assert.equal(r.mode, 'crashed')
  assert.equal(r.reason, 'Water landing')
})
