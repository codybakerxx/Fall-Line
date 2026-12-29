import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Ride, fresh } from '../src/board.js'
import { planPark } from '../src/park.js'
import { chase } from '../src/view.js'
import { rng } from '../src/world.js'
import { places, world } from './mountain.js'

const park = planPark(places, world.base)

function reference({ x, y, z, b }) {
  let prev = y - park.top(x, z)
  for (let i = 1; i <= 50; i++) {
    const t = 0.06 * i
    const gap = y + b.vy * t - 0.5 * 9.81 * t * t - park.top(x + b.vx * t, z + b.vz * t)
    if (gap <= 0) return prev > 0 ? t - 0.06 * gap / (gap - prev) : t
    prev = gap
  }
  return 3
}

test('the landing shortcut returns the exact first crossing, including reversals, lips and the pipe', () => {
  const random = rng(431),
    ride = new Ride({ ground: park.top })
  let skipped = 0, samples = 0
  const sample = ride.ground
  ride.ground = (x, z) => { samples++; return sample(x, z) }
  for (let i = 0; i < 1800; i++) {
    const [x, z] = park.park(random() * 1810, i % 3 === 0 ? -23 : i % 3 === 1 ? 21 : random() * 100 - 50)
    const b = fresh()
    b.left = random() * 3
    b.vx = random() * 22 - 11
    b.vz = (i % 2 ? -1 : 1) * random() * 39
    b.vy = random() * 18 - 9
    const r = { b, x, z, y: park.top(x, z) + random() * 16 }
    const expected = reference(r)
    samples = 0
    assert.equal(ride.left(r), expected)
    skipped += Math.floor(expected / 0.06) + 1 - samples
  }
  assert.ok(skipped > 3000)
})

test('cached halfpipe mesh columns match the exact profile at entry, transition and exit', () => {
  const p = park.superpipe
  for (let i = 0; i <= 75; i++)
    for (const q of [0, 5, 13, 18, 22, 27, 95, p.to - 12, p.to]) {
      const u = -p.half + (2 * p.half * i) / 75
      assert.equal(p.column(q, i, 75), p.h(q, u))
    }
})

test('a camera above the survey skips floor probes but always sees a suspended obstacle', () => {
  const camera = new PerspectiveCamera(), pivot = new Vector3(0, 2850, 0)
  const floor = (x, z) => Math.max(0, world.height(x, z))
  let count = 0
  const reduced = (x, z) => { count++; return floor(x, z) }
  reduced.ceiling = world.cameraCeiling
  const wall = (x, y, z) => z > 6
  assert.equal(chase(camera, pivot, 0, 0, 12, reduced, wall), chase(camera, pivot, 0, 0, 12, floor, wall))
  assert.equal(count, 0)
  const random = rng(18)
  for (let i = 0; i < 500; i++) {
    const x = random() * 10000 - 5000, z = random() * 14800 - 6660
    pivot.set(x, world.height(x, z) + random() * 38, z)
    const yaw = 6 * random(), pitch = 2 * random() - 1
    assert.equal(chase(camera, pivot, yaw, pitch, 19, reduced), chase(camera, pivot, yaw, pitch, 19, floor))
  }
  assert.ok(count > 0)
})

test('preloading, grabbing and landing at 120 Hz agree across 30, 60 and 120 Hz displays and a stalled frame', () => {
  function playback(ticksPerFrame, stall) {
    const ground = (x, z) => 500 + 0.24 * z
    const ride = new Ride({ ground, powder: () => 0, blocked: () => false })
    const b = fresh()
    b.vz = -17
    const sole = { x: 0, y: 500, z: 0, yaw: 0, b }
    const events = []
    let tick = 0
    while (tick < 480) {
      const count = stall && tick === 120 ? 18 : ticksPerFrame
      for (let i = 0; i < count && tick < 480; i++, tick++) {
        const action = ride.step(sole, 1 / 120, { jump: tick < 120, grab: tick > 145 && tick < 200, reach: [-1, 1] })
        if (action) events.push([tick, action, sole.x, sole.y, sole.z, b.load])
      }
    }
    return { events, parts: b.parts, x: sole.x, y: sole.y, z: sole.z }
  }
  const baseline = playback(1, false)
  assert.ok(baseline.events.some(e => e[1] === 'air'))
  assert.ok(baseline.events.some(e => e[1] === 'land'))
  for (const ticks of [2, 4]) for (const stall of [true, false]) assert.deepEqual(playback(ticks, stall), baseline)
})
