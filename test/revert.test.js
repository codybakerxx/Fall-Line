import assert from 'node:assert/strict'
import test from 'node:test'
import { Ride, fresh } from '../src/board.js'
import { StickCircle } from '../src/revert.js'

const tau = 2 * Math.PI
test('the rim works both ways and tolerates early lift, sparse events and finger wobble', () => {
  for (const count of [5, 9, 24, 50, 144]) for (const direction of [-1, 1]) {
    const circle = new StickCircle(), hits = []
    for (let i = 0; i <= count; i++) {
      const a = 2.7 + 0.90 * tau * direction * i / count + 0.04 * Math.cos(i * 2.1)
      const hit = circle.sample(0.67 * Math.sin(a), 0.67 * Math.cos(a), 0.8 * i / count)
      if (hit) hits.push(hit)
    }
    assert.deepEqual(hits, [direction])
  }
})

test('carves, direction changes, slow circles and thumb jitter are not reverts', () => {
  for (const path of [
    [0, 0.9, 1.9, 2.8, 1.9, 0.1, -1.5, 0],
    [0, 1.57, 3.14, null, 4.71, tau],
    [0, 1.57, -1.57, 1.57, 0],
    [0, 1, 2, 3, 4, 5],
  ]) {
    const c = new StickCircle()
    path.forEach((a, i) => assert.equal(c.sample(Math.sin(a), a == null ? 0 : Math.cos(a), i / 10), 0))
  }
  for (const [k, t] of [[0.3, 0.6], [1, 2.5]]) {
    const c = new StickCircle()
    for (let i = 0; i < 50; i++) assert.equal(c.sample(k * Math.sin(tau * i / 50), k * Math.cos(tau * i / 50), t * i / 50), 0)
  }
})

test('a ground revert slides into switch and back, with momentum and the same camera heading', () => {
  for (const hz of [30, 60, 120]) for (const gear of ['board', 'ski']) for (const direction of [-1, 1]) {
    const ride = new Ride({ ground: (x,z) => 0.24 * z, blocked: () => false, powder: () => 0 })
    const b = fresh(0, gear), r = { x: 0, z: 0, yaw: 0, y: 0, b }
    b.vz = -14
    b.vy = -14 * 0.24
    const dt = 1 / hz
    for (let j = 0; j < 2; j++) {
      const yaw = r.yaw, before = b.way
      let skid = 0
      for (let i = 0; i < hz * 1.7; i++) {
        const t = i * dt / 0.55, a = t * tau * direction
        const last = r.yaw
        assert.equal(ride.step(r, dt, t > 1 ? {} : {x: Math.sin(a), y: Math.cos(a)}), '')
        assert.ok(Math.abs(last - r.yaw) / dt < 14)
        if (b.revert) skid = Math.max(skid, b.scrape)
        assert.equal(r.y, ride.ground(r.x, r.z))
      }
      assert.ok(skid > 0.9)
      assert.equal(b.parts.length, j + 1)
      assert.equal(b.switch, !j)
      assert.ok(Math.abs(r.yaw - yaw - direction * Math.PI) < 0.42)
      assert.ok(Math.abs(b.way - before) < 0.42)
      assert.ok(-b.vz > 6)
    }
  }
})

test('a half circle into a sustained brake bites promptly and never reverts', () => {
  for (const gear of ['board', 'ski']) for (const sign of [-1, 1]) {
    const ride = new Ride({ ground: (x,z) => z * 0.24, blocked: () => false, powder: () => 0 })
    const b = fresh(0, gear), r = { x: 0, y: 0, z: 0, yaw: 0, b }
    b.vz = -18
    b.vy = -18 * 0.24
    for (let i = 0; i < 60; i++) {
      const a = sign * Math.PI * Math.min(1, i / 30)
      ride.step(r, 1/120, { x: Math.sin(a), y: Math.cos(a) })
    }
    assert.equal(b.revert, null)
    assert.ok(b.brake > 0.84)
  }
})

test('running out of speed during an uphill revert does not compound the pivot', () => {
  for (const grade of [0.24, 0.40]) for (const direction of [-1, 1]) {
    const ride = new Ride({ ground: (x,z) => -z * grade, blocked: () => false, powder: () => 0 })
    const b = fresh(), r = { x: 0, y: 0, z: 0, yaw: 0, b }
    b.vz = -2.1
    b.vy = 2.1 * grade
    b.revertRequest = direction
    for (let i = 0; i < 100 && !b.parts.length; i++) {
      const last = r.yaw
      ride.step(r, 1/120)
      assert.ok(Math.abs(r.yaw - last) < 0.08)
    }
    assert.ok(Math.abs(r.yaw - direction * Math.PI) < 0.001)
    assert.equal(b.parts.length, 1)
  }
})

test('a full airborne circle lands a single 180 in either stance without an accidental flip', () => {
  const ride = new Ride({ ground: () => 0, blocked: () => false, powder: () => 0 })
  for (const gear of ['board', 'ski']) for (const dir of [-1, 1]) for (const hz of [30, 60, 120])
    for (const switched of [false, true]) for (const start of [0, 1.5, 3, 4.5])
      for (const [vy, seconds] of [[2.5, 0.22], [5.5, 0.55], [11, 0.72]]) {
        const yaw = switched ? Math.PI : 0, b = fresh(yaw, gear)
        const r = { x: 0, y: 0, z: 0, yaw, b }
        Object.assign(b, { switch: switched, analog: true, vz: -14, vy })
        ride.leave(r, 0, true)
        let peak = 0
        for (let i = 0; i < 3 * hz; i++) {
          const t = i / (seconds * hz), a = start + dir * tau * Math.min(1, t)
          // A lingering thumb must not convert the end of the circle into a flip.
          const point = t <= 1.1 ? { x: Math.sin(a), y: Math.cos(a) } : {}
          const before = b.spin
          const event = ride.step(r, 1 / hz, point)
          peak = Math.max(peak, Math.abs(b.flip))
          assert.ok(Math.abs(b.spin - before) <= 19.01 / hz)
          if (event) {
            assert.equal(event, 'land')
            assert.ok(Math.abs(before - Math.PI * dir) < 0.1, [gear, dir, hz, vy, before].join(' '))
            break
          }
        }
        assert.equal(b.air, 0)
        assert.ok(peak < 0.75)
        assert.equal(b.switch, !switched)
        assert.match(b.parts[0].name, /^(Frontside|Backside) 180$/)
        assert.equal(b.revert, null)
        assert.equal(b.circle.angle, null)
      }
})

test('a queued aerial 180 survives a quick lift, preserves a separate grab and stays out of the ground input', () => {
  const ride = new Ride({ ground: () => 0, blocked: () => false, powder: () => 0 })
  const b = fresh(), r = { x: 0, y: 0, z: 0, yaw: 0, b }
  Object.assign(b, { vz: -12, vy: 9 })
  ride.leave(r, 0, true)
  for (let i = 0; i < 220; i++) {
    if (i === 24) b.revertRequest = -1
    const event = ride.step(r, 1 / 120, { grab: i < 150, reach: [-.7, .7] })
    if (i === 102) {
      assert.equal(b.grab, 'Method')
      assert.ok(Math.abs(b.spin + Math.PI) < .01)
    }
    assert.ok(!event || event === 'land')
    assert.equal(b.revert, null)
  }
  assert.match(b.parts[0].name, /Frontside 180 Method/)
  assert.equal(b.switch, true)
})
