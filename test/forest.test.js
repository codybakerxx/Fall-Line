import test from 'node:test'
import assert from 'node:assert/strict'
import kinds from '../src/trees.json' with { type: 'json' }
import { Ride, snowOf } from '../src/board.js'
import { glades } from '../src/glades.js'
import { levels } from '../src/levels.js'
import { planPark } from '../src/park.js'
import { rider } from '../src/riders.js'
import { Run } from '../src/run.js'
import { runBook } from '../src/runs.js'
import { brushwood } from '../src/branches.js'
import { gunzip } from '../src/world.js'
import { places, read, scenery, world } from './mountain.js'

const { forest, blocked } = await scenery(3)
const tree = (i) => forest.data.subarray(i * 8, i * 8 + 8)

test('the two exposed trees above cabin 33 follow the middle grid without moving their colliders', () => {
  for (const [x, z, depth] of [[-925.83, -2130.25, 2], [-947.67, -2206, 6]]) {
    const found = forest.around(x, z, 1, o => {
      const [a, y, b, size, , packed] = forest.data.subarray(o, o + 6)
      if (Math.hypot(a - x, b - z) > 0.1) return
      assert.ok(Math.abs(y - (world.height(a, b) - size * 0.012 - 0.1)) < 0.001)
      const mid = ((packed >> 4) & 63) / 4, far = (packed >> 10) / 4
      assert.ok(mid >= depth && mid < size)
      assert.ok(far >= mid && far <= 8)
      return true
    })
    assert.ok(found)
  }
})

test('the forest is mixed: many sizes, every species, rooted in the ground', () => {
  assert.ok(forest.count > 250000)
  const sizes = [],
    seen = new Set()
  for (let i = 0; i < forest.count; i += 7) {
    const [x, y, z, size, , kind] = tree(i)
    sizes.push(size)
    seen.add(kind & 15)
    // The willows of the high creeks stand sunk to the crown.
    if (i % 91 === 0) assert.ok(Math.abs(world.height(x, z) - y) < 1.2 + (size < 4.5 ? 0.3 * size : 0))
  }
  sizes.sort((a, b) => a - b)
  const at = (q) => sizes[Math.floor(q * sizes.length)]
  assert.ok(at(0.05) < 7 && at(0.95) > 24, 'too uniform: ' + at(0.05) + ' to ' + at(0.95))
  assert.equal(seen.size, kinds.length)
})

const trunks = (f, g) => {
  const points = []
  const mid = g.points[g.points.length >> 1]
  f.around(...mid, 400, (i) => {
    const [x, y, z] = f.data.subarray(i, i + 3)
    if (z >= g.points.at(-1)[1] && z <= g.start.z && Math.abs(x - g.centre(g.start.z - z)) < g.half) points.push([x, y, z])
  })
  return points
}

test('lighter presets plant a subset of the same trees', async () => {
  let more = forest.count
  for (const q of [2, 1, 0]) {
    const { forest: f } = await scenery(q)
    assert.ok(f.count < more && f.count > 60000)
    more = f.count
    // Spaced trees are part of the playable line, even on Low.
    for (const g of glades) assert.deepEqual(trunks(f, g), trunks(forest, g), g.name)
    // Whatever Low draws, High also has standing in the same place.
    for (let i = 0; i < f.count; i += 9001) {
      const [x, , z] = f.data.subarray(i * 8, i * 8 + 3)
      let found = false
      forest.around(x, z, 1, (o) => (found ||= Math.abs(forest.data[o] - x) < 1e-3 && Math.abs(forest.data[o + 2] - z) < 1e-3))
      assert.ok(found)
    }
  }
})

test('trunks stop a pilot, branch tips and trails do not', () => {
  for (let i = 100; i < forest.count; i += 40009) {
    const [x, y, z, size] = tree(i)
    assert.ok(forest.collide(x, y + size * 0.3, z))
    assert.equal(forest.collide(x, y + size + 3, z) && size > 30, false)
    assert.ok(forest.getColliders(x, y, z).every((c) => c.shape === 'cylinder' && c.r > 0 && c.hy > 0))
  }
  for (const { points } of places.trails)
    for (const [x, z] of points.slice(4, -4)) assert.equal(forest.collide(x, world.height(x, z) + 1.2, z), false, 'a tree on the trail at ' + x + ', ' + z)
})

test('glades keep real trunks on both sides of the powder and enough space to turn between them', () => {
  for (const g of glades) {
    const trees = trunks(forest, g)
    for (const side of [-1, 1]) {
      const count = trees.filter(([x, , z]) => (x - g.centre(g.start.z - z)) * side > 0).length
      assert.ok(count > 25, g.name + ' left an empty slope')
    }
    for (const [x, y, z] of trees) {
      assert.ok(forest.collide(x, y + 1.3, z))
      forest.around(x, z, g.spacing, (i) => {
        const d = Math.hypot(x - forest.data[i], z - forest.data[i + 2])
        assert.ok(!d || d >= g.spacing - 0.001, g.name + ' pinches at ' + [x, z])
      })
    }
  }
})

