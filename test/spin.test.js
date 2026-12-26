import test from 'node:test'
import assert from 'node:assert/strict'
import { Ride } from '../src/board.js'
import { Run } from '../src/run.js'
import { Pad } from '../src/view.js'
import { GrabControl } from '../src/snowview.js'
import { bufferTurn, readTurn, JumpStroke } from '../src/snowtouch.js'

// Exercise the input curve, grab picker, jump timing and physics together.
const dt = 1 / 120
function rider(gear, lip = false) {
  const ground = (_, z) => 500 + (lip ? 0.5 * Math.min(0, z) : 0.3 * z)
  const r = new Run({ height: ground })
  r.ride = new Ride({ ground, powder: () => 0.3, blocked: () => false })
  r.gear = gear
  r.reset({ x: 0, z: lip ? 1.6 : 0, yaw: 0, foot: true, board: true })
  Object.assign(r.b, { vz: -15, vy: lip ? 0 : -4.5 })
  return r
}

test('a single sideways input from button release through early flight works on short and full jumps', () => {
  for (const gear of ['board', 'ski']) for (const dir of [-1, 1])
    for (const input of ['key', 'pad', 'touch']) for (const hold of [1, 120])
      for (const delay of [0, 4, 9, 10, 16, 25]) {
        const r = rider(gear), { b } = r, pad = new Pad(), hand = new GrabControl()
        const label = [gear, dir, input, hold, delay].join(' ')
        for (let i = 0; i < hold; i++) r.step(dt, { load: true })
        let grab = ''
        for (let i = 0; i < 300; i++) {
          let turn = i === delay ? dir : 0
          if (input === 'pad') {
            pad.read({ axes: [turn * 0.55, 0, 0, 0], buttons: [] })
            turn = pad.x
          } else if (input === 'touch') {
            // The whole motion happened between rendered frames.
            if (turn) bufferTurn(b, turn * 0.55, 0)
            bufferTurn(b, 0, 0)
            turn = readTurn(b, 0, 0)
          }
          const reach = input === 'touch' ? [-1, 0] : hand.read(true, 0, 0, pad)
          r.step(dt, { turn, stunt: true, reach })
          grab ||= b.grab
          if (r.told === 'land' || r.mode !== 'board') break
        }
        assert.equal(r.told, 'land', label)
        assert.ok(Math.abs(b.spin - dir * Math.PI) < 0.25, label + ' turned ' + b.spin)
        assert.ok(b.switch, label)
        const grips = gear === 'board' ? ['Indy', 'Melon'] : ['Safety', 'Mute left']
        assert.equal(grab, grips[Number(input === 'touch')], label)
      }
})

test('a held carve across a natural lip stays straight until a fresh press or late pop', () => {
  for (const gear of ['board', 'ski']) for (const action of ['coast', 'tap', 'pop', 'flick']) {
    const r = rider(gear, true), { b } = r, stroke = new JumpStroke()
    const step = (turn, load) => r.step(dt, { turn, load, stunt: true, reach: [-1, 0] })
    for (let i = 0; i < 20 && !b.air; i++) step(1, action === 'pop')
    assert.ok(b.air && !b.popped)
    for (let i = 0; i < 5; i++) step(1, action === 'pop')
    assert.ok(Math.abs(b.spin) < 0.03)
    if (action === 'tap') {
      bufferTurn(b, 0, 0)
      bufferTurn(b, 0.7, 0)
      bufferTurn(b, 0, 0)
    }
    if (action === 'flick') {
      stroke.start(b, 3, 80, 130, 0)
      stroke.move(3, 108, 96, 50)
    }
    for (let i = 0; i < 360; i++) {
      const turn = action === 'tap' ? readTurn(b, 0, 0) : action === 'coast' || i < 8 ? 1 : 0
      step(turn, stroke.sample(b))
      if (r.told === 'land' || r.mode !== 'board') break
    }
    assert.equal(r.told, 'land', action)
    assert.equal(b.popped, action === 'pop' || action === 'flick', action)
    assert.ok(Math.abs(b.spin - (action === 'coast' ? 0 : Math.PI)) < 0.2, action + ' turned ' + b.spin)
  }
})
