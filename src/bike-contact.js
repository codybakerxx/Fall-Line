// Use the same downhill clock for physics, drawing and reverse replay.
import { Euler, Quaternion, Vector3 } from 'three'
import { axle, passingLane, radius } from './bikes.js'
import { pose as pilotPose } from './lift-contact.js'
import { launch } from './flight.js'
import { clamp, mix, smooth } from './world.js'

const { abs, cos, hypot, min, max, sin } = Math
const dt = 1 / 120,
  release = 1.65

// Integral of smoothstep. A stationary bike stays on the exact same patch
// of tread, including both contact points, wheel spin and crank angle.
const slow = u => u * u * u * (1 - u / 2)
function clock(q, time) {
  if (!q) return time
  const t = time - q.at
  if (t < q.rise) return q.start + t - q.rise * slow(t / q.rise)
  const s = max(0, time - q.until)
  return q.start + q.rise / 2 + (s < release ? release * slow(s / release) : s - release / 2)
}

function cyclist(route) {
  let passing = false, lead = 0
  const stops = [],
    impacts = []
  function at(time, eye, range) {
    let i = stops.length - 1
    while (i >= 0 && time < stops[i].at) i--
    const q = stops[i],
      o = route.at(clock(q, time) + lead, eye, range)
    if (!o) return null
    // Leave the centre for faster riders. Shift the entire line, including
    // the two ends of a jump, so the moving bike and collider agree.
    if (passing) {
      const old = o.air ? 0 : route.ground(o.x, o.z)
      // A high whip can put the rider's shoulder half a metre closer
      // than their tyres. Leave room to pass through to the landing.
      const lane = passingLane + 0.32 * sin(Math.PI * o.air) ** 2
      o.x += lane * cos(o.yaw)
      o.z -= lane * sin(o.yaw)
      o.y += o.air ? o.laneY : route.ground(o.x, o.z) - old
    }
    if (q && time < q.until + release) {
      const brake = smooth(0, q.rise, time - q.at) * smooth(release, 0, time - q.until)
      o.speed *= 1 - brake
      o.lean *= (1 - brake) ** 2
      o.brake = mix(o.brake, 1, brake)
    }
    // Even when already braking, or committed to a jump, react to a hit.
    i = impacts.length - 1
    while (i >= 0 && time < impacts[i].at) i--
    const hit = impacts[i]
    if (hit && time < hit.at + 1.1) {
      const wobble = hit.strength * smooth(0, 0.16, time - hit.at) * smooth(1.1, 0.2, time - hit.at)
      o.lean += hit.side * 0.44 * wobble
      o.steer -= hit.side * 0.27 * wobble
      o.crouch += 0.8 * wobble
    }
    return o
  }
  function lane(on, start) {
    passing = on
    if (start) lead = on && route.id % 5 === 0 ? 3.1 : 0
  }
  return { ...route, stops, impacts, at, lane }
}

// Search the surveyed turns for a crossing, including the moving pilot's
// path between predictions. Leave room to get back up to speed before a lip.
function yieldTo(r, here, run, from, time) {
  const q = r.stops.at(-1)
  if (q && time < q.until + release) {
    // A walker coming *towards* the stopped bike still blocks its way.
    if (time < q.until && time > q.until - 0.22) {
      const dx = here.x - q.x,
        dz = here.z - q.z
      const u = clamp(((run.x - q.x) * dx + (run.z - q.z) * dz) / max(0.01, dx * dx + dz * dz))
      if (abs(run.y - mix(q.y, here.y + 0.96, u)) < 1.5 && (run.x - q.x - u * dx) ** 2 + (run.z - q.z - u * dz) ** 2 < 2.25) q.until = time + 0.4
    }
    return
  }
  let x = here.x - run.x,
    y = here.y - run.y + 0.96,
    z = here.z - run.z
  if (here.air || x * sin(here.yaw) + z * cos(here.yaw) >= 0) return
  const vx = (run.x - from[0]) / dt,
    vy = (run.y - from[1]) / dt,
    vz = (run.z - from[2]) / dt
  const pace = here.speed,
    step = 0.25
  let lip = Infinity,
    eta = Infinity,
    distance = here.distance
  for (let t = step; t <= 3; t += step) {
    const p = r.at(time + t)
    if (p.distance < distance) break // back at the trailhead
    distance = p.distance
    if (p.air) lip = min(lip, t - step)
    if (eta < Infinity) {
      if (lip < Infinity || t >= 2) break
      continue
    }
    const dx = p.x - run.x - vx * t - x,
      dz = p.z - run.z - vz * t - z
    const dy = p.y - run.y + 0.96 - vy * t - y
    const u = clamp(-(x * dx + z * dz) / max(0.001, dx * dx + dz * dz))
    if ((x + dx * u) ** 2 + (z + dz * u) ** 2 < 1.45 ** 2 && abs(y + dy * u) < 1.45) {
      eta = t - step * (1 - u)
    }
    x += dx
    y += dy
    z += dz
  }
  if (eta < 0.35 || eta > (lip <= eta ? 3 : 1.5)) return
  const rise = min(2.3, pace * 0.22, 2 * (eta - 0.27), 2 * lip - release - 0.1)
  if (rise < 0.35) return
  r.stops.push({ at: time, start: clock(q, time), rise, until: time + rise + 0.28, x: run.x, y: run.y, z: run.z })
}

