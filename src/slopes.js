import * as T from 'three'
import { clamp, frostland, mix, rng } from './world.js'
import { follow } from './riders.js'
import { planCrew, treatment, traffic } from './ski-traffic.js'
import { visitors } from './ski-suits.js'
export { planCrew } from './ski-traffic.js'
import { buildPark } from './parkview.js'
import { buildPiste } from './piste.js'
import { Track, ribbonMaterial, spray } from './tracks.js'
import { uniforms as air } from './air.js'
import { BOARDS, Builder, CLOTH, GLASS, MATTE, PAINT, PLAIN, STEEL, dark, hex, steel, wood } from './build.js'
import { person, skinTones } from './people.js'
import { meshOf } from './skins.js'
import { release } from './thrift.js'
import { ropeMesh } from './resort.js'

// Life on the winter side: chairlifts that run, skiers and snowboarders on
// their way down and the tracks they leave, the poles beside the runs, the
// terrain park, and snow in the air.
const { abs, atan2, cos, floor, hypot, max, min, sin, PI } = Math
const ARM = 2.7, // how far each rope hangs from the middle of the line
  DROP = 2.75, // from the rope down to the seat
  GAP = 34, // between chairs
  PACE = 5,
  SAG = 1.5

// The line of the lift: masts, how high the rope runs, where a chair is.
export function planChair([[x0, z0], [x1, z1]], height) {
  const L = hypot(x1 - x0, z1 - z0),
    ux = (x1 - x0) / L,
    uz = (z1 - z0) / L,
    n = Math.round(L / 88)
  const masts = Array.from({ length: n + 1 }, (_, i) => {
    const s = (i / n) * L,
      end = i === 0 || i === n,
      x = x0 + ux * s,
      z = z0 + uz * s
    return { s, x, z, end, ground: height(x, z), y: height(x, z) + (end ? 4.6 : 11) }
  })
  const rope = (s) => {
    const i = min(n - 1, floor((s / L) * n)),
      a = masts[i],
      b = masts[i + 1],
      u = (s - a.s) / (b.s - a.s)
    return a.y + (b.y - a.y) * u - 4 * SAG * u * (1 - u)
  }
  // Raise a mast until the skis of whoever sits below clear the snow.
  for (let pass = 0; pass < 60; pass++)
    for (let i = 0; i < n; i++) {
      let low = Infinity
      for (let u = 0.1; u < 0.95; u += 0.05) {
        const s = mix(masts[i].s, masts[i + 1].s, u)
        for (const e of [-ARM, 0, ARM]) low = min(low, rope(s) - height(x0 + ux * s + uz * e, z0 + uz * s - ux * e))
      }
      const want = i === 0 || i === n - 1 ? 5.2 : 8
      if (low < want) for (const m of [masts[i], masts[i + 1]]) if (!m.end) m.y += (want - low) * 0.6
    }
  const yaw = atan2(ux, uz),
    loop = 2 * L + 2 * PI * ARM,
    count = floor(loop / GAP)
  // Up on his right-hand side, round the wheel, down on the other.
  function chair(k, time, out = {}) {
    const l = (((k * loop) / count + time * PACE) % loop + loop) % loop
    let s, side, turn
    if (l < L) [s, side, turn] = [l, -ARM, yaw]
    else if (l < L + PI * ARM) {
      const a = (l - L) / ARM
      ;[s, side, turn] = [L + ARM * sin(a), -ARM * cos(a), yaw - a]
    } else if (l < 2 * L + PI * ARM) [s, side, turn] = [2 * L + PI * ARM - l, ARM, yaw + PI]
    else {
      const a = (l - 2 * L - PI * ARM) / ARM
      ;[s, side, turn] = [-ARM * sin(a), ARM * cos(a), yaw + PI - a]
    }
    out.x = x0 + ux * s + uz * side
    out.z = z0 + uz * s - ux * side
    out.y = rope(clamp(s, 0, L))
    out.yaw = turn
    out.up = l < L
    out.s = s
    return out
  }
  // The chair that comes past the loading line first, and when.
  function next(time, line = 5) {
    let best = null
    for (let k = 0; k < count; k++) {
      const l = (((k * loop) / count + time * PACE) % loop + loop) % loop,
        wait = ((line - l + loop) % loop) / PACE
      if (!best || wait < best.wait) best = { k, wait }
    }
    return best
  }
  // Masts and ropes, for whoever flies too low.
  function collide(x, y, z) {
    const dx = x - x0,
      dz = z - z0,
      s = dx * ux + dz * uz,
      e = dx * uz - dz * ux
    if (s < -6 || s > L + 6 || abs(e) > 6) return false
    const i = clamp(Math.round((s / L) * n), 0, n),
      m = masts[i]
    if (hypot(x - m.x, z - m.z) < 0.55 && y < m.y + 0.6) return true
    if (abs(y - m.y - 0.2) < 0.45 && abs(s - m.s) < 0.6 && abs(e) < ARM + 0.6) return true
    // The two ends: a machine house on legs over the wheel.
    if (m.end && abs(s - m.s) < 5 && abs(e) < 3.6 && y > m.y + 0.1 && y < m.y + 2.7) return true
    return s > 0 && s < L && abs(abs(e) - ARM) < 0.3 && abs(y - rope(s)) < 0.3
  }
  return { L, ux, uz, yaw, masts, rope, chair, next, count, collide, x0, z0, x1, z1, pace: PACE }
}
const red = hex(0xb3261e),
  iron = hex(0x3c4448),
  snow = [0.53, 0.57, 0.63]
