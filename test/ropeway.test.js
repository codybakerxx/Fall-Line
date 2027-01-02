import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Euler, Vector3 } from 'three'
import { Builder } from '../src/build.js'
import { GAUGE, Lift, station, tower } from '../src/gondola.js'
import { ropeMesh, wireMotion } from '../src/resort.js'
import { ROPE_RADIUS } from '../src/ropeway.js'
import { Solids } from '../src/solids.js'

const route = JSON.parse(readFileSync(new URL('../public/world/places.json', import.meta.url))).lift
const at = (c, x, y, z) => new Vector3(x, y, z).applyEuler(new Euler(c.pitch ?? 0, c.yaw, c.sway ?? 0, 'YXZ')).add(c)
const close = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) < eps, a + ' vs ' + b)

test('every drawn rope section catches a sweep in either direction, including the ends of the longest spans', () => {
  const lift = new Lift(route)
  assert.equal(lift.wires.length, 2 * lift.pieces.filter(p => !p.rail).length)
  for (const wire of lift.wires) {
    for (const o of wire) {
      const [u, w] = lift.strands[o.index]
      const center = new Vector3().lerpVectors(u, w, 0.5)
      const across = new Vector3(w.z - u.z, 0, u.x - w.x).normalize()
      assert.ok(lift.nearLine(center.x, center.y, center.z, 0))
      assert.ok(lift.point(center.x, center.y, center.z))
      for (const side of [-1, 1]) {
        const first = center.clone().addScaledVector(across, side * 2.5)
        const last = center.clone().addScaledVector(across, -side * 2.5)
        // Test the ropes in isolation, including where a grip overlaps.
        const h = lift.strike(first, last, 20, .04, 1 / 120, [o])
        assert.equal(h.kind, 'cable')
        close(h.t, (2.5 - .04 - ROPE_RADIUS) / 5)
        close(h.speed, 600)
        close(Math.hypot(h.vx, h.vy, h.vz), 8)
        assert.equal(Math.sign(h.vz), -Math.sign(o.side))
      }
    }
  }
})

test('the curve leaves room for a close pass and the first rope wins on a fast crossing', () => {
  const lift = new Lift(route)
  for (const p of lift.pieces.filter(p => !p.rail)) {
    const length = Math.hypot(p.d, p.b.y - p.a.y)
    for (const side of [-GAUGE, GAUGE]) for (const t of [.013, .27, .5, .92, .997]) {
      const at = lift.at(p.from + length * t, side, {})
      assert.ok(lift.point(at.x, at.y, at.z))
      assert.equal(lift.point(at.x - .03 * p.dz, at.y, at.z + .03 * p.dx), false)
    }
  }
  const p = lift.pieces[5], middle = p.from + Math.hypot(p.d, p.b.y - p.a.y) / 2
  for (const sign of [-1, 1]) {
    const h = lift.strike(lift.at(middle, 6 * sign, {}), lift.at(middle, -6 * sign, {}), 25)
    assert.equal(h.kind, 'cable')
    close(h.t, (6 - GAUGE - .26 - ROPE_RADIUS) / 12)
  }
  const origin = lift.at(middle, GAUGE, {})
  // A grazing pass 4 cm to one side of the centreline.
  const edge = lift.at(middle, GAUGE + .04, {})
  assert.equal(lift.strike({ ...edge, y: origin.y + 1 }, { ...edge, y: origin.y - 1 }, 25, .01), null)
})

