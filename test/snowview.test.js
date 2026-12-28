import test from 'node:test'
import assert from 'node:assert/strict'
import { GrabControl, SnowFollow } from '../src/snowview.js'
import { fresh, grabAt } from '../src/board.js'
import { GrabSwipe } from '../src/snowtouch.js'
import { Pad } from '../src/view.js'

test('grab drag has a thumb dead zone, then stays independent through centre', () => {
  const g = new GrabSwipe(), b = fresh()
  g.start(b, 0, 0)
  g.move(5, 5)
  assert.deepEqual(g.sample(b), [0, 0])
  g.move(-45, -45)
  const [x, y] = g.sample(b)
  assert.ok(Math.abs(x + Math.SQRT1_2) < 1e-6 && Math.abs(x + y) < 1e-6)
  g.move(0, 0)
  assert.deepEqual(g.sample(b), [0, 0])
  g.clear()
  assert.equal(g.sample(b), null)
})

test('Grab selects Mute left and Melon right on a board and keeps the two ski Mutes', () => {
  const g = new GrabSwipe(), b = fresh(), pad = new Pad()
  g.start(b, 100, 100)
  for (const [x, board, ski] of [[-1, 'Mute', 'Mute left'], [1, 'Melon', 'Mute']]) {
    g.move(100 + x * 24, 100)
    pad.read({ axes: [-x, 0, x, 0], buttons: [{}, {}, {}, {}, { pressed: true }] }, true)
    const keys = new GrabControl().read(true, x, 0, new Pad())
    const stick = new GrabControl().read(true, 0, 0, pad)
    for (const reach of [g.sample(b), keys, stick]) {
      assert.equal(grabAt('board', ...reach), board)
      assert.equal(grabAt('ski', ...reach), ski)
    }
  }
})

test('releasing the modifier first cannot swing the camera or leak arrows into the spin', () => {
  const g = new GrabControl(), pad = new Pad()
  assert.deepEqual(g.read(true, -1, 1, pad), [-1, 1])
  assert.equal(g.read(false, -1, 0, pad), null)
  assert.ok(g.arrows)
  g.read(false, 0, 0, pad)
  assert.ok(!g.arrows)
  Object.assign(pad, { rx: 0.63, ry: -0.78, bumper: true })
  assert.deepEqual(g.read(true, 0, 0, pad), [0.63, 0.78])
  pad.bumper = false
  g.read(false, 0, 0, pad)
  assert.ok(g.pad)
  pad.read(null)
  g.read(false, 0, 0, pad)
  assert.ok(!g.pad)
})

test('a pop lets the rider rise without pitching the camera up or chasing the spin', () => {
  for (const hz of [30, 60, 120]) {
    const view = new SnowFollow(), b = fresh()
    b.vz = -14
    b.vy = -7
    let y = 700
    for (let i = 0; i < hz; i++) view.update(b, y -= 7 / hz, 1 / hz)
    const pitch = view.pitch
    assert.ok(Math.abs(view.y - y) < 0.001)
    b.vy = 0.9
    for (let i = 0; i < hz / 2; i++) {
      b.spin += 9 / hz
      b.air += 1 / hz
      view.update(b, y += b.vy / hz, 1 / hz)
      assert.equal(view.pitch, pitch)
      assert.equal(view.lead, 0)
      assert.ok(Math.abs(view.y - y) <= 0.631)
    }
    assert.ok(view.y < y && view.float > 0.7)
    view.update(fresh(), 84, 0)
    assert.equal(view.y, 84)
    assert.equal(view.float, 0)
  }
})

test('the camera reveals a press from the side and leaves sweeps and slides alone', () => {
  for (const hz of [30, 60, 120]) for (const direction of [-1, 1]) {
    const view = new SnowFollow(), b = fresh()
    Object.assign(b, { rail: {}, vz: -13, press: direction, turn: 0 })
    const step = () => view.update(b, 50, 1 / hz)
    step()
    assert.ok(view.pressView > 0 && view.pressView < .16)
    for (let i = 1; i < hz; i++) step()
    assert.ok(view.pressView > .98)
    b.turn = Math.PI / 2
    for (let i = 0; i < hz; i++) step()
    assert.ok(view.pressView < .002)
    b.rotating = true
    b.turn = Math.PI
    for (let i = 0; i < hz; i++) step()
    assert.ok(view.pressView < .002)
    view.update(fresh(), 10, 0)
    assert.equal(view.pressView, 0)
  }
})