function mast() {
  const b = new Builder()
  b.tube([0, -30, 0], [0, 0.1, 0], 0.46, 0.36, hex(0x7f898d), STEEL, 12)
  b.box(0, 0, 0, 2 * ARM + 1, 0.36, 0.42, iron, PAINT)
  b.box(0, 0.36, 0, 2 * ARM + 0.9, 0.09, 0.36, snow, PLAIN)
  for (const e of [-1, 1]) {
    b.box(e * ARM, -0.24, 0, 0.12, 0.2, 2.6, iron, PAINT)
    for (let i = -2; i <= 2; i++) b.tube([e * ARM - 0.07, -0.12, i * 0.5], [e * ARM + 0.07, -0.12, i * 0.5], 0.17, 0.17, dark, PLAIN, 10)
  }
  return b
}
function bench() {
  const b = new Builder(),
    bar = (p, q, r = 0.035) => b.tube(p, q, r, r, hex(0xaeb6ba), STEEL, 6)
  bar([0, 0, 0], [0, -0.9, -0.1], 0.045)
  bar([0, -0.9, -0.1], [0, -1.25, -0.52], 0.045)
  bar([-0.92, -1.3, -0.52], [0.92, -1.3, -0.52], 0.045)
  for (const e of [-1, 1]) {
    bar([e * 0.92, -1.3, -0.52], [e * 0.92, -DROP + 0.02, -0.3])
    bar([e * 0.92, -DROP + 0.02, -0.3], [e * 0.92, -DROP + 0.02, 0.22])
    bar([e * 0.92, -1.95, -0.42], [e * 0.92, -2.02, 0.3], 0.028)
  }
  b.box(0, -DROP, -0.03, 1.8, 0.07, 0.5, hex(0x23282c), PLAIN)
  b.box(0, -DROP + 0.12, -0.36, 1.8, 0.55, 0.06, hex(0x23282c), PLAIN)
  bar([-0.92, -2.02, 0.3], [0.92, -2.02, 0.3], 0.026)
  return b
}
const jackets = [0xd8432a, 0x2c6fb5, 0xe0b021, 0x2f8f5a, 0xe86aa0, 0x17b3b0, 0xf0ece2, 0x6b4a8a].map(hex),
  trousers = [0x1d2126, 0x2b3f5c, 0x3a3f36, 0xd9d6cc].map(hex)
