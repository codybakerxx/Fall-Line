import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { Builder } from '../src/build.js'
import { Lift, GAUGE, station, cabinParts } from '../src/gondola.js'
import { LiftContact } from '../src/lift-contact.js'
import { Run } from '../src/run.js'
import { Solids } from '../src/solids.js'
import { touch } from '../src/resort.js'

const route = JSON.parse(readFileSync(new URL('../public/world/places.json', import.meta.url))).lift
const dt = 1 / 120
function pass(side, span = 5, gap = 0, back = 8, speed = 155, vy = 0) {
  const lift = new Lift(route), contact = new LiftContact(lift), p = lift.pieces[span]
  const wire = lift.at(p.from + Math.hypot(p.d, p.b.y - p.a.y) / 2, GAUGE * side, {})
  const yaw = Math.atan2(side * p.dz, side * p.dx)
  const r = new Run({ height: () => wire.y - 50 })
  r.moveTo({ x: wire.x - Math.sin(yaw) * back, z: wire.z + Math.cos(yaw) * back, yaw })
  r.fallIn(0)
  r.y = wire.y - gap
  r.speed = Math.hypot(speed, vy)
  Object.assign(r.f, { time: 3, speed, vy, yaw, flight: 1, spread: 1, pitch: 0 })
  function step(n, start = 0) {
    for (let i = 1; i <= n; i++) {
      const now = start + i * dt
      contact.begin(r, now, dt)
      r.step(dt)
      const hit = contact.end(r, now, dt)
      if (hit || r.mode === 'crashed') return hit
    }
  }
  return { r, lift, wire, contact, step }
}
test('wingsuit crossing, terminal dive, rising pass and a clean miss on both lines', () => {
  for (const side of [-1, 1]) {
    for (const [gap, back, speed, vy] of [[0, 8, 155, 0], [-7, .21, 4.75, -153.6], [4, 1.05, 24, 95]]) {
      const { r, step } = pass(side, 5, gap, back, speed, vy)
      const h = step(13)
      assert.equal(h?.kind, 'cable')
      assert.ok(h.speed > (vy > 0 ? 30 : 120) && h.t >= 0 && h.t <= 1 && !h.fabric)
      if (vy > 0) assert.ok(h.ny < 0)
      assert.equal(r.mode, 'crashed')
      assert.ok(Number.isFinite(r.y))
    }
    const above = pass(side, 5, -1.6)
    assert.equal(above.step(15), undefined)
    assert.equal(above.r.mode, 'air')
  }
})
test('inflation catches the cable before the pilot reaches it', () => {
  const { r, step, wire } = pass(1, 5, 1, 16, 23, -1)
  assert.ok(r.action())
  const h = step(124)
  assert.equal(h?.kind, 'cable')
  assert.ok(h.fabric && r.f.chute > .2 && r.f.chute < .8)
  assert.ok(wire.y - r.y > 4)
})
test('the cable also catches between the risers and the cells of an open wing', () => {
  for (const gap of [1, 1.5, 2, 2.5]) {
    const { r, step } = pass(1, 17, gap - .8, 2, 14, -5.6)
    Object.assign(r.f, { flight: 0, spread: 0, opening: 4, chute: 1 })
    const h = step(36, 20)
    assert.equal(h?.kind, 'cable')
    assert.ok(h.line && h.fabric)
  }
})
test('a light brush slides along the wire without reversing the pilot', () => {
  const { r, contact, wire, lift } = pass(1, 5, 0, 0, 2, 0)
  const p = lift.pieces[5]
  // Move almost parallel to the line with just enough lateral motion to brush.
  const yaw = Math.atan2(p.dx, -p.dz)
  Object.assign(r, { yaw, speed: 18 })
  Object.assign(r.f, { yaw, flight: 0, spread: 0, speed: 18, vy: 18 * wire.grade })
  const x = -p.dz, z = p.dx
  r.x += x * .26
  r.z += z * .26
  contact.begin(r, dt, dt)
  r.x += (p.dx * 18 - x * 1.6) * dt
  r.z += (p.dz * 18 - z * 1.6) * dt
  r.y += r.f.vy * dt
  const h = contact.end(r, dt, dt)
  assert.equal(h?.kind, 'cable')
  assert.equal(r.mode, 'air')
  assert.ok(r.f.speed > 17 && Math.cos(r.f.yaw - yaw) > .98)
  assert.ok(lift.waves.size)
})
test('a flipped board and both ski bases sweep across the rope', () => {
  for (const gear of ['board', 'ski']) {
    const { r, contact, wire } = pass(1, 5, 0, 0, 54, 0)
    Object.assign(r, { gear, mode: 'board', f: null, y: wire.y - 1.06,
      ride: { ground: () => 0, normal() {} }, sole: { x: r.x, z: r.z, y: wire.y - 2.02, yaw: r.yaw },
      b: { time: 5, air: 2, tilt: [0,1,0], lean: 0, wobble: 0, flip: Math.PI, spinning: 0, flipping: 0,
        vx: 54 * Math.sin(r.yaw), vz: -54 * Math.cos(r.yaw), vy: 0 } })
    contact.begin(r, dt, dt)
    r.sole.y += .4
    r.y += .4
    const h = contact.end(r, dt, dt)
    assert.equal(h?.kind, 'cable')
    assert.equal(r.mode, 'crashed')
  }
})
test('walking across an open cabin step does not produce a false vertical impact', () => {
  const lift = new Lift(route), built = new Solids(), contact = new LiftContact(lift)
  const c = lift.cabin(22, 4, {}), s = lift.stations[c.stop]
  station(new Builder(), new Builder(), built, lift, s, c.stop, () => s.ground)
  const co = Math.cos(c.yaw), si = Math.sin(c.yaw)
  const local = (car, x, y, z) => [(x-car.x)*co - (z-car.z)*si, (x-car.x)*si + (z-car.z)*co, y-car.floor]
  const resort = touch({ built, lift }, { local, all: [c] })
  const r = new Run({ height: () => s.ground }, resort.offLift)
  r.deck = resort.level
  r.moveTo({ x: c.x - 2.2*co + .27*si, z: c.z + 2.2*si + .27*co, yaw: Math.atan2(co, si) })
  for (let i = 1; i <= 110; i++) {
    const now = 4 + dt * i
    contact.begin(r, now, dt)
    r.step(dt, { forward: 1 })
    contact.end(r, now, dt)
    lift.cabin(22, now, c)
    assert.equal(r.mode, 'walk')
    const [u, v] = local(c, r.x, r.y, r.z)
    if (u > -1.15 && Math.abs(v) < .55) {
      r.board(c)
      break
    }
  }
  assert.equal(r.mode, 'ride')
})
test('cabin floor faces up and lining faces down while the station eaves clear a fly-by', () => {
  const { body } = cabinParts()
  const normals = y => body.p.flatMap((v,i) => i % 3 === 1 && Math.abs(v-y)<1e-6 ? [body.n[i]] : [])
  assert.ok(normals(-3.77).filter(n => n > .99).length >= 12)
  assert.ok(normals(-1.77).filter(n => n < -.99).length >= 12)
  const lift = new Lift(route), built = new Solids(), s = lift.stations[2]
  station(new Builder(), new Builder(), built, lift, s, 2, () => s.ground)
  const resort = touch({ built, lift })
  const v = new Vector3(8, 7.8, 5).applyAxisAngle(new Vector3(0,1,0), s.yaw).add(new Vector3(s.x, s.ground, s.z))
  assert.equal(resort.collide(v.x,v.y,v.z), false)
  assert.equal(resort.sweep(v.x,v.y,v.z,v.x,v.y+.1,v.z), null)
})
