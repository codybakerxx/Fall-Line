import { clamp, mix, smooth } from './world.js'

// Everything built out of snow, steel and timber to ride on: tables, a half
// pipe, boxes, rails, tubes, logs and the side hits along the runs. This file
// knows their shape and nothing about drawing or riding, so that the snow he
// sees, the snow he rides and the snow the tests ride are one and the same.
//
// Each piece has a frame of its own: q metres on from its middle point down
// the hill, u metres to the right of it, h metres over the ground.
const { abs, cos, floor, hypot, max, min, sin, sqrt } = Math
const CELL = 16

const ease = (t) => mix(t, t * t * (3 - 2 * t), 0.6)
// A table: a ramp that curves up to a lip, a deck, and a steeper landing.
function table({ lip, run, gap, wide }) {
  const deck = lip * 0.9,
    land = deck / 0.23
  return {
    from: -run,
    to: gap + land,
    half: wide / 2 + lip * 0.7 + 0.2,
    h(q, u) {
      const ridge = q < 0 ? lip * clamp((q + run) / run) ** 2 : q < gap ? mix(lip, deck, clamp(q / 0.5)) : deck * (1 - ease(clamp((q - gap) / land)))
      return ridge * clamp((wide / 2 + lip * 0.7 - abs(u)) / (lip * 0.7))
    },
  }
}
// A heap of snow beside a run that throws him up and back in.
const hit = ({ lip, run, wide }) => ({
  from: -run,
  to: lip * 2.6,
  half: wide / 2 + lip,
  h: (q, u) => lip * (q < 0 ? clamp((q + run) / run) ** 1.8 : 1 - ease(clamp(q / (lip * 2.6)))) * smooth(0, 1, clamp((wide / 2 + lip - abs(u)) / lip)),
})
// A quarter or half pipe: a flat floor, a curve up to nearly straight, a deck to stand on.
const FLAT = 2.7,
  BEND = 5.2,
  STEEP = 1.28 // how far round the curve goes, in radians
const wall = (d) => {
  const e = BEND * sin(STEEP)
  return d <= 0 ? 0 : d < e ? BEND - sqrt(BEND * BEND - d * d) : BEND * (1 - cos(STEEP)) + (d - e) * Math.tan(STEEP)
}
function pipe({ long, tall }) {
  let lip = 0
  while (wall(lip) < tall) lip += 0.01
  const rim = FLAT + lip,
    deck = rim + 2.4
  return {
    from: 0,
    to: long,
    half: deck + tall * 1.5,
    fine: 0.42,
    rim,
    tall,
    h(q, u) {
      const a = abs(u),
        ends = smooth(0, 9, q) * smooth(0, 7, long - q)
      return ends * (a < rim ? min(tall, wall(a - FLAT)) : a < deck ? tall : tall * (1 - clamp((a - deck) / (tall * 1.5))))
    },
    rims: rim,
  }
}
const ramp = (h, run = 2.8, wide = 1.7) => ({ from: -run, to: 0.35, half: wide / 2 + h * 0.6, h: (q, u) => h * clamp((q + run) / run) ** 1.25 * (q > 0 ? 1 - clamp(q / 0.35) : 1) * clamp((wide / 2 + h * 0.6 - abs(u)) / (h * 0.6)) })

