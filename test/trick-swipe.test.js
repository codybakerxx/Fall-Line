import test from 'node:test'
import assert from 'node:assert/strict'
import { GrabSwipe } from '../src/snowtouch.js'
import { fresh, Ride, grabAt } from '../src/board.js'

const dt = 1 / 120
const ride = new Ride({ ground: () => 0, powder: () => 0, blocked: () => false })
function inAir(gear) {
  const b = fresh(0, gear), r = { x: 0, y: 10, z: 0, yaw: 0, b }
  b.vz = -14
  ride.leave(r, 0, false)
  b.air = .2
  const swipe = new GrabSwipe()
  swipe.start(b, 312, 544)
  return { b, swipe, hold(ticks) {
    for (let i = 0; i < ticks; ++i) {
      const reach = swipe.settled(b)
      assert.equal(ride.step(r, dt, { grab: !!reach, reach }), '')
    }
  } }
}

test('passing through up on the way to a diagonal records only the intended grab', () => {
  for (const gear of ['board', 'ski']) for (const direction of [-1, 1]) {
    const { b, swipe, hold } = inAir(gear)
    hold(4)
    // 108 ms of outward travel through Up before the diagonal emerges.
    swipe.move(312, 524)
    hold(5)
    swipe.move(312 + 5 * direction, 520)
    hold(5)
    swipe.move(312 + 11 * direction, 515)
    hold(3)
    assert.equal(b.grab, '')
    swipe.move(312 + 28 * direction, 512)
    hold(38)
    assert.deepEqual(b.grabs.map(g => g.name), [grabAt(gear, direction, 1)])
    assert.ok(b.grabs[0].held > .2)
    assert.equal(b.spin, 0)
  }
})

test('a deliberate hold, change of grip, and return to centre still chain in one jump', () => {
  for (const gear of ['board', 'ski']) {
    const { b, swipe, hold } = inAir(gear)
    swipe.move(312, 514)
    hold(36)
    assert.equal(b.grab, 'Nose grab')
    swipe.move(282, 514)
    hold(36)
    assert.equal(b.grab, grabAt(gear, -1, 1))
    swipe.move(314, 541)
    hold(36)
    assert.equal(b.grab, grabAt(gear, 0, 0))
    assert.equal(b.grabs.length, 3)
  }
})

test('Grab and Grind resolve the same directions across HUD sizes and resist boundary jitter', () => {
  for (const action of ['grab', 'grind']) for (const size of [44, 78, 128]) {
    const b = fresh(), swipe = new GrabSwipe(action)
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      swipe.start(b, 10, 50, size)
      swipe.move(15, 45)
      b.time += .11
      assert.deepEqual(swipe.settled(b), [0, 0])
      swipe.move(10, 50 - 24 * y)
      b.time += .05
      assert.deepEqual(swipe.settled(b), [0, 0])
      swipe.move(10 + 10 * x, 50 - 28 * y)
      b.time += .055
      assert.deepEqual(swipe.settled(b), [0, 0])
      swipe.move(10 + 24 * x, 50 - 24 * y)
      b.time += .04
      const choice = swipe.settled(b)
      assert.ok(choice[0] * x > .7 && choice[1] * y > .7)
      for (const offset of [14, 11, 12, 10, 12]) {
        swipe.move(10 + offset * x, 50 - 27 * y)
        b.time += .12
        assert.equal(swipe.settled(b), choice)
      }
      swipe.move(10, 50)
      b.time += .1
      assert.deepEqual(swipe.settled(b), [0, 0])
    }
  }
})

test('a direct press registers promptly without waiting for the longer moving swipe', () => {
  for (const action of ['grab', 'grind']) {
    const b = fresh(), swipe = new GrabSwipe(action)
    swipe.start(b, 0, 0)
    swipe.move(0, -25)
    b.time = .08
    assert.equal(swipe.settled(b)[1], 1)
  }
})

test('a flick commits the release sector only and cannot follow a different rider or rail', () => {
  for (const action of ['grab', 'grind']) for (const cancel of [false, true]) {
    const b = fresh(), swipe = new GrabSwipe(action)
    if (action === 'grind') b.rail = {}
    else b.air = .5
    swipe.start(b, 40, 70)
    swipe.move(42, 48)
    swipe.move(63, 46)
    swipe.end(cancel)
    assert.equal(swipe.settled(fresh()), null)
    if (cancel) assert.equal(swipe.settled(b), null)
    else {
      assert.equal(grabAt('board', ...swipe.settled(b)), 'Japan')
      if (b.rail) {
        b.rail = {}
        assert.equal(swipe.settled(b), null)
      }
      b.time += .3
      assert.equal(swipe.settled(b), null)
    }
  }
})
