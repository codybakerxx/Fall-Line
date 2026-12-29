import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh, Ride } from '../src/board.js'

const gears = ['board', 'ski']
function start(gear, { powder = 0, hz = 120, slope = 0 } = {}) {
  const ride = new Ride({ ground: (_, z) => z * slope, powder: () => powder, blocked: () => false })
  const b = fresh(0, gear),
    r = { x: 0, y: 0, z: 0, yaw: 0, b }
  b.vz = -15 / Math.hypot(1, slope)
  b.vy = b.vz * slope
  function step(stick) {
    return ride.step(r, 1 / hz, stick)
  }
  function run(seconds, stick) {
    for (let i = 0; i < Math.round(seconds * hz); i++) step(stick)
  }
  function jump() {
    b.vy = 7.35
    ride.leave(r, 0, true)
  }
  return { ride, b, r, step, run, jump }
}

test('held snow jumps fill steadily in 1.1 seconds and still spring on release', () => {
  for (const gear of gears) for (const hz of [30, 60, 120]) {
    const { b, run, step } = start(gear, { hz })
    run(0.5, { jump: true })
    assert.ok(b.load > 0.45 && b.load < 0.46)
    run(0.5, { jump: true })
    assert.ok(b.load > 0.9 && b.load < 0.92)
    run(0.1, { jump: true })
    assert.ok(Math.abs(b.load - 1) < 1e-9)
    step()
    assert.equal(b.load, 0)
    assert.ok(b.launch)
    run(0.1)
    assert.ok(b.air && Math.abs(b.jumped - 1) < 1e-9)
  }
})

test('edge load builds, releases on crossover and sets into the next arc', () => {
  const turns = []
  for (const gear of gears) {
    const { b, r, run } = start(gear)
    run(0.1, { x: 1 })
    assert.ok(b.pressure > 0.1 && b.pressure < b.edge)
    run(0.65, { x: 1 })
    assert.ok(b.pressure > 0.95 && b.lean > 0.65)
    turns.push(r.yaw)
    run(0.1, { x: -1 })
    assert.ok(b.pressure < 0.6)
    run(0.2, { x: -1 })
    assert.ok(b.lean < 0 && b.bend < 0)
    run(0.5)
    assert.ok(b.pressure < 0.01)
  }
  assert.ok(turns[1] > turns[0], 'skis should change direction quicker')
})

test('a linked turn across a steep plane neither lifts nor slams him into the snow', () => {
  for (const gear of gears) {
    const slope = 0.85,
      { b, r, step } = start(gear, { slope })
    for (let i = 0; i < 480; i++) {
      assert.equal(step({ x: Math.sin(i / 35) }), '')
      assert.ok(Math.abs(r.y - slope * r.z) < 1e-8)
      assert.ok(Math.abs(b.vy - slope * b.vz) < 1e-8)
      assert.ok(b.squash < 0.01)
    }
  }
})

test('a grab from takeoff through release owns its stick until it returns to neutral', () => {
  for (const gear of gears) {
    const { b, jump, run, step } = start(gear)
    jump()
    run(0.3, { x: -1, y: 1, grab: true })
    assert.equal(b.grab, gear === 'board' ? 'Method' : 'Critical')
    run(0.2, { x: -1, y: 1 })
    assert.equal(b.spin, 0)
    assert.equal(b.flip, 0)
    step({})
    run(0.2, { x: -1, y: 1 })
    assert.ok(b.spin < -0.1 && b.flip < -0.1)
  }
})

test('a second stick picks and changes grabs independently of the turn', () => {
  for (const gear of gears) {
    const { b, jump, run } = start(gear)
    jump()
    run(0.45, { grab: true, reach: [-1, 0], x: 1 })
    assert.equal(b.grab, 'Mute')
    assert.ok(b.spin > 0.9 && b.spinning > 4)
    run(0.35, { grab: true, reach: [0, -1], x: -1 })
    assert.equal(b.grab, 'Tail grab')
    assert.ok(b.spinning < 0, 'counter-steering must work during the grab')
    assert.equal(b.flip, 0)
  }
})

test('a two-handed grab cannot queue an unwanted second hop', () => {
  for (const gear of gears) {
    const { b, jump, run, step } = start(gear)
    jump()
    run(0.8, { jump: true, grab: true })
    assert.equal(b.grab, gear === 'board' ? 'Rocket air' : 'Truck driver')
    run(0.9, { jump: true })
    assert.equal(b.air, 0)
    assert.equal(b.load, 0)
    for (let i = 0; i < 30; i++) assert.equal(step(), '')
  }
})

test('tucking into a grab keeps the spin smooth and finishes the intended 180 or 360', () => {
  for (const gear of gears)
    for (const hz of [60, 120])
      for (const half of [-2, -1, 1, 2]) {
        const { b, jump, step } = start(gear, { hz })
        const release = Math.abs(half) === 1 ? 0.36 : 0.78
        jump()
        for (let i = 0; i < 2 * hz && b.air; i++) {
          const v = b.spinning
          const event = step(b.air < 0.05 ? {} : b.air < release ? { x: Math.sign(half) } : b.air < 1.16 ? { grab: true } : {})
          assert.ok(Math.abs(b.spinning - v) * hz < 34, 'rotation jumps at ' + b.air)
          assert.ok(b.spinning * half >= -0.1, 'reverses on release')
          if (event) assert.equal(event, 'land')
        }
        assert.equal(b.air, 0)
        assert.ok(Math.abs(b.spin - half * Math.PI) < 0.08)
        assert.equal(b.switch, Math.abs(half) === 1)
      }
})

