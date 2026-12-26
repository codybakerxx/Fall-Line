import test from 'node:test'
import assert from 'node:assert/strict'
import { JumpStroke, GrabSwipe } from '../src/snowtouch.js'
import { fresh, Ride, grabAt } from '../src/board.js'

function rider() {
  const b = fresh(), r = { x: 0, y: 0, z: 0, yaw: 0, b }, pad = new JumpStroke(),
    ride = new Ride({ ground: () => 0, powder: () => 0.3, blocked: () => false })
  b.vz = -13
  const step = () => ride.step(r, 1 / 120, { jump: pad.sample(b) })
  return { b, r, pad, step }
}

test('draw down, hold at the bottom, then flick up without lifting the finger', () => {
  const { b, r, pad, step } = rider()
  pad.start(b, 3, 80, 120, 0)
  pad.move(3, 81, 158, 120)
  for (let i = 0; i < 24; i++) step()
  assert.equal(b.load, 1)
  assert.ok(b.crouch > 0.72)
  pad.move(3, 81, 154, 860)
  pad.move(3, 83, 126, 907)
  assert.equal(pad.active, false)
  let high = 0, count = 0
  for (let i = 0; i < 290; i++) {
    if (step() === 'air') count++
    high = Math.max(high, r.y)
  }
  assert.ok(high > 2.5)
  pad.end(3)
  for (let i = 0; i < 60; i++) assert.equal(step(), '')
  assert.equal(count, 1)
})
test('tap between ticks still hops, cancelled or unrelated touches cannot pop', () => {
  for (const cancel of [false, true]) {
    const { b, pad, step } = rider()
    pad.start(b, 1, 0, 100, 1)
    pad.move(2, 0, -50, 3)
    pad.end(2)
    assert.equal(pad.active, true)
    pad.end(1, cancel)
    for (let i = 0; i < 20; i++) step()
    assert.equal(b.air > 0, !cancel)
  }
})
test('a thumb on Grab owns all eight directions independently and a quick swipe registers once', () => {
  const g = new GrabSwipe(), b = fresh()
  b.air = 0.2
  for (let i = 0; i < 8; i++) {
    g.start(b, 100, 100)
    assert.equal(grabAt('board', ...g.sample(b)), 'Indy')
    const a = i * Math.PI / 4
    g.move(100 + Math.cos(a) * 36, 100 - Math.sin(a) * 36)
    const name = grabAt('board', ...g.sample(b))
    g.move(100 + 36 * Math.cos(a + 0.45), 100 - 36 * Math.sin(a + 0.45))
    g.end()
    assert.equal(grabAt('board', ...g.sample(b)), name)
    b.time += 0.31
    assert.equal(g.sample(b), null)
    assert.equal(g.sample(fresh()), null)
  }
})