test('glancing approaches at 155 m/s distinguish a strike from five millimetres of clearance', () => {
  const lift = new Lift(route), dt = 1 / 120, arm = .139, radius = arm + ROPE_RADIUS
  for (const wire of lift.wires) for (const o of wire) {
    const mid = new Vector3().lerpVectors(o.u, o.w, .5)
    const axis = new Vector3().subVectors(o.w, o.u).normalize()
    const across = new Vector3(axis.z, 0, -axis.x).normalize()
    for (const roll of [0, .66, 2, 2.76, Math.PI, 4, 5.24, 5.89]) {
      const normal = across.clone().applyAxisAngle(axis, roll)
      const tangent = normal.clone().cross(axis)
      for (const angle of [.028, .184, .65, 1.1]) {
        const half = axis.clone().multiplyScalar(Math.cos(angle)).addScaledVector(normal, -Math.sin(angle))
          .multiplyScalar(155 * dt / 2)
        // Touch the exact midpoint halfway through the tick, even when
        // travelling almost parallel. Then pass just outside the radius.
        const point = mid.clone().addScaledVector(normal, radius)
        const hit = lift.strike(point.clone().sub(half), point.clone().add(half), 51, arm, dt, [o])
        close(hit.t, .5)
        const clear = mid.clone().addScaledVector(tangent, radius + .005)
        assert.equal(lift.strike(clear.clone().sub(half), clear.add(half), 51, arm, dt, [o]), null)
      }
    }
  }
})

test('vibration stays on the struck span and replay seeks restore both rope vertices and contact poses', () => {
  const lift = new Lift(route)
  const { geometry } = ropeMesh(lift.strands, { value: null })
  const render = wireMotion(lift, geometry)
  const o = lift.wires[6][18], p = o.u
  const h = lift.strike({ ...p, x: p.x + .5 }, { ...p, x: p.x - .5 }, 28, .1)
  assert.equal(h.kind, 'cable')
  const read = () => new Vector3().fromBufferAttribute(geometry.attributes.position, o.index * 4)
  const rest = read()
  lift.react(h)
  render(28.05)
  const active = read()
  assert.ok(active.distanceTo(rest) > .03 && active.distanceTo(rest) < .07)
  assert.ok(lift.wires[6].every(s => s.dynamic))
  assert.ok(lift.wires[7].every(s => !s.dynamic))
  const posed = lift.pose(o, 28.05)
  const end = new Vector3().fromBufferAttribute(geometry.attributes.other, o.index * 4)
  assert.ok(end.lerp(active, .5).distanceTo(posed) < .001)
  for (const t of [27, 37]) {
    render(t)
    assert.deepEqual(read(), rest)
    render(28.05)
    assert.deepEqual(read(), active)
  }
  lift.react(null)
  render(28.05)
  assert.deepEqual(read(), rest)
  assert.ok(!o.dynamic && lift.point(p.x, p.y, p.z))
  geometry.dispose()
})

test('a moving cabin has separate underside, glass, shell, roof, arm and clamp contacts', () => {
  const lift = new Lift(route), c = lift.cabin(3, 19, {})
  for (const [part, start, end] of [
    ['window', [1.5, -2.45, 0], [0, -2.45, 0]],
    ['frame', [1.5, -2.45, .62], [0, -2.45, .62]],
    ['brace', [-.1, -1.47, -.6], [.06, -1.47, 0]],
    ['body', [1.5, -3.45, 0], [0, -3.45, 0]],
    ['roof', [-.54, -.8, 0], [-.54, -2, 0]],
    ['underside', [0, -4.7, 0], [0, -3.5, 0]],
    ['arm', [.42, -.6, -.4], [.42, -.6, 0]],
    ['clamp', [.5, 0, 0], [0, 0, 0]],
  ]) {
    const h = lift.strike(at(c, ...start), at(c, ...end), 19, .04)
    assert.equal(h.part, part)
    assert.equal(h.car, c.i)
    assert.ok(h.t > 0 && h.t < 1 && Math.hypot(h.vx, h.vy, h.vz) > 6)
    assert.ok(lift.near(h.px, h.py, h.pz, .12, 19).some(o => o.id === h.id))
  }
  // Above the roof the space beside the curved hanger is open.
  assert.equal(lift.strike(at(c, -.25, -.68, -.5), at(c, -.25, -.68, .5), 19, .1), null)
})

