import assert from 'node:assert/strict'
import test from 'node:test'
import { fresh, Ride } from '../src/board.js'
import { bufferTurn, readTurn, snowStick } from '../src/snowtouch.js'

const ride = new Ride({ ground: () => 0, powder: () => 0, blocked: () => false })
function start(gear, switched = false) {
  const yaw = switched ? Math.PI : 0, b = fresh(yaw, gear)
  Object.assign(b, { vz: -16, analog: true, switch: switched })
  return { x: 0, y: 0, z: 0, yaw, b }
}
function down(degrees, force = 1) {
  const angle = degrees * Math.PI / 180
  return snowStick(force * Math.sin(angle), -force * Math.cos(angle))
}

test('thumb drift during a backflip preserves the straight axis, pressure and separate grab', () => {
  for (const gear of ['board', 'ski']) for (const switched of [false, true]) for (const hz of [30, 60, 120]) {
    const r = start(gear, switched), straight = start(gear, switched)
    for (const rider of [r, straight]) {
      rider.b.vy = 10
      ride.leave(rider, 0, false)
    }
    let event
    for (let i = 0; !event && i < 3 * hz; i++) {
      const t = r.b.air
      const force = t > .05 && t < .76 ? .7 + .3 * Math.cos(12 * t) : 0
      const hand = { grab: t > .19 && t < 1.2, reach: [-1, 1] }
      for (const rider of [r, straight]) {
        const [x, y] = down(rider === r ? 20 * Math.cos(9 * t) : 0, force)
        bufferTurn(rider.b, x, y)
        const result = ride.step(rider, 1 / hz, { x: readTurn(rider.b, x, y), y, ...hand })
        if (rider === r) event = result
        else assert.equal(event, result)
      }
      assert.ok(Math.abs(r.b.flip - straight.b.flip) < 1e-8)
      assert.ok(Math.abs(r.b.spin) < 1e-8 && Math.abs(r.b.flipTilt) < 1e-8)
    }
    assert.equal(event, 'land')
    assert.equal(r.b.switch, switched)
    assert.equal(r.b.parts[0].name, gear === 'board' ? 'Backflip Method' : 'Backflip Critical')
  }
})

test('a downward flick between frames lands straight, while a deliberate diagonal still corks', () => {
  for (const gear of ['board', 'ski']) for (const side of [-1, 1]) for (const degrees of [10, 20, 25]) {
    const r = start(gear), { b } = r
    b.vy = 10
    ride.leave(r, 0, false)
    bufferTurn(b, ...down(degrees * side))
    bufferTurn(b, 0, 0)
    let event
    for (let i = 0; !event && i < 360; i++) event = ride.step(r, 1 / 120, { x: readTurn(b, 0, 0) })
    assert.equal(event, 'land')
    assert.equal(b.parts[0].name, degrees === 25 ? 'Cork 540' : 'Backflip')
    assert.ok(Math.abs(b.spin - (degrees === 25 ? side * Math.PI : 0)) < .01)
  }
})

test('pulling back just before Jump release does not wind the shoulders for a 180', () => {
  for (const gear of ['board', 'ski']) for (const side of [-1, 1]) {
    const r = start(gear), { b } = r
    const [x, y] = down(20 * side)
    let event
    for (let i = -120; i < 240; i++) {
      const input = i >= -5 && i < 60 ? { x, y } : {}
      event = ride.step(r, 1 / 120, { ...input, jump: i < 0 })
      if (event === 'air') {
        assert.equal(b.intent, 0)
        assert.equal(b.spinning, 0)
      } else if (event) break
    }
    assert.equal(event, 'land')
    assert.equal(b.parts[0].name, 'Backflip')
    assert.equal(b.switch, false)
  }
})
