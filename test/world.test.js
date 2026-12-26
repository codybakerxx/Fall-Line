import test from 'node:test'
import assert from 'node:assert/strict'
import { Run } from '../src/run.js'
import { DEEP, decodeHeights, field, SPAN, starts, X0, Z0 } from '../src/world.js'
import { planStream, waterside } from '../src/stream.js'
import { places, scenery, world } from './mountain.js'

const dt = 1 / 120
const line = [[0, -170], [-30, -600], [-170, -1200], [-400, -1850], [-430, -2500], [-210, -3150], [60, -3750], [210, -4250], [255, -4640]]

test('packed heights decode to the numbers that went in', () => {
  const n = 3,
    want = [600, 601, 599, 700, 40, 41, 1200, 0, 65],
    raw = new Uint8Array(n * n * 2)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const at = (a, b) => want[b * n + a]
      const guess = j ? (i ? at(i - 1, j) + at(i, j - 1) - at(i - 1, j - 1) : at(0, j - 1)) : i ? at(i - 1, 0) : 0
      const e = want[j * n + i] - guess,
        z = (e << 1) ^ (e >> 31)
      raw[j * n + i] = z & 255
      raw[n * n + j * n + i] = (z >> 8) & 255
    }
  assert.deepEqual([...decodeHeights(raw, n)], want)
})

test('the mountain starts with a cliff and runs downhill to the fjord', () => {
  const top = world.height(0, 3)
  assert.ok(Math.abs(top - 2400) < 6)
  assert.ok(top - world.height(0, -60) > 150, 'a real drop below the exit')
  let last = Infinity,
    steepest = 0
  for (const [x, z] of line) {
    const h = world.height(x, z)
    assert.ok(h < last, 'always lower than the point before')
    last = h
  }
  for (let i = 1; i < line.length; i++) {
    const [[a, b], [c, d]] = [line[i - 1], line[i]]
    steepest = Math.max(steepest, (world.height(a, b) - world.height(c, d)) / Math.hypot(c - a, d - b))
  }
  // Steeper than the best glide, so the slope can be followed closely.
  const all = line.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0)
  assert.ok((world.height(...line[0]) - last) / all > 1 / 2.65)
  assert.ok(steepest < 1.2)
  assert.ok(world.height(0, -5380) < -20, 'deep water')
})

test('Red Rim is steeper than he can glide, nearly everywhere and all the way down', () => {
  const top = world.height(3124, 1124)
  assert.ok(top > 2700 && (top - world.height(3190, -4320)) / 5444 > 0.48)
  let flat = 0,
    n = 0
  for (let x = 2500; x < 4900; x += 40)
    for (let z = -4000; z < 700; z += 40) {
      // The fall over 120 m, so a ledge or a pool does not count.
      const gx = world.height(x + 60, z) - world.height(x - 60, z),
        gz = world.height(x, z + 60) - world.height(x, z - 60)
      n++
      if (Math.hypot(gx, gz) / 120 < 0.2) flat++
    }
  assert.ok(flat / n < 0.1, 'flat: ' + flat / n)
})

test('the detailed map joins the outer one without a step', () => {
  for (const k of [0.07, 0.31, 0.5, 0.77, 0.94])
    for (const [x, z, ux, uz] of [
      [X0 + k * SPAN, Z0, 0, 1],
      [X0 + k * SPAN, Z0 + DEEP, 0, 1],
      [X0, Z0 + k * DEEP, 1, 0],
      [X0 + SPAN, Z0 + k * DEEP, 1, 0],
    ]) {
      assert.ok(Math.abs(world.height(x - ux * 0.01, z - uz * 0.01) - world.height(x + ux * 0.01, z + uz * 0.01)) < 0.3)
      for (let d = -100; d < 100; d += 2) {
        const a = world.height(x + ux * d, z + uz * d),
          b = world.height(x + ux * (d + 2), z + uz * (d + 2))
        assert.ok(Math.abs(a - b) < 11, 'a wall at the rim')
      }
    }
})

test('approach, ledge protection, jump and glide', () => {
  const r = new Run(world)
  assert.equal(r.ready, false)
  for (let i = 0; i < 960; i++) r.step(dt, { forward: 1 })
  assert.equal(r.mode, 'walk')
  assert.ok(r.ready && r.clearance < 0.01)
  assert.ok(Math.abs(r.y - 2401) < 6, 'still on the ledge')
  assert.equal(r.action(), true)
  assert.equal(r.action(), false, 'a second tap at launch cannot open the canopy')
  for (let i = 0; i < 1200; i++) r.step(dt)
  assert.equal(r.mode, 'air')
  assert.ok(r.clearance > 60 && r.distance > 200 && r.max > 150)
})

