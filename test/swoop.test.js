import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { launch, stepFlight, bodyPitch, bodyRoll, stuntReady } from '../src/flight.js'
import { Run } from '../src/run.js'
import { FlightTape, frameReplay } from '../src/replay.js'

const dt = 1 / 120
const speed = (f) => Math.hypot(f.speed, f.vy)
function fly(f, seconds, input = {}, check = () => {}) {
  let y = 0,
    bottom = 0,
    gain = 0
  for (let n = 0; n < Math.round(seconds / dt); n++) {
    const before = speed(f) ** 2 / 2
    stepFlight(f, dt, input)
    y += f.vy * dt
    bottom = Math.min(y, bottom)
    gain = Math.max(gain, y - bottom)
    assert.ok(speed(f) ** 2 / 2 + 9.81 * f.vy * dt < before, 'a control input created energy')
    check(f, n)
  }
  return gain
}
function level(deploy = false) {
  const f = launch()
  fly(f, 14)
  if (deploy) fly(f, 7, { deploy: true })
  return f
}
test('partial tuck is progressive and a four second dive buys a sustained climbing turn', () => {
  const f = level(),
    half = { ...f }
  fly(half, 4, { pitch: -0.5 })
  fly(f, 4, { pitch: -1 }, ({ tuck }, n) => {
    if (n === 12) assert.ok(tuck > 0 && tuck < 0.5)
  })
  assert.ok(f.tuck > 0.99 && Math.abs(half.tuck - 0.5) < 0.001)
  assert.ok(speed(f) > 81 && speed(f) > speed(half) + 3)
  const l = { ...f },
    r = { ...f }
  const gain = fly(f, 7, { pitch: 1 })
  assert.ok(gain > 84 && gain < 110 && f.vy < 0 && f.tuck < 0.001)
  const left = fly(l, 4, { pitch: 1, turn: -1 })
  const right = fly(r, 4, { pitch: 1, turn: 1 })
  assert.ok(right > 44 && left === right && r.vy > 9 && r.yaw > 1.6 && r.yaw === -l.yaw)
  fly(l, 25, { pitch: 1 })
  assert.ok(l.vy < -5)
})
test('a diagonal stick pull can bank and climb at the same time', () => {
  for (const parachute of [false, true]) {
    const f = level(parachute)
    fly(f, 3, { pitch: -1 })
    const gain = fly(f, 4, { pitch: Math.SQRT1_2, turn: Math.SQRT1_2 })
    assert.ok(f.yaw > (parachute ? 1.4 : 0.8) && gain > (parachute ? 8 : 23))
  }
})
test('canopy swoop height is paid for by the dive, and the climb runs out', () => {
  const f = level(true),
    r = { ...f },
    l = { ...f }
  const normal = fly(r, 2, { pitch: 1 })
  // The whole wing tips over and points him at the ground.
  fly(f, 5, { pitch: -1 })
  assert.ok(speed(f) > 38 && Math.atan2(f.vy, f.speed) < -1.2 && bodyPitch(f) < -0.7)
  const skim = { ...f }
  const gain = fly(f, 5, { pitch: 1 })
  assert.ok(normal < 1 && gain > 36 && gain < 46 && f.vy < -2)
  // A gentle pull spends the same speed on distance instead.
  fly(skim, 2.2, { pitch: 0.4 })
  assert.ok(skim.speed > 18 && skim.vy > -3 && skim.vy < 3)
  const right = { ...l }
  fly(l, 2, { turn: -1 })
  fly(right, 2, { turn: 1 })
  assert.ok(right.yaw > 1.4 && right.yaw === -l.yaw && l.bank === -right.bank)
})
test('pumping pitch through deployment and repeated banks never adds energy', () => {
  const f = level()
  for (let i = 0; i < 48; i++) {
    fly(f, 0.8, { pitch: i % 2 ? 1 : -1, turn: Math.sin(i), deploy: i === 23, stunt: i % 5 === 3 })
  }
  assert.equal(f.chute, 1)
})
test('a modifier held through deployment cannot force an unintended canopy flip', () => {
  const f = level()
  const chord = { pitch: -1, stunt: true }
  fly(f, 1.3, chord)
  fly(f, 4, { ...chord, deploy: true })
  assert.equal(f.stunt, '')
  assert.ok(Math.abs(Math.cos(f.loop) - 1) < 1e-9 && f.tumble === 0)
  fly(f, 0.02)
  fly(f, 0.04, chord)
  assert.equal(f.stunt, 'frontflip')
})
for (const [name, axis, sign] of [
  ['backflip', 'loop', 1],
  ['frontflip', 'loop', -1],
  ['roll', 'roll', 1],
  ['roll', 'roll', -1],
]) {
  test(
    'canopy ' + name + ' ' + sign + ' sweeps a full turn, settles, and records the inverted crossing',
    () => {
      const f = level(true)
      const tape = new FlightTape()
      const r = { x: 0, y: 1800, z: 0, f, walk: 0, cycle: 0 }
      const input = { stunt: true, [axis === 'loop' ? 'pitch' : 'turn']: sign }
      const camera = new PerspectiveCamera()
      const p = new Vector3()
      let last = 0,
        cross,
        rate = 0
      const record = () => {
        r.y += f.vy * dt
        r.z -= f.speed * dt
        r.speed = speed(f)
        tape.record(r)
        const a = sign * f[axis]
        if (!cross && a >= Math.PI) cross = f.time
        assert.ok(a >= last && a - last < 0.06 && Math.abs(rate - f.stuntRate) < 0.16)
        last = a
        rate = f.stuntRate
      }
      fly(f, 0.3, input, record)
      fly(f, 3, {}, record)
      assert.ok(cross && f.stunt === '' && f.stuntRate === 0 && Math.abs(last - Math.PI * 2) < 1e-9 && !f.inverted)
      const sample = tape.sample(cross)
      assert.ok(Math.cos(sample[axis]) < -0.99)
      const pilot = {
        root: {
          position: new Vector3(),
          rotation: {
            set(p, y, r) {
              this.x = p
              this.z = r
            },
          },
        },
        update(params) {
          this.params = params
        },
      }
      tape.show(pilot, sample)
      assert.equal(pilot.params.loop, sample.loop)
      assert.equal(pilot.root.rotation.x, bodyPitch(sample))
      assert.equal(pilot.root.rotation.z, -bodyRoll(sample))
      for (const aspect of [0.46, 1.8]) {
        camera.aspect = aspect
        frameReplay(camera, sample, 0, 0, 0, () => 0)
        for (const y of [sample.y + 0.95, sample.y - 6.2]) {
          p.set(sample.x, y, sample.z).project(camera)
          assert.ok(Math.abs(p.y) < 0.94 && Math.abs(p.x) < 0.94)
        }
      }
      fly(f, 0.08)
      fly(f, 0.1, input)
      assert.equal(f.stunt, name)
    },
  )
}
test('canopy can catch the ground or an outcrop before the pilot does', () => {
  const r = new Run({ height: () => 0 })
  r.f = level(true)
  r.y = 5
  assert.equal(r.canopyStrike(), false)
  r.f.loop = Math.PI
  assert.equal(r.canopyStrike(), true)
  r.y = 90
  r.f.loop = 0
  r.blocked = (_, y) => y > 95
  assert.equal(r.canopyStrike(), true)
})
test('replay samples the same tuck as live flight and passes canopy spin to the impact rig', () => {
  const r = new Run({ height: () => 0 })
  r.mode = 'air'
  r.y = 900
  r.f = level()
  const tape = new FlightTape()
  for (let i = 0; i < 165; i++) {
    r.step(dt, { forward: 1 })
    tape.record(r, true)
  }
  const frame = tape.sample(r.f.time)
  assert.equal(frame.tuck, r.f.tuck)
  assert.ok(frame.tuck > 0.99)
  assert.ok(r.action())
  for (let i = 0; i < 480; i++) r.step(dt)
  for (let i = 0; i < 94; i++) r.step(dt, { stunt: true, forward: -1 })
  r.blocked = () => true
  r.step(dt)
  assert.equal(r.mode, 'crashed')
  // The roll of the trick, plus the wing following its own path.
  assert.ok(r.pitchRate > 3.4 && Math.abs(r.pitchRate - r.f.stuntRate) < 0.7)
})

