import * as T from 'three'
import { BOARDS, Builder, GLASS, LAMP, LOGS, MATTE, PAINT, PLAIN, RUBBLE, SLATE, STEEL, hex } from './build.js'
import { MIRRORED } from './mirror.js'
import { person } from './people.js'
import { cells, plaque } from './signs.js'
import { meshOf } from './skins.js'
import { Site } from './solids.js'
import { release } from './thrift.js'
import { uniforms as air, glsl as airGLSL } from './air.js'

// A narrow-gauge steam railway round the lower valley of the Fourteeners: out
// of a tunnel, along a ledge in the slope, over the falls on timber trestles
// and into the rock on the other side. tools/mountain/highland.py lays the
// line: [x, z, top of the rails, on a trestle, under ground] every four metres.
const { PI, atan2, cos, sin, floor, hypot, max, min, sqrt, abs } = Math
const timber = [0x6f5a45, 0x5f4c3a, 0x7d6852, 0x54432f].map(hex),
  steel = hex(0x8a8078),
  black = hex(0x16171a),
  soot = hex(0x232427),
  gold = hex(0xd98d1c),
  cream = hex(0xf0d9a0),
  brass = hex(0xc79a3a),
  red = hex(0x8e2318),
  roof = hex(0x3a3d42),
  dark = hex(0x080706)
plaque('rail-name', 'MONARCH & WESTERN', '#c8811a', '#3a1c08')
plaque('rail-tender', 'M & W  488', '#17181b', '#e8c56a')
const HALF = 0.5 // between the rails, from the middle

// Where something on the line is, by how far along it has come.
export class Line {
  constructor(rows) {
    this.rows = rows
    this.along = [0]
    for (let i = 1; i < rows.length; i++) this.along.push(this.along[i - 1] + hypot(rows[i][0] - rows[i - 1][0], rows[i][1] - rows[i - 1][1]))
    this.length = this.along.at(-1)
  }
  at(s, point = {}) {
    const { rows, along } = this,
      n = rows.length
    let i = max(0, min(n - 2, floor((s / this.length) * (n - 1))))
    while (i > 0 && along[i] > s) i--
    while (i < n - 2 && along[i + 1] < s) i++
    const t = (s - along[i]) / (along[i + 1] - along[i]),
      a = rows[i],
      b = rows[i + 1]
    // Beyond both ends it runs straight on, deep in the rock.
    point.x = a[0] + (b[0] - a[0]) * t
    point.z = a[1] + (b[1] - a[1]) * t
    point.y = a[2] + (b[2] - a[2]) * t
    point.yaw = atan2(b[0] - a[0], b[1] - a[1])
    point.gap = a[3] && b[3]
    point.under = s < 0 || s > this.length || !!(a[4] || b[4])
    return point
  }
}

