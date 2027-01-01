import * as T from 'three'
import { Builder, CLOTH, PAINT, PLAIN, SIGN, STEEL, hex } from './build.js'
import { cells, plaque } from './signs.js'
import { clamp, mix, rng, smooth } from './world.js'
import { Track } from './tracks.js'
import { snowSpray } from './snow-spray.js'
import { SLING_HEIGHT, SLING_ANGLE } from './outerwear.js'
import { DUCK, FEET, HEEL_X } from './stance.js'

// His snowboard, his skis and poles: how they look, how it lies on the snow or turns in the air with
// him on it, the track it cuts and the snow it throws.
const { abs, cos, hypot, max, min, random, sin, PI } = Math
plaque('baker deck', 'BAKER', '#101318', '#5f86ea')
plaque('fall line base', 'FALL LINE', '#1c3fae', '#f7fbff')
const COBALT = 0x1c3fae

const BOARD_ROWS = 30, SKI_ROWS = 34
const HALF = 0.79, // from the middle to the nose
  HIPS = 0.96
// Along the board: how wide, how high the bend is.
const width = (z) => {
  const u = abs(z) / HALF
  return u > 0.78 ? 0.148 * Math.sqrt(max(0, 1 - ((u - 0.78) / 0.225) ** 2)) : 0.122 + 0.026 * (u / 0.78) ** 2
}
const rise = (z) => 0.012 + 0.115 * max(0, (abs(z) / HALF - 0.72) / 0.28) ** 1.8
function deck() {
  const b = new Builder(),
    black = hex(0x14181d),
    ice = hex(COBALT),
    enamel = hex(0xf7fbff),
    flame = hex(0xff6024),
    n = BOARD_ROWS,
    at = (i) => -HALF + (2 * HALF * i) / n
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i), at(i + 1)],
      [w, v] = [width(p), width(q)],
      [y, h] = [rise(p), rise(q)],
      t = 0.013
    b.face([[-w, y + t, p], [-v, h + t, q], [v, h + t, q], [w, y + t, p]], black, PAINT)
    // Die-cut colour blocks continue through the curved tip and tail.
    const base = i < 2 || i === n - 5 ? flame : i === 2 || i === n - 4 ? enamel : i > n - 4 ? hex(0x102141) : ice
    b.face([[w, y, p], [v, h, q], [-v, h, q], [-w, y, p]], base, PAINT)
    // Steel along both edges.
    b.face([[w, y, p], [w, y + t, p], [v, h + t, q], [v, h, q]], hex(0xb8c0c6), STEEL)
    b.face([[-v, h, q], [-v, h + t, q], [-w, y + t, p], [-w, y, p]], hex(0xb8c0c6), STEEL)
    // Colour blocks at each end with a pearl pinstripe along the rail.
    if (abs(p + q) > 1.11) {
      const color = abs(p + q) > 1.35 ? ice : hex(0x608bbd)
      b.face([[-w * 0.92, y + t + 0.0008, p], [-v * 0.92, h + t + 0.0008, q], [v * 0.92, h + t + 0.0008, q], [w * 0.92, y + t + 0.0008, p]], color, PAINT)
    }
    // Contour lines, like the ones on his suit.
    for (const k of [0.35, 0.62, 0.86])
      for (const e of [-1, 1]) {
        const a = e * w * (k + 0.05 * sin(p * 9 + k * 7)),
          c = e * v * (k + 0.05 * sin(q * 9 + k * 7)),
          d = 0.0035
        b.face([[a - d, y + t + 0.0015, p], [c - d, h + t + 0.0015, q], [c + d, h + t + 0.0015, q], [a + d, y + t + 0.0015, p]], k > 0.8 ? hex(0xaecee9) : ice, PAINT)
      }
  }
  // Two broad chevrons, cut in halves so both arms meet at the spine.
  for (const z of [-0.55, -0.385]) {
    const y = rise(z) - 0.0018
    for (const side of [-1, 1]) {
      const x = 0.111 * side
      const half = [[x, y, z], [x, y, z + 0.083], [0, y, z + 0.161], [0, y, z + 0.078]]
      b.face(side > 0 ? half : half.reverse(), enamel, PAINT)
    }
  }
  const word = (name, z, tall, up) => {
    const c = cells[name],
      l = c.wide * tall,
      y = up ? rise(z) + 0.0165 : rise(z) - 0.002
    const w = (up ? 1 : -1) * tall / 2, [left, top, right, bottom] = c.at
    // Match the decal's cut lines to the flexing base. One rigid quad
    // would bridge the camber and cut through the snow on a sharp lip.
    const uv = p => mix(left, right, (p - z) / l + 0.5)
    for (let i = 0; i < n; i++) {
      const p = max(z - l / 2, at(i)), q = min(z + l / 2, at(i + 1))
      if (q > p) b.decal([[-w, y, p], [-w, y, q], [w, y, q], [w, y, p]],
        [uv(p), top, uv(q), bottom], [1, 1, 1], SIGN)
    }
  }
  word('baker deck', 0, 0.12, true)
  word('fall line base', 0.155, 0.21, false)
  // Centre the boots in a shallow duck stance, the same as the ankles in
  // stance.js. Rubber footbeds sit above the steel discs on the topsheet.
  const rubber = hex(0x242b37), metal = hex(0xb3bdc9), webbing = hex(0x4677ce)
  for (const e of [-1, 1]) {
    b.frame(HEEL_X, 0, e * FEET, -e * DUCK)
    b.box(0.073, 0.025, 0, 0.252, 0.017, 0.124, rubber, PLAIN)
    b.box(0.073, 0.042, 0, 0.27, 0.013, 0.12, black, PLAIN)
    // A curved highback with a turned lip and two pivot screws.
    const heel = (i, y, f) => {
      const a = (i - 4) * 0.32
      return [-0.088 * cos(a) + f, y - 0.024 * sin(a) ** 2, 0.078 * sin(a)]
    }
    for (let j = 0; j < 8; j++) {
      for (const [bottom, top, d, f, color] of [[0.065, 0.224, 0, 0.018, rubber], [0.224, 0.243, 0.018, 0.026, webbing]]) {
        const panel = [heel(j, bottom, d), heel(j, top, f), heel(j + 1, top, f), heel(j + 1, bottom, d)]
        b.face(panel, color, PAINT)
        b.face(panel.reverse(), black, PLAIN)
      }
    }
    for (const side of [-1, 1]) {
      b.box(0.052, 0.042, side * 0.067, 0.218, 0.031, 0.012, rubber, PAINT)
      b.tube([-0.027, 0.069, side * 0.07], [-0.027, 0.069, side * 0.079], 0.012, 0.011, metal, STEEL, 8)
    }
    // Broad ankle strap and narrow toe strap with a metal ratchet outside.
    for (const [x, top, w] of [[0.034, 0.191, 0.056], [0.166, 0.149, 0.039]]) {
      for (let j = 0; j < 10; j++) {
        const edge = (i, s) => {
          const a = i * PI / 10
          return [x + s * w / 2 - 0.014 * sin(a), 0.059 + (top - 0.059) * sin(a), 0.073 * cos(a)]
        }
        b.face([edge(j, -1), edge(j, 1), edge(j + 1, 1), edge(j + 1, -1)], j === 4 || j === 5 ? webbing : rubber, PAINT)
      }
      b.box(x, 0.082, e * 0.067, w * 0.85, 0.027, 0.018, metal, STEEL)
      b.box(x, 0.092, e * 0.076, w * 0.64, 0.012, 0.007, black, PAINT)
    }
  }
  return b
}

