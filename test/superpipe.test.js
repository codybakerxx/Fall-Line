import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { poise } from '../src/kit.js'
import { SnowFollow } from '../src/snowview.js'
import { Ride, fresh, snowOf } from '../src/board.js'
import { planPark } from '../src/park.js'
import { touchWall } from '../src/walls.js'
import { places, world } from './mountain.js'

const park = planPark(places, world.base), p = park.superpipe
const ride = new Ride({ ground: park.top, park, powder: snowOf(places, world), blocked: touchWall(world) })

test('both pipe walls make a smooth transition from the floor to the decks', () => {
  assert.equal(p.to, 440)
  for (const side of [-1, 1]) {
    const lip = side * p.rim
    assert.equal(p.h(0, lip), 0)
    assert.equal(p.h(p.to, lip), 0)
    assert.equal(p.h(100, lip), 6.7)
    assert.equal(p.h(100, lip + side), 6.7)
    assert.equal(p.h(100, side * p.half), 0)
    assert.ok(p.slope(lip) * side > 3.5)
    for (let x = 0; x < p.rim; x += 0.03) {
      const u = x * side, rise = (p.h(100, u + 0.001) - p.h(100, u - 0.001)) / 0.002
      assert.ok(Math.abs(rise - p.slope(u)) < 0.003, `slope at ${u}`)
    }
  }
})

// Ride the real drop-in, steer across, let the radius take the rider up,
// then grab. Only reverse the stick after putting the bases back down.
function session(gear, side, pump, observe) {
  const b = fresh(p.yaw, gear), x = p.x, z = p.z + 36,
    r = { x, y: park.top(x, z), z, yaw: p.yaw, b }
  ride.normal(b, x, z)
  b.vz = -4.5
  b.vy = -b.nz * b.vz / b.ny
  const airs = []
  for (let i = 0; i < 55 * 120; i++) {
    const q = p.z - r.z, u = r.x - p.x
    if (q >= p.to + 8) return airs
    const steer = q > 22 && q < p.to - 27 && !b.air ? side : 0
    const result = ride.step(r, 1 / 120, {
      x: steer, jump: pump === 'late' ? q > 22 && side * u > 0 && b.air < 0.06 : pump && steer * u > 0 && Math.abs(u) < 7,
      grab: b.air > 0.1 && b.air < 0.8, reach: [0, 1],
    })
    if (observe && i % 2 === 0) observe(r)
    if (b.inPipe) assert.ok(Math.abs(b.way - p.yaw) < 0.34, `camera on the wall at ${q}`)
    if (q < p.to - 20) assert.ok(Math.abs(u) < p.rim, `over the deck at ${q}`)
    if (result === 'air') {
      assert.ok(side * u > p.rim - 0.4, `left the wall too early at ${u}`)
      airs.push({ peak: 0 })
    } else if (result === 'land') {
      assert.ok(side * u > 6, `missed the transition at ${q}`)
      assert.ok(b.grabs.some(g => g.name === 'Nose grab' && g.held > 0.5))
      airs.at(-1).turn = Math.abs(b.spin)
      side *= -1
    } else assert.equal(result, '', `unexpected ${result} at ${q}`)
    if (b.air) {
      const a = airs.at(-1)
      a.peak = Math.max(a.peak, r.y - park.top(p.x, r.z) - p.tall)
    }
  }
  assert.fail('stalled in the pipe')
}

for (const gear of ['board', 'ski']) {
  test(`${gear} can run the middle or link four wall airs off either edge`, () => {
    assert.deepEqual(session(gear, 0), [])
    for (const side of [-1, 1]) {
      const airs = session(gear, side)
      assert.ok(airs.length >= 4)
      for (const a of airs) {
        assert.ok(a.peak > 2 && a.peak < 8)
        assert.ok(a.turn < 0.5)
      }
      const pumped = session(gear, side, 'wall')
      assert.ok(pumped[0].peak > airs[0].peak + 1)
      assert.ok(pumped[0].turn > 2.5)
    }
  })
}

