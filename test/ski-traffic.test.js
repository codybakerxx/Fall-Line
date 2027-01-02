import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { read, places, world } from './mountain.js'
import * as T from 'three'
import { fitRider } from '../src/slopes.js'
import { unpack, follow } from '../src/riders.js'
import { planPark } from '../src/park.js'
import { outfit, pose, tailor } from '../src/ski-suits.js'
import { planCrew, treatment, traffic, rebound, schedule } from '../src/ski-traffic.js'

const park = planPark(places, world.base)
const crew = unpack(gunzipSync(await read('riders.bin')), JSON.parse(new TextDecoder().decode(await read('riders.json'))), park)
function mountain(low = true) {
  return traffic(planCrew(crew, low), crew, park, treatment(places))
}

test('each rider has an outfit, independent clothing and articulated ski or board gear', () => {
  const hill = mountain(false)
  const coats = new Set(), poses = new Float32Array(320)
  for (const p of hill.all) {
    p.suit = outfit(p)
    coats.add(JSON.stringify(p.suit.colors))
    for (const time of [0, 0.4, 8.6, 33]) {
      const state = hill.sample(p, time, {}, true)
      pose(poses, 0, p, state, state.roll, time)
      assert.ok(poses.every(Number.isFinite))
      const poles = p.kind === 'ski' && (!p.role || p.role === 'lookout')
      assert.equal(poses[8 * 16 + 15] > 0, poles)
      assert.equal(poses[14 * 16 + 15] > 0, poles)
      assert.equal(poses[4 * 16 + 15], 1)
    }
  }
  assert.equal(coats.size, hill.all.length)
  for (const detail of [true, false]) {
    const b = tailor(detail)
    assert.ok(b.c.every((x, k) => k % 3 === 2 || (Number.isInteger(x) && x >= 0 && x < (k % 3 ? 13 : 16))))
    assert.ok(b.p.every(Number.isFinite) && b.n.every(Number.isFinite))
    assert.ok(b.p.length / 3 < (detail ? 12000 : 3000))
  }
})

test('a sliding stop eases to a standstill, then restarts without jumping back to the original clock', () => {
  const hill = mountain()
  const stops = hill.all.filter(p => p.stop)
  assert.ok(stops.length > 10)
  for (const p of stops) {
    assert.ok(!p.l.course)
    const hold = p.stop - p.lag + 1.2
    const state = t => hill.sample(p, t, {}, true)
    const at = state(hold), later = state(hold + p.wait - 0.01)
    assert.equal(at.speed, 0)
    assert.equal(at.x, later.x)
    assert.equal(at.z, later.z)
    assert.ok(state(hold + p.wait + 2.5).speed > 0)
    let last = schedule(p, hold - 3, {})
    for (let i = 1; i < 1200; i++) {
      const now = schedule(p, hold - 3 + i * 0.01, {})
      assert.ok(now >= last - 1e-8 && now < last + 0.01001)
      last = now
    }
  }
  assert.ok(hill.all.some(p => p.patrol && !p.role))
  for (const { crew } of treatment(places)) {
    assert.equal(crew.filter(p => p.role === 'patient').length, 1)
    assert.equal(crew.filter(p => p.role !== 'patient').length, 2)
  }
})

test('an elastic impact transfers momentum along the slope and preserves tangent speed and energy', () => {
  const player = { vx: 5, vy: -12, vz: -16, nx: 0, ny: 0.8, nz: -0.6 }
  const other = { mass: 68, vx: -3, vy: 3, vz: 4 }
  const energy = (a, b) => 80 * (a.vx ** 2 + a.vy ** 2 + a.vz ** 2) + b.mass * (b.vx ** 2 + b.vy ** 2 + b.vz ** 2)
  const initial = energy(player, other)
  const out = { ...rebound(player, other, 0, -1), mass: other.mass }
  assert.equal(player.vx, 5)
  assert.equal(out.vx, -3)
  assert.ok(Math.abs(energy(player, out) - initial) < 1e-8)
  assert.ok(Math.abs(80 * player.vz + out.mass * out.vz - (-80 * 16 + other.mass * 4)) < 1e-8)
  assert.equal(rebound(player, out, 0, -1), null)
})

