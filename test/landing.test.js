import test from 'node:test'
import assert from 'node:assert/strict'
import { launch, stepFlight } from '../src/flight.js'
import { Run } from '../src/run.js'
import { rings, score, targetGLSL } from '../src/target.js'
import { Orbit } from '../src/view.js'
import { field } from '../src/world.js'

const dt = 1 / 120
const under = (() => {
  const f = launch()
  for (let i = 0; i < 1200; i++) stepFlight(f, dt, {})
  for (let i = 0; i < 900; i++) stepFlight(f, dt, { deploy: true })
  return f
})()
// Under an open canopy, some way from the target on flat ground.
function approach({ x = 0, z = 0, height = 40, ground = () => 13 } = {}) {
  const r = new Run({ height: ground })
  Object.assign(r, { mode: 'air', exploring: false, f: { ...under, yaw: 0 }, x, z, yaw: 0, rig: 0 })
  r.y = ground(x, z) + 0.96 + height
  return r
}
function fly(r, input) {
  for (let i = 0; i < 9000 && r.mode === 'air'; i++) r.step(dt, input(r))
  return r
}
const flare = (r) => ({ forward: r.clearance < 2.4 ? -1 : 0 })
const wait = (r, seconds, input = {}, stop = () => false) => {
  let t = 0
  for (; t < seconds && !stop(r); t += dt) r.step(dt, input)
  return t
}

test('a flare lands softly on his feet, a plain glide lands running, speed crashes', () => {
  const soft = fly(approach(), flare)
  assert.equal(soft.mode, 'landed')
  assert.equal(soft.reason, 'Smooth landing')
  assert.ok(soft.landing.soft && soft.landing.sink < 3 && soft.landing.speed < 12)
  const plain = fly(approach(), () => ({}))
  assert.equal(plain.reason, 'Safe landing')
  assert.ok(!plain.landing.soft)
  assert.equal(fly(approach({ height: 90 }), () => ({ forward: 1 })).mode, 'crashed')
  assert.equal(fly(approach(), () => ({ turn: 1 })).mode, 'crashed')
  // Level but far too quick to run off.
  const skim = approach({ height: 0.2 })
  Object.assign(skim.f, { speed: 26, vy: -1 })
  fly(skim, () => ({}))
  assert.deepEqual([skim.mode, skim.reason], ['crashed', 'Too fast'])
})

test('landing down a slope is judged by how hard he meets it', () => {
  const down = (x, z) => 500 + z * 0.35,
    up = (x, z) => 500 - z * 0.35
  assert.equal(fly(approach({ ground: down }), () => ({})).mode, 'landed')
  assert.ok(fly(approach({ ground: down }), () => ({})).landing.sink < 2)
  assert.equal(fly(approach({ ground: up }), () => ({})).mode, 'crashed')
})

test('he runs it off, packs the parachute, then walks on, and the stick hurries him', () => {
  const pack = (input) => {
    const r = fly(approach(), flare),
      from = r.z
    let last = r.speed
    const run = wait(r, 6, {}, (r) => {
      assert.ok(r.speed <= last + 1e-9)
      last = r.speed
      return r.speed === 0
    })
    assert.ok(run > 0.8 && run < 3 && from - r.z > 3 && from - r.z < 14)
    const time = wait(r, 20, input, (r) => r.mode === 'walk')
    assert.equal(r.mode, 'walk')
    assert.ok(r.exploring && !r.f && !r.touch && Math.abs(r.y - 13.96) < 1e-6)
    return [r, time]
  }
  const [r, slow] = pack({}),
    [, quick] = pack({ forward: 1 })
  assert.ok(slow > 5 && slow < 9 && quick < slow * 0.65)
  wait(r, 1, { forward: 1 })
  assert.ok(r.speed > 3 && r.action() && r.mode === 'air', 'he can walk and jump again')
})

test('the rings pay more towards the middle, and the paint uses the same table', () => {
  assert.ok(rings.length >= 6)
  rings.forEach(([r, points], i) => {
    if (i) assert.ok(r > rings[i - 1][0] && points < rings[i - 1][1])
    const hit = score(field.x + (r - 0.01) * 0.6, field.z - (r - 0.01) * 0.8)
    assert.deepEqual([hit.points, hit.ring], [points, i])
    assert.ok(targetGLSL.includes((r - 0.16).toFixed(2)))
  })
  assert.equal(score(field.x + rings.at(-1)[0] + 0.1, field.z).points, 0)
})

test('touching down on the target ends the flight once the parachute is packed', () => {
  const r = fly(approach({ x: field.x, z: field.z + 112 }), flare)
  assert.equal(r.mode, 'landed')
  assert.ok(r.landing.points > 0 && ['On target', 'Bullseye'].includes(r.reason))
  wait(r, 4)
  assert.equal(r.over, false, 'not before he has packed')
  wait(r, 8)
  assert.ok(r.over && r.mode === 'landed' && r.touch.stow === 1)
  const { points } = r.landing
  assert.ok(r.explore() && !r.over)
  wait(r, 12)
  assert.equal(r.mode, 'walk')
  assert.equal(r.landing.points, points)
})

test('forward goes where the camera looks, and the view stays put while he turns', () => {
  const r = new Run({ height: () => 13 }),
    look = new Orbit()
  Object.assign(r, { x: 0, z: 0, yaw: 0, rig: 0, y: 13.96, exploring: true })
  look.drag(2, 0.4)
  for (let i = 0; i < 60; i++) look.update(1 / 60, true)
  const seen = r.rig + look.yaw
  let worst = 0
  for (let i = 0; i < 240; i++) {
    r.rig += look.release()
    r.step(dt, { forward: 1, analog: true })
    if (i % 2) look.update(1 / 60, false, true)
    worst = Math.max(worst, Math.abs(r.rig + look.yaw - seen))
  }
  assert.ok(Math.abs(r.yaw - seen) < 0.01 && worst < 0.01, 'the camera drifted by ' + worst)
  assert.ok(Math.abs(look.pitch) < 0.1, 'and it levels out again')
})