test('releasing Jump just after the lip preserves the spin and room to land before the run-out', () => {
  for (const gear of ['board', 'ski']) {
    const airs = session(gear, 1, 'late')
    assert.ok(airs.length >= 4)
    for (const a of airs) assert.ok(a.turn > 2.5)
  }
})

test('the bases follow the wall and the chase view clears the fence on both sides', () => {
  const view = new SnowFollow(), camera = new PerspectiveCamera(72, 390 / 844),
    pivot = new Vector3(), last = new Quaternion(), pose = new Quaternion(), deck = new Vector3(),
    floor = (x, z) => Math.max(world.height(x, z), park.top(x, z))
  let frames = 0
  session('board', 1, null, r => {
    const { b } = r
    if (b.inPipe && !b.air && Math.abs(b.nx) > 0.9) {
      poise({ b, sole: r }, pose, deck)
      deck.set(0, 0, -1).applyQuaternion(pose)
      assert.ok(deck.angleTo(new Vector3(b.vx, b.vy, b.vz)) < 0.04)
    }
    view.update(b, r.y + 0.96, 1 / 60)
    pivot.set(r.x, view.y - 0.085 * view.dip, r.z)
    const room = view.chase(camera, pivot, b.way - view.lead * 0.145, -0.195 + 0.84 * view.pitch,
      5.4 + 0.46 * view.speed + 0.35 * view.float, floor, ride.blocked, 1 / 60)
    assert.ok(room > 5, 'camera boom compressed')
    if (b.time > 0.02) assert.ok(last.angleTo(camera.quaternion) < 0.032, 'sudden pan')
    last.copy(camera.quaternion)
    if (b.air > 0.8 && b.left > 0.8) {
      frames++
      const side = Math.sign(b.pipeSide)
      // Both ends of the sightline stay on the channel side of the
      // safety net. The new chase angle looks down the inside of the pipe.
      const p = park.superpipe
      assert.ok((r.x - camera.position.x) * side > 0.7, 'camera drifted out of the channel')
      assert.ok(Math.abs(camera.position.x - p.x) < p.rim, 'boom crosses a wall')
      camera.updateMatrixWorld()
      const base = deck.set(r.x, r.y, r.z).project(camera)
      assert.ok(side * base.x > .15, 'camera lost the rider’s side of the wall')
      assert.ok(Math.abs(base.x) < 0.4 && Math.abs(base.y) < 0.6, 'rider is out of frame')
    }
  })
  assert.ok(frames > 90)
})

test('tap and held jumps both leave the snow on the assisted approach and rejoin the first wall', () => {
  function approach(gear, ticks) {
    const b = fresh(p.yaw, gear), x = p.x, z = p.z + 36
    const r = { x, y: park.top(x, z), z, yaw: p.yaw, b }
    ride.normal(b, x, z)
    Object.assign(b, { pipeAssist: true, vz: -4.5, vy: b.nz * 4.5 / b.ny })
    let peak = 0, landed = false
    for (let i = 0; i < 12 * 120; i++) {
      const event = ride.step(r, 1 / 120, { jump: i < ticks })
      assert.ok(Math.abs(r.x - p.x) < p.rim)
      if (event === 'air' && landed) {
        assert.ok(Math.abs(r.x - p.x) > p.rim - .4)
        return peak
      }
      if (event === 'land') landed = true
      if (i === ticks + 24) assert.ok(b.air > 0, gear + ' ignored jump release on the drop-in')
      if (!landed) peak = Math.max(peak, r.y - park.top(r.x, r.z))
    }
    assert.fail(gear + ' never rejoined the wall')
  }
  for (const gear of ['board','ski']) {
    const tap = approach(gear, 4)
    const charged = approach(gear, 76)
    assert.ok(tap > .2 && charged > tap + .7)
  }
})