test('park lines are clear of cross traffic and each separate starting option is reserved', () => {
  const hill = mountain(false)
  const active = () => hill.all.filter(hill.enabled)
  assert.ok(active().some(p => crew.crossings.has(p.l)))
  for (const [start, course] of [['pipe', 'pipe'], ['bigair', 'pipe'], ['rails', 'rails'], ['pro', 'rails'], ['jumps', 'jumps'], ['cliff', 'cliff']]) {
    hill.reserve(start)
    assert.ok(active().every(p => !crew.crossings.has(p.l) && p.l?.course !== course))
    assert.ok(active().some(p => p.l?.course))
  }
  hill.reserve()
  assert.equal(active().length, hill.all.length)
})

test('a collision sends the other person sliding, knocks down hard hits and honours no-fall mode', () => {
  for (const safe of [true, false]) {
    const hill = mountain(), time = 9
    const p = hill.all[0], stop = hill.sample(p, time, {}, true)
    const run = {
      x: stop.x, z: stop.z + 0.5, sole: { y: stop.y },
      b: { vx: 0, vy: 0, vz: -16, nx: 0, ny: 1, nz: 0 },
      ride: { safe }, wipeOut(reason) { this.reason = reason },
    }
    const from = [run.x, stop.y + 0.96, stop.z + 0.7]
    for (const skip of ['rail', 'air']) {
      run.b[skip] = 1
      assert.equal(hill.bump(from, run, time), undefined)
      run.b[skip] = 0
    }
    const hit = hill.bump(from, run, time)
    assert.equal(hit.speed, 16)
    assert.equal(run.reason, safe ? undefined : 'Hit a skier')
    assert.ok(hit.vz < -16 && run.b.vz > -16)
    const after = hill.sample(p, time + 0.75, {}, true)
    assert.ok(after.z < stop.z - 3 && after.drop > 0.98)
    assert.equal(hill.bump(from, run, time + 0.01), undefined)
    let prev = after
    for (let i = 46; i <= 510; i++) {
      const at = hill.sample(p, time + i / 60, {}, true)
      assert.ok(Math.hypot(at.z - prev.z, at.x - prev.x) < 0.5)
      prev = at
    }
    assert.equal(prev.drop, 0)
    assert.ok(prev.speed > 1)
    hill.reserve('rails')
    assert.ok(hill.list(time).every(p => p.course !== 'rails'))
    assert.equal(hill.sample(p, time + 0.75, {}, true).drop, 0)
  }
})

// A known 10 m/s approach makes it possible to check velocity against
// position independently of the visitor pose and a real mountain's slope.
function approach(kind = 'ski') {
  const l = { n: 300, from: 0, kind }
  const data = new Float32Array(l.n * 7)
  for (let i = 0; i < l.n; i++) data.set([0, 0, -i, 0, 0, 0, 0.35], i * 7)
  const p = { l, kind, T: 30, lag: 0, seed: 2, delay: 0, mass: 72 }
  const hill = traffic([p], { data, rate: 10 }, { top: () => 0 }, [])
  const run = { x: 0, z: -24, sole: { y: 0 }, ride: { safe: false },
    b: { vx: 0, vy: 0, vz: 0, nx: 0, ny: 1, nz: 0 }, wipeOut(reason) { this.reason = reason } }
  const tick = t => hill.bump([run.x - run.b.vx / 120, 0, run.z - run.b.vz / 120], run, t)
  return { run, hill, l, data, tick, at: t => hill.sample(p, t, {}, true) }
}

test('visitors see a stationary player, wait on their edges and ease back into the same track', () => {
  for (const kind of ['ski', 'board']) {
    const { run, hill, tick, at } = approach(kind)
    const before = at(0.9)
    let previous = before
    for (let i = 0; i < 1200; i++) {
      const t = 1 + i / 120
      if (i === 720) run.x = 5
      assert.equal(tick(t), undefined)
      const v = at(t)
      assert.equal(v.x, 0)
      assert.ok(v.speed >= 0 && v.speed <= 10.0001)
      if (i) {
        const speed = (previous.z - v.z) * 120
        assert.ok(Math.abs(speed - v.speed) < 0.06)
        assert.ok(Math.abs(previous.yaw - v.yaw) < 0.02)
      }
      if (t > 2.5 && t < 7) {
        assert.equal(v.speed, 0)
        assert.ok(v.z > run.z + 2 && v.z < -14)
      }
      previous = v
    }
    assert.deepEqual(at(0.9), before)
    assert.ok(previous.speed > 9.99 && previous.z < run.z)
    assert.deepEqual(at(5), at(3))
    hill.reserve()
    assert.equal(at(5).z, -50)
  }
})

