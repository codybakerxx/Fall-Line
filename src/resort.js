import * as T from 'three'
import { rng, clamp } from './world.js'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { surfaceGLSL } from './ground.js'

// Timber village, mountain hut, gondola lift and bike trails. Everything is
// modelled here and wears scanned boards, slate and rubble.
const PAINT = 6,
  BOARDS = 8,
  LOGS = 9,
  SLATE = 10,
  RUBBLE = 11,
  DIRT = 6,
  PLAIN = 7
const GLASS = 40,
  STEEL = 41

class Builder {
  constructor() {
    this.p = []
    this.n = []
    this.c = []
    this.s = []
    this.i = []
    this.frame(0, 0, 0, 0)
  }
  frame(x, y, z, yaw) {
    this.o = [x, y, z]
    this.cos = Math.cos(yaw)
    this.sin = Math.sin(yaw)
  }
  world([x, y, z]) {
    return [this.o[0] + x * this.cos + z * this.sin, this.o[1] + y, this.o[2] - x * this.sin + z * this.cos]
  }
  // A flat face. Texture runs along its first edge.
  face(points, color, layer, scale = 2.4, shift = 0) {
    const q = points.map((v) => this.world(v)),
      b = this.p.length / 3
    const e = q[1].map((v, k) => v - q[0][k]),
      f = q[q.length - 1].map((v, k) => v - q[0][k])
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]
    const L = Math.hypot(...n) || 1,
      le = Math.hypot(...e) || 1
    n = n.map((v) => v / L)
    const u = e.map((v) => v / le),
      w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]
    for (const v of q) {
      const d = v.map((a, k) => a - q[0][k])
      this.p.push(...v)
      this.n.push(...n)
      this.c.push(...color)
      this.s.push(
        (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / scale + shift,
        (d[0] * w[0] + d[1] * w[1] + d[2] * w[2]) / scale + shift * 1.7,
        layer,
      )
    }
    for (let i = 1; i < q.length - 1; i++) this.i.push(b, b + i, b + i + 1)
  }
  box(x, y, z, w, h, d, color, layer, scale) {
    const l = x - w / 2,
      r = x + w / 2,
      t = y + h,
      f = z + d / 2,
      k = z - d / 2
    this.face([[l, y, f], [r, y, f], [r, t, f], [l, t, f]], color, layer, scale)
    this.face([[r, y, k], [l, y, k], [l, t, k], [r, t, k]], color, layer, scale)
    this.face([[r, y, f], [r, y, k], [r, t, k], [r, t, f]], color, layer, scale)
    this.face([[l, y, k], [l, y, f], [l, t, f], [l, t, k]], color, layer, scale)
    this.face([[l, t, f], [r, t, f], [r, t, k], [l, t, k]], color, layer, scale)
    this.face([[l, y, k], [r, y, k], [r, y, f], [l, y, f]], color, layer, scale)
  }
  // A tapered round tube between two points, smooth-shaded.
  tube(a, b, ra, rb, color, layer = STEEL, sides = 10, scale = 1) {
    const p = this.world(a),
      q = this.world(b),
      d = q.map((v, k) => v - p[k]),
      L = Math.hypot(...d) || 1
    const w = d.map((v) => v / L),
      h = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
    let u = [w[1] * h[2] - w[2] * h[1], w[2] * h[0] - w[0] * h[2], w[0] * h[1] - w[1] * h[0]]
    const lu = Math.hypot(...u)
    u = u.map((v) => v / lu)
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]]
    const base = this.p.length / 3
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * 6.2831853,
        c = Math.cos(t),
        s = Math.sin(t)
      for (const [o, r, k] of [[p, ra, 0], [q, rb, 1]]) {
        const n = u.map((e, j) => e * c + v[j] * s)
        this.p.push(...o.map((e, j) => e + n[j] * r))
        this.n.push(...n)
        this.c.push(...color)
        this.s.push((i / sides) * 2, (k * L) / scale / 2, layer)
      }
      if (i < sides) {
        const k = base + i * 2
        this.i.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
      }
    }
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3))
    g.setAttribute('paint', new T.Float32BufferAttribute(this.c, 3))
    g.setAttribute('skin', new T.Float32BufferAttribute(this.s, 3))
    g.setIndex(this.p.length / 3 > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1))
    g.computeBoundingSphere()
    return g
  }
}
const hex = (h) => {
  const c = new T.Color(h)
  return [c.r, c.g, c.b]
}
const wood = [0x6b4a30, 0x5a3c28, 0x7a5a3c, 0x4b3424, 0x8a6a48].map(hex),
  painted = [0x8e2f22, 0xb8a078, 0xd8d2c2, 0x7d8b78, 0xa3762f].map(hex)
const steel = hex(0x8d9498),
  dark = hex(0x2a2d2f),
  stoneTone = hex(0x9a938a),
  slate = hex(0x565b60),
  dirt = [0.172, 0.122, 0.078],
  white = hex(0xe6e2d8)

