import test from 'node:test'
import assert from 'node:assert/strict'
import { MTB } from '../src/mtb.js'
import { Run } from '../src/run.js'
import { bikeContact } from '../src/bike-contact.js'
import { LiftContact, pose } from '../src/lift-contact.js'
import { axle, planRiders, radius } from '../src/bikes.js'

const dt = 1 / 120
const flat = { height: () => 10 }
const road = { features: [], points: Array.from({ length: 100 }, (_, i) => [0, i * 3]) }
const bike = (world = flat, extra = {}) => new MTB({ world, ...extra }).mount(0, 10, 0, Math.PI)
function ride(b, n, input) {
  for (let i = 0; i < n; i++) b.step(dt, input)
  return b
}

test('a foot on the ground holds the start, gravity drives the descent and pedalling climbs', () => {
  const grade = 0.31
  const b = ride(bike({ height: (x, z) => 10 - grade * z }), 120)
  assert.equal(b.speed, 0)
  assert.equal(b.crank, 0)
  assert.ok(Math.abs(Math.tan(b.grade) - grade) < 1e-9)
  b.step(dt, { forward: 1 })
  const pedals = b.crank
  ride(b, 120)
  assert.ok(b.speed > 2.6 && b.speed < 2.8)
  assert.equal(b.crank, pedals)
  assert.ok(b.wheel > 3 && b.vy < 0)
  b.mount(0, 10, 0, 0)
  ride(b, 360, { forward: 1 })
  assert.ok(b.y > 12 && b.crank > 10 && b.vy > 0)
})

test('separate brakes, balance and weight transfer change grip and suspension independently', () => {
  function atSpeed(input) {
    const b = bike()
    b.speed = 12
    b.started = true
    return ride(b, 48, input)
  }
  const skid = atSpeed({ forward: -1, turn: 0.6 })
  const stop = atSpeed({ brake: 1, forward: 1 })
  const rearUp = atSpeed({ balance: -1 })
  const frontUp = atSpeed({ balance: 1 })
  assert.ok(skid.skid > 0.9 && skid.yaw < skid.heading)
  assert.ok(stop.speed < skid.speed && stop.front > stop.rear)
  assert.equal(stop.pedal, 0)
  assert.ok(rearUp.stoppie > 0.9 && rearUp.pitch > 0.5 && rearUp.front > rearUp.rear)
  assert.ok(frontUp.wheelie > 0.9 && frontUp.pitch < -0.5 && frontUp.rear > frontUp.front)
  assert.ok(atSpeed({ turn: 1, brake: 1 }).skid > 0.8)
  ride(stop, 160, { brake: 1 })
  assert.equal(stop.speed, 0)
  const steep = bike({ height: (x, z) => 10 - 1.2 * z })
  ride(steep, 60, { forward: 1 })
  ride(steep, 360, { brake: 1, forward: 1 })
  assert.equal(steep.speed, 0)
  const stopped = steep.z
  ride(steep, 120)
  assert.equal(steep.z, stopped)
  ride(steep, 12, { forward: .6 })
  assert.ok(steep.z > stopped)
})

test('a bank supports a faster turn, and holding a turn releases the trail', () => {
  const turn = k => {
    const b = bike({ height: x => 10 + k * x })
    b.started = true
    b.speed = 14
    return ride(b, 17, { turn: 1 }).rate
  }
  assert.ok(turn(0.45) < turn(0) && turn(0) < turn(-0.45))
  const b = bike(flat, { trails: [road] })
  ride(b, 240, { forward: 1 })
  assert.ok(b.canAuto)
  ride(b, 180, { turn: 1, forward: 1 })
  assert.ok(b.x < -6 && !b.canAuto && b.lean > 0)
  b.mount(0, 10, 25, 0)
  ride(b, 60, { forward: 1, auto: true })
  assert.ok(b.z < 25 && !b.auto)
})

test('a real lip launches the bike without pressing jump, both shocks rebound on landing', () => {
  const trail = (x, z) => z > 4 && z < 10 ? 10 + (z - 4) ** 2 / 22 : -Infinity
  const b = bike(flat, { trail })
  b.speed = 13
  b.started = true
  let peak = -Infinity, rebound = -Infinity
  for (let i = 0; i < 440; i++) {
    b.step(dt)
    if (b.air) peak = Math.max(peak, b.y)
    if (b.landTime < 0.2) rebound = Math.max(rebound, b.compress)
  }
  assert.ok(peak > 12 && rebound > 0.18)
  assert.equal(b.jumps, 1)
  assert.equal(b.air, 0)
  assert.ok(Math.abs(b.compress) < 0.01)
})