// A twin-tipped ski, 1.76 m long and narrow in the middle, with the binding and
// the hard boot that stays in it.
const LONG = 0.88
const waist = (z) => {
  const u = z / LONG,
    e = abs(u),
    w = 0.0455 + (u < 0 ? 0.0165 : 0.0125) * min(1, e / 0.8) ** 2
  return e > 0.8 ? w * Math.sqrt(max(0, 1 - ((e - 0.8) / 0.204) ** 2.2)) : w
}
const curve = (z) => 0.008 + (z < 0 ? 0.125 : 0.07) * max(0, (abs(z) / LONG - 0.74) / 0.26) ** 1.9
// A small convex outline for a crash. Sample the running edge and the
// upturned tips from the very curves that make the two meshes.
function outline(ski) {
  const points = []
  for (const t of [-1, -.93, -.81, -.71, .71, .81, .93, 1]) {
    const z = t * (ski ? LONG : HALF), x = ski ? waist(z) : width(z), y = ski ? curve(z) : rise(z)
    points.push(-x, y, z, x, y, z)
  }
  return new Float32Array(points)
}
function ski(side) {
  const b = new Builder(),
    black = hex(0x101318),
    blue = hex(COBALT),
    steel = hex(0xaeb6bd),
    n = SKI_ROWS,
    at = (i) => -LONG + (2 * LONG * i) / n
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i), at(i + 1)],
      [w, v] = [waist(p), waist(q)],
      [y, h] = [curve(p), curve(q)],
      t = 0.012,
      top = abs((p + q) / 2) > 0.5 ? blue : black
    b.face([[-w, y + t, p], [-v, h + t, q], [v, h + t, q], [w, y + t, p]], top, PAINT)
    b.face([[w, y, p], [v, h, q], [-v, h, q], [-w, y, p]], blue, PAINT)
    b.face([[w, y, p], [w, y + t, p], [v, h + t, q], [v, h, q]], steel, STEEL)
    b.face([[-v, h, q], [-v, h + t, q], [-w, y + t, p], [-w, y, p]], steel, STEEL)
    // Outside stripe, tip inlay and a white witness mark below the tail.
    if (abs(p + q) > 1.26 && abs(p + q) < 1.48) {
      b.face([[-w, y + t + 0.0007, p], [-v, h + t + 0.0007, q], [v, h + t + 0.0007, q], [w, y + t + 0.0007, p]], abs(p + q) > 1.36 ? hex(0x82a7c4) : hex(0xe0e5eb), PAINT)
    }
    const a = side * w * 0.66,
      c = side * v * 0.66,
      d = 0.0032
    if (abs(p) < 0.7) b.face([[a - d, y + t + 0.0014, p], [c - d, h + t + 0.0014, q], [c + d, h + t + 0.0014, q], [a + d, y + t + 0.0014, p]], hex(0x7f9ff0), PAINT)
  }
  const dark = hex(0x1b1f25),
    grey = hex(0x3a4048)
  b.box(0, 0.045, -0.225, 0.062, 0.05, 0.085, dark, PLAIN)
  b.box(0, 0.052, 0.175, 0.06, 0.062, 0.1, dark, PLAIN)
  b.box(0, 0.036, -0.02, 0.058, 0.03, 0.34, grey, PLAIN)
  for (const e of [-1, 1]) {
    b.box(e * 0.029, 0.042, -0.17, 0.028, 0.049, 0.073, grey, PAINT)
    b.box(e * 0.032, 0.047, 0.126, 0.017, 0.035, 0.052, steel, STEEL)
  }
  b.box(0, 0.082, 0.202, 0.066, 0.021, 0.068, blue, PAINT)
  // Keep the toe and heel pieces, but do not carry a second pair of boots.
  b.unbooted = b.i.length
  // The boot: a shell round the foot, a cuff round the shin that leans ahead.
  const shell = [[-0.212, 0.03, 0.06, 0.0], [-0.2, 0.05, 0.095, 0], [-0.15, 0.058, 0.125, 0], [-0.08, 0.057, 0.16, 0], [-0.02, 0.056, 0.2, 0], [0.05, 0.055, 0.21, 0], [0.11, 0.05, 0.2, 0], [0.135, 0.032, 0.16, 0]]
  const round = [[-1, 0], [-1, 0.45], [-0.82, 0.8], [-0.4, 1], [0.4, 1], [0.82, 0.8], [1, 0.45], [1, 0]]
  b.loft(shell.map(([z, w, h]) => round.map(([x, y]) => [x * w, 0.055 + y * (h - 0.055), z])), (r) => [r % 2 ? dark : hex(0x14171c), PAINT], { crease: 0.4 })
  for (const [z, y] of [[-0.11, 0.135], [-0.05, 0.17]]) b.box(side * 0.03, y, z, 0.062, 0.014, 0.02, steel, STEEL)
  const cuff = [[0.17, 0.056, 0.074, 0.03], [0.24, 0.06, 0.08, 0.012], [0.31, 0.062, 0.084, -0.008]]
  b.loft(cuff.map(([y, w, d, z]) => Array.from({ length: 10 }, (_, i) => [w * cos((i / 10) * 2 * PI), y, z - d * sin((i / 10) * 2 * PI)])), () => [dark, PAINT], { closed: true, crease: 0.4 })
  for (const y of [0.215, 0.27]) {
    b.box(side * 0.051, y, 0.016, 0.024, 0.023, 0.072, blue, PAINT)
    b.box(side * 0.065, y + 0.003, 0.017, 0.008, 0.012, 0.056, steel, STEEL)
  }
  return b
}
// From the grip down to the tip.
const POLE = 1.14
function pole() {
  const b = new Builder(),
    blue = hex(COBALT),
    dark = hex(0x14171c)
  b.lathe(0, 0, 0, [[0.012, 0.1], [0.018, 0.09], [0.0165, 0.02], [0.018, -0.03], [0.012, -0.04]].reverse(), dark, PLAIN, 8)
  b.lathe(0, 0, 0, [[0.0035, -POLE], [0.005, -POLE + 0.05], [0.0085, -0.5], [0.009, -0.035]], hex(0x7d868f), PAINT, 7)
  b.lathe(0, 0, 0, [[0.0092, -0.42], [0.0096, -0.2]], blue, PAINT, 7)
  b.lathe(0, 0, 0, [[0.012, -POLE + 0.05], [0.046, -POLE + 0.062], [0.046, -POLE + 0.068], [0.012, -POLE + 0.085]], dark, PLAIN, 10)
  return b
}

