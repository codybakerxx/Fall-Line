import { Builder, CLOTH, hex } from './build.js'
import { noise, riverside, scatter, sow } from './plants.js'
import { DEEP, SPAN, X0, Z0, clamp, fields, highland, rng, smooth } from './world.js'

// What grows on the Fourteeners. In the meadows: bunch grass, columbine,
// paintbrush, sunflowers, larkspur, fleabane, cow parsnip and false hellebore.
// Along the creeks: willows and marsh marigolds. On the bare heights: cushions
// of pink campion and blue forget-me-not between the stones. In the woods:
// whortleberry and fallen trunks. plants.js finds each its place.
const { cos, sin, PI, floor, hypot, max, min, sqrt } = Math
const TURN = 2.39996
const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const greens = [0x5f7a34, 0x72893e, 0x4f6b30, 0x86964a].map(hex),
  straw = hex(0xb9a565),
  stalk = hex(0x6d8440)

// A curved blade or leaf: `w` is half its width at the widest, `fat` where that is.
function leaf(b, x, y, z, a, up, long, w, low, tip, { bend = 0.9, steps = 2, fat = 0.35, fold = 0 } = {}) {
  const dx = cos(a),
    dz = sin(a)
  let p = [x, y, z],
    rise = up,
    last = null
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      wide = w * (t < fat ? 0.45 + 0.55 * sin(((t / fat) * PI) / 2) : cos((((t - fat) / (1 - fat)) * PI) / 2)),
      c = mixed(low, tip, t),
      row = [[p[0] - dz * wide, p[1] + fold * wide, p[2] + dx * wide], [p[0] + dz * wide, p[1] + fold * wide, p[2] - dx * wide], c]
    if (last) {
      if (i === steps) b.face([last[0], last[1], p], [last[2], last[2], c], CLOTH)
      else b.face([last[0], last[1], row[1], row[0]], [last[2], last[2], c, c], CLOTH)
    }
    last = row
    p = [p[0] + (dx * cos(rise) * long) / steps, p[1] + (sin(rise) * long) / steps, p[2] + (dz * cos(rise) * long) / steps]
    rise -= bend / steps
  }
}
// A stem as a thin strip that shows some width from every side.
function stem(b, from, to, w, color, fine) {
  const L = hypot(to[0] - from[0], to[2] - from[2]) || 1,
    sides = fine ? [0, 1.57] : [0.8]
  for (const a of sides) {
    const u = cos(a) * w,
      v = sin(a) * w
    b.face([[from[0] - u, from[1], from[2] - v], [from[0] + u, from[1], from[2] + v], [to[0] + u * 0.7, to[1], to[2] + v * 0.7], [to[0] - u * 0.7, to[1], to[2] - v * 0.7]], color, CLOTH)
  }
  return L
}
// Two directions across the way a flower looks.
function across(n) {
  const k = hypot(...n),
    f = n.map((v) => v / k),
    s = hypot(f[0], f[2]) || 1e-3,
    u = [f[2] / s, 0, -f[0] / s]
  return [f, u, [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]]]
}
// A ring of petals round `at` that opens towards n. cup: how far they fold up.
function petals(b, at, n, count, r, w, cup, low, tip, { turn = 0, point = 0.62, back = 0 } = {}) {
  const [f, u, v] = across(n),
    put = (a, d, h) => at.map((p, i) => p + (u[i] * cos(a) + v[i] * sin(a)) * d + f[i] * h)
  for (let i = 0; i < count; i++) {
    const a = turn + (i / count) * 2 * PI,
      d = r * (1 - 0.35 * cup),
      m = Math.atan2(w, d * point)
    b.face([put(a, 0, back), put(a - m, d * point, back + cup * r * 0.42), put(a, d, back + cup * r * 0.85), put(a + m, d * point, back + cup * r * 0.42)], [low, tip, tip, tip], CLOTH)
  }
}
// A round disc that looks towards n, brighter or darker in the middle.
function disc(b, at, n, r, rim, middle, sides = 6, dome = 0.3) {
  const [f, u, v] = across(n),
    top = at.map((p, i) => p + f[i] * r * dome)
  for (let i = 0; i < sides; i++) {
    const c = (k) => at.map((p, j) => p + (u[j] * cos((k / sides) * 2 * PI) + v[j] * sin((k / sides) * 2 * PI)) * r)
    b.face([top, c(i), c(i + 1)], [middle, rim, rim], CLOTH)
  }
}
// The plain copy is every other blade of the fine one, twice as wide, so that
// nothing jumps when one takes over from the other.
function tuft(b, seed, n, long, w, low, tip, fine) {
  const r = rng(seed)
  for (let i = 0; i < n; i++) {
    const a = i * TURN + r(),
      k = sqrt((i + 0.5) / n),
      [p, q, s] = [r(), r(), r()]
    if (fine || !(i & 1)) leaf(b, 0.05 * k * cos(a), -0.03, 0.05 * k * sin(a), a, 1.5 - 0.75 * k, long * (0.65 + 0.5 * p), w * (fine ? 1 : 1.9) * (0.8 + 0.5 * q), low, mixed(tip, straw, s * 0.45), { bend: 0.5 + 0.9 * k, steps: 2, fat: 0.2 })
  }
}
// Leaves of columbine: three round lobes on a thin stalk.
function lobes(b, r, n, wide, tall, color, fine) {
  for (let i = 0; i < n; i++) {
    const a = i * TURN,
      k = sqrt((i + 0.5) / n),
      x = cos(a) * wide * k,
      z = sin(a) * wide * k,
      y = tall * (1 - 0.6 * k * k) * (0.8 + 0.3 * r()),
      c = mixed(color, hex(0x8fa870), 0.5 * r()),
      s = 0.052 * (0.8 + 0.4 * r()) * (fine ? 1 : 1.5)
    if (fine) for (const o of [-0.75, 0, 0.75]) leaf(b, x, y, z, a + o * 1.5, 0.15, s * 1.25, s * 0.42, mixed(c, greens[2], 0.35), c, { bend: 0.5, steps: 2, fat: 0.6 })
    else leaf(b, x, y, z, a, 0.15, s * 1.2, s * 0.8, c, c, { bend: 0.4, steps: 1, fat: 0.6 })
  }
}
function columbine(b, seed, fine) {
  const r = rng(seed),
    blue = hex(0x7f93e0),
    pale = hex(0xb9c3f0),
    white = hex(0xf4f3ec),
    gold = hex(0xe9c13c)
  lobes(b, rng(seed + 500), fine ? 22 : 12, 0.30, 0.17, hex(0x6f8f5c), fine)
  for (let i = 0; i < 9; i++) {
    const a = i * TURN + 0.6 * r(),
      out = 0.05 + 0.27 * sqrt(i / 9),
      h = 0.34 + 0.2 * r(),
      at = [cos(a) * out, h, sin(a) * out],
      n = [cos(a) * 0.55 + 0.5, 0.75, sin(a) * 0.55 - 0.3]
    stem(b, [at[0] * 0.4, 0.02, at[2] * 0.4], at, 0.0035, stalk, fine)
    b.heads?.push([at, i % 3 ? mixed(blue, pale, 0.45) : white, 0.05])
    if (fine) {
      petals(b, at, n, 5, 0.062, 0.017, 0.12, pale, blue, { point: 0.5 })
      petals(b, at, n, 5, 0.036, 0.014, 0.75, white, white, { turn: 0.63, point: 0.7, back: 0.003 })
      disc(b, at.map((v, k) => v + n[k] * 0.016), n, 0.009, gold, gold, 4, 0.8)
      // The long spurs that trail behind.
      const [f] = across(n)
      for (let k = 0; k < 3; k++) stem(b, at, at.map((v, j) => v - f[j] * 0.05 + (j === 1 ? 0 : 0.014 * cos(k * 2.1 + j))), 0.0025, blue, false)
    } else {
      petals(b, at, n, 5, 0.066, 0.02, 0.1, blue, blue, { point: 0.5 })
      disc(b, at.map((v, k) => v + n[k] * 0.006), n, 0.03, white, mixed(white, gold, 0.4), 4, 0.4)
    }
  }
}
// Torches of bright leaves on a dozen stalks.
function paintbrush(b, seed, colors, fine) {
  const r = rng(seed)
  for (let i = 0; i < 11; i++) {
    const a = i * TURN,
      out = 0.04 + 0.20 * sqrt(i / 11),
      h = 0.22 + 0.2 * r(),
      x = cos(a) * out,
      z = sin(a) * out,
      c = colors[floor(r() * colors.length)],
      deep = mixed(c, hex(0x6a2030), 0.35)
    stem(b, [x * 0.5, 0, z * 0.5], [x, h, z], 0.004, hex(0x7a7a44), fine)
    b.heads?.push([[x, h - 0.01, z], c, 0.036])
    for (let k = 0; k < (fine ? 4 : 2); k++) leaf(b, x * (0.55 + 0.1 * k), h * (0.15 + 0.17 * k), z * (0.55 + 0.1 * k), a + k * 2.2, 0.9, 0.09, 0.008, greens[2], greens[1], { bend: 0.4, steps: 1 })
    const rows = fine ? 4 : 2,
      n = fine ? 5 : 3
    for (let k = 0; k < rows; k++)
      for (let q = 0; q < n; q++) {
        const t = k / rows,
          long = 0.052 * (1 - 0.35 * t) * (fine ? 1 : 1.35)
        leaf(b, x, h - 0.055 + 0.085 * t, z, q * (6.283 / n) + k * 0.7 + i, 0.75 + 0.55 * t, long, long * (fine ? 0.2 : 0.34), deep, c, { bend: -0.2, steps: 1, fat: 0.6 })
      }
  }
}
// Tall sunflowers. All of them look towards the morning sun.
function sunflowers(b, seed, n, tall, size, fine) {
  const r = rng(seed),
    gold = hex(0xf2b417),
    light = hex(0xf7cf3f)
  const r2 = rng(seed + 500)
  for (let i = 0; i < (fine ? 16 : 9); i++) {
    const a = i * TURN,
      k = 0.05 + 0.25 * sqrt(i / 16)
    leaf(b, cos(a) * k * 0.5, 0, sin(a) * k * 0.5, a, 1.15 - 0.4 * k, tall * (0.4 + 0.25 * r2()), 0.03 * (fine ? 1 : 1.4), greens[2], greens[1], { bend: 0.9, steps: fine ? 3 : 2, fat: 0.4 })
  }
  for (let i = 0; i < n; i++) {
    const a = i * TURN + r() * 0.8,
      out = 0.04 + 0.26 * sqrt(i / n),
      h = tall * (0.72 + 0.34 * r()),
      at = [cos(a) * out, h, sin(a) * out],
      look = [0.75 + 0.35 * (r() - 0.5), 0.62, -0.42 + 0.35 * (r() - 0.5)],
      s = size * (0.8 + 0.35 * r())
    stem(b, [at[0] * 0.45, 0, at[2] * 0.45], at, 0.0055, stalk, fine)
    b.heads?.push([at, r2() < 0.5 ? gold : light, s * 0.85])
    if (fine) petals(b, at, look, 12, s, s * 0.15, -0.06, gold, light, { point: 0.6 })
    else petals(b, at, look, 8, s, s * 0.2, -0.05, gold, light, { point: 0.6 })
    // Green behind, for whoever comes from the west.
    disc(b, at.map((v, k) => v - look[k] * 0.006), look.map((v) => -v), s * 0.46, greens[1], greens[2], fine ? 7 : 5, 0.3)
    disc(b, at.map((v, k) => v + look[k] * 0.005), look, s * 0.34, hex(0x9a6414), hex(0x6b3d12), fine ? 7 : 4, 0.45)
  }
}
// Spires of small blue flowers: larkspur in the open, bluebells by the water.
function spires(b, seed, colors, tall, fine) {
  const r = rng(seed)
  for (let i = 0; i < 12; i++) {
    const a = i * TURN
    leaf(b, 0, 0, 0, a, 1.1 - 0.05 * i, tall * 0.42, 0.024, greens[2], greens[0], { bend: 0.8, steps: 2, fat: 0.5 })
  }
  for (let i = 0; i < 9; i++) {
    const a = i * TURN + 0.5,
      out = 0.03 + 0.17 * sqrt(i / 9),
      h = tall * (0.7 + 0.4 * r()),
      x = cos(a) * out,
      z = sin(a) * out
    stem(b, [x * 0.5, 0, z * 0.5], [x, h, z], 0.0045, stalk, fine)
    const n = fine ? 13 : 6,
      rk = rng(seed * 31 + i)
    for (let k = 0; k < n; k++) {
      const t = k / n,
        q = k * TURN,
        y = h * (0.46 + 0.56 * t),
        s = 0.03 * (1.05 - 0.75 * t) * (fine ? 1 : 1.6),
        c = colors[floor(rk() * colors.length)],
        g = [cos(q), 0.35, sin(q)],
        lean = 0.5 + 0.5 * (0.46 + 0.56 * t),
        p = [x * lean + cos(q) * s * 0.6, y, z * lean + sin(q) * s * 0.6]
      petals(b, p, g, fine ? 4 : 3, s, s * 0.45, 0.35, mixed(c, hex(0xe8e4f4), 0.25), c, { turn: rk() * 3 })
      if (k % 3 === 1) b.heads?.push([p, mixed(c, hex(0xe8e4f4), 0.22), 0.034 * (1.05 - 0.4 * t)])
    }
  }
}
// Fleabane and asters: thin rays round a yellow button, low and by the dozen.
function daisies(b, seed, ray, n, tall, size, fine) {
  const r = rng(seed),
    gold = hex(0xdba51f)
  for (let i = 0; i < 14; i++) leaf(b, 0, 0, 0, i * TURN, 0.9 - 0.03 * i, 0.13 + 0.05 * r(), 0.009, greens[2], greens[0], { bend: 0.7, steps: 1 })
  for (let i = 0; i < n; i++) {
    const a = i * TURN,
      out = 0.24 * sqrt((i + 0.3) / n),
      h = tall * (0.75 + 0.4 * r()) * (1 - 0.35 * (i / n)),
      at = [cos(a) * out, h, sin(a) * out],
      look = [cos(a) * 0.35 + 0.35, 1, sin(a) * 0.35 - 0.2],
      s = size * (0.85 + 0.3 * r())
    stem(b, [at[0] * 0.5, 0, at[2] * 0.5], at, 0.003, stalk, false)
    b.heads?.push([at, ray, s])
    petals(b, at, look, fine ? 13 : 6, s, s * (fine ? 0.12 : 0.34), 0.06, mixed(ray, hex(0xffffff), 0.35), ray, { point: 0.65 })
    disc(b, at.map((v, k) => v + look[k] * 0.004), look, s * 0.34, gold, hex(0xf0c445), fine ? 6 : 4, 0.5)
  }
}
// Cow parsnip: white plates of tiny flowers on ribs, over leaves as big as a hand.
function parsnip(b, seed, fine) {
  const r = rng(seed),
    cream = hex(0xeeeadb)
  for (let i = 0; i < 9; i++) leaf(b, 0, 0.04, 0, i * TURN, 0.95 - 0.05 * i, 0.42 + 0.12 * r(), 0.13, greens[2], greens[0], { bend: 1.1, steps: fine ? 3 : 2, fat: 0.6, fold: 0.25 })
  for (let i = 0; i < 4; i++) {
    const a = i * TURN,
      out = 0.05 + 0.16 * (i / 4),
      h = 0.95 - 0.12 * i + 0.1 * r(),
      top = [cos(a) * out, h, sin(a) * out],
      m = fine ? 11 : 5
    stem(b, [0, 0, 0], top, 0.009, hex(0x7f9550), true)
    b.heads?.push([[top[0], top[1] + 0.045, top[2]], mixed(cream, hex(0xa9b98a), 0.2), 0.1])
    for (let k = 0; k < m; k++) {
      const q = k * TURN,
        d = 0.095 * sqrt(k / m),
        p = [top[0] + cos(q) * d, top[1] + 0.055 - d * 0.22, top[2] + sin(q) * d]
      if (fine) stem(b, top, p, 0.002, stalk, false)
      disc(b, p, [cos(q) * d * 2, 1, sin(q) * d * 2], fine ? 0.026 : 0.042, mixed(cream, hex(0xa9b98a), 0.35), cream, 5, 0.25)
    }
  }
}
// False hellebore: a single stalk wrapped in broad pleated leaves.
function hellebore(b, seed, fine) {
  const r = rng(seed)
  for (let i = 0; i < 13; i++) {
    const t = i / 13,
      a = i * TURN + 0.3 * r()
    leaf(b, 0.02 * cos(a), 0.05 + 0.75 * t, 0.02 * sin(a), a, 1.05 + 0.25 * t, 0.34 * (1 - 0.5 * t), 0.075 * (1 - 0.45 * t), hex(0x4d6e2a), hex(0x7f9a44), { bend: 1.0, steps: fine ? 3 : 2, fat: 0.45, fold: 0.45 })
  }
  stem(b, [0, 0, 0], [0.02, 0.95, 0], 0.013, hex(0x7f9a45), true)
}
// Willow: a dense grey-green mound of narrow leaves, dark inside, with hardly a
// twig to be seen.
function willow(b, seed, fine) {
  const r = rng(seed),
    n = fine ? 420 : 150,
    wide = (a) => 0.78 * (0.84 + 0.17 * sin(a * 3 + seed) + 0.09 * sin(a * 7 + seed * 2)),
    tall = (a) => 0.72 + 0.1 * sin(a * 2 + seed * 3)
  // The shade between the leaves is a dome of its own.
  const inside = [hex(0x2c3a20), hex(0x3c4c2a)],
    sides = fine ? 11 : 8,
    rows = fine ? [0, 0.32, 0.7, 1.08] : [0, 0.45, 1],
    at = (up, i) => {
      const a = ((i % sides) / sides) * 2 * PI,
        q = 0.8 * (0.94 + 0.12 * sin(i * 5.1 + up * 4))
      return [cos(a) * cos(up) * wide(a) * q, -0.06 + sin(up) * tall(a) * q + 0.06, sin(a) * cos(up) * wide(a) * q]
    }
  for (let j = 0; j < rows.length; j++)
    for (let i = 0; i < sides; i++) {
      if (j === rows.length - 1) b.face([at(rows[j], i), [0, 0.6, 0], at(rows[j], i + 1)], [inside[1], inside[1], inside[1]], CLOTH)
      else b.face([at(rows[j], i), at(rows[j + 1], i), at(rows[j + 1], i + 1), at(rows[j], i + 1)], [inside[0], inside[1], inside[1], inside[0]], CLOTH)
    }
  for (let i = 0; i < n; i++) {
    const a = i * TURN,
      k = (i + 0.5) / n,
      up = Math.asin(1 - k * 0.98),
      q = 0.8 + 0.24 * r(),
      w = wide(a),
      p = [cos(a) * cos(up) * w * q, 0.01 + sin(up) * tall(a) * q, sin(a) * cos(up) * w * q],
      c = mixed(hex(0x74895a), hex(0xaab98a), r())
    leaf(b, ...p, a + (r() - 0.5) * 2.2, up * 0.6 + 0.25 + 0.55 * r(), fine ? 0.12 : 0.17, fine ? 0.02 : 0.036, mixed(c, greens[2], 0.55 - 0.35 * q), c, { bend: 0.5, steps: 1, fat: 0.4 })
  }
}
// Bracken: fronds that arch out of one root, knee to waist high.
function fern(b, seed, fine) {
  const r = rng(seed),
    low = hex(0x46632a)
  for (let i = 0; i < 11; i++) {
    const a = i * TURN + 0.4 * r(),
      rise = 1.25 - 0.55 * (i / 11),
      long = 0.62 * (0.75 + 0.4 * r()),
      tip = mixed(hex(0x6f8f38), hex(0x8a9f4c), r()),
      dx = cos(a),
      dz = sin(a),
      steps = fine ? 9 : 4
    let p = [0.03 * dx, -0.02, 0.03 * dz],
      up = rise
    if (!fine) {
      leaf(b, ...p, a, rise, long, long * 0.2, low, tip, { bend: 1.15, steps: 3, fat: 0.42 })
      continue
    }
    for (let k = 0; k <= steps; k++) {
      const t = k / steps,
        half = long * 0.27 * sin(PI * Math.min(1, 0.16 + 0.84 * t) ** 0.8) * (k === steps ? 0.4 : 1),
        q = [p[0] + (dx * cos(up) * long) / steps, p[1] + (sin(up) * long) / steps, p[2] + (dz * cos(up) * long) / steps],
        c = mixed(low, tip, 0.3 + 0.7 * t)
      if (k > 1)
        for (const e of [-1, 1]) {
          const o = [p[0] - dz * e * half + dx * half * 0.45, p[1] - 0.16 * half + 0.02, p[2] + dx * e * half + dz * half * 0.45]
          b.face([p, q, o], [mixed(c, low, 0.4), mixed(c, low, 0.2), c], CLOTH)
        }
      else stem(b, p, q, 0.005, stalk, false)
      p = q
      up -= 1.15 / steps
    }
  }
}
function marigold(b, seed, fine) {
  const r = rng(seed),
    white = hex(0xf6f4ea),
    gold = hex(0xe6b526)
  for (let i = 0; i < 12; i++) {
    const a = i * TURN,
      k = 0.2 * sqrt(i / 12)
    disc(b, [cos(a) * k, 0.06 + 0.04 * r(), sin(a) * k], [cos(a) * 0.5, 1, sin(a) * 0.5], 0.05, greens[0], greens[2], fine ? 6 : 4, -0.2)
  }
  for (let i = 0; i < 6; i++) {
    const a = i * TURN + 1,
      k = 0.17 * sqrt(i / 6),
      at = [cos(a) * k, 0.12 + 0.05 * r(), sin(a) * k],
      n = [cos(a) * 0.4, 1, sin(a) * 0.4]
    stem(b, [at[0], 0, at[2]], at, 0.003, stalk, false)
    petals(b, at, n, fine ? 7 : 4, 0.032, fine ? 0.009 : 0.016, 0.3, white, white)
    disc(b, at.map((v, j) => v + n[j] * 0.005), n, 0.011, gold, gold, 4, 0.5)
  }
}
// A cushion no higher than a thumb, full of stars.
function cushion(b, seed, color, eye, fine) {
  const r = rng(seed),
    n = 7,
    at = (a, k) => [cos(a) * 0.19 * k, 0.055 * (1 - k * k) - 0.008, sin(a) * 0.17 * k]
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283,
      c = ((i + 1) / n) * 6.283
    b.face([[0, 0.055, 0], at(a, 0.6), at(c, 0.6)], [greens[0], greens[2], greens[2]], CLOTH)
    b.face([at(a, 0.6), at(a, 1), at(c, 1), at(c, 0.6)], greens[2], CLOTH)
  }
  for (let i = 0; i < (fine ? 34 : 14); i++) {
    const a = i * TURN,
      k = 0.95 * sqrt((i + 0.4) / (fine ? 34 : 14)),
      p = at(a, k)
    p[1] += 0.008
    petals(b, p, [cos(a) * k * 0.6, 1, sin(a) * k * 0.6], fine ? 5 : 3, fine ? 0.013 : 0.021, fine ? 0.005 : 0.013, 0.1, eye, mixed(color, hex(0xffffff), 0.25 * r()))
  }
}
// Whortleberry and low forest green.
function understory(b, seed, fine) {
  const r = rng(seed),
    n = fine ? 90 : 34
  for (let i = 0; i < n; i++) {
    const a = i * TURN,
      k = sqrt((i + 0.5) / n),
      c = mixed(hex(0x4f7030), hex(0x7f9c45), r())
    leaf(b, cos(a) * 0.42 * k, 0.05 + 0.15 * (1 - k * k) + 0.06 * r(), sin(a) * 0.42 * k, a + r() * 2, 0.4 + 0.5 * r(), fine ? 0.05 : 0.085, fine ? 0.016 : 0.028, mixed(c, greens[2], 0.5), c, { bend: 0.4, steps: 1, fat: 0.5 })
  }
}
// A grey trunk that fell long ago, with the stubs of its boughs.
const LOG = 7
function log(b, seed, fine) {
  const r = rng(seed),
    grey = hex(0x8d8478),
    dark = hex(0x5f554b),
    sides = fine ? 13 : 6,
    many = fine ? 14 : 7,
    // Ridges that run its whole length, where the bark has gone.
    ridge = Array.from({ length: sides }, () => 0.9 + 0.2 * r()),
    rings = []
  for (let i = 0; i <= many; i++) {
    const t = i / many,
      rad = 0.21 * (1 - 0.62 * t) * (1 + 0.45 * Math.exp(-t * 16)),
      bend = 0.16 * sin(t * 3.1 + seed) + 0.03 * sin(t * 17 + seed)
    rings.push(Array.from({ length: sides }, (_, k) => {
      const a = ((k + t * 1.2) / sides) * 6.283,
        q = rad * ridge[k] * (0.97 + 0.06 * r())
      return [(t - 0.5) * LOG + (i === 0 ? (r() - 0.5) * 0.12 : 0), 0.13 + 0.05 * sin(t * 5 + seed * 2) + cos(a) * q, bend + sin(a) * q]
    }))
  }
  b.loft(rings, (i) => [mixed(grey, dark, 0.2 + 0.45 * r()), CLOTH], { crease: 0.7 })
  b.face([...rings[0]].reverse(), mixed(hex(0xa58c66), dark, 0.25), CLOTH)
  const r2 = rng(seed + 500)
  for (let i = 0; i < 9; i++) {
    const t = 0.25 + 0.7 * r2(),
      a = i * TURN,
      x = (t - 0.5) * LOG,
      l = 0.2 + 0.4 * r2()
    b.tube([x, 0.15, 0], [x + 0.18, max(0.02, 0.15 + cos(a) * l), sin(a) * l], 0.024, 0.006, dark, CLOTH, fine ? 4 : 3)
  }
  // It does not sway: plants.js.
  b.n = b.n.map((v) => v * 0.5)
}
// The plainest copy keeps the flowers where they are, one dab of colour for
// each. A dab grows with the distance, so that it never gets lost between two
// pixels: plants.js.
function far(b, build) {
  const probe = new Builder()
  probe.heads = []
  build(probe)
  for (let i = 0; i < 4; i++) leaf(b, 0.1 * cos(i * TURN), 0, 0.1 * sin(i * TURN), i * TURN, 1, 0.16 + 0.5 * Math.min(0.5, probe.heads[0][0][1]) * 0.8, 0.045, greens[2], greens[i], { bend: 1, steps: 1, fat: 0.5 })
  b.puff = new Array(b.p.length).fill(0)
  probe.heads.forEach(([at, c, s], i) => {
    const [, u, v] = across([cos(i * 4.1) * 0.7 + 0.45, 0.85, sin(i * 4.1) * 0.7 - 0.25]),
      way = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([p, q]) => u.map((m, j) => (m * p + v[j] * q) * s * 0.82)),
      from = b.p.length
    // Between the flowers there is always some green.
    b.face(way.map((o) => at.map((m, j) => m + o[j])), mixed(c, greens[1], 0.24), CLOTH)
    // Which way every corner of it lies from its middle.
    for (let k = from; k < b.p.length; k += 3) {
      const d = [0, 1, 2].map((j) => b.p[k + j] - at[j])
      b.puff.push(...d)
    }
  })
}
// Cobbles or plates of talus, a few that lie together. Worn round by water, or
// broken off a cliff: `edge` is how sharp their corners stay.
function stones(b, seed, colors, n, wide, flat, edge, fine) {
  const sides = fine ? 9 : 6,
    rows = fine ? [[-0.2, 0.86], [0.16, 1.02], [0.5, 0.93], [0.82, 0.6], [0.97, 0.22]] : [[-0.2, 0.86], [0.3, 1.02], [0.8, 0.6]]
  for (let i = 0; i < n; i++) {
    const r = rng(seed * 57 + i)
    r()
    const a = i * TURN + r(),
      k = wide * sqrt((i + 0.2) / n),
      s = (0.07 + 0.17 * r() * r()) * (i ? 1 : 1.5),
      x = cos(a) * k,
      z = sin(a) * k,
      turn = r() * 6.28,
      lean = [(r() - 0.5) * 0.4, (r() - 0.5) * 0.4],
      long = 1 + 0.6 * r(),
      h = s * flat * (0.75 + 0.5 * r()),
      c = colors[floor(r() * colors.length)],
      // Lumps that run through all its rings, so that it is one stone.
      lump = Array.from({ length: sides }, () => 1 + (r() - 0.5) * 2 * edge),
      rings = rows.map(([y, w]) =>
        Array.from({ length: sides }, (_, q) => {
          const t = (-q / sides) * 2 * PI,
            m = s * w * lump[q] * (1 + (r() - 0.5) * edge * 0.5),
            u = cos(t) * m * long,
            v = sin(t) * m
          return [x + u * cos(turn) - v * sin(turn), h * y * (1 + (r() - 0.5) * edge * 0.3) + u * lean[0] + v * lean[1], z + u * sin(turn) + v * cos(turn)]
        }),
      )
    b.loft(rings, (row) => [mixed(c, [0.04, 0.04, 0.035], row ? 0.1 * (1 - row / rows.length) : 0.45), CLOTH], { crease: edge > 0.15 ? 0.55 : 0.1 })
    b.face([...rings.at(-1)], mixed(c, [0.5, 0.48, 0.44], 0.08), CLOTH)
  }
  b.n = b.n.map((v) => v * 0.5)
}
const greys = [0x8f8a82, 0x7a7671, 0xa09a90, 0x8f8174, 0x686663].map(hex)
const both = (f, ...rest) => (b, fine) => f(b, ...rest, fine)
// The same with a plainest version made of dabs.
const three = (f, args) => (b, fine) => (fine === null ? far(b, (q) => f(q, ...args, false)) : f(b, ...args, fine))

