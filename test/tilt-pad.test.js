import test from 'node:test'
import assert from 'node:assert/strict'
import { TiltDrag } from '../src/tilt-pad.js'
import { launch, stepFlight } from '../src/flight.js'

const point = (x, t = 0, y = 400) =>
  ({ pointerId: 3, pointerType: 'touch', clientX: x, clientY: y, timeStamp: t })
const dt = 1 / 120

test('touch starts neutral, ignores vertical travel and jitter, crosses centre and saturates', () => {
  const pad = new TiltDrag()
  pad.start(point(360), 100)
  assert.equal(pad.sample(dt), 0)
  for (const [distance, value] of [[0, 0], [3, 0], [19.5, .5], [36, 1], [90, 1], [-3, 0], [-19.5, -.5], [-80, -1]]) {
    pad.move(point(360 + distance, 200, -40))
    assert.equal(pad.sample(dt), value)
  }
  pad.release(point(280, 800))
  assert.equal(pad.sample(dt), 0)
  assert.equal(pad.id, null)
})

test('horizontal travel follows HUD size within a comfortable range', () => {
  const pad = new TiltDrag()
  for (const [width, distance] of [[55, 28], [100, 36], [200, 52]]) {
    pad.start(point(120), width)
    pad.move(point(120 + (distance + 3) / 2))
    assert.equal(pad.sample(dt), .5)
  }
})

test('a swipe between frames produces a short lean without changing the flight path', () => {
  const pad = new TiltDrag()
  const f = launch()
  for (let i = 0; i < 360; i++) stepFlight(f, dt, {})
  const straight = { ...f }
  pad.start(point(350), 100)
  pad.release(point(304, 50, 300))
  let peak = 0
  for (let i = 0; i < 140; i++) {
    stepFlight(f, dt, { tilt: pad.sample(dt) })
    stepFlight(straight, dt, {})
    peak = Math.max(peak, -f.tilt)
  }
  assert.ok(peak > .1 && peak < .6, 'swipe lean ' + peak)
  assert.ok(Math.abs(f.tilt) < .01)
  for (const key of ['pitch', 'bank', 'yaw', 'speed', 'vy']) assert.equal(f[key], straight[key])
})

test('a cancelled drag, deployment or new contact never inherits a swipe', () => {
  const pad = new TiltDrag()
  pad.start(point(320), 100)
  pad.move(point(378, 10))
  pad.clear()
  assert.equal(pad.sample(dt), 0)
  assert.equal(pad.touch, false)
  pad.start(point(320), 100)
  pad.release(point(240, 20))
  assert.ok(pad.sample(dt) < 0)
  pad.start(point(310, 45), 100)
  assert.equal(pad.sample(dt), 0)
  pad.release(point(310, 95, 900))
  assert.equal(pad.sample(dt), 0)
})

test('an off-centre start can reach full tilt on either side of a phone', () => {
  const pad = new TiltDrag()
  for (const side of [-1, 1]) {
    const x = side < 0 ? 22 : 368
    pad.start(point(x), 100, 390)
    pad.move(point(x + side * 18))
    assert.equal(pad.sample(dt), side)
    pad.move(point(x - side * 19.5))
    assert.equal(pad.sample(dt), -side / 2)
  }
})
