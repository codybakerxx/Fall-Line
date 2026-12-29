import * as T from 'three'
import { balloonGLSL, balloonMotion, contact, shell } from './balloon.js'
import { BOARDS, Builder, CLOTH, LAMP, PAINT, PLAIN, STEEL, hex } from './build.js'
import { MIRRORED } from './mirror.js'
import { person, skinTones } from './people.js'
import { cells, plaque } from './signs.js'
import { Site } from './solids.js'
import { rng, starts } from './world.js'

// Who else is out over the Fourteeners: hot-air balloons, paragliders in the
// updraught, and rafts on the river below Mirror Lake. One balloon stands still
// high over the gorge with its door open, and that is a place to jump from.
const { PI, abs, atan2, cos, floor, hypot, max, min, sin, sqrt } = Math
const wicker = [0xb08a55, 0x9c7743, 0xbd9a66].map(hex),
  leather = hex(0x5a3a22),
  steel = hex(0x9aa0a4),
  dark = hex(0x25272a)
plaque('balloon', 'FALL LINE  \u00b7  MIND THE STEP', '#1d2126', '#ffb21a')

// --- balloons ---
const BALL = 8.6, // the widest half width of an envelope
  MIDDLE = 15.6, // how high its middle hangs over the floor of the basket
  MOUTH = [1.55, 4.7],
  GORES = 16