// Helmet, goggles, skis: what makes a person a skier.
function gear(b, [x, y, z], seated, k) {
  const h = y + (seated ? 0.5 : 0.86) + 0.75
  b.ball(x, h, z, 0.115, 0.13, 0.13, jackets[(k * 3 + 1) % 8], PAINT, 12)
  b.box(x, h - 0.045, z + 0.09, 0.17, 0.07, 0.06, hex(0x20262c), GLASS, 1)
  for (const e of [-1, 1]) {
    const u = x + e * 0.12,
      foot = seated ? [y + 0.02, z + 0.42] : [y, z + 0.05]
    b.box(u, foot[0], foot[1] + 0.05, 0.085, 0.022, 1.66, jackets[(k * 5 + 2) % 8], PAINT)
    b.face([[u - 0.042, foot[0] + 0.02, foot[1] + 0.88], [u + 0.042, foot[0] + 0.02, foot[1] + 0.88], [u + 0.03, foot[0] + 0.12, foot[1] + 1.06], [u - 0.03, foot[0] + 0.12, foot[1] + 1.06]], jackets[(k * 5 + 2) % 8], PAINT)
    b.box(u, foot[0] + 0.02, foot[1] - 0.03, 0.11, 0.17, 0.3, hex(0x1b1d20), PLAIN)
  }
}
// The boots, bindings and deck stay on the surface while the rest of the
// rider angles into the turn. One instanced equipment batch per sport.
const skiProfile = [[-0.79, 0.038, 0.032], [-0.74, 0.012, 0.051], [-0.61, 0, 0.051], [0, 0, 0.043], [0.63, 0, 0.055], [0.79, 0.024, 0.059], [0.89, 0.078, 0.043], [0.92, 0.09, 0.012]]
const boardProfile = [[-0.8, 0.09, 0.061], [-0.74, 0.043, 0.12], [-0.58, 0, 0.14], [0, 0, 0.122], [0.58, 0, 0.14], [0.74, 0.043, 0.12], [0.8, 0.09, 0.061]]
function equipment(ski) {
  const b = new Builder(),
    toe = hex(0x151d29),
    accent = hex(ski ? 0xd95129 : 0x1a8da4),
    side = hex(0x79828c),
    deck = ski ? skiProfile : boardProfile
  for (const x of ski ? [-0.155, 0.155] : [0]) {
    for (let i = 1; i < deck.length; i++) {
      const [z0, y0, w0] = deck[i - 1],
        [z1, y1, w1] = deck[i],
        p = [x - w0, y0, z0],
        q = [x - w1, y1, z1],
        r = [x + w1, y1, z1],
        s = [x + w0, y0, z0],
        [a, c, d, e] = [p, q, r, s].map(([x, y, z]) => [x, y + 0.018, z])
      b.face([a, c, d, e], i === 2 || i === deck.length - 2 ? accent : toe, PAINT)
      b.face([s, r, q, p], toe, PAINT)
      b.face([p, q, c, a], side, STEEL)
      b.face([e, d, r, s], side, STEEL)
    }
  }
  for (const e of [-1, 1]) {
    const x = ski ? e * 0.155 : 0,
      z = ski ? 0 : e * 0.27
    b.frame(x, 0, z, ski ? 0 : PI / 2 - e * 0.25)
    b.box(0, 0.017, ski ? 0.018 : 0, 0.121, 0.035, ski ? 0.325 : 0.263, toe, PAINT)
    b.ball(0, 0.10, 0.02, 0.06, 0.069, 0.157, toe, PLAIN, 8)
    b.tube([0, 0.087, -0.04], [0, 0.24, 0.012], 0.068, 0.078, toe, PLAIN, 8)
    b.tube([0, 0.163, -0.012], [0, 0.19, -0.003], 0.076, 0.077, accent, PAINT, 8)
    if (ski) {
      b.box(0, 0.036, 0.176, 0.104, 0.039, 0.079, side, PAINT)
      b.box(0, 0.03, -0.141, 0.091, 0.093, 0.065, toe, PAINT)
      b.box(0, 0.085, -0.173, 0.079, 0.026, 0.068, side, STEEL)
    } else {
      b.box(0, 0.043, -0.123, 0.133, 0.174, 0.018, side, PAINT)
      for (const f of [-1, 1]) {
        b.box(0.062 * f, 0.037, 0.011, 0.016, 0.047, 0.204, side, PAINT)
        b.tube([f * 0.067, 0.068, 0.088], [0, 0.161, 0.097], 0.019, 0.022, accent, PAINT, 6)
      }
    }
  }
  return b
}
function riders(k) {
  const b = new Builder()
  for (const [i, x] of [[0, -0.62], [1, 0], [2, 0.6]]) {
    if (k === i) continue
    const j = i + 3 * k
    person(b, { at: [x, -DROP - 0.4, -0.12], pose: 'sit', coat: jackets[(j * 3) % 8], legs: trousers[j % 4], tone: skinTones[j % 4], height: 0.94 })
    gear(b, [x, -DROP - 0.36, -0.08], true, j)
  }
  return b
}
function wheel() {
  const b = new Builder()
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * 2 * PI,
      c = ((i + 1) / 28) * 2 * PI
    b.tube([ARM * cos(a), 0, ARM * sin(a)], [ARM * cos(c), 0, ARM * sin(c)], 0.09, 0.09, iron, STEEL, 6)
    if (i % 4 === 0) b.tube([0, 0, 0], [ARM * cos(a), 0, ARM * sin(a)], 0.06, 0.05, red, PAINT, 6)
  }
  b.tube([0, -0.35, 0], [0, 0.35, 0], 0.3, 0.3, steel, STEEL, 12)
  return b
}
// A roofed drive unit on two legs, and a hut for whoever looks after it.
function terminal(b, m, yaw, height) {
  b.frame(m.x, m.y, m.z, yaw)
  for (const e of [-1, 1]) {
    b.tube([0, -m.y + m.ground - 3, e * 1.6], [0, 0.2, e * 1.6], 0.42, 0.34, hex(0xb9b7b0), MATTE, 14)
    b.box(e * 1.75, 0.2, 0, 0.14, 1.5, 9.4, red, PAINT)
    b.box(e * 1.76, 0.75, 0, 0.16, 0.5, 8.6, dark, GLASS)
  }
  b.box(0, 0.2, 0, 3.5, 0.2, 9.4, iron, PAINT)
  for (const f of [-1, 1]) b.box(0, 0.2, f * 4.65, 3.6, 1.5, 0.14, red, PAINT)
  // A curved roof, deep in snow.
  const arc = (r) => Array.from({ length: 9 }, (_, i) => [-2.05 + (i / 8) * 4.1, 1.7 + r + 0.55 * sin((i / 8) * PI)])
  for (const [r, c, l] of [[0, iron, PAINT], [0.38, snow, PLAIN]]) {
    const a = arc(r)
    for (let i = 0; i < 8; i++) b.face([[a[i][0], a[i][1], 5.1], [a[i + 1][0], a[i + 1][1], 5.1], [a[i + 1][0], a[i + 1][1], -5.1], [a[i][0], a[i][1], -5.1]], c, l)
    for (const f of [-1, 1]) {
      const end = [[-2.05, 1.65, f * 5.1], [2.05, 1.65, f * 5.1], ...a.map(([x, y]) => [x, y, f * 5.1]).reverse()]
      b.face(f > 0 ? end : end.reverse(), c, l)
    }
  }
  const [hx, hz] = [m.x + 7.5 * cos(yaw) + 2 * sin(yaw), m.z - 7.5 * sin(yaw) + 2 * cos(yaw)],
    g = height(hx, hz)
  b.frame(hx, g, hz, yaw)
  b.box(0, -2, 0, 2.6, 4.4, 2.6, wood[2], BOARDS, 1.6)
  b.box(0, 2.4, 0, 3.1, 0.14, 3.1, wood[1], BOARDS, 1.6)
  b.box(0, 2.54, 0, 3.0, 0.4, 3.0, snow, PLAIN)
  for (const f of [-1, 1]) b.box(f * 1.29, 1.05, 0, 0.06, 0.85, 1.7, dark, GLASS)
  b.box(0, 1.05, 1.29, 1.7, 0.85, 0.06, dark, GLASS)
  return { x: hx, z: hz, y: g - 2, top: g + 2.95, w: 1.5, d: 1.5, cos: cos(yaw), sin: sin(yaw) }
}
const colours = { blue: 0x1f5fae, red: 0xc02a20, black: 0x17181b }
function pole(colour) {
  const b = new Builder(),
    c = hex(colours[colour])
  b.tube([0, -0.5, 0], [0, 1.55, 0], 0.028, 0.024, c, PLAIN, 6)
  b.tube([0, 1.55, 0], [0, 1.9, 0], 0.03, 0.028, hex(0xe8641c), PLAIN, 6)
  for (const f of [-1, 1]) {
    const ring = Array.from({ length: 14 }, (_, i) => [0.23 * cos((i / 14) * 2 * PI) * f, 1.3 + 0.23 * sin((i / 14) * 2 * PI), f * 0.035])
    b.face(ring, c, PAINT)
    const edge = ring.map(([x, y, z]) => [x * 1.13, 1.3 + (y - 1.3) * 1.13, z - f * 0.004])
    b.face(edge, hex(0xf2f0ea), PAINT)
  }
  return b
}
// Crossed skis warn traffic uphill. Beside the pair of patrollers are a
// rescue pack, an orange probe and a detached set of skis or a board.
function aidStations(b, groups, snow) {
  for (const { crew, yaw, pack, sign } of groups) {
    const red = hex(0xf4421e), white = hex(0xe9efea)
    b.frame(sign.x, snow(sign.x, sign.z), sign.z, -yaw)
    for (const e of [-1, 1]) {
      const point = (t, w = 0, d = 0) => [e * (t * 0.51 - 0.25) + w, t, e * 0.021 + d]
      for (const [a, h, tint] of [[-0.25, 1.12, dark], [1.12, 1.23, white], [1.23, 1.37, red]])
        for (const f of [-1, 1]) {
          const w = 0.056 * f
          b.face([point(a,-w),point(a,w),point(h,w),point(h,-w)], tint, PAINT)
        }
      b.box(0, 0.39, 0.07 * e, 0.082, 0.075, 0.094, dark, PAINT)
      b.tube(point(1.37), point(1.41,0,0.069), 0.051, 0.048, red, PAINT, 7)
    }
    b.frame(pack.x, snow(pack.x, pack.z), pack.z, -yaw)
    b.box(0, -0.061, 0, 0.48, 0.276, 0.264, red, CLOTH)
    b.box(0, 0.215, 0, 0.46, 0.035, 0.244, dark, CLOTH)
    b.box(0, 0.25, 0, 0.47, 0.041, 0.25, red, CLOTH)
    for (const e of [-1, 1]) {
      b.box(0.159 * e, -0.035, 0, 0.037, 0.331, 0.273, dark, CLOTH)
      b.box(0.159 * e, 0.108, -0.139, 0.039, 0.032, 0.009, white, PAINT)
      b.tube([0.059 * e, 0.29, 0], [0.059 * e, 0.326, 0], 0.011, 0.011, dark)
    }
    b.tube([-0.067, 0.326, 0], [0.067, 0.326, 0], 0.011, 0.011, dark)
    b.box(0, 0.122, -0.137, 0.125, 0.033, 0.011, white, PAINT)
    b.box(0, 0.076, -0.138, 0.033, 0.125, 0.011, white, PAINT)
    b.tube([-0.2, 0.21, 0], [-0.256, 0.65, 0], 0.011, 0.009, red)
    const { x, z, kind } = crew[0]
    const tack = (d, w) => {
      const u = x + sin(yaw) * d + cos(yaw) * w, v = z - cos(yaw) * d + sin(yaw) * w
      return [u, snow(u, v) + 0.016, v]
    }
    b.frame(0, 0, 0, 0)
    for (const side of kind === 'ski' ? [-0.112, 0.112] : [0]) {
      const shape = kind === 'ski' ? skiProfile : boardProfile
      for (let i = 1; i < shape.length; i++) {
        const pair = ([u,y,w]) => [-w, w].map(t => {
          const a = tack(0.78 + side + t, u)
          a[1] += y
          return a
        })
        const prev = shape[i - 1], last = shape[i]
        const steps = Math.ceil((last[0] - prev[0]) / 0.14)
        let [a, c] = pair(prev)
        for (let j = 1; j <= steps; j++) {
          const [d, f] = pair(prev.map((v, k) => mix(v, last[k], j / steps)))
          b.face([a, d, f, c], i < 3 ? red : dark, PAINT)
          b.face([a, [a[0], a[1] - 0.045, a[2]], [d[0], d[1] - 0.045, d[2]], d], dark, PAINT)
          a = d
          c = f
        }
      }
      for (const t of [-1, 1]) {
        const ski = kind === 'ski', at = (ski ? 0.154 : 0.286) * t
        const a = tack(0.78 + side, at)
        b.box(...a, 0.109, 0.051, 0.105, dark, PLAIN)
        if (ski) b.box(a[0], a[1] + 0.051, a[2], 0.08, 0.024, 0.081, steel, STEEL)
        else {
          const point = (u, v, h) => {
            const p = tack(0.78 + v - 0.19 * t * u, at + u)
            p[1] += h
            return p
          }
          for (const e of [-1, 1])
            b.pipe([point(0.068 * e, -0.115, 0.189), point(0.068 * e, -0.088, 0.021), point(0.068 * e, 0.093, 0.021), point(0, 0.078, 0.136)], 0.018, dark, PAINT, 6)
          b.tube(point(-0.068, -0.111, 0.158), point(0.068, -0.111, 0.158), 0.037, 0.037, red, PAINT, 6)
        }
      }
    }
  }
}

