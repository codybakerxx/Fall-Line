import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { fresh, Ride, railSweep, snowOf } from '../src/board.js'
import { Pad } from '../src/view.js'
import { poise, posture } from '../src/kit.js'
import { bufferTurn, snowStick } from '../src/snowtouch.js'
import { planPark } from '../src/park.js'
import { touchWall } from '../src/walls.js'
import { places, world } from './mountain.js'

const dt = 1 / 120
const rad = degrees => degrees * Math.PI / 180
const stick = (degrees, level = 1) => ({ x: level * Math.sin(rad(degrees)), y: level * Math.cos(rad(degrees)) })
const flat = { ground: () => 0, powder: () => 0, blocked: () => false }

function rail(gear, interval = dt, spin = 0) {
  const bar = { long: 80 }
  const park = {
    rail: () => ({ r: bar, s: 0, up: 0 }),
    on: (_, s) => ({ x: 0, y: 0.6, z: -s, dx: 0, dy: 0, dz: -1 }),
  }
  const ride = new Ride({ ...flat, park }), b = fresh(0, gear)
  const r = { x: 0, y: 0.6, z: 0, yaw: 0, b }
  Object.assign(b, { vz: -12, analog: true, spinning: spin })
  assert.ok(ride.catch(r, spin !== 0))
  return { b, r, step(input, n = 1) {
    for (let i = 0; i < n; i++) {
      const angle = r.yaw
      assert.equal(ride.step(r, interval, input), '')
      assert.ok(Math.abs(r.yaw - angle) <= 5 * interval + 1e-9)
    }
  } }
}

test('rail pivots build speed smoothly, with a ceiling even for instantaneous stick circles and fast entries', () => {
  for (const gear of ['board', 'ski']) for (const side of [-1, 1]) for (const hz of [30, 60, 120]) {
    const interval = 1 / hz
    const entry = rail(gear, interval, side * 10)
    assert.equal(entry.b.pivot * side, 5)
    entry.step({}, hz / 2)
    assert.ok(Math.abs(entry.b.pivot) < .01)

    const { b, step } = rail(gear, interval)
    for (const x of [side, -side]) {
      step({ x }, hz / 10)
      assert.ok(Math.abs(b.pivot) < 3, 'snapped straight to full rate')
      step({ x }, hz / 2)
      assert.ok(Math.abs(b.pivot * x - 4) < .02)
    }
    step({}, hz)
    const start = b.turn
    for (let i = 0; i <= 8; i++) {
      const { x, y } = stick(side * i * 45)
      railSweep(b, x, y)
    }
    railSweep(b, 0, 0)
    step({})
    assert.ok(b.pivot * side > 0 && b.pivot * side < 4)
    step({}, hz - 1)
    assert.ok((b.turn - start) * side > rad(270) && (b.turn - start) * side < rad(285))
    assert.ok(b.railSpin < 360)
    step({}, hz)
    assert.ok(Math.abs(b.turn - start - side * rad(360)) < .01)
    assert.equal(b.railSpin, 360)
  }
})

test('one diagonal grind never shows or scores an intermediate press', () => {
  for (const gear of ['board', 'ski']) for (const x of [-1, 1]) for (const y of [-1, 1]) {
    const { b, step } = rail(gear)
    const wanted = y > 0 ? 'Nose slide' : 'Tail slide'
    for (let i = 0; i < 80; i++) {
      step({ grind: [x, y] })
      assert.ok(b.grind === '50-50' || b.grind === wanted)
    }
    assert.deepEqual(b.moves, [wanted])
    step({}, 70)
    assert.ok(Math.abs(b.press) < .01)
    assert.equal(b.grind, wanted)
    assert.deepEqual(b.moves, [wanted], 'releasing a diagonal is not a new slide')
    step({ grind: [x, 0] }, 60)
    const across = gear === 'ski' ? (x > 0 ? 'Right slide' : 'Left slide') : (x > 0 ? 'Boardslide' : 'Lipslide')
    assert.deepEqual(b.moves, [wanted, across], 'deliberately moving sideways still chains')
  }
})