// --- what stands still ---
function trestle(k, line, i, land, seed) {
  // A bent: five posts that spread towards the foot, tied every six metres.
  const p = line.at(line.along[i]),
    c = cos(p.yaw),
    s = sin(p.yaw),
    foot = (u) => land(p.x + c * u, p.z - s * u) - p.y
  k.frame(p.x, p.y, p.z, p.yaw)
  const top = -0.78,
    deep = min(foot(0), foot(-3), foot(3)),
    spread = (u, y) => u * (1 + 0.115 * abs(u) * ((top - y) / 7)),
    tall = top - deep
  if (tall < 0.6) return
  for (const u of [-1.45, -0.72, 0, 0.72, 1.45]) {
    const low = foot(spread(u, deep)) - 2.6
    k.tube([u, top, 0], [spread(u, low), low, 0], 0.22, 0.27, timber[(seed + floor(u * 3) + 8) % 4], LOGS, 6)
  }
  k.box(0, top, 0, 3.7, 0.34, 0.34, timber[seed % 4], BOARDS, 2)
  for (let y = top - 5.6, j = 0; y > deep + 1.6; y -= 5.6, j++) {
    const w = spread(1.45, y),
      up = spread(1.45, y + 5.6)
    k.box(0, y - 0.17, 0.27, 2 * w + 0.8, 0.34, 0.2, timber[(seed + j) % 4], BOARDS, 2)
    for (const e of [-1, 1]) k.tube([e * w, y, 0.3 * e], [-e * up, y + 5.6, 0.3 * e], 0.13, 0.13, timber[(seed + j + 1) % 4], BOARDS, 4)
  }
}
// Nearer than `reach` the timbers of a trestle are drawn one by one.
export function planRailway(rows, world, built, reach = 460) {
  const line = new Line(rows),
    land = (x, z) => world.height(x, z),
    chunks = [],
    fresh = (range) => {
      const b = new Builder()
      b.range = range
      chunks.push(b)
      return b
    },
    open = rows.map((r) => !r[4])
  const first = open.indexOf(true),
    last = open.lastIndexOf(true)
  // From far off a trestle is a curtain with its timbers drawn on it, or they would crawl.
  const veil = { p: [], st: [], i: [] }
  // Track in stretches of forty rows.
  for (let from = first; from < last; from += 40) {
    const to = min(last, from + 40),
      ties = fresh(300),
      far = fresh(3600)
    for (let i = from; i < to; i++) {
      const [a, b] = [line.at(line.along[i]), line.at(line.along[i + 1])],
        L = line.along[i + 1] - line.along[i],
        yaw = atan2(b.x - a.x, b.z - a.z),
        rise = (b.y - a.y) / L
      far.frame(a.x, a.y, a.z, yaw)
      for (const e of [-1, 1]) {
        const u = e * HALF,
          w = 0.036
        far.face([[u - w, 0, 0], [u - w, rise * L, L + 0.02], [u + w, rise * L, L + 0.02], [u + w, 0, 0]], steel, STEEL)
        far.face([[u + w, 0, 0], [u + w, rise * L, L + 0.02], [u + w, rise * L - 0.13, L + 0.02], [u + w, -0.13, 0]], hex(0x5b4334), PLAIN)
        far.face([[u - w, rise * L, L + 0.02], [u - w, 0, 0], [u - w, -0.13, 0], [u - w, rise * L - 0.13, L + 0.02]], hex(0x5b4334), PLAIN)
      }
      ties.frame(a.x, a.y, a.z, yaw)
      const over = a.gap || b.gap,
        n = over ? 9 : 7
      for (let q = 0; q < n; q++) {
        const v = ((q + 0.5) / n) * L,
          j = (i * 7 + q * 3) % 5
        ties.box(((j % 3) - 1) * 0.03, rise * v - 0.29, v, over ? 2.9 : 1.95, 0.16, 0.2 + 0.01 * j, timber[(i + q) % 4], BOARDS, 1.6)
      }
      if (over) {
        // The ties run together from far off.
        far.box(0, -0.36 + (rise * L) / 2, L / 2, 2.8, 0.14, L + 0.05, timber[1], BOARDS, 2.4)
        // Stringers under it, timbers that keep a wheel from going over the edge, a plank to walk on and a rail to hold.
        for (const e of [-1, 1]) {
          far.box(e * 0.55, -0.72 + (rise * L) / 2, L / 2, 0.42, 0.44, L + 0.05, timber[(i + (e > 0 ? 1 : 0)) % 4], BOARDS, 2.4)
          far.box(e * 1.18, -0.13 + (rise * L) / 2, L / 2, 0.18, 0.18, L + 0.05, timber[(i + 2) % 4], BOARDS, 2.4)
        }
        far.box(1.62, -0.13 + (rise * L) / 2, L / 2, 0.62, 0.05, L + 0.02, timber[2], BOARDS, 1.2)
        far.box(1.98, -0.3, 0.05, 0.09, 1.3, 0.09, timber[1], BOARDS, 1)
        far.box(1.98, 0.94 + (rise * L) / 2, L / 2, 0.07, 0.09, L + 0.05, timber[0], BOARDS, 1.6)
        far.box(1.98, 0.46 + (rise * L) / 2, L / 2, 0.05, 0.07, L + 0.05, timber[0], BOARDS, 1.6)
        const s = new Site(built, a.x, a.y, a.z, yaw)
        s.floor(0.35, -0.08, L / 2, 3.6, L + 0.6, rise)
        built.add({ ...{ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, y: a.y - 0.9, top: a.y - 0.35, w: 1.5, d: L / 2, cos: cos(yaw), sin: sin(yaw) } })
      }
    }
  }
  // Trestles: a bent every eight metres, and timbers from one to the next.
  let k = null,
    girts = []
  for (let i = first; i <= last; i += 2) {
    const p = line.at(line.along[i])
    if (!p.gap) {
      girts = []
      continue
    }
    if (!k || (i - first) % 24 < 2) k = fresh(reach)
    trestle(k, line, i, land, floor(i / 2))
    const deep = land(p.x, p.z) - p.y,
      c = cos(p.yaw),
      s = sin(p.yaw)
    built.add({ x: p.x, z: p.z, y: p.y + deep - 1, top: p.y - 0.4, w: 1.6, d: 0.35, cos: c, sin: s })
    for (const e of [-1, 1]) {
      const w = 1.45 * (1 + 0.115 * 1.45 * ((-0.78 - deep) / 7)),
        n = veil.p.length / 3
      veil.p.push(p.x + c * e * 1.45, p.y - 0.78, p.z - s * e * 1.45, p.x + c * e * w, p.y + deep - 0.5, p.z - s * e * w)
      veil.st.push(floor(i / 2), 0, floor(i / 2), (-0.28 - deep) / 5.6)
      if (girts.on) veil.i.push(n - 4, n - 3, n, n, n - 3, n + 1)
    }
    const now = []
    now.on = true
    for (let y = -0.78 - 5.6, j = 0; y > deep + 1.6; y -= 5.6, j++) {
      const w = 1.45 * (1 + 0.115 * 1.45 * ((-0.78 - y) / 7))
      now.push([-1, 1].map((e) => [p.x + c * e * w, p.y + y, p.z - s * e * w]))
      if (!girts[j]) continue
      k.frame(0, 0, 0, 0)
      for (const e of [0, 1]) {
        k.tube(girts[j][e], now[j][e], 0.15, 0.15, timber[(i + j) % 4], BOARDS, 4)
        // Every other bay is braced lengthwise as well.
        if (floor(i / 2) % 2 && girts[j - 1]) k.tube(girts[j][e], now[j - 1][e], 0.12, 0.12, timber[(i + j + 1) % 4], BOARDS, 4)
      }
    }
    girts = now
  }
  // Both mouths: cut stone round a black hole, wing walls that hold the hill.
  for (const [i, way] of [[first, 1], [last, -1]]) {
    const p = line.at(line.along[i] + way * 2)
    k = fresh(2600)
    k.frame(p.x, p.y, p.z, p.yaw + (way > 0 ? 0 : PI))
    const grey = [0x8f867a, 0x7e766b, 0x9c9386].map(hex),
      wide = 2.15,
      spring = 3.4,
      crown = 5.5
    const arch = [...Array(11)].map((_, j) => {
      const a = PI - (j / 10) * PI
      return [cos(a) * wide, spring + sin(a) * (crown - spring)]
    })
    // The face, in strips from the ring of the arch to the edge of the wall.
    const rim = [[-5.2, -1], [-5.2, spring], ...arch.slice(1, -1).map(([x]) => [x * 2.42, 8.2]), [5.2, spring], [5.2, -1]],
      ring = [[-wide, -1], ...arch, [wide, -1]]
    for (let j = 0; j < ring.length - 1; j++) {
      const a = ring[j],
        b = ring[j + 1],
        c = rim[min(rim.length - 1, j + (j ? 0 : 0))],
        d = rim[min(rim.length - 1, j + 1)]
      k.face([[a[0], a[1], 0], [b[0], b[1], 0], [d[0], d[1], 0], [c[0], c[1], 0]].reverse(), grey[1], RUBBLE, 3.2)
      // Dressed stones round the opening, and the dark behind them.
      k.face([[a[0], a[1], 0.16], [b[0], b[1], 0.16], [b[0] * 1.16, b[1] < spring ? b[1] : spring + (b[1] - spring) * 1.2, 0.16], [a[0] * 1.16, a[1] < spring ? a[1] : spring + (a[1] - spring) * 1.2, 0.16]].reverse(), grey[2], MATTE)
      k.face([[a[0], a[1], 0.16], [a[0], a[1], -3], [b[0], b[1], -3], [b[0], b[1], 0.16]], hex(0x2a2622), RUBBLE, 3)
    }
    k.box(0, 8.15, -0.4, 11.4, 0.55, 1.5, grey[2], MATTE)
    k.box(0, -1, -3.1, 4.6, 7.2, 0.2, dark, PLAIN)
    for (const e of [-1, 1]) k.face(e > 0 ? [[5.2, -1, 0], [11, -1, 3.5], [11, 2.6, 3.5], [5.2, 8.2, 0]] : [[-11, -1, 3.5], [-5.2, -1, 0], [-5.2, 8.2, 0], [-11, 2.6, 3.5]], grey[0], RUBBLE, 3.2)
    k.box(0, 6.6, 0.05, 1.5, 0.75, 0.12, hex(0xb8ad9c), MATTE)
    const s = new Site(built, p.x, p.y, p.z, p.yaw + (way > 0 ? 0 : PI))
    s.box(0, 5.5, -1.5, 10.6, 3.2, 3.4)
    for (const e of [-1, 1]) s.box(e * 3.7, -1, -1.5, 3, 9.6, 3.4)
  }
  return { line, chunks, first, last, veil }
}

