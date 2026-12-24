import test from 'node:test'
import assert from 'node:assert/strict'
import { launch } from '../src/flight.js'
import { Run } from '../src/run.js'
import { field, starts } from '../src/world.js'
import { CENTRES, LINE, land, route, steer } from '../tools/ace.js'
import { formations, scenery, world } from './mountain.js'

const { stone, blocked } = await scenery(2)
const stick = (r) => ({
  x: r.x,
  y: r.y,
  z: r.z,
  yaw: r.yaw,
  bank: r.f.bank,
  ahead: r.f.speed,
  climb: r.f.vy,
  clearance: r.clearance,
})

// Dive at a hole from uphill with the real flight model.
function thread(o, back, slope, lift) {
  const [cx, cy] = CENTRES[o.shape.name],
    u = cx * o.scale * o.flip,
    v = (cy + lift) * o.scale
  const at = (w) => [o.x + o.cos * u + o.sin * w, o.y + v, o.z - o.sin * u + o.cos * w]
  const aim = at(0),
    [x, , z] = at(-back),
    y = aim[1] + back / slope
  if (world.height(x, z) > y - 6 || blocked(x, y, z)) return 'no room'
  const r = new Run(world, blocked, stone.thread),
    yaw = Math.atan2(aim[0] - x, z - aim[2])
  Object.assign(r, { x, y, z, yaw, mode: 'air', f: Object.assign(launch(52), { yaw, time: 5, flight: 1, spread: 1, vy: -52 / slope }) })
  for (let i = 0; i < 1440 && r.mode === 'air'; i++) {
    const w = (r.x - o.x) * o.sin + (r.z - o.z) * o.cos
    if (w > 60) break
    let turn = 0,
      forward = -1
    if (w < 0) {
      const e = Math.atan2(aim[0] - r.x, r.z - aim[2]) - r.f.yaw
      turn = Math.max(-1, Math.min(1, Math.atan2(Math.sin(e), Math.cos(e)) * 5 - r.f.bank * 1.2))
      const want = (aim[1] - r.y) / Math.max(Math.hypot(aim[0] - r.x, aim[2] - r.z), 8)
      forward = Math.max(-1, Math.min(1, (r.f.vy / r.f.speed - want) * 5))
    }
    r.step(1 / 120, { turn, forward })
  }
  if (r.mode !== 'air') return r.reason
  return r.threaded.includes(o) ? '' : 'missed'
}

test('every hole in the rock can be flown through and out the other side', () => {
  assert.equal(stone.arches.length, 20)
  const shut = []
  for (const o of stone.arches) {
    let why = 'not tried'
    for (const back of [260, 200, 150])
      for (const slope of [1.6, 2, 2.4, 1.3]) for (const lift of [0, 3, -2]) if (why) why = thread(o, back, slope, lift)
    if (why) shut.push(`${stone.arches.indexOf(o)} ${o.label} at ${Math.round(o.x)}, ${Math.round(o.z)}: ${why}`)
  }
  assert.deepEqual(shut, [])
})

test('a flight only counts an arch once, and never for passing over or beside it', () => {
  const o = stone.arches[0],
    top = 2 * o.shape.half[1] * o.scale
  const cross = (u, y) => {
    const p = (w) => [o.x + o.cos * u + o.sin * w, y, o.z - o.sin * u + o.cos * w]
    const [x, , z] = p(1)
    return stone.thread(p(-1), { x, y, z })
  }
  assert.equal(cross(o.scale * o.flip, o.y + 14 * o.scale), o)
  assert.equal(cross(0, o.y + top + 4), null)
  assert.equal(cross(o.shape.half[0] * o.scale + 6, o.y + 14), null)
})

test('one flight links the arches from the cliff to a safe landing by the village', () => {
  const r = new Run(world, blocked, stone.thread),
    way = route(formations, LINE),
    memory = {}
  for (let i = 0; i < 900 && !r.ready; i++) r.step(1 / 120, { forward: 1 })
  assert.ok(r.action())
  for (let i = 0; i < 24000 && r.mode === 'air'; i++) {
    if (r.f.time > 8 && r.y < 230 && r.clearance < 165) r.action()
    const [turn, forward] = r.f.opening ? land(stick(r), field) : steer(stick(r), way, world.height, memory)
    r.step(1 / 120, { turn, forward })
  }
  assert.equal(r.mode, 'landed', r.reason)
  assert.ok(r.threaded.length >= 5, 'arches: ' + r.threaded.length)
  assert.equal(new Set(r.threaded).size, r.threaded.length)
  assert.ok(Math.hypot(r.x - field.x, r.z - field.z) < 60)
  assert.ok(r.max > 220, 'a fast line')
  assert.equal(starts[0].name, 'Storegg')
  r.reset()
  assert.deepEqual(r.threaded, [])
})
