// A downhill run is sampled by time, including on a reverse replay seek.
// Coordinates are metres, +Z ahead. The origin lies between the tyre contacts.
import { clamp, mix, smooth } from './world.js'

const { abs, sin, cos, atan, atan2, hypot, max, min, sqrt, PI } = Math
export const passingLane = 1.26,
  axle = 0.615,
  radius = 0.365
const angle = a => atan2(sin(a), cos(a))
const curve = (a, b, m, n, u) => mix(a, b, u * u * (3 - 2 * u)) + u * (1 - u) * (m * (1 - u) - n * u)

// The survey points are unevenly spaced. Follow a smooth tangent through
// each one, including the outside line on a banked bend.
function survey({ points, features }, ground) {
  const last = points.length - 1
  const line = points.map(([x, z]) => ({ x, z, s: 0, travel: 0 }))
  for (const [kind, at, side] of features)
    if (kind === 'berm') {
      for (let i = max(1, at - 6); i <= min(last - 1, at + 6); i++) {
        const dx = points[i + 1][0] - points[i - 1][0],
          dz = points[i + 1][1] - points[i - 1][1]
        const offset = (side * 1.25 * cos(((i - at) * PI) / 12) ** 2) / hypot(dx, dz)
        line[i].x -= offset * dz
        line[i].z += offset * dx
      }
    }
  for (let i = 0; i <= last; i++) {
    const p = line[i],
      a = line[max(i - 1, 0)],
      b = line[min(last, i + 1)]
    p.y = ground(p.x, p.z)
    p.yaw = atan2(b.x - a.x, b.z - a.z)
    p.dx = sin(p.yaw)
    p.dz = cos(p.yaw)
    const step = hypot(p.x - a.x, p.z - a.z)
    p.s = a.s + step
    p.travel = a.travel + hypot(step, p.y - a.y)
  }
  for (let i = 0; i <= last; i++) {
    const p = line[i],
      a = line[max(0, i - 1)],
      b = line[min(last, i + 1)]
    p.slope = (a.y - b.y) / (b.s - a.s)
    p.bend = angle(b.yaw - a.yaw) / (b.s - a.s)
  }
  const gaps = []
  for (const [kind, i, height] of features)
    if (kind === 'jump') {
      const lip = line[i],
        start = lip.s + 0.79,
        end = start + 6.45 + 0.97 * height
      const from = {},
        to = {}
      locate(from, lip, line[i + 1], start)
      let j = i
      while (line[j + 1].s < end) j++
      locate(to, line[j], line[j + 1], end)
      contact(from, ground)
      lift(from, 1, ground)
      contact(to, ground)
      // Solve for the shortest flight time that clears the crest under
      // both tyres. Gently scrub surplus speed before entering this ramp.
      let duration = 0.65
      for (let k = 1; k < 26; k++) {
        const u = k / 26,
          pitch = flightPitch(from, to, u)
        const x = mix(from.x, to.x, u),
          z = mix(from.z, to.z, u)
        for (const side of [-1, 1])
          for (const f of [-axle, axle]) {
            const yaw = from.yaw + angle(to.yaw - from.yaw) * u + side * 0.21 * sin(PI * u) ** 2
            const h = ground(x + f * cos(pitch) * sin(yaw), z + f * cos(pitch) * cos(yaw))
            const rise = h + 0.028 + f * sin(pitch) - mix(from.y, to.y, u)
            if (rise > 0) duration = max(duration, sqrt((2 * rise) / (9.81 * u * (1 - u))))
          }
      }
      // The passing rider also follows a ballistic arc. Its two contact
      // elevations differ, but nothing between them should move that arc.
      for (const p of [from, to]) {
        p.laneY = ground(p.x + passingLane * cos(p.yaw), p.z - passingLane * sin(p.yaw)) - ground(p.x, p.z)
      }
      const gap = { start, end, from, to, index: gaps.length, limit: (end - start) / duration }
      gaps.push(gap)
      for (let k = max(0, i - 4); k <= min(last, j + 4); k++) line[k].gap = gap
    }
  // Each pedalling window contains two complete turns. Gate the entire
  // window together so an approaching bend never resets the feet mid-stroke.
  for (let i = 0; i < last; i++) {
    if (line[i].gap || line[i].slope > 0.28) continue
    let j = i
    while (j <= last && line[j].s - line[i].s < 16 && !line[j].gap && line[j].slope < 0.45) j++
    if (j <= last && line[j].s - line[i].s >= 16) {
      for (let k = i; k < j; k++) line[k].pedals = line[i].s
      i = j + 5
    }
  }
  return line
}

