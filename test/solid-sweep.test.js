import assert from 'node:assert/strict'
import test from 'node:test'
import { Ride } from '../src/board.js'
import { Run } from '../src/run.js'
import { touch } from '../src/resort.js'
import { Site, Solids } from '../src/solids.js'

const resort = built => touch({ built, towers: [], lift: { pieces: [] } })
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)

test('one flight tick ends at a two-centimetre wall between point probes', () => {
  const built = new Solids(), site = new Site(built, 0, 0, 0, 0)
  site.box(0, 9, -.05, 2, 2, .02)
  const { collide, sweep } = resort(built)
  const r = new Run({ height: () => 0 }, Object.assign(collide, { sweep }))
  r.moveTo({ x: 0, z: 0, yaw: 0 })
  r.fallIn(9)
  Object.assign(r.f, { speed: 65, vy: 0, flight: 1, spread: 1, time: 3 })
  r.step(1 / 120)
  assert.equal(r.mode, 'crashed')
  close(r.z, -.04)
})

test('a dive catches the first thin lintel, ignoring inverted or open doorway boxes', () => {
  const built = new Solids(), site = new Site(built, 12, 9, -12, 0.44)
  site.box(0, 1.12, 0, 0.98, .07, .72)
  const door = site.box(0, 1.34, 0, .98, .02, .72)
  site.box(0, 1.52, 0, .98, -.05, .72)
  const { sweep, getColliders } = resort(built)
  const dive = () => sweep(12, 10.6, -12, 12, 10, -12)
  close(dive(), .4)
  door.open = true
  close(dive(), (1.6 - 1.19) / .6)
  const proxies = getColliders(12, 10, -12)
  assert.equal(proxies.length, 1)
  assert.ok(proxies[0].hy > 0)
})

test('a step past a rotated corner respects both box axes and a pitched roof leaves room underneath', () => {
  const built = new Solids(), site = new Site(built, -12, 1, 0, Math.PI / 5)
  site.box(0, 0, 0, 2, 1, 2)
  site.box(0, 0, 0, 4, 5.5, 4, { ridge: { e: 4, hw: 2, rise: 2 } })
  const { sweep } = resort(built)
  function cross(x, y, z, u, h, v) {
    const [a, b] = site.world(x, z), [c, d] = site.world(u, v)
    return sweep(a, y, b, c, h, d)
  }
  close(cross(1.05, 1.4, .94, .95, 1.4, 1.04), .5)
  assert.equal(cross(1.05, 1.4, .96, .95, 1.4, 1.06), null)
  assert.equal(cross(0, 3, -3, 0, 3, 3), null)
  for (const x of [-1, 1]) close(cross(x, 6, 0, x, 4, 0), .25)
})

test('snow sweeps include both the torso and helmet without blocking the bridge overhead', () => {
  const built = new Solids(), site = new Site(built, 0, 0, 0, 0)
  const { collide, sweep } = resort(built)
  const ride = new Ride({ blocked: Object.assign(collide, { sweep }) })
  const pass = () => ride.bodyHits.sweep(0, 0, 0, 0, 0, -0.3)
  site.box(0, 2.1, -.05, 2, .16, .1)
  assert.equal(pass(), null)
  for (const h of [.7, 1.35]) {
    const wall = site.box(0, h, -.05, .8, .1, .02)
    close(pass(), .04 / .3)
    wall.open = true
    assert.equal(pass(), null)
  }
})