// --- the train ---
const wheel = (b, x, y, z, r, w, color) => {
  const n = 16,
    ring = (u, q) => Array.from({ length: n }, (_, i) => [u, y + q * cos((i / n) * 2 * PI), z + q * sin((i / n) * 2 * PI)])
  b.loft([ring(x - w / 2, r * 0.97), ring(x - w / 2, r), ring(x + w / 2, r), ring(x + w / 2, r * 0.8)], () => [color, STEEL], { crease: 0.5 })
  for (const e of [-1, 1]) {
    const f = ring(x + (e * w) / 2, r * 0.86)
    b.face(e > 0 ? f : f.reverse(), soot, STEEL)
  }
  // Spokes and a weight, so that it can be seen to turn.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 2 * PI
    for (const e of [-1, 1]) b.tube([x + e * (w / 2 + 0.01), y, z], [x + e * (w / 2 + 0.01), y + cos(a) * r * 0.9, z + sin(a) * r * 0.9], 0.035, 0.03, hex(0x55585c), STEEL, 4)
  }
}
function truck(b, z) {
  for (const o of [-0.75, 0.75])
    for (const e of [-1, 1]) {
      const ring = (u, q) => Array.from({ length: 10 }, (_, i) => [u, 0.36 + q * cos((i / 10) * 2 * PI), z + o + q * sin((i / 10) * 2 * PI)])
      b.loft([ring(e * HALF - 0.06, 0.36), ring(e * HALF + 0.06, 0.36)], () => [hex(0x4a4643), STEEL])
      b.face(e > 0 ? ring(e * HALF + 0.06, 0.36) : ring(e * HALF - 0.06, 0.36).reverse(), soot, STEEL)
    }
  for (const e of [-1, 1]) b.box(e * 0.72, 0.3, z, 0.1, 0.26, 2.1, soot, PLAIN)
  b.box(0, 0.42, z, 1.5, 0.22, 0.4, soot, PLAIN)
}
function engine(b) {
  const Y = 2.02,
    tube = (z0, z1, r0, r1, color, layer = PAINT) => b.tube([0, Y, z0], [0, Y, z1], r0, r1, color, layer, 20)
  tube(-0.5, 1.2, 0.86, 0.82, black)
  tube(1.2, 4.2, 0.80, 0.74, black)
  tube(4.2, 5.25, 0.76, 0.76, hex(0x3a3c3f), PLAIN)
  for (const z of [-0.2, 1.2, 2.3, 3.3, 4.2]) tube(z - 0.03, z + 0.03, 0.87 - 0.024 * z, 0.87 - 0.024 * z, brass, STEEL)
  // The front of the smokebox with its door, number and lamp.
  const disc = (z, r, color, layer = PLAIN) => b.face(Array.from({ length: 20 }, (_, i) => [r * cos((i / 20) * 2 * PI), Y + r * sin((i / 20) * 2 * PI), z]), color, layer)
  disc(5.26, 0.76, hex(0x33353a))
  tube(5.25, 5.36, 0.5, 0.42, hex(0x45474c), PLAIN)
  disc(5.37, 0.42, hex(0x4d5055))
  disc(5.385, 0.15, brass, STEEL)
  b.box(0, Y + 0.72, 4.95, 0.42, 0.44, 0.46, black, PAINT)
  b.tube([0, Y + 0.94, 5.18], [0, Y + 0.94, 5.24], 0.19, 0.19, brass, STEEL, 14)
  b.face(Array.from({ length: 14 }, (_, i) => [0.165 * cos((i / 14) * 2 * PI), Y + 0.94 + 0.165 * sin((i / 14) * 2 * PI), 5.245]), hex(0xfff0c8), LAMP)
  // Stack, domes, bell and whistle.
  b.lathe(0, Y + 0.7, 4.55, [[0.3, 0], [0.24, 0.12], [0.24, 0.95], [0.31, 1.0], [0.32, 1.1], [0.2, 1.1]], black, PAINT, 16)
  b.lathe(0, Y + 0.72, 3.2, [[0.36, 0], [0.33, 0.1], [0.33, 0.42], [0.26, 0.58], [0.1, 0.66], [0.01, 0.67]], black, PAINT, 16)
  b.lathe(0, Y + 0.74, 1.6, [[0.38, 0], [0.34, 0.1], [0.34, 0.5], [0.27, 0.68], [0.1, 0.76], [0.01, 0.77]], brass, STEEL, 16)
  b.lathe(0, Y + 0.95, 3.95, [[0.15, 0], [0.12, 0.08], [0.09, 0.2], [0.03, 0.25]], brass, STEEL, 10)
  b.tube([0.12, Y + 0.8, 0.55], [0.12, Y + 1.35, 0.55], 0.035, 0.05, brass, STEEL, 8)
  // Cab.
  const W = 1.22
  b.box(0, 0.95, -1.55, 2 * W, 1.25, 2.1, black, PAINT)
  for (const e of [-1, 1]) {
    for (const [z, w] of [[-2.52, 0.16], [-1.62, 0.14], [-0.6, 0.2]]) b.box(e * W, 2.2, z, 0.07, 1.0, w, black, PAINT)
    b.box(e * W, 3.1, -1.55, 0.07, 0.16, 2.1, black, PAINT)
    b.box(e * (W - 0.02), 2.2, -1.1, 0.03, 0.9, 0.85, hex(0x20262a), GLASS)
    b.sign(e * (W + 0.045), 1.4, -1.55, (e * PI) / 2, 0.2, cells['rail-tender'], null, 0)
    // Running board, cylinder with its brass cover, piston and steps.
    b.box(e * 1.02, 1.42, 2.3, 0.42, 0.06, 5.4, hex(0x3b2a22), BOARDS, 1.5)
    b.tube([e * 1.0, 0.72, 3.95], [e * 1.0, 0.72, 4.95], 0.34, 0.34, black, PAINT, 14)
    for (const z of [3.93, 4.95]) b.tube([e * 1.0, 0.72, z], [e * 1.0, 0.72, z + 0.05], 0.3, 0.3, brass, STEEL, 14)
    b.box(e * 1.0, 1.02, 4.45, 0.5, 0.36, 0.9, black, PAINT)
    b.box(e * 0.62, 0.85, 1.4, 0.1, 0.32, 5.4, soot, PLAIN)
    b.pipe([[e * 0.8, Y + 0.35, 4.1], [e * 0.86, Y + 0.3, 0.4]], 0.025, brass, STEEL, 6)
  }
  const top = Array.from({ length: 9 }, (_, i) => [(i / 8 - 0.5) * 2.75, 3.26 + 0.34 * cos((i / 8 - 0.5) * PI)])
  for (let i = 0; i < 8; i++) {
    b.face([[top[i][0], top[i][1], -2.85], [top[i][0], top[i][1], -0.2], [top[i + 1][0], top[i + 1][1], -0.2], [top[i + 1][0], top[i + 1][1], -2.85]], hex(0x33363a), PAINT)
    b.face([[top[i + 1][0], top[i + 1][1] - 0.05, -2.85], [top[i + 1][0], top[i + 1][1] - 0.05, -0.2], [top[i][0], top[i][1] - 0.05, -0.2], [top[i][0], top[i][1] - 0.05, -2.85]], soot, PLAIN)
  }
  b.face([[-W, 2.2, -0.52], [W, 2.2, -0.52], ...top.slice(1, -1).reverse().map(([x, y]) => [x * 0.88, y - 0.06, -0.52])], black, PAINT)
  person(b, { at: [0.72, 1.35, -1.7], pose: 'stand', coat: hex(0x4a6488), legs: hex(0x3c5272), hat: hex(0x39465a), height: 0.92 })
  // Cowcatcher and beam.
  b.box(0, 0.62, 5.5, 2.3, 0.34, 0.2, red, PAINT)
  for (let i = -5; i <= 5; i++) b.tube([i * 0.17, 0.14, 6.35 - abs(i) * 0.12], [i * 0.2, 0.66, 5.58], 0.028, 0.028, hex(0x55585c), STEEL, 5)
  b.pipe([[-0.95, 0.14, 5.8], [0, 0.14, 6.42], [0.95, 0.14, 5.8]], 0.04, hex(0x55585c), STEEL, 5)
  // Small wheels in front.
  for (const e of [-1, 1]) wheel(b, e * HALF, 0.36, 4.45, 0.36, 0.1, hex(0x5a5650))
}
function tender(b) {
  truck(b, -1.6)
  truck(b, 1.6)
  b.box(0, 0.78, 0, 2.3, 0.2, 5.6, soot, PLAIN)
  b.box(0, 0.98, 0, 2.36, 1.35, 5.5, black, PAINT)
  for (const e of [-1, 1]) b.sign(e * 1.195, 1.45, 0, (e * PI) / 2, 0.42, cells['rail-tender'], null, 0)
  for (let i = 0; i < 26; i++) b.ball(((i * 37) % 19) / 10 - 0.9, 2.3 + 0.28 * sin((i % 7) / 2), ((i * 53) % 37) / 10 - 0.9, 0.26, 0.2, 0.26, hex(i % 3 ? 0x1b1b1d : 0x2a2a2d), PLAIN, 6)
}
// A coach: boards below, a row of windows, a roof with a raised middle.
function coach(b, body, { open = false, seed = 0 } = {}) {
  const L = 12.4,
    W = 1.22,
    floor_ = 0.98
  truck(b, -L / 2 + 2)
  truck(b, L / 2 - 2)
  b.box(0, 0.72, 0, 2.2, 0.26, L + 1.4, hex(0x33271f), BOARDS, 2)
  b.box(0, 0.4, 0, 0.9, 0.3, 3.2, soot, PLAIN)
  const inner = L - 1.4
  for (const e of [-1, 1]) {
    const x = e * W
    b.box(x, floor_, 0, 0.07, open ? 0.95 : 1.02, inner, body, BOARDS, 1.1)
    b.box(x + e * 0.02, floor_ + (open ? 0.93 : 1.0), 0, 0.12, 0.07, inner + 0.05, hex(0x4a2413), PAINT)
    const n = open ? 6 : 13
    for (let i = 0; i <= n; i++) b.box(x, floor_ + 1, (i / n - 0.5) * (inner - 0.14), open ? 0.09 : 0.075, 1.0, open ? 0.1 : 0.24, open ? hex(0x4a2413) : body, open ? PAINT : BOARDS, 1.1)
    b.box(x, floor_ + 1.92, 0, 0.09, 0.36, inner, body, BOARDS, 1.1)
    b.sign(x + e * 0.055, floor_ + 1.98, 0, (e * PI) / 2, 0.22, cells['rail-name'], null, 0)
    if (!open) b.face(e > 0 ? [[x - 0.02, floor_ + 1.02, inner / 2], [x - 0.02, floor_ + 1.02, -inner / 2], [x - 0.02, floor_ + 1.95, -inner / 2], [x - 0.02, floor_ + 1.95, inner / 2]] : [[x + 0.02, floor_ + 1.02, -inner / 2], [x + 0.02, floor_ + 1.02, inner / 2], [x + 0.02, floor_ + 1.95, inner / 2], [x + 0.02, floor_ + 1.95, -inner / 2]], hex(0x20262a), GLASS)
    // Railings and steps at the ends.
    for (const f of [-1, 1]) {
      b.pipe([[e * 1.08, floor_, f * (L / 2 + 0.55)], [e * 1.08, floor_ + 0.95, f * (L / 2 + 0.55)], [e * 0.35, floor_ + 0.95, f * (L / 2 + 0.55)], [e * 0.35, floor_, f * (L / 2 + 0.55)]], 0.028, black, PAINT, 5)
      b.box(e * 1.0, 0.34, f * (L / 2 + 0.05), 0.4, 0.05, 0.5, soot, PLAIN)
    }
  }
  for (const f of [-1, 1]) {
    if (!open) {
      b.box(0, floor_, (f * inner) / 2, 2 * W, 2.28, 0.07, body, BOARDS, 1.1)
      b.box(0, floor_, (f * inner) / 2 + f * 0.05, 0.72, 1.95, 0.03, hex(0x4a2413), PAINT)
      b.box(0, floor_ + 1.0, (f * inner) / 2 + f * 0.07, 0.5, 0.7, 0.02, hex(0x20262a), GLASS)
    }
  }
  // Lower roof, clerestory with its little panes, upper roof.
  const base = floor_ + 2.26,
    long = L / 2 + 0.75,
    slope = [[-W - 0.14, 0], [-W + 0.02, 0.2], [-0.72, 0.34], [-0.72, 0.6], [-0.4, 0.72], [0, 0.76], [0.4, 0.72], [0.72, 0.6], [0.72, 0.34], [W - 0.02, 0.2], [W + 0.14, 0]]
  for (let i = 0; i < slope.length - 1; i++) {
    const [a, c] = [slope[i], slope[i + 1]],
      pane = abs(a[0]) === 0.72 && a[0] === c[0]
    b.face([[a[0], base + a[1], -long], [a[0], base + a[1], long], [c[0], base + c[1], long], [c[0], base + c[1], -long]], pane ? cream : roof, pane ? PAINT : MATTE)
  }
  for (const f of [-1, 1]) {
    const q = slope.map(([x, y]) => [x, base + y, f * long])
    b.face(f > 0 ? q.reverse() : q, body, BOARDS, 1.1)
  }
  b.face([[W, base - 0.02, -long], [W, base - 0.02, long], [-W, base - 0.02, long], [-W, base - 0.02, -long]], cream, BOARDS, 1.4)
}
// Who stands in the open coaches. Drawn only when he is near enough to see them.
function passengers(b, seed = 0) {
  const floor_ = 0.98,
    inner = 11
  for (let i = 0; i < 9; i++) {
    const e = i % 2 ? 1 : -1,
      z = (i / 8 - 0.5) * (inner - 1.6)
    person(b, { at: [e * 0.72, floor_, z], turn: (e * PI) / 2 + 0.3 * sin(i * 2.1 + seed), pose: i % 3 ? 'stand' : 'wave', coat: [0xc23b34, 0x3f6fae, 0xe0a63a, 0x3c8f6a, 0xd9d4c8, 0x7a4f8e].map(hex)[(i * 5 + seed) % 6], legs: hex(0x39414c), hat: i % 4 === 1 ? hex(0xe6dcc4) : null, height: 0.9 + 0.03 * (i % 3), sides: 6 })
  }
}
// The freight: hoppers full of ore, and a red caboose at the end.
function hopper(b) {
  const L = 7
  truck(b, -L / 2 + 1.5)
  truck(b, L / 2 - 1.5)
  const rust = [0x7c3f27, 0x8c4a2c].map(hex)
  b.box(0, 0.74, 0, 2.0, 0.24, L + 0.7, soot, PLAIN)
  const ring = (y, w, l) => [[-w, y, l], [w, y, l], [w, y, -l], [-w, y, -l]]
  b.loft([ring(0.98, 0.9, L / 2 - 0.9), ring(1.5, 1.16, L / 2 - 0.1), ring(2.35, 1.16, L / 2)], () => [rust[0], PAINT], { crease: 0.95 })
  for (const e of [-1, 1]) for (let i = 0; i < 6; i++) b.box(e * 1.18, 1.5, (i / 5 - 0.5) * (L - 0.4), 0.07, 0.86, 0.1, rust[1], PAINT)
  for (let i = 0; i < 26; i++) b.ball(((i * 29) % 19) / 10 - 0.9, 2.3 + 0.22 * cos(((i * 53) % 61) / 10 - 3), ((i * 53) % 61) / 10 - 3, 0.36, 0.22, 0.36, hex([0x6d675f, 0x7f6a52, 0x59544e][i % 3]), PLAIN, 6)
}
function caboose(b) {
  const L = 7.2,
    W = 1.2
  truck(b, -L / 2 + 1.4)
  truck(b, L / 2 - 1.4)
  b.box(0, 0.72, 0, 2.2, 0.26, L + 1.2, hex(0x33271f), BOARDS, 2)
  b.box(0, 0.98, 0, 2 * W, 1.95, L - 1.2, red, BOARDS, 1.1)
  b.box(0, 2.93, 0, 2 * W + 0.4, 0.1, L + 1.1, roof, MATTE)
  b.box(0, 3.03, 0.4, 1.9, 0.75, 1.9, red, BOARDS, 1.1)
  b.box(0, 3.78, 0.4, 2.3, 0.09, 2.3, roof, MATTE)
  for (const e of [-1, 1]) {
    for (const z of [-1.8, 1.9]) b.box(e * (W + 0.005), 1.85, z, 0.03, 0.62, 0.6, hex(0x20262a), GLASS)
    b.box(e * 0.96, 3.2, 0.4, 0.03, 0.42, 1.2, hex(0x20262a), GLASS)
    b.box(e * 0.4, 3.2, 1.36, 0.5, 0.4, 0.03, hex(0x20262a), GLASS)
    for (const f of [-1, 1]) b.pipe([[e * 1.05, 0.98, f * (L / 2 + 0.45)], [e * 1.05, 1.95, f * (L / 2 + 0.45)], [e * 0.3, 1.95, f * (L / 2 + 0.45)], [e * 0.3, 0.98, f * (L / 2 + 0.45)]], 0.028, cream, PAINT, 5)
  }
  b.tube([0.5, 3.0, -1.7], [0.5, 3.9, -1.7], 0.09, 0.09, black, PAINT, 8)
  person(b, { at: [-0.55, 0.98, -L / 2 - 0.25], turn: PI, pose: 'wave', coat: hex(0x4a6488), legs: hex(0x2f3a45), hat: hex(0x39465a), height: 0.95 })
}

