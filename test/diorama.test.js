import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Diorama } from '../src/diorama.js'

function map() {
  const el = {
    clientWidth: 400, clientHeight: 800,
    addEventListener() {}, setPointerCapture() {}, querySelector: () => ({}),
    parentElement: { style: { setProperty() {} } },
  }
  const camera = new PerspectiveCamera(44, 0.5)
  const model = new Diorama(el, null, null, camera, (x, z) => 100 + .1 * x - .2 * z, () => {})
  model.display = { hit: () => new Vector3(20, 107, -20), release() {} }
  model.saved = camera.clone()
  model.focus(0, 0, 104, 80)
  model.turn = 0
  model.elevation = .71
  model.draw()
  const event = name => (pointerId, clientX, clientY, props) =>
    el['onpointer' + name]({ pointerId, clientX, clientY, ...props })
  return { model, down: event('down'), move: event('move'), up: event('up'), cancel: event('cancel') }
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, 'Expected ' + b + ' but got ' + a)

test('one finger or a primary drag pans along the current heading and follows terrain height', () => {
  const { model, down, move, up } = map()
  model.turn = Math.PI / 2
  down(1, 100, 400)
  move(1, 147, 428)
  up(1, 147, 428)
  const { x, y, z } = model.pivot
  assert.ok(z < 0 && x > 0)
  near(y, model.surface(x, z) + 4)
  near(model.turn, Math.PI / 2)
  near(model.elevation, .71)
  near(model.range, 80)
})

test('a paired swipe orbits the same point without zoom drift, including a release before draw', () => {
  const { model, down, move, up } = map()
  const focus = model.pivot.clone()
  down(1, 120, 400)
  down(2, 280, 400)
  move(1, 170, 400)
  model.draw()
  move(2, 330, 400)
  model.draw()
  near(model.turn, -.4)
  near(model.elevation, .71)
  near(model.range, 80)
  assert.deepEqual(model.pivot, focus)
  move(1, 170, 455)
  move(2, 330, 455)
  up(2, 330, 455)
  near(model.turn, -.4)
  near(model.elevation, 1.04)
  near(model.range, 80)
  assert.deepEqual(model.pivot, focus)
  move(1, 200, 455)
  up(1, 200, 455)
  assert.ok(model.pivot.distanceTo(focus) > 1)
  near(model.turn, -.4)
  near(model.range, 80)
})

test('a pinch zooms around the picked point and reverses without shifting the original focus', () => {
  const { model, down, move, up } = map()
  const focus = model.pivot.clone()
  down(1, 150, 410)
  down(2, 250, 410)
  move(1, 100, 410)
  move(2, 300, 410)
  model.draw()
  near(model.range, 40)
  near(model.turn, 0)
  near(model.elevation, .71)
  near(model.pivot.x, 10)
  move(1, 150, 410)
  move(2, 250, 410)
  up(1, 150, 410)
  up(2, 250, 410)
  near(model.range, 80)
  assert.deepEqual(model.pivot, focus)
})

test('a stationary thumb can pinch then join an orbit without an angle jump', () => {
  const { model, down, move, up } = map()
  down(1, 120, 400)
  down(2, 220, 400)
  move(2, 250, 400)
  model.draw()
  move(2, 280, 400)
  model.draw()
  near(model.range, 50)
  near(model.turn, 0)
  near(model.elevation, .71)
  const focus = model.pivot.clone()
  move(1, 140, 415)
  move(2, 300, 415)
  up(2, 300, 415)
  up(1, 140, 415)
  near(model.turn, -.16)
  near(model.elevation, .8)
  near(model.range, 50)
  assert.deepEqual(model.pivot, focus)
})

test('twisting across the angle wrap takes the short way around', () => {
  const { model, down, move, up } = map()
  down(1, 250, 395)
  down(2, 150, 405)
  move(1, 250, 405)
  move(2, 150, 395)
  up(2, 150, 395)
  up(1, 250, 405)
  near(model.turn, -2 * Math.atan(.1))
  near(model.range, 80)
  near(model.elevation, .71)
})