test('all eight swipes score once on landing, a charged jump clears a tap', () => {
  const tap = bike()
  tap.step(dt, { preload: 0.1 })
  ride(tap, 70)
  assert.equal(tap.air, 0)
  for (const trick of ['Barspin', 'Tailwhip', 'X-up', 'Superman', 'No-hander', 'Tabletop', 'Can-can', 'Tuck']) {
    const b = ride(bike(), 135, { load: true })
    assert.equal(b.load, 1)
    b.step(dt, { trick })
    b.step(dt, { preload: 1 })
    assert.equal(b.trick, trick)
    ride(b, 70)
    assert.ok(b.y > 12 && b.air > 0.55)
    assert.equal(b.score, 0)
    ride(b, 110)
    assert.equal(b.landing, 'Clean')
    assert.equal(b.lastTrick, trick)
    assert.ok(b.score >= 100 && b.score === b.trickPoints)
  }
})

test('fresh stick input turns the rider, held pedalling does not, and a late flip crashes', () => {
  const b = bike()
  b.step(dt, { forward: 1, preload: 1 })
  ride(b, 15, { forward: 1 })
  assert.equal(b.trick, '')
  b.step(dt, { forward: -1 })
  ride(b, 50)
  assert.ok(b.flip < -2)
  ride(b, 110)
  assert.equal(b.lastTrick, 'Backflip')
  b.step(dt, { preload: 1 })
  ride(b, 55, { turn: 1 })
  assert.ok(b.spin < -2)
  ride(b, 135)
  assert.equal(b.lastTrick, '360')
  for (const safe of [true, false]) {
    const q = bike()
    q.safe = safe
    q.step(dt, { preload: 1 })
    ride(q, 118)
    q.step(dt, { forward: 1 })
    ride(q, 65)
    assert.equal(q.crash, safe ? '' : 'Landed sideways')
    if (safe) assert.equal(q.landing, 'Sketchy')
    else assert.equal(q.score, 0)
  }
})

test('swept obstacles block a fast wheel crossing, shallow stops and water follow No falls', () => {
  const blocked = Object.assign(() => false, { sweep: (x, y, z, X, Y, Z) => z <= 0.04 && Z > 0.04 ? 0.04 / (Z - z) : null })
  for (const safe of [true, false]) {
    const b = bike(flat, { blocked })
    Object.assign(b, { started: true, speed: 14, safe })
    b.step(dt)
    assert.equal(b.z, 0)
    assert.equal(b.crash, safe ? '' : 'Hit an obstacle')
    if (safe) assert.equal(b.speed, 0)
    const wet = bike({ ...flat, water: () => 11 })
    wet.safe = safe
    wet.step(dt)
    assert.equal(wet.crash, safe ? '' : 'Into the water')
  }
})

test('the front tyre catches a low post before the frame, and can turn away after a stop', () => {
  const post = 3
  const blocked = (x, y, z) => Math.abs(x) < 0.15 && y < 10.5 && Math.abs(z - post) < 0.08
  for (const speed of [3, 24]) for (const safe of [false, true]) {
    const b = bike(flat, { blocked })
    Object.assign(b, { started: true, speed, safe })
    ride(b, 100)
    assert.ok(b.z > 1.7 && b.z + axle + radius <= post - 0.08)
    assert.equal(b.crash, safe || speed < 5 ? '' : 'Hit an obstacle')
    if (!b.crash) {
      assert.equal(b.speed, 0)
      ride(b, 90, { turn: 1, forward: 1 })
      assert.ok(b.x < -0.6 && b.speed > 2)
    }
  }
})

test('a fast bike cannot ride up the back of a jump, but rolls up small steps and hops onto the deck', () => {
  for (const height of [0.18, 1.5]) {
    const trail = (x, z) => z >= 9 ? 10 + height : -Infinity
    const b = bike(flat, { trail })
    Object.assign(b, { started: true, speed: 21 })
    ride(b, 80)
    if (height < radius) assert.ok(b.z > 10 && !b.crash)
    else {
      assert.equal(b.crash, 'Hit an obstacle')
      assert.ok(b.z + axle < 9 && b.y < 10.01)
      const hop = bike(flat, { trail })
      Object.assign(hop, { started: true, speed: 18 })
      hop.step(dt, { preload: 1 })
      ride(hop, 160)
      assert.ok(!hop.crash && !hop.air && hop.y >= 11.5)
    }
  }
})

test('ice reduces braking and turning grip, shallow streams drag the wheels, bridges stay dry', () => {
  function coast(b, input) {
    Object.assign(b, { started: true, speed: 12 })
    return ride(b, 36, input)
  }
  const brake = { brake: 1, turn: 1 }
  const dry = coast(bike(), brake)
  const ice = coast(bike(flat, { surface: () => 'ice' }), brake)
  assert.ok(ice.speed > dry.speed && Math.abs(ice.heading) < Math.abs(dry.heading))
  const creek = depth => ({ ...flat, water: () => 0, wadeLevel: () => 10 + depth })
  const shallow = coast(bike(creek(0.15)))
  assert.ok(!shallow.crash && shallow.surface === 'water' && shallow.speed < coast(bike()).speed)
  assert.equal(coast(bike(creek(1))).crash, 'Into the water')
  const bridge = coast(bike(creek(1), { trail: () => 11.5 }))
  assert.ok(!bridge.crash && bridge.surface === 'dirt')
})