test('the opening bank climbs to the lip, holds contact over the roll and drops into an opposite wall air', () => {
  for (const gear of ['board', 'ski']) for (const edge of [-1, 0, 1]) {
    const b = fresh(p.yaw, gear), x = p.x, z = p.z + 36
    const r = { x, y: park.top(x, z), z, yaw: p.yaw, b }
    ride.normal(b, x, z)
    Object.assign(b, { pipeAssist: true, vz: -4.5, vy: b.nz * 4.5 / b.ny })
    const bank = edge || -1
    let rise = 0, top = -Infinity, lowest = Infinity, dropped = false, air = false, returned = false
    for (let i = 0; i < 12 * 120; i++) {
      const event = ride.step(r, 1 / 120, { x: i < 90 ? edge : 0 })
      const q = p.z - r.z, u = (r.x - p.x) * bank
      assert.ok(Math.abs(u) < p.rim)
      if (!air && !event) {
        assert.equal(r.y, park.top(r.x, r.z))
        lowest = Math.min(lowest, r.y)
        if (u > 8 && q > 0 && q < 16) {
          top = Math.max(top, r.y - park.top(p.x, r.z))
          rise = Math.max(rise, r.y - lowest)
        }
        if (q > 14 && Math.abs(u) < 1 && b.vy < 0) dropped = true
      } else if (event === 'air') {
        assert.ok(dropped && u < -9.8)
        air = true
      } else if (event === 'land') {
        assert.ok(air && u < -6)
        returned = true
        break
      } else assert.equal(event, '')
    }
    assert.ok(returned && top > 6 && rise > 1.8)
  }
})

// Enter from the park after a landing, already partway across the pipe.
// Start velocity is tangent to the real snow, even on the curved face.
function midPipe(gear, u, across, backwards = false) {
  const x = p.x + u, z = p.z - 80, b = fresh(p.yaw, gear)
  ride.normal(b, x, z)
  Object.assign(b, { vx: across, vz: -11, vy: (11 * b.nz - across * b.nx) / b.ny, switch: backwards })
  return { x, z, y: park.top(x, z), yaw: Math.atan2(across, 11) + (backwards ? Math.PI : 0), b }
}

test('a short climb from the park gives the rider the opposite wall on demand, even in switch', () => {
  for (const gear of ['board', 'ski']) for (const side of [-1, 1]) for (const backwards of [true, false]) {
    const r = midPipe(gear, 4 * side, 0, backwards)
    let peak = 0
    for (let i = 0; i < 3 * 120; i++) {
      const event = ride.step(r, 1 / 120, { x: i < 92 ? side : -side })
      assert.equal(event, '')
      assert.equal(r.b.switch, backwards)
      peak = Math.max(peak, side * (r.x - p.x))
    }
    assert.ok(peak > 8 && peak < p.rim - .2, 'should turn below the lip')
    assert.ok(side * (r.x - p.x) < -3, 'steering back was trapped on the first wall')
  }
})

test('a missed lip rolls back into the assisted line, and a brake or opposite edge releases it', () => {
  for (const side of [-1, 1]) for (const action of ['coast', 'brake', 'steer']) {
    const coast = action === 'coast'
    const r = midPipe('board', coast ? side * 5 : 0, coast ? side * 3 : 0)
    Object.assign(r.b, { pipeAssist: true, pipeTarget: side })
    for (let i = 0; i < (coast ? 360 : 240); i++) {
      const x = action === 'steer' ? (i < 36 ? side : -side) : 0
      const y = action === 'brake' && i < 42 ? -1 : 0
      assert.equal(ride.step(r, 1 / 120, { x, y }), '')
    }
    assert.equal(r.b.pipeAssist, coast)
    if (action === 'brake') assert.ok(Math.abs(r.x - p.x) < 3)
    else assert.ok(side * (r.x - p.x) < -3)
  }
})

test('releasing Jump on a short climb pops off the face without waiting for an unreachable lip', () => {
  for (const gear of ['board', 'ski']) for (const side of [-1, 1]) {
    const r = midPipe(gear, 4 * side, 0, true)
    const events = []
    for (let i = 0; i < 400; i++) {
      const event = ride.step(r, 1 / 120, { x: i < 92 ? side : 0, jump: i >= 108 && i < 166 })
      if (event) events.push(event)
      if (event === 'air') {
        assert.ok(i >= 166 && i < 185)
        assert.ok(side * (r.x - p.x) < p.rim - .5)
      }
    }
    assert.deepEqual(events, ['air', 'land'])
  }
})