// How each train is made up: what, how long it is, how far its middle lies
// behind the front of the engine.
const PACE = 8.6, R = 0.56
// The stack passes first. Keep the rolling sound beside the listener
// while the coaches go by, even after the engine has entered a tunnel.
export function trainSound(rolling, clock, x, y, z, yaw = 0) {
  const rightX = cos(yaw), rightZ = sin(yaw)
  let off = 1e9, pan = 0, approach = 0, wheelOff = 1e9, wheelPan = 0
  for (const o of rolling) {
    const dx = o.x - x, dz = o.z - z, along = dx * o.sin + dz * o.cos
    if (o.kind === 'engine') {
      const d = hypot(dx, o.y + 2 - y, dz)
      if (d < off) {
        off = d
        pan = (dx * rightX + dz * rightZ) / max(3, d)
        approach = -PACE * along / max(3, d)
      }
    }
    const at = min(o.half, max(-o.half, along))
    const u = dx - at * o.sin, v = dz - at * o.cos
    const d = hypot(u, o.y + R - y, v)
    if (d < wheelOff) {
      wheelOff = d
      wheelPan = (u * rightX + v * rightZ) / max(3, d)
    }
  }
  const beat = clock * PACE / (PI * R)
  return { off, beat, pan, approach, speed: rolling.length ? PACE : 0, wheelOff, wheelPan }
}
const make = (list) => {
  let back = 0
  return list.map(([kind, long]) => {
    const o = { kind, long, back: back + long / 2 }
    back += long + 0.35
    return o
  })
}
const trains = [
  { cars: make([['engine', 9.2], ['tender', 6.4], ['coach', 13.8], ['coach', 13.8], ['open', 13.8], ['coach', 13.8], ['open', 13.8]]), from: 0 },
  { cars: make([['engine', 9.2], ['tender', 6.4], ['hopper', 7.6], ['hopper', 7.6], ['hopper', 7.6], ['hopper', 7.6], ['hopper', 7.6], ['caboose', 8.4]]), from: 0.52 },
]

