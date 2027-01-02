import test from 'node:test'
import assert from 'node:assert/strict'
import { activityOf, placement, readLayouts } from '../src/hud-layout.js'

function load(raw) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem(key) {
      if (raw instanceof Error) throw raw
      return key === 'fall-line.hud.v1' ? raw : null
    },
  } })
  try { return readLayouts() } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  }
}

test('missing, damaged or blocked storage leaves every HUD at its defaults', () => {
  for (const raw of [null, '{', new Error('Storage blocked')]) {
    assert.deepEqual(load(raw), { flight: {}, walk: {}, bike: {}, board: {}, ski: {} })
  }
})

test('only known controls, complete coordinates and bounded percentages survive a reload', () => {
  const saved = load(JSON.stringify({
    unknown: { jump: { size: 100 } },
    flight: {
      jump: { x: -1, y: 2, size: 200, opacity: 0, extra: true },
      stick: { x: '1', y: 0.3, size: 10, opacity: 130 },
      menu: { x: 0.2, opacity: 62.7 },
      grind: { size: 95 }, unknown: { opacity: 30 }, stunt: { size: '80' },
    },
  }))
  assert.deepEqual(saved, { flight: {
    jump: { x: 0, y: 1, size: 165, opacity: 15 },
    stick: { size: 60, opacity: 100 }, menu: { opacity: 63 },
  }, walk: {}, bike: {}, board: {}, ski: {} })
})

test('the same button has independent settings for flying, walking, boarding and skiing', () => {
  const saved = load(JSON.stringify({
    flight: { jump: { size: 80 } }, walk: { jump: { size: 90 } },
    bike: { jump: { size: 135 } }, board: { jump: { size: 110 } }, ski: { jump: { size: 120 } },
  }))
  const size = (mode, gear) => saved[activityOf({ mode, gear })].jump.size
  assert.equal(size('air', 'ski'), 80)
  assert.equal(size('walk', 'board'), 90)
  assert.equal(size('bike', 'board'), 135)
  assert.equal(size('board', 'board'), 110)
  assert.equal(size('board', 'ski'), 120)
})

const base = { x: 120, y: 180, width: 80, height: 40 }
const portrait = { width: 400, height: 800, left: 8, right: 392, top: 44, bottom: 766 }
const landscape = { width: 800, height: 400, left: 44, right: 756, top: 8, bottom: 380 }

test('all four safe edges account for the scaled width and height', () => {
  assert.deepEqual(placement(base, { x: 0, y: 0, size: 150 }, portrait), { x: 68, y: 74, scale: 1.5 })
  assert.deepEqual(placement(base, { x: 1, y: 1, size: 150 }, portrait), { x: 332, y: 736, scale: 1.5 })
})

test('rotation uses the saved viewport fractions and rechecks the new safe edges', () => {
  const moved = { x: 0.25, y: 0.925 }
  assert.deepEqual(placement(base, moved, portrait), { x: 100, y: 740, scale: 1 })
  assert.deepEqual(placement(base, moved, landscape), { x: 200, y: 360, scale: 1 })
  assert.deepEqual(placement(base, moved, portrait), { x: 100, y: 740, scale: 1 })
})

test('opacity alone follows the responsive layout after a resize', () => {
  const resized = { ...base, x: 420, y: 90 }
  assert.deepEqual(placement(base, { opacity: 50 }, portrait), { x: 120, y: 180, scale: 1 })
  assert.deepEqual(placement(resized, { opacity: 50 }, landscape), { x: 420, y: 90, scale: 1 })
})

test('a large joystick still fits when turning onto a very short landscape screen', () => {
  const bounds = { ...landscape, height: 240, bottom: 205 }
  const stick = { x: 120, y: 120, width: 140, height: 140 }
  const { x, y, scale } = placement(stick, { size: 165, x: 0, y: 1 }, bounds)
  assert.ok(scale < 1.65)
  assert.ok(x - 70 * scale >= bounds.left - .001 && y - 70 * scale >= bounds.top - .001)
  assert.ok(y + 70 * scale <= bounds.bottom + .001)
})

test('a saved pair becomes a single adjustable pad without moving other controls', () => {
  const flight = {
    tiltLeft: { x: .875, y: .75, opacity: 60, size: 120 },
    tiltRight: { x: .875, y: .5, opacity: 70 }, jump: { size: 95 },
  }
  const read = () => load(JSON.stringify({ flight })).flight
  assert.deepEqual(read(), { tiltPad: { x: .875, y: .625, opacity: 65, size: 120 }, jump: { size: 95 } })
  flight.tiltLeft.x = .125
  assert.equal(read().tiltPad.x, .875)
  flight.tiltPad = { opacity: 52 }
  assert.deepEqual(read().tiltPad, { opacity: 52 })
  assert.deepEqual(load('{"flight":{"tiltRight":{"opacity":80}}}').flight, { tiltPad: { opacity: 80 } })
})