function windowAt(b, x, y, z, w, h, side) {
  // A pane set back in a pale frame, with shutters. side: 1 faces +Z, -1 faces -Z
  const f = (px, pz) => [x + px * side, 0, z + pz * side]
  const put = (px, py, pz, ww, hh, dd, c, l) => {
    const [ax, , az] = f(px, pz)
    b.box(ax, y + py, az, ww, hh, dd, c, l, 1.2)
  }
  const a = f(-w / 2, 0.02),
    c = f(w / 2, 0.02)
  b.face([[a[0], y, a[2]], [c[0], y, c[2]], [c[0], y + h, c[2]], [a[0], y + h, a[2]]], dark, GLASS, 1)
  for (const e of [-1, 1]) put((e * (w + 0.1)) / 2, -0.06, 0.05, 0.11, h + 0.12, 0.12, white, PLAIN)
  put(0, -0.1, 0.07, w + 0.36, 0.1, 0.2, white, PLAIN)
  put(0, h, 0.05, w + 0.2, 0.1, 0.12, white, PLAIN)
  put(0, 0, 0.04, 0.05, h, 0.05, white, PLAIN)
}
function chalet(b, x, y, z, yaw, seed, land, solids) {
  const r = rng(seed * 7919 + 13)
  const w = 7.5 + r() * 4.5,
    d = 8.5 + r() * 5,
    base = 2.3 + r() * 0.5,
    h = 2.5 + r() * 2.4,
    rise = w * (0.24 + r() * 0.1)
  let low = y
  for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    low = Math.min(low, land(x + (u * w * c) / 2 + (v * d * s) / 2, z - (u * w * s) / 2 + (v * d * c) / 2))
  }
  const top = y + 0.35
  b.frame(x, top, z, yaw)
  const tone = r() < 0.72 ? wood[Math.floor(r() * 5)] : painted[Math.floor(r() * 5)],
    boards = r() < 0.5 ? LOGS : BOARDS
  const plaster = r() < 0.6
  b.box(0, low - top - 1, 0, w - 0.3, base + top - low + 1, d - 0.3, plaster ? white : stoneTone, plaster ? PLAIN : RUBBLE, 2.6)
  b.box(0, base, 0, w, h, d, tone, boards, 2.2)
  // Gables.
  const e = base + h,
    hw = w / 2,
    hd = d / 2
  b.face([[-hw, e, hd], [hw, e, hd], [0, e + rise, hd]], tone, BOARDS, 2.2)
  b.face([[hw, e, -hd], [-hw, e, -hd], [0, e + rise, -hd]], tone, BOARDS, 2.2)
  // Roof with deep eaves and a visible edge.
  const o = 1.15,
    oz = 1.35,
    k = rise / hw,
    ey = e - o * k,
    th = 0.24,
    roof = r() < 0.25 ? hex(0x6d4a38) : slate
  for (const s of [-1, 1]) {
    const E = [s * (hw + o), ey + th],
      R = [0, e + rise + th]
    const quad = [[E[0], E[1], hd + oz], [E[0], E[1], -hd - oz], [R[0], R[1], -hd - oz], [R[0], R[1], hd + oz]]
    b.face(s > 0 ? quad : [quad[1], quad[0], quad[3], quad[2]], roof, SLATE, 3.2)
    const under = quad.map(([a, c, f]) => [a, c - th, f])
    b.face(s > 0 ? [under[1], under[0], under[3], under[2]] : under, wood[1], BOARDS, 2)
    b.face(s > 0 ? [[E[0], ey, -hd - oz], [E[0], ey, hd + oz], [E[0], E[1], hd + oz], [E[0], E[1], -hd - oz]].reverse() : [[E[0], ey, hd + oz], [E[0], ey, -hd - oz], [E[0], E[1], -hd - oz], [E[0], E[1], hd + oz]].reverse(), wood[3], BOARDS, 2)
    for (const f of [-1, 1]) {
      const zf = f * (hd + oz)
      const strip = [[E[0], ey, zf], [0, e + rise, zf], [0, R[1], zf], [E[0], E[1], zf]]
      b.face(s * f > 0 ? strip : [...strip].reverse(), wood[3], BOARDS, 2)
    }
  }
  // Windows on the gable ends and a balcony facing downhill.
  for (const f of [-1, 1]) {
    const cols = w > 9.5 ? 3 : 2
    for (let i = 0; i < cols; i++) {
      const px = (i - (cols - 1) / 2) * (w / cols)
      windowAt(b, px, 0.95, f * (hd - 0.15), 1.0, 1.05, f)
      windowAt(b, px, base + 0.8, f * hd, 1.05, 1.2, f)
    }
    if (h > 3.6) windowAt(b, 0, base + 3.0, f * hd, 0.95, 1.0, f)
  }
  // Along the eaves: windows upstairs, and a door with its step below.
  for (const f of [-1, 1]) {
    const turn = (q) => q.map(([u, v, d]) => [f * (hw + d), v, -f * u])
    const pane = (u, v, ww, hh, wall) => {
      const o = wall ? 0 : -0.15
      b.face(turn([[u - ww / 2, v, o + 0.02], [u + ww / 2, v, o + 0.02], [u + ww / 2, v + hh, o + 0.02], [u - ww / 2, v + hh, o + 0.02]]), dark, GLASS)
      for (const [x0, y0, w0, h0] of [[u - ww / 2 - 0.05, v - 0.05, 0.1, hh + 0.1], [u + ww / 2 - 0.05, v - 0.05, 0.1, hh + 0.1], [u - ww / 2 - 0.1, v - 0.1, ww + 0.2, 0.1], [u - ww / 2 - 0.05, v + hh, ww + 0.1, 0.09], [u - 0.025, v, 0.05, hh]])
        b.box(f * (hw + o + 0.05), y0, -f * (x0 + w0 / 2), 0.1, h0, w0, white, PLAIN, 1)
    }
    const rooms = d > 11 ? 3 : 2
    for (let i = 0; i < rooms; i++) pane((i - (rooms - 1) / 2) * (d / rooms), base + 0.85, 1.05, 1.15, true)
    if (f > 0) {
      const u = -d * 0.2
      b.box(hw - 0.12, 0, -u, 0.12, 2.1, 1.05, tone, BOARDS, 1.1)
      b.box(hw + 0.45, -0.4, -u, 1.1, 0.42, 1.7, stoneTone, RUBBLE, 1.4)
      pane(d * 0.22, 0.9, 1.0, 1.0, false)
      // Firewood under the eave.
      if (r() < 0.6) for (let q = 0; q < 5; q++) for (let j = 0; j < 9; j++) b.tube([hw - 0.12, 0.13 + q * 0.21, -d * 0.02 - j * 0.23 + 1], [hw + 0.42, 0.13 + q * 0.21, -d * 0.02 - j * 0.23 + 1], 0.105, 0.105, wood[(q * 3 + j) % 5], BOARDS, 6)
    } else pane(0, 0.9, 1.0, 1.0, false)
  }
  const bz = hd + 0.62
  b.box(0, base - 0.12, bz, w + 0.3, 0.14, 1.25, wood[2], BOARDS, 1.6)
  b.box(0, base + 0.95, bz + 0.58, w + 0.3, 0.1, 0.1, wood[1], BOARDS, 1.6)
  for (let i = 0; i <= Math.floor(w / 0.42); i++) b.box(-w / 2 + i * 0.42, base, bz + 0.58, 0.12, 0.95, 0.05, wood[2], BOARDS, 1.6)
  b.box(hw * 0.35, e + rise * 0.35, -hd * 0.4, 0.75, rise + 0.9, 0.75, stoneTone, RUBBLE, 1.6)
  solids.push({ x, z, y: low - 1, top: top + e + rise * 0.55, w: hw + 0.4, d: hd + 0.4, cos: Math.cos(yaw), sin: Math.sin(yaw) })
}
function barn(b, x, y, z, yaw, seed, land, solids) {
  const r = rng(seed * 31 + 7),
    w = 5 + r() * 1.8,
    d = 6 + r() * 2.5,
    h = 2.6 + r(),
    rise = w * 0.27,
    hw = w / 2,
    hd = d / 2,
    tone = [hex(0x59483a), hex(0x4a3a2e), hex(0x6e5a48)][Math.floor(r() * 3)]
  const low = Math.min(...[-1, 1].flatMap((u) => [-1, 1].map((v) => land(x + u * hw, z + v * hd)))),
    top = y + 0.25
  b.frame(x, top, z, yaw)
  b.box(0, low - top - 1, 0, w - 0.2, top - low + 1.35, d - 0.2, stoneTone, RUBBLE, 2.2)
  b.box(0, 0.35, 0, w, h, d, tone, LOGS, 1.9)
  const e = h + 0.35
  b.face([[-hw, e, hd], [hw, e, hd], [0, e + rise, hd]], tone, BOARDS, 2)
  b.face([[hw, e, -hd], [-hw, e, -hd], [0, e + rise, -hd]], tone, BOARDS, 2)
  for (const s of [-1, 1]) {
    const q = [[s * (hw + 0.7), e - (0.7 * rise) / hw + 0.16, hd + 0.8], [s * (hw + 0.7), e - (0.7 * rise) / hw + 0.16, -hd - 0.8], [0, e + rise + 0.16, -hd - 0.8], [0, e + rise + 0.16, hd + 0.8]]
    b.face(s > 0 ? q : [q[1], q[0], q[3], q[2]], hex(0x6b6660), SLATE, 2.6)
    const u = q.map(([a, c, f]) => [a, c - 0.15, f])
    b.face(s > 0 ? [u[1], u[0], u[3], u[2]] : u, tone, BOARDS, 2)
  }
  b.box(0, 0.35, hd + 0.03, 1.9, 2.1, 0.08, hex(0x3a2e25), BOARDS, 1.4)
  solids.push({ x, z, y: low - 1, top: top + e + rise * 0.5, w: hw + 0.3, d: hd + 0.3, cos: Math.cos(yaw), sin: Math.sin(yaw) })
}
function church(b, x, y, z, yaw, solids) {
  b.frame(x, y, z, yaw)
  b.box(0, -8, 0, 8.4, 14, 15, white, PLAIN, 3)
  const g = (zz, f) => (f > 0 ? [[-4.2, 6, zz], [4.2, 6, zz], [0, 11, zz]] : [[4.2, 6, zz], [-4.2, 6, zz], [0, 11, zz]])
  b.face(g(7.5, 1), white, PLAIN)
  b.face(g(-7.5, -1), white, PLAIN)
  for (const s of [-1, 1]) {
    const q = [[s * 4.9, 5.4, 8], [s * 4.9, 5.4, -8], [0, 11.25, -8], [0, 11.25, 8]]
    b.face(s > 0 ? q : [q[1], q[0], q[3], q[2]], slate, SLATE, 3)
    b.face(s > 0 ? [q[1], q[0], q[3], q[2]] : q, wood[1], BOARDS, 2)
    for (let i = -2; i <= 2; i++) b.face([[s * 4.22, 1.6, i * 2.6 - 0.45 * s], [s * 4.22, 1.6, i * 2.6 + 0.45 * s], [s * 4.22, 4.4, i * 2.6 + 0.45 * s], [s * 4.22, 4.4, i * 2.6 - 0.45 * s]].reverse(), dark, GLASS)
  }
  b.box(0, -9, 9.4, 4.2, 24, 4.2, white, PLAIN, 3)
  const a = 2.45,
    t = 24.5
  for (const [u, v] of [[[-a, 15, 9.4 + a], [a, 15, 9.4 + a]], [[a, 15, 9.4 + a], [a, 15, 9.4 - a]], [[a, 15, 9.4 - a], [-a, 15, 9.4 - a]], [[-a, 15, 9.4 - a], [-a, 15, 9.4 + a]]])
    b.face([u, v, [0, t, 9.4]], hex(0x4c5a55), SLATE, 2.4)
  for (const f of [1, -1]) b.face([[-0.55 * f, 11.2, 9.4 + 2.12 * f], [0.55 * f, 11.2, 9.4 + 2.12 * f], [0.55 * f, 13.4, 9.4 + 2.12 * f], [-0.55 * f, 13.4, 9.4 + 2.12 * f]], dark, GLASS)
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  solids.push({ x, z, y: y - 3, top: y + 9, w: 4.4, d: 7.7, cos: c, sin: s })
  solids.push({ x: x + 9.4 * s, z: z + 9.4 * c, y: y - 3, top: y + 20, w: 2.3, d: 2.3, cos: c, sin: s })
}