const REACH = { low: [30, 40, 52, 70], tall: [44, 58, 74, 100] }
export const kinds = [
  // where(g, wet, h): how much a kind likes a place, 0 to 1. g: what the ground
  // is like (see groundOf), wet: metres to the bank of a creek, h: height.
  // wave: how wide its drifts are; clump: how much it keeps to them.
  {
    name: 'grass', flat: true, step: 0.52, share: 0.95, reach: [17, 20, 22, 26], size: [0.6, 1.45], clump: 0.2, steep: 1.0, wave: 17, far: 5,
    where: (g, wet, h) => max(g.meadow * (1.05 - 0.45 * smooth(3400, 3800, h)), g.grove),
    builds: [11, 12, 13, 14].map((s, i) => (b, fine) => tuft(b, s, 15, [0.3, 0.36, 0.25, 0.42][i], 0.007, hex(0x5a7430), [0x8fa348, 0x9aa850, 0xa8a65e, 0x86a044].map(hex)[i], fine)),
  },
  {
    name: 'columbine', flat: true, step: 0.84, share: 0.85, reach: REACH.low, size: [0.7, 1.3], clump: 0.98, steep: 0.95, wave: 13, far: 6, least: 17,
    where: (g, wet, h) => max(g.lush * smooth(2050, 2500, h) * (1 - smooth(3640, 3800, h)), 0.75 * g.grove),
    builds: [21, 22].map((s) => three(columbine, [s])),
  },
  {
    name: 'paintbrush', flat: true, step: 0.8, share: 0.85, reach: REACH.low, size: [0.7, 1.35], clump: 0.98, steep: 0.95, wave: 11, far: 6, least: 17,
    where: (g) => g.lush,
    builds: [[31, [0xd8265e, 0xc92a7a]], [32, [0xe0452a, 0xd23a22]], [33, [0xe58ab0, 0xf0d9a8]]].map(([s, c]) => three(paintbrush, [s, c.map(hex)])),
  },
  {
    name: 'sunflower', flat: true, step: 0.95, share: 0.8, reach: REACH.tall, size: [0.75, 1.3], clump: 0.98, steep: 1.0, wave: 24, far: 7, least: 20,
    where: (g, wet, h) => max(g.lush, 0.6 * (g.meadow - g.grove)) * (1 - smooth(3350, 3600, h)),
    builds: [three(sunflowers, [41, 9, 0.62, 0.052]), three(sunflowers, [42, 6, 0.44, 0.066])],
  },
  {
    name: 'larkspur', flat: true, step: 1.0, share: 0.75, reach: REACH.tall, size: [0.7, 1.35], clump: 0.98, steep: 0.95, wave: 16, far: 7, least: 19,
    where: (g, wet, h) => g.lush * (1 - smooth(3500, 3700, h)) * (0.7 + 0.6 * smooth(24, 4, wet)),
    builds: [three(spires, [51, [0x5560c4, 0x6a62ca, 0x7f66c4].map(hex), 0.66]), three(spires, [52, [0x6a8cdc, 0x8aa3e6].map(hex), 0.5])],
  },
  {
    name: 'daisy', flat: true, step: 0.7, share: 0.85, reach: REACH.low, size: [0.75, 1.3], clump: 0.96, steep: 0.95, wave: 9, far: 5, least: 14,
    where: (g) => max(g.lush * 0.95, (g.meadow - g.grove) * 0.4),
    builds: [[61, 0xb79be0, 13, 0.26, 0.026], [62, 0xf3f0ea, 15, 0.22, 0.022], [63, 0xeec22e, 12, 0.2, 0.021]].map(([s, c, n, h, q]) => three(daisies, [s, hex(c), n, h, q])),
  },
  {
    name: 'parsnip', flat: true, step: 1.7, share: 0.7, reach: REACH.tall, size: [0.75, 1.35], clump: 0.96, steep: 0.9, wave: 26, far: 9, least: 24,
    where: (g, wet, h) => max(g.lush * (1 - smooth(3050, 3300, h)) * (0.3 + 0.8 * smooth(26, 4, wet)), 0.6 * g.grove),
    builds: [three(parsnip, [71])],
  },
  {
    name: 'hellebore', flat: true, step: 1.6, share: 0.42, reach: REACH.tall, size: [0.75, 1.3], clump: 1, steep: 0.9, wave: 33, far: 9,
    where: (g, wet, h) => g.lush * (1 - smooth(3350, 3500, h)) * (0.08 + 0.92 * smooth(30, 6, wet)),
    builds: [both(hellebore, 81)],
  },
  {
    name: 'willow', step: 1.9, share: 0.75, reach: [95, 120, 150, 190], size: [0.7, 1.9], clump: 0.6, steep: 0.9, wave: 29, far: 18,
    where: (g, wet, h) => max(g.meadow, g.stones * 0.4) * smooth(18, 4, wet) * smooth(0.3, 1.4, wet) * smooth(2250, 2600, h) * (1 - smooth(3480, 3620, h)),
    builds: [91, 92].map((s) => both(willow, s)),
  },
  {
    name: 'marigold', flat: true, step: 0.7, share: 0.8, reach: [22, 28, 34, 42], size: [0.8, 1.4], clump: 0.8, steep: 0.8, wave: 13, far: 7,
    where: (g, wet, h) => max(g.meadow, g.stones * 0.5) * smooth(5, 0.8, wet) * smooth(2500, 2800, h),
    builds: [both(marigold, 101)],
  },
  {
    name: 'cushion', flat: true, step: 0.9, share: 0.6, reach: [20, 25, 30, 38], size: [0.7, 1.5], clump: 0.85, steep: 0.95, wave: 11, far: 6,
    where: (g, wet, h) => max(g.stones * 0.7, g.meadow * 0.6) * smooth(3280, 3500, h) * (1 - smooth(4080, 4200, h)),
    builds: [both(cushion, 111, hex(0xe0669e), hex(0xf7d7e4)), both(cushion, 112, hex(0x4f7fe0), hex(0xf4e6a0)), both(cushion, 113, hex(0xf1efe6), hex(0xe2c04a))],
  },
  {
    name: 'cobble', step: 0.95, share: 0.9, reach: [32, 42, 52, 66], size: [0.7, 2.1], clump: 0.35, steep: 1.1, wave: 9, far: 10, banks: true,
    where: (g, wet, h) => smooth(2.6, 0.4, wet) * (0.55 + 0.45 * g.stones),
    builds: [141, 142, 143].map((s) => both(stones, s, greys, 6, 0.42, 1.05, 0.1)),
  },
  {
    name: 'talus', step: 1.25, share: 0.7, reach: [34, 44, 54, 68], size: [0.8, 2.6], clump: 0.5, steep: 1.1, wave: 15, far: 11,
    where: (g, wet, h) => max(g.stones, 0.16 * g.meadow * smooth(2900, 3500, h)),
    builds: [151, 152, 153].map((s) => both(stones, s, greys, 4, 0.5, 0.75, 0.24)),
  },
  {
    name: 'fern', flat: true, step: 1.05, share: 0.95, reach: [44, 56, 70, 88], size: [0.75, 1.7], clump: 0.62, steep: 1.0, wave: 23, far: 10,
    where: (g, wet, h) => max(g.grove, 0.12 * g.woods) * (1 - smooth(2500, 2750, h)),
    builds: [161, 162].map((s) => both(fern, s)),
  },
  {
    name: 'understory', flat: true, step: 1.1, share: 0.75, reach: [26, 32, 40, 52], size: [0.8, 1.7], clump: 0.6, steep: 1.0, wave: 21, far: 7,
    where: (g) => max(g.woods, 0.7 * g.grove),
    builds: [121, 122].map((s) => both(understory, s)),
  },
  {
    name: 'log', step: 15, share: 0.4, reach: [110, 140, 170, 210], size: [0.75, 1.5], clump: 0.4, steep: 0.6, wave: 90, far: 40, solid: 0.42, tall: [0.42, 0.42],
    where: (g) => max(g.woods, 0.12 * g.meadow),
    builds: [131, 132].map((s) => both(log, s)),
  },
]
// The fourth channel of the cover map says what the ground is like up here, in
// one number: 0 nothing grows, to 0.4 more and more stones, 0.45 the floor of
// the forest, 0.53 that of an aspen grove, above it meadow, the higher the more flowers.
export function groundOf(v) {
  return {
    stones: clamp(v / 0.36, 0, 1) * (1 - smooth(0.38, 0.43, v)),
    woods: smooth(0.4, 0.44, v) * (1 - smooth(0.47, 0.51, v)),
    meadow: smooth(0.48, 0.515, v),
    // The floor of an aspen grove: tall grass, bracken, cow parsnip.
    grove: smooth(0.5, 0.515, v) * (1 - smooth(0.535, 0.547, v)),
    lush: clamp((v - 0.56) / 0.2, 0, 1),
  }
}
export function planted(kind, k, i, j, world, river, ground, coarse = world.quality < 1) {
  const r = scatter(i, j, k + 201),
    x = (i + r()) * kind.step,
    z = (j + r()) * kind.step,
    luck = r()
  if (luck > kind.share * 1.6 || z < 800 || highland(x, z) < 0.75) return null
  const v = ground(x, z)
  if (v < 0.04 && !kind.banks) return null
  const g = groundOf(v + (r() - 0.5) * 0.02),
    wet = river.near(x, z)
  if (wet < (kind.banks ? -9 : 0.25)) return null
  const y = world.height(x, z),
    likes = kind.share * kind.where(g, wet, y)
  if (luck > likes) return null
  // Drifts: each kind has its own patches, dense in the middle.
  const drift = noise(x + k * 311, z - k * 177, kind.wave, scatter) * 0.65 + noise(x - k * 97, z + k * 59, kind.wave * 3.1, scatter) * 0.35
  if (luck > likes * (1 - kind.clump + kind.clump * smooth(0.41, 0.57, drift))) return null
  const e = 0.9,
    sx = (world.height(x + e, z) - world.height(x - e, z)) / (2 * e),
    sz = (world.height(x, z + e) - world.height(x, z - e)) / (2 * e)
  if (hypot(sx, sz) > kind.steep || y < world.water(x, z) + 0.15) return null
  for (const f of fields) if (z > 6000 && hypot(x - f.x, z - f.z) < 40) return null
  const [a, b] = kind.size,
    // On a phone the ground is drawn with a point every three metres. On a crest
    // it runs a little lower than the survey, and what stands there with it.
    crest = coarse ? max(0, y - (world.height(x + 1.7, z) + world.height(x - 1.7, z) + world.height(x, z + 1.7) + world.height(x, z - 1.7)) / 4) : 0
  return { x, y: y - 0.015 - 1.1 * crest, z, yaw: r() * 6.283, size: a + (b - a) * r() ** 1.4, pick: floor(r() * kind.builds.length), tone: 0.84 + 0.32 * r(), sx, sz }
}
// Points along lines, no more than `step` apart.
export const dense = (lines, step) =>
  lines.flatMap((l) =>
    l.slice(1).flatMap((b, i) => {
      const a = l[i],
        n = Math.ceil(hypot(b[0] - a[0], b[1] - a[1]) / step)
      return Array.from({ length: n }, (_, k) => a.map((v, q) => v + ((b[q] - v) * k) / n))
    }),
  )