// Half a cut through the envelope, from the mouth to the crown: a cone that
// runs into a ball.
export const outline = (() => {
  const at = (a) => [BALL * sin(a), MIDDLE + 0.97 * BALL * cos(a)]
  let best = [1e9, 2]
  for (let a = 1.7; a < 2.7; a += 0.005) {
    const [r, y] = at(a),
      t = (r - MOUTH[0]) / -cos(a),
      miss = abs(y - t * 0.97 * sin(a) - MOUTH[1])
    if (miss < best[0]) best = [miss, a]
  }
  const [r, y] = at(best[1]),
    rows = []
  for (let i = 0; i < 6; i++) rows.push([MOUTH[0] + ((r - MOUTH[0]) * i) / 6, MOUTH[1] + ((y - MOUTH[1]) * i) / 6])
  for (let i = 0; i <= 13; i++) rows.push(at(best[1] * (1 - i / 13) + 0.004))
  return rows
})()
// How wide the envelope is at a height over the floor of the basket.
export function girth(y) {
  for (let i = 1; i < outline.length; i++) {
    const [a, b] = [outline[i - 1], outline[i]]
    if (y >= a[1] && y < b[1]) return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])
  }
  return 0
}
function envelope(b, colors) {
  const PER = 3,
    n = GORES * PER,
    ring = ([r, y], k = 1, swell = 0.024) =>
      Array.from({ length: n }, (_, i) => {
        const a = (-i / n) * 2 * PI,
          // Cloth swells out between the tapes that carry the basket.
          q = r * k * (1 + (i % PER ? swell * min(1, r / 5) : 0))
        return [q * cos(a), y, q * sin(a)]
      })
  b.loft(
    outline.map((o) => ring(o)),
    (r, i) => [colors(floor(i / PER), r), CLOTH],
    { crease: 0.55, scale: 3 },
  )
  // Close the tiny gap where the gores meet at the crown.
  b.face(ring(outline.at(-1)), colors(0, outline.length - 1), CLOTH)
  // Its inside, lit through the cloth.
  const m = GORES,
    inner = outline.filter((_, i) => i % 3 === 0 || i === outline.length - 1).map(([r, y]) => Array.from({ length: m }, (_, i) => [r * 0.985 * cos((i / m) * 2 * PI), y, r * 0.985 * sin((i / m) * 2 * PI)]))
  b.loft(inner, (r, i) => [colors(m - 1 - i, r * 3).map((v) => 0.12 + v * 0.75), PLAIN], { crease: 0 })
  // A skirt round the mouth, of cloth that does not burn.
  b.lathe(0, MOUTH[1] - 0.95, 0, [[1.28, 0], [1.56, 1.0]], dark, CLOTH, 16)
}
function basket(b, size, { door = false, riders = [], sign = false } = {}) {
  const s = size / 2,
    tall = 1.12
  b.box(0, -0.12, 0, size, 0.12, size, leather, BOARDS, 1)
  for (const [x, z, w, d] of [[-s, 0, 0.09, size], [s, 0, 0.09, size], [0, -s, size, 0.09], [0, s, size, 0.09]]) {
    if (door && z > 0) continue
    // Woven in bands, a little darker every other one.
    for (let i = 0; i < 7; i++) b.box(x, (i * tall) / 7, z, w + (i % 2) * 0.03, tall / 7, d + (i % 2) * 0.03, wicker[i % 3], BOARDS, 0.7)
    b.tube([x - (w > 1 ? s : 0), tall, z - (d > 1 ? s : 0)], [x + (w > 1 ? s : 0), tall, z + (d > 1 ? s : 0)], 0.07, 0.07, leather, CLOTH, 8)
  }
  if (door) {
    // Where the fourth side would be: a step out over nothing.
    b.box(0, -0.14, s + 0.55, 1.3, 0.09, 1.1, hex(0xc9a26a), BOARDS, 1)
    for (const e of [-1, 1]) b.box(e * (s - 0.18), 0, s, 0.36, tall, 0.09, wicker[1], BOARDS, 0.7)
    for (const e of [-1, 1]) b.tube([e * 0.62, -0.2, s + 1.05], [e * 0.5, -0.12, s], 0.03, 0.03, steel, STEEL, 6)
  }
  // Uprights, the burner on its frame, and the wires to the envelope.
  const f = min(s, 0.95)
  for (const e of [-1, 1])
    for (const d of [-1, 1]) {
      b.tube([e * (s - 0.05), tall, d * (s - 0.05)], [e * f * 0.8, 2.75, d * f * 0.8], 0.045, 0.04, leather, CLOTH, 6)
      b.tube([e * f * 0.8, 2.75, d * f * 0.8], [e * MOUTH[0] * 0.7, MOUTH[1], d * MOUTH[0] * 0.7], 0.018, 0.018, steel, STEEL, 4)
      b.tube([e * f * 0.8, 2.75, d * f * 0.8], [e * f * 0.8, 2.75, -d * f * 0.8], 0.035, 0.035, steel, STEEL, 6)
      b.tube([e * f * 0.8, 2.75, d * f * 0.8], [-e * f * 0.8, 2.75, d * f * 0.8], 0.035, 0.035, steel, STEEL, 6)
    }
  for (const e of [-1, 1]) {
    b.tube([e * 0.24, 2.62, 0], [e * 0.24, 3.0, 0], 0.13, 0.17, steel, STEEL, 10)
    b.tube([e * f * 0.8, 2.75, 0], [e * 0.24, 2.75, 0], 0.03, 0.03, steel, STEEL, 6)
    // Gas bottles in the corners.
    b.tube([e * (s - 0.3), 0, -s + 0.3], [e * (s - 0.3), 0.85, -s + 0.3], 0.17, 0.17, hex(0xb9bdb8), PAINT, 10)
  }
  if (sign) for (const e of [-1, 1]) b.sign(e * (s + 0.075), 0.34, 0, (e * PI) / 2, 0.3, cells.balloon, null, 0)
  crew(b, riders)
}
function crew(b, riders) {
  riders.forEach(([x, z, turn, coat, pose], i) => person(b, { at: [x, 0, z], turn, pose, coat: hex(coat), legs: hex(0x2f3a45), hat: i % 2 ? hex(0x39414c) : null, tone: skinTones[i % 4], height: 0.97, sides: 7 }))
}
const paint = (...list) => list.map(hex)
const [sunny, berry, meadow, fjord, checks, brand] = [
  paint(0xf6c21c, 0xf08a1d, 0xe2442b, 0xb52463, 0x6a3396, 0x2f58b5, 0x2a9bc4, 0x46b04c),
  paint(0xc81f34, 0xf4efe2, 0xc81f34, 0x8b1126),
  paint(0x1f7f6b, 0xf2e6bf, 0xe9a11f, 0x155a4d),
  paint(0x1c4f9c, 0x3fa0d8, 0xf3f5f2, 0x12326b),
  paint(0xf5d13a, 0x23262b, 0xe4572e, 0xf7f0dd),
  paint(0xff9d0a, 0x15171a, 0xffc21f, 0xfff3d6),
]
const sew = {
  // Diagonals that wind round it.
  sunny: (g, r) => sunny[(g + floor(r / 2)) % 8],
  // Bold gores with a zigzag belt.
  berry: (g, r) => (r > 8 && r < 13 && (r - 9 + (g % 4 < 2 ? g % 2 : 1 - (g % 2))) % 4 < 2 ? berry[1] : berry[g % 2 ? 0 : 3]),
  // Two broad belts.
  meadow: (g, r) => (r < 6 ? meadow[3] : r < 8 ? meadow[2] : r < 10 ? meadow[1] : r < 12 ? meadow[2] : r === 15 ? meadow[1] : meadow[0]),
  // Sky below, snow on top, with peaks between.
  fjord: (g, r) => (r > 11 + [0, 1, 2, 1][g % 4] ? fjord[2] : r > 8 + [0, 1, 2, 1][g % 4] ? fjord[1] : fjord[g % 2 ? 0 : 3]),
  checks: (g, r) => (r > 7 && r < 16 ? checks[(floor(r / 2) + g) % 2 ? 0 : 1] : checks[g % 2 ? 2 : 3]),
  // The colours of his wingsuit.
  brand: (g, r) => (r > 9 && r < 12 ? brand[3] : r > 7 && r < 14 ? brand[1] : brand[g % 2 ? 0 : 2]),
}
// [colours, middle of its round, height, how far it drifts, how long one round takes, where it is at the start]
const drifters = [
  ['sunny', 20, 7230, 1690, 150, 210, 760, 0.1],
  ['berry', -120, 6420, 2085, 120, 170, 820, 0.45],
  ['meadow', 330, 7010, 1865, 110, 150, 700, 0.7],
  ['fjord', -250, 5560, 2560, 100, 190, 900, 0.25],
  ['checks', 210, 7760, 1640, 170, 110, 840, 0.9],
  ['sunny', 160, 4960, 2905, 90, 160, 980, 0.55],
  ['berry', -240, 3560, 3510, 130, 120, 940, 0.8],
  ['fjord', 420, 6300, 2290, 90, 160, 860, 0.35],
]
const crews = {
  sunny: [[-0.3, 0.2, 0.4, 0xe0762a, 'wave'], [0.32, 0.1, -0.5, 0x3f6fae, 'stand'], [0, -0.35, 2.4, 0x3c8f6a, 'stand']],
  berry: [[-0.25, 0.25, 0.2, 0xf0e6cf, 'stand'], [0.3, 0.15, -0.4, 0x2c6fb5, 'wave']],
  meadow: [[-0.3, 0.1, -0.7, 0xc23b34, 'stand'], [0.3, 0.2, 0.5, 0x7a4f8e, 'wave'], [0, -0.35, 3.1, 0xe0a63a, 'stand']],
  fjord: [[0.28, 0.2, 0.3, 0xd8b43a, 'wave'], [-0.3, 0, -1.1, 0x9b3a50, 'stand']],
  checks: [[-0.28, 0.24, 0.1, 0x3c8f8a, 'wave'], [0.3, 0.0, 1.0, 0xe0762a, 'stand']],
}

