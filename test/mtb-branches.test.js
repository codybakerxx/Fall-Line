import assert from 'node:assert/strict'
import test from 'node:test'
import { footing } from '../src/footing.js'
import { levels } from '../src/levels.js'
import { MTB } from '../src/mtb.js'
import { BikeControls } from '../src/mtb-controls.js'
import { places, scenery, world } from './mountain.js'

const dt = 1 / 120
const controls = new BikeControls()
const input = (b, turn) => controls.sample(b, {}, turn, b.auto ? 0 : 1, () => 0, { tilt: 0 })

test('the fork needs a deliberate nudge towards the arrow, and a held turn can still leave it', () => {
  const points = Array.from({ length: 80 }, (_, i) => [0, i * 3])
  const spec = { type: 'skinny', i: 30, from: -14, to: 14, side: -1 }
  const b = new MTB({ world: { height: () => 10 }, trails: [{ points, wood: [spec] }] })
  for (const turn of [0, 0.18, -0.4, 1]) {
    b.mount(0, 10, 30, Math.PI, 0)
    assert.deepEqual(b.option, { type: 'skinny', side: -1, distance: 46 })
    b.auto = true
    for (let i = 0; i < 1200; i++) {
      b.step(dt, input(b, i < (turn === 1 ? 5 : 60) ? turn : 0))
      assert.equal(b.line, null)
    }
    assert.ok(b.s > 104 && b.offTrail < 0.1)
  }
  b.mount(0, 10, 30, Math.PI, 0)
  b.auto = true
  for (let i = 0; i < 12; i++) b.step(dt, input(b, 1))
  assert.equal(b.line, spec)
  assert.equal(b.option, null)
  assert.ok(b.auto)
  for (let i = 0; i < 1200 && b.s < 84; i++) b.step(dt, input(b, 0))
  assert.ok(b.x < -2.8 && b.line === spec)
  for (let i = 0; i < 160; i++) b.step(dt, input(b, 1))
  assert.ok(!b.auto && !b.line && b.offTrail > 5)
})

test('keyboard on Auto and a light stick while pedalling ride every optional deck and rejoin the trail', async () => {
  const { blocked, built } = await scenery()
  const { trail, level } = built
  const park = { places, level }
  const b = new MTB({ world, trails: places.trails, trail, level, blocked: Object.assign(blocked, { sweep: built.sweep }),
    surface: (x, z) => footing({ x, z, y: b.bed + 0.96, world }, park) })
  for (const auto of [true, false]) for (const { start } of levels('bike')) {
    const { x, z, yaw, bike } = start
    b.mount(x, world.height(x, z), z, yaw, bike)
    b.auto = auto
    const distance = new Map(), launched = new Set()
    let turn = 0, ticks = 0
    for (let i = 0; i < 120 * 330 && !b.finished; i++) {
      if (b.option && !ticks && (auto || b.option.distance <= 40)) {
        turn = -b.option.side * (auto ? 1 : 0.4)
        ticks = 17
      }
      const x = b.x, z = b.z
      b.step(dt, input(b, ticks ? turn : 0))
      if (ticks) ticks--
      assert.equal(b.crash, '', start.name + ' at ' + b.s + 'm')
      assert.equal(b.auto, auto)
      const step = Math.hypot(b.x - x, b.z - z)
      assert.ok(step < 0.3, 'no snap to the boards')
      if (!b.line) continue
      if (!b.air && b.surface === 'wood' && trail.feature(b.x, b.z) === b.line)
        distance.set(b.line, (distance.get(b.line) ?? 0) + step)
      if (b.air > 0.25 && distance.has(b.line)) launched.add(b.line)
    }
    assert.ok(b.finished && !b.line && b.offTrail < 1, start.name)
    for (const spec of places.trails[bike].wood.filter(s => s.side)) {
      const name = start.name + ' ' + spec.type + ' ' + spec.i
      assert.ok(distance.get(spec) > 0.8 * (spec.to - spec.from), name)
      if (spec.type === 'drop') assert.ok(launched.has(spec), name + ' takeoff')
    }
  }
})