const up = new T.Vector3(),
  ahead = new T.Vector3(),
  side = new T.Vector3(),
  frame = new T.Matrix4(),
  turn = new T.Quaternion(),
  axis = new T.Vector3(),
  Y = new T.Vector3(0, 1, 0),
  X = new T.Vector3(1, 0, 0),
  Z = new T.Vector3(0, 0, 1)
// A frame with -z along `yaw` and y as near to (nx, ny, nz) as can be.
function lie(q, yaw, nx, ny, nz, rise = 0) {
  up.set(nx, ny, nz).normalize()
  ahead.set(sin(yaw), rise, -cos(yaw))
  ahead.addScaledVector(up, -ahead.dot(up)).normalize()
  side.crossVectors(ahead, up)
  return q.setFromRotationMatrix(frame.makeBasis(side, up, ahead.negate()))
}
// Where the root of the pilot is and how it is turned: hips over the board.
export function poise(run, q, at) {
  const { b, sole } = run
  // The head checks over the new shoulder on landing. During a spin he
  // keeps spotting the same way instead of looking back every half turn.
  const v = hypot(b.vx, b.vz),
    along = b.vx * sin(sole.yaw) - b.vz * cos(sole.yaw),
    pivoting = b.rail || b.revert,
    sideways = pivoting && abs(along) <= v * 0.12,
    first = v > 1 && along < 0 ? -1 : 1,
    dt = max(0, b.time - (b.faced ?? b.time))
  b.faced = b.time
  // A sliding ski can sit exactly crosswise on a curved rail. Keep the
  // same shoulder leading until the new end clearly points downstream.
  b.tip ??= sideways ? (b.switch ? -1 : 1) : first
  if (!sideways && (!b.air || (b.left ?? 1) < 0.22)) {
    b.tip = mix(b.tip, first, 1 - Math.exp(-dt * (pivoting ? 8 : 11)))
  }
  const lean = b.rail ? 0 : b.lean * 1.08 + 0.12 * b.wobble * sin(b.time * 15)
  // On the pipe wall most of the traverse is vertical. Project the full
  // velocity so his bases actually climb the transition and meet it on return.
  const wall = b.inPipe && !pivoting ? smooth(0.1, 0.5, abs(b.nx)) * smooth(1, 4, v) : 0,
    rise = wall ? wall * b.vy / v : 0
  if (b.air) {
    // Off the slope he left, slowly level, and onto the one he comes down to.
    const k = smooth(0, 0.55, b.air),
      g = run.ride,
      left = clamp(run.height / 6),
      lead = min(0.3, b.left ?? 0.3),
      x = sole.x + b.vx * lead,
      z = sole.z + b.vz * lead,
      o = b.meet ?? (b.meet = { nx: 0, ny: 1, nz: 0 })
    g.normal(o, x, z, 0.8)
    const w = (1 - left) * k,
      nx = b.tilt[0] * (1 - k) + o.nx * w,
      ny = b.tilt[1] * (1 - k) + mix(k, o.ny, w),
      nz = b.tilt[2] * (1 - k) + o.nz * w
    const way = Math.atan2(b.vx, -b.vz)
    const pitch = b.pipeRise == null ? rise : mix(b.pipeRise, rise, smooth(0, 0.2, b.air))
    lie(q, way, nx, ny, nz, pitch)
    up.set(0, 1, 0).applyQuaternion(q)
    const pivot = 0.85 * smooth(0, 0.18, b.air)
    at.set(sole.x, sole.y, sole.z).addScaledVector(up, pivot)
    // Rotate on axes fixed to the takeoff frame. A cork drops the lead
    // shoulder below the other one as the board sweeps up behind the
    // rider. Open the spin axis before landing an odd half-turn.
    const flip = b.flipTilt ?? 0, spin = (b.spinTilt ?? 0) * smooth(0.05, 0.54, b.left ?? 1)
    q.multiply(turn.setFromAxisAngle(axis.set(cos(flip), sin(flip), 0), b.flip))
      .multiply(turn.setFromAxisAngle(axis.set(sin(spin), cos(spin), 0), -(sole.yaw - way)))
    q.multiply(turn.setFromAxisAngle(Z, -lean * (1 - smooth(0, 0.28, b.air))))
    up.set(0, HIPS - pivot, 0).applyQuaternion(q)
    return at.add(up)
  }
  let yaw = sole.yaw
  if (wall) {
    const angle = Math.atan2(b.vx * first, -b.vz * first) - yaw
    yaw += wall * Math.atan2(sin(angle), cos(angle))
  }
  lie(q, yaw, b.nx, b.ny, b.nz, rise * first)
  q.multiply(turn.setFromAxisAngle(Z, -lean))
  // In loose snow he sits back and the tip of the board comes up out of it,
  // whichever end that is.
  if (!b.rail) q.multiply(turn.setFromAxisAngle(X, b.tip * b.deep * mix(0.008, 0.025, smooth(2, 11, v))))
  up.set(0, 1, 0).applyQuaternion(q)
  at.set(sole.x, sole.y, sole.z).addScaledVector(up, HIPS)
  at.y += b.ripple ?? 0
  return at
}
// What stance.js needs to bend him.
export function posture(run) {
  const { b } = run,
    v = hypot(b.vx, b.vz),
    pivoting = b.rail || b.revert,
    back = b.air || pivoting ? b.tip < 0 : v > 1 && b.vx * sin(run.yaw) - b.vz * cos(run.yaw) < 0,
    air = smooth(0, 0.25, b.air) * smooth(0, 0.25, b.left ?? 1)
  // On a pivot the skier looks along the rail, blending the old leading
  // shoulder into the new one instead of jumping from +90 to -90 degrees.
  let rel = v > 1 && !b.air ? Math.atan2(b.vx, -b.vz) - run.yaw : 0
  if (pivoting) rel = sin(rel) * (b.tip ?? 1)
  else {
    if (back) rel -= PI
    rel -= 2 * PI * Math.round(rel / (2 * PI))
  }
  // The controls release instantly, while the rider extends through the
  // pop. Retain the shoulder wind-up and let the limbs follow over a few
  // frames. Read-only repeats at the same game time preserve the pose.
  const body = (b.body ??= { time: b.time }),
    dt = max(0, b.time - body.time),
    follow = (key, value, rate) => (body[key] = mix(body[key] ?? value, value, 1 - Math.exp(-dt * rate)))
  body.time = b.time
  // Extend to meet the snow, then flex through the impact and recover
  // once. Time since touchdown also works on a sparse replay or photo.
  const since = b.time - (b.impactAt ?? -1),
    absorb = b.air || b.rail ? 0 : (b.impactLoad ?? 0) * smooth(0, 0.13, since) * smooth(0.58, 0.16, since),
    brace = b.air ? smooth(0.34, 0.09, b.left ?? 1) * smooth(0.22, 0.5, b.air) : 0,
    // Draw the deck up under the rider on a straight air. Ease out of
    // the tweak for even a slow rotation and before extending to land.
    free = b.air && !b.flipPeriod ? smooth(0.48, 1.15, b.air + (b.left ?? 0)) *
      smooth(1.8, 0.15, abs(b.spinning)) * smooth(0.55, 0, b.hand) : 0,
    straight = air * smooth(0.06, 0.36, b.air) * smooth(0.09, 0.48, b.left ?? 1) * follow('straight', free, 17)
  return {
    gear: b.gear,
    facing: b.tip,
    pressure: b.pressure ?? 0,
    compact: b.compact,
    squash: b.squash ?? 0,
    absorb,
    straight,
    crouch: max(follow('crouch', b.crouch, 25), 0.27 * brace, 0.84 * absorb, 0.77 * straight),
    press: follow('press', b.rail ? b.press || 0 : 0, 27),
    rail: follow('rail', b.rail ? 1 : 0, 18),
    slideSide: follow('slideSide', b.rail ? sin(b.turn) : 0, 18),
    inversion: follow('inversion', b.air ? air * smooth(1.8, 7.1, abs(b.flipping)) : 0, 20),
    cork: follow('cork', b.air ? (b.cork ?? 0) * smooth(0.03, 0.20, b.air) * smooth(0.09, 0.45, b.left ?? 1) : 0, 20),
    edge: b.rail ? 0 : b.edge * (back ? -1 : 1),
    lean: b.rail ? 0 : b.lean * (1 - smooth(0, 0.28, b.air)),
    rel,
    air,
    airtime: b.air || 9,
    left: b.left,
    rise: b.air ? min(1, 0.35 + (b.jumped ?? 0)) * (b.popped ? 1 : 0) : 0,
    reach: follow('reach', b.reach, 28),
    load: follow('load', b.air ? 0 : b.load, 18),
    stroke: b.stroke ? { u: min(1, b.stroke.t / (b.gear === 'ski' ? 0.74 : 0.86)), side: b.stroke.side } : null,
    plant: b.plant,
    grab: b.grab,
    tweak: b.tweak,
    held: b.air ? b.held : 0,
    wind: follow('wind', b.air ? 0 : b.wind * b.load, 16),
    spin: follow('spin', b.air ? b.spinning : b.rail ? b.pivot ?? 0 : b.revert ? b.rate : 0, 24),
    brake: b.brake,
    slide: follow('slide', b.rail ? smooth(0.2, 0.95, abs(sin(b.turn))) : 0, 23),
    wobble: b.wobble,
    tuck: b.tuck,
    time: b.time,
    speed: v,
    back,
  }
}