// Set the clock before each physics step. Only evaluate poses when a
// nearby collision probe or a draw needs them. Canopy and body probes
// on the same step see the very same carriages, even between pictures.
export function trainMotion(line) {
  const around = line.length + 260, rolling = [], a = {}, b = {}
  const fleet = trains.map((t, train) => ({
    from: t.from,
    cars: t.cars.map(c => ({
      ...c, train, half: c.long / 2 - 0.2,
      tall: c.kind === 'tender' || c.kind === 'hopper' ? 2.7 : c.kind === 'engine' ? 3.6 : 4,
    })),
  }))
  // A car crossing a portal still has at least one end on the line.
  // Include the other end even if it is beyond the surveyed track.
  const span = max(...trains.flatMap(t => t.cars.map(c => c.long * 0.64)))
  const start = line.at(-span), end = line.at(line.length + span)
  let bottom = min(start.y, end.y), top = max(start.y, end.y)
  for (const row of line.rows) {
    bottom = min(bottom, row[2])
    top = max(top, row[2])
  }

  let clock = 0, sampled = NaN
  function tick(time) {
    clock = time
  }
  function sample(time = clock) {
    clock = time
    if (sampled === time) return
    sampled = time
    rolling.length = 0
    for (const t of fleet) {
      t.head = ((time * PACE + t.from * around) % around) - 60
      for (const c of t.cars) {
        const s = t.head - c.back
        line.at(s + c.long * 0.32, a)
        line.at(s - c.long * 0.32, b)
        c.x = (a.x + b.x) / 2
        c.z = (a.z + b.z) / 2
        c.y = (a.y + b.y) / 2 + 0.008 * sin(s * 1.6)
        c.yaw = atan2(a.x - b.x, a.z - b.z)
        c.tilt = -atan2(a.y - b.y, hypot(a.x - b.x, a.z - b.z))
        c.hidden = a.under && b.under
        if (c.hidden) continue
        c.cos = cos(c.yaw)
        c.sin = sin(c.yaw)
        rolling.push(c)
      }
    }
  }
  function collide(x, y, z) {
    // Include the 8 mm motion on the joints and the tallest roof.
    if (y < bottom - 0.21 || y > top + 4.01) return false
    sample()
    for (const o of rolling) {
      const dx = x - o.x, dz = z - o.z
      if (abs(dx) > 9 || abs(dz) > 9 || y < o.y - 0.2 || y > o.y + o.tall) continue
      if (abs(dx * o.cos - dz * o.sin) < 1.3 && abs(dx * o.sin + dz * o.cos) < o.half) return true
    }
    return false
  }
  return {
    fleet, rolling, tick, sample, collide,
    near: (x, y, z, yaw) => trainSound(rolling, sampled || 0, x, y, z, yaw),
  }
}