test('a thumb can stop a pivot at any angle, including halfway through another lap', () => {
  for (const degrees of [37, -58, 141, -245, 396]) {
    const { b, step } = rail('board')
    for (let i = 0; i <= 90; i++) step(stick(-56 + degrees * i / 90))
    // A quick full circle has to finish at the rail's slower pivot rate.
    step({}, 125)
    assert.ok(Math.abs(b.turn - rad(degrees)) < 0.012, degrees + '° ended at ' + b.turn)
    assert.ok(Math.abs(b.pivot) < 0.04)
    for (let i = 0; i <= 6; i++) {
      const { x, y } = stick(92 - i * 7)
      railSweep(b, x, y)
    }
    railSweep(b, 0, 0)
    step({}, 75)
    assert.ok(Math.abs(b.turn - rad(degrees - 42)) < 0.012)
  }
})

test('a partial sideways hold gives a continuous slower pivot', () => {
  const ends = []
  for (const x of [0.42, 0.71, 1]) {
    const { b, step } = rail('ski')
    step({ x }, 36)
    for (let i = 0; i < 75; ++i) {
      const old = b.turn
      step({ x })
      assert.ok(b.turn > old)
    }
    step({}, 85)
    ends.push(b.turn)
  }
  assert.ok(ends[0] < ends[1] - 1 && ends[1] < ends[2] - 1)
})

test('grind direction moves the weight independently of the slide on either set of gear', () => {
  for (const gear of ['board', 'ski']) {
    const { b, r, step } = rail(gear)
    const q = new Quaternion(), at = new Vector3()
    for (const [x, y, name] of [[0, 1, 'Nose press'], [-1, 0, gear === 'board' ? 'Lipslide' : 'Left slide'],
      [-1, -1, 'Tail slide'], [1, 1, 'Nose slide'], [0, -1, 'Tail press'], [0, 0, '50-50']]) {
      step({ grind: [x, y] }, 110)
      assert.equal(b.grind, name)
      const run = { b, sole: r, yaw: r.yaw }
      poise(run, q, at)
      const pose = posture(run)
      assert.ok(Math.abs(pose.press - y) < 0.02)
      assert.ok(Math.abs(pose.slideSide - x) < 0.02)
      assert.ok(Math.abs(b.turn - x * Math.PI / 2) < 0.05)
      assert.equal(b.railSpin, 0)
    }
  }
})

test('holding Grind leaves the steering thumb free to pivot, stop between angles and reverse', () => {
  for (const gear of ['board', 'ski']) for (const [side, press] of [[0, 0], [0, -1], [-1, 0], [1, 1]]) {
    const { b, step } = rail(gear)
    b.grindInput = [side, press]
    step({}, 80)
    const start = b.aim
    step({ x: .66 }, 110)
    assert.ok(b.turn > start + 1.5)
    assert.ok(Math.abs(b.press - press) < .01)
    const target = b.aim
    assert.ok(Math.abs(Math.sin(target * 2)) > .4, 'angle snapped to a quarter-turn')
    step({}, 80)
    assert.ok(Math.abs(b.turn - target) < .01)
    step({ x: -1 }, 110)
    assert.ok(b.turn < start - .5)
    assert.ok(Math.abs(b.press - press) < .01)
    const reversed = b.aim
    b.grindInput = null
    step({}, 80)
    assert.ok(Math.abs(b.turn - reversed) < .01)
    assert.ok(Math.abs(b.press) < .01)
    b.grindInput = [side, press]
    step({}, 50)
    assert.ok(Math.abs(b.turn - reversed) < .01, 're-gripping changed the angle')
  }
})

test('a full sweep from a held nose slide scores equally either way and carries its pressure', () => {
  for (const gear of ['board', 'ski']) for (const dir of [-1, 1]) {
    const { b, step } = rail(gear)
    b.grindInput = [1, 1]
    step({}, 80)
    assert.equal(b.grind, 'Nose slide')
    for (let i = 0; i <= 8; i++) {
      const { x, y } = stick(140 + dir * 45 * i)
      railSweep(b, x, y)
      if (i === 4) step({ x, y }, 44)
      assert.ok(b.press > .98)
    }
    railSweep(b, 0, 0)
    step({}, 165)
    assert.ok(Math.abs(b.turn - rad(90 + dir * 360)) < .01)
    assert.equal(b.railSpin, 360)
    assert.equal(b.grind, 'Nose slide')
    b.grindInput = [0, -1]
    step({}, 80)
    assert.ok(Math.abs(b.turn - rad(dir * 360)) < .01)
    assert.equal(b.grind, 'Tail press')
    assert.ok(b.press < -.98)
  }
})