// A recording holds the rider's lean and an approximate height. After a
// lateral offset or a dodge the new line can be well above the recorded one.
// Fit the equipment in the same local order as the instanced vertex shader
// (bank, pitch, then heading). Leave the body free to lean above the boots.
function fitRider(r, ski, far, snow, stationary) {
  const weight = clamp((78 - far) / 23) * clamp(r.deep / 0.24)
  r.cross = 0
  if (!weight) return r.roll
  const s = sin(r.yaw),
    c = cos(r.yaw),
    width = ski ? 0.206 : 0.14,
    span = ski ? 0.63 : 0.58,
    h = (x, z) => snow(r.x - c * x + s * z, r.z - s * x - c * z),
    pitch = atan2(h(0, -span) - h(0, span), 2 * span),
    cp = cos(pitch),
    sp = sin(pitch),
    cross = atan2((h(width, 0) - h(-width, 0)) * cp, 2 * width),
    lean = stationary ? 0 : clamp(r.roll - cross, -0.47, 0.47),
    roll = cross + (ski ? 0 : lean * 0.85),
    cr = cos(roll),
    sr = sin(roll),
    under = (x, z) => h(x * cr, z * cp + x * sr * sp) - x * sr * cp + z * sp,
    deck = ski ? skiProfile : boardProfile
  let y = -Infinity
  // The three running sections of each deck. Check both edges of each ski
  // because they may straddle a crest or opposite sides of a groomer seam.
  for (let i = 2; i <= 4; i++) {
    const z = deck[i][0],
      w = deck[i][2],
      outer = ski ? 0.155 + w : w
    y = max(y, under(-outer, z), under(outer, z))
    if (ski) y = max(y, under(-0.155 + w, z), under(0.155 - w, z))
    else y = max(y, under(0, z))
  }
  r.pitch = mix(r.pitch, pitch, weight)
  r.y = mix(r.y, y + 0.003, weight)
  r.cross = cross
  const edge = mix(r.roll, roll, weight)
  r.roll = mix(r.roll, cross + lean * (ski ? 0.8 : 1.08), weight)
  return edge
}

