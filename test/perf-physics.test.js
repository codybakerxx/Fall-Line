import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Ride, fresh } from '../src/board.js'
import { planPark } from '../src/park.js'
import { chase } from '../src/view.js'
import { rng } from '../src/world.js'
import { places, world } from './mountain.js'

const park = planPark(places, world.base)

test('the landing shortcut returns the exact first crossing, including reversals, lips and the pipe', () => {
  const random = rng(431),
    exact = new Ride({ ground: (x, z) => park.top(x, z) }),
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
    const expected = exact.left(r)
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
