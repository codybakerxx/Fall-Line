import { smooth, clamp } from './world.js'

// The floor meets a circular transition tangentially. Finish with a short,
// nearly vertical extension rather than a singular slope right at the lip.
const radius = 6.1, angle = 1.32
const sine = Math.sin(angle), cosine = Math.cos(angle)
const bend = radius * sine, rise = radius * (1 - cosine)
const tangent = Math.tan(angle)
export function pipe({ long, tall }) {
  const rim = 10, deck = 11.8, half = 14.7
  const flat = rim - bend - (tall - rise) / tangent
  function wall(u) {
    const a = Math.abs(u), d = a - flat
    if (d <= 0) return 0
    if (d < bend) return radius - Math.sqrt(radius * radius - d * d)
    if (a < rim) return rise + (d - bend) * tangent
    return tall * smooth(half, deck, a)
  }
  function slope(u, q = long) {
    const d = Math.abs(u) - flat
    const regular = d <= 0 ? 0 : Math.sign(u) * (d < bend ? d / Math.sqrt(radius * radius - d * d) : tangent)
    return q < 27 ? regular + smooth(27, 18, q) * (entry(u, true) - regular) : regular
  }
  // Mill a rounded shoulder at the head of each bank. A Hermite section
  // meets both the floor and the deck level. Its derivative steers the
  // bases round the very same curve that the snow mesh displays.
  function entry(u, derivative) {
    const t = clamp((Math.abs(u) - flat) / (rim - flat))
    return derivative ? Math.sign(u) * tall * 6 * t * (1 - t) / (rim - flat) : tall * t * t * (3 - 2 * t)
  }
  const taper = q => smooth(0, 14, q) * smooth(0, 21, long - q)
  // Every rendered row uses the same 76 transverse vertices. Cache only
  // those fixed sections. Rider contact always uses its actual coordinate.
  const columns = 75, section = new Float64Array(columns + 1), shoulder = new Float64Array(columns + 1)
  for (let i = 0; i <= columns; i++) {
    const u = -half + (2 * half * i) / columns
    section[i] = wall(u)
    shoulder[i] = Math.abs(u) < rim ? entry(u, false) - section[i] : 0
  }
  return {
    // 75 columns place the last upright sample at ±9.996 m. A coarser
    // fraction of the wall under the lip must not cut across the deck.
    slope, taper, from: 0, to: long, half, fine: 2 * half / 75, rim, tall,
    column(q, i, n) {
      if (n !== columns) return this.h(q, -half + (2 * half * i) / n)
      return (q < 27 ? section[i] + smooth(27, 18, q) * shoulder[i] : section[i]) * taper(q)
    },
    h(q, u) {
      const h = wall(u)
      return (q < 27 && Math.abs(u) < rim ? h + smooth(27, 18, q) * (entry(u, false) - h) : h) * taper(q)
    },
  }
}