// Contact shade beneath the edges and boots. The larger shadow maps
// resolve the silhouette, but miss this contact, especially in Low.
function contactShade(limit) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: T.MultiplyBlending,
    vertexShader: `
      varying vec2 at; varying vec3 mark;
      void main(){
        at=position.xz;
        mark=instanceColor;
        vec4 eye=viewMatrix*instanceMatrix*vec4(position,1.);
        eye.xyz*=1.-.003;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec2 at; varying vec3 mark;
      void main(){
        vec2 p=abs(at);
        float foot=abs(p.x-.155*mark.x);
        float base=(1.-smoothstep(.01,.21-.075*mark.x,foot))*(1.-smoothstep(.36,.87,p.y));
        float body=1.-smoothstep(.0,1.,length(at*mix(vec2(1.62,1.24),vec2(1.9,.85),mark.y)));
        float shade=mark.z*((.33+.25*mark.y)*body+.36*base*(1.-mark.y));
        if(mark.y<-.5) {
          vec2 size=mark.y<-1.5?vec2(.21,.11):vec2(.11,.63);
          shade=mark.z*.34*(1.-smoothstep(.0,.15,length(max(vec2(0.),p-size))));
        }
        gl_FragColor=vec4(1.-shade*vec3(1.06,1.,.84),1.);
      }`,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(1.58, 2.38).rotateX(-PI / 2), mat, limit)
  const matrix = new T.Matrix4(), turn = new T.Matrix4().makeRotationY(PI / 2), tilt = new T.Euler(), tint = new T.Color()
  const boots = new T.Vector3(1, 1, .42)
  mesh.setColorAt(0, tint)
  mesh.count = 0
  mesh.renderOrder = 3
  mesh.frustumCulled = false
  return {
    mesh,
    audience(p, far) {
      matrix.makeRotationFromEuler(tilt.set(p.slope, PI - p.yaw, p.bank, 'YXZ'))
      matrix.scale(boots).setPosition(p.x, p.y + .011, p.z)
      mesh.setMatrixAt(mesh.count, matrix)
      mesh.setColorAt(mesh.count++, tint.setRGB(1, 0, .8 * clamp((42 - far) / 15)))
    },
    gear(group, eye, snow) {
      const { crew: [p], pack, yaw } = group, s = sin(yaw), c = cos(yaw)
      const far = hypot(eye.x - p.x, eye.z - p.z)
      if (far > 42) return
      for (const [x, z, type] of [[p.x + 0.78 * s, p.z - 0.78 * c, -1], [pack.x, pack.z, -2]]) {
        const slope = atan2(snow(x - 0.2 * s, z + 0.2 * c) - snow(x + 0.2 * s, z - 0.2 * c), 0.4)
        const bank = atan2((snow(x - 0.2 * c, z - 0.2 * s) - snow(x + 0.2 * c, z + 0.2 * s)) * cos(slope), 0.4)
        matrix.makeRotationFromEuler(tilt.set(slope, PI - yaw, bank, 'YXZ'))
        if (type === -1) matrix.multiply(turn)
        matrix.setPosition(x, snow(x, z) + 0.015, z)
        mesh.setMatrixAt(mesh.count, matrix)
        mesh.setColorAt(mesh.count++, tint.setRGB(0, type, clamp((42 - far) / 15)))
      }
    },
    add(p, c, far, snow) {
      if (far > 42 || c.deep <= 0) return
      const low = p.role === 'patient' ? 1 : p.role === 'medic' ? 0.55 : c.drop
      const alpha = clamp((42 - far) / 15) * clamp(c.deep / 0.25)
      matrix.makeRotationFromEuler(tilt.set(c.pitch, PI - c.yaw, c.cross, 'YXZ'))
      matrix.setPosition(c.x, snow(c.x, c.z) + 0.009, c.z)
      mesh.setMatrixAt(mesh.count, matrix)
      mesh.setColorAt(mesh.count++, tint.setRGB(p.kind === 'ski' ? 1 : 0, low, alpha))
    },
    flush() {
      if (mesh.count) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
    },
  }
}

