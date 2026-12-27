import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { read, places, world } from './mountain.js'
import { unpack } from '../src/riders.js'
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
