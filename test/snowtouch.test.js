import test from 'node:test'
import assert from 'node:assert/strict'
import { JumpStroke, GrabSwipe, bufferTurn, readTurn } from '../src/snowtouch.js'
import { fresh, Ride, grabAt } from '../src/board.js'

function rider() {
  const b = fresh(), r = { x: 0, y: 0, z: 0, yaw: 0, b }, pad = new JumpStroke(),
    ride = new Ride({ ground: () => 0, powder: () => 0.3, blocked: () => false })
  b.vz = -13
  const step = (x = 0) => ride.step(r, 1 / 120, { jump: pad.sample(b), x: readTurn(b, x, 0) })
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

test('quick and sampled diagonal Jump flicks wind up the same half turn in either direction', () => {
  for (const sign of [-1, 1]) for (const samples of [1, 2, 3, 4, 5, 6, 8, 10, 12]) for (const draw of [0, 40]) {
    const { b, pad, step } = rider()
    pad.start(b, 7, 120, 140, 0)
    if (draw) pad.move(7, 120, 140 + draw, 32)
    for (let i = 1; i <= samples; i++) {
      pad.move(7, 120 + sign * 30 * i / samples, 140 + draw - 50 * i / samples, 452 + 90 * i / samples)
      step()
    }
    assert.equal(pad.active, false)
    let count = 0
    for (let i = 0; i < 280; i++) if (step() === 'land') count++
    assert.equal(count, 1)
    assert.ok(Math.abs(b.spin - sign * Math.PI) < 0.08, [sign, samples, draw, b.spin].join(' '))
  }
})

test('the same upward flick has the same power regardless of touch event batching', () => {
  for (const samples of [1, 2, 3, 4, 7, 12]) {
    const { pad, b } = rider()
    pad.start(b, 2, 50, 110, 10)
    for (let i = 1; i <= samples; i++) pad.move(2, 50, 110 - 57 * i / samples, 10 + i * 100 / samples)
    pad.sample(b)
    assert.equal(b.load, 0.7)
    assert.equal(b.wind, 0)
  }
})

test('even a single side tap at any point through takeoff commits a half turn', () => {
  for (const side of [-1, 1]) for (const touch of [true, false]) for (let delay = 0; delay <= 9; delay++) {
    const { b, pad, step } = rider()
    pad.start(b, 1, 80, 120, 0)
    pad.move(1, 80, 159, 90)
    for (let i = 0; i < 20; i++) step()
    pad.move(1, 80, 95, 135)
    for (let i = 0; i < delay; i++) step()
    if (touch) {
      bufferTurn(b, side, 0, pad.release)
      bufferTurn(b, 0, 0, false)
    }
    step(touch ? 0 : side)
    for (let i = 0; i < 200; i++) if (step() === 'land') break
    assert.ok(Math.abs(b.spin - side * Math.PI) < 0.1, [side, touch, delay, b.spin].join())
  }
})

test('touch motion after a long hold adds no unwanted rotation after release', () => {
  const b = fresh()
  b.air = 0.01
  for (let i = 0; i < 25; i++) {
    bufferTurn(b, 0.9, 0, false)
    b.time += 1/120
  }
  assert.equal(readTurn(b, 0, 0), 0)
})

test('on foot a tap jumps, but releasing or cancelling a downward sprint stops it', () => {
  const stroke = new JumpStroke()
  for (const cancel of [false, true]) {
    stroke.start(null, 5, 40, 100, 0)
    stroke.move(5, 40, 106, 10)
    assert.equal(stroke.sprinting, false)
    assert.equal(stroke.end(5, cancel), !cancel)
    stroke.start(null, 5, 40, 100, 0)
    stroke.move(5, 40, 132, 55)
    stroke.end(6)
    assert.ok(stroke.sprinting)
    assert.equal(stroke.end(5, cancel), false)
    assert.equal(stroke.sprinting, false)
    assert.equal(stroke.onFoot, false)
  }
})

test('a tap keeps the normal spring, a hold adds power, cancellation clears it', () => {
  const stroke = new JumpStroke()
  stroke.start(null, 2)
  stroke.held = 0.08
  assert.equal(stroke.power, 0)
  stroke.held = 0.35
  assert.ok(Math.abs(stroke.power - 0.5) < 1e-6)
  stroke.held = 3
  assert.equal(stroke.power, 1)
  assert.ok(!stroke.end(2, true))
  assert.equal(stroke.power, 0)
})

test('a running flick jumps once and cannot preload the next ride', () => {
  const stroke = new JumpStroke()
  stroke.start(null, 2, 40, 100, 0)
  stroke.move(2, 40, 140, 60)
  assert.ok(stroke.sprinting)
  stroke.move(2, 40, 100, 100)
  assert.ok(stroke.release && stroke.end(2))
  assert.ok(!stroke.release)
  assert.ok(!stroke.sprinting)
  assert.ok(!stroke.end(2))
  const board = fresh()
  assert.equal(stroke.sample(board), false)
  assert.equal(board.load, 0)
})