// --- paragliders ---
function glider(b, color, second) {
  // A wing of cells in an arc, thick in front and thin behind.
  const n = 26,
    ribs = Array.from({ length: n + 1 }, (_, i) => {
      const u = (i / n) * 2 - 1,
        a = u * 1.02,
        c = 2.5 * sqrt(max(0.06, 1 - u * u * 0.86)),
        x = 5.4 * sin(a),
        y = 6.4 + 3.1 * (cos(a) - 1) * 1.15,
        thick = 0.3 * sqrt(max(0.1, 1 - u * u * 0.8))
      const section = [[0.5, 0.02], [0.46, 0.55], [0.28, 0.98], [0, 0.9], [-0.28, 0.5], [-0.5, 0], [-0.2, -0.1], [0.2, -0.14], [0.44, -0.12]]
      return section.map(([v, h]) => [x + sin(a) * h * thick, y + cos(a) * h * thick, v * c + 0.1])
    })
  b.loft(
    ribs.map((r) => r.slice().reverse()),
    (r, i) => [(r + 3) % 9 < 2 || r < 2 || r > n - 3 ? second : i > 5 ? color : color.map((v) => v * 0.96), CLOTH],
    { crease: 0.4, scale: 2 },
  )
  // Lines gather at two carabiners, he sits below them.
  for (const e of [-1, 1])
    for (let i = 1; i < 7; i++) {
      const a = (e * i * 1.0) / 7
      for (const v of [0.7, -0.35]) b.tube([5.4 * sin(a), 6.3 + 3.56 * (cos(a) - 1), v], [e * 0.24, 1.05, 0.08], 0.012, 0.012, hex(0x54585c), STEEL, 3)
    }
  b.ball(0, 0.42, -0.12, 0.3, 0.34, 0.36, dark, CLOTH, 10)
  person(b, { at: [0, 0, 0], pose: 'sit', coat: second, legs: hex(0x2b2f36), hat: color, height: 0.95 })
}
const soarers = [
  { x: -560, z: 4350, y: 3560, r: 85, w: 0.115, kind: 0 },
  { x: -470, z: 4520, y: 3380, r: 70, w: -0.13, kind: 1 },
  { x: 420, z: 5900, y: 2520, r: 90, w: 0.11, kind: 1 },
  { x: 330, z: 7180, y: 1735, r: 65, w: 0.14, kind: 0 },
  { x: -330, z: 6520, y: 2230, r: 75, w: -0.125, kind: 0 },
]