function flight(gear, input, hz = 120, lift = 11) {
  const b = fresh(0, gear), ride = new Ride(flat)
  const sole = { x: 0, y: 0, z: 0, yaw: 0, b }
  Object.assign(b, { vz: -16, vy: lift, analog: true })
  ride.leave(sole, 0, false)
  const frames = [], last = new Quaternion(), q = new Quaternion(), at = new Vector3()
  for (let i = 0; i < hz * 4; i++) {
    const event = ride.step(sole, 1 / hz, input(b, i))
    poise({ b, ride, sole, height: sole.y }, q, at)
    const up = new Vector3(0, 1, 0).applyQuaternion(q)
    frames.push({ spin: b.spin, flip: b.flip, tilt: b.axisTilt, bank: Math.acos(Math.min(1, up.y)), delta: q.angleTo(last) })
    last.copy(q)
    if (event) {
      assert.equal(event, 'land')
      return { b, frames, name: b.parts.at(-1)?.name }
    }
  }
  assert.fail('missed landing')
}

test('shallow, medium and full thumb pressure vary both rates on the same takeoff', () => {
  for (const gear of ['board', 'ski']) for (const [key, angle] of [['flip', 0], ['spin', 90]]) {
    const rates = [0.26, 0.52, 1].map(force => {
      const { frames } = flight(gear, b => b.air < 0.95 ? stick(angle, force) : {})
      return Math.abs(frames[84][key])
    })
    assert.ok(rates[0] > 0.3 && rates[1] > rates[0] * 1.2 && rates[2] > rates[1] * 1.25, key + ': ' + rates)
  }
})

test('a rider can ease off, accelerate or tip the rotation axis after leaving the lip', () => {
  for (const gear of ['board', 'ski']) {
    const move = (from, to, angle = 0) => flight(gear, b => {
      const t = Math.min(1, Math.max(0, (b.air - 0.26) / 0.3))
      return b.air < 0.8 ? stick(angle * t, from + t * (to - from)) : {}
    })
    const slow = move(0.36, 0.36), fast = move(1, 1)
    const easing = move(1, 0.36), speeding = move(0.36, 1)
    const progress = run => Math.abs(run.frames[119].flip)
    assert.ok(progress(slow) + rad(45) < progress(speeding))
    assert.ok(progress(easing) + rad(20) < progress(fast))
    for (const side of [-1, 1]) {
      const { b, frames, name } = move(0.68, 0.95, side * 32)
      assert.ok(frames[29].tilt > rad(89) && frames[89].tilt < rad(60))
      assert.ok(Math.abs(b.flipTilt - side * rad(32)) < rad(1))
      assert.ok(Math.max(...frames.map(f => f.delta)) < rad(7))
      assert.equal(name, 'Cork 540')
    }
  }
})

test('diagonals survive light thumb pressure, including through the edge of the stick', () => {
  assert.deepEqual(snowStick(0.03, -0.05), [0, 0])
  for (const force of [0.25, 0.3, 0.47, 0.71, 1, 1.25]) {
    for (let angle = -180; angle <= 180; angle += 2) {
      const s = stick(angle, force)
      const [x, y] = snowStick(s.x, s.y)
      assert.ok(Math.abs(Math.hypot(x, y) - (Math.min(1, force) - .07) / .93) < 1e-8)
      assert.ok(Math.abs(Math.atan2(x, y) - rad(angle)) < 1e-8)
    }
  }
})

test('a light diagonal finishes its half turn without a last-second burst of twist', () => {
  for (const gear of ['board', 'ski']) for (const angle of [-25, -22, -20, 20, 22, 25]) {
    const at = stick(angle, .30)
    const [x,y] = snowStick(at.x, at.y)
    const { b, frames } = flight(gear, b => b.air < 1.48 ? { x, y } : {})
    assert.ok(Math.abs(b.spin - Math.sign(angle) * Math.PI) < 0.15)
    assert.ok(Math.min(...frames.map(f => f.flip)) < -6)
    const peak = Math.max(...frames.slice(1, -1).map((f, i) => Math.abs(f.spin - frames[i].spin) * 120))
    assert.ok(peak < rad(145), 'peak spin speed ' + peak)
  }
})