export function addSlopes(scene, world, { skins, places, size, built }, shadows, ice, { park, crew, drawn = world.height }) {
  const { fleet } = skins,
    H = world.height,
    snow = (x, z) => max(drawn(x, z), park.drawn(x, z)),
    lifts = places.lifts.map((l) => planChair(l, H)),
    low = world.quality < 1
  // --- Things that stand still.
  const house = new Builder(), groups = treatment(places)
  aidStations(house, groups, snow)
  for (const lift of lifts) for (const m of [lift.masts[0], lift.masts.at(-1)]) built.add(terminal(house, m, lift.yaw, H))
  const fans = []
  const parts = [house, ...buildPark(park, H, low, fans), ...buildPiste(places, H, built)].map((b) => {
    const mesh = new T.Mesh(release(meshOf(b)), skins.still)
    mesh.matrixAutoUpdate = false
    scene.add(mesh)
    shadows.add(mesh, skins.stillShade, 2)
    return mesh
  })
  const between = lifts.flatMap((l) => l.masts.slice(1, -1).map((m) => [m, l.yaw])),
    row = fleet(mast(), between.length)
  between.forEach(([m, yaw], i) => row.spot.setXYZW(i, m.x, m.y, m.z, yaw))
  row.spot.needsUpdate = true
  const strands = []
  for (const lift of lifts)
    for (const e of [-ARM, ARM])
      for (let s = 0; s < lift.L - 1; s += 11) {
        const [a, b] = [s, min(lift.L, s + 11)].map((v) => ({ x: lift.x0 + lift.ux * v + lift.uz * e, y: lift.rope(v), z: lift.z0 + lift.uz * v - lift.ux * e }))
        strands.push([a, b])
      }
  const rope = ropeMesh(strands, size)
  scene.add(rope)
  for (const [name, colour] of Object.entries(colours)) {
    const at = places.pistes
      .filter((p) => p.colour === name)
      .flatMap(({ points, half }) =>
        points.flatMap(([x, z], i) => {
          if (i % 4 !== 1 || i > points.length - 3) return []
          const [a, b] = points[i + 1],
            l = hypot(a - x, b - z)
          return [-1, 1].map((e) => [x + ((b - z) / l) * e * (half + 1.6), z - ((a - x) / l) * e * (half + 1.6), atan2(a - x, b - z)])
        }),
      )
      // Not in the middle of another run.
      .filter(([x, z]) => [...places.pistes, places.park].every((q) => q.points.every(([a, b]) => hypot(a - x, b - z) > q.half + 1)))
    if (!at.length) continue
    const f = fleet(pole(name), at.length, { shadow: false })
    at.forEach(([x, z, yaw], i) => f.spot.setXYZW(i, x, H(x, z), z, yaw))
    f.spot.needsUpdate = true
    f.mesh.userData.colour = colour
  }
  // --- Things that move.
  const count = lifts.reduce((n, l) => n + l.count, 0),
    wheels = fleet(wheel(), 2 * lifts.length),
    chairs = fleet(bench(), count),
    seats = 14,
    crowd = [0, 1, 2, 3].map((k) => fleet(riders(k), seats)),
    people = planCrew(crew, low),
    hill = traffic(people, crew, park, groups),
    bodies = visitors(skins, hill.all, fans),
    shade = contactShade(hill.all.length + fans.length + 2 * groups.length),
    gearRows = {
      ski: fleet(equipment(true), hill.all.length),
      board: fleet(equipment(false), hill.all.length),
    },
    rows = Object.values(gearRows),
    middle = new T.Vector3(-3300, 0, -2250)
  // Both feet should touch the deck, including on a steep runout.
  for (const p of fans) {
    const a = PI - p.yaw, c = cos(a), s = sin(a)
    const at = (x, z) => snow(p.x + c * x + s * z, p.z - s * x + c * z)
    const dx = .144 * p.suit.size, dz = .054 * p.suit.stance
    const left = at(-dx, -dz), right = at(dx, dz)
    p.y = (left + right) * .5
    p.step = clamp((right - left) * .5, -.109, .109)
    p.slope = atan2(at(0, -.2) - at(0, .2), .4)
    p.bank = atan2((at(.2, 0) - at(-.2, 0)) * cos(p.slope), .4)
  }
  // --- Tracks, one for everybody, laid when the camera first comes near.
  const ink = ribbonMaterial(),
    dust = spray(low ? 900 : 1500)
  scene.add(dust.mesh, shade.mesh)
  const normal = (x, z, e = 0.6) => {
      const nx = (park.top(x - e, z) - park.top(x + e, z)) / (2 * e),
        nz = (park.top(x, z - e) - park.top(x, z + e)) / (2 * e),
        l = hypot(nx, 1, nz)
      return [nx / l, 1 / l, nz / l]
    },
    c = {},
    was = {}
  const spot = (p, t, out) => {
    follow(crew, p.l, t, out)
    if (p.aside && out.deep > 0) {
      out.x += cos(out.yaw) * p.aside
      out.z += sin(out.yaw) * p.aside
      out.y = park.top(out.x, out.z)
    } else if (p.aside) {
      out.x += cos(out.yaw) * p.aside
      out.z += sin(out.yaw) * p.aside
    }
    return out
  }
  const LONG = 110,
    bits = people
      .filter((p, i) => !low || i % 2 === 0)
      .flatMap((p) => Array.from({ length: Math.ceil(p.l.n / LONG) }, (_, i) => {
        const at = spot(p, ((i + 0.5) * LONG) / crew.rate, {})
        return { p, i, x: at.x, y: at.y, z: at.z, track: null, seen: 0 }
      }))
  function lay({ p, i }) {
    const n = min(LONG + 1, p.l.n - i * LONG),
      track = new Track(n + 1, ink),
      ski = p.kind === 'ski' ? 1 : 0
    for (let k = 0; k < n; k++) {
      const t = (i * LONG + k) / crew.rate
      spot(p, t, c)
      spot(p, t + 0.12, was)
      const dx = was.x - c.x,
        dz = was.z - c.z,
        l = hypot(dx, dz) || 1,
        soft = park.loose(c.x, c.z),
        deep = c.deep > 0.05 ? mix(0.34, 1, soft) * min(1, k ? 1 : 1) : 0
      track.add(c.x, snow(c.x, c.z), c.z, dx / l, dz / l, ...normal(c.x, c.z), mix(ski ? 0.62 : 0.4, ski ? 1.25 : 1.1, soft), deep, ski)
    }
    track.flush()
    return track
  }
  const terminals = lifts.flatMap(l => [l.masts[0], l.masts.at(-1)])
  const moving = [row, wheels, chairs, ...bodies.rows, ...rows, ...crowd]
  const chairView = new T.Frustum(), chairMatrix = new T.Matrix4()
  const cabinBall = new T.Sphere(new T.Vector3(), 9)
  const cableSpans = lifts.map(l => l.masts.slice(1).map((b, k) => {
    const a = l.masts[k]
    // Include lateral offset, terminal turns, rope sag and passengers.
    const sphere = new T.Sphere(new T.Vector3((a.x+b.x)/2, (a.y+b.y)/2, (a.z+b.z)/2),
      .5 * hypot(b.x-a.x, b.y-a.y, b.z-a.z) + SAG + 12)
    return { sphere, visible: false }
  }))
  let shown = true,
    eye = middle,
    taken = null,
    clock = null
  function move(time, point) {
    if (!shown) return
    const dt = clock === null ? 0 : clamp(time - clock, 0, 0.1)
    clock = time
    terminals.forEach((m, i) => wheels.spot.setXYZW(i, m.x, m.y, m.z, (-time * PACE) / ARM))
    wheels.spot.needsUpdate = true
    // Nobody can tell a skier from a kilometre away.
    for (const row of rows) row.mesh.geometry.instanceCount = 0
    bodies.begin()
    shade.mesh.count = 0
    if (point) bodies.watch(time, eye, point, shade)
    for (const group of groups) shade.gear(group, eye, snow)
    for (const p of hill.all) {
      if (!hill.enabled(p)) continue
      hill.sample(p, time, c)
      const far = hypot(c.x - eye.x, c.z - eye.z)
      if (far > (low ? 500 : 1000)) continue
      hill.sample(p, time, c, true)
      if (c.deep > 0 && far < 260) c.y += H(c.x, c.z) - world.base(c.x, c.z)
      const edge = fitRider(c, p.kind === 'ski', far, snow, !!p.role)
      if (!p.role || p.role === 'lookout') {
        const row = gearRows[p.kind], k = row.mesh.geometry.instanceCount++
        row.spot.setXYZW(k, c.x, c.y, c.z, PI - c.yaw)
        row.tilt.setXYZ(k, c.pitch, edge, 0)
      }
      bodies.add(p, c, edge, time, far)
      shade.add(p, c, far, snow)
      // Snow comes off the loaded edge and the final braking skid.
      if (dt && far < 110 && c.speed > 1.2 && c.deep > 0.24) {
        const load = max(c.brake, clamp(abs(c.roll - c.cross) * 1.6))
        const near = clamp((60 - far) / 34), pace = clamp(c.speed / 11)
        const rate = (low ? 8 : 17) * (.37 + load * (1 + 2.5 * near)) * pace
        p.spray = (p.spray || 0) + dt * rate
        while (p.spray >= 1) {
          p.spray--
          const side = Math.sign(c.roll - c.cross) || 1, soft = park.loose(c.x, c.z)
          const s = sin(c.yaw), q = cos(c.yaw), out = -side * (.65 + 2.7 * load * Math.random())
          const loose = Math.random() < .25 + .43 * soft
          const size = loose ? .455 + .28 * soft + .09 * load : .12 + .12 * Math.random()
          const slip = .58 + .21 * Math.random(), up = .77 + (1.6 * load + .6 * soft) * Math.random()
          dust.puff(time, c.x - s * slip, c.y + .14, c.z + q * slip, s * 2 + q * out, up, -q * 2 + s * out, size)
        }
      }
    }
    bodies.flush()
    shade.flush()
    for (const row of rows) row.spot.needsUpdate = row.tilt.needsUpdate = true
  }
  const flakes = snowfall(low ? 1300 : 3600)
  scene.add(flakes.mesh)
  return {
    lifts,
    dust,
    ink,
    collide: (x, y, z) => lifts.some((l) => l.collide(x, y, z)),
    solid: () => false,
    move,
    // Big Air shares its run-out with the entrance to the Superpipe.
    reserve: hill.reserve,
    bump: hill.bump,
    traffic: hill.list,
    // The chair he sits in has nobody else in it.
    take: (lift, k) => (taken = lift ? [lift, k] : null),
    // The foot of a lift within reach, or its head.
    lift: (x, z, reach = 15) => lifts.find((l) => hypot(x - l.x0 - l.ux * 3, z - l.z0 - l.uz * 3) < reach),
    update(camera, time, point) {
      eye = camera.position
      const away = hypot(eye.x - middle.x, eye.z - middle.z)
      shown = away < 4200
      shade.mesh.visible = shown
      for (const f of moving) f.mesh.visible = shown
      for (const m of parts) m.visible = m.geometry.boundingSphere.center.distanceTo(eye) < (low ? 1100 : 2600) + m.geometry.boundingSphere.radius
      if (shown) {
        move(time, point)
        const n = [0, 0, 0, 0]
        let i = 0
        chairView.setFromProjectionMatrix(chairMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
        for (let j = 0; j < lifts.length; j++) {
          const lift = lifts[j], spans = cableSpans[j]
          let any = false
          for (const span of spans) {
            span.visible = span.sphere.distanceToPoint(eye) < 300 || chairView.intersectsSphere(span.sphere)
            any ||= span.visible
          }
          if (!any) continue
          for (let k = 0; k < lift.count; k++) {
            lift.chair(k, time, c)
            if (!spans[clamp(floor(c.s * spans.length / lift.L), 0, spans.length-1)].visible) continue
            cabinBall.center.set(c.x, c.y, c.z)
            if (cabinBall.distanceToPoint(eye) > 300 && !chairView.intersectsSphere(cabinBall)) continue
            const sway = 0.02 * sin(time * 1.2 + k * 2.1)
            chairs.spot.setXYZW(i, c.x, c.y, c.z, c.yaw)
            chairs.tilt.setXYZ(i++, sway, 0, 0)
            const kind = (k * 7) % 5
            if (taken?.[0] === lift && taken[1] === k) continue
            if (c.up && kind < 4 && n[kind] < seats && hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z) < (low ? 260 : 420)) {
              crowd[kind].spot.setXYZW(n[kind], c.x, c.y, c.z, c.yaw)
              crowd[kind].tilt.setXYZ(n[kind]++, sway, 0, 0)
            }
          }
        }
        chairs.mesh.geometry.instanceCount = i
        crowd.forEach((f, k) => {
          f.mesh.geometry.instanceCount = n[k]
          f.spot.needsUpdate = f.tilt.needsUpdate = true
        })
        chairs.spot.needsUpdate = chairs.tilt.needsUpdate = true
      }
      // The player can ride powder beyond the chairlifts' draw distance.
      dust.update(time)
      // One new stretch of track a frame is plenty.
      let work = 1
      for (const b of bits) {
        const d = shown ? hypot(b.x - eye.x, b.y - eye.y, b.z - eye.z) : Infinity,
          near = d < (low ? 420 : 620)
        if (near && !b.track && work-- > 0) {
          b.track = lay(b)
          scene.add(b.track.mesh)
        }
        if (b.track) b.track.mesh.visible = near
      }
      const cold = frostland(eye.x, eye.z) * (1 - ice.shade(eye.x, eye.y, eye.z))
      // On a powder day it has not stopped yet.
      flakes.update(eye, time, cold * (1 + 1.6 * max(0, air.fresh.value)))
    },
  }
}
// A few flakes always in the air, in a box that travels with the camera.
function snowfall(count) {
  const r = rng(77),
    g = new T.BufferGeometry(),
    at = new Float32Array(count * 4)
  for (let i = 0; i < at.length; i++) at[i] = r()
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3))
  g.setAttribute('seed', new T.BufferAttribute(at, 4))
  const uniforms = { eye: { value: new T.Vector3() }, amount: { value: 0 }, skyColor: air.skyColor, airTime: air.airTime, tall: { value: 1 } }
  const mesh = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec4 seed;uniform vec3 eye;uniform float airTime,tall;varying float see;
        const vec3 BOX=vec3(64.,44.,64.);
        void main(){
          vec3 p=seed.xyz*BOX+airTime*vec3(1.1,-1.35-.7*seed.w,.55)+vec3(sin(airTime*.9+seed.w*40.),0.,cos(airTime*.7+seed.w*60.))*.55;
          p=eye+mod(p-eye,BOX)-BOX*.5;vec4 v=viewMatrix*vec4(p,1.);float d=length(v.xyz);
          gl_Position=projectionMatrix*v;float px=.021*(.6+seed.w)*projectionMatrix[1][1]*tall*.5/max(d,.4);
          gl_PointSize=clamp(px,1.4,16.);see=min(1.,px/1.4)*smoothstep(32.,20.,d)*smoothstep(.5,2.,d);
        }`,
      fragmentShader: `uniform vec3 skyColor;uniform float amount;varying float see;
        void main(){float r=length(gl_PointCoord-.5);float a=(1.-smoothstep(.18,.5,r))*see*amount*.85;if(a<.01)discard;gl_FragColor=vec4(vec3(1.15,1.2,1.3)*clamp(skyColor.g*1.45,.2,1.),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = 9
  mesh.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget()
    uniforms.tall.value = target ? target.height : renderer.domElement.height
  }
  return {
    mesh,
    update(eye, time, amount) {
      uniforms.eye.value.copy(eye)
      uniforms.amount.value = amount
      mesh.visible = amount > 0.02
    },
  }
}