test('a passing car can hit a stationary pilot, then rocks from the grip and settles on the replay clock', () => {
  const lift = new Lift(route), c = lift.cabin(3, 19, {})
  const point = at(c, 0, -2.55, 1.23)
  const hit = lift.strike(point, point, 19, .14)
  assert.equal(hit.kind, 'cabin')
  assert.ok(hit.speed > 4 && hit.speed < 7)
  const swing = t => lift.cabin(3, t, {}).pitch
  const rest = swing(19.56), before = swing(18), after = swing(30)
  lift.react(hit)
  const tap = swing(19.56)
  assert.ok(Math.abs(tap - rest) > .002)
  close(swing(18), before)
  close(swing(30), after)
  close(swing(19.56), tap)
  lift.react(null)
  lift.react({ ...hit, speed: 55 })
  assert.ok(Math.abs(swing(19.56) - rest) > 5 * Math.abs(tap - rest))
  const rocking = lift.cabin(3, 19.56, {})
  const o = lift.near(rocking.x, rocking.y, rocking.z, 5, 19.56).find(o => o.part === 'underside')
  assert.ok(at(rocking, 0, -3.86, 0).distanceTo(o) < 1e-6)
  lift.react(null)
  close(swing(19.56), rest)
})

test('the pole, crossarm, sloping sheave bank and station support are solid while an open doorway stays clear', () => {
  const lift = new Lift(route), t = lift.up[4]
  tower(new Builder(), t, 3, lift, [])
  const head = { ...t, yaw: Math.atan2(lift.pieces[4].dx, lift.pieces[4].dz) }
  for (const [part, start, end] of [
    ['mast', [2, -4, 0], [0, -4, 0]],
    ['crossarm', [1.8, .6, .8], [1.8, .6, -.8]],
    ['sheave', [GAUGE - .5, -.6, .38], [GAUGE + .2, -.6, .38]],
  ]) assert.equal(lift.strike(at(head, ...start), at(head, ...end), 19, .02).part, part)
  const st = lift.stations[2]
  station(new Builder(), new Builder(), new Solids(), lift, st, 2, () => st.ground)
  const post = lift.strike(at(st, 2, -2, -13), at(st, 0, -2, -13), 19, .1)
  assert.equal(post.kind, 'station')
  assert.equal(post.part, 'support')
  const c = lift.cars.find(c => c.stop === 2 && c.door === 1)
  assert.equal(lift.strike(at(c, -2, -2.85, 0), at(c, 0, -2.85, 0), 19, .23), null)
  assert.equal(lift.strike(at(c, -2, -2.4, .75), at(c, 0, -2.4, .75), 19, .2).part, 'window')
})

test('approaches all around the moving cabin stop at the outer shell, including the closed doorway', () => {
  const lift = new Lift(route), time = 19, dt = 1 / 120
  const now = lift.cabin(3, time, {}), prev = lift.cabin(3, time - dt, {})
  assert.equal(now.door, 0)
  for (let i = 0; i < 32; i++) {
    const angle = Math.PI * i / 16, dx = Math.sin(angle), dz = Math.cos(angle)
    for (const v of [-2.41, -3.38]) {
      const a = at(prev, dx * 1.75, v, dz * 1.75)
      const b = at(now, dx * .46, v, dz * .46)
      const h = lift.strike(a, b, time, .12, dt)
      assert.equal(h?.car, 3, 'direction ' + i + ' at height ' + v)
      assert.ok(h.t > 0 && h.t < 1 && h.speed > 20)
      assert.ok(new Vector3(h.nx, h.ny, h.nz).dot(b.sub(a)) < 0)
    }
  }
})

test('the platform transition does not give the hangers an artificial impulse', () => {
  const lift = new Lift(route), atDoor = 524.733
  for (let i = -12; i <= 12; i++) {
    const t = atDoor + i / 120
    const a = lift.cabin(0, t - 1/120, {}), b = lift.cabin(0, t, {})
    assert.ok(at(a, 0, -3.8, 0).distanceTo(at(b, 0, -3.8, 0)) * 120 < 1.2)
  }
})
