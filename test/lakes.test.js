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

test('boots meet progressively more resistance in the lake and fjord, then recover on shore', () => {
  for (const [x, z] of [[60, 7490], [3100, -4500]]) {
    const r = at(x, z, 0)
    let dry, ankle, knee
    for (let i = 0; i < 750; i++) {
      r.step(1 / 120, { forward: 1 })
      if (!r.wetDepth) dry = r.speed
      if (r.wetDepth >= .15) ankle ??= r.speed
      if (r.wetDepth >= .45) { knee = r.speed; break }
    }
    assert.ok(dry > 3.5 && ankle < dry && ankle > 2)
    assert.ok(knee > .8 && knee < 1.5)
    for (let i = 0; i < 120; i++) r.step(1 / 120)
    assert.equal(r.speed, 0)
    for (let i = 0; i < 600; i++) r.step(1 / 120, { forward: -1 })
    assert.equal(r.wetDepth, 0)
    assert.ok(r.speed > 3.5)
  }
})

test('stream depth follows the feet and a sprint still does work below the knee', () => {
  const w = { ...world, height: () => 10, surface: () => 10, water: () => 0, wadeLevel: () => 10.5 }
  const speeds = []
  for (const run of [false, true]) {
    const r = new Run(w)
    r.reset({ name: 'Stream', x: 0, z: 0, yaw: 0, foot: true })
    for (let i = 0; i < 240; i++) r.step(1 / 120, { forward: 1, run })
    assert.ok(Math.abs(r.wetDepth - .5) < 1e-6)
    speeds.push(r.speed)
    r.deck = () => 11
    r.moveTo({ x: 0, z: 0, yaw: 0 })
    for (let i = 0; i < 240; i++) r.step(1 / 120, { forward: 1, run })
    assert.equal(r.wetDepth, 0)
    assert.ok(r.speed > 3.5)
  }
  assert.ok(speeds[1] > speeds[0] && speeds[1] < 2)
})

test('a deep pool blocks walking but leaves a bridge and flight clear', () => {
  const w = { height: () => 10, wadeLevel: (_, z) => z < -1 ? 12 : 0 }
  const r = new Run(w)
  r.reset({ x: 0, z: 0, yaw: 0, foot: true })
  for (let i = 0; i < 120; i++) r.step(1 / 120, { forward: 1 })
  assert.ok(r.z >= -1 && r.z < -.9)
  assert.equal(r.wetDepth, 0)
  r.deck = () => 13
  r.moveTo({ x: 0, z: 0, yaw: 0 })
  for (let i = 0; i < 120; i++) r.step(1 / 120, { forward: 1 })
  assert.ok(r.z < -2)
  assert.equal(r.wetDepth, 0)
  r.deck = () => -Infinity
  r.fallIn(10)
  assert.equal(r.under(r.x, r.z, r.y), 10)
})