function locate(o, a, b, d) {
  const ds = b.s - a.s,
    u = (d - a.s) / ds
  o.x = curve(a.x, b.x, a.dx * ds, b.dx * ds, u)
  o.z = curve(a.z, b.z, a.dz * ds, b.dz * ds, u)
  o.yaw = a.yaw + angle(b.yaw - a.yaw) * u
  o.pitch = atan(mix(a.slope, b.slope, u))
  o.bend = mix(a.bend, b.bend, u)
  o.distance = mix(a.travel, b.travel, u)
}

// Solve the chord between the tyre patches. On steep sections its horizontal
// projection can be substantially shorter than the wheelbase.
function contact(o, ground) {
  const dx = axle * sin(o.yaw),
    dz = axle * cos(o.yaw)
  let front, back
  for (let k = 0; k < 2; k++) {
    const c = cos(o.pitch)
    front = ground(o.x + dx * c, o.z + dz * c)
    back = ground(o.x - dx * c, o.z - dz * c)
    o.pitch = atan2(back - front, 2 * axle * c)
  }
  const mid = (front + back) * 0.5
  const bump = mid - ground(o.x, o.z)
  o.ridge = max(0, -bump)
  o.y = mid + 0.006 + o.ridge
  return bump
}

// Pull up on the bars around the rolling rear tyre.
function lift(o, pop, ground) {
  const pitch = o.pitch - 0.21 * pop
  const d = axle * cos(pitch)
  o.y = ground(o.x - d * sin(o.yaw), o.z - d * cos(o.yaw)) + 0.006 + o.ridge - axle * sin(pitch)
  o.pitch = pitch
}

function flightPitch(from, to, u) {
  return mix(from.pitch, to.pitch, smooth(0, 1, u)) - 0.117 * sin(2 * PI * u)
}

// Limit cornering speed, accelerate down the grade and work backwards
// through the bends to find the last point at which the rider must brake.
function timing(line, pace) {
  const speed = new Float32Array(line.length),
    time = new Float64Array(line.length)
  for (let i = 0; i < line.length; i++) {
    const { slope, bend, gap } = line[i]
    const grip = sqrt(6.3 / max(0.02, abs(bend)))
    speed[i] = gap ? min(pace, gap.limit) : min(grip, pace * clamp(0.89 + 0.41 * slope, 0.79, 1.21))
  }
  for (let i = line.length - 2; i >= 0; i--) speed[i] = min(speed[i], sqrt(speed[i + 1] ** 2 + 8.4 * (line[i + 1].s - line[i].s)))
  for (let i = 1; i < line.length; i++) {
    const d = line[i].s - line[i - 1].s
    const force = clamp(1.45 + 7 * line[i - 1].slope, 0.65, 4.9)
    speed[i] = min(speed[i], sqrt(speed[i - 1] ** 2 + 2 * force * d))
    time[i] = time[i - 1] + (2 * d) / (speed[i - 1] + speed[i])
  }
  return { speed, time }
}