// Contact is solved in the same space as the vertices in skins.js. Along the
// length there are two flexible ends, with a stiff section under the boots.
// Work in vertical displacements so that bending cannot change the footprint.
const point = new T.Vector3(),
  centre = new T.Vector3(),
  basis = new T.Quaternion(),
  rotation = new T.Euler(),
  vertical = new T.Vector3(),
  needs = new Float64Array(max(SKI_ROWS, BOARD_ROWS) + 1)
const flex = (z) => smooth(0.29, 0.74, abs(z))
function displacement(height, x, y, z) {
  point.set(x, y, z).applyQuaternion(basis).add(centre)
  return height(point.x, point.z) - point.y
}
// Across a triangle the highest point is always on a steel edge. If the
// middle is above the chord, a ridge runs under the base. Follow its crown
// rather than leaving a line of snow through the centre of the deck.
function crossGap(height, x, y, z) {
  let lo = -x, hi = x, centre = 0,
    a = displacement(height, lo, y, z),
    b = displacement(height, hi, y, z),
    c = displacement(height, centre, y, z)
  if (2 * c > a + b + 0.003) {
    for (let n = 0; n < 4; n++) {
      const left = (lo + centre) / 2, right = (hi + centre) / 2,
        d = displacement(height, left, y, z), e = displacement(height, right, y, z)
      if (max(a, d) > max(c, e, b)) {
        hi = centre
        b = c
        centre = left
        c = d
      } else if (max(b, e) > max(c, d, a)) {
        lo = centre
        a = c
        centre = right
        c = e
      } else {
        lo = left
        hi = right
        a = d
        b = e
      }
    }
  }
  return max(a, b, c)
}
function support(o, ski, height, root, contact) {
  const half = ski ? LONG : HALF,
    cuts = ski ? SKI_ROWS : BOARD_ROWS,
    span = ski ? waist : width,
    arch = ski ? curve : rise
  centre.set(o.x, o.y, o.z).applyQuaternion(root.quaternion).add(root.position)
  const orient = () => basis.copy(root.quaternion).multiply(turn.setFromEuler(rotation.set(o.pitch, -o.yaw, -o.roll, 'YXZ')))
  orient()
  if (contact) {
    // A short chord under the bindings follows the actual triangle slope;
    // suppress the solitary spike of a lip, which the ends can absorb.
    const pitch = displacement(height, 0, 0, -0.54) - displacement(height, 0, 0, 0.54)
    o.pitch += clamp(pitch * 0.81, -0.105, 0.105)
    orient()
  }
  let belt = -Infinity, nose = -Infinity, tail = -Infinity
  for (let j = 0; j <= cuts; j++) {
    const z = half * (2 * j / cuts - 1), x = span(z), y = arch(z)
    const gap = crossGap(height, x, y, z)
    needs[j] = gap
    if (abs(z) < 0.29) belt = max(belt, gap)
    if (z < -0.54) nose = max(nose, gap)
    if (z > 0.54) tail = max(tail, gap)
  }
  o.nose = contact ? clamp((nose - belt) * 0.85, -0.026, 0.039) : 0
  o.tail = contact ? clamp((tail - belt) * 0.85, -0.026, 0.039) : 0
  let correction = -Infinity
  for (let j = 0; j <= cuts; j++) {
    const z = half * (2 * j / cuts - 1)
    correction = max(correction, needs[j] - flex(z) * (z < 0 ? o.nose : o.tail))
  }
  // A sharp lip can run between two rows as well. Only refine the
  // intervals at a convex break near the contact patch.
  for (let j = 1; j < cuts; j++) {
    if (needs[j] + 0.045 < correction || 2 * needs[j] - needs[j - 1] - needs[j + 1] < 0.004) continue
    const z = half * (2 * j / cuts - 1)
    for (let m = -3; m <= 3; m++) {
      if (!m) continue
      const u = z + m * half / (2 * cuts),
        gap = crossGap(height, span(u), arch(u), u)
      correction = max(correction, gap - flex(u) * (u < 0 ? o.nose : o.tail))
    }
  }
  // Room for the base graphic, floating point rounding and the gaps
  // between stations where the mesh straddles a triangle boundary.
  return correction + (ski ? 0.004 : 0.006)
}

