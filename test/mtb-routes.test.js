import test from 'node:test'
import assert from 'node:assert/strict'
import { MTB } from '../src/mtb.js'
import { Run } from '../src/run.js'
import { planRiders } from '../src/bikes.js'
import { bikeContact } from '../src/bike-contact.js'
import { footing } from '../src/footing.js'
import { levels } from '../src/levels.js'
import { LiftContact } from '../src/lift-contact.js'
import { places, scenery, world } from './mountain.js'

test('auto ride and steady manual pedaling reach all three gates with mountain traffic', async () => {
  const { blocked, built, plan } = await scenery()
  const { trail, level } = built
  const cycling = bikeContact(planRiders(places, trail, world), places.trails)
  const lift = new LiftContact(plan.lift)
  const travel = Object.assign(blocked, { sweep: built.sweep })
  const park = { places, level }
  const b = new MTB({ world, trails: places.trails, trail, level, blocked: travel,
    surface: (x, z) => footing({ x, z, y: b.bed + 0.96, world }, park) })
  const run = new Run(world, travel)
  run.trail = trail
  run.deck = level
  const dt = 1 / 120
  for (const input of [{ auto: true }, { forward: 1 }]) for (const { start } of levels('bike')) {
    cycling.clear()
    cycling.lane(true)
    lift.clear()
    run.reset(start)
    assert.ok(run.cycleOn(b, start.bike))
    assert.ok(b.canAuto)
    const first = cycling.riders[5 * start.bike].at(0)
    assert.ok(Math.hypot(first.x - run.x, first.z - run.z) > 4)
    let top = 0, off = 0, wood = false, braked = false
    for (let i = 1; !b.finished && i <= 120 * 310; i++) {
      const now = i * dt, from = [run.x, run.y, run.z]
      lift.begin(run, now, dt)
      run.pedal(dt, input)
      lift.end(run, now, dt)
      if (run.mode === 'bike') cycling.bump(from, run, now)
      if (run.mode !== 'bike') assert.fail(start.name + ' at ' + b.s + 'm ' + run.reason)
      if (b.surface === 'wood' && !b.air) wood = true
      if (b.brake > 0.3) braked = true
      top = Math.max(top, b.speed)
      off = Math.max(off, b.offTrail)
    }
    assert.ok(b.finished && b.progress === 1, start.name)
    assert.ok(braked && wood && b.jumps >= 10)
    assert.ok(off < (input.auto ? 1.7 : 3.6) && top > 19 && top < 31, start.name + ' lateral deviation ' + off + ' m, peak ' + top + ' m/s')
    const route = places.trails[start.bike], [x, z] = route.points[route.finishIndex]
    assert.ok(Math.hypot(run.x - x, run.z - z) < 1)
  }
})