test('No falls lets a rider come down after hitting a post in midair', () => {
  const b = bike(flat, { blocked: (x, y, z) => z >= 4 })
  Object.assign(b, { started: true, speed: 12, safe: true })
  b.step(dt, { preload: 1 })
  ride(b, 180)
  assert.ok(b.z > 2 && b.z < 4 && !b.crash && !b.air)
  assert.ok(b.lastAirtime > 1 && b.y === b.bed)
  ride(b, 160, { forward: 1, turn: 1 })
  assert.ok(b.x < -1 && b.speed > 2)
})

test('No falls stops at deep water and returns a missed jump to the last dry position', () => {
  const b = bike({ ...flat, water: (x, z) => z > 3 ? 11 : 0 })
  Object.assign(b, { started: true, speed: 12, safe: true })
  ride(b, 50)
  assert.ok(b.z > 2.8 && b.z <= 3 && b.speed === 0)
  b.mount(0, 10, 1, Math.PI)
  const shore = b.z
  Object.assign(b, { started: true, speed: 12 })
  b.step(dt, { preload: 1, trick: 'Barspin' })
  ride(b, 75)
  assert.ok(b.air && b.z > 8)
  for (let i = 0; i < 100 && !b.relocated; i++) b.step(dt)
  assert.ok(b.relocated && !b.crash && !b.air && !b.trick)
  assert.equal(b.z, shore)
  assert.equal(b.score, 0)
  assert.equal(b.speed, 0)
  ride(b, 160, { forward: 1, turn: 1 })
  assert.ok(!b.relocated && b.z < shore && b.speed > 1)
})

test('bike collision probes follow an inversion and a lift strike preserves position at impact', () => {
  const r = new Run(flat)
  r.moveTo({ x: 0, z: 0, yaw: Math.PI })
  r.cycleOn(bike())
  const b = r.bike, points = []
  pose(points, r, 'bike')
  const old = points[0].y
  b.flip = Math.PI
  pose(points, r, 'bike')
  assert.ok(points[0].y < old - 1 && points[5].y > points[0].y)
  const contact = new LiftContact({
    nearLine: () => true, near: () => [{}], react() {},
    strike: () => ({ t: 0.5, kind: 'cable', speed: 16, nx: 0, ny: 0, nz: -1, vx: 0, vy: 0, vz: 0 }),
  })
  contact.begin(r, 1, dt)
  b.z = r.z = 0.16
  contact.end(r, 1, dt)
  assert.equal(r.mode, 'crashed')
  assert.equal(r.reason, 'Caught the gondola cable')
  assert.equal(b.z, 0.08)
  assert.equal(r.z, b.z)
})

test('a player crossing a slower rider collides, and No falls preserves the bike', () => {
  for (const safe of [false, true]) {
    const [npc] = planRiders({ trails: [road] }, () => -Infinity, flat)
    const fleet = bikeContact([npc], [road])
    const r = new Run(flat)
    r.moveTo({ x: 1.26, z: npc.at(2).z + 1.75, yaw: 0 })
    r.cycleOn(bike())
    const b = r.bike
    b.safe = safe
    b.vz = -15
    const h = fleet.bump([r.x, r.y, r.z + 0.125], r, 2)
    assert.ok(h?.speed > 8)
    assert.equal(r.mode, safe ? 'bike' : 'crashed')
    assert.equal(r.z, b.z)
    assert.equal(r.y, b.y + 0.96)
  }
})

test('mounting a bike on a shaped snow jump keeps the rider on the visible surface', () => {
  const b = bike(flat, { snow: () => 6.64 })
  assert.ok(Math.abs(b.y - 16.64) < 0.01)
  ride(b, 60, { forward: 1 })
  assert.ok(Math.abs(b.y - 16.64) < 0.01 && !b.crash)
})

test('spot the landing and absorb a medium drop, while long falls still crash', () => {
  const drop = (height, absorb) => {
    const b = bike()
    b.speed = 12
    b.started = true
    b.step(dt, { preload: .1 })
    b.y += height
    let previous
    for (let i = 0; i < 470 && b.air && !b.crash; i++) {
      previous = b.pitch
      b.step(dt, { absorb: absorb && b.vy < -4 })
    }
    if (!b.crash) assert.ok(Math.abs(previous - b.pitch) < .04)
    return b
  }
  assert.equal(drop(5, false).landing, 'Sketchy')
  assert.equal(drop(5, true).landing, 'Clean')
  assert.equal(drop(14, true).crash, 'Hard landing')
})
