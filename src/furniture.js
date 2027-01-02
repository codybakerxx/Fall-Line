import { rng } from './world.js'
import { BOARDS, LOGS, RUBBLE, PLAIN, STEEL, PAINT, LAMP, CLOTH, MATTE, SIGN, hex, wood, steel, dark, stoneTone, white } from './build.js'

// Things to put in a house. Each is drawn at the origin of whatever frame it is
// given, standing on y = 0 with its back to -z, so it can be set against a wall
// and turned. Metres.
const { cos, sin, PI, max, min, abs, floor } = Math
const H = (...c) => c.map(hex)
export const brass = hex(0xb58a3c),
  copper = hex(0xa8593a),
  iron = hex(0x2b2d30),
  cream = hex(0xe9e1cf),
  leafy = H(0x2f5a2c, 0x3f7034, 0x55843a, 0x274a2b)

// A box with soft edges: cushions, mattresses, loaves.
export function soft(b, x, y, z, w, h, d, color, { r = 0.06, layer = CLOTH, puff = 0.0 } = {}) {
  r = min(r, h / 2, w / 2, d / 2)
  const ring = (inset, yy) => {
    const out = [],
      hw = w / 2 - inset,
      hd = d / 2 - inset,
      q = max(0.012, r * 1.4 - inset * 0.5)
    for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]])
      for (const t of [0, 0.5, 1]) {
        const a = (a0 + t) * (PI / 2)
        out.push([x + sx * (hw - q) + q * cos(a), yy, z + sz * (hd - q) + q * sin(a)])
      }
    return out.reverse()
  }
  const rows = [[r, 0], [r * 0.3, r * 0.3], [0, r], [-puff, h / 2], [0, h - r], [r * 0.3, h - r * 0.3], [r, h]]
  const rings = rows.map(([i, v]) => ring(i, y + v))
  b.loft(rings, () => [color, layer], { crease: 0.35, scale: 5 })
  b.face([...rings.at(-1)].reverse(), color, layer, 0.6)
}
const legs = (b, w, d, h, t, color) => {
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box((x * (w - t)) / 2, 0, (z * (d - t)) / 2, t, h, t, color, BOARDS, 0.8)
}