// What can be slid along: points of [q, u, h], how wide, what it is made of.
const bars = {
  box: (n) => ({ name: 'Box', kind: 'box', wide: 0.62, line: [[0, 0, 0.42], [n, 0, 0.42]] }),
  wideBox: (n) => ({ name: 'Box', kind: 'box', wide: 1.1, line: [[0, 0, 0.36], [n, 0, 0.36]] }),
  flat: (n) => ({ name: 'Rail', kind: 'rail', wide: 0.1, line: [[0, 0, 0.62], [n, 0, 0.66]] }),
  double: (n) => ({ name: 'Double rail', kind: 'double', wide: 0.34, line: [[0, 0, 0.58], [n, 0, 0.6]] }),
  down: (n) => ({ name: 'Down rail', kind: 'rail', wide: 0.1, line: [[0, 0, 0.7], [n * 0.36, 0, 1.25], [n, 0, 0.45]] }),
  kink: (n) => ({ name: 'Kink rail', kind: 'rail', wide: 0.1, line: [[0, 0, 0.62], [n * 0.3, 0, 1.12], [n * 0.52, 0, 0.98], [n * 0.76, 0, 1.38], [n, 0, 0.7]] }),
  rainbow: (n) => ({ name: 'Rainbow rail', kind: 'rail', wide: 0.12, line: Array.from({ length: 13 }, (_, i) => [(i / 12) * n, 0, 0.5 + 1.45 * sin((i / 12) * Math.PI)]) }),
  curve: (n) => ({ name: 'C-box', kind: 'box', wide: 0.6, line: Array.from({ length: 13 }, (_, i) => [(i / 12) * n, 1.9 * (1 - cos((i / 12) * 1.75)), 0.5]) }),
  ess: (n) => ({ name: 'S-rail', kind: 'rail', wide: 0.12, line: Array.from({ length: 15 }, (_, i) => [(i / 14) * n, 0.95 * sin((i / 14) * 6.28), 0.6]) }),
  cannon: (n) => ({ name: 'Cannon', kind: 'tube', wide: 0.66, line: [[0, 0, 0.55], [n, 0, 0.62 + n * 0.3]] }),
  battle: (n) => ({ name: 'Battleship', kind: 'box', wide: 0.6, line: [[0, 0, 0.45], [n * 0.36, 0, 1.35], [n * 0.64, 0, 1.35], [n, 0, 0.5]] }),
  log: (n) => ({ name: 'Log', kind: 'log', wide: 0.44, line: [[0, 0, 0.5], [n, 0, 0.56]] }),
  hand: (n) => ({ name: 'Handrail', kind: 'rail', wide: 0.08, line: [[0, 0, 0.82], [n, 0, 0.84]], posts: true }),
}

// Where along the park they stand: how far down it, how far to the right.
const layout = {
  jumps: [['S', 178, { lip: 0.85, run: 4.6, gap: 4.5, wide: 5 }], ['M', 262, { lip: 1.35, run: 6.4, gap: 8, wide: 6.5 }], ['L', 372, { lip: 1.95, run: 8.2, gap: 12.5, wide: 8 }], ['XL', 498, { lip: 2.6, run: 10.2, gap: 17, wide: 9 }], ['M', 640, { lip: 1.6, run: 7, gap: 8.5, wide: 8 }]],
  // Two rows of things to slide on, easy ones on the left.
  rails: [
    [160, 1, 'wideBox', 6], [160, -6, 'flat', 7], [205, 1, 'box', 8], [208, -6, 'rainbow', 8], [252, 1, 'double', 9], [256, -6, 'down', 10], [300, 1, 'curve', 9], [304, -6, 'battle', 10],
    [350, 1, 'ess', 11], [354, -6, 'kink', 13], [402, 1, 'cannon', 6], [452, 1, 'flat', 14], [500, 1, 'box', 10], [548, 1, 'kink', 12], [596, 1, 'rainbow', 9], [610, -7, 'flat', 9], [650, 0, 'battle', 12], [654, -7, 'double', 10],
  ],
  pipe: [408, -20, { long: 176, tall: 4.4 }],
}
const JUMPS = 21 // the jump line, metres right of the middle