test('a slower lead rider sets the pace until turning off the line', () => {
  const { run, tick, at } = approach()
  run.b.vz = -5
  for (let i = 0; i < 1200; i++) {
    const t = i / 120
    run.z = -14 - t * 5
    if (t >= 7) run.x = 4
    assert.equal(tick(t), undefined)
    if (t >= 4 && t < 7) {
      assert.ok(Math.abs(at(t).speed - 5) < 0.01)
      assert.ok(at(t).z - run.z > 2)
    }
  }
  assert.ok(at(9.99).speed > 9.99)
})

test('a crossing rider draws a speed check, while passing and separated lines stay independent', () => {
  const moving = approach()
  moving.run.x = 7
  moving.run.b.vx = -5
  moving.tick(1)
  assert.ok(moving.at(2.5).speed > 1 && moving.at(2.5).speed < 7)
  assert.ok(moving.at(6).speed > 9.99)
  for (const setup of [
    ({ run }) => { run.x = 2.5 },
    ({ run }) => { run.z = -4; run.b.vz = -18 },
    ({ run }) => { run.sole.y = 4 },
    ({ run }) => { run.b.rail = true },
    ({ run }) => { run.b.air = 0.1 },
    ({ l }) => { l.course = 'jumps' },
    ({ data }) => { data[18 * 7 + 6] = 0 },
  ]) {
    const scene = approach()
    setup(scene)
    scene.tick(1)
    assert.equal(scene.at(2.5).z, -25)
    assert.equal(scene.at(2.5).brake, 0)
  }
})

test('a late cut-in can still knock a braking skier down without freezing the recovery', () => {
  const { run, tick, at } = approach()
  tick(1)
  const v = at(1.5)
  assert.ok(v.brake > 0)
  run.z = v.z - 0.5
  run.b.vz = 9
  assert.ok(tick(1.5).speed > 10)
  assert.equal(run.reason, 'Hit a skier')
  const bounced = at(1.5)
  assert.equal(bounced.z, v.z)
  assert.equal(bounced.yaw, v.yaw)
  assert.ok(bounced.speed > v.speed && at(1.56).z > v.z)
  assert.ok(at(2.5).drop > 0.99)
  assert.equal(at(9).brake, 0)
  assert.ok(at(9).speed > 9.99)
})

test('the inside ski leads each turn while both boots keep their own loaded edge on the snow', () => {
  const p = { kind: 'ski', seed: 0 }
  p.suit = outfit(p)
  const data = new Float32Array(320)
  const snow = (x, z) => .16 * x + .33 * z
  for (const turn of [-1,1]) {
    const state = { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, roll: .41 * turn, balance: .66 * turn,
      turn, deep: .45, speed: 13, brake: 0, drop: 0, stagger: 0 }
    const edge = fitRider(state, true, 4, snow, false)
    const { pitch, carve, lead } = state
    assert.ok(turn * carve > .3 && turn * lead > .02)
    pose(data, 0, p, state, edge, 0)
    const transform = new T.Euler(pitch, Math.PI, edge, 'YXZ')
    for (const e of [-1,1]) {
      const ski = new T.Vector3(e * .155, 0, -e * lead)
      const at = (x, y) => new T.Vector3(x, y, 0).applyAxisAngle(new T.Vector3(0, 0, 1), carve)
        .add(ski).applyEuler(transform)
      const ankle = new T.Vector3().fromArray(data, (e < 0 ? 4 : 10) * 16 + 12)
      assert.ok(ankle.distanceTo(at(0, .168)) < .0001)
      const contact = at(-turn * .055, 0)
      assert.ok(Math.abs(state.y + contact.y - snow(contact.x, contact.z)) < .01)
    }
  }
})

test('recorded motion carries velocity through frame boundaries and wraps headings the short way', () => {
  const data = new Float32Array(28)
  const l = { n: 4, from: 0 }
  for (let i = 0; i < 4; i++) data.set([i*i,0,-i,i < 2 ? 3 + .1*i : -3.1 + .1*(i-2),0,0,.4], 7*i)
  const at = t => follow({ data, rate: 10 }, l, t)
  const h = 1e-5, before = at(.1 - h), on = at(.1), after = at(.1 + h)
  assert.ok(Math.abs(before.x - 2 * on.x + after.x) / h < .01)
  assert.ok(Math.abs(at(.15).yaw) > 3.1)
})