export function rug(b, w, d, colors, seed) {
  const r = rng(seed)
  const [a, c, e] = colors
  const kind = floor(r() * 4)
  if (kind === 0) {
    // Round, in rings.
    const n = 5,
      R = min(w, d) / 2
    for (let i = 0; i < n; i++) b.lathe(0, 0, 0, [[R * (1 - i / n), 0.006 + i * 0.0016], [0.001, 0.0065 + i * 0.0016]], [a, c, e, cream, c][i % 5], CLOTH, 28)
    return
  }
  b.box(0, 0, 0, w, 0.012, d, a, CLOTH, 0.7)
  if (kind === 1) for (let i = 0; i < 9; i++) b.box(0, 0.012, (i / 8 - 0.5) * (d - 0.16), w - 0.02, 0.002, 0.07 + 0.05 * (i % 3), [c, e, cream][i % 3], CLOTH, 0.7)
  else {
    for (const [k, col] of [[0.86, c], [0.76, a], [0.68, e], [0.6, a]]) b.box(0, 0.012 + (0.86 - k) * 0.02, 0, w * k, 0.002, d * k, col, CLOTH, 0.7)
    for (let i = -2; i <= 2; i++) {
      const s = 0.13,
        z = (i * d) / 7.5
      b.face([[-s, 0.022, z], [0, 0.022, z + s], [s, 0.022, z], [0, 0.022, z - s]], i % 2 ? cream : c, CLOTH, 0.7)
    }
  }
  for (const s of [-1, 1]) for (let x = -w / 2 + 0.03; x < w / 2; x += 0.05) b.box(x, 0.002, s * (d / 2 + 0.03), 0.012, 0.004, 0.07, cream, CLOTH, 1)
}
export function sofa(b, w, color, pillows) {
  soft(b, 0, 0.12, 0.02, w, 0.24, 0.86, color, { r: 0.05 })
  for (const s of [-1, 1]) {
    soft(b, s * (w / 2 - 0.09), 0.12, 0.02, 0.19, 0.5, 0.88, color, { r: 0.08 })
    for (const z of [-0.3, 0.34]) b.tube([s * (w / 2 - 0.12), 0, z], [s * (w / 2 - 0.12), 0.13, z], 0.022, 0.03, wood[1], BOARDS, 8)
  }
  soft(b, 0, 0.3, -0.33, w - 0.1, 0.56, 0.22, color, { r: 0.09 })
  const n = max(1, Math.round((w - 0.4) / 0.7)),
    s = (w - 0.4) / n
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * s
    soft(b, x, 0.34, 0.08, s - 0.02, 0.16, 0.66, color, { r: 0.05, puff: 0.012 })
    soft(b, x, 0.47, -0.17, s - 0.03, 0.4, 0.16, color, { r: 0.07, puff: 0.02 })
  }
  pillows.forEach((c, i) => soft(b, (i % 2 ? 1 : -1) * (w / 2 - 0.38 - (i > 1 ? 0.2 : 0)), 0.5, 0.0, 0.4, 0.38, 0.14, c, { r: 0.06, puff: 0.03 }))
  // A blanket thrown over one arm.
  const t = pillows[1] ?? cream
  b.box(w / 2 - 0.09, 0.62, 0.06, 0.24, 0.015, 0.5, t, CLOTH, 0.5)
  b.box(w / 2 + 0.012, 0.28, 0.06, 0.015, 0.35, 0.5, t, CLOTH, 0.5)
}
export const armchair = (b, color, pillow) => sofa(b, 0.92, color, [pillow])
export function stool(b, color, h = 0.44) {
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 2 * PI
    b.tube([0.17 * cos(a), 0, 0.17 * sin(a)], [0.1 * cos(a), h, 0.1 * sin(a)], 0.018, 0.022, wood[3], BOARDS, 7)
  }
  b.lathe(0, h, 0, [[0.17, 0], [0.18, 0.02], [0.17, 0.045], [0, 0.05]], color, BOARDS, 18)
}
export function rocker(b, tone, seat) {
  for (const s of [-1, 1]) {
    const x = s * 0.27
    b.pipe([-0.5, -0.25, 0, 0.25, 0.48].map((z) => [x, 0.03 + z * z * 0.32, z]), 0.02, tone, BOARDS, 6)
    b.tube([x, 0.05, 0.22], [x, 0.62, 0.24], 0.02, 0.018, tone, BOARDS, 7)
    b.tube([x, 0.06, -0.2], [x, 1.12, -0.42], 0.02, 0.018, tone, BOARDS, 7)
    b.box(x, 0.62, 0.02, 0.06, 0.03, 0.56, tone, BOARDS, 0.8)
  }
  soft(b, 0, 0.4, 0.02, 0.52, 0.07, 0.48, seat, { r: 0.03 })
  for (let i = -3; i <= 3; i++) b.tube([i * 0.07, 0.44, -0.24], [i * 0.07, 1.04, -0.38], 0.01, 0.01, tone, BOARDS, 5)
  b.box(0, 1.02, -0.4, 0.56, 0.12, 0.035, tone, BOARDS, 0.8)
  soft(b, 0, 0.5, -0.24, 0.4, 0.42, 0.09, seat, { r: 0.04 })
}
export function chair(b, tone, seat) {
  legs(b, 0.42, 0.42, 0.44, 0.04, tone)
  b.box(0, 0.43, 0, 0.44, 0.035, 0.44, tone, BOARDS, 0.7)
  if (seat) soft(b, 0, 0.46, 0.01, 0.38, 0.04, 0.38, seat, { r: 0.018 })
  for (const x of [-0.19, 0.19]) b.box(x, 0.44, -0.2, 0.04, 0.52, 0.035, tone, BOARDS, 0.7)
  for (const y of [0.62, 0.76, 0.88]) b.box(0, y, -0.2, 0.36, 0.06, 0.02, tone, BOARDS, 0.7)
}
export function table(b, w, d, tone, round = false) {
  if (round) {
    b.lathe(0, 0.7, 0, [[0, 0], [w / 2 - 0.02, 0], [w / 2, 0.02], [w / 2 - 0.01, 0.045], [0, 0.046]], tone, BOARDS, 28)
    b.lathe(0, 0, 0, [[0.28, 0], [0.26, 0.05], [0.07, 0.12], [0.05, 0.4], [0.08, 0.66], [0.16, 0.7]], tone, BOARDS, 14)
    return
  }
  legs(b, w - 0.12, d - 0.12, 0.7, 0.075, tone)
  b.box(0, 0.6, 0, w - 0.2, 0.1, d - 0.2, tone, BOARDS, 0.9)
  b.box(0, 0.7, 0, w, 0.045, d, tone, BOARDS, 1.1)
}
export const mug = (b, x, y, z, c = white) => {
  b.lathe(x, y, z, [[0.032, 0], [0.038, 0.01], [0.04, 0.085], [0.034, 0.085], [0.03, 0.02], [0, 0.02]], c, PAINT, 12)
  b.lathe(x, y + 0.066, z, [[0.033, 0], [0, 0.0005]], hex(0x2a1509), PAINT, 10)
  b.pipe([[x + 0.038, y + 0.07, z], [x + 0.065, y + 0.058, z], [x + 0.062, y + 0.03, z], [x + 0.036, y + 0.02, z]], 0.006, c, PAINT, 5)
}
export const plate = (b, x, y, z, c = white, r = 0.12) => b.lathe(x, y, z, [[r * 0.55, 0], [r * 0.95, 0.012], [r, 0.02], [r * 0.6, 0.008], [0, 0.007]], c, PAINT, 18)
export const jar = (b, x, y, z, c, h = 0.14) => {
  b.lathe(x, y, z, [[0.045, 0], [0.05, 0.012], [0.05, h * 0.8], [0.036, h * 0.92], [0.036, h]], c, PAINT, 12)
  b.lathe(x, y + h, z, [[0.042, 0], [0.042, 0.022], [0, 0.026]], brass, PAINT, 12)
}
export const bottle = (b, x, y, z, c) => b.lathe(x, y, z, [[0.036, 0], [0.038, 0.01], [0.038, 0.17], [0.014, 0.24], [0.013, 0.3], [0, 0.302]], c, PAINT, 10)
export function candle(b, x, y, z, h = 0.12) {
  b.lathe(x, y, z, [[0.05, 0], [0.055, 0.012], [0.03, 0.02], [0.024, 0.024]], brass, PAINT, 12)
  b.lathe(x, y + 0.02, z, [[0.02, 0], [0.02, h], [0, h + 0.004]], cream, MATTE, 10)
  b.ball(x, y + h + 0.05, z, 0.009, 0.026, 0.009, [1, 0.62, 0.2], LAMP, 7)
}
export function pot(b, x, y, z, seed, size = 1, tone = null) {
  // Consecutive seeds give nearly identical first draws. Mix the seed before choosing a species.
  const mixed = Math.imul(seed ^ (seed >>> 16), 0x7feb352d),
    r = rng(mixed ^ (mixed >>> 16)),
    kind = size > 1.6 ? 1 : floor(r() * 4),
    c = tone ?? H(0xa85a38, 0xd9d2c0, 0x3f5a66, 0x8a8f86)[floor(r() * 4)]
  const s = size
  b.lathe(x, y, z, [[0.09 * s, 0], [0.13 * s, 0.17 * s], [0.145 * s, 0.17 * s], [0.145 * s, 0.21 * s], [0.12 * s, 0.21 * s], [0.12 * s, 0.18 * s], [0, 0.18 * s]], (row) => (row === 5 ? [hex(0x2c2016), PLAIN] : [c, MATTE]), 14)
  const green = leafy[floor(r() * 4)],
    y0 = y + 0.18 * s,
    turn = r() * 2 * PI,
    vigor = 0.8 + 0.32 * r()
  const blade = (a, len, up, wide) => {
    const dx = cos(a + turn),
      dz = sin(a + turn),
      px = -dz,
      pz = dx
    const p = (t, w) => [x + dx * len * t + px * w, y0 + up * vigor * sin(t * 1.9), z + dz * len * t + pz * w]
    for (let i = 0; i < 3; i++) {
      const t0 = i / 3,
        t1 = (i + 1) / 3,
        w0 = wide * sin(PI * (0.1 + 0.85 * t0)),
        w1 = i === 2 ? 0.002 : wide * sin(PI * (0.1 + 0.85 * t1))
      const q = [p(t0, -w0), p(t0, w0), p(t1, w1), p(t1, -w1)]
      b.face(q, green, CLOTH, 0.4)
      b.face([...q].reverse(), green, CLOTH, 0.4)
    }
  }
  if (kind === 0) for (let i = 0; i < 16; i++) blade(i * 2.4, (0.2 + 0.18 * r()) * s, (0.24 + 0.3 * r()) * s, 0.035 * s)
  else if (kind === 1) {
    // Each rosette grows at a branch fork. Keep the leaf roots on the
    // stem even on the big floor plants seen at eye level.
    b.tube([x, y0, z], [x, y0 + 0.62 * s, z], 0.014 * s, 0.006 * s, wood[2], BOARDS, 6)
    for (let j = 0; j < 7; j++) {
      const a = j * 2.4 + turn, reach = j === 6 ? 0 : (0.11 + 0.05 * r()) * s
      const cx = x + reach * cos(a), cz = z + reach * sin(a), cy = y0 + (0.29 + 0.055 * j) * s
      if (reach) b.tube([x, cy - 0.16 * s, z], [cx, cy, cz], 0.007 * s, 0.004 * s, wood[2], BOARDS, 4)
      for (let i = 0; i < 5; i++) {
        const angle = a + i * 2 * PI / 5 + r() * 0.32,
          dx = cos(angle), dz = sin(angle), l = (0.09 + 0.07 * r()) * s, w = l * 0.26,
          lift = (r() - 0.54) * l, mid = cy + 0.26 * l + 0.38 * lift
        const f = [[cx, cy, cz], [cx + dx * l * 0.46 - dz * w, mid, cz + dz * l * 0.46 + dx * w],
          [cx + dx * l, cy + lift, cz + dz * l], [cx + dx * l * 0.46 + dz * w, mid, cz + dz * l * 0.46 - dx * w]]
        const c = leafy[(i + j) % 4]
        b.face(f, c, CLOTH, 0.4)
        b.face([...f].reverse(), c, CLOTH, 0.4)
      }
    }
  } else if (kind === 2) for (let i = 0; i < 9; i++) blade(i * 0.72, (0.05 + 0.05 * r()) * s, (0.4 + 0.3 * r()) * s, 0.028 * s)
  else {
    const bloom = H(0xd8332a, 0xf3c33a, 0xf2efe8, 0xd86aa0)[floor(r() * 4)]
    for (let i = 0; i < 10; i++) blade(i * 2.4, 0.17 * s, 0.13 * s, 0.03 * s)
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + turn,
        q = [x + 0.105 * s * cos(a), y0 + (0.22 + 0.16 * r()) * s * vigor, z + 0.105 * s * sin(a)]
      b.tube([x, y0, z], q, 0.005 * s, 0.004 * s, green, PLAIN, 5)
      // A yellow disc and cupped petals tilted outward from the pot.
      const point = (u, d) => [q[0] + s*d*cos(u), q[1] + s*d*(0.32 - 0.68*cos(u-a)), q[2] + s*d*sin(u)]
      for (let k = 0; k < 6; k++) {
        const angle = a + k * PI / 3
        const petal = [q, point(angle+0.52,0.027), point(angle+0.22,0.046), point(angle-0.22,0.046), point(angle-0.52,0.027)]
        b.face(petal, bloom, CLOTH, 0.4)
        b.face(petal.reverse(), bloom, CLOTH, 0.4)
      }
      b.ball(q[0], q[1]+0.005*s, q[2], 0.013*s, 0.014*s, 0.013*s, hex(0xf0a234), MATTE, 5)
    }
  }
}
export function books(b, w, y, z, seed, h = 0.26, d = 0.17) {
  // A row of spines between -w/2 and w/2.
  const r = rng(seed),
    inks = H(0x7a2a20, 0x2f5140, 0x2b4a66, 0xb07a2a, 0x4a3a52, 0xc8b88a, 0x1f2a33, 0x8a4a34, 0x5d6b52, 0xd8cdb4)
  let x = -w / 2
  while (x < w / 2 - 0.02) {
    if (r() < 0.06) {
      x += 0.07
      continue
    }
    const t = min(w / 2 - x, 0.018 + r() * 0.034),
      k = h * (0.68 + 0.3 * r())
    const c = inks[floor(r() * inks.length)]
    b.box(x + t / 2, y, z, t - 0.002, k, d * (0.8 + 0.2 * r()), c, MATTE, 1)
    if (r() < 0.5) b.box(x + t / 2, y + k * 0.7, z + d * 0.46, t - 0.004, 0.012, 0.01, brass, PAINT)
    x += t
  }
}
export function shelf(b, w, h, rows, tone, fill, seed) {
  const d = 0.26
  for (const s of [-1, 1]) b.box((s * (w - 0.03)) / 2, 0, 0, 0.03, h, d, tone, BOARDS, 1)
  b.box(0, 0, -d / 2 + 0.008, w, h, 0.014, tone, BOARDS, 1.4)
  for (let i = 0; i <= rows; i++) b.box(0, (i * (h - 0.03)) / rows + (i ? 0 : 0.06), 0, w, 0.028, d, tone, BOARDS, 1.2)
  for (let i = 0; i < rows; i++) fill?.(b, i, (i * (h - 0.03)) / rows + (i ? 0.03 : 0.09), w - 0.08, seed + i * 31)
}
export function frame(b, x, y, z, w, h, seed) {
  // A small painting: sky, a ridge or two, water or field.
  const r = rng(seed),
    edge = [brass, wood[1], white, wood[4], iron][floor(r() * 5)]
  b.box(x, y, z + 0.012, w + 0.08, h + 0.08, 0.024, edge, PAINT)
  const k = floor(r() * 4),
    sky = H(0x9fc0d4, 0xe8b98a, 0x7f95ac, 0xd9d3c0)[k],
    zz = z + 0.026
  const quad = (pts, c, o) => b.face(pts.map(([u, v]) => [x + (u - 0.5) * w, y + 0.04 + v * h, zz + o]), c, MATTE, 1)
  quad([[0, 0], [1, 0], [1, 1], [0, 1]], sky, 0)
  for (let i = 0; i < 2; i++) {
    const c = [H(0x6d8296, 0x8a5a4a, 0x4a5a70, 0x9a9484), H(0x3f5a44, 0x5a3a34, 0x2f3f52, 0x6a7a5a)][i][k],
      top = 0.72 - i * 0.28
    let last = top * (0.8 + 0.3 * r())
    for (let q = 0; q < 6; q++) {
      const next = top * (0.72 + 0.42 * r())
      quad([[q / 6, 0], [(q + 1) / 6, 0], [(q + 1) / 6, next], [q / 6, last]], c, 0.001 + i * 0.001)
      last = next
    }
  }
  if (r() < 0.6) quad([[0, 0], [1, 0], [1, 0.16], [0, 0.18]], H(0x5a86a0, 0xc97a4a, 0x38506a, 0xb7b08c)[k], 0.003)
  if (r() < 0.5) b.lathe(x + (r() - 0.5) * w * 0.5, y + 0.04 + h * 0.8, zz + 0.002, [[0.001, 0], [0.0011, 0.0001]], white, MATTE, 6)
}
export function curtains(b, w, h, color, open = 0.2) {
  // Two gathered panels and a rod, hanging in front of a window whose foot is
  // at y = 0 and whose wall is at z = 0.
  b.tube([-w / 2 - 0.22, h + 0.12, 0.09], [w / 2 + 0.22, h + 0.12, 0.09], 0.012, 0.012, brass, PAINT, 8)
  for (const s of [-1, 1]) b.box(s * (w / 2 + 0.23), h + 0.1, 0.09, 0.03, 0.04, 0.04, brass, PAINT)
  const n = 9
  for (const s of [-1, 1]) {
    const wide = w * open + 0.14,
      rows = [h + 0.11, h * 0.62, h * 0.4, h * 0.2, -0.12],
      pinch = [1, 0.86, 0.55, 0.72, 0.8]
    const rings = rows.map((y, j) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const u = i / n
        return [s * (w / 2 + 0.16 - u * wide * pinch[j]), y, 0.085 + 0.028 * sin(u * 21 + j * 0.4) * (j ? 1 : 0.6)]
      }),
    )
    const cloth = s > 0 ? rings : rings.map((q) => [...q].reverse())
    b.loft([...cloth].reverse(), () => [color, CLOTH], { closed: false, crease: 0.2, scale: 4 })
    b.loft(cloth, () => [color, CLOTH], { closed: false, crease: 0.2, scale: 4 })
    b.box(s * (w / 2 + 0.06), h * 0.39, 0.09, 0.2, 0.035, 0.075, brass, CLOTH, 0.4)
  }
}
export function lampStand(b, shade) {
  b.lathe(0, 0, 0, [[0.14, 0], [0.14, 0.02], [0.03, 0.04], [0.014, 0.08]], iron, PAINT, 16)
  b.tube([0, 0.06, 0], [0, 1.42, 0], 0.012, 0.012, iron, PAINT, 8)
  b.lathe(0, 1.32, 0, [[0.21, 0], [0.13, 0.28]], shade, LAMP, 20)
  b.lathe(0, 1.6, 0, [[0.13, 0], [0.128, 0.001]], shade, LAMP, 20)
}
export function lampTable(b, x, y, z, shade, foot = cream) {
  b.lathe(x, y, z, [[0.06, 0], [0.075, 0.03], [0.085, 0.09], [0.05, 0.16], [0.02, 0.19], [0.015, 0.23]], foot, PAINT, 14)
  b.lathe(x, y + 0.2, z, [[0.14, 0], [0.09, 0.17]], shade, LAMP, 18)
}
export function pendant(b, x, y, z, drop, shade) {
  b.tube([x, y, z], [x, y - drop, z], 0.006, 0.006, iron, PLAIN, 5)
  b.lathe(x, y - drop - 0.2, z, [[0.2, 0], [0.19, 0.05], [0.1, 0.16], [0.03, 0.2], [0, 0.2]], iron, PAINT, 18)
  b.lathe(x, y - drop - 0.19, z, [[0.0, 0], [0.18, 0.004]], shade, LAMP, 18)
  b.ball(x, y - drop - 0.17, z, 0.04, 0.05, 0.04, shade, LAMP, 8)
}
export function basket(b, r, h, fill) {
  for (let i = 0; i < 5; i++) b.lathe(0, (i * h) / 5, 0, [[r * (0.82 + i * 0.04), 0], [r * (0.88 + i * 0.04), h / 10], [r * (0.84 + i * 0.04), h / 5]], i % 2 ? hex(0x9a7446) : hex(0x82603a), CLOTH, 16)
  b.lathe(0, 0.01, 0, [[0, 0], [r * 0.8, 0.001]], hex(0x5a4028), CLOTH, 12)
  fill?.(b)
}
export function logs(b, n, seed) {
  const r = rng(seed)
  for (let i = 0; i < n; i++) b.tube([-0.16 + r() * 0.02, 0.1 + floor(i / 3) * 0.09, (i % 3 - 1) * 0.1], [0.17, 0.1 + floor(i / 3) * 0.09 + r() * 0.03, (i % 3 - 1) * 0.1], 0.045, 0.045, wood[i % 5], BOARDS, 7)
}
export function cat(b, color, seed) {
  // Asleep, nose under its tail.
  const dots = seed % 2 ? white : color
  b.ball(0, 0.075, 0, 0.2, 0.085, 0.145, color, CLOTH, 14)
  b.ball(-0.1, 0.09, 0.03, 0.12, 0.075, 0.11, color, CLOTH, 12)
  b.ball(0.13, 0.085, 0.07, 0.066, 0.056, 0.06, color, CLOTH, 12)
  b.ball(0.165, 0.07, 0.1, 0.028, 0.022, 0.026, dots, CLOTH, 8)
  for (const s of [0, 1]) b.lathe(0.105 + s * 0.055, 0.125, 0.045 + s * 0.035, [[0.022, 0], [0.002, 0.045]], color, CLOTH, 5)
  b.pipe([[-0.18, 0.05, 0.02], [-0.16, 0.05, 0.13], [-0.04, 0.045, 0.175], [0.09, 0.04, 0.155]], 0.026, color, CLOTH, 8)
}
export function fireplace(b, high, seed, tone) {
  // Hearth, open firebox, breast up to the ceiling and a timber mantel.
  const r = rng(seed),
    brick = r() < 0.4,
    look = brick ? [hex(0x8f4a36), RUBBLE, 1.1] : [stoneTone, RUBBLE, 1.5]
  b.box(0, 0, 0.42, 2.0, 0.1, 0.95, hex(0x6d6a66), MATTE, 1)
  for (const s of [-1, 1]) b.box(s * 0.66, 0.1, 0.05, 0.4, 0.95, 0.66, ...look)
  b.box(0, 1.05, 0.05, 1.72, 0.3, 0.66, ...look)
  b.box(0, 1.35, 0.0, 1.5, 0.12, 0.58, ...look)
  b.box(0, 1.47, -0.06, 1.2, high - 1.47, 0.46, ...look)
  // Sooty inside.
  const soot = hex(0x17130f)
  b.face([[-0.46, 0.1, -0.26], [0.46, 0.1, -0.26], [0.46, 1.05, -0.26], [-0.46, 1.05, -0.26]], soot, RUBBLE, 1)
  b.face([[-0.46, 0.1, 0.38], [-0.46, 0.1, -0.26], [-0.46, 1.05, -0.26], [-0.46, 1.05, 0.38]], soot, RUBBLE, 1)
  b.face([[0.46, 0.1, -0.26], [0.46, 0.1, 0.38], [0.46, 1.05, 0.38], [0.46, 1.05, -0.26]], soot, RUBBLE, 1)
  b.box(0, 1.27, 0.22, 2.0, 0.09, 0.42, tone, BOARDS, 0.9)
  for (const s of [-1, 1]) b.box(s * 0.7, 1.1, 0.4, 0.12, 0.17, 0.1, tone, BOARDS, 0.9)
  // Logs on iron dogs, embers, tools and a kettle hook.
  for (const s of [-1, 1]) {
    b.tube([s * 0.24, 0.1, 0.2], [s * 0.24, 0.32, 0.22], 0.012, 0.012, iron, STEEL, 6)
    b.tube([s * 0.24, 0.17, 0.2], [s * 0.24, 0.17, -0.16], 0.012, 0.012, iron, STEEL, 6)
  }
  for (const [y, z, a] of [[0.23, 0.08, 0.03], [0.23, -0.06, -0.04], [0.33, 0.02, 0.07]]) b.tube([-0.33, y - a, z], [0.33, y + a, z + a], 0.055, 0.05, hex(0x2c1c12), BOARDS, 8)
  for (let i = 0; i < 16; i++) b.ball((r() - 0.5) * 0.6, 0.13 + r() * 0.03, (r() - 0.5) * 0.28, 0.035, 0.022, 0.03, [1, 0.2 + 0.2 * r(), 0.03], LAMP, 5)
  b.tube([0.98, 0.1, 0.35], [0.98, 0.8, 0.35], 0.01, 0.01, iron, STEEL, 6)
  for (const [x, l] of [[0.94, 0.6], [1.02, 0.55]]) b.tube([x, 0.76, 0.35], [x, 0.76 - l, 0.37], 0.008, 0.008, iron, STEEL, 5)
  return { mantel: 1.36 }
}
export function bed(b, w, tone, quilt, seed) {
  const L = 2.02
  for (const [z, h] of [[-L / 2, 1.0], [L / 2, 0.62]]) {
    b.box(0, 0.05, z, w + 0.08, h, 0.05, tone, BOARDS, 1.2)
    b.box(0, h + 0.04, z, w + 0.14, 0.05, 0.08, tone, BOARDS, 1)
    for (const s of [-1, 1]) b.lathe((s * (w + 0.08)) / 2, 0, z, [[0.035, 0], [0.035, h + 0.08], [0.05, h + 0.12], [0.03, h + 0.18], [0, h + 0.19]], tone, BOARDS, 10)
  }
  for (const s of [-1, 1]) b.box((s * w) / 2, 0.22, 0, 0.04, 0.16, L, tone, BOARDS, 1.2)
  soft(b, 0, 0.26, 0, w - 0.03, 0.24, L - 0.06, cream, { r: 0.06 })
  const n = w > 1.2 ? 2 : 1
  for (let i = 0; i < n; i++) soft(b, (i - (n - 1) / 2) * 0.68, 0.49, -L / 2 + 0.3, 0.6, 0.13, 0.4, white, { r: 0.05, puff: 0.02 })
  // Patchwork, folded back at the top.
  const r = rng(seed),
    a = Math.round(w / 0.22),
    z0 = -L / 2 + 0.62,
    z1 = L / 2 - 0.05,
    m = 6
  soft(b, 0, 0.44, (z0 + z1) / 2, w + 0.06, 0.1, z1 - z0, quilt[0], { r: 0.045 })
  for (let i = 0; i < a; i++)
    for (let j = 0; j < m; j++) {
      const x0 = -w / 2 + 0.05 + ((w - 0.1) * i) / a,
        x1 = -w / 2 + 0.05 + ((w - 0.1) * (i + 1)) / a - 0.008,
        q0 = z0 + 0.05 + ((z1 - z0 - 0.1) * j) / m,
        q1 = z0 + 0.05 + ((z1 - z0 - 0.1) * (j + 1)) / m - 0.008
      b.face([[x0, 0.5445, q1], [x1, 0.5445, q1], [x1, 0.5445, q0], [x0, 0.5445, q0]], quilt[floor(r() * quilt.length)], CLOTH, 0.4)
    }
  soft(b, 0, 0.5, z0 + 0.05, w + 0.07, 0.07, 0.2, white, { r: 0.03 })
}
export function nightstand(b, tone, seed) {
  b.box(0, 0.12, 0, 0.42, 0.4, 0.36, tone, BOARDS, 0.8)
  legs(b, 0.42, 0.36, 0.12, 0.04, tone)
  b.box(0, 0.3, 0.182, 0.36, 0.16, 0.012, tone, BOARDS, 0.6)
  b.ball(0, 0.38, 0.196, 0.014, 0.014, 0.014, brass, PAINT, 7)
  books(b, 0.16, 0.13, 0.02, seed, 0.15, 0.12)
}
export function wardrobe(b, tone, trim) {
  b.box(0, 0, 0, 1.25, 1.62, 0.55, tone, BOARDS, 1.3)
  b.box(0, 1.62, 0, 1.36, 0.07, 0.62, tone, BOARDS, 1)
  for (const s of [-1, 1]) {
    b.box(s * 0.31, 0.12, 0.28, 0.56, 1.42, 0.02, trim, PAINT)
    // Painted flowers in the old way.
    for (const y of [0.52, 1.05]) {
      for (let i = 0; i < 6; i++) b.ball(s * 0.31 + 0.055 * cos(i * 1.047), y + 0.055 * sin(i * 1.047), 0.292, 0.026, 0.026, 0.004, hex(0xc8432e), CLOTH, 6)
      b.ball(s * 0.31, y, 0.293, 0.02, 0.02, 0.005, hex(0xe8b33a), CLOTH, 6)
      for (const k of [-1, 1]) b.ball(s * 0.31 + k * 0.05, y - 0.12, 0.291, 0.045, 0.018, 0.003, leafy[1], CLOTH, 6)
    }
    b.ball(s * 0.06, 0.85, 0.3, 0.016, 0.016, 0.016, brass, PAINT, 8)
  }
}
export function chest(b, tone, w = 0.95) {
  b.box(0, 0.03, 0, w, 0.36, 0.46, tone, BOARDS, 1)
  b.loft([-1, -0.5, 0, 0.5, 1].map((k) => [[-w / 2 - 0.01, 0.39 + 0.12 * (1 - k * k), k * 0.24], [w / 2 + 0.01, 0.39 + 0.12 * (1 - k * k), k * 0.24]]).reverse(), () => [tone, BOARDS], { closed: false, crease: 0.4 })
  for (const s of [-1, 1]) b.face(s > 0 ? [[w / 2, 0.39, 0.24], [w / 2, 0.39, -0.24], [w / 2, 0.48, -0.12], [w / 2, 0.51, 0], [w / 2, 0.48, 0.12]] : [[-w / 2, 0.39, -0.24], [-w / 2, 0.39, 0.24], [-w / 2, 0.48, 0.12], [-w / 2, 0.51, 0], [-w / 2, 0.48, -0.12]], tone, BOARDS, 1)
  for (const x of [-w * 0.32, w * 0.32]) b.box(x, 0.03, 0.235, 0.05, 0.37, 0.012, iron, STEEL)
  b.box(0, 0.28, 0.24, 0.09, 0.13, 0.02, brass, PAINT)
}
export function desk(b, tone, seed) {
  table(b, 1.25, 0.6, tone)
  b.box(0.4, 0.4, 0, 0.36, 0.3, 0.5, tone, BOARDS, 0.8)
  for (const y of [0.44, 0.57]) b.ball(0.4, y + 0.04, 0.26, 0.012, 0.012, 0.012, brass, PAINT, 6)
  books(b, 0.3, 0.746, -0.18, seed, 0.22, 0.15)
  b.box(0.08, 0.746, 0.08, 0.3, 0.004, 0.21, cream, MATTE, 1)
  b.tube([0.02, 0.757, 0.12], [0.16, 0.757, 0.05], 0.004, 0.004, hex(0x2b4a66), PAINT, 6)
  jar(b, 0.52, 0.746, -0.15, hex(0x8a8f86), 0.1)
  for (let i = 0; i < 4; i++) b.tube([0.52, 0.8, -0.15], [0.5 + i * 0.016, 0.93, -0.16 + 0.01 * i], 0.004, 0.004, H(0xd8332a, 0xe8b33a, 0x2f5140, 0x2b4a66)[i], PAINT, 5)
}
export function kitchen(b, w, tone, top, seed) {
  // Units along a wall: stove at one end, sink under the window.
  const r = rng(seed),
    n = Math.round((w - 0.8) / 0.55),
    s = (w - 0.8) / n,
    x0 = -w / 2
  b.box(-0.4, 0, 0, w - 0.8, 0.08, 0.5, iron, PLAIN, 1)
  b.box(-0.4, 0.08, 0, w - 0.8, 0.78, 0.56, tone, PAINT)
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * s
    b.box(x, 0.13, 0.285, s - 0.04, 0.5, 0.02, tone, BOARDS, 0.8)
    b.box(x, 0.66, 0.285, s - 0.04, 0.16, 0.02, tone, BOARDS, 0.8)
    b.ball(x, 0.74, 0.305, 0.014, 0.014, 0.014, brass, PAINT, 7)
    b.ball(x + s * 0.3, 0.5, 0.305, 0.014, 0.014, 0.014, brass, PAINT, 7)
  }
  b.box(-0.4, 0.86, 0.015, w - 0.78, 0.045, 0.62, top, BOARDS, 1.1)
  // Sink and a swan-neck tap.
  const k = x0 + (w - 0.8) * 0.5
  b.box(k, 0.86, 0.03, 0.62, 0.062, 0.46, white, PAINT)
  b.box(k, 0.9, 0.03, 0.5, 0.024, 0.34, hex(0x9aa1a3), PAINT)
  b.pipe([[k, 0.9, -0.2], [k, 1.16, -0.2], [k, 1.21, -0.15], [k, 1.2, -0.08], [k, 1.13, -0.06]], 0.012, brass, PAINT, 8)
  for (const q of [-0.1, 0.1]) b.lathe(k + q, 0.92, -0.2, [[0.014, 0], [0.014, 0.05], [0.028, 0.055], [0.028, 0.07], [0, 0.072]], brass, PAINT, 8)
  // Cast-iron range with pots on it.
  const g = w / 2 - 0.4
  b.box(g, 0.1, 0, 0.74, 0.76, 0.6, iron, PAINT)
  b.box(g, 0.0, 0, 0.7, 0.1, 0.5, iron, PLAIN)
  b.box(g, 0.86, 0, 0.8, 0.05, 0.66, hex(0x3a3d40), PAINT)
  for (const [dx, y, ww, hh] of [[-0.18, 0.5, 0.3, 0.24], [0.18, 0.5, 0.3, 0.24], [0, 0.18, 0.64, 0.27]]) {
    b.box(g + dx, y, 0.305, ww, hh, 0.02, hex(0x35393c), PAINT)
    b.tube([g + dx - ww * 0.3, y + hh - 0.05, 0.335], [g + dx + ww * 0.3, y + hh - 0.05, 0.335], 0.008, 0.008, brass, PAINT, 6)
  }
  b.box(g - 0.18, 0.56, 0.318, 0.16, 0.06, 0.006, [1, 0.36, 0.08], LAMP)
  b.lathe(g - 0.17, 0.91, 0.04, [[0.12, 0], [0.13, 0.02], [0.13, 0.17], [0.135, 0.18], [0.05, 0.21], [0.014, 0.22], [0.02, 0.25], [0, 0.255]], [copper, hex(0xb03026), hex(0x2f5140)][floor(r() * 3)], PAINT, 18)
  b.lathe(g + 0.2, 0.91, -0.06, [[0.09, 0], [0.105, 0.03], [0.1, 0.11], [0.05, 0.16], [0.03, 0.17], [0, 0.18]], hex(0x2b4a66), PAINT, 14)
  b.pipe([[g + 0.29, 1.0, -0.06], [g + 0.36, 1.06, -0.06], [g + 0.38, 1.08, -0.06]], 0.014, hex(0x2b4a66), PAINT, 6)
  // Board, loaf, jars, mugs.
  b.box(x0 + 0.42, 0.905, 0.08, 0.42, 0.02, 0.27, wood[4], BOARDS, 0.7)
  soft(b, x0 + 0.38, 0.925, 0.08, 0.26, 0.1, 0.13, hex(0xa8703a), { r: 0.05, layer: PLAIN })
  for (let i = 0; i < 4; i++) jar(b, x0 + 0.2 + i * 0.13, 0.905, -0.2, H(0xd8c8a0, 0xa8432a, 0x7a8f4a, 0xe0d8c8)[i], 0.12 + 0.03 * (i % 2))
  for (let i = 0; i < 3; i++) mug(b, k + 0.44 + i * 0.1, 0.905, -0.18, H(0xf2efe8, 0x2f5140, 0xb03026)[(i + seed) % 3])
}
export function wallShelf(b, w, tone, seed) {
  // Plates standing up, cups on hooks, a few jars.
  for (const y of [0, 0.34]) b.box(0, y, 0.1, w, 0.03, 0.2, tone, BOARDS, 1)
  for (const s of [-1, 1]) b.box((s * (w - 0.04)) / 2, -0.12, 0.09, 0.03, 0.52, 0.17, tone, BOARDS, 1)
  const r = rng(seed),
    glaze = H(0xf2efe8, 0x3f6a8a, 0xd8cdb4, 0xb0563a)
  for (let x = -w / 2 + 0.16; x < w / 2 - 0.1; x += 0.2) {
    const c = glaze[floor(r() * 4)]
    b.lathe(x, 0.37, 0.1, [[0.05, 0], [0.075, 0.012], [0.078, 0.02], [0.05, 0.012], [0, 0.012]], c, PAINT, 12)
    b.lathe(x, 0.395, 0.1, [[0.05, 0], [0.074, 0.012], [0.077, 0.02], [0.05, 0.012], [0, 0.012]], c, PAINT, 12)
    if (r() < 0.6) jar(b, x, 0.03, 0.09, glaze[floor(r() * 4)], 0.1 + r() * 0.1)
    else bottle(b, x, 0.03, 0.09, H(0x2f5140, 0x6a3a1a, 0x3f5a66)[floor(r() * 3)])
    mug(b, x + 0.09, -0.115, 0.13, glaze[floor(r() * 4)])
  }
}
export function pans(b, w) {
  b.tube([-w / 2, 0, 0.07], [w / 2, 0, 0.07], 0.01, 0.01, iron, STEEL, 7)
  const n = Math.round(w / 0.24)
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + ((i + 0.5) * w) / n,
      q = 0.07 + 0.022 * (i % 3)
    b.tube([x, 0, 0.075], [x, -0.2, 0.075], 0.008, 0.01, iron, STEEL, 5)
    const y = -0.2 - q
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * 2 * PI,
        c = ((k + 1) / 14) * 2 * PI
      b.face([[x, y, 0.08], [x + q * cos(a), y + q * sin(a), 0.095], [x + q * cos(c), y + q * sin(c), 0.095]], copper, PAINT)
    }
  }
}
export function coats(b, n, seed) {
  const r = rng(seed)
  b.box(0, 1.62, 0.02, n * 0.2 + 0.2, 0.1, 0.03, wood[2], BOARDS, 1)
  b.box(0, 1.8, 0.1, n * 0.2 + 0.24, 0.025, 0.22, wood[2], BOARDS, 1)
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.22,
      c = H(0xb03026, 0x2b4a66, 0xd9a02a, 0x3f5a3a, 0x4a4038)[floor(r() * 5)],
      len = 0.62 + r() * 0.35
    b.tube([x, 1.66, 0.03], [x, 1.63, 0.1], 0.008, 0.008, brass, PAINT, 5)
    soft(b, x, 1.6 - len, 0.1, 0.24, len, 0.12, c, { r: 0.05 })
    for (const s of [-1, 1]) b.tube([x + s * 0.1, 1.55, 0.1], [x + s * 0.15, 1.02, 0.12], 0.05, 0.038, c, CLOTH, 7)
  }
  for (let i = 0; i < n; i++)
    for (const s of [-1, 1]) {
      const x = (i - (n - 1) / 2) * 0.27 + s * 0.055,
        c = H(0x3a2a1c, 0x2f5140, 0x1f2326)[i % 3]
      b.tube([x, 0.05, 0.09], [x, 0.27, 0.08], 0.045, 0.05, c, PAINT, 9)
      b.ball(x, 0.045, 0.16, 0.043, 0.045, 0.1, c, PAINT, 9)
    }
  b.ball(-0.12, 1.86, 0.1, 0.1, 0.07, 0.11, H(0xb03026, 0x2b4a66)[seed % 2], CLOTH, 10)
}
export function bear(b, c = hex(0x9a6a3a), s = 1) {
  b.ball(0, 0.12 * s, 0, 0.09 * s, 0.11 * s, 0.075 * s, c, CLOTH, 10)
  b.ball(0, 0.27 * s, 0.01, 0.072 * s, 0.068 * s, 0.066 * s, c, CLOTH, 10)
  b.ball(0, 0.255 * s, 0.065 * s, 0.032 * s, 0.026 * s, 0.026 * s, cream, CLOTH, 8)
  for (const k of [-1, 1]) {
    b.ball(k * 0.052 * s, 0.328 * s, 0, 0.026 * s, 0.026 * s, 0.014 * s, c, CLOTH, 8)
    b.ball(k * 0.1 * s, 0.15 * s, 0.04 * s, 0.034 * s, 0.034 * s, 0.06 * s, c, CLOTH, 8)
    b.ball(k * 0.06 * s, 0.035 * s, 0.09 * s, 0.038 * s, 0.036 * s, 0.075 * s, c, CLOTH, 8)
    b.ball(k * 0.024 * s, 0.285 * s, 0.07 * s, 0.008 * s, 0.008 * s, 0.006 * s, iron, PAINT, 6)
  }
}
export function clockFace(b, x, y, z, r, seed, rim = brass) {
  b.lathe(0, 0, 0, [[0.001, 0], [0.0011, 0.0001]], rim, PAINT, 3)
  const n = 28,
    ring = (k, o) => Array.from({ length: n }, (_, i) => [x + k * cos((i / n) * 2 * PI), y + k * sin((i / n) * 2 * PI), z + o])
  b.face(ring(r * 1.12, 0.02), rim, PAINT)
  b.face(ring(r, 0.024), cream, MATTE, 1)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 2 * PI
    b.tube([x + r * 0.8 * cos(a), y + r * 0.8 * sin(a), z + 0.026], [x + r * 0.92 * cos(a), y + r * 0.92 * sin(a), z + 0.026], r * 0.018, r * 0.018, iron, PAINT, 4)
  }
  const q = rng(seed),
    hour = q() * 6.28
  for (const [l, a, t] of [[0.5, hour, 0.03], [0.78, hour * 12, 0.02]]) b.tube([x, y, z + 0.03], [x + r * l * sin(a), y + r * l * cos(a), z + 0.03], r * t, r * t * 0.6, iron, PAINT, 5)
}