test('the glades keep a downhill pitch between rolls on the map and under the board', () => {
  for (const height of [world.height, world.base]) {
    const book = runBook(places, height)
    for (const [name, drop] of [['Fir Glades', 305], ['Raven Glades', 363]]) {
      const line = book.runs.find(r => r.name === name)
      assert.ok(Math.abs(line.drop - drop) < 2, name + ' vertical drop')
      // Judge the shallowest stretch over 40 m, as on the trail map.
      assert.ok(Math.min(...line.slope) > 10, name + ' has a flat spot')
      assert.ok(line.steepest < 53, name + ' has a new cliff')
    }
  }
})

test('both glade starts and map traces lead through the woods to a groomer on either set of gear', () => {
  const book = runBook(places, world.height), powder = snowOf(places, world)
  const park = planPark(places, world.base)
  const ride = new Ride({ ground: park.top, powder, blocked, park })
  for (const g of glades) {
    const start = levels('board').find((l) => l.name === g.name).start
    const line = book.runs.find((r) => r.name === g.name)
    assert.ok(line.length > 600)
    assert.equal(book.under(...g.points[g.points.length >> 1]), line)
    assert.ok(powder(...g.points.at(-1)) < 0.5, 'No way back onto the groomed run')
    assert.ok(g.points.filter(([x, z]) => powder(x, z) > 0.9).length > g.points.length * 0.9)
    for (const gear of ['board', 'ski']) {
      const r = new Run(world, blocked)
      r.ride = ride
      r.gear = gear
      r.reset(start)
      const pilot = rider(ride, g.points, { weave: 6, wave: 100, phase: gear === 'board' ? 0 : Math.PI })
      for (let frame = 0; frame < 90 * 120 && r.mode === 'board' && pilot.along < pilot.long - 6; frame++) {
        const { x, y } = pilot.drive(r)
        r.step(1 / 120, { turn: x, forward: y })
      }
      assert.equal(r.mode, 'board', g.name + ' on ' + gear + ' ' + r.reason)
      assert.equal(r.b.gear, gear)
      assert.ok(pilot.along >= pilot.long - 6, g.name + ' stalled')
    }
  }
})

test('the same spruce bends for a rider or wingsuit and stops a direct trunk hit', async () => {
  const brush = brushwood(forest, await gunzip(await read('boughs.bin')))
  const x = -3457, z = -3637.75, y = 346.888
  for (const mode of ['board', 'air']) for (const side of [-1, 1]) {
    const speed = mode === 'board' ? 15 : 57
    const r = { mode, x: x + side * 1.15, y: y + (mode === 'board' ? 1.35 : 7), z: z + 5, speed, f: { spread: 1 } }
    assert.equal(forest.collide(x, r.y, z), true)
    assert.equal(forest.collide(r.x, r.y, z), false)
    const sounds = [], audio = { brush(...args) { sounds.push(args) } }
    brush.clear()
    let peak = 0, when = 0
    for (let i = 0; r.z > z - 5; i++) {
      const from = [r.x, r.y, r.z]
      r.z -= speed / 120
      brush.pass(from, r, i / 120, audio)
      for (const b of brush.sample(i / 120).values()) if (-b.dz > peak) {
        peak = -b.dz
        when = i / 120
      }
    }
    assert.equal(sounds.length, 1, mode + ' ' + side)
    assert.equal(sounds[0][0], speed)
    assert.equal(Math.sign(sounds[0][2]), -side)
    assert.ok(peak > 0.1)
    assert.equal(brush.sample(when + 2).size, 0)
    assert.ok([...brush.sample(when).values()].some(b => -b.dz === peak), 'replay')
    brush.clear()
    assert.equal(brush.sample(when).size, 0)
  }
})

test('fir tips in the drift flex, rustle once and spring back without a trunk collision', async () => {
  const brush = brushwood(forest, await gunzip(await read('boughs.bin')))
  assert.ok(forest.buried.size > 200)
  const o = [...forest.buried].find(o => forest.data[o + 2] < -2200 && forest.data[o + 3] > 3.7)
  const [x, base, z, size] = tree(o / 8)
  const snow = world.height(x, z)
  assert.ok(snow - base > size * .33 && snow - base < size * .6)
  const y = snow + .92
  assert.equal(forest.collide(x, y, z), false)
  const heard = []
  brush.pass([x,y,z+.17], { mode:'board', x,y,z,speed:21 }, 1, { brush(speed) { heard.push(speed) } })
  assert.deepEqual(heard, [21])
  assert.ok(brush.sample(1.056).get(o).dz < -.12)
  assert.ok(brush.sample(1.23).get(o).dz > 0)
  assert.equal(brush.sample(2).has(o), false)
})