// Resolve speed in two perpendicular directions on the snow. One follows
// the fall line, the other the arc of the transition. Horizontal steering
// alone gives away almost all the cross-pipe speed as the base turns up.
export function ridePipe(ride, r, p, dt, jump, was) {
  const b = r.b, u = (r.x - p.x) * p.c + (r.z - p.z) * p.s,
    q = (r.x - p.x) * p.s - (r.z - p.z) * p.c
  const entering = q < 14 && q > -37 && b.pipeAssist
  if ((!entering && q < 14) || q > p.to - 13 || Math.abs(u) > p.rim || b.revert || b.launch) return
  const downhill = b.vx * p.s - b.vz * p.c, cross = b.vx * p.c + b.vz * p.s
  if (downhill < 2) return
  const side = Math.sign(u), bank = Math.abs(u)
  const release = !jump && was > 0.02
  // Choose the bank to ride up on the approach. Commit before the two
  // shoulders diverge. The opposite wall is the first one to launch from.
  // Coming from Big Air without the assist still leaves the centre open.
  if (b.brake > 0.5 || (!entering && b.pipeTarget * b.edge < -0.45)) b.pipeAssist = false
  if (!b.pipeAssist) b.pipeTarget = 0
  else if (entering) {
    if (q < -22 && Math.abs(b.edge) > 0.18) b.pipeTarget = -Math.sign(b.edge)
    else if (!b.pipeTarget) b.pipeTarget = bank > 1 ? -side : 1
  } else if (!b.pipeTarget) b.pipeTarget = 1
  const grade = -(b.nx * p.s - b.nz * p.c) / b.ny,
    c = 1 / Math.hypot(1, grade), s = c * grade,
    wall = c * p.taper(q), k = p.slope(u, q) * wall,
    a = 1 / Math.hypot(1, k)
  let along = downhill * c + b.vy * s + 9.81 * -s * dt,
    round = (cross + k * (b.vy * c - downhill * s)) * a - 9.81 * c * k * a * dt
  // A short climb can roll back without ever crossing the lip. Follow
  // the returning edge instead of pulling the rider up the same wall.
  if (!entering && bank > 3.6 && side * round < 0) {
    if (b.pipeAssist) b.pipeTarget = -side
    b.pump = null
  }
  if (release) {
    // Only wind up for a lip air while climbing with enough speed to
    // reach it. Everywhere else let the ordinary jump actually fire.
    const push = 0.9 + 1.85 * was, rise = p.h(q, p.rim) - p.h(q, u)
    if (entering || bank < 4 || side * round <= 0 || (Math.abs(round) + push) ** 2 < 2 * 9.81 * c * rise) return
    round += side * push
    b.pump = { wind: b.wind * was, load: was, at: b.time }
  }
  // Roll over to the next edge as the transition flattens out. Trim
  // the line with either edge, leave a straight runout at the bottom.
  const runningOut = q > p.to - 46
  // Carry more of the drop across the channel into the first hit.
  const traverse = 1.09 + (b.pipeAssist ? 0.18 * smooth(14, 19, q) * smooth(33, 24, q) : 0)
  // A manual line follows the live stick. A momentary push must never
  // latch a target wall or drown out a later change of direction.
  let lineAngle = b.pipeTarget ? b.pipeTarget * traverse + b.edge * 0.06 : b.edge * 1.15
  if (entering && b.pipeTarget) {
    // Track the tangent into the dyed lip, easing the edge over just
    // before the crest. Integrate the turn, never snap to the guide.
    const t = clamp((q + 36) / 35), bankAt = -b.pipeTarget * (p.rim - 0.62)
    const aim = Math.atan((bankAt * t * t * (3 - 2 * t) - u) / 4 + bankAt * 6 * t * (1 - t) / 35)
    lineAngle = aim + (lineAngle - aim) * smooth(10, 15, q)
  } else if (runningOut) lineAngle = -Math.atan(u / 7)
  let drive = Math.max(smooth(7.7, 3.6, bank), b.pipeAssist ? smooth(21, 15, q) : 0)
  if (!b.pipeAssist && !runningOut) {
    // A rider can turn down a steep face, but can't hold an uphill
    // edge against gravity once the bases start to slide back down.
    if (side * b.edge < 0) drive = Math.max(drive, 0.22)
    else if (side * round < 0) drive *= smooth(4.8, 2.5, bank)
  }
  const speed = Math.hypot(along, round),
    bearing = Math.atan2(round, along),
    steering = clamp((lineAngle - bearing) * (entering ? 9.6 : 5.8), -1.85, 1.85) * (entering ? 1 : drive) *
      (b.pipeTarget || runningOut ? 1 : Math.abs(b.edge)),
    turn = bearing + steering * dt,
    drag = 0.20 + 0.006 * speed * speed + 1.4 * Math.max(0, speed - 16) + 8 * b.brake,
    v = Math.max(0, speed - drag * dt)
  along = v * Math.cos(turn)
  round = v * Math.sin(turn)
  // Walk the arc by its midpoint. Project to world space at the new
  // tangent, retaining the downhill component separately.
  const halfStep = u + 0.5 * dt * round * a,
    next = u + dt * round / Math.hypot(1, p.slope(halfStep, q) * wall),
    kn = p.slope(next, q) * wall, cn = 1 / Math.hypot(1, kn), sn = kn * cn,
    dq = dt * (along * c - round * s * (k * a + sn) / 2)
  const x = r.x + (next - u) * p.c + dq * p.s, z = r.z + (next - u) * p.s - dq * p.c
  const y = ride.ground(x, z)
  if (ride.obstruction(r, x, y, z)) return ride.fall(r, 'Hit something solid')
  r.x = x
  r.y = y
  r.z = z
  ride.normal(b, x, z, 0.08)
  const forward = along * c - round * sn * s
  let horizontal = round * cn, reserve, riseAtLip
  b.vy = along * s + round * sn * c
  const exit = !entering && Math.abs(next) >= p.rim - 0.15 && side * round > 0
  if (exit) {
    if (b.pipeAssist) b.pipeTarget = -side
    riseAtLip = b.vy / Math.hypot(forward, horizontal)
    // Extend off the inside edge. Cross the lip nearly vertically and
    // touch down just inside the same wall, not on the service deck.
    horizontal = -side * 0.52
    // Check extension when the far wall starts to taper. Leave space
    // to land on the transition before the flat run-out underneath it.
    const room = Math.max(0.15, (p.to - 21 - q) / forward)
    const high = Math.max(1, Math.min(12.6, 4.90 * room - 4 / room))
    b.vy = Math.min(b.vy + 0.7, high + forward * grade)
    reserve = high + forward * grade - b.vy
  }
  b.vx = forward * p.s + horizontal * p.c
  b.vz = horizontal * p.s - forward * p.c
  const aim = Math.atan2(b.vx, -b.vz) + (b.switch ? Math.PI : 0)
  r.yaw += Math.atan2(Math.sin(aim - r.yaw), Math.cos(aim - r.yaw)) * (exit ? 1 : 1 - Math.exp(-20 * dt))
  b.rate = b.slip = b.scrape = 0
  b.bend = steering
  b.lean += ((b.switch ? -1 : 1) * steering * 0.33 - b.lean) * (1 - Math.exp(-11 * dt))
  // Flex up the face, extend over the roll, then absorb the compression.
  // Leave the jump charge and shoulder wind entirely under player control.
  if (b.pipeAssist && q < 24) {
    const up = 0.63 * smooth(-13, -1, q) * smooth(13, 7, q)
    const down = 0.72 * smooth(11, 16, q) * smooth(23, 19, q)
    b.squash = Math.max(b.squash, up, down)
  }
  ride.track(b, r, dt)
  if (exit) {
    const pop = b.pump && b.time - b.pump.at < 1.2
    const out = ride.leave(r, pop ? b.pump.wind : 0, !!pop)
    b.jumped = pop ? b.pump.load : 0
    b.pump = null
    b.reserve = reserve
    b.pipeRise = riseAtLip
    return out
  }
  return ''
}