const PUFFS = 46,
  LIFE = 11

export function addRailway(scene, world, shadows, resort, far = 460) {
  const rows = resort.places.high?.rail
  if (!rows) return { tick() {}, update() {} }
  const { line, chunks, first, last, veil } = planRailway(rows, world, resort.built, far),
    { skins } = resort,
    parts = chunks.filter((c) => c.i.length).map((c) => {
      const mesh = new T.Mesh(release(meshOf(c)), skins.still)
      mesh.name = 'Railway'
      mesh.matrixAutoUpdate = false
      mesh.userData.range = c.range
      mesh.layers.enable(MIRRORED)
      scene.add(mesh)
      shadows.add(mesh, skins.stillShade, 2)
      return mesh
    })
  const sheet = new T.BufferGeometry()
  sheet.setAttribute('position', new T.Float32BufferAttribute(veil.p, 3))
  sheet.setAttribute('st', new T.Float32BufferAttribute(veil.st, 2))
  sheet.setIndex(veil.i)
  const curtain = new T.Mesh(
    release(sheet),
    new T.ShaderMaterial({
      uniforms: { ...air },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: 'attribute vec2 st;varying vec2 S;varying vec3 P;void main(){S=st;P=position;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}',
      fragmentShader: `varying vec2 S;varying vec3 P;${airGLSL}
        // How much of a pixel a timber covers: d away from its middle, w half its width.
        float timber(float d,float w,float f){return clamp((w-d)/f+.5,0.,1.)*min(1.,2.*w/f);}
        void main(){float dist=distance(P,cameraPosition);if(dist<${(far * 0.68).toFixed(1)})discard;
          vec2 f=max(fwidth(S),vec2(1e-4)),q=abs(fract(S+.5)-.5);float bay=mod(floor(S.x),2.);
          float a=timber(q.x,.048,f.x);a=max(a,timber(q.y,.036,f.y));
          float slant=abs(fract(S.x)-fract(S.y))/1.4142;a=max(a,bay*timber(slant,.024,max(f.x,f.y)));
          vec3 site=siteLight(P.xz),c=vec3(.098,.070,.048)*(sunColor*.52*site.x*cloudShade(P)+skyColor*.75);
          gl_FragColor=vec4(haze(c,P,cameraPosition),pow(a,.72)*smoothstep(${(far * 0.68).toFixed(1)},${(far * 0.93).toFixed(1)},dist));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  curtain.name = 'Trestle'
  curtain.matrixAutoUpdate = false
  curtain.renderOrder = 5
  curtain.layers.enable(MIRRORED)
  scene.add(curtain)
  const models = { engine, tender, coach: (b) => coach(b, gold), open: (b) => coach(b, gold, { open: true }), hopper, caboose, folk: (b) => passengers(b) },
    stock = {}
  for (const kind in models) {
    const b = new Builder(),
      count = trains.flatMap((t) => t.cars).filter((c) => c.kind === (kind === 'folk' ? 'open' : kind)).length
    models[kind](b)
    stock[kind] = { ...skins.fleet(b, count), n: 0 }
    stock[kind].mesh.name = 'Train ' + kind
    stock[kind].mesh.layers.enable(MIRRORED)
  }
  // Driving wheels turn, and the rods go round with them.
  const axles = [-0.05, 1.2, 2.45],
    drivers = new Builder(),
    rod = new Builder()
  for (const e of [-1, 1]) wheel(drivers, e * HALF, 0, 0, R, 0.12, hex(0x6a655e))
  drivers.tube([-HALF, 0, 0], [HALF, 0, 0], 0.08, 0.08, soot, STEEL, 6)
  rod.box(0, -0.06, 0, 0.06, 0.12, 2.75, hex(0xa9adb0), STEEL)
  const spin = skins.fleet(drivers, trains.length * axles.length),
    rods = skins.fleet(rod, trains.length * 2),
    main = new Builder()
  main.box(0, -0.05, 1.35, 0.05, 0.1, 2.7, hex(0xb9bdc0), STEEL)
  const mains = skins.fleet(main, trains.length * 2)
  // Smoke: every puff was let go where the stack was then, and has drifted since.
  const plane = new T.PlaneGeometry(2, 2),
    q = new T.InstancedBufferGeometry()
  q.index = plane.index
  q.setAttribute('position', plane.attributes.position)
  const puff = new T.InstancedBufferAttribute(new Float32Array(trains.length * PUFFS * 4), 4).setUsage(T.DynamicDrawUsage),
    look = new T.InstancedBufferAttribute(new Float32Array(trains.length * PUFFS * 4), 4).setUsage(T.DynamicDrawUsage)
  q.setAttribute('puff', puff)
  q.setAttribute('look', look)
  const smoke = new T.Mesh(
    q,
    new T.ShaderMaterial({
      uniforms: { ...air },
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec4 puff,look;varying vec2 st;varying vec3 P;varying vec4 L;
        void main(){L=look;st=position.xy;float c=cos(look.y*6.3),s=sin(look.y*6.3);vec4 v=viewMatrix*vec4(puff.xyz,1.);v.xy+=position.xy*puff.w;st=vec2(c*st.x-s*st.y,s*st.x+c*st.y);
        vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);P=puff.xyz+up*position.y*puff.w;gl_Position=projectionMatrix*v;}`,
      fragmentShader: `varying vec2 st;varying vec3 P;varying vec4 L;${airGLSL}
        void main(){float r=length(st),n=texture2D(drift,st*.23+L.y).r*.6+texture2D(drift,st*.61+L.y*3.).b*.4;
          float body=1.-smoothstep(.35,1.,r+(.5-n)*1.1),edge=smoothstep(.30,.72,n+.35*(1.-r));
          vec3 site=siteLight(P.xz);float lit_=.45+.55*smoothstep(-.6,.8,st.y*.7+(n-.5)*2.);
          vec3 c=mix(vec3(.052,.050,.050),vec3(.62,.62,.61),L.z)*(sunColor*.55*max(site.x,.35)*lit_*cloudShade(P)+skyColor*.65);
          gl_FragColor=vec4(haze(c,P,cameraPosition),body*mix(.75,1.,edge)*L.x);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  smoke.name = 'Smoke'
  smoke.frustumCulled = false
  smoke.renderOrder = 8
  scene.add(smoke)
  const motion = trainMotion(line), { rolling } = motion, puffPoint = {}
  function move(time) {
    motion.sample(time)
    for (const k in stock) stock[k].n = 0
    let w = 0,
      m = 0
    motion.fleet.forEach((t, j) => {
      const head = t.head
      for (const c of t.cars) {
        const { x, y, z, yaw, tilt, hidden } = c,
          o = stock[c.kind],
          lean = 0.006 * sin(time * 2.3 + c.back)
        o.spot.setXYZW(o.n, x, hidden ? y - 400 : y, z, yaw)
        if (c.kind === 'open') {
          stock.folk.spot.setXYZW(o.n, x, hidden ? y - 400 : y, z, yaw)
          stock.folk.tilt.setXYZ(o.n, tilt, lean, 0)
        }
        o.tilt.setXYZ(o.n++, tilt, lean, 0)
        if (hidden) {
          if (c.kind === 'engine') for (let i = 0; i < axles.length; i++) spin.spot.setXYZW(w++, x, y - 400, z, yaw)
          if (c.kind === 'engine') for (let i = 0; i < 2; i++) (rods.spot.setXYZW(m, x, y - 400, z, yaw), mains.spot.setXYZW(m++, x, y - 400, z, yaw))
          continue
        }
        if (c.kind !== 'engine') continue
        const turn = head / R
        for (const at of axles) {
          spin.spot.setXYZW(w, x + sin(yaw) * at, y + R, z + cos(yaw) * at, yaw)
          spin.tilt.setXYZ(w++, turn % (2 * PI), 0, 0)
        }
        for (const e of [-1, 1]) {
          const a_ = turn + (e > 0 ? PI / 2 : 0),
            v = 0.3 * sin(a_),
            h = 0.3 * cos(a_),
            u = e * (HALF + 0.13)
          rods.spot.setXYZW(m, x + cos(yaw) * u + sin(yaw) * (1.2 + v), y + R + h, z - sin(yaw) * u + cos(yaw) * (1.2 + v), yaw)
          rods.tilt.setXYZ(m, 0, 0, 0)
          const g = u + e * 0.08
          mains.spot.setXYZW(m, x + cos(yaw) * g + sin(yaw) * (1.2 + v), y + R + h, z - sin(yaw) * g + cos(yaw) * (1.2 + v), yaw)
          mains.tilt.setXYZ(m++, atan2(h - (0.72 - R), 2.7), 0, 0)
        }
      }
      // Smoke, from the oldest to the newest.
      const gap = LIFE / PUFFS,
        born = floor(time / gap)
      for (let i = 0; i < PUFFS; i++) {
        const id = born - i,
          age = time - id * gap,
          then = head - age * PACE - 4.6,
          p = line.at(then, puffPoint),
          k = j * PUFFS + (((id % PUFFS) + PUFFS) % PUFFS),
          r1 = ((id * 0.618034) % 1 + 1) % 1,
          r2 = ((id * 0.754877) % 1 + 1) % 1,
          grow = age / LIFE
        if (p.under || age < 0) {
          look.setXYZW(k, 0, r1, 0, 0)
          puff.setXYZW(k, p.x, p.y - 400, p.z, 0.01)
          continue
        }
        // Blown out hard, then it rises slower and slower and goes with the wind.
        const up = 3.6 + 5.2 * (1 - Math.exp(-age * 1.5)) + 1.15 * age,
          ahead = PACE * 0.55 * (1 - Math.exp(-age * 1.6))
        puff.setXYZW(k, p.x + sin(p.yaw) * ahead + age * (1.1 + 0.7 * r1) + (r1 - 0.5) * 1.6 * age * 0.4, p.y + up + (r2 - 0.5) * 0.9 * min(1, age), p.z + cos(p.yaw) * ahead + age * (0.7 * r2) + (r2 - 0.5) * 0.6 * age, 0.34 + 1.15 * sqrt(age) + 0.42 * age)
        look.setXYZW(k, min(1, age * 5) * (1 - grow) ** 1.35 * 0.82, r1, min(0.85, 0.06 + 0.5 * r2 * 0.5 + 0.55 * grow), 0)
      }
    })
    for (const o of [...Object.values(stock), spin, rods, mains]) o.spot.needsUpdate = o.tilt.needsUpdate = true
    puff.needsUpdate = look.needsUpdate = true
  }
  const fleetMeshes = [...Object.values(stock), spin, rods, mains]
  const middle = line.at((line.along[first] + line.along[last]) / 2)
  return {
    line,
    move,
    rolling,
    tick: motion.tick,
    near: motion.near,
    collide: (x, y, z) => abs(x - middle.x) < 1500 && abs(z - middle.z) < 1300 && motion.collide(x, y, z),
    update(camera, time) {
      const eye = camera.position,
        here = hypot(eye.x - middle.x, eye.z - middle.z) < 4600 && eye.z > 2600
      for (const m of parts) m.visible = here && m.geometry.boundingSphere.center.distanceTo(eye) < m.userData.range + m.geometry.boundingSphere.radius
      for (const o of fleetMeshes) o.mesh.visible = here
      if (here) move(time)
      // Wheel spokes and connecting rods disappear into the locomotive
      // from here. The engine and the coach collision bodies keep moving.
      spin.mesh.visible = mains.mesh.visible = rods.mesh.visible = here &&
        rolling.some(o => hypot(o.x - eye.x, o.y - eye.y, o.z - eye.z) < 650)
      stock.folk.mesh.visible = here && rolling.some((o) => o.kind === 'open' && hypot(o.x - eye.x, o.y - eye.y, o.z - eye.z) < 420)
      smoke.visible = curtain.visible = here
    },
  }
}
