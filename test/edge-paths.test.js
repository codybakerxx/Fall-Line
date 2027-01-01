import test from 'node:test'
import assert from 'node:assert/strict'
import { Run } from '../src/run.js'
import { planPark } from '../src/park.js'
import { places, world } from './mountain.js'

const park = planPark(places, world.base)
const big = park.pieces.find(p => p.big)
const dt = 1 / 120
const sprint = { forward: 1, run: true }

function start(q, yaw) {
  const r = new Run(world)
  r.ride = { park }
  r.moveTo({ x: big.x + q * big.s, z: big.z - q * big.c, yaw: big.yaw + yaw })
  return r
}

test('Big Air stops a walker, a sprinter and repeated jumps at the foot of the back wall', () => {
  for (const [run, jump] of [[false, false], [true, false], [true, true]]) {
    const r = start(3, Math.PI)
    const feet = r.y - 0.96
    for (let i = 0; i < 480; i++) {
      if (jump && i % 160 === 10) assert.ok(r.jump(1))
      r.step(dt, { forward: 1, run })
      const ground = world.height(r.x, r.z) + park.over(r.x, r.z)
      assert.ok(ground < feet + 0.8, 'climbed the rear face')
      assert.ok(r.y - 0.96 + r.lift > ground - 0.05, 'body pulled beneath the snow')
    }
    assert.ok(r.z > big.z - 2, 'failed to reach the toe')
    assert.equal(r.mode, 'walk')
  }
})

test('the front ramp is walkable and a pilot on the steep back can still get down', () => {
  const r = start(-big.run - 2, 0)
  for (let i = 0; i < 440 && r.z > big.z; i++) {
    r.step(dt, sprint)
    assert.equal(r.mode, 'walk')
    assert.ok(Math.abs(r.y - 0.96 - world.height(r.x, r.z) - park.over(r.x, r.z)) < 1e-6)
  }
  assert.ok(r.z <= big.z, 'never crossed the lip')
  const back = start(1, 0)
  for (let i = 0; i < 240; i++) back.step(dt, sprint)
  assert.equal(back.mode, 'walk')
  assert.ok(back.z < big.z - 5, 'stuck on the wall')
})