export function addAlpine(scene, world, maps, shadows, { creeks, walks }) {
  const cover = maps.cover.probe,
    ground = (x, z) => cover((x - X0) / SPAN, (z - Z0) / DEEP),
    river = riverside(dense(creeks, 2.5), 40, true),
    // The road is wider than a footpath.
    paths = riverside(dense(Object.entries(walks).map(([k, p]) => p.map(([x, z]) => [x, z, k === 'road' ? 2.6 : 0])), 1.2), 12, true)
  const { update, around } = sow(scene, world, maps, shadows, {
    kinds,
    planted(kind, k, i, j) {
      const p = planted(kind, k, i, j, world, river, ground)
      return p && paths.near(p.x, p.z) < (kind.solid ? 3.4 : 0.55 + 0.3 * p.size) ? null : p
    },
    away: (x, z) => z < 700 || (highland(x, z) < 0.5 && highland(x, z + 300) < 0.5),
    soft: true,
  })
  // A trunk on the ground is as long as it is: a row of posts knee high.
  const posts = (x, z, reach) =>
    around(x, z, reach + LOG).flatMap(([p, h, w]) =>
      [-0.42, -0.21, 0, 0.21].map((t) => {
        const d = t * LOG * p.size,
          a = p.x + d * cos(p.yaw),
          c = p.z - d * sin(p.yaw)
        return [a, p.y + p.sx * (a - p.x) + p.sz * (c - p.z), c, h, w * 0.75]
      }),
    )
  return {
    update,
    collide(x, y, z) {
      if (z < 900 || highland(x, z) < 0.6) return false
      for (const [a, b, c, h, w] of posts(x, z, 1.5)) if (y < b + h && hypot(a - x, c - z) < w + 0.1) return true
      return false
    },
    getColliders: (x, y, z, radius = 30) => (z < 900 ? [] : posts(x, z, radius).map(([a, b, c, h, r]) => ({ x: a, y: b + h / 2, z: c, r, hy: h / 2, shape: 'cylinder' }))),
  }
}