// Called between laying the equipment out and solving the joints. The pilot
// rides the mean displacement. Small differences between skis go into the
// legs independently, before IK, so there is no separation at the bindings.
export function settle(root, height, b, first, second = null) {
  const on = !b.air && !b.rail
  first.nose = first.tail = 0
  if (second) second.nose = second.tail = 0
  if (!on) b.suspension = null
  if (b.rail || (b.air && root.position.y - height(root.position.x, root.position.z) > 3.6)) return
  // On a near-vertical wall the raised print on the base needs a few
  // extra millimetres of vertical clearance for the same normal gap.
  const label = b.inPipe && !second ? 0.004 * smooth(0.8, 0.96, abs(b.nx)) : 0,
    a = support(first, !!second, height, root, on) + label,
    c = second ? support(second, true, height, root, on) : a
  if (!on) {
    root.position.y += max(0, a, c)
    return
  }
  const l = a + (first.lift ?? 0),
    r = c + (second?.lift ?? 0),
    lift = (l + r) * 0.5
  // Contact has to follow every triangle. Let the knees absorb that
  // displacement before it reaches the trunk, including the rendered snow
  // offset already applied by poise. Two first-order stages, in game time.
  const offset = b.ripple ?? 0, raw = lift + offset,
    spring = b.suspension ??= { at: b.time, knee: raw, hip: raw },
    dt = max(0, b.time - spring.at),
    gain = 1 - Math.exp(-dt * 17)
  spring.at = b.time
  spring.knee = mix(spring.knee, raw, gain)
  spring.hip = clamp(mix(spring.hip, spring.knee, gain), raw - 0.105, raw + 0.085)
  const body = spring.hip - offset
  root.position.y += body
  // Move each plank by exactly the remainder in world vertical, even on
  // edge. The binding targets and the meshes use the same displacement.
  vertical.set(0, 1, 0).applyQuaternion(turn.copy(root.quaternion).invert())
  displace(first, l - body)
  if (second) displace(second, r - body)
}