export function planPark(places, height) {
  const pieces = [],
    rails = [],
    cells = new Map()
  const { points, half, runin } = places.park,
    [x0, z0] = points[0],
    [x1, z1] = points.at(-1),
    L = hypot(x1 - x0, z1 - z0),
    yaw = Math.atan2(x1 - x0, z0 - z1)
  // A point of a frame at (x, z) that faces `yaw`.
  const from = (o, q, u) => [o.x + o.s * q + o.c * u, o.z - o.c * q + o.s * u]
  const frame = (x, z, a) => ({ x, z, yaw: a, s: sin(a), c: cos(a) })
  const park = { ...frame(x0, z0, yaw), L, half, runin }
  function put(x, z, a, shape, more = {}) {
    const p = { ...frame(x, z, a), ...shape, ...more },
      r = max(p.half, -p.from, p.to) + 1
    pieces.push(p)
    // Which squares it reaches into, along its whole length.
    const seen = new Set()
    for (let q = p.from; q <= p.to + 3; q += 4)
      for (let u = -p.half; u <= p.half + 3; u += 4) {
        const [a_, b_] = from(p, min(q, p.to), min(u, p.half))
        seen.add(floor(a_ / CELL) * 65536 + floor(b_ / CELL))
      }
    p.r = r
    for (const k of seen) cells.set(k, [...(cells.get(k) ?? []), p])
    return p
  }
  // How high the snow of any piece stands over the ground here.
  function over(x, z) {
    let best = 0
    for (const p of cells.get(floor(x / CELL) * 65536 + floor(z / CELL)) ?? []) {
      const dx = x - p.x,
        dz = z - p.z,
        q = dx * p.s - dz * p.c,
        u = dx * p.c + dz * p.s
      if (q > p.from && q < p.to && abs(u) < p.half) best = max(best, p.h(q, u))
    }
    return best
  }
  // Read just the triangles draped over the shaped snow. In the gaps it is
  // the ground mesh that supports the board. The simulation still uses top.
  function drawn(x, z) {
    const nearby = cells.get(floor(x / CELL) * 65536 + floor(z / CELL))
    let best = -Infinity
    if (!nearby) return best
    for (const p of nearby) {
      const dx = x - p.x,
        dz = z - p.z,
        q = dx * p.s - dz * p.c,
        u = dx * p.c + dz * p.s
      if (!p.sheet || q < p.from || q > p.to || abs(u) > p.half) continue
      const { nu, nq, y, used } = p.sheet,
        col = ((u + p.half) * nu) / (2 * p.half),
        row = ((q - p.from) * nq) / (p.to - p.from),
        i = min(floor(col), nu - 1),
        j = min(floor(row), nq - 1),
        a = j * (nu + 1) + i,
        c = a + nu + 1,
        f = col - i,
        g = row - j
      if (!(used[a] || used[a + 1] || used[c] || used[c + 1])) continue
      const h = f + g < 1
        ? y[a] + (y[a + 1] - y[a]) * f + (y[c] - y[a]) * g
        : y[c + 1] + (y[c] - y[c + 1]) * (1 - f) + (y[a + 1] - y[c + 1]) * (1 - g)
      best = max(best, h)
    }
    return best
  }
  // The bars are laid once all the snow is there.
  const laid = []
  const slide = (x, z, a, kind, n, { kicker = true } = {}) => {
    const def = bars[kind](n),
      o = frame(x, z, a)
    if (kicker) put(x, z, a, ramp(def.line[0][2] * 0.94, 2.4 + def.line[0][2] * 1.6, max(1.7, def.wide + 1)), { ramp: true })
    laid.push({ ...def, o })
  }
  const inPark = (s, u) => from(park, s, u)
  for (const [size, s, shape] of layout.jumps) put(...inPark(s, JUMPS), yaw, table(shape), { size, jump: true, ...shape })
  for (const [s, u, kind, n] of layout.rails) slide(...inPark(s, u + 2), yaw, kind, n)
  {
    const [s, u, shape] = layout.pipe
    put(...inPark(s, u), yaw, pipe(shape), { pipe: true })
  }
  // Side hits and rollers along the runs, and logs between the trees.
  const along = (points, d) => {
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1],
        [bx, bz] = points[i],
        l = hypot(bx - ax, bz - az)
      if (d <= l) return [ax + ((bx - ax) * d) / l, az + ((bz - az) * d) / l, Math.atan2(bx - ax, az - bz)]
      d -= l
    }
    return null
  }
  const seed = (n) => abs(sin(n * 127.1 + 311.7) * 43758.5) % 1
  places.pistes.forEach((p, k) => {
    if (p.name === 'Park out') return
    let side = k % 2 ? 1 : -1
    for (let d = 170 + 90 * seed(k); ; d += 190 + 140 * seed(d + k)) {
      const at = along(p.points, d)
      if (!at || !along(p.points, d + 60)) break
      const [x, z, a] = at,
        r = seed(d * 1.7 + k)
      const u = side * p.half * 0.72
      side = -side
      put(x + cos(a) * u, z + sin(a) * u, a, hit({ lip: 0.8 + 0.8 * r, run: 4.2 + 3 * r, wide: 3.2 + 1.5 * r }), { hit: true })
    }
  })
  for (const [name, spots] of [['Old Pine', [[190, 3, 9], [430, -3, 11], [690, 2, 8]]], ['Elk Glade', [[260, -3, 10], [540, 3, 9]]], ['Tree Run', [[150, 2, 8]]]])
    for (const [d, u, n] of spots) {
      const at = along(places.pistes.find((p) => p.name === name).points, d)
      if (at) slide(at[0] + cos(at[2]) * u, at[1] + sin(at[2]) * u, at[2], 'log', n)
    }
  // Two handrails down the bank below the lodge, and a stair between them.
  if (places.stairs) for (const u of [-1.6, 1.6]) {
    const [x, z, a, n] = places.stairs,
      o = frame(x, z, a)
    slide(...from(o, 0, u), a, 'hand', n, { kicker: false })
  }
  const top = (x, z) => height(x, z) + over(x, z)
  for (const { o, line, ...def } of laid) {
    // The first and last point carry the bar. What lies between hangs from
    // them, or it would follow every ripple of the snow.
    const at = line.map(([q, u]) => from(o, q, u)),
      ya = height(...at[0]),
      yb = height(...at.at(-1)),
      n = line.at(-1)[0]
    const p = line.map(([q, , h], i) => [at[i][0], ya + ((yb - ya) * q) / n + h, at[i][1]])
    const s = [0]
    for (let i = 1; i < p.length; i++) s.push(s[i - 1] + hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]))
    const mid = p[p.length >> 1]
    rails.push({ ...def, p, s, long: s.at(-1), x: mid[0], z: mid[2], r: s.at(-1) / 2 + 2 })
  }
  const bins = new Map()
  for (const r of rails)
    for (let i = floor((r.x - r.r) / CELL); i <= floor((r.x + r.r) / CELL); i++)
      for (let j = floor((r.z - r.r) / CELL); j <= floor((r.z + r.r) / CELL); j++) bins.set(i * 65536 + j, [...(bins.get(i * 65536 + j) ?? []), r])
  // The nearest bar to a point: how far along, how far to the side, how far above.
  function rail(x, y, z, reach = 0.9) {
    let best = null,
      least = reach
    for (const r of bins.get(floor(x / CELL) * 65536 + floor(z / CELL)) ?? []) {
      for (let i = 1; i < r.p.length; i++) {
        const [ax, ay, az] = r.p[i - 1],
          [bx, by, bz] = r.p[i],
          l = hypot(bx - ax, bz - az),
          tx = (bx - ax) / l,
          tz = (bz - az) / l,
          a = (x - ax) * tx + (z - az) * tz
        if (a < 0 || a > l) continue
        const side = (x - ax) * -tz + (z - az) * tx,
          off = max(0, abs(side) - r.wide / 2),
          up = y - (ay + ((by - ay) * a) / l)
        if (off < least && abs(up) < 2.5) {
          least = off
          best = { r, s: r.s[i - 1] + (a / l) * (r.s[i] - r.s[i - 1]), side, up }
        }
      }
    }
    return best
  }
  // A point `s` metres along a bar, and which way it runs there.
  function on(r, s, out = {}) {
    let i = 1
    while (i < r.s.length - 1 && s > r.s[i]) i++
    const a = r.p[i - 1],
      b = r.p[i],
      l = r.s[i] - r.s[i - 1],
      t = (s - r.s[i - 1]) / l
    out.x = mix(a[0], b[0], t)
    out.y = mix(a[1], b[1], t)
    out.z = mix(a[2], b[2], t)
    out.dx = (b[0] - a[0]) / l
    out.dy = (b[1] - a[1]) / l
    out.dz = (b[2] - a[2]) / l
    return out
  }
  return { ...park, loose: () => 0, park: inPark, JUMPS, pieces, rails, over, top, drawn, rail, on, from }
}