// The lift: supports, sagging ropes and cabins that keep their spacing.
function liftLine(spans) {
  const up = []
  spans.forEach((s, k) => s.forEach((t, i) => (k && !i ? 0 : up.push({ x: t[0], y: t[1] + t[3], z: t[2], ground: t[1], station: i === 0 || i === s.length - 1 }))))
  const pieces = []
  let total = 0
  for (let i = 0; i < up.length - 1; i++) {
    const a = up[i],
      b = up[i + 1],
      d = Math.hypot(b.x - a.x, b.z - a.z),
      sag = 0.022 * d
    const dx = (b.x - a.x) / d,
      dz = (b.z - a.z) / d
    pieces.push({ a, b, d, sag, dx, dz, from: total })
    total += Math.hypot(d, b.y - a.y)
  }
  const at = (s, side, out) => {
    s = Math.max(0, Math.min(total - 1e-3, s))
    let p = pieces[0]
    for (const q of pieces) if (q.from <= s) p = q
    const L = Math.hypot(p.d, p.b.y - p.a.y),
      t = (s - p.from) / L
    out.x = p.a.x + (p.b.x - p.a.x) * t - p.dz * side
    out.z = p.a.z + (p.b.z - p.a.z) * t + p.dx * side
    out.y = p.a.y + (p.b.y - p.a.y) * t - p.sag * 4 * t * (1 - t)
    out.yaw = Math.atan2(p.dx, p.dz)
    return out
  }
  return { up, pieces, total, at }
}
const GAUGE = 3.1,
  SPACING = 96,
  SPEED = 6