// Work in the bike's moving frame. Thin tyre discs, the crank, grips, hips,
// chest and helmet have separate extents. A wing can brush the rider while
// the pilot's centre misses, or pass over a wheel without hitting the bars.
const parts = [
  [radius, -axle, 0.053, radius, radius],
  [radius, axle, 0.053, radius, radius],
  [0.5, -0.1, 0.18, 0.33, 0.38],
  [0.98, 0.32, 0.4, 0.1, 0.12],
  [0.95, -0.24, 0.22, 0.29, 0.3],
  [1.21, -0.03, 0.25, 0.27, 0.32],
  [1.45, 0.21, 0.17, 0.2, 0.21],
]
const rot = new Euler(),
  before = new Quaternion(),
  turn = new Quaternion()
const a = new Vector3(),
  b = new Vector3(),
  normal = new Vector3()
function sweep(points, count, from, run, prev, now) {
  before.setFromEuler(rot.set(prev.pitch, prev.yaw, prev.lean, 'YXZ')).invert()
  turn.setFromEuler(rot.set(now.pitch, now.yaw, now.lean, 'YXZ')).invert()
  const dx = from[0] - run.x - prev.x,
    dy = from[1] - run.y - prev.y + prev.ridge,
    dz = from[2] - run.z - prev.z
  let hit
  for (let i = 0; i < count; i++) {
    const p = points[i],
      r = p.radius
    b.set(p.x + dx, p.y + dy, p.z + dz).applyQuaternion(before)
    a.set(p.x - now.x, p.y - now.y + now.ridge, p.z - now.z)
      .applyQuaternion(turn)
      .sub(b)
    for (const [h, f, width, height, length] of parts) {
      const sx = width + r,
        sy = height + r,
        sz = length + r
      const x = b.x / sx,
        y = (b.y - h) / sy,
        z = (b.z - f) / sz
      const u = a.x / sx,
        v = a.y / sy,
        w = a.z / sz
      const dot = x * u + y * v + z * w
      if (dot >= 0) continue
      const speed2 = u * u + v * v + w * w
      const discr = dot * dot - speed2 * (x * x + y * y + z * z - 1)
      if (discr < 0) continue
      const t = max(0, (-dot - Math.sqrt(discr)) / speed2)
      if (t > 1 || (hit && t > hit.t)) continue
      normal.set((x + t * u) / sx, (y + t * v) / sy, (z + t * w) / sz).normalize()
      const speed = -normal.dot(a) / dt
      if (speed < 0.001 || (t === hit?.t && speed < hit.speed)) continue
      normal.applyEuler(rot)
      hit = { t, speed, nx: normal.x, ny: normal.y, nz: normal.z }
    }
  }
  return hit
}