test('the result counts height regained in one continuous pull, excluding the launch and separate climbs', () => {
  const r = new Run({ height: () => 0 })
  r.mode = 'air'
  r.y = 2300
  r.f = launch()
  const move = (s, forward = 0) => {
    for (let i = 0; i < 120 * s; i++) r.step(dt, { forward })
  }
  move(14)
  assert.equal(r.bestClimb, 0)
  move(4, 1)
  move(7, -1)
  assert.ok(r.bestClimb > 85 && r.bestClimb < 100)
  const best = r.bestClimb
  move(1, 1)
  move(3, -1)
  assert.equal(r.bestClimb, best)
  r.reset()
  assert.equal(r.bestClimb, 0)
})

test('stunt prompt and inputs enable only after inflation and disappear at the deploy command', () => {
  assert.equal(stuntReady(null), false)
  const f = launch()
  fly(f, 0.9)
  assert.equal(stuntReady(f), false)
  fly(f, 1)
  assert.equal(stuntReady(f), true)
  fly(f, 1.79, { deploy: true }, () => assert.equal(stuntReady(f), false))
  fly(f, 0.02)
  assert.equal(stuntReady(f), true)
  fly(f, dt, { stunt: true, pitch: 1 })
  assert.equal(f.stunt, 'backflip')
})
