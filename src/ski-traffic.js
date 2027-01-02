// The recorded lines know where to turn and launch. Each visitor owns their
// clock, hand of turn, weight, stops, clothes and response to an impact.
import { clamp, smooth } from './world.js'
import { follow, FORM } from './riders.js'
import { raceClearing } from './park-grade.js'

const { sin, cos, atan2, hypot, abs, PI } = Math
const wrap = a => a - 2 * PI * Math.round(a / (2 * PI))
const ramp = 2.4
// Integrate a smoothstep so the approach has continuous velocity and acceleration.
const slow = t => t * t * t * (1 - 0.5 * t)
export function schedule(p, time, out) {
  const t = (time + p.lag) % p.T
  out.brake = 0
  if (!p.stop || t < p.stop - ramp / 2) return t
  const from = p.stop - ramp / 2, to = from + ramp + p.wait
  if (t >= to + ramp) return t - p.wait - ramp
  if (t >= from + ramp && t <= to) {
    out.brake = 1
    return p.stop
  }
  const before = t < to, u = clamp((before ? t - from : to + ramp - t) / ramp)
  out.brake = smooth(0, 1, u)
  const distance = ramp * (u - slow(u))
  return before ? from + distance : p.stop + ramp / 2 - distance
}

export function planCrew(crew, low) {
  const all = []
  crew.lines.forEach((l, i) => {
    const count = low ? Math.ceil(l.riders / 2) : l.riders, length = l.n / crew.rate
    for (let k = 0; k < count; k++) {
      const seed = i * 7 + k, patrol = l.kind === 'ski' && !l.course && (seed === 7 || seed === 22 || seed === 98 || seed === 161)
      // No sitting down in a landing or on an approach. Choose an edge set on
      // an uninterrupted section of snow, then coast to a stop across the hill.
      let stop = 0
      if (!l.course && length > 16 && (k || seed % 3 !== 1)) {
        const start = seed === 0 ? 14 : length * (0.26 + (seed * 0.4721) % 0.39)
        for (let t = start; t < length - 4; t += 1.5) {
          if ([-2, -1, 0, 1, 2].every(s => {
            const a = follow(crew, l, t + s)
            return a.deep > 0.25 && abs(a.pitch) < 0.6 && abs(a.roll) < 0.6 && !raceClearing(a.x, a.z, 5)
          })) {
            stop = t
            break
          }
        }
      }
      const wait = stop ? 3.5 + seed % 6 : 0
      const T = length + (stop ? wait + ramp : 0)
      const lag = seed === 0 ? 7.4 : seed === 14 ? 10.7 : seed === 7 ? 18.2 : T * (k + i * 0.37 % 1) / count
      const aside = k && !l.course ? (k % 2 ? 2.4 : -2.4) * Math.ceil(k / 2) : 0
      all.push({ seed, l, kind: l.kind, T, lag, aside, stop, wait, patrol, mass: 63 + seed * 23 % 32, delay: 0 })
    }
  })
  return all
}

// Pick a verge of a groomed trail for first aid. One patroller supports the
// patient while the second is uphill watching traffic. Keep the centre open.
export function treatment(places) {
  const groups = []
  for (const [name, at, sign, kind] of [['Long Run', 0.12, -1, 'board'], ['Viking', 0.35, 1, 'ski']]) {
    const piste = places.pistes.find(p => p.name === name)
    if (!piste) continue
    const i = Math.floor(piste.points.length * at)
    const [x, z] = piste.points[i], [ax, az] = piste.points[i - 1], [bx, bz] = piste.points[i + 1]
    const yaw = atan2(bx - ax, az - bz)
    const site = (d, side) => {
      const u = sign * (piste.half - 2.9) + side
      return { x: x + sin(yaw) * d + cos(yaw) * u, z: z - cos(yaw) * d + sin(yaw) * u }
    }
    const crew = [
      { role: 'patient', kind, yaw: yaw + PI * 0.5, ...site(0, 0) },
      { role: 'medic', kind: 'ski', yaw, ...site(-0.75, -0.23) },
      { role: 'lookout', kind: 'ski', yaw: yaw - 1.89, ...site(-2.6, 0.85) },
    ]
    groups.push({ name, crew, sign: site(-5.8, -1.5), pack: site(-0.84, 0.78), yaw })
  }
  return groups
}

