import test from 'node:test'
import assert from 'node:assert/strict'
import { CornerMap, MountainMap } from '../src/map.js'

test('the corner map starts minimized and remembers size choices', () => {
  assert.equal(CornerMap.initialSize(), 'small')
  assert.equal(CornerMap.initialSize('1'), 'small')
  assert.equal(CornerMap.initialSize('0'), 'hidden')
  for (const size of ['full', 'small', 'hidden']) assert.equal(CornerMap.initialSize(size), size)
})

function sheet(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const handlers = {}, picks = []
  const el = {
    dataset: {}, clientWidth: 400, clientHeight: 800,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    addEventListener: (name, handler) => { handlers[name] = handler },
  }
  const map = Object.assign(Object.create(MountainMap.prototype), {
    el, fingers: new Map(), turn: 0, tilt: 0, span: 1600, closest: 260, x: 0, z: 0,
    height: () => 0, onPick: (...p) => picks.push(p),
  })
  map.listen()
  const mark = { click: () => picks.push('start') }
  const event = (name, x, id = 1, sign = false) => handlers[name]({
    type: name, button: 0, timeStamp: 0, pointerId: id, clientX: x, clientY: 400,
    target: { closest: s => s === 'button.mark' && sign ? mark : null },
  })
  const tap = (x, sign) => {
    event('pointerdown', x, 1, sign)
    event('pointerup', x, 1, sign)
    t.mock.timers.tick(150)
  }
  return { map, picks, event, tap }
}

test('map taps distinguish a pin or sign from zoom gestures over either, keeping the touched point in place', t => {
  const { map, picks, tap } = sheet(t)
  const anchor = map.worldOf(140, 400)
  tap(140)
  tap(142)
  t.mock.timers.tick(200)
  assert.equal(map.span, 800)
  assert.deepEqual(map.worldOf(140, 400), anchor)
  tap(140, true)
  tap(142, true)
  tap(139, true)
  t.mock.timers.tick(200)
  assert.equal(map.span, 1600)
  assert.deepEqual(map.worldOf(140, 400), anchor)
  assert.deepEqual(picks, [])
  tap(140, true)
  t.mock.timers.tick(200)
  tap(140)
  t.mock.timers.tick(200)
  assert.deepEqual(picks, ['start', anchor])
})

test('a drag, pinch, pointer cancellation, layer change or hidden HUD leaves no pending pin', t => {
  const { map, picks, event, tap } = sheet(t)
  tap(100)
  event('pointerdown', 100)
  event('pointermove', 130)
  event('pointerup', 130)
  tap(100)
  event('pointerdown', 100)
  event('pointerdown', 140, 2)
  event('pointerup', 100)
  event('pointerup', 140, 2)
  tap(100)
  event('pointerdown', 100)
  event('pointercancel', 100)
  tap(100)
  map.resetInput()
  t.mock.timers.tick(300)
  map.el.dataset.hud = 'hidden'
  tap(100)
  t.mock.timers.tick(300)
  assert.equal(map.span, 1600)
  assert.deepEqual(picks, [])
})
