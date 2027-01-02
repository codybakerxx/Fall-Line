import test from 'node:test'
import assert from 'node:assert/strict'
import { bikeContact } from '../src/bike-contact.js'
import { planRiders } from '../src/bikes.js'
import { Builder } from '../src/build.js'
import { buildNow } from '../src/build-steps.js'
import { mountainPark } from '../src/mtb-park.js'
import { Solids } from '../src/solids.js'
import { trailSurface } from '../src/trail.js'
import { places, world } from './mountain.js'

const { sin, cos, abs } = Math
function make(low) {
  const chunks = [], solids = [], routes = [], trail = trailSurface()
  const fresh = () => {
    const b = new Builder()
    chunks.push(b)
    return b
  }
  for (const [course, r] of places.trails.entries()) {
    const route = { ...r }
    buildNow(mountainPark({ route, course, fresh, trail, land: world.height, solids, low }))
    routes.push(route)
  }
  const built = new Solids()
  for (const s of solids) built.add(s)
  return { chunks, routes, trail, built }
}

const park = make(false)
test('each summer line has a roll-in, jumps, a wall, a trestle and two optional skill lines', () => {
  const { routes, trail, built } = park
  for (const [course, route] of routes.entries()) {
    const available = new Set(route.wood.map(f => f.type))
    for (const kind of ['start', 'kicker', 'wall', 'bridge', 'skinny', 'drop']) assert.ok(available.has(kind))
    for (const spec of route.wood) {
      const { x, z, y, width, side, i, type, yaw } = spec
      assert.equal(spec.course, course)
      assert.equal(trail.feature(x, z), spec)
      assert.ok(abs(trail(x, z) - y) < 0.035)
      assert.equal(trail.wood(x, z), trail(x, z))
      const sweep = trail.sweep(x, y + 1, z, x, y - 1, z)
      assert.ok(abs(sweep - 0.5) < 0.018)
      if (side) assert.equal(trail.wood(...route.points[i]), -Infinity, 'keep the bypass open')
      if (type === 'skinny') assert.ok(width < 1.4)
      if (type === 'wall') {
        const u = 4 * spec.bank
        assert.ok(trail.wood(x + cos(yaw) * u, z - sin(yaw) * u) > y + 3)
      }
    }
    for (const [x, z] of route.points.slice(0, route.finishIndex + 1)) {
      const y = Math.max(world.height(x, z), trail(x, z))
      assert.ok(!built.hit(x, y + 0.57, z), 'supports stay out of the line')
    }
    const [x, z] = route.points[route.finishIndex]
    assert.ok(built.hit(x, world.height(x, z) + 6.6, z), 'finish crossbar')
  }
})

test('every preset rides the same decks, including the banked bridge over the rock face', () => {
  const low = make(true)
  assert.equal(park.trail.wood(0, 0), -Infinity)
  assert.equal(park.trail.feature(0, 0), null)
  for (const [i, route] of low.routes.entries()) {
    assert.deepEqual(route.wood, park.routes[i].wood)
    for (const [x, z] of route.points) assert.equal(low.trail.wood(x, z), park.trail.wood(x, z))
  }
  const count = p => p.chunks.reduce((n, b) => n + b.i.length / 3, 0)
  assert.ok(count(low) < count(park))
  for (const { p, n, s } of park.chunks) {
    assert.ok(p.every(Number.isFinite) && n.every(Number.isFinite) && s.every(Number.isFinite))
  }
})

test('a passing rider clears the rails and follows one uninterrupted arc off the timber', () => {
  const { routes, trail, built } = park
  const cycling = bikeContact(planRiders({ trails: routes }, trail, world), routes)
  cycling.lane(true)
  for (const r of cycling.riders.filter(r => r.id % 5 === 0)) {
    const dt = 1 / 60
    let prev = null
    for (let t = 0; t < r.period; t += dt) {
      const { x, y, z, air, yaw } = r.at(t)
      if (prev && air && prev.air) assert.ok(abs(y - prev.y) < 0.5)
      for (const e of [-0.42, 0.42]) {
        const u = x + e * cos(yaw), v = z - e * sin(yaw)
        if (trail.feature(u, v)?.type === 'start') assert.ok(!built.hit(u, y + 0.78, v))
      }
      prev = { y, air }
    }
  }
})