function displace(d, h) {
  d.x += h * vertical.x
  d.y += h * vertical.y
  d.z += h * vertical.z
}

// Keep only the dynamic position buffer on a phone. Each frame writes the
// deformed ends from their rest coordinates, including steel and graphics.
function spring(fleet) {
  const geo = fleet.mesh.geometry,
    base = geo.getAttribute('position'),
    pos = new T.BufferAttribute(base.array.slice(), 3).setUsage(T.DynamicDrawUsage),
    ends = []
  geo.setAttribute('position', pos)
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i), w = flex(z)
    if (w) ends.push({ i, x: pos.getX(i), y: pos.getY(i), z, w })
  }
  let bent = false
  fleet.bend = (q, nose = 0, tail = 0) => {
    if (!bent && !nose && !tail) return
    bent = !!(nose || tail)
    vertical.set(0, 1, 0).applyQuaternion(turn.copy(q).invert())
    for (const { i, x, y, z, w } of ends) {
      const h = (z < 0 ? nose : tail) * w
      pos.setXYZ(i, x + vertical.x * h, y + vertical.y * h, z + vertical.z * h)
    }
    pos.needsUpdate = true
  }
}

// The sling uses the same axes as the deck. The tips point along -Z,
// bindings face out along +Y. Keep the mounting point low on the pack
// and the tools high enough that the heel can come up behind in a stride.
const skiGap = 0.067, poleGap = 0.126, poleRise = 0.068
const boardLift = 0.09, skiLift = 0.158
const sling = new T.Quaternion().setFromEuler(new T.Euler(PI / 2 - 0.138, 0, SLING_ANGLE, 'ZXY'))
const poleAngle = new T.Quaternion().setFromAxisAngle(X, -PI / 2)

function lashings(skis) {
  const b = new Builder(),
    web = hex(0x222935), edge = hex(0xd28032),
    loop = hex(0x414955), latch = hex(0xb4bfcd)
  // Shock pads between rucksack and bases. The lower one is thicker
  // because the lower ends of the planks stand away from the heels.
  for (const z of [-0.113, skis ? 0.114 : 0.043]) {
    const bottom = -0.06 - 0.138 * z
    b.box(0, bottom, z, 0.178, -bottom + (skis ? 0.008 : 0.012), 0.065, web, PLAIN)
    const w = skis ? 0.138 : 0.13, height = skis ? poleRise + 0.008 : 0.027
    for (const s of [-1, 1]) {
      b.box(s * w, -0.021, z, 0.009, height + 0.029, 0.037, web, CLOTH)
      b.box(s * 0.099, -0.021, z, 2 * (w - 0.099), 0.009, 0.037, web, CLOTH)
      if (skis) b.box(s * 0.11, 0.019, z, 0.045, 0.04, 0.036, loop, PLAIN)
    }
    b.box(0, height, z, 2 * w, 0.008, 0.037, web, CLOTH)
    for (const s of [-1, 1]) b.box(0, height + 0.008, z + s * 0.014, 2 * w, 0.0015, 0.003, edge, CLOTH)
    b.box(0.045, height + 0.008, z, 0.056, 0.011, 0.046, latch, STEEL)
    b.box(0.046, height + 0.019, z, 0.037, 0.004, 0.033, web, PLAIN)
    b.box(0.055, height + 0.023, z, 0.012, 0.004, 0.027, edge, PAINT)
  }
  return b
}

