import { clamp } from './world.js'
import { fresh } from './board.js'
import { raceClearing } from './park-grade.js'

// Everybody else on the mountain. They ride the very snow he does: each of a
// dozen lines is ridden once with the same physics while the game loads, and
// then followed again and again by riders who set out a little apart.
const { abs, atan2, cos, hypot, max, min, sin, PI } = Math
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI))
export const RATE = 10 // frames kept for every second
const turned = (a) => Math.max(-3.1415, Math.min(3.1415, wrap(a)))
// What is kept of each frame: name, steps per unit, middle of its range.
export const FORM = [['x', 20, -3300], ['y', 18, 1200], ['z', 14, -2250], ['yaw', 10000, 0], ['pitch', 10000, 0], ['roll', 10000, 0], ['deep', 100, 0]]

// Steers down a line of points. `weave` metres to either side, once in `wave`
// metres, no faster than `most`. At a lip he springs, with `turns` halves of a
// spin wound up and maybe a grab.
export function rider(ride, line, { weave = 0, wave = 40, most = 14, turns = () => 0, grab = () => false, flip = () => 0, lips = [], phase = 0 } = {}) {
  const at = [0]
  for (let i = 1; i < line.length; i++) at.push(at[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
  const long = at.at(-1),
    point = (d, side) => {
      d = clamp(d, 0, long - 0.01)
      let i = 1
      while (at[i] < d) i++
      const [ax, az] = line[i - 1],
        [bx, bz] = line[i],
        l = at[i] - at[i - 1],
        t = (d - at[i - 1]) / l
      return [ax + (bx - ax) * t - ((bz - az) / l) * side, az + (bz - az) * t + ((bx - ax) / l) * side]
    }
  let d = 0,
    load = 0,
    jumps = 0
  const near = (r) => {
    // How far along he is: the nearest point a little ahead of the last one.
    let best = d,
      least = Infinity
    for (let k = d - 2; k < d + 14; k += 0.5) {
      const [x, z] = point(k, 0),
        q = hypot(x - r.x, z - r.z)
      if (q < least) (least = q), (best = k)
    }
    return best
  }
  return {
    get along() {
      return d
    },
    long,
    drive(r) {
      const { b } = r,
        v = hypot(b.vx, b.vz)
      d = max(d, near(r))
      const ahead = 5 + v * 0.75,
        lip = lips.find((l) => l > d - 0.5),
        jump = lip !== undefined && lip - d < 26,
        side = jump ? 0 : weave * sin(((d + ahead) / wave) * 2 * PI + phase)
      const [tx, tz] = point(d + ahead, side),
        go = v > 1 ? atan2(b.vx, -b.vz) : r.yaw,
        err = wrap(atan2(tx - r.x, r.z - tz) - go)
      if (b.air) {
        // Turn until the last bit, then let go and look for the snow.
        const want = turns(jumps - 1) * PI,
          togo = want - b.spin,
          over = flip(jumps - 1) * 2 * PI - b.flip,
          left = ride.left(r)
        load = 0
        // Off the lip first. Only a fresh push counts.
        if (b.air < 0.03) return { x: 0, y: 0, jump: false, grab: false }
        return { x: abs(togo) > 0.7 && left > 0.4 ? Math.sign(togo) : 0, y: abs(over) > 1.1 && left > 0.35 ? -Math.sign(over) : 0, jump: false, grab: b.air > 0.18 && left > 0.32 && grab(jumps - 1) }
      }
      if (b.rail) return { x: 0, y: 0, jump: false, grab: false }
      let spring = false,
        wind = 0
      if (jump && lip - d < v * 0.5) {
        spring = lip - d > v * 0.03 + 0.35
        wind = clamp(turns(jumps) * 0.7, -1, 1)
        if (load && !spring) jumps++
        load = spring
      }
      const x = clamp(err * 2.6 - b.rate * 0.25, -1, 1)
      return { x: spring && lip - d < 1.6 ? wind : x, y: v > most ? clamp(-(v - most) / 3 - 0.25, -1, 0) : v < 2.5 ? 0.8 : v < most * 0.7 ? 0.5 : 0, jump: spring, grab: false }
    },
  }
}

// Ride a line from its top. Frames of x, y, z, heading, pitch, lean, and
// whether he is in the snow, all relative to nothing: plain metres.
export function record(ride, line, how = {}, { seconds = 400, dt = 1 / 120 } = {}) {
  const pilot = rider(ride, line, how),
    yaw = atan2(line[1][0] - line[0][0], line[0][1] - line[1][1]),
    r = { x: line[0][0], z: line[0][1], y: ride.ground(...line[0]), yaw, b: fresh(yaw) }
  r.b.vx = sin(yaw) * 5
  r.b.vz = -cos(yaw) * 5
  const frames = [],
    tricks = [],
    every = Math.round(1 / RATE / dt)
  let why = ''
  for (let i = 0; i < seconds / dt; i++) {
    if (i % every === 0) {
      const { b } = r
      // Pitch and lean of the board on the slope it is on, or in the air.
      const s = sin(r.yaw),
        c = cos(r.yaw),
        flat = b.air ? b.tilt : [b.nx, b.ny, b.nz],
        k = b.air ? max(0, 1 - b.air * 1.2) : 1,
        pitch = atan2(flat[0] * s - flat[2] * c, flat[1]) * k - b.flip,
        roll = atan2(flat[0] * c + flat[2] * s, flat[1]) * k
      // In the air his somersault goes over the way he flies, whatever way he faces.
      const face = b.air ? cos(b.base + b.spin - b.way) : 1
      frames.push([r.x, r.y - b.sink, r.z, turned(r.yaw), turned((b.air ? pitch + b.flip - b.flip * face : pitch)), turned(roll + (b.air || b.rail ? 0 : b.edge * 0.55)), b.air || b.rail ? 0 : 0.3 + 0.35 * abs(b.edge) + 0.35 * b.deep, hypot(b.vx, b.vz)])
    }
    const what = ride.step(r, dt, pilot.drive(r))
    if (r.b.done) {
      if (r.b.parts.length) tricks.push(r.b.parts.map((p) => p.name).join(' + '))
      r.b.parts = []
      r.b.done = null
    }
    if (what && !['air', 'land', 'rail', 'off'].includes(what)) {
      why = what
      break
    }
    if (pilot.along > pilot.long - 6) break
  }
  return { frames, tricks, why, along: pilot.along, long: pilot.long, r }
}

// Undo what tools/riders.mjs packed.
export function unpack(bytes, table, park) {
  const C = FORM.length,
    { n } = table,
    size = n * C,
    data = new Float32Array(size)
  FORM.forEach(([, k, zero], c) => {
    let v = 0
    for (let i = 0; i < n; i++) {
      const z = bytes[c * n + i] | (bytes[size + c * n + i] << 8)
      v = ((v + ((z >>> 1) ^ -(z & 1))) << 16) >> 16
      data[i * C + c] = v / k + zero
    }
  })
  // Keep the measured line when the snowcats regrade the ground below
  // it. Carry the same change in elevation between takeoff and touchdown.
  const crossings = new Set()
  if (park) for (const line of table.lines) {
    let last = line.from, change = 0
    for (let i = line.from; i < line.from + line.n; i++) {
      const j = i * C, x = data[j], z = data[j + 2]
      if (!line.course && raceClearing(x, z, 4)) crossings.add(line)
      if (data[j + 6] < 0.1 && i < line.from + line.n - 1) continue
      const dy = raceClearing(x, z, 30) ? park.top(x, z) - data[j + 1] : 0
      if (change || dy) for (let k = last + 1; k < i; k++) {
        const a = k * C
        data[a + 1] = max(park.top(data[a], data[a + 2]), data[a + 1] + change + (dy - change) * (k - last) / (i - last))
      }
      data[j + 1] += dy
      last = i
      change = dy
    }
  }
  return { data, rate: table.rate, lines: table.lines, crossings }
}
// Where somebody on line `l` is, `t` seconds after he set out.
export function follow({ data, rate }, l, t, out = {}) {
  const C = FORM.length,
    f = clamp(t * rate, 0, l.n - 1.001),
    i = Math.floor(f),
    u = f - i,
    a = (l.from + i) * C,
    b = a + C,
    step = u * (1 - u)
  for (let c = 0; c < C; c++) {
    const p = data[a + c], q = data[b + c]
    let d = q - p
    if (!step || c === 6) {
      out[FORM[c][0]] = p + d * u
      continue
    }
    // Cubic tangents remove the 10 Hz steps in velocity and joint angles.
    // Stop the tangent at an extremum so the curve stays inside the two
    // measured samples (and their traffic bounds), even on a tight turn.
    let left = i ? p - data[a - C + c] : d
    let right = i < l.n - 2 ? data[b + C + c] - q : d
    if (c >= 3) {
      left = wrap(left)
      right = wrap(right)
      d = wrap(d)
    }
    const m = left * d > 0 ? 2 * left * d / (left + d) : 0
    const n = right * d > 0 ? 2 * right * d / (right + d) : 0
    out[FORM[c][0]] = p + d * u + step * ((m - d) * (1 - u) - (n - d) * u)
  }
  return out
}