export function planResort(places, world) {
  const land = (x, z) => world.height(x, z),
    solids = [],
    b = [new Builder()],
    chunks = [b[0]]
  const fresh = () => (chunks.push(new Builder()), chunks.at(-1))
  let k = fresh(),
    n = 0
  for (const [kind, x, z, yaw, seed] of places.buildings) {
    if (++n % 9 === 0) k = fresh()
    const y = land(x, z)
    if (kind === 'church') church(k, x, y, z, yaw, solids)
    else (kind === 'barn' ? barn : chalet)(k, x, y, z, yaw, seed, land, solids)
  }
  // Mountain hut: a big chalet, a terrace and a flagpole.
  k = fresh()
  const [hx, hz] = places.hut,
    hy = land(hx, hz)
  chalet(k, hx, hy, hz, 0.35, 77, land, solids)
  k.frame(hx, hy, hz, 0.35)
  k.box(0, -1.2, 10.5, 13, 1.5, 7, wood[2], BOARDS, 1.8)
  for (let i = -2; i <= 2; i++) {
    k.box(i * 2.6, 0.75, 11.2, 1.8, 0.07, 0.8, wood[4], BOARDS, 1)
    for (const s of [-0.75, 0.75]) k.box(i * 2.6, 0.55, 11.2 + s, 1.8, 0.05, 0.32, wood[4], BOARDS, 1)
    k.box(i * 2.6, 0.3, 11.2, 0.1, 0.45, 1.5, wood[1], BOARDS, 1)
  }
  k.tube([8.4, 0, 9], [8.4, 9, 9], 0.06, 0.04, white, STEEL, 8)
  // The flag, cross and all, on both sides.
  const cloth = (u0, u1, v0, v1, color, lift) => {
    const at = (u, v) => [8.45 + u * 2.7, 7.0 + v * 1.95 - 0.25 * u, 9 + 0.22 * Math.sin(u * 5)]
    for (let i = 0; i < 6; i++) {
      const a = u0 + ((u1 - u0) * i) / 6,
        c = u0 + ((u1 - u0) * (i + 1)) / 6
      for (const s of [1, -1]) {
        const f = [at(a, v0), at(c, v0), at(c, v1), at(a, v1)].map(([x, y, z]) => [x, y, z + s * (0.01 + lift)])
        k.face(s > 0 ? f : f.reverse(), color, PLAIN, 1)
      }
    }
  }
  const red = hex(0xc4212c),
    navy = hex(0x1c2b57)
  cloth(0, 1, 0, 1, red, 0)
  cloth(0.27, 0.45, 0, 1, white, 0.006)
  cloth(0, 1, 0.375, 0.625, white, 0.006)
  cloth(0.315, 0.405, 0, 1, navy, 0.012)
  cloth(0, 1, 0.4375, 0.5625, navy, 0.012)
  // Lift towers and stations.
  const lift = liftLine(places.lift)
  k = fresh()
  const towers = []
  lift.up.forEach((t, i) => {
    if (i % 6 === 5) k = fresh()
    const p = lift.pieces[Math.min(i, lift.pieces.length - 1)],
      yaw = Math.atan2(p.dx, p.dz),
      h = t.y - t.ground
    k.frame(t.x, t.ground, t.z, yaw)
    if (t.station) {
      // Open hall under a low curved roof, glass sides, concrete deck.
      const L = 23,
        W = 13
      k.box(0, -5, 0, W + 1, 5.6, L, hex(0x8f8d88), PLAIN, 4)
      for (const sx of [-1, 1])
        for (const sz of [-0.42, 0, 0.42]) k.box((sx * W) / 2, 0.6, sz * L, 0.45, 7.2, 0.45, wood[2], BOARDS, 1.4)
      for (const sx of [-1, 1]) {
        const e = [[(sx * W) / 2, 0.9, sx * L * 0.42], [(sx * W) / 2, 0.9, -sx * L * 0.42], [(sx * W) / 2, 3.4, -sx * L * 0.42], [(sx * W) / 2, 3.4, sx * L * 0.42]]
        k.face(e, dark, GLASS)
        k.face([...e].reverse(), dark, GLASS)
        for (let q = -4; q <= 4; q++) k.box((sx * W) / 2, 0.6, (q / 4) * L * 0.42, 0.1, 2.85, 0.1, steel, STEEL, 1)
        for (const y of [0.85, 2.1, 3.4]) k.box((sx * W) / 2, y, 0, 0.12, 0.08, L * 0.84, steel, STEEL, 1)
      }
      const seg = 10
      for (let q = 0; q < seg; q++) {
        const f = (u) => [(u - 0.5) * (W + 3), 7.6 + 2.5 * Math.sin(u * Math.PI)]
        const [a, c] = [f(q / seg), f((q + 1) / seg)]
        k.face([[a[0], a[1], L / 2 + 1.5], [c[0], c[1], L / 2 + 1.5], [c[0], c[1], -L / 2 - 1.5], [a[0], a[1], -L / 2 - 1.5]], hex(0x7f868a), STEEL, 2)
        k.face([[c[0], c[1] - 0.35, L / 2 + 1.5], [a[0], a[1] - 0.35, L / 2 + 1.5], [a[0], a[1] - 0.35, -L / 2 - 1.5], [c[0], c[1] - 0.35, -L / 2 - 1.5]], wood[4], BOARDS, 2)
        for (const z of [L / 2 + 1.5, -L / 2 - 1.5]) {
          const s = [[a[0], a[1] - 0.35, z], [c[0], c[1] - 0.35, z], [c[0], c[1], z], [a[0], a[1], z]]
          k.face(z > 0 ? s : [...s].reverse(), wood[1], BOARDS, 2)
        }
      }
      k.tube([0, 0.6, 0], [0, h - 0.6, 0], 0.9, 0.7, steel, STEEL, 14)
      k.tube([0, h - 0.1, 0], [0, h + 0.2, 0], GAUGE, GAUGE, dark, STEEL, 28)
      solids.push({ x: t.x, z: t.z, y: t.ground - 5, top: t.ground + 1.2, w: W / 2, d: L / 2, cos: Math.cos(yaw), sin: Math.sin(yaw) })
      solids.push({ x: t.x, z: t.z, y: t.ground + 7.3, top: t.ground + 9.6, w: W / 2, d: L / 2, cos: Math.cos(yaw), sin: Math.sin(yaw) })
    } else {
      k.tube([0, -9, 0], [0, 0.7, 0], 1.35, 1.15, hex(0x8f8d88), PLAIN, 14, 2)
      k.tube([0, 0.7, 0], [0, 0.71, 0], 1.15, 0.05, hex(0x8f8d88), PLAIN, 14, 2)
      k.tube([0, 0.7, 0], [0, h * 0.5, 0], 0.62, 0.52, steel, STEEL, 14)
      k.tube([0, h * 0.5, 0], [0, h + 0.9, 0], 0.52, 0.4, steel, STEEL, 14)
      k.box(0, h + 0.45, 0, GAUGE * 2 + 1.1, 0.42, 0.42, steel, STEEL, 2)
      for (const s of [-1, 1]) {
        k.box(s * GAUGE, h + 0.12, 0, 0.16, 0.34, 4.6, dark, STEEL, 1)
        for (let q = -3; q <= 3; q++) k.tube([s * GAUGE - 0.09, h - 0.02, q * 0.62], [s * GAUGE + 0.09, h - 0.02, q * 0.62], 0.2, 0.2, dark, STEEL, 10)
        k.box(s * (GAUGE + 0.55), h + 0.75, 0, 0.5, 0.06, 4.2, steel, STEEL, 1)
      }
      for (let y = 1.2; y < h; y += 0.42) k.box(0.62, y, 0, 0.3, 0.03, 0.32, steel, STEEL, 1)
      towers.push({ x: t.x, z: t.z, y: t.ground - 2, top: t.y + 1, r: 0.8 })
    }
  })
  // Trail features: packed-dirt jumps and leaning berms.
  const jumps = []
  for (const trail of places.trails) {
    k = fresh()
    const p = trail.points
    let made = 0
    for (const [kind, i, v] of trail.features) {
      if (++made % 12 === 0) k = fresh()
      const [x, z] = p[i],
        a = p[Math.min(p.length - 1, i + 2)],
        c = p[Math.max(0, i - 2)],
        yaw = Math.atan2(a[0] - c[0], a[1] - c[1])
      const s = Math.sin(yaw),
        q = Math.cos(yaw)
      const h = (u, w) => land(x + q * u + s * w, z - s * u + q * w)
      k.frame(x, 0, z, yaw)
      if (kind === 'jump') {
        // Kicker, tabletop and landing, sampled along the slope.
        const H = v,
          rows = []
        for (let t = 0; t <= 16; t++) {
          const w = -5.5 + (t / 16) * 15,
            rise = w < 0 ? H * Math.pow(Math.max(0, 1 + w / 5.5), 1.8) : w < 4.2 ? H * (1 - w * 0.03) : H * 0.87 * Math.max(0, 1 - (w - 4.2) / 5.3)
          const half = 1.35 + rise * 0.1
          rows.push([w, h(0, w) + rise - (t === 0 || t === 16 ? 0.25 : 0), h(-2.4, w) - 0.9, h(2.4, w) - 0.9, half])
        }
        for (let t = 0; t < 16; t++) {
          const [w0, y0, l0, r0, e0] = rows[t],
            [w1, y1, l1, r1, e1] = rows[t + 1]
          k.face([[-e0, y0, w0], [e0, y0, w0], [e1, y1, w1], [-e1, y1, w1]].reverse(), dirt, DIRT, 2.2)
          k.face([[e0, y0, w0], [2.4, r0, w0], [2.4, r1, w1], [e1, y1, w1]].reverse(), hex(0x5f5138), DIRT, 2.2)
          k.face([[-2.4, l0, w0], [-e0, y0, w0], [-e1, y1, w1], [-2.4, l1, w1]].reverse(), hex(0x5f5138), DIRT, 2.2)
        }
        // Timber lip.
        k.face([[-1.5, h(0, 0) + H - 0.24, 0.03], [1.5, h(0, 0) + H - 0.24, 0.03], [1.5, h(0, 0) + H + 0.03, 0.03], [-1.5, h(0, 0) + H + 0.03, 0.03]], wood[2], BOARDS, 1.4)
        jumps.push({ x, z, r: 4.5, top: h(0, 0) + H })
      } else {
        // A berm follows the outside of the bend.
        k.frame(0, 0, 0, 0)
        const rows = []
        for (let t = -6; t <= 6; t++) {
          const j = Math.max(1, Math.min(p.length - 2, i + t)),
            dx = p[j + 1][0] - p[j - 1][0],
            dz = p[j + 1][1] - p[j - 1][1],
            L = Math.hypot(dx, dz) || 1
          const nx = (-dz / L) * v,
            nz = (dx / L) * v,
            e = 1 - Math.pow(Math.abs(t) / 6.2, 2)
          const pt = (o) => [p[j][0] + nx * o, p[j][1] + nz * o]
          const [a0, a1, a2] = [pt(0.5), pt(2.0), pt(3.6)]
          rows.push([[a0[0], land(...a0) - 0.1, a0[1]], [a1[0], land(...a1) - 0.1 + 1.25 * e, a1[1]], [a2[0], land(...a2) - 0.6, a2[1]]])
        }
        for (let t = 0; t < rows.length - 1; t++)
          for (let m = 0; m < 2; m++) {
            const f = [rows[t][m], rows[t][m + 1], rows[t + 1][m + 1], rows[t + 1][m]]
            const [p0, p1, p2] = f,
              up = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2])
            k.face(up < 0 ? f.reverse() : f, m ? hex(0x5b5632) : dirt, DIRT, 2.2)
          }
      }
    }
    // Marker posts every hundred metres.
    for (let i = 20; i < p.length - 5; i += 34) {
      const [x, z] = p[i],
        dx = p[i + 1][0] - x,
        dz = p[i + 1][1] - z,
        L = Math.hypot(dx, dz) || 1,
        px = x - (dz / L) * 2.6,
        pz = z + (dx / L) * 2.6
      k.frame(px, land(px, pz), pz, Math.atan2(dx, dz))
      k.box(0, -0.4, 0, 0.09, 1.75, 0.09, wood[4], BOARDS, 1)
      k.box(0, 1.0, 0.06, 0.34, 0.24, 0.03, trail === places.trails[2] ? hex(0x1c1c1e) : hex(0x1f5fae), PLAIN, 1)
    }
  }
  // Jetty, and rings on the landing field.
  k = fresh()
  const shore = (x) => {
    let z = -4700
    while (land(x, z) > 0.4 && z > -5100) z -= 2
    return z
  }
  for (const x of [60, 175, 392]) {
    const z = shore(x)
    k.frame(x, 0.95, z + 5, Math.PI)
    k.box(0, 0, 14, 2.4, 0.16, 30, hex(0x857865), BOARDS, 2)
    for (let q = 0; q < 8; q++) for (const s of [-1.1, 1.1]) k.tube([s, -4, q * 4], [s, 0.75, q * 4], 0.13, 0.12, wood[1], BOARDS, 8)
  }
  k = fresh()
  const deck = hex(0x9b7c56),
    hull = (x, z, yaw, L, W, color, cabin) => {
      k.frame(x, 0, z, yaw)
      const rib = [[-0.5, 0.86, 0.72], [-0.2, 1, 0.7], [0.12, 0.96, 0.74], [0.34, 0.66, 0.84], [0.5, 0.04, 1]]
      for (let i = 0; i < rib.length - 1; i++) {
        const [a, w, h] = rib[i],
          [c, v, g] = rib[i + 1]
        const at = (t, q, r, s) => [[(s * W * q) / 2, r * W * 0.42, t * L], [(s * W * q * 0.62) / 2, -W * 0.16, t * L * 0.96]]
        for (const s of [-1, 1]) {
          const [t0, b0] = at(a, w, h, s),
            [t1, b1] = at(c, v, g, s)
          const f = [b0, b1, t1, t0]
          k.face(s > 0 ? [...f].reverse() : f, color, PLAIN, 2)
          k.face(s > 0 ? f : [...f].reverse(), deck, BOARDS, 1.4)
        }
        k.face([[(-W * w * 0.8) / 2, W * 0.12, a * L], [(-W * v * 0.8) / 2, W * 0.12, c * L], [(W * v * 0.8) / 2, W * 0.12, c * L], [(W * w * 0.8) / 2, W * 0.12, a * L]], deck, BOARDS, 1.4)
      }
      k.face([[(-W * 0.86) / 2, W * 0.3, -L / 2], [(W * 0.86) / 2, W * 0.3, -L / 2], [(W * 0.53) / 2, -W * 0.16, -L * 0.48], [(-W * 0.53) / 2, -W * 0.16, -L * 0.48]], color, PLAIN, 2)
      if (cabin) {
        k.box(0, W * 0.12, -L * 0.12, W * 0.6, W * 0.62, L * 0.26, white, PLAIN, 1)
        k.box(0, W * 0.74, -L * 0.12, W * 0.68, 0.08, L * 0.3, color, PLAIN, 1)
        for (const s of [-1, 1]) k.face([[(-W * 0.26) * s, W * 0.4, -L * 0.12 + (L * 0.131) * s], [W * 0.26 * s, W * 0.4, -L * 0.12 + (L * 0.131) * s], [W * 0.26 * s, W * 0.68, -L * 0.12 + (L * 0.131) * s], [-W * 0.26 * s, W * 0.68, -L * 0.12 + (L * 0.131) * s]], dark, GLASS)
      }
    }
  const paint = [hex(0xb8302a), hex(0xf0ece2), hex(0x2b5578), hex(0x3c6b4c)]
  ;[[60, 5, 0], [175, 7.5, 1], [392, 6, 1]].forEach(([x, L, cabin], i) => {
    const z = shore(x)
    hull(x + 2.6, z - 14, 0.06, L, L * 0.34, paint[i], cabin)
    hull(x - 2.9, z - 8, 3.2, 4.6, 1.6, paint[(i + 2) % 4], 0)
    hull(x + 34 + i * 9, z - 62 - i * 22, 1 + i * 1.7, 6.5, 2.3, paint[(i + 1) % 4], 1)
  })
  return { chunks, solids, towers, lift, jumps }
}