function respond(h, from, run, sound) {
  const air = run.mode === 'air',
    board = run.mode === 'board'
  const bike = run.mode === 'bike' && run.bike
  const hard = h.speed > (air ? 4.4 : 6.5) && !(board && run.ride.safe) && !bike?.safe
  const grounded = !air && !board && !bike && run.mode !== 'hop'
  const shove = hard ? 0 : (h.speed * dt * (1 - h.t) + 0.001) / (grounded ? max(0.5, 1 - h.ny ** 2) : 1)
  const t = hard ? h.t : 1
  run.x = mix(from[0], run.x, t) + h.nx * shove
  run.z = mix(from[2], run.z, t) + h.nz * shove
  if (air || board || bike || run.mode === 'hop' || hard) run.y = mix(from[1], run.y, t) + h.ny * shove
  if (board || bike) Object.assign(bike || run.sole, { x: run.x, y: run.y - 0.96, z: run.z })
  if (hard) {
    const reason = 'Hit a mountain biker'
    if (bike) {
      bike.crash = reason
      run.bikeCrash(reason)
    } else if (board) run.wipeOut(reason)
    else {
      if (!air) {
        run.f = Object.assign(launch(run.speed), { yaw: run.yaw, vy: run.leap?.vy ?? 0 })
        run.touch = null
      }
      run.crash(reason)
    }
    return
  }
  if (air || board || bike) {
    const u = bike || (air ? run.f : run.b)
    const vx = (air ? sin(u.yaw) * u.speed : u.vx) + h.speed * h.nx
    const vz = (air ? -cos(u.yaw) * u.speed : u.vz) + h.speed * h.nz
    u.vy += h.speed * h.ny
    run.speed = hypot(vx, u.vy, vz)
    if (air) {
      u.speed = hypot(vx, vz)
      if (u.speed > 0.1) u.yaw = run.yaw = Math.atan2(vx, -vz)
    } else {
      u.vx = vx
      u.vz = vz
      if (bike) bike.speed = run.speed
      else u.wobble = clamp(h.speed / 9)
    }
  } else {
    run.speed = max(0, run.speed - h.speed)
    if (run.leap && run.leap.vy * h.ny < 0) run.leap.vy = 0
  }
  if (h.speed > 0.65) sound?.event('impact', clamp(h.speed / 13, 0.1, 0.8))
}

export function bikeContact(descents, trails) {
  const riders = descents.map(cyclist),
    near = [],
    points = [],
    now = {}
  // Bounds include the prediction distance. Outside bike country even the
  // low-frequency search doesn't need to sample a single descent.
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  for (const trail of trails)
    for (const [x, z] of trail.points) {
      left = min(left, x - 46)
      right = max(right, x + 46)
      top = min(top, z - 46)
      bottom = max(bottom, z + 46)
    }
  let next, lastX, lastZ, heard, passing
  function clear() {
    for (const r of riders) {
      r.stops.length = r.impacts.length = 0
      r.lane(false, true)
    }
    passing = false
    near.length = 0
    next = heard = -Infinity
  }
  clear()
  function lane(on, start = true) {
    passing = on
    for (const r of riders) r.lane(on, start)
    next = -Infinity
  }
  function bump(from, run, time, sound) {
    const { x, y, z, mode } = run
    if (x < left || x > right || z < top || z > bottom || mode === 'chair' || mode === 'ride' || mode === 'crashed') return
    if (passing !== (mode === 'bike')) lane(mode === 'bike', false)
    if (time >= next || abs(x - lastX) + abs(z - lastZ) > 8) {
      next = time + 0.1
      lastX = x
      lastZ = z
      near.length = 0
      for (const r of riders) {
        const o = r.at(time, run, 44)
        if (!o) continue
        if ((x - o.x) ** 2 + (z - o.z) ** 2 < 16 ** 2) near.push(r)
        if (mode !== 'air') yieldTo(r, o, run, from, time)
      }
    }
    let hit, bike, count
    for (const r of near) {
      const o = r.at(time, run, 4)
      if (!o || abs(o.y + 0.8 - y) > 4) continue
      // Each route reuses one pose object for all samples.
      Object.assign(now, o)
      const old = r.at(time - dt)
      if (old.distance > now.distance) continue
      count ??= pilotPose(points, run, mode, time, false)
      const h = sweep(points, count, from, run, old, now)
      if (!h || (hit && h.t >= hit.t)) continue
      if (mode === 'walk') h.speed = min(h.speed, hypot(x - from[0], z - from[2]) / dt + now.speed)
      h.side = h.nx * cos(now.yaw) - h.nz * sin(now.yaw) > 0 ? 1 : -1
      hit = h
      bike = r
    }
    if (!hit) return
    const q = bike.stops.at(-1)
    if ((!q || time > q.until + release) && !bike.at(time).air && !bike.at(time + 0.5).air && !bike.at(time + 1).air)
      bike.stops.push({ at: time, start: clock(q, time), rise: 0.3, until: time + 1.2, x, y, z })
    const last = bike.impacts.at(-1)
    if (hit.speed > 0.65 && (!last || time - last.at > 1.1)) bike.impacts.push({ at: time, side: hit.side, strength: clamp(hit.speed / 6.5) })
    const tap = time - heard > 0.18
    respond(hit, from, run, tap ? sound : null)
    if (tap && hit.speed > 0.65) heard = time
    return hit
  }
  return { riders, clear, lane, bump }
}