test('20–25 degree nudges, including a flick between frames, pitch and turn together', () => {
  for (const gear of ['board', 'ski']) for (const hz of [60, 120]) for (const angle of [-25, -20, 20, 25]) {
    const input = stick(angle)
    const { frames, b } = flight(gear, (b, i) => {
      if (angle < 0 && i < hz * 0.12) return input
      if (angle > 0 && !i) {
        bufferTurn(b, input.x, input.y)
        bufferTurn(b, 0, 0)
      }
      return { grab: b.air > 0.16 && b.air < 1.1, reach: [0, 1] }
    }, hz)
    assert.ok(Math.min(...frames.map(f => f.flip)) < -6)
    assert.ok(Math.abs(b.spin - Math.sign(angle) * Math.PI) < 0.15)
    assert.ok(Math.max(...frames.map(f => f.delta)) < 15 / hz)
    assert.ok(b.parts.at(-1).name.includes('Nose grab'))
  }
})

test('the rendered rotation axis ranges from flat spins through corks to straight flips', () => {
  const tilts = [90, 67, 50, 36, 22, 0].map(angle => {
    const { frames, name } = flight('board', b => b.air < 1.48 ? stick(angle, 0.75) : {})
    if (angle === 50 || angle === 36) assert.match(name, /Cork/)
    const tip = Math.max(...frames.map(f => f.bank))
    assert.ok(Math.abs(tip - 2 * rad(90 - angle)) < 0.12, angle + '° ' + tip)
    return tip
  })
  assert.ok(tilts.slice(1).every((t, i) => t > tilts[i]))
})

test('the assisted line links alternating walls through the whole pipe while tricks are controlled in the air', () => {
  const park = planPark(places, world.base), p = park.superpipe
  const ride = new Ride({ ground: park.top, park, powder: snowOf(places, world), blocked: touchWall(world) })
  for (const gear of ['board', 'ski']) {
    const b = fresh(0, gear), x = p.x, z = p.z + 36
    const sole = { x, y: park.top(x, z), z, yaw: p.yaw, b }
    ride.normal(b, x, z)
    Object.assign(b, { pipeAssist: true, analog: true, vz: -4.5 })
    b.vy = -b.nz * b.vz / b.ny
    const last = new Quaternion(), q = new Quaternion(), at = new Vector3()
    const walls = []
    let prev = 0
    for (let i = 0; i < 55 * 120 && p.z - sole.z < p.to + 5; i++) {
      const before = sole.z
      const event = ride.step(sole, dt, b.air && b.air < 0.4 ? stick(gear === 'board' ? 22 : -55, 0.72) : {})
      assert.ok(sole.z < before, 'reversed down-pipe direction')
      assert.ok(Math.abs(sole.x - p.x) < p.rim)
      poise({ b, sole, ride, height: sole.y - park.top(sole.x, sole.z) }, q, at)
      if (i) assert.ok(q.angleTo(last) < 0.16, 'pose jumped at ' + b.time)
      last.copy(q)
      if (event === 'land') {
        const side = Math.sign(sole.x - p.x)
        assert.notEqual(walls.at(-1), side)
        if (prev) assert.ok(b.time - prev > 2.8 && b.time - prev < 4.8)
        prev = b.time
        walls.push(side)
      } else assert.ok(!event || event === 'air', event)
    }
    assert.ok(p.z - sole.z >= p.to + 5)
    assert.ok(walls.length >= 9)
  }
})

test('crossing from a twisting flip to a tilted spin preserves rotation at full reach', () => {
  for (const gear of ['board', 'ski']) for (const side of [-1, 1]) {
    for (const angle of [46.7, 46.8]) {
      const { name, frames } = flight(gear, b => b.air > .025 && b.air < 1.57 ? stick(angle * side) : {}, 120, 9.81 * 1.2)
      assert.equal(name, 'Cork 720')
      assert.ok(Math.max(...frames.slice(1).map(f => f.delta)) < rad(7))
    }
  }
})

test('a physical stick can request a slow cork without drift or changing camera sensitivity', () => {
  const pad = new Pad()
  pad.read({ buttons: [], axes: [.05, -.08, 0, 0] }, true)
  assert.equal(pad.x, 0)
  assert.equal(pad.y, 0)
  for (const side of [-1, 1]) {
    const { x, y } = stick(side * 22, .30)
    const input = { buttons: [], axes: [x, -y, x, y] }
    pad.read(input)
    const camera = [pad.rx, pad.ry]
    pad.read(input, true)
    assert.deepEqual([pad.rx, pad.ry], camera)
    assert.ok(Math.abs(Math.atan2(pad.x, pad.y) - rad(side * 22)) < 1e-6)
    for (const gear of ['board', 'ski']) {
      const { b, name } = flight(gear, b => b.air < 1.48 ? pad : {})
      assert.equal(name, 'Cork 540')
      assert.ok(b.spin * side > 3)
    }
  }
})
