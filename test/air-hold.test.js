import test from 'node:test'
import assert from 'node:assert/strict'
import { fresh, Ride } from '../src/board.js'

function air(gear, hz, duration) {
  const ride = new Ride({ ground: () => 0, powder: () => 0, blocked: () => false })
  const b = fresh(0, gear), rider = { x: 0, y: 0, z: 0, yaw: 0, b }
  Object.assign(b, { vz: -16, vy: duration * 9.81 / 2, analog: true })
  ride.leave(rider, 0, false)
  return { b, step: input => ride.step(rider, 1 / hz, input) }
}

test('spin, flip and both parts of a cork keep turning down to the snow while held', () => {
  for (const gear of ['board', 'ski']) for (const hz of [60, 120]) for (const side of [-1, 1]) {
    for (const [x, y] of [[1, 0], [0, 1], [0.42, 0.9]]) {
      const { b, step } = air(gear, hz, 2.7)
      let last
      for (let i = 0; i < 3 * hz; i++) {
        if (step({ x: side * x, y: side * y })) break
        if (b.air < 0.7) continue
        last = { spin: b.spin, flip: b.flip, time: b.air }
        if (x) assert.ok(b.spinning * side > 2.5, 'stopped spinning at ' + b.air)
        if (y) assert.ok(-b.flipping * side > 5, 'stopped flipping at ' + b.air)
      }
      assert.ok(last.time > 2.6)
      if (x) assert.ok(last.spin * side > Math.PI * 2)
      if (y) assert.ok(-last.flip * side > Math.PI * 4)
    }
  }
})

test('release spots a reachable landing but cannot save a last-instant overrotation', () => {
  for (const gear of ['board', 'ski']) for (const hz of [60, 120]) {
    for (const release of [1, 1.66]) {
      const { b, step } = air(gear, hz, 1.72)
      let event = ''
      for (let i = 0; i < 2 * hz && !event; i++) {
        event = step(b.air < release ? { x: 0.42, y: 0.9 } : {})
      }
      if (release === 1) {
        assert.equal(event, 'land')
        assert.equal(b.parts[0].name, 'Cork 540')
        assert.ok(Math.abs(b.spin - Math.PI) < 0.1)
      } else {
        assert.equal(event, 'Landed on his head')
        assert.equal(b.parts.length, 0)
      }
    }
  }
})

test('a fresh pitch overrides the landing assist and reverses through momentum', () => {
  for (const gear of ['board', 'ski']) {
    const { b, step } = air(gear, 120, 2.7)
    for (let i = 0; i < 120; i++) step(i < 90 ? { y: 1 } : {})
    assert.ok(b.flipping < -1)
    const start = b.flip
    step({ y: -1 })
    assert.ok(b.flip < start, 'instant direction change')
    for (let i = 0; i < 80; i++) step({ y: -1 })
    assert.ok(b.flipping > 5 && b.flip > start + 1)
  }
})