// The relative normal speed reverses, tangential speed stays with each rider.
// Lift the normal into the tangent plane so braking on a hill costs no energy.
export function rebound(b, other, x, z) {
  const y = -(x * b.nx + z * b.nz) / b.ny
  const d = hypot(x, y, z)
  if (!d) return null
  const nx = x / d, ny = y / d, nz = z / d
  const speed = (b.vx - other.vx) * nx + (b.vy - other.vy) * ny + (b.vz - other.vz) * nz
  if (speed < 0.08) return null
  const player = 80, impulse = 2 * speed / (1 / player + 1 / other.mass)
  b.vx -= impulse * nx / player
  b.vy -= impulse * ny / player
  b.vz -= impulse * nz / player
  return { speed, vx: other.vx + impulse * nx / other.mass, vy: other.vy + impulse * ny / other.mass, vz: other.vz + impulse * nz / other.mass }
}

// Integrate the visitor's braking envelope. This keeps the same turn and
// track under both feet even if the player stands still for a long time.
// Sampling another frame (including a replay) never advances the clock.
const release = 1.75
function heldTime(q, time, out) {
  if (time <= q.at) return 0
  const t = Math.min(time, q.cut)
  if (t < q.at + q.rise) {
    const u = (t - q.at) / q.rise
    out.brake = q.depth * smooth(0, 1, u)
    return q.depth * q.rise * slow(u)
  }
  const u = clamp((t - q.until) / release)
  out.brake = q.depth * (1 - smooth(0, 1, u))
  return q.depth * (Math.min(q.until, t) - q.at - q.rise / 2 + release * (u - slow(u)))
}

