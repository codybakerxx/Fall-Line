import test from 'node:test'
import assert from 'node:assert/strict'
import { Run } from '../src/run.js'
import { Course, courses, hang } from '../src/checkpoints.js'
import { fields } from '../src/world.js'
import { BLUE, KNIFE, LINE, MONARCH, NARROWS, land, route, steer } from '../tools/ace.js'
import { formations, scenery, world } from './mountain.js'

const { stone, blocked } = await scenery(2)
const gatesOf = (def) => def.gates.map((g) => hang(g, stone.arches, stone.solid, world.height))
const dt = 1 / 120

function fly(def, picks, ready = (r) => r.y < 230 && r.clearance < 165) {
  const field = fields[def.goal ?? 0]
  const r = new Run(world, blocked, stone.thread),
    c = new Course(def, gatesOf(def)),
    way = route(formations, picks),
    memory = {}
  r.reset(def.start)
  for (let i = 0; i < 900 && !r.ready; i++) r.step(dt, { forward: 1 })
  r.action()
  for (let i = 0; i < 26000 && r.mode === 'air'; i++) {
    if (r.f.time > 8 && !r.f.opening && ready(r)) r.action()
    const s = { x: r.x, y: r.y, z: r.z, yaw: r.yaw, bank: r.f.bank, ahead: r.f.speed, climb: r.f.vy, clearance: r.clearance }
    const [turn, forward] = r.f.opening ? land(s, field) : steer(s, way, world.height, memory)
    const from = [r.x, r.y, r.z]
    r.step(dt, { turn, forward })
    if (r.mode === 'air') c.step(dt, from, r)
  }
  return { r, c }
}

test('every ring hangs free of the rock and the ground, and points downhill', () => {
  for (const def of courses) {
    let last = Infinity
    for (const g of gatesOf(def)) {
      assert.ok(!stone.solid(g.x, g.y, g.z) && g.y > world.height(g.x, g.z) + 2, g.name)
      assert.ok(g.r >= 4 && Math.abs(Math.hypot(g.nx, g.nz) - 1) < 1e-9 && g.name)
      // A swoop out of a dive may carry him up a little.
      assert.ok(g.y < last + 30, g.name + ' is above the one before')
      last = g.y
    }
  }
  assert.equal(gatesOf(courses[0])[0].name, 'Great arch', 'the first is the hole in the rocks below the cliff')
})

test('the ridge line can be flown clean and ends on the target', () => {
  const { r, c } = fly(courses[0], LINE)
  assert.equal(r.mode, 'landed', r.reason)
  assert.ok(c.clean && c.next === null && c.goal().land)
  assert.equal(c.made, courses[0].gates.length)
  assert.equal(c.total(r.landing), c.points + r.landing.points + 200)
  assert.ok(c.points >= 800 && c.points <= 1200)
  c.reset()
  assert.ok(c.made === 0 && c.points === 0 && c.i === 0)
})

test('the gorge can be flown too', () => {
  const { r, c } = fly(courses[1], [0, 1, [230, -1500, 34], [157, -1764, 24], [95, -2100, 30], [70, -2400, 34], 8, 9, [372, -3697, 34], [470, -3860, 34], [534, -4024, 34], [400, -4300, 120], [255, -4640, 120]])
  assert.equal(c.made, courses[1].gates.length, JSON.stringify([c.marks, r.x, r.y, r.z]))
  assert.equal(r.mode, 'landed', r.reason)
})

for (const [k, picks, ready] of [[2, NARROWS, (r) => r.z < -3650 && r.clearance < 150], [3, BLUE, (r) => r.z < -3820 && r.clearance < 120]])
  test(courses[k].name + ' can be flown clean, through every rock, to the target on the beach', () => {
    const { r, c } = fly(courses[k], picks, ready)
    assert.equal(c.made, courses[k].gates.length, JSON.stringify(c.marks))
    assert.ok(r.threaded.length >= 5)
    assert.equal(r.mode, 'landed', r.reason)
    assert.ok(c.goal().x > 2000 && Math.hypot(r.x - fields[1].x, r.z - fields[1].z) < 60)
  })

for (const [name, picks] of [['Monarch line', MONARCH], ['Knife Edge', KNIFE]])
  test(name + ' can be flown clean, down to the target by the lake', () => {
    const def = courses.find((c) => c.name === name),
      { r, c } = fly(def, picks, (r) => r.z > 6800 && r.clearance < 200)
    assert.equal(c.made, def.gates.length, JSON.stringify(c.marks))
    assert.equal(r.mode, 'landed', r.reason)
    assert.ok(Math.hypot(r.x - fields[3].x, r.z - fields[3].z) < 120)
  })

test('a ring he flew past is lost, a later one still counts, and backwards does not', () => {
  const gates = [0, 1, 2].map((k) => ({ x: 0, y: 500 - 50 * k, z: -200 * k, nx: 0, nz: -1, r: 10, name: 'g' + k }))
  const c = new Course({}, gates)
  const cross = (z, y, x = 0, back = 1) => c.step(dt, [x, y, z + back], { x, y, z: z - back })
  assert.equal(cross(0, 500, 0, -1), null)
  assert.equal(cross(0, 500, 14), null, 'beside it')
  assert.deepEqual(cross(-200, 450), { hit: true, points: 150, time: c.time })
  assert.deepEqual([c.marks[0].hit, c.made, c.i], [false, 1, 2])
  assert.equal(c.step(dt, [30, 390, -440], { x: 30, y: 380, z: -450 }).hit, false, 'well below and past the last one')
  assert.ok(!c.next && !c.clean && c.total(null) === 150)
})
