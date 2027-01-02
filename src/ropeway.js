import { Euler, Matrix4, Quaternion, Vector3 } from 'three'

// All the lift's rigid parts are either boxes or lengths of round stock.
// Rapier's capsule is along Y. A zero-width box with rounded edges gives
// exactly the same shape, so one sphere cast handles both in flight.
export const ROPE_RADIUS = 0.026
const { min, max, floor, sin, exp, hypot, abs } = Math
const matrix = new Matrix4()
const yAxis = new Vector3(0, 1, 0), angles = new Euler()
const p = new Vector3(), q = new Quaternion(), r = new Quaternion()
const v = new Vector3(), a = new Vector3(), b = new Vector3()

function place(o, center, rotation) {
  o.x = center.x
  o.y = center.y
  o.z = center.z
  o.qx = rotation.x
  o.qy = rotation.y
  o.qz = rotation.z
  o.qw = rotation.w
  return o
}
function orientation(o, out) {
  return out.set(o.qx, o.qy, o.qz, o.qw)
}
function segment(o, start, end) {
  v.subVectors(end, start)
  o.half = v.length() / 2
  o.bound = o.half + o.r
  return place(o, p.lerpVectors(start, end, 0.5), q.setFromUnitVectors(yAxis, v.normalize()))
}

// Use the drawing's coordinates. As in Builder.box, y is at the bottom.
export function parts(add, origin = new Vector3(), yaw = 0) {
  const turn = new Quaternion().setFromAxisAngle(yAxis, yaw)
  const point = (out, xyz) => out.fromArray(xyz).applyQuaternion(turn).add(origin)
  return {
    box(part, x, y, z, w, h, d, pitch = 0, roll = 0, pan = 0) {
      const center = point(p, [x, y + h / 2, z])
      q.setFromEuler(angles.set(pitch, pan, roll, 'YXZ')).premultiply(turn)
      add(place({ part, shape: 'box', hx: w / 2, hy: h / 2, hz: d / 2, bound: hypot(w, h, d) / 2 }, center, q))
    },
    pipe(part, points, radius) {
      for (let i = 1; i < points.length; i++) {
        const shape = { part, shape: 'capsule', r: radius }
        add(segment(shape, point(a, points[i - 1]), point(b, points[i])))
      }
    },
  }
}

// Same order as the instanced material. The grip follows the gradient, the
// passenger compartment hangs from its axle and the leaves ride with it.
export function carTurn(car, out, grip = false) {
  const pitch = grip ? -Math.atan(car.grade) : car.pitch
  return out.setFromEuler(angles.set(pitch, car.yaw, grip ? 0 : car.sway, 'YXZ'))
}
export const HALF_DOOR = 0.62
export const CABIN_FLOOR = -3.8
// Match the rendered floor and the swept hull. The standing pilot keeps
// his balance over his boots as the suspension moves around the grip.
export function onCabinFloor(car, u, v, rider) {
  p.set(u, CABIN_FLOOR + 0.03, v).applyQuaternion(carTurn(car, q))
  rider.x = car.x + p.x
  rider.y = car.floor - CABIN_FLOOR + p.y + 0.96
  rider.z = car.z + p.z
}
export function leafOffset(car, side, out) {
  return out.set(-0.05 * min(1, car.door * 6), 0, side * (HALF_DOOR - 0.04) * car.door)
}

// In a part's local frame, the sphere centre moves in a line over one
// physics tick. Advance to the tangent plane of the nearest point. That
// plane separates *all* of the rounded box from the swept-out interval.
// A very fast step costs the same as a short one and can't skip a wire.
const start = new Vector3(), travel = new Vector3(), n = new Vector3()
const tail = new Vector3(), delta = new Vector3(), axis = new Vector3()
let along