// A mountain biker, standing on the pedals. Facing +Z, tyres at y = 0.
function rider(shirt) {
  const b = new Builder(),
    skin = hex(0xc99a78),
    kit = hex(0x23262b)
  const ring = (z) => {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * 6.2832,
        c = ((i + 1) / 14) * 6.2832
      b.tube([0, 0.35 + 0.33 * Math.sin(a), z + 0.33 * Math.cos(a)], [0, 0.35 + 0.33 * Math.sin(c), z + 0.33 * Math.cos(c)], 0.035, 0.035, kit, PLAIN, 6)
    }
    b.tube([-0.05, 0.35, z], [0.05, 0.35, z], 0.05, 0.05, steel, STEEL, 8)
  }
  ring(0.6)
  ring(-0.55)
  const bar = (p, q, r, c, l = STEEL) => b.tube(p, q, r, r, c, l, 7)
  bar([0, 0.35, 0.6], [0, 0.98, 0.42], 0.028, steel)
  bar([0, 0.36, -0.55], [0, 0.42, 0], 0.024, shirt)
  bar([0, 0.42, 0], [0, 0.86, 0.45], 0.034, shirt)
  bar([0, 0.36, -0.55], [0, 0.78, -0.12], 0.02, shirt)
  bar([0, 0.42, 0], [0, 0.9, -0.17], 0.026, shirt)
  bar([-0.38, 1.0, 0.4], [0.38, 1.0, 0.4], 0.018, kit)
  b.box(0, 0.88, -0.2, 0.13, 0.05, 0.26, kit, PLAIN, 1)
  for (const s of [-1, 1]) {
    const y = s > 0 ? 0.3 : 0.5
    b.tube([s * 0.12, 1.06, -0.24], [s * 0.15, 0.82, 0.1], 0.085, 0.062, kit, PLAIN, 8)
    b.tube([s * 0.15, 0.82, 0.1], [s * 0.13, y + 0.06, -0.02 * s], 0.058, 0.042, skin, PLAIN, 8)
    b.box(s * 0.13, y, 0.04, 0.09, 0.08, 0.26, kit, PLAIN, 1)
    b.tube([s * 0.19, 1.44, 0.14], [s * 0.33, 1.2, 0.2], 0.055, 0.045, shirt, PLAIN, 8)
    b.tube([s * 0.33, 1.2, 0.2], [s * 0.33, 1.02, 0.4], 0.04, 0.034, skin, PLAIN, 8)
  }
  b.tube([0, 1.04, -0.24], [0, 1.48, 0.14], 0.14, 0.175, shirt, PLAIN, 10)
  b.tube([0, 1.46, 0.13], [0, 1.6, 0.22], 0.07, 0.07, skin, PLAIN, 8)
  for (const [y0, y1, r0, r1, c] of [[1.55, 1.65, 0.075, 0.11, skin], [1.63, 1.74, 0.135, 0.125, shirt], [1.74, 1.81, 0.125, 0.05, shirt]]) b.tube([0, y0, 0.22], [0, y1, 0.2], r0, r1, c, PLAIN, 12)
  return b
}
// Riders set off down each trail in turn and take the jumps for real.
export function planRiders(places, jumps, world) {
  const out = []
  places.trails.forEach((trail, t) => {
    const p = trail.points,
      n = p.length,
      step = 3,
      air = trail.features.filter((f) => f[0] === 'jump').map(([, i, h]) => ({ s: i * step, h }))
    const y = p.map(([x, z]) => world.height(x, z)),
      length = (n - 1) * step
    const count = 5
    for (let k = 0; k < count; k++) {
      const pace = 7.6 + ((k * 7 + t * 3) % 5) * 0.55,
        lag = (k + 0.37 * t) * (length / pace / count)
      const o = {}
      out.push({
        at(time) {
          const s = ((time + lag) * pace) % length,
            i = Math.min(n - 2, Math.floor(s / step)),
            u = s / step - i
          const a = p[i],
            b = p[i + 1]
          o.x = a[0] + (b[0] - a[0]) * u
          o.z = a[1] + (b[1] - a[1]) * u
          o.y = world.height(o.x, o.z) + 0.03
          const c = p[Math.min(n - 1, i + 3)],
            e = p[Math.max(0, i - 2)]
          const yaw = (q, r) => Math.atan2(r[0] - q[0], r[1] - q[1])
          const now = yaw(e, b),
            next = yaw(a, c),
            turn = Math.atan2(Math.sin(next - now), Math.cos(next - now))
          o.yaw = now + turn * (0.35 + 0.3 * u)
          o.lean = -clamp(turn * 1.1, -0.55, 0.55)
          o.pitch = Math.atan2(y[Math.max(0, i - 1)] - y[i + 1], 2 * step)
          // Up the ramp, then a ballistic hop onto the landing.
          for (const j of air) {
            const d = s - j.s
            if (d < -5.5 || d > 10.5) continue
            if (d < 0) o.y += j.h * Math.pow(1 + d / 5.5, 1.8)
            else {
              const w = d / 10.5
              o.y += Math.max(0, j.h * (1 - w) + 4.6 * w * (1 - w) * (0.55 + j.h * 0.35))
            }
            o.pitch += d < 0 ? -0.28 * (1 + d / 5.5) : -0.28 + 0.5 * (d / 10.5)
          }
          return o
        },
      })
    }
  })
  return out
}
export async function addResort(scene, world, maps, shadows, read) {
  const places = JSON.parse(new TextDecoder().decode(await read('places.json')))
  const plan = planResort(places, world),
    { lift, solids, towers } = plan
  const uniforms = {
    ...air,
    ...shadows.uniforms,
    detail: { value: maps.detail },
    relief: { value: maps.relief },
    slopes: { value: null },
    farSlopes: { value: null },
    sky: { value: maps.sky },
  }
  const body = (moving) => ({
    vertexShader: `
      attribute vec3 paint,skin;varying vec3 P,N,C;varying vec3 S;varying vec3 along;
      ${moving ? 'attribute vec4 spot;attribute vec2 tilt;' : ''}
      void main(){
        vec3 v=position,n=normal;
        ${moving ? 'float c=cos(tilt.y),s=sin(tilt.y);v.xy=vec2(c*v.x-s*v.y,s*v.x+c*v.y);n.xy=vec2(c*n.x-s*n.y,s*n.x+c*n.y);c=cos(tilt.x);s=sin(tilt.x);v.yz=vec2(c*v.y-s*v.z,s*v.y+c*v.z);n.yz=vec2(c*n.y-s*n.z,s*n.y+c*n.z);c=cos(spot.w);s=sin(spot.w);v=vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z)+spot.xyz;n=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);' : ''}
        P=v;N=n;C=paint;S=skin;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader: `
      varying vec3 P,N,C;varying vec3 S;uniform sampler2D sky;
      ${airGLSL}${surfaceGLSL}${shadows.glsl}
      vec3 mirror(vec3 r){float e=degrees(asin(clamp(r.y,-1.,1.)));vec3 c=textureLod(sky,vec2(atan(r.z,r.x)/6.2831853+.5,pow(clamp((e+3.)/93.,0.,1.),.625)),3.).rgb;return mix(vec3(.05,.07,.05)*3.,mix(horizonColor(r),c*c*4.,smoothstep(-.6,7.5,e)),smoothstep(-.12,.06,r.y));}
      void main(){
        vec3 n=normalize(N),v=normalize(cameraPosition-P);float dist=distance(P,cameraPosition);
        float layer=floor(S.z+.5);vec3 site=siteLight(P.xz);float shadow=ridgeShade(P,n,dist);
        vec3 c;
        if(layer>${GLASS - 0.5}){
          bool glass=layer<${GLASS + 0.5};
          vec3 r=reflect(-v,n);float f=glass?.06+.94*pow(1.-max(dot(n,v),0.),5.):.22;
          vec3 base=glass?C*.35:C*(.86+.2*texture2D(drift,S.xy*.7).b);
          c=lit(base,n,P,site,shadow,1.,cameraPosition,glass?.05:.35)+mirror(r)*f*(glass?.9:.35);
        }else{
          vec3 t=tone(layer,S.xy),b=bump(layer,S.xy);
          float keep=layer>${PLAIN - 0.5}&&layer<${PLAIN + 0.5}?.35:1.;
          vec3 d=vec3(b.x,0.,b.y)*keep;
          // The bump follows the face through screen derivatives of its uv.
          vec3 dx=dFdx(P),dy=dFdy(P);vec2 ux=dFdx(S.xy),uy=dFdy(S.xy);
          vec3 tu=normalize(dx*uy.y-dy*ux.y+n*1e-5),tv=normalize(cross(n,tu));
          n=normalize(n+(tu*b.x+tv*b.y)*.8*keep);
          float under=.62+.38*smoothstep(-.9,.2,n.y);
          c=lit(C*mix(vec3(1.),t,keep),n,P,site,shadow,under*(.6+.6*b.z),cameraPosition,.92);
        }
        gl_FragColor=vec4(haze(c,P,cameraPosition),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const material = new T.ShaderMaterial({ uniforms, ...body(false) })
  const depth = new T.ShaderMaterial({ uniforms, ...body(false), fragmentShader: 'void main(){gl_FragColor=vec4(1.);}' })
  const parts = plan.chunks
    .filter((c) => c.i.length)
    .map((c) => {
      const mesh = new T.Mesh(c.geometry(), material)
      mesh.matrixAutoUpdate = false
      scene.add(mesh)
      shadows.add(mesh, depth, 2)
      return mesh
    })
  // One cabin, repeated along both ropes.
  const b = new Builder(),
    red = hex(0xb02a22)
  b.box(0, -3.55, 0, 1.95, 0.55, 2.25, red, STEEL, 2)
  b.box(0, -1.32, 0, 1.95, 0.2, 2.25, white, STEEL, 2)
  b.box(0, -3.02, 0, 1.99, 0.09, 2.29, white, STEEL, 2)
  for (const x of [-0.93, 0.93]) for (const z of [-1.08, 1.08]) b.box(x, -3.0, z, 0.09, 1.7, 0.09, dark, STEEL, 1)
  for (const s of [-1, 1]) {
    b.face([[-0.9 * s, -3.0, 1.1 * s], [0.9 * s, -3.0, 1.1 * s], [0.9 * s, -1.32, 1.1 * s], [-0.9 * s, -1.32, 1.1 * s]], dark, GLASS)
    b.face([[0.95 * s, -3.0, 1.05 * s], [0.95 * s, -3.0, -1.05 * s], [0.95 * s, -1.32, -1.05 * s], [0.95 * s, -1.32, 1.05 * s]], dark, GLASS)
    b.box(s * 1.02, -3.2, 0, 0.07, 0.75, 1.2, steel, STEEL, 1)
  }
  b.tube([0, -1.15, 0], [0, -0.2, 0], 0.07, 0.06, steel, STEEL, 8)
  b.box(0, -0.2, 0, 0.22, 0.3, 0.9, dark, STEEL, 1)
  const moving = new T.ShaderMaterial({ uniforms, ...body(true) }),
    movingDepth = new T.ShaderMaterial({ uniforms, ...body(true), fragmentShader: 'void main(){gl_FragColor=vec4(1.);}' })
  function fleet(builder, count) {
    const g = new T.InstancedBufferGeometry().copy(builder.geometry()),
      spot = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4),
      tilt = new T.InstancedBufferAttribute(new Float32Array(count * 2), 2)
    spot.setUsage(T.DynamicDrawUsage)
    tilt.setUsage(T.DynamicDrawUsage)
    g.setAttribute('spot', spot)
    g.setAttribute('tilt', tilt)
    g.instanceCount = count
    const mesh = new T.Mesh(g, moving)
    mesh.frustumCulled = false
    scene.add(mesh)
    shadows.add(mesh, movingDepth, 2)
    return { mesh, spot, tilt }
  }
  const slots = Math.floor(lift.total / SPACING) * 2,
    { spot } = fleet(b, slots)
  const riders = planRiders(places, plan.jumps, world),
    shirts = [hex(0xd8432a), hex(0x2c6fb5), hex(0xe0b021), hex(0x2f8f5a)]
  const bikes = shirts.map((c, k) => {
    const mine = riders.filter((_, i) => i % shirts.length === k)
    return { mine, ...fleet(rider(c), mine.length) }
  })
  // Ropes are drawn at least a pixel wide and lose opacity instead of width,
  // so they neither vanish nor crawl.
  const rp = [],
    rq = [],
    re = [],
    ri = [],
    o = {}
  for (const side of [-GAUGE, GAUGE])
    for (const p of lift.pieces) {
      const L = Math.hypot(p.d, p.b.y - p.a.y),
        m = 18
      for (let i = 0; i < m; i++) {
        const a = { ...lift.at(p.from + (i / m) * L + 1e-3, side, o) },
          c = { ...lift.at(p.from + ((i + 1) / m) * L - 1e-3, side, o) },
          k = rp.length / 3
        for (const [u, w, e] of [[a, c, -1], [a, c, 1], [c, a, 1], [c, a, -1]]) {
          rp.push(u.x, u.y, u.z)
          rq.push(w.x, w.y, w.z)
          re.push(e)
        }
        ri.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
      }
    }
  const rg = new T.BufferGeometry()
  rg.setAttribute('position', new T.Float32BufferAttribute(rp, 3))
  rg.setAttribute('other', new T.Float32BufferAttribute(rq, 3))
  rg.setAttribute('edge', new T.Float32BufferAttribute(re, 1))
  rg.setIndex(ri)
  const size = { value: new T.Vector2(1, 1) }
  const ropes = new T.Mesh(
    rg,
    new T.ShaderMaterial({
      uniforms: { ...air, size },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `attribute vec3 other;attribute float edge;uniform vec2 size;varying vec3 P;varying float solid,across;
        void main(){P=position;vec4 a=projectionMatrix*viewMatrix*vec4(position,1.),b=projectionMatrix*viewMatrix*vec4(other,1.);
        vec2 d=normalize((b.xy/max(b.w,.01)-a.xy/max(a.w,.01))*size+1e-5);
        float px=.052*projectionMatrix[1][1]*size.y*.5/max(a.w,.05),w=max(px,1.1);solid=min(1.,px/1.1);across=edge;
        a.xy+=vec2(-d.y,d.x)*edge*(w+.6)/size*a.w;gl_Position=a;}`,
      fragmentShader: `varying vec3 P;varying float solid,across;${airGLSL}
        void main(){vec3 s=siteLight(P.xz);vec3 c=vec3(.075,.078,.08)*(sunColor*.42*cloudShade(P)+skyColor*.7);
        gl_FragColor=vec4(haze(c,P,cameraPosition),solid*(1.-smoothstep(.55,1.,abs(across))));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }),
  )
  ropes.frustumCulled = false
  ropes.renderOrder = 6
  scene.add(ropes)
  const cabinAt = Array.from({ length: slots }, () => ({}))
  function move(time) {
    const half = slots / 2
    for (let i = 0; i < slots; i++) {
      const up = i < half,
        s = (((i % half) * SPACING + time * SPEED) % (half * SPACING)) + 4
      lift.at(up ? s : lift.total - s, up ? -GAUGE : GAUGE, cabinAt[i])
      spot.setXYZW(i, cabinAt[i].x, cabinAt[i].y, cabinAt[i].z, cabinAt[i].yaw)
    }
    spot.needsUpdate = true
    for (const { mine, spot, tilt } of bikes) {
      mine.forEach((r, i) => {
        const p = r.at(time)
        spot.setXYZW(i, p.x, p.y, p.z, p.yaw)
        tilt.setXY(i, p.pitch, p.lean)
      })
      spot.needsUpdate = tilt.needsUpdate = true
    }
  }
  move(0)
  // Where the lift lets people off, one stop further up.
  const halls = lift.up.filter((t) => t.station),
    beside = (t) => {
      const p = lift.pieces[Math.min(lift.up.indexOf(t), lift.pieces.length - 1)]
      return { x: t.x + p.dz * 11, z: t.z - p.dx * 11, yaw: Math.PI - Math.atan2(p.dx, p.dz) }
    }
  const stops = halls.map((t, i) => ({
    x: t.x,
    z: t.z,
    level: t.ground,
    label: i ? 'ride up to ' + ['the ridge', 'the middle station'][i - 1] : 'climb to Storegg',
    to: i ? beside(halls[i - 1]) : { x: 0, z: 13, yaw: 0 },
  }))
  return {
    ...touch(plan, cabinAt),
    places,
    nearest: (x, z) => stops.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a)),
    stop: (x, z) => stops.find((s) => Math.hypot(s.x - x, s.z - z) < 17),
    move,
    update(camera, time) {
      const c = scene.userData.size
      if (c) size.value.copy(c)
      move(time)
      for (const m of parts) m.visible = m.geometry.boundingSphere.center.distanceTo(camera.position) < 4200 + m.geometry.boundingSphere.radius
    },
  }
}
// What a pilot can hit: walls, masts, cabins and the ropes themselves.
export function touch({ solids, towers, lift }, cabins = []) {
  const p = {}
  function collide(x, y, z) {
    for (const o of solids) {
      if (y > o.top || y < o.y) continue
      const dx = x - o.x,
        dz = z - o.z
      if (Math.abs(dx * o.cos - dz * o.sin) < o.w && Math.abs(dx * o.sin + dz * o.cos) < o.d) return true
    }
    for (const t of towers) if (y < t.top && y > t.y && (x - t.x) ** 2 + (z - t.z) ** 2 < t.r * t.r) return true
    for (const c of cabins) if (Math.abs(c.y - 2.4 - y) < 1.5 && (x - c.x) ** 2 + (z - c.z) ** 2 < 1.7) return true
    for (const q of lift.pieces) {
      const u = (x - q.a.x) * q.dx + (z - q.a.z) * q.dz
      if (u < 0 || u > q.d) continue
      const v = -(x - q.a.x) * q.dz + (z - q.a.z) * q.dx
      if (Math.abs(Math.abs(v) - GAUGE) > 0.45) continue
      const t = u / q.d,
        h = q.a.y + (q.b.y - q.a.y) * t - q.sag * 4 * t * (1 - t)
      if (Math.abs(y - h) < 0.4) return true
    }
    return false
  }
  return {
    p,
    collide,
    solid: (x, y, z) => solids.some((o) => y < o.top && y > o.y && Math.abs((x - o.x) * o.cos - (z - o.z) * o.sin) < o.w && Math.abs((x - o.x) * o.sin + (z - o.z) * o.cos) < o.d),
    floor(x, y, z) {
      let top = -1
      for (const o of solids) {
        const dx = x - o.x,
          dz = z - o.z
        if (o.top <= y && Math.abs(dx * o.cos - dz * o.sin) < o.w && Math.abs(dx * o.sin + dz * o.cos) < o.d) top = Math.max(top, o.top)
      }
      return top
    },
    getColliders(x, y, z, radius = 40) {
      const near = (o, r) => Math.hypot(o.x - x, o.z - z) < radius + r
      return [
        ...solids.filter((o) => near(o, 12)).map((o) => ({ x: o.x, y: (o.y + o.top) / 2, z: o.z, hx: o.w, hy: (o.top - o.y) / 2, hz: o.d, yaw: Math.atan2(o.sin, o.cos) })),
        ...towers.filter((t) => near(t, 2)).map((t) => ({ x: t.x, y: (t.y + t.top) / 2, z: t.z, r: 0.6, hy: (t.top - t.y) / 2, shape: 'cylinder' })),
      ]
    },
  }
}
