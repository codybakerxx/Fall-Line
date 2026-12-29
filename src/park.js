import { centre, cliffAt, parkEnd, raceClearing } from './park-grade.js'
import { pipe } from './superpipe.js'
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
// A heap of snow beside a run that throws him up and back in.
const hit = ({ lip, run, wide }) => ({
  from: -run,
  to: lip * 2.6,
  half: wide / 2 + lip,
  h: (q, u) => lip * (q < 0 ? clamp((q + run) / run) ** 1.8 : 1 - ease(clamp(q / (lip * 2.6)))) * smooth(0, 1, clamp((wide / 2 + lip - abs(u)) / lip)),
})
// A competition kicker is a rising transition with a swept lip, a
// recessed deck and a separate, progressively steeper landing ramp.
// All heights are measured above the fall line, including the knuckle.
function stadium({ lip, run, wide, gap, knuckle, end, bank, big, pro }) {
  const crown = gap + 5, half = big ? 14.6 : pro ? 10.4 : 11.9
  return {
    half,
    from: -run,
    to: end,
    fine: pro ? 0.65 : 0.5,
    h(q, u) {
      const shoulder = smooth(-2, gap, q)
      let h
      if (q < 0) h = lip * clamp(1 + q / run) ** 2
      else if (q < crown) h = lip - bank * smooth(0, 2, q) + (knuckle - lip + bank) * smooth(4, crown, q)
      else h = knuckle * (1 - smooth(crown, end, q))
      const edge = wide / 2 + 1.2 * shoulder
      const width = min(half - edge, 0.65 + h * 0.67)
      return h * (1 - smooth(edge, edge + width, abs(u)))
    },
  }
}
// The snow shelf on the far side of the cliff falls away under the flight
// path. Ease both the knuckle and the outrun into the pitch of the field.
function cliffJump() {
  const lip = 11.6, run = 23, wide = 14
  return {
    pro: true, cliff: true, jump: true, size: 'BIG', gap: 30,
    lip, run, wide, half: 16, fine: 0.64, from: -run, to: 112,
    h(q, u) {
      const face = q < 0 ? lip * clamp(1 + q / run) ** 2 : lip * smooth(8, 0, q)
      const shelf = 17 * smooth(13, 31, q) * (1 - smooth(31, 112, q))
      const edge = wide / 2 + 2 * smooth(10, 45, q)
      return (face + shelf) * (1 - smooth(edge, 16, abs(u)))
    },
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
  curve: (n) => ({ name: 'C-box', kind: 'box', wide: 0.6, line: Array.from({ length: 13 }, (_, i) => [(i / 12) * n, 1.4 * sin(clamp((i - 1) / 10) * Math.PI) ** 2, 0.5]) }),
  ess: (n) => ({ name: 'S-rail', kind: 'rail', wide: 0.12, line: Array.from({ length: 15 }, (_, i) => [(i / 14) * n, 1.2 * sin(i / 14 * 2 * Math.PI) * sin(clamp((i - 1) / 12) * Math.PI) ** 2, 0.6]) }),
  cannon: (n) => ({ name: 'Cannon', kind: 'tube', wide: 0.66, line: [[0, 0, 0.55], [n, 0, 0.62 + min(1.26, n * 0.16)]] }),
  battle: (n) => ({ name: 'Battleship', kind: 'box', wide: 0.6, line: [[0, 0, 0.45], [n * 0.36, 0, 1.35], [n * 0.64, 0, 1.35], [n, 0, 0.5]] }),
  log: (n) => ({ name: 'Log', kind: 'log', wide: 0.44, line: [[0, 0, 0.5], [n, 0, 0.56]] }),
  hand: (n) => ({ name: 'Handrail', kind: 'rail', wide: 0.08, line: [[0, 0, 0.82], [n, 0, 0.84]], posts: true }),
}

// Where along the park they stand: how far down it, how far to the right.
const layout = {
  jumps: [
    ['S', 178, { lip: 1.9, run: 6.2, gap: 7, wide: 7, knuckle: 3.4, bank: 1.1, end: 70 }],
    ['M', 259, { lip: 2.8, run: 8.6, gap: 12, wide: 8.5, knuckle: 4.4, bank: 1.5, end: 80 }],
    ['L', 370, { lip: 4.35, run: 11.7, gap: 17, wide: 10, knuckle: 6, bank: 2.2, end: 92 }],
    ['XL', 494, { lip: 6.65, run: 15.5, gap: 22, wide: 11, knuckle: 9, bank: 3.5, end: 104 }],
    ['XL', 628, { lip: 7.25, run: 16, gap: 24, wide: 12, knuckle: 9, bank: 3.9, end: 108 }],
  ],
  // The right lane continues with a pair of lower step-ups, a fast
  // tabletop and two longer gaps before merging into the final air.
  extension: [
    ['M', 788, 3.9, 10.5, 15, 9, 6.2, 2.1, 94],
    ['L', 912, 5.4, 13, 19, 10, 7.6, 2.9, 95],
    ['L', 1036, 5.1, 12.5, 18, 10, 7, 3, 93],
    ['XL', 1160, 6.95, 15, 22, 11, 9.6, 3.5, 100],
    ['XL', 1292, 7.9, 16, 24, 11, 11, 4, 108],
  ],
  // Three rail stages with three choices each, then four kickers of
  // increasing size. Keep the centre line dead straight into all four.
  pro: [
    ['L', 1115, 5.15, 12, 16, 10, 7, 2.8, 93],
    ['L', 1235, 6.5, 14.5, 20, 10.5, 8, 3.4, 102],
    ['XL', 1365, 7.8, 16, 23, 11, 10, 4.4, 112],
    ['XL', 1588, 9.25, 18, 26, 12, 12.5, 5.6, 126],
  ],
  // Keep six long features in each lane instead of forcing eleven
  // successive mounts down the same fall line. Leave the gaps rideable.
  rails: [
    [160, 0, 'wideBox', 46], [160, -6, 'flat', 43], [160, 6, 'box', 44],
    [253, 0, 'double', 52], [253, -6, 'rainbow', 48], [253, 6, 'kink', 48],
    [349, 0, 'curve', 50], [349, -6, 'down', 48], [349, 6, 'flat', 53],
    [447, 0, 'ess', 51], [447, -6, 'battle', 51], [447, 6, 'cannon', 35],
    [544, 0, 'rainbow', 50], [544, -6, 'kink', 50], [544, 6, 'flat', 48],
    [641, 0, 'battle', 58], [641, -6, 'double', 55], [641, 6, 'box', 54],
    [806, 0, 'double', 44], [806, -6, 'down', 44], [806, 6, 'curve', 44],
    [902, 0, 'kink', 47], [902, -6, 'ess', 46], [902, 6, 'rainbow', 44],
    [1004, 0, 'battle', 48], [1004, -6, 'kink', 46], [1004, 6, 'cannon', 38],
  ],
  arena: { lip: 10.9, run: 22, wide: 13, gap: 28, knuckle: 15, bank: 6.4, end: 135, big: true },
  pipe: [405, -23, { long: 440, tall: 6.7 }],
}
const JUMPS = 21 // the jump line, metres right of the middle

// Each choice uses the same site so restarting and changing gear stay
// inside the park. Offsets are relative to the rail drop-in.
export const lines = [
  { key: 'rails', label: 'Rails', right: 0, ahead: 0, note: 'Three lanes · six long grinds each' },
  { key: 'jumps', label: 'Jumps', right: JUMPS, ahead: 0, note: 'Ten jumps · join the Pro line for the final air' },
  { key: 'bigair', label: 'Big Air', right: -23, ahead: -49, note: 'High-speed drop · one giant kicker' },
  { key: 'pro', label: 'Pro line', right: 0, ahead: 616, note: 'Three rail hits · four competition jumps' },
  { key: 'cliff', label: 'Cliff', right: -270, ahead: 2558, note: 'Cliff jump · aim for the snowfield target' },
  { key: 'pipe', label: 'Superpipe', right: -23, ahead: 245, note: '440 m · Steer early to pick your drop-in wall' },
]

export function planPark(places, height) {
  let west = Infinity, east = -Infinity, north = Infinity, south = -Infinity
  const pieces = [],
    rails = [],
    cells = new Map()
  const { points, half, runin } = places.park,
    [x0, z0] = points[0],
    [x1, z1] = points.at(-1),
    L = parkEnd,
    yaw = Math.atan2(x1 - x0, z0 - z1)
  // A point of a frame at (x, z) that faces `yaw`.
  const from = (o, q, u) => [o.x + o.s * q + o.c * u, o.z - o.c * q + o.s * u]
  const frame = (x, z, a) => ({ x, z, yaw: a, s: sin(a), c: cos(a) })
  const park = { ...frame(x0, z0, yaw), L, half, runin }
  function put(x, z, a, shape, more = {}) {
    const p = { ...frame(x, z, a), ...shape, ...more },
      r = max(p.half, -p.from, p.to) + 1
    pieces.push(p)
    // Conservative even for rotated side hits in the glades.
    const span = r + p.half
    west = min(west, x - span)
    east = max(east, x + span)
    north = min(north, z - span)
    south = max(south, z + span)
    // Which squares it reaches into, along its whole length.
    const seen = new Set()
    for (let q = p.from; q <= p.to + 4; q += 4)
      for (let u = -p.half; u <= p.half + 4; u += 4) {
        const [a_, b_] = from(p, min(q, p.to), min(u, p.half))
        seen.add(floor(a_ / CELL) * 65536 + floor(b_ / CELL))
      }
    p.r = r
    for (const k of seen) cells.set(k, [...(cells.get(k) ?? []), p])
    return p
  }
  // How high the snow of any piece stands over the ground here.
  function over(x, z) {
    if (x < west || x > east || z < north || z > south) return 0
    const nearby = cells.get(floor(x / CELL) * 65536 + floor(z / CELL))
    if (!nearby) return 0
    let best = 0
    for (const p of nearby) {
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
  const laid = [], approaches = []
  const slide = (x, z, a, kind, n, { kicker = true, course = false, pro = false } = {}) => {
    const def = bars[kind](n),
      o = frame(x, z, a)
    if (kicker) put(x, z, a, ramp(def.line[0][2] * 0.94, (course ? 4 : 2.4) + def.line[0][2] * 1.6, max(1.7, def.wide + (course ? 2.1 : 1))), { ramp: true, course, pro })
    laid.push({ ...def, o, course, pro })
  }
  const inPark = (s, u) => from(park, s, u)
  for (const [size, s, shape] of layout.jumps) put(...inPark(s, JUMPS), yaw, stadium(shape), { size, jump: true, ...shape })
  for (const [lane, jumps] of [[JUMPS, layout.extension], [0, layout.pro]])
    for (const [size, s, lip, run, gap, wide, knuckle, bank, end] of jumps) {
      const shape = { size, lip, run, gap, wide, knuckle, bank, end, pro: true, jump: true }
      put(...inPark(s, lane), yaw, stadium(shape), shape)
    }
  const cliff = put(centre(cliffAt), z0 - cliffAt, yaw, cliffJump())
  const bigAir = put(...inPark(223, -23), yaw, stadium(layout.arena), { jump: true, size: 'BIG', ...layout.arena })
  for (const [s, u, kind, n] of layout.rails) {
    slide(...inPark(s, u), yaw, kind, n, { course: true, pro: s > 740 })
    approaches.push({ s, u })
  }
  const [ps, pu, dimensions] = layout.pipe
  const superpipe = put(...inPark(ps, pu), yaw, pipe(dimensions), { pipe: true })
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
      if (raceClearing(x + cos(a) * u, z + sin(a) * u, 6)) continue
      put(x + cos(a) * u, z + sin(a) * u, a, hit({ lip: 0.8 + 0.8 * r, run: 4.2 + 3 * r, wide: 3.2 + 1.5 * r }), { hit: true })
    }
  })
  for (const [name, spots] of [['Old Pine', [[190, 3, 9], [430, -3, 11], [690, 2, 8]]], ['Elk Glade', [[260, -3, 10], [540, 3, 9]]], ['Tree Run', [[150, 2, 8]]]])
    for (const [d, u, n] of spots) {
      const at = along(places.pistes.find((p) => p.name === name).points, d)
      if (at && !raceClearing(at[0], at[1], 12)) slide(at[0] + cos(at[2]) * u, at[1] + sin(at[2]) * u, at[2], 'log', n)
    }
  // Two handrails down the bank below the lodge, and a stair between them.
  if (places.stairs) for (const u of [-1.6, 1.6]) {
    const [x, z, a, n] = places.stairs,
      o = frame(x, z, a)
    slide(...from(o, 0, u), a, 'hand', n, { kicker: false })
  }
  const top = (x, z) => height(x, z) + over(x, z)
  if (height.ceiling) top.ceiling = (x, z) => max(0, height.ceiling(x, z) + over(x, z))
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
    // Centre the search bounds between the endpoints. For a two-point
    // rail the middle *vertex* is the end, losing its whole approach.
    const x = (p[0][0] + p.at(-1)[0]) * 0.5, z = (p[0][2] + p.at(-1)[2]) * 0.5
    rails.push({ ...def, p, s, long: s.at(-1), x, z, r: s.at(-1) / 2 + 2 })
  }
  // Include both ends and both sides of every individual segment. Keep
  // original rail and segment order so ties at joints resolve identically.
  const bins = new Map(), segments = []
  for (const r of rails)
    for (let i = 1; i < r.p.length; i++) {
      const [ax, ay, az] = r.p[i - 1], [bx, by, bz] = r.p[i],
        l = hypot(bx - ax, bz - az), pad = r.wide / 2 + 1,
        segment = { r, i, ax, ay, az, by, l, tx: (bx - ax) / l, tz: (bz - az) / l }
      segments.push(segment)
      for (let u = floor((min(ax, bx) - pad) / CELL); u <= floor((max(ax, bx) + pad) / CELL); u++)
        for (let v = floor((min(az, bz) - pad) / CELL); v <= floor((max(az, bz) + pad) / CELL); v++) {
          const key = u * 65536 + v
          if (!bins.has(key)) bins.set(key, [])
          bins.get(key).push(segment)
        }
    }
  const entries = new Map()
  for (const a of approaches)
    for (let i = floor((a.s - 18) / CELL); i <= floor(a.s / CELL); i++) {
      if (!entries.has(i)) entries.set(i, [])
      entries.get(i).push(a)
    }
  // Aim beside each standard rather than at its base. Stagger the
  // pools of cool white light across the pipe, rails and landing decks.
  function floodlights(paint) {
    for (const p of pieces) {
      if (p.pipe)
        for (let q = 5; q < p.to; q += 38) paint(...from(p, q, 0), 43, false, .91)
      if (p.jump)
        for (const d of [-21, 5, p.gap + 19, p.gap + 52])
          paint(...from(p, d, 0), 44, false, p.cliff || p.big ? .96 : .79)
    }
    for (let q = 116; q <= 1100; q += 39) paint(...inPark(q, 0), 47, false, .59)
    for (let q = parkEnd; q < cliffAt - 30; q += 56) paint(centre(q), z0 - q, 48, false, .65)
  }
  // Smooth packed entry to Big Air. Only straight approaches get the
  // full benefit of the tucked run-in. Bleed back into regular snow
  // in the rollout, well before the first wall of the pipe.
  function inrun(x, z) {
    if (z >= cliff.z && z < cliff.z + 150) return smooth(10, 6, abs(x - cliff.x)) * smooth(150, 125, z - cliff.z)
    const q = (x - bigAir.x) * park.s - (z - bigAir.z) * park.c
    if (q < -160 || q > 0) return 0
    const u = abs((x - bigAir.x) * park.c + (z - bigAir.z) * park.s)
    return smooth(9, 5, u) * smooth(-160, -130, q) * smooth(0, -6, q)
  }
  // Compact, brushed snow between the jib lanes. Ease the resistance
  // away when crossing over to the jumps or leaving the run-out.
  function railLane(x, z) {
    const u = abs((x - x0) * park.c + (z - z0) * park.s)
    const q = (x - x0) * park.s - (z - z0) * park.c
    if (q > 820 && q < 1640 && u < 33 && (q > 1060 || u > 10)) {
      // A coarser rake on the steeper lower pitches keeps successive
      // takeoffs within their prepared landings, even in a racing tuck.
      return (.33 * smooth(820, 950, q) + .30 * smooth(1200, 1450, q)) * smooth(1640, 1610, q)
    }
    if (u > 10) return 0
    return smooth(126, 155, q) * smooth(1080, 1053, q) * smooth(10, 7, u)
  }
  // A short run-in to a park feature. Never draws people into a rail
  // outside the marked course or if they are crossing between lanes.
  function approach(x, z) {
    const q = (x - x0) * park.s - (z - z0) * park.c
    if (q < 139 || q > cliffAt) return
    // Look a little way ahead through the bend. As for rail entries this
    // only affects a neutral stick, and never pulls across a course edge.
    if (q > 1640) {
      if (abs(x - centre(q)) < 12) return { distance: 26, cross: x - centre(q + 14.25) }
      return
    }
    if (q > 1055) {
      const offset = x - x0
      if (abs(offset) < 9 || (q > 1470 && offset > 0 && offset < 26))
        return { distance: 30, cross: clamp(offset, -6, 6) }
      return
    }
    const u = (x - x0) * park.c + (z - z0) * park.s
    if (abs(u) > 8) return
    const options = entries.get(floor(q / CELL))
    if (!options) return
    for (const a of options) {
      if (a.s < q) continue
      if (a.s - q > 18) return
      if (abs(u - a.u) < 1.95) return { distance: a.s - q, cross: u - a.u }
    }
  }
  // Only assist a straight approach to a competition lip. Measure the
  // remaining time along the actual velocity, including a slow approach.
  function toLip(x, z, vx, vz) {
    const nearby = cells.get(floor(x / CELL) * 65536 + floor(z / CELL))
    if (!nearby) return 0
    for (const p of nearby) {
      if (!p.jump) continue
      const dx = x - p.x, dz = z - p.z, remaining = dz * p.c - dx * p.s,
        along = vx * p.s - vz * p.c, across = vx * p.c + vz * p.s
      if (along < 9 || abs(across) > 0.24 * along || remaining < 0 || remaining > 8.2) continue
      if (abs(dx * p.c + dz * p.s + across * remaining / along) < p.wide / 2 - 0.5)
        return min(0.4, (remaining - 0.35) / along)
    }
    return 0
  }
  // Extra snow laid down on the landings. Fade it out on the knuckle
  // and the shoulders instead of granting softer hits anywhere in the park.
  function landing(x, z) {
    const nearby = cells.get(floor(x / CELL) * 65536 + floor(z / CELL))
    if (!nearby) return 0
    for (const p of nearby) {
      if (!p.jump) continue
      const dx = x - p.x, dz = z - p.z,
        q = dx * p.s - dz * p.c, u = dx * p.c + dz * p.s
      if (q <= p.gap || q >= p.to || abs(u) >= p.wide / 2) continue
      return smooth(0, 3, q - p.gap) * smooth(0, 4, p.to - q) * smooth(0, 1, p.wide / 2 - abs(u))
    }
    return 0
  }
  // The nearest bar to a point: how far along, how far to the side, how far above.
  function rail(x, y, z, reach = 0.9, out = {}) {
    const nearby = reach > 1 ? segments : bins.get(floor(x / CELL) * 65536 + floor(z / CELL))
    if (!nearby) return null
    let best = null, least = reach
    for (const { r, i, ax, ay, az, by, l, tx, tz } of nearby) {
      const a = (x - ax) * tx + (z - az) * tz
      if (a < 0 || a > l) continue
      const side = (x - ax) * -tz + (z - az) * tx,
        off = max(0, abs(side) - r.wide / 2),
        up = y - (ay + ((by - ay) * a) / l)
      if (off < least && abs(up) < 2.5) {
        least = off
        best = out
        best.r = r
        best.s = r.s[i - 1] + (a / l) * (r.s[i] - r.s[i - 1])
        best.side = side
        best.up = up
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
  return { ...park, loose: () => 0, park: inPark, JUMPS, bigAir, cliff, superpipe, floodlights, pieces, rails, railLane, inrun, approach, toLip, landing, over, top, drawn, rail, on, from }
}