// --- What makes one house different from the next. Each trade or passion
// brings a big piece for the corner of the living room, something for the wall
// and something for upstairs.
export const passions = {
  climber: {
    size: [1.3, 0.6],
    piece(b, seed) {
      // A map table with a topo model of the mountain, ropes and boots.
      table(b, 1.3, 0.62, wood[1])
      const r = rng(seed)
      for (let i = 0; i < 9; i++)
        for (let j = 0; j < 5; j++) {
          const h = (x, z) => 0.02 + 0.2 * Math.exp(-((x - 4) ** 2 + (z - 1.5) ** 2) / 7) + 0.03 * sin(x * 2.1 + z)
          const p = (x, z) => [-0.36 + x * 0.08, 0.75 + h(x, z), -0.2 + z * 0.08]
          b.face([p(i, j + 1), p(i + 1, j + 1), p(i + 1, j), p(i, j)], h(i, j) > 0.14 ? white : h(i, j) > 0.07 ? stoneTone : leafy[2], MATTE, 1)
        }
      rope(b, 0.5, 0.75, 0.05, hex(0xd8432a))
      for (const s of [-1, 1]) b.ball(-0.52, 0.8, 0.02 + s * 0.08, 0.04, 0.04, 0.1, hex(0x3a2a1c), PAINT, 8)
      if (r() < 0.9) lampTable(b, -0.5, 0.745, -0.2, [1, 0.8, 0.5])
    },
    wall(b) {
      for (const s of [-1, 1]) {
        // Crossed ice axes.
        b.tube([s * 0.32, 0, 0.04], [-s * 0.26, 0.72, 0.05], 0.013, 0.013, wood[4], BOARDS, 7)
        b.pipe([[-s * 0.4, 0.62, 0.05], [-s * 0.27, 0.74, 0.05], [-s * 0.14, 0.77, 0.05]], 0.012, steel, STEEL, 6)
      }
      rope(b, 0.62, 0.2, 0.06, hex(0x2b6ea8), true)
      b.ball(-0.62, 0.42, 0.1, 0.12, 0.1, 0.13, hex(0xe8b33a), PAINT, 12)
    },
  },
  fisher: {
    size: [1.2, 0.5],
    piece(b) {
      // A model boat on a stand, floats and a crate of nets.
      table(b, 1.2, 0.5, wood[3])
      const y = 0.86,
        rib = [[-0.44, 0.02], [-0.3, 0.1], [0, 0.13], [0.28, 0.1], [0.46, 0.004]]
      b.loft(rib.map(([x, w]) => [[x, y + 0.1, -w], [x, y - 0.02, -w * 0.7], [x, y - 0.06, 0], [x, y - 0.02, w * 0.7], [x, y + 0.1, w]]), (r, i) => [i === 0 || i === 3 ? hex(0x2b4a66) : hex(0xa8332a), PAINT], { closed: false, crease: 0.3 })
      b.loft(rib.map(([x, w]) => [[x, y + 0.09, w * 0.96], [x, y + 0.09, -w * 0.96]]), () => [wood[4], BOARDS], { closed: false })
      b.box(-0.12, y + 0.1, 0, 0.18, 0.1, 0.12, white, PAINT)
      b.tube([0.06, y + 0.09, 0], [0.06, y + 0.52, 0], 0.007, 0.005, wood[4], BOARDS, 6)
      for (const [q, c] of [[-1, white], [1, hex(0xc8432e)]]) b.face(q < 0 ? [[0.05, y + 0.16, 0.002], [0.05, y + 0.5, 0.002], [-0.26, y + 0.18, 0.002]] : [[0.07, y + 0.13, 0.002], [0.4, y + 0.13, 0.002], [0.07, y + 0.48, 0.002]], c, CLOTH, 1)
      b.box(0, 0.745, 0, 0.3, 0.06, 0.1, wood[1], BOARDS, 0.8)
      for (const [x, c] of [[-0.35, 0xe8762a], [0.3, 0xb03026], [0.42, 0xe8e2d0]]) b.ball(x, 0.13, 0.05, 0.12, 0.13, 0.12, hex(c), PAINT, 12)
    },
    wall(b) {
      // Rods, a net and a mounted salmon.
      for (let i = 0; i < 3; i++) b.tube([-0.7, 0.66 + i * 0.09, 0.05], [0.72, 0.72 + i * 0.09, 0.05], 0.012, 0.004, wood[i], BOARDS, 6)
      b.box(0, 0.12, 0.012, 0.86, 0.34, 0.024, wood[1], BOARDS, 1)
      b.ball(0, 0.29, 0.06, 0.32, 0.085, 0.04, hex(0x9aa7ad), PAINT, 14)
      b.ball(0.04, 0.32, 0.066, 0.26, 0.05, 0.036, hex(0x51626d), PAINT, 12)
      for (const s of [-1, 1]) b.face([[-0.3, 0.29, 0.06], [-0.42, 0.29 + s * 0.09, 0.06], [-0.4, 0.29, 0.06]], hex(0x51626d), PAINT)
      b.ball(0.27, 0.31, 0.092, 0.012, 0.012, 0.006, iron, PAINT, 7)
    },
  },
  painter: {
    size: [1.3, 0.9],
    piece(b, seed) {
      easel(b, 0, 0, 0, seed)
      stool(b, H(0xd8432a, 0x3f6a8a, 0xe8b33a)[seed % 3])
      for (let i = 0; i < 3; i++) {
        b.box(-0.55 + i * 0.05, 0, -0.32 + i * 0.05, 0.5, 0.62 - i * 0.08, 0.025, white, PAINT)
      }
      for (let i = 0; i < 5; i++) b.lathe(0.45 + 0.09 * (i % 3), 0, -0.1 + 0.1 * floor(i / 3), [[0.035, 0], [0.035, 0.09], [0.03, 0.09], [0, 0.07]], H(0xd8332a, 0xf3c33a, 0x2b6ea8, 0x3f7a4c, 0xf2efe8)[i], PAINT, 10)
    },
    wall(b, seed) {
      for (let i = 0; i < 5; i++) frame(b, [-0.56, 0.0, 0.56, -0.3, 0.36][i], [0.42, 0.5, 0.38, 0.0, 0.02][i], 0, [0.36, 0.5, 0.34, 0.42, 0.4][i], [0.3, 0.34, 0.42, 0.28, 0.24][i], seed + i * 7)
    },
  },
  music: {
    size: [1.5, 0.7],
    piece(b) {
      // An upright piano with candle arms, open at a song.
      const c = hex(0x2a1a12)
      b.box(0, 0, -0.1, 1.46, 1.2, 0.36, c, PAINT)
      b.box(0, 1.2, -0.08, 1.52, 0.04, 0.42, c, PAINT)
      b.box(0, 0.62, 0.2, 1.46, 0.08, 0.3, c, PAINT)
      b.box(0, 0.7, 0.24, 1.26, 0.022, 0.17, cream, PAINT)
      for (let i = 0; i < 36; i++) if (![2, 6].includes(i % 7)) b.box(-0.61 + i * 0.035, 0.722, 0.2, 0.018, 0.014, 0.1, iron, PAINT)
      for (const s of [-1, 1]) {
        b.box(s * 0.69, 0, 0.26, 0.07, 0.62, 0.07, c, PAINT)
        candle(b, s * 0.52, 1.24, -0.06, 0.1)
      }
      b.box(0, 0.8, 0.09, 0.5, 0.32, 0.012, cream, MATTE, 1)
      for (let i = 0; i < 6; i++) b.box(0, 0.85 + i * 0.042, 0.097, 0.42, 0.004, 0.002, iron, PLAIN)
      soft(b, 0, 0.44, 0.72, 0.7, 0.09, 0.32, hex(0x7a2a20), { r: 0.03 })
      for (const x of [-0.3, 0.3]) for (const z of [0.6, 0.84]) b.tube([x, 0, z], [x, 0.45, z], 0.02, 0.022, c, PAINT, 7)
    },
    wall(b) {
      guitar(b, -0.35, 0, 0.06, hex(0xb8752f))
      guitar(b, 0.3, 0.05, 0.05, hex(0x7a2a1a), 0.72)
      for (const [x, y] of [[0.0, 0.62], [0.72, 0.5]]) b.lathe(x, y, 0.02, [[0.001, 0], [0.0011, 0.0001]], iron, PAINT, 3)
    },
  },
  baker: {
    size: [1.2, 0.55],
    piece(b) {
      // A cooling rack of loaves, buns and a cake under glass.
      for (const x of [-0.58, 0.58]) for (const z of [-0.2, 0.2]) b.box(x, 0, z, 0.04, 1.5, 0.04, wood[4], BOARDS, 1)
      for (let i = 0; i < 4; i++) {
        const y = 0.2 + i * 0.36
        b.box(0, y, 0, 1.2, 0.025, 0.46, wood[4], BOARDS, 1)
        for (let k = 0; k < 4; k++) {
          const x = -0.42 + k * 0.28
          if (i === 0) soft(b, x, y + 0.025, 0, 0.2, 0.26, 0.3, cream, { r: 0.06 })
          else if (i % 2) soft(b, x, y + 0.025, 0, 0.17, 0.11, 0.34, H(0xa8703a, 0xc08a4a, 0x7a4a24)[k % 3], { r: 0.05, layer: PLAIN })
          else for (const z of [-0.1, 0.08]) b.ball(x, y + 0.06, z, 0.075, 0.05, 0.075, hex(0xc48a48), PLAIN, 10)
        }
      }
      b.lathe(0, 1.53, 0, [[0.15, 0], [0.15, 0.1], [0, 0.102]], hex(0x6a3a24), PLAIN, 20)
      for (let i = 0; i < 8; i++) b.ball(0.11 * cos(i * 0.785), 1.645, 0.11 * sin(i * 0.785), 0.018, 0.018, 0.018, hex(0xc8232a), PAINT, 7)
    },
    wall(b) {
      pans(b, 1.4)
      for (let i = 0; i < 3; i++) b.tube([0.0 + i * 0.1 - 0.1, 0.18, 0.05], [0.02 + i * 0.1 - 0.1, 0.58, 0.05], 0.014, 0.014, wood[4], BOARDS, 7)
    },
  },
  books: {
    size: [1.7, 0.4],
    piece(b, seed) {
      shelf(b, 1.7, 2.1, 6, wood[1], (q, i, y, w, s) => books(q, w, y, 0.0, s, 0.29, 0.19), seed)
      // The ladder that goes with it, and a globe on the floor.
      for (const x of [0.46, 0.74]) b.tube([x, 0, 0.42], [x, 2.05, 0.15], 0.016, 0.016, wood[4], BOARDS, 6)
      for (let i = 1; i < 7; i++) b.tube([0.46, i * 0.29, 0.42 - i * 0.038], [0.74, i * 0.29, 0.42 - i * 0.038], 0.012, 0.012, wood[4], BOARDS, 6)
      globe(b, -0.62, 0, 0.38, 0.5)
    },
    wall(b, seed) {
      for (const y of [0, 0.42]) {
        b.box(0, y, 0.1, 1.4, 0.03, 0.2, wood[1], BOARDS, 1)
        books(b, 1.3, y + 0.03, 0.09, seed + y * 100, 0.26, 0.16)
      }
    },
  },
  weaver: {
    size: [1.4, 0.8],
    piece(b, seed) {
      // A loom with half a blanket on it, and yarn all about.
      const r = rng(seed)
      for (const x of [-0.62, 0.62]) for (const z of [-0.3, 0.3]) b.box(x, 0, z, 0.08, z < 0 ? 1.65 : 0.9, 0.08, wood[4], BOARDS, 1)
      for (const [y, z] of [[1.6, -0.3], [0.82, 0.3], [0.4, -0.3], [0.4, 0.3]]) b.box(0, y, z, 1.3, 0.07, 0.07, wood[4], BOARDS, 1)
      const dye = H(0xb03026, 0xe8b33a, 0x2b4a66, 0xe9e1cf, 0x3f7a4c)
      for (let i = 0; i < 9; i++) b.face([[-0.5, 0.88 + i * 0.045, 0.3 - i * 0.035], [0.5, 0.88 + i * 0.045, 0.3 - i * 0.035], [0.5, 0.925 + i * 0.045, 0.265 - i * 0.035], [-0.5, 0.925 + i * 0.045, 0.265 - i * 0.035]], dye[floor(r() * 5)], CLOTH, 0.4)
      for (let i = 0; i < 28; i++) b.tube([-0.5 + i * 0.037, 1.28, 0], [-0.5 + i * 0.037, 1.62, -0.28], 0.002, 0.002, cream, CLOTH, 3)
      for (let i = 0; i < 9; i++) b.ball(0.35 + (i % 3) * 0.16, 0.08 + floor(i / 6) * 0.13, 0.52 + floor((i % 6) / 3) * 0.15, 0.08, 0.08, 0.08, dye[i % 5], CLOTH, 9)
    },
    wall(b, seed) {
      const dye = H(0xb03026, 0xe8b33a, 0x2b4a66, 0xe9e1cf, 0x3f7a4c),
        r = rng(seed + 3)
      b.tube([-0.55, 0.86, 0.04], [0.55, 0.86, 0.04], 0.014, 0.014, wood[3], BOARDS, 7)
      for (let i = 0; i < 12; i++) b.box(0, 0.84 - (i + 1) * 0.07, 0.03, 1.0 - 0.0 * i, 0.07, 0.012, dye[floor(r() * 5)], CLOTH, 0.5)
      for (let i = -2; i <= 2; i++) b.face([[i * 0.2 - 0.07, 0.42, 0.038], [i * 0.2, 0.34, 0.038], [i * 0.2 + 0.07, 0.42, 0.038], [i * 0.2, 0.5, 0.038]], cream, CLOTH, 0.5)
    },
  },
  plants: {
    size: [1.4, 0.5],
    piece(b, seed) {
      for (let i = 0; i < 3; i++) {
        const z = 0.18 - i * 0.18,
          y = 0.24 + i * 0.3
        b.box(0, y, z, 1.4, 0.03, 0.24, wood[4], BOARDS, 1)
        for (const x of [-0.66, 0.66]) b.box(x, 0, z, 0.04, y, 0.04, wood[4], BOARDS, 1)
        const r = rng(seed + 827 * i)
        for (let k = 0; k < 5; k++) {
          const x = -0.55 + k * 0.275 + (r() - 0.5) * 0.051
          pot(b, x, y + 0.03, z + r()*0.042 - 0.021, seed + i * 9 + k, 0.47 + r()*0.24)
        }
      }
      pot(b, 0.95, 0, 0.1, seed + 50, 1.9)
      b.lathe(-0.9, 0, 0.12, [[0.09, 0], [0.11, 0.02], [0.1, 0.2], [0.07, 0.22]], hex(0x3f7a5c), PAINT, 14)
      b.pipe([[-0.82, 0.06, 0.12], [-0.66, 0.2, 0.12], [-0.6, 0.25, 0.12]], 0.013, hex(0x3f7a5c), PAINT, 6)
    },
    wall(b, seed) {
      // A continuous sill on two steel brackets stays legible at phone
      // resolution, even from the other end of the living room.
      b.box(0, 0.12, 0.147, 1.56, 0.044, 0.31, wood[3], BOARDS, 1)
      for (const x of [-0.54, 0.54]) {
        b.box(x, -0.12, 0.006, 0.038, 0.24, 0.026, iron, STEEL)
        b.box(x, 0.098, 0.137, 0.038, 0.022, 0.255, iron, STEEL)
        b.tube([x, -0.08, 0.014], [x, 0.11, 0.229], 0.012, 0.012, iron, STEEL, 6)
      }
      for (let i = 0; i < 4; i++) {
        const x = -0.555 + i * 0.37
        b.lathe(x, 0.164, 0.158, [[0.082, 0], [0.095, 0.014], [0, 0.014]], cream, MATTE, 12)
        pot(b, x, 0.178, 0.158, seed + i * 13, [0.53, 0.62, 0.48, 0.58][i])
      }
    },
  },
  skier: {
    size: [1.3, 0.5],
    piece(b) {
      // A waxing bench with a pair in the clamps, and more in the rack.
      table(b, 1.3, 0.5, wood[2])
      ski(b, 0, 0.82, 0.05, 0, hex(0xd8432a), 1.5)
      ski(b, 0, 0.82, -0.12, 0, hex(0xd8432a), 1.5)
      for (let i = 0; i < 4; i++) b.box(-0.45 + i * 0.09, 0.745, 0.18, 0.06, 0.03, 0.09, H(0xd8332a, 0x2b6ea8, 0x3f7a4c, 0xe8b33a)[i], PAINT)
      for (let i = 0; i < 3; i++) b.lathe(0.4 - i * 0.2, 0.745, 0.19, [[0.035, 0], [0.012, 0.04], [0.012, 0.09], [0.05, 0.13], [0.045, 0.22], [0.038, 0.22], [0, 0.14]], [brass, hex(0xc9ced1), copper][i], PAINT, 12)
    },
    wall(b) {
      for (const [x, c, l] of [[-0.55, 0x2b4a66, 1.85], [-0.42, 0x2b4a66, 1.85], [0.4, 0xe8b33a, 1.7], [0.53, 0xe8b33a, 1.7]]) ski(b, x, -0.75, 0.05, 1, hex(c), l)
      for (let i = 0; i < 3; i++) {
        b.box(-0.02 + (i - 1) * 0.16, 0.3, 0.02, 0.05, 0.22, 0.008, H(0xb03026, 0x2b4a66, 0xb03026)[i], CLOTH, 0.3)
        b.ball(-0.02 + (i - 1) * 0.16, 0.26, 0.026, 0.045, 0.045, 0.008, [brass, hex(0xc9ced1), copper][i], PAINT, 12)
      }
      b.sign(0, 0.62, 0.03, 0, 0.01, { wide: 1, at: [0, 0, 0.01, 0.01] }, brass, 0.01)
    },
  },
  clocks: {
    size: [0.6, 0.45],
    piece(b, seed) {
      const c = wood[1]
      b.box(0, 0, 0, 0.52, 0.5, 0.32, c, PAINT)
      b.box(0, 0.5, 0, 0.38, 0.95, 0.24, c, PAINT)
      b.box(0, 1.45, 0, 0.52, 0.55, 0.32, c, PAINT)
      b.face([[-0.3, 2.0, 0.17], [0.3, 2.0, 0.17], [0, 2.2, 0.17]], c, PAINT)
      clockFace(b, 0, 1.73, 0.15, 0.19, seed)
      b.box(0, 0.62, 0.122, 0.24, 0.72, 0.006, iron, PAINT)
      b.tube([0, 1.3, 0.13], [0.03, 0.82, 0.13], 0.005, 0.005, brass, PAINT, 5)
      b.ball(0.03, 0.78, 0.135, 0.06, 0.06, 0.01, brass, PAINT, 14)
      for (const x of [-0.07, 0.09]) b.tube([x, 1.05, 0.13], [x, 1.2, 0.13], 0.018, 0.018, brass, PAINT, 8)
    },
    wall(b, seed) {
      for (let i = 0; i < 7; i++) clockFace(b, [-0.62, -0.25, 0.12, 0.55, -0.45, 0.0, 0.4][i], [0.55, 0.62, 0.5, 0.6, 0.15, 0.1, 0.18][i], 0.0, [0.13, 0.1, 0.17, 0.12, 0.15, 0.09, 0.13][i], seed + i, [brass, wood[1], iron, hex(0xb03026)][i % 4])
    },
  },
  stars: {
    size: [0.9, 0.8],
    piece(b) {
      telescope(b)
      globe(b, 0.62, 0, -0.1, 0.62)
    },
    wall(b, seed) {
      // A star chart, gold on night blue.
      const r = rng(seed)
      b.box(0, 0.02, 0.012, 1.1, 0.84, 0.024, hex(0x14233f), MATTE, 1)
      const p = Array.from({ length: 26 }, () => [(r() - 0.5) * 0.98, 0.08 + r() * 0.72])
      p.forEach(([x, y], i) => {
        const s = 0.006 + 0.01 * r()
        b.ball(x, y, 0.028, s, s, 0.004, hex(0xf3d27a), LAMP, 6)
        const q = p[i + 1]
        if (q && r() < 0.62 && Math.hypot(q[0] - x, q[1] - y) < 0.45) b.tube([x, y, 0.026], [q[0], q[1], 0.026], 0.0018, 0.0018, hex(0xb58a3c), PAINT, 3)
      })
    },
  },
  carpenter: {
    size: [1.5, 0.65],
    piece(b, seed) {
      table(b, 1.5, 0.62, wood[2])
      b.box(-0.1, 0.18, 0, 1.3, 0.03, 0.5, wood[2], BOARDS, 1)
      b.box(0.62, 0.62, 0.36, 0.16, 0.16, 0.12, wood[1], BOARDS, 1)
      b.tube([0.62, 0.7, 0.42], [0.62, 0.7, 0.54], 0.014, 0.014, steel, STEEL, 7)
      b.tube([0.52, 0.7, 0.54], [0.72, 0.7, 0.54], 0.01, 0.01, wood[4], BOARDS, 6)
      // A half-finished rocking horse, shavings, a plane.
      b.ball(-0.35, 1.02, 0, 0.17, 0.08, 0.075, wood[4], BOARDS, 12)
      b.tube([-0.22, 1.05, 0], [-0.12, 1.2, 0], 0.05, 0.035, wood[4], BOARDS, 8)
      b.ball(-0.08, 1.21, 0, 0.065, 0.035, 0.03, wood[4], BOARDS, 9)
      for (const x of [-0.46, -0.24]) for (const z of [-0.06, 0.06]) b.tube([x, 1.0, z * 0.7], [x * 1.05, 0.79, z], 0.018, 0.015, wood[4], BOARDS, 6)
      for (const z of [-0.07, 0.07]) b.pipe([-0.62, -0.5, -0.35, -0.2, -0.08].map((x) => [x, 0.765 + (x + 0.35) ** 2 * 0.5, z]), 0.012, wood[3], BOARDS, 5)
      const r = rng(seed)
      for (let i = 0; i < 26; i++) b.lathe(0.1 + r() * 0.5, 0.747, (r() - 0.5) * 0.4, [[0.016, 0], [0.018, 0.016]], hex(0xd8b27a), CLOTH, 6)
      b.box(0.28, 0.747, 0.05, 0.22, 0.05, 0.06, wood[1], BOARDS, 0.6)
      b.box(0.3, 0.797, 0.05, 0.05, 0.05, 0.05, steel, STEEL)
    },
    wall(b) {
      // Tools on a board, each in its outline.
      b.box(0, 0, 0.01, 1.3, 0.8, 0.02, wood[4], BOARDS, 1.2)
      for (let i = 0; i < 4; i++) {
        b.tube([-0.52 + i * 0.1, 0.5, 0.04], [-0.52 + i * 0.1, 0.66, 0.04], 0.014, 0.012, wood[1], BOARDS, 7)
        b.box(-0.52 + i * 0.1, 0.3, 0.035, 0.012 + i * 0.006, 0.2, 0.006, steel, STEEL)
      }
      b.tube([0.02, 0.12, 0.04], [0.02, 0.5, 0.04], 0.013, 0.015, wood[2], BOARDS, 7)
      b.box(0.02, 0.5, 0.04, 0.17, 0.045, 0.04, steel, STEEL)
      b.face([[0.2, 0.62, 0.035], [0.58, 0.44, 0.035], [0.58, 0.5, 0.035], [0.2, 0.72, 0.035]], steel, STEEL)
      b.box(0.17, 0.6, 0.035, 0.1, 0.14, 0.025, wood[1], BOARDS, 0.6)
      b.pipe([[0.3, 0.12, 0.04], [0.3, 0.3, 0.04], [0.42, 0.3, 0.04], [0.42, 0.12, 0.04]], 0.01, steel, STEEL, 5)
    },
  },
  family: {
    size: [1.5, 1.0],
    piece(b) {
      // A wooden railway, blocks and a doll's house.
      const n = 26
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * PI,
          p = [0.62 * cos(a), 0.012, 0.2 + 0.36 * sin(a)],
          c = ((i + 1) / n) * 2 * PI,
          q = [0.62 * cos(c), 0.012, 0.2 + 0.36 * sin(c)]
        for (const k of [0.94, 1.06]) b.tube([p[0] * k, 0.02, 0.2 + (p[2] - 0.2) * k], [q[0] * k, 0.02, 0.2 + (q[2] - 0.2) * k], 0.006, 0.006, steel, STEEL, 4)
        b.box(p[0], 0, p[2], 0.05, 0.014, 0.1, wood[3], BOARDS, 0.5)
      }
      for (const [i, c] of [[0, 0xb03026], [1, 0x2b6ea8], [2, 0xe8b33a]]) b.box(-0.2 + i * 0.17, 0.04, 0.56, 0.14, 0.09, 0.08, hex(c), PAINT)
      b.tube([-0.24, 0.13, 0.56], [-0.24, 0.2, 0.56], 0.016, 0.02, iron, PAINT, 7)
      b.box(0, 0, -0.32, 0.8, 0.7, 0.3, hex(0xe8c9c0), PAINT)
      b.face([[-0.46, 0.7, -0.16], [0.46, 0.7, -0.16], [0, 1.02, -0.16]], hex(0xe8c9c0), PAINT)
      for (const s of [-1, 1]) {
        const q = [[s * 0.46, 0.68, -0.14], [s * 0.46, 0.68, -0.5], [0, 1.02, -0.5], [0, 1.02, -0.14]]
        b.face(s > 0 ? q : q.reverse(), hex(0xa8432e), PAINT)
      }
      for (const x of [-0.25, 0.25]) for (const y of [0.1, 0.42]) b.box(x, y, -0.168, 0.16, 0.17, 0.01, [0.9, 0.7, 0.4], LAMP)
      b.box(0, 0.02, -0.168, 0.14, 0.26, 0.012, hex(0x2f5140), PAINT)
      for (let i = 0; i < 7; i++) b.box(0.5 + (i % 3) * 0.1, floor(i / 3) * 0.08, 0.1 + 0.02 * i, 0.075, 0.075, 0.075, H(0xd8332a, 0xf3c33a, 0x2b6ea8, 0x3f7a4c)[i % 4], PAINT)
    },
    wall(b, seed) {
      // Drawings by somebody small, and a height chart.
      for (let i = 0; i < 5; i++) {
        const x = -0.6 + i * 0.27,
          y = 0.3 + 0.16 * (i % 2),
          c = H(0xd8332a, 0x2b6ea8, 0x3f7a4c, 0xf3c33a, 0xd86aa0)[(i + seed) % 5]
        b.box(x, y, 0.004, 0.22, 0.28, 0.004, white, MATTE, 1)
        b.box(x, y + 0.05, 0.009, 0.1, 0.08, 0.003, c, MATTE)
        b.face([[x - 0.065, y + 0.13, 0.012], [x + 0.065, y + 0.13, 0.012], [x, y + 0.19, 0.012]], H(0x7a2a20, 0x2f5140)[i % 2], MATTE)
        b.ball(x + 0.07, y + 0.24, 0.01, 0.018, 0.018, 0.003, hex(0xf3c33a), MATTE, 8)
      }
      b.box(0.82, -0.4, 0.006, 0.14, 1.3, 0.01, hex(0xe8c36a), MATTE)
      for (let i = 0; i < 12; i++) b.box(0.79, -0.32 + i * 0.1, 0.013, i % 2 ? 0.04 : 0.07, 0.008, 0.002, iron, MATTE)
    },
  },
  hunter: {
    size: [1.1, 0.7],
    piece(b, seed) {
      chest(b, wood[1], 1.0)
      soft(b, 0, 0.5, 0, 0.95, 0.06, 0.5, hex(0xb8a88a), { r: 0.025 })
      lantern(b, -0.3, 0.55, 0.05)
      lantern(b, 0.62, 0, 0.2)
      for (let i = 0; i < 3; i++) b.lathe(0.12 + i * 0.13, 0.55, 0.06, [[0.045, 0], [0.05, 0.06], [0.05, 0.1], [0.045, 0.1], [0, 0.02]], [wood[4], wood[2], wood[4]][i], BOARDS, 12)
    },
    wall(b) {
      antlers(b, 0, 0.18, 0.05)
      for (const s of [-1, 1]) {
        b.pipe([[s * 0.62, 0.0, 0.05], [s * 0.56, 0.3, 0.06], [s * 0.62, 0.62, 0.05]], 0.012, wood[1], BOARDS, 6)
        b.tube([s * 0.62, 0.0, 0.05], [s * 0.62, 0.62, 0.05], 0.002, 0.002, cream, CLOTH, 3)
      }
    },
  },
  tea: {
    size: [1.3, 1.1],
    piece(b, seed) {
      // A low table with cushions round it and tea on it.
      b.box(0, 0.26, 0.05, 0.95, 0.04, 0.62, wood[1], BOARDS, 1)
      for (const x of [-0.4, 0.4]) for (const z of [-0.2, 0.3]) b.box(x, 0, z, 0.05, 0.26, 0.05, wood[1], BOARDS, 1)
      const c = H(0xb03026, 0x2f5140, 0xe8b33a, 0x2b4a66)
      for (const [x, z, i] of [[-0.68, 0.05, 0], [0.68, 0.05, 1], [-0.22, 0.62, 2], [0.26, 0.62, 3]]) soft(b, x, 0, z, 0.42, 0.13, 0.42, c[(i + seed) % 4], { r: 0.05, puff: 0.02 })
      b.lathe(0, 0.3, 0.02, [[0.05, 0], [0.095, 0.04], [0.1, 0.09], [0.06, 0.14], [0.05, 0.145], [0.012, 0.165], [0.018, 0.18], [0, 0.185]], hex(0x31424a), PAINT, 16)
      b.pipe([[0.09, 0.36, 0.02], [0.14, 0.41, 0.02], [0.17, 0.44, 0.02]], 0.012, hex(0x31424a), PAINT, 6)
      for (const [x, z] of [[-0.25, 0.16], [0.24, -0.1], [0.28, 0.2], [-0.24, -0.08]]) b.lathe(x, 0.3, z, [[0.02, 0], [0.036, 0.035], [0.038, 0.05], [0.033, 0.05], [0, 0.034]], hex(0xdfe5df), PAINT, 12)
      lantern(b, 0.66, 0, -0.38, true)
    },
    wall(b, seed) {
      for (let i = 0; i < 3; i++) {
        const x = -0.45 + i * 0.45
        b.box(x, 0, 0.012, 0.28, 0.86, 0.012, cream, CLOTH, 0.6)
        for (const y of [0, 0.86]) b.tube([x - 0.17, y, 0.02], [x + 0.17, y, 0.02], 0.014, 0.014, wood[1], BOARDS, 7)
        // A branch with a few leaves.
        b.pipe([[x - 0.06, 0.12, 0.02], [x + 0.02, 0.34, 0.02], [x - 0.02, 0.56, 0.02], [x + 0.05, 0.72, 0.02]], 0.006, iron, MATTE, 4)
        for (let k = 0; k < 6; k++) b.ball(x + 0.05 * cos(k * 2 + i), 0.28 + k * 0.08, 0.022, 0.03, 0.016, 0.003, k % 2 ? leafy[1] : hex(0xc8432e), MATTE, 6)
      }
    },
  },
  pilot: {
    size: [1.0, 0.7],
    piece(b) {
      // A wingsuit on a stand, helmet on top, ready for tomorrow.
      const c = hex(0x14181d),
        blue = hex(0x5fb4ea)
      b.lathe(0, 0, 0, [[0.2, 0], [0.2, 0.02], [0.03, 0.04], [0.02, 0.08]], iron, PAINT, 16)
      b.tube([0, 0.05, 0], [0, 1.45, 0], 0.016, 0.016, iron, PAINT, 8)
      soft(b, 0, 0.82, 0, 0.42, 0.62, 0.24, c, { r: 0.09 })
      for (const s of [-1, 1]) {
        b.tube([s * 0.2, 1.36, 0], [s * 0.46, 0.92, 0.02], 0.055, 0.04, c, CLOTH, 9)
        b.tube([s * 0.1, 0.86, 0], [s * 0.16, 0.12, 0], 0.09, 0.055, c, CLOTH, 9)
        const q = [[s * 0.19, 1.32, 0.0], [s * 0.45, 0.93, 0.0], [s * 0.2, 0.62, 0.0]]
        b.face(s > 0 ? q : [...q].reverse(), blue, CLOTH, 0.5)
        b.face(s > 0 ? [...q].reverse() : q, blue, CLOTH, 0.5)
        b.box(s * 0.12, 0.95, 0.122, 0.02, 0.4, 0.01, blue, CLOTH)
      }
      b.face([[-0.1, 0.8, 0.0], [-0.14, 0.2, 0], [0.14, 0.2, 0], [0.1, 0.8, 0]], blue, CLOTH, 0.5)
      b.ball(0, 1.6, 0, 0.125, 0.14, 0.15, c, PAINT, 14)
      b.ball(0, 1.6, 0.05, 0.105, 0.07, 0.115, hex(0x8fd0f5), PAINT, 12)
    },
    wall(b, seed) {
      // Photographs from other mountains, and an old pilot chute.
      for (let i = 0; i < 6; i++) frame(b, -0.6 + (i % 3) * 0.42, 0.06 + floor(i / 3) * 0.42, 0, 0.32, 0.26, seed + i * 11)
      const n = 12
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * PI,
          c = ((i + 1) / n) * 2 * PI
        b.face([[0.78, 0.42, 0.12], [0.78 + 0.24 * cos(a), 0.42 + 0.24 * sin(a), 0.03], [0.78 + 0.24 * cos(c), 0.42 + 0.24 * sin(c), 0.03]], i % 2 ? hex(0x5fb4ea) : hex(0x14181d), CLOTH, 0.5)
      }
    },
  },
}
function rope(b, x, y, z, c, hang = false) {
  for (let k = 0; k < 4; k++) {
    const n = 14,
      r = 0.12 + 0.012 * k
    const p = Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * 2 * PI
      return hang ? [x + r * 0.7 * cos(a), y + 0.2 + r * 1.5 * sin(a), z + k * 0.012] : [x + r * cos(a), y + 0.015 + k * 0.02, z + r * sin(a)]
    })
    b.pipe(p, 0.009, c, CLOTH, 5)
  }
}
function easel(b, x, y, z, seed) {
  for (const s of [-1, 1]) b.tube([x + s * 0.3, y, z - 0.12], [x + s * 0.05, y + 1.65, z - 0.3], 0.016, 0.014, wood[4], BOARDS, 6)
  b.tube([x, y, z - 0.72], [x, y + 1.6, z - 0.31], 0.016, 0.014, wood[4], BOARDS, 6)
  b.box(x, y + 0.66, z - 0.16, 0.62, 0.03, 0.07, wood[4], BOARDS, 1)
  frame(b, x, y + 0.7, z - 0.18, 0.62, 0.5, seed)
}
function guitar(b, x, y, z, c, s = 1) {
  b.ball(x, y + 0.17 * s, z, 0.17 * s, 0.16 * s, 0.04, c, PAINT, 16)
  b.ball(x, y + 0.36 * s, z, 0.125 * s, 0.12 * s, 0.038, c, PAINT, 14)
  b.ball(x, y + 0.27 * s, z + 0.036, 0.042 * s, 0.042 * s, 0.006, iron, PAINT, 12)
  b.box(x, y + 0.42 * s, z + 0.02, 0.05 * s, 0.46 * s, 0.02, wood[3], BOARDS, 0.6)
  b.box(x, y + 0.88 * s, z + 0.015, 0.075 * s, 0.13 * s, 0.018, wood[3], BOARDS, 0.6)
  b.box(x, y + 0.12 * s, z + 0.045, 0.11 * s, 0.02 * s, 0.012, iron, PAINT)
  for (let i = -2; i <= 2; i++) b.tube([x + i * 0.008, y + 0.13 * s, z + 0.056], [x + i * 0.007, y + 0.92 * s, z + 0.044], 0.0009, 0.0009, steel, STEEL, 3)
}
function globe(b, x, y, z, h) {
  b.lathe(x, y, z, [[0.14, 0], [0.13, 0.025], [0.025, 0.05], [0.018, h - 0.18]], wood[1], BOARDS, 14)
  b.ball(x, y + h, z, 0.17, 0.17, 0.17, hex(0x3f6f8f), PAINT, 18)
  const r = rng(77)
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.28,
      t = (r() - 0.5) * 2
    b.ball(x + 0.152 * cos(a) * cos(t), y + h + 0.152 * sin(t), z + 0.152 * sin(a) * cos(t), 0.045 * r() + 0.014, 0.04 * r() + 0.014, 0.045 * r() + 0.014, H(0x7a8f4a, 0xb89a5a, 0x5a7a44)[i % 3], MATTE, 7)
  }
  const p = Array.from({ length: 13 }, (_, i) => [x + 0.195 * cos(-PI / 2 + (i / 12) * PI), y + h + 0.195 * sin(-PI / 2 + (i / 12) * PI), z])
  b.pipe(p, 0.008, brass, PAINT, 5)
}
function telescope(b) {
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * 2 * PI + 0.5
    b.tube([0.42 * cos(a), 0, 0.42 * sin(a)], [0.04 * cos(a), 1.05, 0.04 * sin(a)], 0.018, 0.022, wood[2], BOARDS, 7)
  }
  b.ball(0, 1.1, 0, 0.055, 0.055, 0.055, brass, PAINT, 10)
  const d = [0.0, 0.5, 0.86]
  const p = (t) => [d[0] * t, 1.16 + d[1] * t, d[2] * t]
  b.tube(p(-0.4), p(0.2), 0.05, 0.05, brass, PAINT, 16)
  b.tube(p(0.2), p(0.72), 0.062, 0.066, hex(0x1f2a33), PAINT, 16)
  b.tube(p(0.72), p(0.78), 0.074, 0.074, brass, PAINT, 16)
  b.tube(p(-0.52), p(-0.4), 0.028, 0.032, brass, PAINT, 12)
}
function ski(b, x, y, z, up, c, l) {
  const at = (t, w, o) => (up ? [x + w, y + t * l, z + o] : [x + (t - 0.5) * l, y + o, z + w])
  const n = 8
  for (let i = 0; i < n; i++) {
    const t0 = i / n,
      t1 = (i + 1) / n,
      wide = (t) => 0.04 - 0.012 * sin(PI * t) - (t > 0.94 ? 0.02 : 0),
      tip = (t) => (t > 0.86 ? ((t - 0.86) / 0.14) ** 2 * 0.1 : 0.014 * sin(PI * t))
    const q = [at(t0, -wide(t0), tip(t0) + 0.012), at(t0, wide(t0), tip(t0) + 0.012), at(t1, wide(t1), tip(t1) + 0.012), at(t1, -wide(t1), tip(t1) + 0.012)]
    b.face(up ? q : [...q], i === 3 ? iron : c, PAINT)
    b.face([...q].reverse(), i === 3 ? iron : c, PAINT)
  }
}
function lantern(b, x, y, z, paper = false) {
  if (paper) {
    b.lathe(x, y, z, [[0.1, 0], [0.13, 0.12], [0.13, 0.26], [0.1, 0.38]], [1, 0.82, 0.55], LAMP, 14)
    return
  }
  b.lathe(x, y, z, [[0.08, 0], [0.08, 0.03], [0.05, 0.04]], iron, PAINT, 12)
  b.lathe(x, y + 0.04, z, [[0.045, 0], [0.06, 0.06], [0.045, 0.14]], [1, 0.72, 0.36], LAMP, 12)
  b.lathe(x, y + 0.18, z, [[0.07, 0], [0.04, 0.05], [0.015, 0.06]], iron, PAINT, 12)
  b.pipe([[x - 0.065, y + 0.1, z], [x - 0.05, y + 0.3, z], [x + 0.05, y + 0.3, z], [x + 0.065, y + 0.1, z]], 0.005, iron, STEEL, 5)
}
function antlers(b, x, y, z) {
  b.ball(x, y + 0.12, z, 0.13, 0.17, 0.02, wood[1], BOARDS, 14)
  b.ball(x, y + 0.13, z + 0.04, 0.05, 0.07, 0.04, cream, MATTE, 10)
  for (const s of [-1, 1]) {
    const p = [[0.03, 0.18], [0.14, 0.27], [0.27, 0.34], [0.37, 0.48], [0.4, 0.64]].map(([u, v], i) => [x + s * u, y + v, z + 0.05 + i * 0.03])
    b.pipe(p, 0.018, hex(0xc9b58e), MATTE, 7)
    for (const [i, u, v] of [[1, 0.1, 0.42], [2, 0.24, 0.55], [3, 0.3, 0.66], [3, 0.48, 0.58]]) b.tube(p[i], [x + s * u, y + v, z + 0.12], 0.014, 0.004, hex(0xc9b58e), MATTE, 6)
  }
}