test('jitter, cancellation, capture loss and third fingers cannot turn into a focus tap', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { model, down, move, up, cancel } = map()
  down(1, 100, 400)
  down(2, 200, 400)
  down(3, 230, 400)
  move(3, 300, 330)
  move(1, 101, 399)
  move(2, 199, 399)
  cancel(1)
  model.el.onlostpointercapture({ pointerId: 1 })
  up(2, 199, 399)
  up(3, 300, 330)
  near(model.turn, 0)
  near(model.elevation, .71)
  near(model.range, 80)
  assert.equal(model.fingers.size, 0)
  down(4, 200, 400)
  up(4, 201, 402)
  t.mock.timers.tick(300)
  near(model.range, 80 * .74)
  near(model.pivot.x, 20)
})

test('two taps zoom in, three zoom out with no intermediate jump, and leaving cancels a tap', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { model, down, up } = map()
  const tap = id => {
    down(id, 200 + id, 400)
    up(id, 200 + id, 400)
    t.mock.timers.tick(115)
  }
  tap(1)
  tap(2)
  near(model.range, 80)
  tap(3)
  t.mock.timers.tick(300)
  near(model.range, 160)
  near(model.pivot.x, 0)
  tap(4)
  tap(5)
  t.mock.timers.tick(300)
  near(model.range, 80)
  near(model.pivot.x, 10)
  tap(6)
  model.close()
  t.mock.timers.tick(300)
  near(model.range, 80)
})

test('Shift and secondary mouse drags still orbit and never focus', () => {
  for (const modifier of [{ shiftKey: true }, { button: 2 }]) {
    const { model, down, move, up } = map()
    down(1, 80, 420, modifier)
    move(1, 120, 405, modifier)
    up(1, 120, 405)
    near(model.turn, -.32)
    near(model.elevation, .62)
    near(model.range, 80)
    near(model.pivot.x, 0)
  }
})

test('only active gestures use the cheaper blur and a late page requests a single sharp draw', () => {
  const { model } = map()
  const frames = []
  model.show = (_, finish) => finish()
  model.display.draw = (_, moving) => frames.push(moving)
  model.focus(0, 0, 104, 80)
  model.draw()
  model.draw()
  model.draw()
  assert.deepEqual(frames, [false, false, false])
  model.pan(10, 20)
  model.draw()
  model.refresh()
  model.draw()
  model.draw()
  model.refresh()
  model.refresh()
  model.draw()
  model.draw()
  assert.deepEqual(frames, [false, false, false, true, false, false, false])
})

test('Find me underground follows the tunnel floor and stops before the ice roof', () => {
  const { model } = map()
  model.surface = () => 200
  model.glacier = {
    surface: (x, z, y) => y < 160 ? 100 : 200,
    within: (x, y) => y < 160,
    cramped: (x, y) => y > 107,
  }
  model.focus(0, 0, 101, 20)
  model.draw()
  assert(model.camera.position.y <= 107 && model.camera.position.y > 106)
  model.pan(50, 0)
  assert.equal(model.pivot.y, 101)
  model.zoom(4)
  model.draw()
  assert(model.camera.position.y > 200)
  assert(!model.underground())
})

test('a wide map escapes an open crevasse even where walkable ground is the floor', async () => {
  const { world } = await import('./mountain.js')
  const { model } = map()
  model.surface = world.height
  model.glacier = world
  model.elevation = .82
  const x = -3880, z = 305
  model.focus(x, z, world.height(x, z) + 1, 9)
  assert(model.underground())
  model.zoom(64)
  model.draw()
  assert(!model.underground())
  near(model.pivot.y, world.top(x, z) + 1)
  near(model.camera.position.distanceTo(model.pivot), 576)
  model.focus(x, z, null, 500)
  assert(!model.underground())
})