export function traffic(people, crew, park, treatment) {
  const all = people.slice()
  // Adjacent spans share their end sample, so every interpolated position
  // belongs to its span. Several visitors can follow one recording.
  const spans = new Map(), step = 20
  for (const { l } of people) {
    if (!l || spans.has(l)) continue
    const boxes = []
    for (let i = 0; i < l.n; i += step) {
      let lft = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
      for (let j = i; j <= Math.min(l.n - 1, i + step); j++) {
        const k = (l.from + j) * FORM.length
        lft = Math.min(lft, crew.data[k])
        right = Math.max(right, crew.data[k])
        top = Math.min(top, crew.data[k + 2])
        bottom = Math.max(bottom, crew.data[k + 2])
      }
      boxes.push({ lft, right, top, bottom })
    }
    spans.set(l, boxes)
  }
  for (const site of treatment) for (const p of site.crew)
    all.push(Object.assign(p, { seed: 300 + all.length, patrol: p.role !== 'patient', mass: 74, delay: 0 }))
  let reserved = null
  // Park starts have exclusive use of their lane and the long runout.
  // Don't send a groomer or free rider across the course midway down.
  const enabled = p => !reserved || !p.l || (p.l.course !== reserved && !crew.crossings?.has(p.l))
  const before = {}, after = {}
  function sample(p, time, o, full = false, eye = null, radius = 0) {
    const hit = p.hit, elapsed = hit ? time - hit.at : Infinity
    const hurt = elapsed >= 0 && elapsed < hit?.span
    o.brake = o.stagger = o.drop = o.turn = o.speed = 0
    o.balance = o.reach = o.prepare = o.land = 0
    if (p.role) {
      o.x = p.x
      o.z = p.z
      o.yaw = p.yaw
      o.deep = 0.35
      o.pitch = o.roll = 0
      o.brake = 1
    } else {
      // Get going again *during* the traverse. Holding the main line
      // until the end of it would make a rider slide backwards uphill.
      const wait = hit ? hit.pause + 0.6 : 0
      let lost = elapsed < 0 ? 0 : wait, pace = 1
      if (hurt && elapsed < wait + 0.6) {
        const f = clamp((elapsed - hit.pause) / 1.2)
        lost = elapsed - 1.2 * slow(f)
        pace = smooth(0, 1, f)
      }
      const q = p.yielding
      if (q) lost += heldTime(q, time, o)
      // Freeze the accumulated delay on impact and blend out the edge set.
      const check = q && time > q.cut ? o.brake * (1 - smooth(0, 0.4, time - q.cut)) : o.brake
      const t = schedule(p, time - p.delay - lost, o)
      o.brake += check * (1 - o.brake)
      if (eye && !hurt) {
        const boxes = spans.get(p.l)
        const box = boxes[clamp(Math.floor(t * crew.rate / step), 0, boxes.length - 1)]
        const margin = radius + abs(p.aside || 0)
        if (eye.x < box.lft - margin || eye.x > box.right + margin ||
            eye.z < box.top - margin || eye.z > box.bottom + margin) return null
      }
      follow(crew, p.l, t, o)
      if (full) {
        // Measure curvature from the route under the feet. During a skid
        // the direction of the tips alone would tip the rider the wrong way.
        const dt = .32, moving = pace * (1 - o.brake)
        follow(crew, p.l, t + dt, after)
        follow(crew, p.l, t - dt, before)
        const ax = o.x - before.x, az = o.z - before.z
        const bx = after.x - o.x, bz = after.z - o.z
        const bend = atan2(ax * bz - az * bx, ax * bx + az * bz)
        o.speed = moving * hypot(ax + bx, az + bz) / (2 * dt)
        o.turn = clamp(wrap(after.yaw - before.yaw) / .94, -1, 1) * moving
        o.balance = atan2(bend * o.speed * moving, dt * 9.81)
        o.reach = clamp(wrap(after.yaw - o.yaw) * 2.8, -1, 1) * moving
        const down = smooth(0, .25, o.deep)
        o.prepare = down * (1 - smooth(0, .25, after.deep))
        o.land = down * (1 - smooth(0, .25, before.deep))
      }
      if (p.aside) {
        const x = o.x, z = o.z
        o.x += cos(o.yaw) * p.aside
        o.z += sin(o.yaw) * p.aside
        if (full && o.deep < .25) o.y += park.top(o.x, o.z) - park.top(x, z)
      }
      if (o.brake) {
        o.yaw += (p.seed % 2 ? -1 : 1) * o.brake * 1.29
        o.roll *= 1 - o.brake
      }
    }
    if (hurt) {
      // The impulse gives the other skier a new velocity, followed by a
      // frictional slide, then a controlled traverse back onto their line.
      const { span, vx, vz, severe, side } = hit
      const drag = 1.2 + hypot(vx, vz) * 0.063
      const fade = 1 - smooth(hit.pause + 0.6, span, elapsed)
      const d = (1 - Math.exp(-elapsed * drag)) / drag * fade
      o.x += vx * d
      o.z += vz * d
      o.stagger = side * smooth(0, 0.22, elapsed) * fade
      o.drop = severe ? smooth(0.05, 0.6, elapsed) * (1 - smooth(2.1, 3.9, elapsed)) : 0
      o.yaw += o.stagger * (severe ? 1.7 : 0.47)
      o.speed += hypot(vx, vz) * Math.exp(-elapsed * drag) * fade
    }
    if (full && (p.role || hurt || o.brake || o.deep > 0)) {
      const top = park.top(o.x, o.z)
      o.y = o.deep >= .25 || hurt || o.brake ? top : Math.max(top, o.y)
    }
    return o
  }

  const here = {}, prev = {}, ahead = {}
  let lookAt = -Infinity
  // Look along the actual turns, not a ray from the tips of the skis.
  // Test swept relative motion so even fast crossings between samples count.
  function lookAhead(p, run, time, x, z) {
    const q = p.yielding, b = run.b
    if (q && time < q.until + release) {
      // Keep waiting for a stopped player, or match a slower rider still
      // ahead in the same lane. Let go if they turn away or leave the snow.
      if (q.follow && time <= q.until && time > q.until - 0.25) {
        const close = q.depth === 1
          ? (run.x - q.x) ** 2 + (run.z - q.z) ** 2 < 2.25 && abs(run.sole.y - q.y) < 1
          : x * q.dx + z * q.dz < 0 && abs(x * q.dz - z * q.dx) < 1.65 && x * x + z * z < 400 &&
            abs(run.sole.y - park.top(run.x, run.z)) < 1
        if (close) q.until = time + 0.4
      }
      return
    }
    if (here.brake > 0 || here.deep < 0.25 || x * x + z * z < 1.2 ** 2 ||
        z * cos(here.yaw) - x * sin(here.yaw) <= 0) return
    const dt = 0.4
    let u = x, v = z, px = here.x, pz = here.z
    for (let i = 1; i <= 4; i++) {
      sample(p, time + i * dt, ahead)
      const dx = ahead.x - px, dz = ahead.z - pz
      const step = dx * dx + dz * dz
      if (step < 0.64 || step > 225 || ahead.brake || ahead.deep < 0.25) return
      const rx = dx - b.vx * dt, rz = dz - b.vz * dt
      const closing = rx * rx + rz * rz
      const f = closing > 0.04 ? -(u * rx + v * rz) / closing : -1
      if (f >= 0 && f <= 1 && (u + f * rx) ** 2 + (v + f * rz) ** 2 < 1.35 ** 2) {
        const eta = (i - 1 + f) * dt
        if (eta < 0.4 || abs(park.top(px + f * dx, pz + f * dz) - run.sole.y - b.vy * eta) > 1.65) return
        // Set the edge gradually. A late cut-in can still cause a collision.
        const length = Math.sqrt(step), rise = clamp(length / dt * 0.14, 1.35, 2.2)
        const along = (b.vx * dx + b.vz * dz) * dt / step
        const follow = along >= -0.02 && abs(b.vx * dz - b.vz * dx) < 0.8 * length
        const depth = follow ? clamp(1 - along, 0.1, 1) : clamp(1 - along, 0.32, 0.72)
        if (q) p.delay += heldTime(q, time, ahead)
        p.yielding = { at: time, rise, depth, until: time + rise + 0.36, cut: Infinity, follow, dx: dx / length, dz: dz / length,
          x: run.x, y: run.sole.y, z: run.z }
        return
      }
      u += rx
      v += rz
      px = ahead.x
      pz = ahead.z
    }
  }
  function bump(from, run, time, sound) {
    const b = run.b
    if (!b || b.rail || b.air || b.ny < 0.55) return
    const look = time >= lookAt
    if (look) lookAt = time + 0.1
    const reach = look ? 48 : 0.7 + Math.max(abs(from[0] - run.x), abs(from[2] - run.z))
    for (const p of all) {
      if (!enabled(p) || (p.hit && time < p.hit.at + p.hit.span)) continue
      if (!sample(p, time, here, false, run, reach)) continue
      const x = here.x - run.x, z = here.z - run.z
      if (look && abs(x) < 48 && abs(z) < 48 && p.l && !p.l.course) lookAhead(p, run, time, x, z)
      if (abs(x) > 0.7 || abs(z) > 0.7 || x * x + z * z > 0.67 ** 2 || here.deep < 0.2) continue
      const y = park.top(here.x, here.z)
      if (abs(run.sole.y - y) > 0.86) continue
      sample(p, time - 1 / 120, prev)
      if (hypot(here.x - prev.x, here.z - prev.z) > 1.1) continue // looped to the top
      const vx = 120 * (here.x - prev.x), vz = 120 * (here.z - prev.z)
      const other = { vx, vz, vy: -(vx * b.nx + vz * b.nz) / b.ny, mass: p.mass }
      const impact = rebound(b, other, prev.x - from[0], prev.z - from[2])
      if (!impact) continue
      const severe = impact.speed > 6.5
      if (p.hit) p.delay += p.hit.pause + 0.6
      if (p.yielding) p.yielding.cut = Math.min(p.yielding.cut, time)
      p.hit = { ...impact, severe, pause: severe ? 3.35 : 0.22, span: severe ? 6.9 : 3.9, at: time, side: x * b.vz - z * b.vx > 0 ? 1 : -1 }
      run.speed = hypot(b.vx, b.vy, b.vz)
      if (run.speed > 0.1) b.way = atan2(b.vx, -b.vz)
      run.rig = b.way
      b.wobble = clamp(impact.speed / 9)
      if (severe && !run.ride.safe) run.wipeOut(p.kind === 'ski' ? 'Hit a skier' : 'Hit a snowboarder')
      else if (impact.speed > 1) sound?.event('impact', clamp(impact.speed / 13, 0.1, 0.8))
      return impact
    }
  }

  return {
    all, enabled, sample, bump,
    reserve(key) {
      reserved = key === 'bigair' ? 'pipe' : key === 'pro' ? 'rails' : key
      lookAt = -Infinity
      for (const p of all) {
        p.hit = null
        p.yielding = null
        p.delay = 0
      }
    },
    list: time => all.filter(enabled).map(p => ({
      id: p.seed, kind: p.kind, patrol: p.patrol, role: p.role, course: p.l?.course, ...sample(p, time, {}, true),
    })),
  }
}