// The same distance test for a suspension line at time t. Distance to a
// box along a segment is convex. Its derivative is the offset from the
// closest face dotted with the segment. Twelve halvings bound the error
// to 1.5 mm even on the longest line. No per-millimetre collision mesh.
function segmentOffset(u, h, w, t, x, y, z) {
  axis.copy(tail).addScaledVector(delta, t)
  axis.x -= u
  axis.y -= h
  axis.z -= w
  let lo = 0, hi = 1
  for (let i = 0; i <= 12; i++) {
    along = (lo + hi) * .5
    const a = u + axis.x * along, b = h + axis.y * along, c = w + axis.z * along
    n.set(a - max(-x, min(x, a)), b - max(-y, min(y, b)), c - max(-z, min(z, c)))
    const slope = n.dot(axis)
    if (slope === 0) break
    if (slope > 0) hi = along
    else lo = along
  }
}
function cast(o, radius, limit, line) {
  const x = o.hx ?? 0, y = o.hy ?? o.half, z = o.hz ?? 0
  const size = radius + (o.r ?? 0)
  let t = 0
  for (let i = 0; i < 18; i++) {
    const u = start.x + t * travel.x, h = start.y + t * travel.y, w = start.z + t * travel.z
    if (line) segmentOffset(u, h, w, t, x, y, z)
    else n.set(u - max(-x, min(x, u)), h - max(-y, min(y, h)), w - max(-z, min(z, w)))
    const d = n.length()
    if (d < 1e-9) {
      // A point probe beginning flush with a face can leave it freely.
      const dx = x - Math.abs(u), dy = y - Math.abs(h), dz = z - Math.abs(w)
      if (dx <= dy && dx <= dz) n.set(u < 0 ? -1 : 1, 0, 0)
      else if (dy < dz) n.set(0, h < 0 ? -1 : 1, 0)
      else n.set(0, 0, w < 0 ? -1 : 1)
    } else n.divideScalar(d)
    // At either end the line may be closing faster than the closest
    // point. Use the faster end so a turning line cannot step past contact.
    const closing = line ? max(-n.dot(travel), -n.dot(delta)) : -n.dot(travel)
    if (closing <= 0) return Infinity
    if (d <= size + 1e-7) return t
    t += (d - size) / closing
    if (t > limit + 1e-9) return Infinity
    t = min(t, limit)
  }
  return Infinity
}

const cell = 24
const key = (i, j) => 65536 * i + j
const within = (o, x, y, z, radius) => (o.x - x) ** 2 + (o.y - y) ** 2 + (o.z - z) ** 2 <= radius * radius
function nearPart(o, x, y, z, radius) {
  return o.sx == null ? within(o, x, y, z, radius + o.bound) :
    abs(o.x - x) <= radius + o.sx && abs(o.y - y) <= radius + o.sy && abs(o.z - z) <= radius + o.sz
}
function contains(o, x, y, z) {
  if (!nearPart(o, x, y, z, 0)) return false
  p.set(x - o.x, y - o.y, z - o.z).applyQuaternion(orientation(o, q).invert())
  if (o.shape === 'box') return abs(p.x) <= o.hx && abs(p.y) <= o.hy && abs(p.z) <= o.hz
  return p.x * p.x + p.z * p.z + max(0, abs(p.y) - o.half) ** 2 <= o.r * o.r
}

const from = new Vector3(), to = new Vector3(), old = new Vector3(), before = new Quaternion()
const at = new Vector3(), surface = new Vector3(), velocity = new Vector3()