test('a transfer releases the first hand before changing targets, then clears both before touchdown', () => {
  for (const gear of gears) {
    const { b, step, jump } = start(gear)
    jump()
    const seen = new Set()
    let last = '', strength = 0
    for (let i = 0; i < 240 && b.air; i++) {
      const event = step({ grab: true, reach: [0, b.air < 0.6 ? 1 : -1] })
      if (last !== b.grab) assert.ok(b.compact < 0.05 && strength < 0.05)
      assert.ok(Math.abs(b.compact - strength) < 0.16)
      if (b.compact > 0.95) seen.add(b.grab)
      last = b.grab
      strength = b.compact
      if (event) assert.equal(event, 'land')
    }
    assert.deepEqual([...seen], ['Nose grab', 'Tail grab'])
    assert.equal(b.compact, 0)
    assert.equal(b.air, 0)
  }
})

test('a full stop holds even on a 45 degree field of powder', () => {
  for (const gear of gears) {
    const { b, r, run } = start(gear, { slope: 1, powder: 1 })
    run(8, { y: -1 })
    assert.equal(Math.hypot(b.vx, b.vy, b.vz), 0)
    const here = r.z
    run(1)
    assert.ok(Math.abs(r.z - here) < 0.01)
  }
})

test('extra airtime and changing the grip do not change the spin selected on release', () => {
  for (const gear of gears) for (const half of [1, 2, -1, -2]) {
    for (const height of [7.25, 11.5, 13.8]) for (const grabAt of [0.16, 0.48, 3.5]) {
      const { b, jump, step } = start(gear)
      jump()
      b.vy = height
      const end = Math.abs(half) === 1 ? 0.37 : 0.78
      for (let i = 0; b.air && i < 480; i++) {
        const event = step({
          x: b.air < 0.05 || b.air > end ? 0 : Math.sign(half),
          grab: b.air > grabAt && b.air < 1.3,
          reach: b.air < 0.59 ? [1, 0] : [0, 1],
        })
        if (event) assert.equal(event, 'land')
      }
      assert.equal(b.air, 0)
      assert.ok(Math.abs(b.spin - half * Math.PI) < 0.08, [gear, half, height, grabAt, b.spin].join(' '))
    }
  }
})

test('the first airborne input and a brief side tap both commit a half turn', () => {
  for (const gear of gears) for (const hz of [60, 120]) for (const dir of [-1, 1])
    for (const delay of [0, 0.05, 0.18]) for (const vy of [4.5, 7.35]) for (const duration of [0.09, 0.25, 0.36]) {
      const { b, jump, step } = start(gear, { hz })
      jump()
      b.vy = vy
      for (let i = 0; b.air && i < 2 * hz; i++) {
        const x = b.air >= delay && b.air < delay + duration ? dir * 0.84 : 0
        const event = step({ x, grab: b.air > 0.12, reach: [-dir, 0] })
        if (event) assert.equal(event, 'land')
      }
      assert.ok(Math.abs(b.spin - dir * Math.PI) < 0.14, [gear, hz, dir, delay, vy, duration, b.spin])
      assert.equal(b.switch, true)
    }
})

test('a tap jump can spin, and stick noise stays quiet', () => {
  for (const gear of gears) for (const dir of [-1, 1]) for (const x of [0.3, 1]) {
    const { b, jump, step } = start(gear)
    jump()
    b.vy = 2.55
    for (let i = 0; b.air && i < 120; i++) step({ x: i < 15 ? x * dir : 0 })
    assert.ok(Math.abs(b.spin - (x === 1 ? dir * Math.PI : 0)) < 0.3)
    assert.equal(b.switch, x === 1)
  }
})

test('holding just inside the rim spins a full turn as consistently as full deflection', () => {
  for (const gear of gears) for (const hz of [60, 120]) for (const dir of [-1, 1])
    for (const power of [0.8, 0.9, 1]) for (const delay of [0, 0.12, 0.26]) {
      const { b, jump, step } = start(gear, { hz })
      jump()
      for (let i = 0; b.air && i < 2 * hz; i++) {
        const event = step({ x: b.air >= delay && b.air < delay + 0.75 ? dir * power : 0 })
        if (event) assert.equal(event, 'land')
      }
      assert.ok(Math.abs(b.spin - dir * 2 * Math.PI) < 0.10)
    }
})

test('a late nudge on a small hop adjusts the landing without forcing a sideways touchdown', () => {
  for (const gear of gears) for (const hz of [60, 120]) for (const dir of [-1, 1]) {
    const { b, jump, step } = start(gear, { hz })
    jump()
    b.vy = 2.85
    for (let i = 0; b.air && i < hz; i++) {
      const event = step({ x: b.air > 0.3 && b.air < 0.4 ? dir : 0 })
      if (event) assert.equal(event, 'land')
    }
    assert.ok(Math.abs(b.spin) < 0.35 && !b.switch)
  }
})