test('a hands-off flight, a dive into the slope and a dive into the fjord end differently', () => {
  const fly = (input) => {
    const r = new Run(world)
    for (let i = 0; i < 960 && !r.ready; i++) r.step(dt, { forward: 1 })
    r.action()
    for (let i = 0; i < 24000 && r.mode === 'air'; i++) r.step(dt, input(r))
    return r
  }
  const slope = fly((r) => (r.f.time > 8 ? { forward: 1 } : {}))
  assert.equal(slope.mode, 'crashed')
  assert.ok(['Hard landing', 'Hit the mountainside'].includes(slope.reason))
  const water = fly((r) => (r.z < -4990 ? { forward: 1 } : {}))
  assert.equal(water.reason, 'Water landing')
  assert.ok(water.distance > 4800, 'glides the whole mountain untouched')
})

for (const [quality, tag] of ['low', 'medium', 'high', 'ultra'].entries())
  test(tag + ' · a straight flight through live scenery lands and continues on foot', async () => {
    const { blocked, stone } = await scenery(quality),
      r = new Run(world, blocked, stone.thread)
    for (let i = 0; i < 960 && !r.ready; i++) r.step(dt, { forward: 1 })
    assert.ok(r.action())
    for (let i = 0; i < 30000 && r.mode === 'air'; i++) {
      if (r.z < -4330 && !r.f.opening) r.action()
      r.step(dt, r.f.chute > 0.9 ? { turn: r.clearance > 60 ? 0.7 : 0, forward: r.clearance < 4 ? -0.8 : 0 } : {})
    }
    assert.ok(['landed', 'crashed'].includes(r.mode))
    assert.ok(r.f.time > 90, 'nothing in the way of the glide: ' + r.reason)
    if (r.mode !== 'landed') return
    const { x, z } = r
    assert.ok(r.explore())
    // First he packs his parachute.
    for (let i = 0; i < 20 * 120 && r.mode === 'landed'; i++) r.step(dt, { forward: 1 })
    assert.ok(r.exploring && r.mode === 'walk' && r.f === null)
    for (let i = 0; i < 120; i++) r.step(dt, { forward: 1 })
    assert.ok(Math.hypot(r.x - x, r.z - z) > 1)
  })

test('every start stands on solid, open ground', async () => {
  const { blocked, built } = await scenery(3)
  starts.forEach((s, i) => {
    const r = new Run(world, blocked)
    // The basket of the balloon is a floor like that of a house.
    if (s.deck) r.deck = built.level
    r.reset(i)
    assert.ok(!blocked(r.x, r.y, r.z), s.name)
    assert.equal(r.exploring, !!s.foot)
    const { x, z } = r
    for (let k = 0; k < 90; k++) r.step(dt, { forward: 1 })
    assert.ok(Math.hypot(r.x - x, r.z - z) > 1, s.name + ' can walk')
  })
  assert.ok(Math.hypot(starts[3].x - field.x, starts[3].z - field.z) < 80)
})

test('the stream only ever flows downhill and leaves the cliff as a waterfall', () => {
  const all = [places.stream, places.river, ...places.creeks].map((course) => {
    const { p, falls } = planStream(course, world)
    assert.ok(p.every(Number.isFinite))
    let last = Infinity
    // Seven points across; the fourth is midstream.
    for (let i = 0; i < p.length; i += 21) {
      assert.ok(p[i + 10] < last + 0.8, 'water runs uphill')
      last = Math.min(last, p[i + 10])
    }
    return falls
  })
  assert.ok(all[0].some((f) => f.top - f.to > 40), 'no high fall')
  assert.ok(all.slice(1).flat().length > 100, 'the red country is full of falls')
})

test('a fall can be heard from far off, a stream only from its bank', () => {
  const plans = [places.river, ...places.creeks].map((c) => planStream(c, world)),
    hear = waterside(plans),
    fall = plans.flatMap((p) => p.falls).sort((a, b) => b.top - b.to - a.top + a.to)[0]
  assert.ok(fall.top - fall.to > 300, 'the first river comes over the rim')
  const at = (d) => hear(fall.x + d, fall.to + 2, fall.z)
  assert.ok(at(4).roar > 0.8 && at(60).roar < at(4).roar && at(60).roar > 0.15)
  assert.deepEqual(hear(0, 2400, 0), { roar: 0, brook: 0 })
  const [x, z] = places.river[400]
  assert.ok(hear(x, world.height(x, z) + 1, z).brook > 0.4)
  assert.ok(hear(x, world.height(x, z) + 120, z).brook < 0.05)
})
