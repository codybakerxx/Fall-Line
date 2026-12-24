import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { Builder, CLOTH, hex, wood } from './build.js'
import { surfaceGLSL } from './ground.js'
import { meshOf } from './skins.js'
import { lightProbe } from './assets.js'
import { SPAN, X0, Z0, fields, redland, rng, smooth } from './world.js'

// What grows in the red country. On dry ground: saguaros, organ pipes, cholla,
// ocotillo, yucca, sage, prickly pear, barrel cactus and bunch grass. Where it
// is green: ferns, flowers and thickets. Every plant has its place from a hash
// of its square, so nothing is stored and it is always the same plant he
// walked past before.
const { cos, sin, PI, floor, hypot, max, min, sqrt } = Math
const green = hex(0x687556),
  pale = hex(0x86986a),
  straw = hex(0xc2a467),
  sage = [0x7f8a72, 0x8f9880, 0x6f7a60].map(hex)

// A ribbed stem along a path in the x-y plane.
function stem(b, path, radius, ribs, color, flute = 0.86) {
  const n = ribs * 2,
    rings = path.map(([x, y], i) => {
      const a = path[max(0, i - 1)],
        c = path[min(path.length - 1, i + 1)],
        L = hypot(c[0] - a[0], c[1] - a[1]) || 1,
        tx = (c[0] - a[0]) / L,
        ty = (c[1] - a[1]) / L,
        r = radius(i / (path.length - 1))
      return Array.from({ length: n }, (_, k) => {
        const t = (-k / n) * 2 * PI,
          q = r * (k % 2 ? flute : 1)
        return [x + ty * cos(t) * q, y - tx * cos(t) * q, sin(t) * q]
      })
    })
  b.loft(rings, () => [color, CLOTH], { crease: 0.5 })
}
// Steps that close up towards the end, where a stem is rounded off.
const ease = (i, n) => 1 - (1 - i / n) ** 1.7
// A half ball of radius `r` on the end of a stem `long` metres long.
const domeAt = (t, long, r) => sqrt(max(0.004, 1 - max(0, 1 - ((1 - t) * long) / r) ** 2))
function saguaro(b, kind, fine) {
  const ribs = fine ? 9 : 4,
    steps = fine ? 14 : 5,
    line = (h, x = 0) => Array.from({ length: steps + 1 }, (_, i) => [x, -0.3 + (h + 0.3) * ease(i, steps)])
  const tall = [6.4, 5.2, 7.4][kind]
  stem(b, line(tall), (t) => (0.24 + 0.08 * sin(PI * min(1, ease(t, 1) * 1.05))) * domeAt(ease(t, 1), tall, 0.3), ribs, green)
  for (const [y, side, out, up] of [[[2.4, 1, 0.85, 2.3], [3.1, -1, 0.7, 1.5]], [[2.0, -1, 0.75, 1.9]], [[2.7, 1, 0.9, 2.9], [3.6, -1, 0.95, 2.4], [4.4, 1, 0.6, 1.1]]][kind]) {
    const bend = Array.from({ length: steps + 1 }, (_, i) => {
      const t = ease(i, steps)
      return t < 0.4 ? [side * out * sin((t / 0.4) * (PI / 2)), y + 0.35 * (1 - cos((t / 0.4) * (PI / 2)))] : [side * out, y + 0.35 + (up * (t - 0.4)) / 0.6]
    })
    stem(b, bend, (t) => 0.19 * (0.82 + 0.18 * smooth(0, 0.3, t)) * domeAt(ease(t, 1), up + 1.4, 0.2), ribs, green)
  }
}
function blades(b, n, long, wide, rise, color, seed, tip = null) {
  const r = rng(seed)
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996,
      k = sqrt((i + 0.5) / n),
      up = rise[0] + (rise[1] - rise[0]) * (1 - k),
      l = long * (0.75 + 0.35 * r()),
      dx = cos(a),
      dz = sin(a),
      w = wide * (0.8 + 0.4 * r()),
      mid = [dx * l * 0.45 * cos(up * 0.8), l * 0.5 * sin(up) + 0.04, dz * l * 0.45 * cos(up * 0.8)],
      end = [dx * l * cos(up), l * sin(up), dz * l * cos(up)]
    const f = [[dz * w * 0.4, 0, -dx * w * 0.4], [-dz * w * 0.4, 0, dx * w * 0.4], [mid[0] - dz * w, mid[1], mid[2] + dx * w], [mid[0] + dz * w, mid[1], mid[2] - dx * w]],
      g = [f[3], f[2], end]
    for (const q of [f, g]) {
      b.face(q, q === g && tip ? tip : color, CLOTH)
      b.face([...q].reverse(), q === g && tip ? tip : color, CLOTH)
    }
  }
}
// A small open flower that faces out from the middle of the plant.
function bloom(b, x, y, z, size, color) {
  const L = hypot(x, y, z) || 1,
    n = [x / L, y / L + 0.5, z / L],
    k = hypot(...n),
    up = n.map((v) => v / k),
    side = hypot(up[0], up[2]) || 1,
    u = [up[2] / side, 0, -up[0] / side],
    w = [up[1] * u[2] - up[2] * u[1], up[2] * u[0] - up[0] * u[2], up[0] * u[1] - up[1] * u[0]],
    f = Array.from({ length: 5 }, (_, i) => {
      const c = cos(i * 1.2566) * size,
        q = sin(i * 1.2566) * size
      return [x + u[0] * c + w[0] * q, y + u[1] * c + w[1] * q, z + u[2] * c + w[2] * q]
    })
  b.face(f, color, CLOTH)
  b.face([...f].reverse(), color, CLOTH)
}
// A thicket of slim columns that spread from one root.
function organ(b, kind, fine) {
  const r = rng(90 + kind),
    ribs = fine ? 6 : 3,
    steps = fine ? 8 : 3
  for (let i = 0; i < [11, 8][kind]; i++) {
    const a = i * 2.39996,
      out = 0.28 + 0.62 * sqrt(i / 10),
      tall = [4.2, 3.4][kind] * (1 - 0.45 * (i / 11)) * (0.85 + 0.25 * r())
    b.frame(cos(a) * out * 0.65, 0, sin(a) * out * 0.65, -a)
    stem(b, Array.from({ length: steps + 1 }, (_, k) => [out * 0.35 * min(1, ease(k, steps) * 4), -0.2 + (tall + 0.2) * ease(k, steps)]), (t) => 0.115 * domeAt(ease(t, 1), tall, 0.12), ribs, i % 3 ? green : hex(0x5f7050))
  }
  b.frame(0, 0, 0, 0)
}
// Short jointed arms under a haze of pale spines.
function cholla(b, kind) {
  const r = rng(17 + kind * 5),
    spine = hex(0xd9cd9a),
    arm = hex(0x8c9a5c)
  const grow = (p, a, up, long, wide, left) => {
    const q = [p[0] + cos(a) * cos(up) * long, p[1] + sin(up) * long, p[2] + sin(a) * cos(up) * long]
    b.tube(p, q, wide, wide * 1.06, left > 1 ? arm : spine, CLOTH, 6)
    b.tube(q, q.map((v, j) => v + (v - p[j]) * 0.14), wide * 1.06, wide * 0.4, spine, CLOTH, 6)
    if (left) for (let i = 0; i < 2 + (left > 1); i++) grow(q, a + (i - 1) * 1.7 + r(), up * 0.55 + 0.25 + r() * 0.5, long * (0.66 + 0.2 * r()), wide * 0.84, left - 1)
  }
  for (let i = 0; i < 2 + kind; i++) grow([0.06 * cos(i * 2.6), -0.05, 0.06 * sin(i * 2.6)], i * 2.6, 1.35 - 0.25 * i, 0.44, 0.062, 2)
}
// Long whips with a red flame on each tip.
function ocotillo(b) {
  const r = rng(29),
    bark = hex(0x7d7a55),
    flame = hex(0xd43d22)
  for (let i = 0; i < 15; i++) {
    const a = i * 2.39996,
      lean = 0.16 + 0.42 * sqrt(i / 15),
      long = 2.6 + 1.3 * r()
    let p = [0, -0.05, 0]
    for (let k = 1; k <= 4; k++) {
      const t = k / 4,
        out = lean * long * (t * 0.7 + t * t * 0.4),
        q = [cos(a) * out, long * t * cos(lean * t), sin(a) * out]
      b.tube(p, q, 0.022 * (1.25 - t), 0.022 * (1.1 - t), k === 4 ? flame : bark, CLOTH, 4)
      // Small leaves sit close along the whip after rain.
      for (let s = 0; s < 3; s++) {
        const m = p.map((v, j) => v + ((q[j] - v) * (s + 0.5)) / 3),
          c = a + s * 2.1 + k
        b.face([m, [m[0] + cos(c) * 0.07, m[1] + 0.03, m[2] + sin(c) * 0.07], [m[0] + cos(c) * 0.05, m[1] + 0.09, m[2] + sin(c) * 0.05]], hex(0x6f8a3e), CLOTH)
      }
      p = q
    }
  }
}
// A rounded bush: leaves over a dome of twigs, with or without flowers.
function mound(b, seed, leaf, flower, wide, tall, n) {
  const r = rng(seed)
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996,
      k = (i + 0.5) / n,
      up = Math.asin(1 - k * 0.98),
      // Most leaves are outside, but the inside is not hollow.
      q = i % 4 ? 0.76 + 0.3 * r() : 0.3 + 0.4 * r(),
      p = [cos(a) * cos(up) * wide * q, 0.04 + sin(up) * tall * q, sin(a) * cos(up) * wide * q],
      c = a + (r() - 0.5) * 2,
      l = 0.062 * (0.7 + 0.6 * r()) * (1 + wide) * sqrt(300 / n),
      w = l * 0.42,
      e = [p[0] + cos(c) * l * 0.8, p[1] + l * (0.2 + 0.6 * r()), p[2] + sin(c) * l * 0.8],
      m = p.map((v, j) => (v + e[j]) / 2),
      f = [p, [m[0] - sin(c) * w, m[1], m[2] + cos(c) * w], e, [m[0] + sin(c) * w, m[1], m[2] - cos(c) * w]]
    b.face(f, leaf, CLOTH)
    b.face([...f].reverse(), leaf, CLOTH)
    if (flower && i % 3 === 0 && k < 0.8) bloom(b, e[0] * 1.04, e[1] + 0.03, e[2] * 1.04, (0.03 + 0.022 * wide) * sqrt(300 / n), flower)
  }
  for (let i = 0; i < 5; i++) b.tube([0, -0.05, 0], [wide * 0.4 * cos(i * 1.3), tall * 0.5, wide * 0.4 * sin(i * 1.3)], 0.016, 0.006, wood[1], CLOTH, 4)
}
function fern(b, seed) {
  const r = rng(seed)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996 + r(),
      long = 0.62 + 0.2 * r(),
      rise = 0.75 + 0.35 * r(),
      dx = cos(a),
      dz = sin(a),
      c = i % 2 ? hex(0x5b7a34) : hex(0x6c8a3a),
      at = (t) => [dx * long * t, 0.02 + long * (rise * t - 0.85 * t * t), dz * long * t]
    for (let k = 1; k < 8; k++) {
      const t = k / 8,
        p = at(t),
        e = at(t + 0.07),
        w = 0.17 * sin(PI * (0.12 + 0.86 * t)) ** 0.8
      for (const s of [-1, 1]) {
        const f = [p, e, [e[0] - dz * w * s + dx * 0.03, e[1] - 0.03, e[2] + dx * w * s + dz * 0.03]]
        b.face(f, c, CLOTH)
        b.face([...f].reverse(), c, CLOTH)
      }
    }
  }
}
// A clump of flower spikes: lupine, paintbrush.
function spikes(b, color, seed) {
  const r = rng(seed)
  blades(b, 9, 0.3, 0.02, [0.3, 1.2], hex(0x6a8440), seed)
  for (let i = 0; i < 12; i++) {
    const a = i * 2.39996,
      out = 0.05 + 0.24 * sqrt(i / 12),
      h = 0.3 + 0.24 * r(),
      x = cos(a) * out,
      z = sin(a) * out
    b.tube([x * 0.5, 0, z * 0.5], [x, h, z], 0.006, 0.004, hex(0x6a8440), CLOTH, 3)
    b.tube([x, h - 0.2, z], [x, h - 0.1, z], 0.013, 0.018, color, CLOTH, 5)
    b.tube([x, h - 0.1, z], [x * 1.02, h + 0.06, z * 1.02], 0.018, 0.003, color, CLOTH, 5)
  }
}
export const kinds = [
  // step: metres between squares; share: how many squares hold one; reach: how
  // far out they are drawn, by graphics level; size: smallest and largest.
  // dry or wet: which ground it likes. solid, tall: he can run into it. far:
  // from how many metres on a plainer copy will do.
  { name: 'saguaro', dry: true, tall: [6.4, 5.2, 7.4], step: 26, share: 0.62, reach: [300, 420, 560, 760], size: [0.62, 1.25], clump: 0.55, steep: 1.05, solid: 0.33, high: 2050, builds: [0, 1, 2].map((k) => (b, fine) => saguaro(b, k, fine)), far: 85 },
  {
    name: 'organ', dry: true, step: 31, share: 0.4, reach: [200, 280, 360, 480], size: [0.7, 1.25], clump: 0.6, steep: 1.0, solid: 0.9, tall: [4.2, 3.4], high: 1700, far: 85,
    builds: [0, 1].map((k) => (b, fine) => organ(b, k, fine)),
  },
  { name: 'cholla', dry: true, step: 8, share: 0.4, reach: [70, 95, 120, 155], size: [0.7, 1.5], clump: 0.6, steep: 1.05, builds: [0, 1].map((k) => (b) => cholla(b, k)) },
  { name: 'ocotillo', dry: true, step: 17, share: 0.42, reach: [120, 160, 200, 260], size: [0.7, 1.3], clump: 0.5, steep: 1.1, builds: [ocotillo] },
  {
    name: 'yucca', dry: true, step: 9, share: 0.4, reach: [80, 110, 140, 180], size: [0.7, 1.35], clump: 0.35, steep: 1.1,
    builds: [
      (b) => blades(b, 34, 0.72, 0.032, [0.25, 1.35], hex(0x7f8f58), 3, straw),
      (b) => {
        blades(b, 30, 0.66, 0.036, [0.2, 1.3], hex(0x73855a), 8, straw)
        b.tube([0, 0.2, 0], [0.05, 2.3, 0.02], 0.022, 0.012, straw, CLOTH, 5)
        for (let i = 0; i < 9; i++) bloom(b, 0.05 + 0.07 * cos(i * 2.4), 1.6 + i * 0.075, 0.07 * sin(i * 2.4), 0.06, hex(0xe9dfc0))
      },
    ],
  },
  {
    name: 'sage', dry: true, step: 3.4, share: 0.52, reach: [38, 52, 66, 84], size: [0.55, 1.5], clump: 0.7, steep: 1.15,
    builds: [0, 1, 2].map((k) => (b) => {
      const r = rng(k * 17 + 5)
      // Twigs from the middle, each with a few narrow leaves towards its end.
      for (let i = 0; i < 46; i++) {
        const a = i * 2.39996,
          k01 = sqrt((i + 0.5) / 46),
          up = 1.45 - 1.15 * k01 * (0.8 + 0.3 * r()),
          l = (0.42 + 0.14 * r()) * (1 - 0.12 * k01),
          dx = cos(a) * cos(up),
          dz = sin(a) * cos(up),
          dy = sin(up),
          c = sage[floor(r() * 3)]
        for (let q = 0; q < 3; q++) {
          const t = 0.62 + q * 0.19,
            p = [dx * l * t, dy * l * t, dz * l * t],
            b0 = a + (q - 1) * 1.5 + r(),
            w = 0.022 + 0.012 * r(),
            e = 0.085 + 0.05 * r(),
            f = [[p[0] - sin(b0) * w, p[1], p[2] + cos(b0) * w], [p[0] + sin(b0) * w, p[1], p[2] - cos(b0) * w], [p[0] + cos(b0) * e * 0.7 + dx * e, p[1] + e * (0.5 + dy * 0.6), p[2] + sin(b0) * e * 0.7 + dz * e]]
          b.face(f, c, CLOTH)
          b.face([...f].reverse(), c, CLOTH)
        }
      }
      for (let i = 0; i < 4; i++) b.tube([0, -0.05, 0], [0.22 * cos(i * 1.7), 0.3, 0.22 * sin(i * 1.7)], 0.018, 0.008, wood[1], CLOTH, 4)
    }),
  },
  {
    name: 'pear', dry: true, step: 9, share: 0.36, reach: [60, 80, 105, 135], size: [0.8, 2.1], clump: 0.4, steep: 1.05,
    builds: [
      (b) => {
        const r = rng(41)
        const pad = (x, y, z, a, tilt, s, depth) => {
          const n = 9,
            ring = (k, o) => Array.from({ length: n }, (_, i) => {
              const t = (i / n) * 2 * PI,
                u = s * 0.62 * k * cos(t),
                v = s * (0.92 + k * 0.9 * sin(t))
              return [x + u * cos(a) + (v * sin(tilt) + o) * sin(a), y + v * cos(tilt), z - u * sin(a) + (v * sin(tilt) + o) * cos(a)]
            })
          b.face(ring(1, 0.025), depth % 2 ? green : pale, CLOTH)
          b.face(ring(1, -0.025).reverse(), depth % 2 ? green : pale, CLOTH)
          if (depth < 2) for (const e of [-1, 1]) if (r() < 0.86) pad(x + s * 0.4 * e * cos(a) + s * 1.55 * sin(tilt) * sin(a), y + s * 1.55 * cos(tilt), z - s * 0.4 * e * sin(a) + s * 1.55 * sin(tilt) * cos(a), a + (r() - 0.5) * 1.6, tilt + (r() - 0.5) * 0.9, s * 0.84, depth + 1)
          else for (let i = 0; i < 2; i++) bloom(b, x + s * 0.3 * (i - 0.5) * cos(a) + s * 1.85 * sin(tilt) * sin(a), y + s * 1.85 * cos(tilt), z + s * 1.85 * sin(tilt) * cos(a), 0.035, hex(0xc93a56))
        }
        for (let i = 0; i < 4; i++) pad(0.2 * cos(i * 1.7), -0.03, 0.2 * sin(i * 1.7), i * 1.3, (i % 2 ? 1 : -1) * 0.25, 0.17, 0)
      },
    ],
  },
  {
    name: 'barrel', dry: true, step: 10, share: 0.3, reach: [50, 70, 90, 110], size: [0.6, 1.5], clump: 0.3, steep: 1.1,
    builds: [
      (b) => {
        stem(b, Array.from({ length: 8 }, (_, i) => [0, -0.05 + i * 0.09]), (t) => 0.24 * sqrt(max(0.03, 1 - (t * 1.05 - 0.38) ** 2 * 2.4)), 9, hex(0x6f8048), 0.8)
        for (let i = 0; i < 6; i++) bloom(b, 0.09 * cos(i), 0.6, 0.09 * sin(i), 0.045, hex(0xe8b23a))
      },
    ],
  },
  {
    // Brittlebush: a low silver mound covered in daisies.
    name: 'brittle', dry: true, step: 5.2, share: 0.34, reach: [48, 64, 82, 105], size: [0.6, 1.5], clump: 0.8, steep: 1.15,
    builds: [0xe8b52c, 0xd8542e].map((c, k) => (b) => mound(b, 31 + k, hex(0x8f9a78), hex(c), 0.4, 0.34, 130)),
  },
  {
    // Shoulder high, dark leaves, some of it in flower.
    name: 'thicket', wet: true, far: 34, step: 5.6, share: 0.5, reach: [80, 110, 140, 180], size: [0.7, 2.2], clump: 0.6, steep: 1.2,
    builds: [[0x4c6a2c], [0x3f5c2a, 0xe9dfe6], [0x46622c, 0xc9466f]].map(([leaf, c], k) => (b, fine) => mound(b, 57 + k, hex(leaf), c && hex(c), 0.85, 0.95, fine ? 320 : 60)),
  },
  { name: 'fern', wet: true, step: 2.7, share: 0.5, reach: [32, 44, 58, 74], size: [0.7, 1.7], clump: 0.6, steep: 1.2, builds: [5, 9].map((seed) => (b) => fern(b, seed)) },
  { name: 'flowers', wet: true, step: 3.1, share: 0.42, reach: [34, 46, 60, 78], size: [0.7, 1.4], clump: 0.85, steep: 1.1, builds: [0x6a5aa8, 0xb8472f, 0xd2b04a].map((c, k) => (b) => spikes(b, hex(c), 71 + k)) },
  { name: 'grass', dry: true, step: 2.6, share: 0.46, reach: [30, 42, 55, 70], size: [0.5, 1.2], clump: 0.5, steep: 1.2, builds: [(b) => blades(b, 16, 0.5, 0.012, [0.7, 1.4], straw, 12), (b) => blades(b, 12, 0.42, 0.013, [0.5, 1.3], hex(0xa9935a), 23)] },
]
// Four numbers for a square, the same every time.
function hash(i, j, k) {
  let h = Math.imul(i * 374761393 + j * 668265263 + k * 1274126177, 1103515245)
  h ^= h >>> 15
  const r = rng(h | 0)
  r()
  return r
}
const noise = (x, z, w) => {
  const i = floor(x / w),
    j = floor(z / w),
    u = smooth(0, 1, x / w - i),
    v = smooth(0, 1, z / w - j),
    at = (a, b) => hash(i + a, j + b, 77)()
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v
}
// The plant in square (i, j), or null. `river` is the path of the water.
// `lush(x, z)` says how green the ground is, 0 to 1.
export function planted(kind, k, i, j, world, river, lush) {
  const r = hash(i, j, k + 1),
    x = (i + r()) * kind.step,
    z = (j + r()) * kind.step
  if (r() > kind.share * (1 - kind.clump + 2 * kind.clump * noise(x, z, 62 + k * 23)) || redland(x, z) < 0.8) return null
  const y = world.height(x, z)
  if (y < 4 || y > (kind.high ?? 1e9)) return null
  // A sharp choice between dry and green, but never along a straight border.
  const wet = lush(x, z) + (r() - 0.5) * 0.3
  if (kind.dry ? wet > 0.42 : wet < 0.46) return null
  const slope = hypot(world.height(x + 1.5, z) - world.height(x - 1.5, z), world.height(x, z + 1.5) - world.height(x, z - 1.5)) / 3
  if (slope > kind.steep) return null
  for (const f of fields) if (hypot(x - f.x, z - f.z) < 40) return null
  if (river.near(x, z) < (kind.solid ? 20 : kind.wet ? 6 : 10)) return null
  const [a, b] = kind.size
  return { x, y: y - 0.06 - slope * 0.12, z, yaw: r() * 6.283, size: a + (b - a) * r() ** 1.4, pick: floor(r() * kind.builds.length), tone: 0.82 + 0.36 * r() }
}
// Distance to the river, by 60 m squares.
export function riverside(points) {
  const map = new Map()
  for (const [x, z] of points)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const k = (floor(x / 60) + i) * 4096 + floor(z / 60) + j
        if (!map.has(k)) map.set(k, [])
        map.get(k).push(x, z)
      }
  return {
    near(x, z) {
      let d = 60
      const l = map.get(floor(x / 60) * 4096 + floor(z / 60))
      if (l) for (let i = 0; i < l.length; i += 2) d = min(d, hypot(l[i] - x, l[i + 1] - z))
      return d
    },
  }
}
export function addDesert(scene, world, maps, shadows, points) {
  const cover = lightProbe(maps.cover, 3),
    lush = (x, z) => cover((x - X0) / SPAN, (z - Z0) / SPAN),
    river = riverside(points),
    level = world.quality,
    uniforms = { ...air, ...shadows.uniforms, detail: { value: maps.detail }, relief: { value: maps.relief }, slopes: { value: null }, farSlopes: { value: null } },
    vertexShader = `attribute vec3 paint;attribute vec4 spot;attribute vec2 more;varying vec3 P,N,C;varying float up;
      void main(){float c=cos(spot.w),s=sin(spot.w);vec3 v=position*more.x;v=vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z);N=vec3(c*normal.x+s*normal.z,normal.y,-s*normal.x+c*normal.z);
      P=v+spot.xyz;C=paint*more.y;up=position.y;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
    material = new T.ShaderMaterial({
      uniforms,
      defines: { LEVEL: level },
      vertexShader,
      fragmentShader: `varying vec3 P,N,C;varying float up;${airGLSL}${surfaceGLSL}${shadows.glsl}
        void main(){vec3 n=normalize(N),v=normalize(cameraPosition-P);if(dot(n,v)<0.)n=-n;float dist=distance(P,cameraPosition);
        vec3 site=siteLight(P.xz);float shadow=ridgeShade(P,n,dist);
        vec3 c=C*(.86+.28*texture2D(drift,P.xz*.7+P.y*.31).a);
        c=lit(c,normalize(n+vec3(0.,.25,0.)),P,site,shadow,.45+.55*smoothstep(0.,.35,up),cameraPosition,.9);
        // Thin leaves let some light through.
        c+=C*sunColor*site.x*shadow*.16*max(dot(-v,sunDir),0.);
        gl_FragColor=vec4(haze(c,P,cameraPosition),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }),
    depth = new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: 'void main(){gl_FragColor=vec4(1.);}' })
  const crowd = (build, most, cast, reach) => {
    const b = new Builder()
    build(b)
    const g = new T.InstancedBufferGeometry().copy(meshOf(b)),
      spot = new T.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(T.DynamicDrawUsage),
      more = new T.InstancedBufferAttribute(new Float32Array(most * 2), 2).setUsage(T.DynamicDrawUsage)
    g.setAttribute('spot', spot)
    g.setAttribute('more', more)
    g.instanceCount = 0
    const mesh = new T.Mesh(g, material)
    mesh.frustumCulled = false
    mesh.visible = false
    scene.add(mesh)
    if (cast) shadows.add(mesh, depth, reach)
    return { mesh, spot, more, most, n: 0 }
  }
  const sets = kinds.map((kind, k) => {
    const reach = kind.reach[level],
      most = Math.ceil(((PI * reach * reach) / kind.step ** 2) * min(1, kind.share * 1.5)) + 8
    return {
      kind,
      k,
      reach,
      cells: new Map(),
      near: kind.builds.map((f) => crowd((b) => f(b, true), kind.solid ? 60 : most, !['grass', 'flowers', 'fern'].includes(kind.name), kind.solid ? 2 : 1)),
      far: kind.far ? kind.builds.map((f) => crowd((b) => f(b, false), most, !!kind.solid, 2)) : null,
      at: [1e9, 1e9],
    }
  })
  const put = (c, p) => {
    if (c.n >= c.most) return
    c.spot.setXYZW(c.n, p.x, p.y, p.z, p.yaw)
    c.more.setXY(c.n++, p.size, p.tone)
  }
  function update(camera) {
    const { x, y, z } = camera.position
    // Nothing of this grows on the green side of the mountain.
    const away = redland(x, z) < 0.5 && redland(x + 700, z) < 0.5
    for (const s of sets) {
      const all = [...s.near, ...(s.far ?? [])]
      if (away) {
        for (const c of all) c.mesh.visible = false
        s.at = [1e9, 1e9]
        continue
      }
      const { kind, reach, cells } = s
      if (hypot(s.at[0] - x, s.at[1] - z) < min(kind.step * 1.5, reach * 0.09)) continue
      s.at = [x, z]
      for (const c of all) c.n = 0
      const r = Math.ceil(reach / kind.step),
        ci = floor(x / kind.step),
        cj = floor(z / kind.step)
      // From high up the small things cannot be seen at all.
      if (y - world.height(x, z) < reach * 1.2)
        for (let i = ci - r; i <= ci + r; i++)
          for (let j = cj - r; j <= cj + r; j++) {
            const key = i * 16384 + j
            let p = cells.get(key)
            if (p === undefined) cells.set(key, (p = planted(kind, s.k, i, j, world, river, lush)))
            if (!p) continue
            const d = hypot(p.x - x, p.z - z)
            if (d > reach) continue
            // They are smaller towards the edge, so none pops up.
            const q = d > reach * 0.8 ? { ...p, size: p.size * (1 - smooth(reach * 0.8, reach, d) * 0.9) } : p
            put((s.far && (d > kind.far || (kind.solid && s.near[p.pick].n >= 60)) ? s.far : s.near)[p.pick], q)
          }
      if (cells.size > 30000) cells.clear()
      for (const c of all) {
        c.mesh.geometry.instanceCount = c.n
        c.mesh.visible = c.n > 0
        for (const a of [c.spot, c.more]) {
          a.clearUpdateRanges()
          a.addUpdateRange(0, c.n * a.itemSize)
          a.needsUpdate = true
        }
      }
    }
  }
  // Cacti he can run into, near a point: [plant, height, radius].
  const solids = sets.filter((s) => s.kind.solid)
  function around(x, z, reach) {
    const out = []
    for (const { kind, k, cells } of solids)
      for (let i = floor((x - reach) / kind.step); i <= floor((x + reach) / kind.step); i++)
        for (let j = floor((z - reach) / kind.step); j <= floor((z + reach) / kind.step); j++) {
          const key = i * 16384 + j
          let p = cells.get(key)
          if (p === undefined) cells.set(key, (p = planted(kind, k, i, j, world, river, lush)))
          if (p) out.push([p, kind.tall[p.pick] * p.size, kind.solid * p.size])
        }
    return out
  }
  return {
    update,
    collide(x, y, z) {
      if (x < 1900) return false
      for (const [p, h, w] of around(x, z, 1.5)) if (y < p.y + h && hypot(p.x - x, p.z - z) < w + 0.1) return true
      return false
    },
    getColliders: (x, y, z, radius = 30) =>
      x < 1900 ? [] : around(x, z, radius).map(([p, h, r]) => ({ x: p.x, y: p.y + h / 2, z: p.z, r, hy: h / 2, shape: 'cylinder' })),
  }
}