// The middle of the loft: a hanging chair, a tent, cushions, a hammock stand,
// a chess table. Each gets the height of the ridge above it.
export const nooks = [
  (b, [c1, c2, c3], seed, high) => {
    const n = 11,
      ring = (y, r, open) => Array.from({ length: n + 1 }, (_, i) => [r * sin(-open + (i / n) * 2 * open), y, -r * cos(-open + (i / n) * 2 * open)])
    for (let j = 0; j < 9; j++) {
      const t = j / 8,
        r = 0.52 * sin(PI * (0.2 + 0.72 * t)) + 0.03
      b.pipe(ring(0.42 + t * 1.15, r, 1.95), 0.012, wood[4], BOARDS, 5)
    }
    for (let i = 0; i <= 10; i++) {
      const a = -1.95 + (i / 10) * 3.9
      b.pipe(Array.from({ length: 7 }, (_, j) => [(0.52 * sin(PI * (0.2 + 0.12 * j)) + 0.03) * sin(a), 0.42 + (j / 6) * 1.15, -(0.52 * sin(PI * (0.2 + 0.12 * j)) + 0.03) * cos(a)]), 0.01, wood[4], BOARDS, 5)
    }
    b.lathe(0, 0.4, 0, [[0, 0], [0.33, 0.02], [0.36, 0.06]], wood[4], CLOTH, 16)
    soft(b, 0, 0.44, 0.02, 0.66, 0.15, 0.6, c1, { r: 0.07, puff: 0.02 })
    soft(b, 0, 0.58, -0.26, 0.5, 0.42, 0.15, c2, { r: 0.07, puff: 0.03 })
    b.tube([0, 1.57, 0], [0, high - 0.1, 0], 0.01, 0.01, cream, CLOTH, 5)
  },
  (b, [c1, c2, c3]) => {
    // A tent for reading in, with a light inside.
    const top = 1.62
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 2 * PI,
        c = ((i + 1) / 6) * 2 * PI,
        p = [0.78 * sin(a), 0, 0.78 * cos(a)],
        q = [0.78 * sin(c), 0, 0.78 * cos(c)]
      b.tube(p, [-0.12 * sin(a), top + 0.22, -0.12 * cos(a)], 0.018, 0.012, wood[4], BOARDS, 6)
      const f = [p, q, [0, top, 0]]
      if (i === 5) {
        // The way in: two flaps tied back.
        for (const [u, v] of [[p, [p[0] * 0.8 + q[0] * 0.2, 0, p[2] * 0.8 + q[2] * 0.2]], [[p[0] * 0.2 + q[0] * 0.8, 0, p[2] * 0.2 + q[2] * 0.8], q]]) {
          b.face([u, v, [0, top, 0]], cream, CLOTH, 0.5)
          b.face([v, u, [0, top, 0]], cream, CLOTH, 0.5)
        }
        continue
      }
      b.face(f, i % 2 ? c1 : cream, CLOTH, 0.5)
      b.face([...f].reverse(), cream, CLOTH, 0.5)
    }
    soft(b, 0, 0.01, 0, 0.9, 0.13, 0.9, c2, { r: 0.05, puff: 0.02 })
    bear(b, hex(0x8a5a34), 1.1)
    b.lathe(0.3, 0.14, -0.2, [[0.05, 0], [0.06, 0.1], [0.04, 0.16]], [1, 0.75, 0.4], LAMP, 10)
  },
  (b, [c1, c2, c3], seed) => {
    // Big cushions round a tray, and a record player on the floor.
    for (const [x, z, c] of [[-0.55, 0.1, c1], [0.5, 0.35, c2], [0.1, -0.6, c3]]) soft(b, x, 0, z, 0.62, 0.2, 0.62, c, { r: 0.08, puff: 0.03 })
    b.lathe(0, 0, 0.05, [[0.26, 0], [0.27, 0.05], [0.25, 0.05], [0, 0.03]], brass, PAINT, 22)
    lampTable(b, -0.08, 0.03, 0.05, [1, 0.8, 0.5], c1)
    mug(b, 0.13, 0.04, 0.1, c2)
    b.box(0.72, 0, -0.42, 0.42, 0.14, 0.36, wood[1], BOARDS, 0.7)
    b.lathe(0.68, 0.14, -0.42, [[0.15, 0], [0.15, 0.012], [0.04, 0.0125]], iron, PAINT, 24)
    b.lathe(0.68, 0.152, -0.42, [[0.045, 0], [0, 0.001]], c1, MATTE, 14)
    b.pipe([[0.88, 0.17, -0.55], [0.87, 0.19, -0.4], [0.76, 0.165, -0.34]], 0.006, steel, STEEL, 5)
  },
  (b, [c1, c2, c3]) => {
    // Chess, half way through a game.
    table(b, 0.72, 0.72, wood[1], true)
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) b.box(-0.21 + i * 0.06, 0.746, -0.21 + j * 0.06, 0.06, 0.006, 0.06, (i + j) % 2 ? wood[1] : cream, MATTE)
    const man = (i, j, c, h) => b.lathe(-0.21 + i * 0.06, 0.752, -0.21 + j * 0.06, [[0.021, 0], [0.018, 0.008], [0.008, 0.016], [0.007, h * 0.6], [0.014, h * 0.7], [0.012, h * 0.92], [0, h]], c, PAINT, 8)
    for (const [i, j, h] of [[0, 0, 0.05], [4, 0, 0.09], [3, 0, 0.08], [7, 0, 0.05], [1, 1, 0.035], [2, 1, 0.035], [5, 2, 0.06], [4, 3, 0.035], [6, 1, 0.035]]) man(i, j, hex(0x2a1c12), h)
    for (const [i, j, h] of [[0, 7, 0.05], [4, 7, 0.09], [3, 5, 0.08], [7, 7, 0.05], [1, 6, 0.035], [2, 5, 0.06], [4, 4, 0.035], [6, 6, 0.035], [5, 6, 0.035]]) man(i, j, hex(0xe0d0a8), h)
    for (const [x, z, c] of [[0, -0.72, c1], [0, 0.72, c2]]) {
      for (let i = 0; i < 3; i++) b.tube([x + 0.17 * cos(i * 2.09), 0, z + 0.17 * sin(i * 2.09)], [x + 0.1 * cos(i * 2.09), 0.42, z + 0.1 * sin(i * 2.09)], 0.018, 0.02, wood[1], BOARDS, 6)
      soft(b, x, 0.41, z, 0.38, 0.08, 0.38, c, { r: 0.03, puff: 0.01 })
    }
  },
  (b, [c1, c2, c3], seed) => {
    // A low settee, facing the mountain, with a sheepskin on it.
    sofa(b, 1.5, c2, [c1, c3])
    b.box(0.1, 0.505, 0.12, 0.62, 0.02, 0.7, cream, CLOTH, 0.25)
    pot(b, 1.0, 0, -0.2, seed + 5, 1.5)
  },
]