function descent(line, ground, id) {
  const pace = 8.05 + ((id * 7) % 5) * 0.53
  const { time, speed } = timing(line, pace)
  const braking = speed.map((v, i) => (i && i + 1 < speed.length ? clamp((speed[i - 1] - speed[i + 1]) / (time[i + 1] - time[i - 1]) / 4.2) : 0))
  const period = time.at(-1)
  // A taller launch can change the route time enough to put a rider
  // mid-whip at the start of a run. Stage the group on the ground.
  let lag = (period * (id % 5)) / 5
  let k = time.findIndex(t => t >= lag)
  while (line[k]?.gap && k + 1 < line.length) lag = time[++k]
  const o = { id }
  const foot = id % 3 === 2 ? -1 : 1
  function at(clock, eye, range) {
    const t = (((clock + lag) % period) + period) % period
    let i = 0,
      j = line.length - 1
    while (j - i > 1) {
      const k = (i + j) >> 1
      if (time[k] <= t) i = k
      else j = k
    }
    const a = line[i],
      b = line[j],
      dt = t - time[i]
    const accel = (speed[j] - speed[i]) / (time[j] - time[i])
    const v = speed[i] + accel * dt,
      d = a.s + (speed[i] + v) * 0.5 * dt
    locate(o, a, b, d)
    if (eye && (o.x - eye.x) ** 2 + (o.z - eye.z) ** 2 > range * range) return null
    const gap = a.gap || b.gap
    const off = gap ? (d - gap.start) / v : Infinity
    const down = gap ? (d - gap.end) / v : Infinity
    const load = smooth(-0.62, -0.32, off) * smooth(-0.06, -0.32, off)
    const pop = smooth(-0.28, 0, off) * smooth(0.32, 0, off)
    const land = smooth(-0.045, 0.102, down) * smooth(0.48, 0.102, down)
    const flying = off > 0 && down < 0
    o.air = flying ? off / (off - down) : 0
    o.laneY = flying ? mix(gap.from.laneY, gap.to.laneY, o.air) : 0
    const tuck = sin(PI * o.air) ** 2
    let bump = 0
    if (flying) {
      // The centre follows a ballistic arc to the actual downslope, instead
      // of carrying every ripple in the terrain through the air.
      const { from, to, index } = gap,
        u = o.air
      o.x = mix(from.x, to.x, u)
      o.z = mix(from.z, to.z, u)
      o.y = mix(from.y, to.y, u) - 0.5 * 9.81 * off * down
      o.pitch = flightPitch(from, to, u)
      o.ridge = 0
      const whip = sin(id * 5.3 + index * 2.1) * tuck
      o.yaw = from.yaw + angle(to.yaw - from.yaw) * u + 0.21 * whip
      o.bend += 0.043 * whip
    } else {
      bump = contact(o, ground)
      if (off < 0 && pop) lift(o, pop, ground)
    }
    o.speed = v
    o.lean = clamp(-atan((v * v * o.bend) / 9.81), -0.55, 0.55)
    o.steer = clamp(2 * axle * o.bend, -0.26, 0.26) - 0.13 * tuck * foot
    o.brake = mix(braking[i], braking[j], dt / (time[j] - time[i]))
    o.compress = clamp(0.55 * load + 0.87 * land + 3 * bump - 0.39 * pop - 0.42 * tuck, -0.45, 1)
    o.crouch = 0.62 * load + land - 0.34 * pop + 0.58 * tuck + 0.24 * abs(o.lean) + 0.36 * o.compress
    // Two power strokes on flatter sections, return to level pedals before
    // a lip and hold the outside foot lower through the turn.
    const pedals = a.pedals === undefined ? 0 : smooth(0, 16, d - a.pedals)
    o.crank = (foot < 0 ? PI : 0) + foot * 0.82 * o.lean + 4 * PI * pedals
    return o
  }
  return { id, at, period, ground }
}

export function planRiders(places, trail, world) {
  const ground = (x, z) => max(world.height(x, z), trail(x, z))
  return places.trails.flatMap((path, i) => {
    const line = survey(path, ground)
    return Array.from({ length: 5 }, (_, k) => descent(line, ground, 5 * i + k))
  })
}