export class Ropeway {
  constructor() {
    this.strands = []
    this.wires = []
    this.waves = new Set()
    this.cells = new Map()
    this.serial = this.query = 0
    this.found = []
    this.reactions = []
  }
  fixed(kind, t, yaw) {
    return parts(o => this.register(o, kind), { x: t.x, y: t.ground, z: t.z }, yaw)
  }
  register(o, kind) {
    o.id = ++this.serial
    o.kind = kind
    // The moving car hangs four metres below the rope. At the stations
    // the fixed structures already cover the whole turn round the wheel.
    if (o.shape === 'box') {
      // In particular the roof panels are long but very thin, so a
      // bounding sphere would visit almost all of them at platform level.
      const m = matrix.makeRotationFromQuaternion(orientation(o, q)).elements
      const extent = i => abs(m[i]) * o.hx + abs(m[i + 4]) * o.hy + abs(m[i + 8]) * o.hz
      o.sx = extent(0)
      o.sy = extent(1)
      o.sz = extent(2)
    }
    const margin = o.bound + (kind === 'cable' ? 4.6 : 0)
    this.cover(o, o.sx ?? margin, o.sy ?? margin, o.sz ?? margin, o)
  }
  cover(center, dx, dy, dz, part) {
    for (let i = floor((center.x - dx) / cell); i <= floor((center.x + dx) / cell); i++)
      for (let j = floor((center.z - dz) / cell); j <= floor((center.z + dz) / cell); j++) {
        const k = key(i, j)
        if (!this.cells.has(k)) this.cells.set(k, { low: Infinity, high: -Infinity, objects: [] })
        const bin = this.cells.get(k)
        bin.low = min(bin.low, center.y - dy)
        bin.high = max(bin.high, center.y + dy)
        if (part) bin.objects.push(part)
      }
  }
  line(gauge, model) {
    this.model = model
    this.cars = Array.from({ length: this.count }, (_, i) => ({ i }))
    for (const t of this.stations) this.cover(t, 21, 5, 21)
    for (const side of [-gauge, gauge]) {
      for (const span of this.pieces) {
        if (span.rail) continue
        // An even count puts a vertex at midspan. For a quadratic, the
        // largest chord error is sag/count², here at most two millimetres.
        const count = 2 * Math.ceil(Math.sqrt(span.sag / 0.002) / 2)
        const length = hypot(span.d, span.b.y - span.a.y)
        const end = t => ({
          x: span.a.x + (span.b.x - span.a.x) * t - span.dz * side,
          y: span.a.y + (span.b.y - span.a.y) * t - 4 * span.sag * t * (1 - t),
          z: span.a.z + (span.b.z - span.a.z) * t + span.dx * side,
          s: t * length, pin: min(t, 1 - t) * length,
        })
        let u = end(0)
        const wire = this.wires.length, pieces = []
        this.wires.push(pieces)
        for (let j = 1; j <= count; j++) {
          const w = end(j / count)
          this.strands.push([u, w])
          const o = segment({ shape: 'capsule', r: ROPE_RADIUS, part: 'rope', wire, side, u, w }, u, w)
          o.index = this.strands.length - 1
          pieces.push(o)
          this.register(o, 'cable')
          u = w
        }
      }
    }
  }
  nearLine(x, y, z, range = 4) {
    for (let i = floor((x - range) / cell); i <= floor((x + range) / cell); i++)
      for (let j = floor((z - range) / cell); j <= floor((z + range) / cell); j++) {
        const bin = this.cells.get(key(i, j))
        if (bin && y + range >= bin.low && y - range <= bin.high) return true
      }
    return false
  }
  // The walk and camera queries use points, without a pilot-sized halo.
  point(x, y, z, time) {
    const bin = this.cells.get(key(floor(x / cell), floor(z / cell)))
    if (!bin || y < bin.low || y > bin.high) return false
    for (const o of bin.objects) {
      if (o.dynamic && time != null) this.pose(o, time)
      if (contains(o, x, y, z)) return true
    }
    return false
  }
  onCar(c, x, y, z) {
    for (const grip of [false, true]) {
      a.set(x - c.x, y - c.y, z - c.z).applyQuaternion(carTurn(c, q, grip).invert())
      for (const local of this.model) {
        if ((local.kind === 'grip') !== grip) continue
        b.copy(a)
        if (local.leaf) b.sub(leafOffset(c, local.leaf, v))
        if (contains(local, b.x, b.y, b.z)) return true
      }
    }
    return false
  }
  // Return only objects touching a small neighbourhood. Reuse the array,
  // poses and part identities between probes, frames and ragdoll substeps.
  near(x, y, z, radius, time) {
    const found = this.found
    found.length = 0
    const stamp = ++this.query
    let line = false
    for (let i = floor((x - radius) / cell); i <= floor((x + radius) / cell); i++)
      for (let j = floor((z - radius) / cell); j <= floor((z + radius) / cell); j++) {
        const bin = this.cells.get(key(i, j))
        if (!bin || y + radius < bin.low || y - radius > bin.high) continue
        line = true
        for (const o of bin.objects) {
          if (o.seen === stamp) continue
          o.seen = stamp
          if (!nearPart(o, x, y, z, radius + 0.1)) continue
          if (o.dynamic) this.pose(o, time)
          found.push(o)
        }
      }
    if (!line) return found
    if (this.carTime !== time) {
      this.carTime = time
      for (const car of this.cars) this.cabin(car.i, time, car)
    }
    for (const car of this.cars) {
      if (!within(car, x, y, z, radius + 4.5)) continue
      car.parts ??= this.model.map(local => ({ ...local, id: ++this.serial, car: car.i, local, dynamic: true }))
      for (const o of car.parts) {
        this.pose(o, time)
        if (within(o, x, y, z, radius + o.bound)) found.push(o)
      }
    }
    return found
  }
  pose(o, time) {
    if (!o.dynamic || o.time === time) return o
    o.time = time
    if (o.wire != null) return segment(o, this.ripple(o.u, time, a), this.ripple(o.w, time, b))
    const local = o.local
    const c = this.carTime === time ? this.cars[o.car] : this.previous ??= {}
    if (c.i !== o.car || c.clock !== time) this.cabin(o.car, time, c)
    carTurn(c, q, o.kind === 'grip')
    p.copy(local)
    if (local.leaf) p.add(leafOffset(c, local.leaf, v))
    return place(o, p.applyQuaternion(q).add(c), q.multiply(orientation(local, r)))
  }
  strike(first, last, time, radius = 0.26, dt = 1 / 120, candidates, tip0, tip1) {
    if (first.x == null) from.fromArray(first)
    else from.copy(first)
    if (last.x == null) to.fromArray(last)
    else to.copy(last)
    p.lerpVectors(from, to, .5)
    if (tip0) p.lerp(v.lerpVectors(tip0, tip1, .5), .5)
    const { x, y, z } = p
    const reach = (tip0 ? Math.sqrt(max(p.distanceToSquared(from), p.distanceToSquared(to),
      p.distanceToSquared(tip0), p.distanceToSquared(tip1))) : from.distanceTo(to) / 2) + radius + 12 * dt
    let hit = null, limit = 1
    for (const o of candidates ?? this.near(x, y, z, reach, time)) {
      if (!nearPart(o, x, y, z, reach)) continue
      // Many body and canopy probes share a single pair of poses.
      const prior = o.dynamic ? this.pose(o.prior ??= { ...o }, time - dt) : o
      old.copy(prior)
      orientation(prior, before)
      start.subVectors(from, old).applyQuaternion(q.copy(before).invert())
      if (tip0) tail.subVectors(tip0, old).applyQuaternion(q)
      if (o.dynamic) this.pose(o, time)
      orientation(o, r)
      travel.subVectors(to, o).applyQuaternion(q.copy(r).invert()).sub(start)
      if (tip0) delta.subVectors(tip1, o).applyQuaternion(q).sub(tail)
      const t = cast(o, radius, limit, tip0)
      if (t > limit) continue
      limit = t
      // Contact point velocity includes rocking and opening doors. Compute
      // it at the same material point in both frames, then add haul speed
      // along the rope (the span itself stays pinned between towers).
      at.lerpVectors(from, to, t)
      surface.copy(start).addScaledVector(travel, t)
      if (tip0) {
        at.lerp(v.lerpVectors(tip0, tip1, t), along)
        surface.addScaledVector(axis, along)
      }
      surface.addScaledVector(n, -radius)
      velocity.copy(surface).applyQuaternion(r).add(o)
        .sub(v.copy(surface).applyQuaternion(before).add(old)).divideScalar(dt)
      if (o.wire != null) velocity.addScaledVector(v.subVectors(o.w, o.u).normalize(), 8 * Math.sign(o.side))
      n.applyQuaternion(before.slerp(r, t))
      surface.copy(at).addScaledVector(n, -radius)
      v.subVectors(to, from)
      if (tip0) v.lerp(b.subVectors(tip1, tip0), along)
      const speed = max(0, -v.divideScalar(dt).sub(velocity).dot(n))
      hit = { id: o.id, kind: o.kind, part: o.part, car: o.car, t, time: time - dt * (1 - t), speed,
        x: at.x, y: at.y, z: at.z, nx: n.x, ny: n.y, nz: n.z,
        px: surface.x, py: surface.y, pz: surface.z, vx: velocity.x, vy: velocity.y, vz: velocity.z }
      if (o.wire != null) Object.assign(hit, { wire: o.wire, s: o.u.s + v.subVectors(surface, o.u).dot(a.subVectors(o.w, o.u).normalize()) })
    }
    return hit
  }
  // World-clock impulses. Looking backward through the tape never advances
  // a simulation, and a new run discards the old motion.
  react(hit) {
    this.carTime = this.previous = null
    if (!hit) {
      for (const wire of this.waves) for (const o of wire) {
        o.dynamic = false
        o.u.wave = o.w.wave = o.prior = o.time = null
        segment(o, o.u, o.w)
      }
      this.waves.clear()
      this.reactions.length = 0
      for (const c of this.cars) if (c.parts) for (const o of c.parts) o.prior = o.time = null
      return
    }
    if (hit.wire != null) {
      const wire = this.wires[hit.wire]
      this.waves.add(wire)
      const wave = { ...hit, previous: wire[0].u.wave }
      for (const o of wire) {
        o.dynamic = true
        o.u.wave = o.w.wave = wave
        o.prior = o.time = null
      }
      return
    }
    if (hit.car == null) return
    const car = this.cars[hit.car]
    if (car.parts) for (const o of car.parts) o.prior = o.time = null
    const c = this.cabin(hit.car, hit.time, {})
    // Angular impulse about the grip. A vertical roof hit away from the
    // centreline also puts a moment on the hanger.
    const force = min(1, hit.speed / 58)
    const torque = p.set(hit.px - c.x, hit.py - c.y, hit.pz - c.z)
      .cross(v.set(-hit.nx, -hit.ny, -hit.nz)).applyAxisAngle(yAxis, -c.yaw)
    torque.multiplyScalar(force / 2.8).clampLength(0, 1)
    this.reactions.push({ car: hit.car, time: hit.time, roll: torque.z, pitch: torque.x })
  }
  swing(car, time) {
    for (const h of this.reactions) {
      const t = time - h.time
      if (h.car !== car.i || t <= 0 || t > 10) continue
      car.sway += h.roll * 0.18 * sin(1.92 * t) * exp(-0.52 * t)
      car.pitch += h.pitch * 0.15 * sin(2.24 * t) * exp(-0.63 * t)
    }
  }
  waveAt(point, time) {
    let hit = point.wave
    while (hit && time < hit.time) hit = hit.previous
    return hit && time - hit.time <= 2.6 ? hit : null
  }
  ripple(point, time, out) {
    out.copy(point)
    const hit = this.waveAt(point, time)
    if (!hit) return out
    const t = time - hit.time
    const d = point.s - hit.s
    const gain = min(1, hit.speed / 48) * min(1, point.pin / 5)
    const offset = 0.067 * gain * sin(31 * t) * exp(-2.4 * t - d * d / 160)
    return out.addScaledVector(v.set(hit.nx, hit.ny, hit.nz), -offset)
  }
}
