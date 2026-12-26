import test from 'node:test'
import assert from 'node:assert/strict'
import { Ride, fresh, snowOf } from '../src/board.js'
import { planPark } from '../src/park.js'
import { touchWall } from '../src/walls.js'
import { places, world } from './mountain.js'

const park = planPark(places, world.base), p = park.superpipe
const ride = new Ride({ ground: park.top, park, powder: snowOf(places, world), blocked: touchWall(world) })

test('both pipe walls make a smooth transition from the floor to the decks', () => {
  assert.equal(p.to, 220)
  for (const side of [-1, 1]) {
    const lip = side * p.rim
    assert.equal(p.h(0, lip), 0)
    assert.equal(p.h(p.to, lip), 0)
    assert.equal(p.h(100, lip), 6.7)
    assert.equal(p.h(100, lip + side), 6.7)
    assert.equal(p.h(100, side * p.half), 0)
    assert.ok(p.slope(lip) * side > 3.5)
    for (let u = -9.99; u <= 9.99; u += 0.03) {
      const rise = (p.h(100, u + 0.001) - p.h(100, u - 0.001)) / 0.002
      assert.ok(Math.abs(rise - p.slope(u)) < 0.003, `slope at ${u}`)
    }
  }
})

// Ride the real drop-in, steer across, let the radius take the rider up,
// then grab. Only reverse the stick after putting the bases back down.
function session(gear, side, pump = false) {
  const b = fresh(p.yaw, gear), x = p.x, z = p.z + 36,
    r = { x, y: park.top(x, z), z, yaw: p.yaw, b }
  ride.normal(b, x, z)
  b.vz = -4.5
  b.vy = -b.nz * b.vz / b.ny
  const airs = []
  for (let i = 0; i < 28 * 120; i++) {
    const q = p.z - r.z, u = r.x - p.x
    if (q >= p.to + 8) return airs
    const steer = q > 22 && q < 193 && !b.air ? side : 0
    const result = ride.step(r, 1 / 120, {
      x: steer, jump: pump && steer * u > 0 && Math.abs(u) < 7,
      grab: b.air > 0.1 && b.air < 0.8, reach: [0, 1],
    })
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
      const pumped = session(gear, side, true)
      assert.ok(pumped[0].peak > airs[0].peak + 1)
      assert.ok(pumped[0].turn > 2.5)
    }
  })
}