// --- rafts ---
function raft(b, color) {
  const n = 28,
    half = [1.02, 2.15],
    hull = (k) => {
      // Rounded at both ends, and turned up there.
      const a = (k / n) * 2 * PI,
        x = half[0] * Math.sign(cos(a)) * abs(cos(a)) ** 0.62,
        z = half[1] * Math.sign(sin(a)) * abs(sin(a)) ** 0.8
      return [x, 0.18 + 0.36 * max(0, (abs(z) - 1.1) / 1.05) ** 1.6, z]
    }
  for (let k = 0; k < n; k++) {
    b.tube(hull(k), hull(k + 1), 0.27, 0.27, color, PAINT, 10)
    b.ball(...hull(k), 0.27, 0.27, 0.27, color, PAINT, 8)
  }
  for (const z of [-1.0, 0, 1.0]) b.tube([-0.85, 0.3, z], [0.85, 0.3, z], 0.2, 0.2, color.map((v) => v * 0.8), PAINT, 10)
  b.box(0, 0.0, 0, 1.7, 0.08, 3.6, hex(0x2f3236), PLAIN)
  b.pipe(Array.from({ length: n + 1 }, (_, k) => hull(k).map((v, i) => (i === 0 ? v * 1.24 : i === 1 ? v + 0.12 : v * 1.11))), 0.018, hex(0xf0ead8), CLOTH, 4)
  const vest = hex(0xd8322b),
    helmet = hex(0xf2c230)
  const seats = [[-0.86, 1.05, 0], [0.86, 0.95, 1], [-0.86, -0.1, 2], [0.86, -0.15, 3], [0, -1.75, 4]]
  for (const [x, z, i] of seats) {
    const e = x < 0 ? -1 : x > 0 ? 1 : 0
    person(b, { at: [x * 0.94, 0.02, z - 0.12], turn: -e * 0.25, pose: 'sit', coat: hex([0x2f6fae, 0x3c8f6a, 0x7a4f8e, 0x3f4a57, 0x2b2f36][i]), legs: hex(0x24282e), hat: helmet, vest, tone: skinTones[i % 4], height: 0.95, sides: 7 })
    // Paddles, some in the water and some on their way.
    const s = e || 1,
      dip = [0.0, 0.22, 0.06, 0.3, 0.05][i]
    b.tube([x + s * 0.1, 1.0, z + 0.22], [x + s * 0.78, 0.02 + dip, z + 0.42 - (i % 2) * 0.35], 0.018, 0.018, hex(0xe8e2d2), PAINT, 5)
    b.ball(x + s * 0.82, -0.08 + dip, z + 0.43 - (i % 2) * 0.35, 0.09, 0.22, 0.03, hex(0xe0762a), PAINT, 8)
  }
}
// Where a raft goes: [x, z, level] down the middle of the river.
export function floatLine(middles) {
  const c = middles.find((q) => abs(q[0][0]) < 700 && q[0][1] > 7300 && q.at(-1)[1] > 7800)
  if (!c) return null
  const p = c.filter((q) => q[1] > 7560).map((q) => [...q]),
    wet = p.map((q) => q[2])
  // They cut the corners, and a step in the river is a slide to them.
  for (let k = 0; k < 3; k++) for (let i = 1; i < p.length - 1; i++) for (let j = 0; j < 3; j++) p[i][j] = p[i][j] * 0.5 + (p[i - 1][j] + p[i + 1][j]) * 0.25
  // Never under water.
  p.forEach((q, i) => (q[2] = max(q[2], wet[i])))
  const along = [0]
  for (let i = 1; i < p.length; i++) along.push(along[i - 1] + hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  const length = along.at(-1)
  return {
    length,
    at(s) {
      s = max(0, min(length - 0.01, s))
      let i = floor((s / length) * (p.length - 1))
      while (i > 0 && along[i] > s) i--
      while (along[i + 1] < s) i++
      const t = (s - along[i]) / (along[i + 1] - along[i] || 1)
      return [0, 1, 2].map((j) => p[i][j] + (p[i + 1][j] - p[i][j]) * t)
    },
  }
}

// What he can stand on and bump into: the basket of the balloon to jump from.
export const perch = starts.find((s) => s.deck)
export function planAloft(built) {
  if (!perch) return
  const s = new Site(built, perch.x, perch.altitude, perch.z, PI - perch.yaw),
    half = 1.35
  s.floor(0, 0, 0, 2 * half, 2 * half)
  s.floor(0, -0.05, half + 0.5, 1.3, 1.1)
  s.box(0, -0.4, 0, 2 * half, 0.3, 2 * half)
  s.box(0, 0, -half, 2 * half, 1.12, 0.14)
  for (const e of [-1, 1]) {
    s.box(e * half, 0, 0, 0.14, 1.12, 2 * half)
    s.box(e * (half - 0.18), 0, half, 0.36, 1.12, 0.14)
  }
}

export function addAloft(scene, resort, river) {
  const { skins } = resort,
    r = rng(91),
    swing = balloonMotion(),
    motion = skins.flex(balloonGLSL, swing.uniforms),
    baskets = {}
  let fabric, struck, hit
  function balloon(b, name, door = false) {
    envelope(b, sew[name])
    fabric ??= shell(b)
    const first = b.i.length
    basket(b, door ? 2.7 : 1.7, { door, sign: door })
    baskets[door] ??= shell(b, first)
    if (door) crew(b, [[-0.85, -0.75, 0.6, 0x2f6b55, 'stand']])
  }
  // Balloons of one pattern are one draw.
  const kinds = {},
    folk = {},
    grow = (name, build, count) => {
      const b = new Builder()
      build(b)
      const o = { ...skins.fleet(b, count, { motion: name.startsWith('Balloon') ? motion : null }), n: 0, count }
      o.mesh.name = name
      o.mesh.layers.enable(MIRRORED)
      return o
    }
  for (const name of Object.keys(crews)) {
    const count = drifters.filter((d) => d[0] === name).length
    kinds[name] = grow('Balloon', b => balloon(b, name), count)
    folk[name] = grow('Balloon crew', (b) => crew(b, crews[name]), count)
  }
  if (perch) kinds.brand = grow('Balloon', b => balloon(b, 'brand', true), 1)
  const all = drifters.map(([kind, x, z, y, a, b, long, from], i) => ({ kind, cx: x, cz: z, cy: y, a, b, long, from, turn: r() * 6.28, slot: drifters.slice(0, i).filter((d) => d[0] === kind).length }))
  if (perch) all.push({ kind: 'brand', still: true, slot: 0 })
  // A tongue of fire, now here and now there.
  const fire = new Builder()
  for (const e of [-1, 1]) {
    // Blue where the gas comes out, then white and yellow, with a red tip.
    const hot = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12,
        warm = min(1, max(0, (t - 0.05) / 0.1)),
        red = max(0, (t - 0.4) / 0.6)
      return [0.05 + 0.16 * sin(PI * t ** 0.62) * (1 - 0.35 * t) * (t < 1 ? 1 : 0) - (t < 1 ? 0 : 0.045), 2.4 * t, [0.16 + 0.84 * warm, 0.32 + 0.42 * warm - 0.52 * red, 1 - 0.55 * warm - 0.42 * red]]
    })
    const ring_ = ([r, y]) => Array.from({ length: 8 }, (_, i) => [e * 0.24 + r * cos((i / 8) * 2 * PI), 3 + y, -r * sin((i / 8) * 2 * PI)])
    fire.loft(hot.map(ring_), (r) => [hot[r][2], LAMP], { crease: 0 })
  }
  const flames = skins.fleet(fire, all.length, { shadow: false, motion })
  flames.mesh.name = 'Burners'
  const wings = [
      grow('Paraglider', (b) => glider(b, hex(0xe2442b), hex(0xf6f0de)), soarers.filter((s) => s.kind === 0).length),
      grow('Paraglider', (b) => glider(b, hex(0x1f9e8d), hex(0xf6c21c)), soarers.filter((s) => s.kind === 1).length),
    ],
    boats = [0x2766b0, 0xd9a21b].map((c) => grow('Raft', (b) => raft(b, hex(c)), 2)),
    course = floatLine(river.middles)
  function position(o, i, time) {
    o.sway = o.still ? 0 : 0.012 * sin(time * 0.35 + i)
    if (o.still) {
      o.x = perch.x
      o.y = perch.altitude
      o.z = perch.z
      o.yaw = PI - perch.yaw
      return
    }
    const t = (time / o.long + o.from) * 2 * PI
    o.x = o.cx + o.a * cos(t)
    o.z = o.cz + o.b * sin(t + 0.6)
    o.y = o.cy + 16 * sin(t * 3.1 + i) + 5 * sin(t * 7.3)
    o.yaw = o.turn + 0.35 * sin(t * 2.3)
  }
  const sky = [...Object.values(kinds), ...wings, flames]
  const riders = Object.values(folk)
  const groups = [...sky, ...riders, ...boats]
  function place(time) {
    all.forEach((o, i) => {
      position(o, i, time)
      const k = kinds[o.kind], sway = o.sway
      k.spot.setXYZW(o.slot, o.x, o.y, o.z, o.yaw)
      k.tilt.setXYZ(o.slot, sway, sway * 0.7, 0)
      if (folk[o.kind]) {
        folk[o.kind].spot.setXYZW(o.slot, o.x, o.y, o.z, o.yaw)
        folk[o.kind].tilt.setXYZ(o.slot, sway, sway * 0.7, 0)
      }
      // They burn while they sink, a few seconds at a time.
      const beat = (time * 0.071 + i * 0.37) % 1,
        on = beat < 0.17 && (beat * 40) % 1 > 0.08
      o.burn = on
      flames.spot.setXYZW(i, o.x, on ? o.y : o.y - 9000, o.z, o.yaw + time * 9)
      flames.tilt.setXYZ(i, 0, 0, 0)
    })
    swing.update(struck, hit, time)
    const n = [0, 0]
    for (const s of soarers) {
      const a = time * s.w,
        w = wings[s.kind],
        i = n[s.kind]++
      s.at ??= [0, 0, 0]
      s.at[0] = s.x + s.r * cos(a)
      s.at[1] = s.y + 34 * sin(time * 0.045 + s.r)
      s.at[2] = s.z + s.r * sin(a)
      const yaw = atan2(-sin(a) * s.w, cos(a) * s.w)
      w.spot.setXYZW(i, ...s.at, yaw)
      // He leans into the turn, feet out.
      w.tilt.setXYZ(i, 0.03 * sin(time * 0.7 + i), -Math.sign(s.w) * 0.42, 0)
    }
    if (course)
      for (let i = 0; i < 4; i++) {
        const round = course.length + 60,
          s = (time * 2.9 + (i * round) / 4 + (i % 2) * 24) % round,
          boat = boats[i % 2],
          slot = i >> 1,
          p = course.at(s),
          q = course.at(s + 2.6),
          o = course.at(s - 2.6),
          bob = sin(time * 1.7 + i * 2) * 0.05 + sin(time * 2.9 + i) * 0.035,
          side = 0.9 * sin(s * 0.043 + i * 2)
        const yaw = atan2(q[0] - o[0], q[1] - o[1]) + 0.35 * sin(s * 0.037 + i)
        boat.spot.setXYZW(slot, p[0] + side * cos(yaw), s > course.length - 3 ? -900 : p[2] + 0.08 + bob, p[1] - side * sin(yaw), yaw)
        boat.tilt.setXYZ(slot, -atan2(q[2] - o[2], 5.2) + 0.06 * sin(time * 1.9 + i), 0.05 * sin(time * 1.3 + i * 3), 0)
      }
    for (const o of groups) o.spot.needsUpdate = o.tilt.needsUpdate = true
  }
  place(0)
  return {
    balloons: all,
    soarers,
    place,
    resetStrike() {
      struck = hit = null
      swing.update(null, null, 0)
    },
    strike(from, run, time) {
      if (run.z < 2900 || abs(run.x) > 900 || run.y < 1570) return null
      const reach = 10 + hypot(run.x - from[0], run.y - from[1], run.z - from[2])
      for (let i = 0; i < all.length; i++) {
        const o = all[i]
        // A physics step can run between pictures or off camera. Position
        // only balloons whose drift loop goes anywhere near this step.
        if (!o.still && (abs(run.x - o.cx) > o.a + reach || abs(run.z - o.cz) > o.b + reach)) continue
        position(o, i, time)
        if (abs(run.x - o.x) > reach || abs(run.z - o.z) > reach ||
          run.y < o.y - reach || run.y > o.y + 24 + reach) continue
        const strike = contact(o, fabric, baskets[!!o.still], from, run, time)
        if (!strike) continue
        struck = o
        hit = strike
        return hit
      }
      return null
    },
    where: () => ({ balloons: all.map(({ x, y, z, kind }) => ({ x, y, z, kind })), soarers: soarers.map((s) => s.at), boats: boats.flatMap((b) => [0, 1].map((i) => [b.spot.getX(i), b.spot.getY(i), b.spot.getZ(i), b.spot.getW(i)])) }),
    // How near the closest burner is that burns now.
    burner(x, y, z) {
      let d = 1e9
      for (const o of all) if (o.burn) d = min(d, hypot(o.x - x, o.y + 3 - y, o.z - z))
      return d
    },
    collide(x, y, z) {
      if (z < 2900 || abs(x) > 900) return false
      for (const o of all) {
        const h = y - o.y,
          d = hypot(x - o.x, z - o.z)
        if (h < -0.3 || h > 25 || d > 9.2) continue
        // A conservative interior test for the parachute probes. The pilot
        // sweeps the actual cloth and wicker, including the door, above.
        if (h > MOUTH[1] && d < girth(h) - 0.45) return true
        // The basket he stands in has walls of its own.
        if (!o.still && h >= 0 && h < 1.12 && d < 0.8) return true
      }
      return false
    },
    update(camera, time) {
      const e = camera.position,
        here = e.z > 1200 && abs(e.x) < 5200
      for (const o of sky) o.mesh.visible = here
      if (here) place(time)
      // Faces and paddles are for whoever is near.
      const near = (spot, reach) => {
        for (let i = 0; i < spot.count; i++) if (hypot(spot.getX(i) - e.x, spot.getY(i) - e.y, spot.getZ(i) - e.z) < reach) return true
        return false
      }
      // Keep the envelope and its collision shape at any distance. Small
      // flames and gliders beyond the haze do not need their own pass.
      if (here) {
        flames.mesh.visible = near(flames.spot, 1800)
        for (const o of wings) o.mesh.visible = near(o.spot, 4100)
      }
      for (const o of boats) o.mesh.visible = here && near(o.spot, 520)
      for (const o of riders) o.mesh.visible = here && near(o.spot, 300)
    },
  }
}