export function addKit(scene, skins, { park, dust, ink }, height, low) {
  const board = skins.fleet(deck(), 1),
    pair = [ski(-1), ski(1)].map((b) => ({ ...skins.fleet(b, 1), unbooted: b.unbooted })),
    poles = skins.fleet(pole(), 2),
    straps = [false, true].map((skis) => skins.fleet(lashings(skis), 1)),
    fleets = [board, ...pair, poles],
    track = new Track(low ? 420 : 1100, ink),
    e = new T.Euler(),
    p = new T.Vector3(),
    q = new T.Quaternion(),
    r = new T.Quaternion(),
    d = new T.Vector3()
  for (const f of [...fleets, ...straps]) f.mesh.visible = false
  for (const f of [board, ...pair]) spring(f)
  const snow = park.drawn
    ? (x, z) => max(height(x, z), park.drawn(x, z))
    : (x, z) => height(x, z) + park.over(x, z)
  const spray = snowSpray(dust, snow, low, import.meta.env?.MODE === 'harness' ? rng(714) : Math.random)
  // Plain shapes of the same size, for the shadow that he throws himself.
  const slab = (w, l) => new T.Mesh(new T.BoxGeometry(w, 0.03, l)),
    shades = [slab(0.27, 1.5), slab(0.1, 1.72), slab(0.1, 1.72), slab(0.03, POLE), slab(0.03, POLE)]
  scene.add(track.mesh)
  let since = 0,
    contactLength = 0,
    gap = true,
    last = null,
    before = null,
    kind = 0
  const place = (fleet, i, at, turned) => {
    e.setFromQuaternion(turned, 'YXZ')
    fleet.spot.setXYZW(i, at.x, at.y, at.z, e.y)
    fleet.tilt.setXYZ(i, e.x, e.z, 0)
    fleet.spot.needsUpdate = fleet.tilt.needsUpdate = true
  }
  // Something fixed to a frame: `o` is where and how, as stance.js says it.
  const fix = (fleet, frame_, at, o) => {
    e.set(o.pitch, -o.yaw, -o.roll, 'YXZ')
    q.copy(frame_).multiply(r.setFromEuler(e))
    p.set(o.x, o.y, o.z).applyQuaternion(frame_).add(at)
    fleet.bend(q, o.nose, o.tail)
    place(fleet, 0, p, q)
    const shade = shades[fleets.indexOf(fleet)]
    shade.position.copy(p)
    shade.quaternion.copy(q)
  }
  // Keep translation in torso space. Applying the deck rotation to its
  // own offset puts its centre inside his chest on every walking frame.
  const pack = new T.Vector3(), mount = new T.Vector3(), rack = new T.Quaternion()
  const carry = (skis) => {
    mount.set(0, SLING_HEIGHT, 0.292).applyQuaternion(turn).add(pack)
    rack.copy(turn).multiply(sling)
    place(straps[+skis], 0, mount, rack)
    const count = skis ? 2 : 1
    for (let i = 0; i < count; i++) {
      const s = 2 * i - 1, f = skis ? pair[i] : board, shade = shades[skis ? i + 1 : 0]
      p.set(skis ? s * skiGap : 0, 0, skis ? -skiLift : -boardLift).applyQuaternion(rack).add(mount)
      f.bend(rack)
      place(f, 0, p, rack)
      shade.position.copy(p)
      shade.quaternion.copy(rack)
      if (!skis) return
      p.set(s * poleGap, poleRise, -0.74).applyQuaternion(rack).add(mount)
      place(poles, i, p, q.copy(rack).multiply(poleAngle))
      shades[3 + i].position.set(0, 0, POLE / 2).applyQuaternion(rack).add(p)
      shades[3 + i].quaternion.copy(rack)
    }
  }
  const down = new T.Vector3(0, -1, 0),
    hand = new T.Vector3()
  return {
    track,
    shades,
    stance(run, pilot) {
      const state = posture(run)
      state.settle = (a, b) => settle(pilot.root, snow, run.b, a, b)
      return state
    },
    // Use the exact fitted transforms, including handed poles and crossed
    // skis. The small shadow meshes already store this in world space.
    wipeout(pilot, gear, released) {
      this.show(pilot, 'ride', gear)
      if (released) for (const f of pair) f.mesh.geometry.setDrawRange(0, f.unbooted)
      const item = (i, type, side) => {
        const shade = shades[i], f = fleets[min(i, 3)]
        if (i < 3) f.bend(shade.quaternion)
        return {
          position: shade.position.clone(), rotation: shade.quaternion.clone(), type, side,
          hull: type === 'pole' ? null : outline(type === 'ski'),
          draw(at, orientation) {
            shade.position.copy(at)
            shade.quaternion.copy(orientation)
            if (i < 3) place(f, 0, at, orientation)
            else {
              // The physics capsule sits at mid-shaft, the model at the grip.
              p.set(0, 0, -POLE / 2).applyQuaternion(orientation).add(at)
              place(f, i - 3, p, q.copy(orientation).multiply(poleAngle))
            }
          },
        }
      }
      return gear === 'ski' ? [item(1, 'ski', 'L'), item(2, 'ski', 'R'), item(3, 'pole', 'L'), item(4, 'pole', 'R')] : [item(0, 'board')]
    },
    // On his feet, or on his back when he walks. `pilot` has just been posed.
    show(pilot, how, gear) {
      const { root, joints, pose } = pilot,
        skis = gear === 'ski'
      board.mesh.visible = !!how && !skis
      pair[0].mesh.visible = pair[1].mesh.visible = !!how && skis
      poles.mesh.visible = skis && (how === 'ride' || how === 'back')
      straps[0].mesh.visible = how === 'back' && !skis
      straps[1].mesh.visible = how === 'back' && skis
      shades.forEach((m, i) => (m.visible = fleets[min(i, 3)].mesh.visible))
      if (!how) return
      if (skis) for (const f of pair) f.mesh.geometry.setDrawRange(0, how === 'back' ? f.unbooted : Infinity)
      if (how === 'back') {
        joints.Torso.updateWorldMatrix(true, false)
        joints.Torso.matrixWorld.decompose(pack, turn, p)
        return carry(skis)
      }
      if (!skis) return fix(board, root.quaternion, root.position, pose.deck)
      pair.forEach((f, i) => fix(f, root.quaternion, root.position, pose.skis[i]))
      // A pole runs through each fist and back along him. Its tip stays out of
      // the snow, unless he plants it.
      root.updateWorldMatrix(true, true)
      for (let i = 0; i < 2; i++) {
        const joint = joints[i ? 'GloveR' : 'GloveL']
        hand.set(0, -0.075, 0).applyMatrix4(joint.matrixWorld)
        const [x, y, z] = pose.poles[i]
        d.set(x, y, z).normalize().applyQuaternion(root.quaternion)
        const room = hand.y - (snow(hand.x + d.x * POLE, hand.z + d.z * POLE) + 0.02)
        if (-d.y * POLE > room) {
          const drop = clamp(room / POLE, -0.2, 0.98),
            flat = hypot(d.x, d.z) || 1e-6,
            k = Math.sqrt(1 - drop * drop) / flat
          d.set(d.x * k, -drop, d.z * k)
        }
        place(poles, i, hand, q.setFromUnitVectors(down, d))
        shades[3 + i].position.copy(hand).addScaledVector(d, POLE / 2)
        shades[3 + i].quaternion.setFromUnitVectors(Z, d)
      }
    },
    reset() {
      if (last) track.add(...last, 0, kind)
      gap = true
      last = before = null
      since = 0
      spray.reset()
      dust.clear()
    },
    // One step of the ride: a bit more track, a bit more snow in the air.
    ride(run, time, dt, finish = true) {
      spray.step(run, time, dt)
      const { b, sole } = run
      if (!b || b.air || b.rail) {
        if (b && last) {
          track.add(...last, 0, kind)
          last = null
        }
        gap = true
        return
      }
      const v = hypot(b.vx, b.vz),
        soft = b.deep,
        s = sin(sole.yaw),
        c = cos(sole.yaw),
        aslant = min(1, max(abs(sin(b.slip)) * smooth(1, 5, v), b.brake * smooth(0.5, 3, v)))
      // Feather the first metre after landing, so the wake has a round
      // beginning. Preserve both cuts through soft snow until a real skid.
      if (gap) contactLength = 0
      else contactLength = min(1, contactLength + v * dt)
      const settle = smooth(0, 0.84, contactLength)
      since += v * dt
      if (since > (soft > 0.5 ? 0.34 : 0.5) || gap) {
        since = 0
        const dx = v > 0.5 ? b.vx / v : s,
          dz = v > 0.5 ? b.vz / v : -c
        // Deep and round in powder, a pencil line when it carves, a wide scrape when it skids.
        const two = b.gear === 'ski' && aslant < (kind ? 0.69 : 0.49) ? 1 : 0,
          full = two ? mix(0.63, 0.82, soft) : mix(mix(mix(0.36, 0.17, abs(b.edge)), 1.35, aslant), mix(0.56, 1.52, aslant), soft),
          deep = mix(clamp(0.16 + 0.5 * abs(b.edge) + 0.3 * aslant, 0.12, 0.62), 1, soft),
          // From two lines to one broad scrape is a new track, laid from where the
          // old one ends. It gets wider or narrower over a few paces.
          other = last && two !== kind,
          wide = two || !last ? full : other ? 0.6 : last[8] + clamp(full - last[8], -0.3, 0.22)
        last = [sole.x, snow(sole.x, sole.z), sole.z, dx, dz, b.nx, b.ny, b.nz, wide]
        kind = two
        if (other) track.add(...before, 0, before.kind)
        if (other) track.add(...before.slice(0, 8), wide, 0, kind)
        before = last
        before.kind = kind
        gap = false
        track.add(...last, deep * settle, kind)
      }
      // Keep every birth and groove through a catch-up. The temporary tip
      // is overwritten by the next step and never enters the saved trail.
      if (!finish) return
      const lead = 0.17,
        dx = v > 0.5 ? b.vx / v : s,
        dz = v > 0.5 ? b.vz / v : -c,
        x = sole.x + dx * lead,
        z = sole.z + dz * lead
      track.tip(x, snow(x, z), z, dx, dz, b.nx, b.ny, b.nz, last[8] * (kind ? 1 : mix(1, 0.82, soft)), settle * mix(clamp(0.16 + 0.5 * abs(b.edge) + 0.3 * aslant, 0.12, 0.62), 0.9, soft), kind)
    },
    // Down out of the air, or over on his face.
    burst(run, time, k) {
      const { sole, b } = run, v = hypot(b.vx, b.vz),
        dx = b.vx / max(0.1, v), dz = b.vz / max(0.1, v),
        n = Math.round((low ? 60 : 96) * k)
      for (let i = 0; i < n; i++) {
        // Two fans from the running edges, thrown mostly across the
        // slope. Preserve downslope velocity so the wake stays low.
        const sign = i % 2 ? 1 : -1, across = sign * (b.gear === 'ski' ? 0.19 : 0.125),
          back = random() - 0.25, lateral = sign * (0.4 + 5.2 * k * random()),
          x = sole.x - dx * back - dz * across, z = sole.z - dz * back + dx * across,
          keep = 0.14 + 0.48 * random(),
          vx = b.vx * keep - dz * lateral, vz = b.vz * keep + dx * lateral,
          vy = -(b.nx * vx + b.nz * vz) / max(0.26, b.ny) + 0.68 + 3.6 * k * random(),
          size = random() < 0.48 ? 0.45 + 0.4 * random() : 0.055 + 0.17 * random()
        dust.puff(time, x, snow(x, z) + 0.04, z, vx, vy, vz, size)
      }
    },
    flush: () => track.flush(),
  }
}
