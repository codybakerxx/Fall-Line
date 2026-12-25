import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { Course, LATE, courses } from '../src/checkpoints.js'
import { areas, goals, kinds, levels, medal, modes } from '../src/levels.js'
import { Run } from '../src/run.js'
import { goalOf, starts } from '../src/world.js'

const picture = (name) => new URL(`../public/places/${name}.webp`, import.meta.url)

test('every place in every way to play has a picture, and one of them leads on each side', () => {
  for (const { id } of modes) {
    assert.ok(existsSync(picture('mode-' + id)), 'No picture for ' + id)
    const all = levels(id)
    assert.ok(all.length > 2, id)
    assert.equal(new Set(all.map((l) => l.name)).size, all.length, 'The same place twice in ' + id)
    for (const l of all) {
      assert.ok(existsSync(picture(l.picture)), 'No picture for ' + l.name)
      assert.ok(statSync(picture(l.picture)).size < 80000, l.name + ' is a heavy picture')
      assert.ok(kinds[l.kind] && l.note, l.name)
      assert.ok(l.start && Number.isFinite(l.start.x + l.start.z), l.name)
    }
    for (const area of areas) {
      const here = all.filter((l) => l.area === area.id)
      if (here.length) assert.deepEqual(here.map((l) => l.main), here.map((_, i) => !i), 'The first is the main one')
    }
  }
  for (const a of areas) assert.ok(existsSync(picture('area-' + a.id)), a.id)
})
test('free play has every start, with the main drop point of each side first', () => {
  const all = levels('free')
  assert.equal(all.length, starts.length)
  for (const a of areas) assert.equal(all.find((l) => l.area === a.id).name, a.main)
  // Checkpoints and the time trial are the same runs.
  assert.deepEqual(levels('rings').map((l) => l.course), courses)
  assert.deepEqual(levels('clock').map((l) => l.course), courses)
  // On the board from the start, or at the foot of a lift.
  assert.ok(levels('board').every((l) => l.kind === 'board' || /lift/i.test(l.note)))
  assert.ok(levels('foot').every((l) => l.kind === 'foot'))
})
test('target landing starts in reach of a target on all four sides', () => {
  const all = levels('target')
  assert.deepEqual([...new Set(all.map((l) => l.area))].sort(), ['fjord', 'high', 'ice', 'red'])
  for (const l of all) {
    const f = goalOf(l.start)
    assert.ok(Math.hypot(l.start.x - f.x, l.start.z - f.z) < 2600, l.name + ' is too far out')
  }
})
test('medal times get longer from gold to bronze', () => {
  for (const { par, name } of courses) {
    const [gold, silver, bronze] = goals(par)
    assert.ok(gold < silver && silver < bronze, name)
    assert.equal(medal(par, gold), 'Gold')
    assert.equal(medal(par, gold + 0.1), 'Silver')
    assert.equal(medal(par, bronze), 'Bronze')
    assert.equal(medal(par, bronze + 0.1), '')
  }
})
test('a time trial adds seconds for rings left out and for missing the target', () => {
  const gate = (z) => ({ x: 0, y: 100, z, nx: 0, nz: -1, r: 10, name: 'Ring' })
  const c = new Course(courses[0], [gate(-100), gate(-300)], true)
  const fly = (x, z0, z1) => { for (let z = z0; z > z1; z -= 1) c.step(1 / 60, [x, 100, z], { x, y: 100, z: z - 1 }) }
  fly(0, 0, -200)
  fly(60, -200, -400)
  c.step(1 / 60, [60, 80, -400], { x: 60, y: 80, z: -401 })
  assert.equal(c.made, 1)
  assert.equal(c.clocked(null), null, 'No time without a landing')
  const on = c.clocked({ points: 40 }),
    off = c.clocked({ points: 0 })
  assert.ok(Math.abs(on.flown - 401 / 60) < 0.02)
  assert.ok(Math.abs(on.time - on.flown - LATE.ring) < 1e-9)
  assert.ok(Math.abs(off.time - on.time - LATE.target) < 1e-9)
  assert.equal(on.missed, 1)
})
test('he can get up where he came to rest and walk on', () => {
  const r = new Run({ height: () => 13 })
  r.mode = 'crashed'
  r.reason = 'Hard landing'
  r.standUp({ x: 40, z: -90, y: 13 })
  assert.equal(r.mode, 'walk')
  assert.ok(Math.hypot(r.x - 40, r.z + 90) < 0.01)
  const z = r.z
  for (let i = 0; i < 240; i++) r.step(1 / 120, { forward: 1 })
  assert.ok(Math.hypot(r.x - 40, r.z - z) > 3, 'He walks')
  assert.ok(Math.abs(r.y - 13.96) < 0.3)
})
test('after a fall on the board he faces down the slope, near the way he was going', () => {
  for (const way of [-3, -1.5, -0.4, 0.4, 1.5, 3]) {
    const r = new Run({ height: () => 13 })
    r.b = { way }
    r.getUp(5, 6, 0.2)
    const off = Math.atan2(Math.sin(r.yaw - 0.2), Math.cos(r.yaw - 0.2))
    assert.ok(Math.abs(off) <= 1.0001, 'He faces ' + off.toFixed(2) + ' off the fall line')
    if (Math.abs(way - 0.2) < 1) assert.ok(Math.abs(r.yaw - way) < 1e-9, 'His own way if it leads down')
  }
})
