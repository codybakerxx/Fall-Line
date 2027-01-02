// Timber work on the three summer trails. Survey indices locate each build,
// but all construction dimensions and offsets from there are in metres.
// Positive lateral offsets are on the rider's left (the bike faces +Z).
import { BOARDS, CLOTH, PLAIN, dark, hex, white, wood } from './build.js'
import { notice, plaque } from './signs.js'
import { clamp, mix, smooth } from './world.js'

const { abs, atan2, cos, hypot, max, min, sin, PI } = Math
const layouts = [
  {
    name: 'RIDGE RUNNER', color: 0x23cbb0,
    kickers: [12, 52, 280, 379, 506, 623, 704],
    walls: [100, 333, 581],
    bridges: [[143, 54], [425, 40], [565, 28]],
    skinnies: [[174, 50, -1], [395, 32, -1], [610, 34, 1]],
    drops: [[270, -1], [495, 1]],
  },
  {
    name: 'FJORD FLOW', color: 0x369ade,
    kickers: [12, 32, 235, 351, 448, 528, 696, 849, 929],
    walls: [65, 311, 543, 751, 809],
    bridges: [[116, 58], [176, 42], [488, 52], [580, 45]],
    skinnies: [[145, 40, 1], [372, 38, -1], [600, 34, -1]],
    drops: [[265, 1], [438, 1], [860, 1]],
  },
  {
    name: 'BLACK TIMBER', color: 0xfa6740,
    kickers: [12, 32, 55, 115, 155, 175, 235, 295, 356, 407, 467, 487, 547, 607],
    walls: [316],
    bridges: [[45, 25], [373, 46], [598, 22]],
    skinnies: [[85, 24, -1], [205, 26, 1], [265, 24, 1], [391, 40, -1], [517, 23, -1]],
    drops: [[66, -1], [145, -1], [245, -1], [438, 1], [577, -1]],
  },
]
const hot = hex(0xf85e15), ink = hex(0x202734), endgrain = hex(0x785135)
const cedar = [0x87664d, 0x745942, 0x94755a, 0x805f47, 0x896a50, 0x957254, 0x7a5947].map(hex)

// Sample by arc length. Blend the normals at the ends of each segment so
// the outer edge of a long bank also follows the turn without opening gaps.
function survey(points) {
  const line = []
  let s = 0
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i], [u, v] = points[max(0, i - 1)], [a, b] = points[min(i + 1, points.length - 1)]
    const length = hypot(a - u, b - v)
    line.push({ x, z, s: s += hypot(x - u, z - v), nx: (b - v) / length, nz: (u - a) / length })
  }
  return (i, offset = 0) => {
    const s = line[i].s + offset
    let j = min(i, line.length - 2)
    while (j > 0 && line[j].s > s) j--
    while (j + 2 < line.length && line[j + 1].s < s) j++
    const a = line[j], b = line[j + 1], t = (s - a.s) / (b.s - a.s)
    const nx = mix(a.nx, b.nx, t), nz = mix(a.nz, b.nz, t)
    return { x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), nx, nz, yaw: atan2(-nz, nx) }
  }
}

function lower([x, y, z], drop) {
  return [x, y - drop, z]
}

// Physics steers for the same lateral offset as the boards.
export function deckOffset({ side, type, from, to }, d) {
  const t = (d - from) / (to - from)
  return side * (type === 'drop'
    ? 2.75 + 1.25 * smooth(0, 0.75, t) - 0.4 * t
    : 2.44 + 0.76 * smooth(0, 0.36, min(t, 1 - t)))
}

// Each section is ordered from the rider's right to left. The outer wall
// curls up progressively so that a low line and high line run side by side.
function section(at, land, spec, d) {
  const { type, i, bank, from, to, h } = spec
  const { x, z, nx, nz, yaw } = at(i, d)
  const t = (d - from) / (to - from)
  const ease = smooth(0, 0.36, min(t, 1 - t))
  // Leave the passing lane on dirt all the way past each fork.
  const offset = deckOffset(spec, d)
  const X = x + nx * offset, Z = z + nz * offset
  const bed = land(X, Z)
  let y = bed, half
  const point = (u, v = 0) => [X + nx * u, y + v, Z + nz * u]
  let row
  if (type === 'wall') {
    const bend = smooth(0, 0.45, min(t, 1 - t))
    y += mix(-0.12, 0.55, ease)
    const cross = [[-2.25, 0], [0, 0], [1.65, 0.94], [3, 2.15], [4, 3.6], [4.55, 5.1]]
    row = cross.map(([u, v]) => point(u * bank, v * bend))
    if (bank < 0) row.reverse()
  } else {
    if (type === 'start') {
      half = 2.35
      // Shallow at the gate, steepening smoothly into the fall line.
      y += mix(1.15, -0.1, smooth(3, to, d)) + 0.65 * smooth(-3, 2, d) * smooth(to, 2, d)
    } else if (type === 'drop') {
      half = 1.2
      y += mix(-0.14, h, smooth(0, 0.86, t))
    } else if (type === 'kicker') {
      half = 1.86
      y += (h + 0.12) * t * t - 0.12
    } else {
      half = type === 'skinny' ? mix(1, 0.59, ease) : 2.15
      y += mix(-0.13, h, ease)
    }
    if (spec.cliff) {
      // The rock on the uphill shoulder projects another two metres above
      // the survey. Bank the outer boards over it and fall away to the exit.
      const face = smooth(-16, -5, d) * smooth(19, 5, d)
      y -= 1.64 * smooth(3, 11, d) * smooth(to, 15, d)
      row = [point(-half, 2.3 * face), point(-0.35), point(half)]
    } else row = [point(-half), point(half)]
  }
  return { row, x: X, y, z: Z, yaw, d, bed }
}

// Thin paint, including the two halves of the arrow, follows the bend in
// each individual plank. A single planar decal would bury its ends.
function paint(b, a, c, color, u, v, U = u, V = v) {
  const along = ({ row }, ratio) => {
    const A = row[0], B = row.at(-1)
    return [mix(A[0], B[0], ratio), mix(A[1], B[1], ratio) + 0.013, mix(A[2], B[2], ratio)]
  }
  const face = [along(a, u), along(c, U)]
  if (U !== V) face.push(along(c, V))
  if (u !== v) face.push(along(a, v))
  b.face(face, color, PLAIN)
}

function deck(b, trail, rows, spec, accent) {
  const first = b.i.length
  let length = 0
  for (let j = 1; j < rows.length; j++) {
    const a = rows[j - 1], c = rows[j]
    const end = length + hypot(c.d - a.d, c.y - a.y)
    for (let k = 1; k < a.row.length; k++) {
      const p = a.row[k - 1], q = a.row[k]
      const width = hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])
      const start = b.s.length
      // Variation in the boards and grain offsets break up long
      // stretches in direct light. Keep the join on the contact diagonal.
      const tone = cedar[(j * 5 + k * 3 + spec.i + Math.floor(j / 4)) % cedar.length]
      b.face([p, c.row[k - 1], c.row[k], q], tone, BOARDS)
      // Across the tread the sawn boards run athwart the bicycle. On a
      // wall turn them lengthwise up the curve, with staggered joints.
      const wall = spec.type === 'wall'
      let n = start
      for (const [s, u] of [[length, 0], [end, 0], [end, width], [length, width]]) {
        b.s[n] = (wall ? u : s) / 2.2
        b.s[n + 1] = (wall ? s + k : u + (j * 0.393) % 1) / 2.2
        n += 3
      }
    }
    length = end
  }
  // Only the tops support wheels. The bevels, paint and underframe do not
  // add bumps or additional ground triangles to the sweep.
  trail.add(b, first, spec)
  for (let j = 1; j < rows.length; j++) {
    const a = rows[j - 1], c = rows[j]
    for (const e of [0, -1]) {
      const p = a.row.at(e), q = c.row.at(e)
      const face = [p, q, lower(q, 0.19), lower(p, 0.19)]
      b.face(e ? face : face.reverse(), endgrain, BOARDS)
    }
    if (spec.type === 'wall' || spec.cliff) continue
    const lip = spec.type === 'kicker'
    const color = lip || spec.type === 'drop' ? hot : accent
    const trim = spec.type === 'skinny' ? 0.06 : 0.035
    if (lip || spec.type === 'skinny' || j % 9 < 7) {
      paint(b, a, c, color, 0, trim)
      paint(b, a, c, color, 1 - trim, 1)
    }
    if ((lip || spec.type === 'start') && j % 2) {
      // Flush bolt heads above the stringers.
      const point = (r, t) => {
        const p = r.row[0], q = r.row[1]
        return [mix(p[0], q[0], t), mix(p[1], q[1], t), mix(p[2], q[2], t)]
      }
      for (const t of [0.068, 0.932]) {
        const p = point(a, t), q = point(c, t)
        const at = (u, v) => [
          mix(p[0], q[0], 0.5 + v) + cos(a.yaw) * u,
          mix(p[1], q[1], 0.5 + v) + 0.012,
          mix(p[2], q[2], 0.5 + v) - sin(a.yaw) * u,
        ]
        const d = 0.022 / (c.d - a.d)
        b.face([at(-0.022, -d), at(-0.022, d), at(0.022, d), at(0.022, -d)], [dark, ink, ink, dark], PLAIN)
      }
    }
    if (spec.type === 'drop' && j >= rows.length - 3) paint(b, a, c, j % 2 ? hot : ink, trim, 1 - trim)
    if (lip) {
      if (j === rows.length - 1) paint(b, a, c, hot, trim, 1 - trim)
      // Two chevrons before the takeoff.
      for (const tip of [rows.length - 3, rows.length - 8]) {
        const n = tip - j
        if (n < 0 || n > 2) continue
        const l = clamp(n / 2, 0, 1), r = clamp((n - 1) / 2, 0, 1)
        const L = clamp((n + 1) / 2, 0, 1)
        for (const sign of [-1, 1]) {
          const f = t => 0.5 + 0.39 * sign * t
          if (sign < 0) paint(b, a, c, hot, f(L), f(l), f(l), f(r))
          else paint(b, a, c, hot, f(l), f(L), f(r), f(l))
        }
      }
    }
  }
  for (const end of [false, true]) {
    const row = rows.at(end ? -1 : 0).row
    for (let k = 1; k < row.length; k++) {
      const p = row[k - 1], q = row[k], f = [p, q, lower(q, 0.19), lower(p, 0.19)]
      b.face(end ? f.reverse() : f, endgrain, BOARDS)
    }
  }
}

// A squared stringer between two points, including diagonal trestle braces.
function timber(b, a, c, width, depth, color) {
  const dx = c[0] - a[0], dz = c[2] - a[2]
  const scale = width / (2 * hypot(dx, dz))
  const end = ([x, y, z], e) => [x + e * scale * dz, y, z - e * scale * dx]
  const p = end(a, -1), q = end(c, -1), r = end(c, 1), s = end(a, 1)
  b.face([p, q, r, s], color, BOARDS)
  b.face([q, p, lower(p, depth), lower(q, depth)], color, BOARDS)
  b.face([s, r, lower(r, depth), lower(s, depth)], color, BOARDS)
  b.face([s, r, q, p].map(v => lower(v, depth)), color, BOARDS)
}

function solid(solids, x, y, z, yaw, w, h, d) {
  solids.push({ x, y, z, cos: cos(yaw), sin: sin(yaw), w: w / 2, d: d / 2, top: y + h })
}

function trestle(b, land, solids, rows, spec, low) {
  const wall = spec.type === 'wall'
  const rail = spec.type === 'start' || spec.type === 'bridge'
  const count = Math.ceil((spec.to - spec.from) / (rail ? 2.6 : 3.2))
  for (const side of [-1, 1]) {
    let last, foot
    for (let j = 0; j <= count; j++) {
      const p = rows[Math.round((rows.length - 1) * j / count)]
      const edge = p.row.at(side < 0 ? 0 : -1)
      const x = edge[0] - side * cos(p.yaw) * 0.16, z = edge[2] + side * sin(p.yaw) * 0.16
      const ground = land(x, z) - 0.4, y = edge[1]
      const height = y - ground + (rail ? 0.98 : -0.16)
      if (height > 0.1 && (rail || height > 0.45)) {
        b.frame(x, ground, z, p.yaw)
        b.box(0, 0, 0, 0.16, height, 0.16, wood[2], BOARDS)
        solid(solids, x, ground, z, p.yaw, 0.16, height, 0.16)
        b.frame(0, 0, 0, 0)
      }
      const here = [x, y, z]
      if (last) {
        if (rail) {
          for (const h of [0.52, 1.04]) timber(b, lower(last, -h), lower(here, -h), 0.1, 0.115, wood[4])
          // A pitched wooden fence has no single vertical bounding box.
          // Short sections keep the top clear on very steep roll-ins.
          const dx = x - last[0], dz = z - last[2], yaw = atan2(dx, dz)
          const n = max(1, Math.ceil(abs(y - last[1]) / 0.55))
          for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n
            solid(solids, last[0] + dx * t, mix(last[1], y, t) + 0.16, last[2] + dz * t, yaw,
              0.1, 0.88, hypot(dx, dz) / n)
          }
        }
        if (!low || wall || rail) timber(b, lower(last, 0.14), lower(here, 0.14), 0.14, 0.23, wood[1])
        if (y - ground > 1.25 && last[1] - foot[1] > 1.25) {
          timber(b, foot, lower(here, 0.23), 0.12, 0.16, wood[2])
          if (!low) timber(b, lower(last, 0.23), [x, ground + 0.5, z], 0.115, 0.14, wood[1])
        }
      }
      last = here
      foot = [x, ground + 0.5, z]
    }
  }
}

function gate(b, solids, land, at, i, d, y, color, text, finish) {
  const { x, z, nx, nz, yaw } = at(i, d)
  const w = finish ? 4.3 : 2.58, h = finish ? 6.2 : 4.18
  b.frame(x, y, z, yaw)
  for (const e of [-1, 1]) {
    const X = x + nx * e * w, Z = z + nz * e * w
    const ground = land(X, Z) - y - 0.6
    b.box(e * w, ground, 0, 0.24, h + 0.95 - ground, 0.24, wood[1], BOARDS)
    b.box(e * w, ground + 0.5, 0, 0.38, 1.7 - ground, 0.38, color, CLOTH)
    b.box(e * w, h - 0.45, 0, 0.27, 0.52, 0.27, ink, PLAIN)
    b.box(e * w, h - 0.49, 0, 0.28, 0.10, 0.28, color, PLAIN)
    for (const v of [1.72, 1.9]) b.box(e * w, v, 0, 0.39, 0.07, 0.39, white, CLOTH)
    solid(solids, X, ground + y, Z, yaw, 0.32, h + 0.95 - ground, 0.32)
  }
  b.box(0, h, 0, 2 * w + 0.45, 0.88, 0.27, ink, PLAIN)
  if (!finish) for (const e of [-1, 1]) {
    const u = e * (w - 0.25)
    for (let j = 0; j < 3; j++) {
      const a = u - e * j * 0.155
      const stripe = [[a, h + 0.15, -0.15], [a + e * 0.18, h + 0.73, -0.15],
        [a + e * 0.28, h + 0.73, -0.15], [a + e * 0.1, h + 0.15, -0.15]]
      b.face(e > 0 ? stripe : stripe.reverse(), j ? color : white, PLAIN)
    }
  }
  b.box(0, h + 0.88, 0, 2 * w + 0.55, 0.09, 0.34, color, PLAIN)
  b.sign(0, h + 0.04, -0.15, PI, 0.8, notice('bike ' + text, text, '#202734', '#fff9eb'), ink, 0)
  solid(solids, x, y + h, z, yaw, 2 * w + 0.45, 0.96, 0.29)
  if (finish) {
    for (const e of [-1, 1]) for (let j = 0; j < 11; j++) for (let k = 0; k < 4; k++) {
      if ((j + k) % 2) continue
      const X = e * (1.7 + 0.22 * j), v = h + 0.22 * k
      b.face([[X, v, -0.14], [X, v + 0.22, -0.14], [X + 0.22, v + 0.22, -0.14], [X + 0.22, v, -0.14]], white, PLAIN)
    }
  }
  b.frame(0, 0, 0, 0)
}

// Tapered race flags face uphill. Twin markers bracket takeoffs and a
// single one stands outside each banked turn.
function flag(b, land, at, i, side, color, d, distance) {
  const { x, z, nx, nz, yaw } = at(i, d)
  const X = x + nx * side * distance, Z = z + nz * side * distance
  b.frame(X, land(X, Z), Z, yaw)
  b.box(0, -0.25, 0, 0.054, 3.55, 0.054, dark, PLAIN)
  const panel = [[0, 0.86, 0], [0, 3.26, 0], [0.61 * side, 3.02, 0.17], [0.61 * side, 0.55, 0.17]]
  b.face(panel, color, CLOTH)
  b.face(panel.reverse(), color, CLOTH)
  for (const y of [1.61, 2.06]) for (const e of [-1, 1]) {
    const v = u => [u * side, y - abs(u - 0.31), 0.279 * u - 0.015]
    const p = v(0.31), q = v(0.31 + 0.22 * e)
    const f = [p, lower(p, -0.15), lower(q, -0.15), q]
    b.face(e * side > 0 ? f : f.reverse(), white, PLAIN)
  }
  b.frame(0, 0, 0, 0)
}

// Yield between groups of nearby structures. They use the existing village
// material, shadow pass, texture atlas and distance culling on all presets.
export function* mountainPark({ route, course, trail, fresh, land, solids, low }) {
  const layout = layouts[course]
  if (!layout || route.points.length < 600) return
  const at = survey(route.points), color = hex(layout.color)
  const builds = [{ type: 'start', i: 0, from: -3.6, to: 19, side: 0 }]
  for (const [kind, i, v] of route.features) {
    if (kind === 'jump' && layout.kickers.includes(i))
      builds.push({ type: 'kicker', i, from: -8.3, to: 1.51, side: 0, h: v + 1.18 })
    if (kind === 'berm' && layout.walls.includes(i))
      builds.push({ type: 'wall', i, from: -28, to: 28, side: 0, bank: -v })
  }
  for (const [i, length] of layout.bridges)
    builds.push({ type: 'bridge', i, from: -length / 2, to: length / 2, side: 0, h: min(2.25, length * 0.052) })
  for (const [i, length, side] of layout.skinnies)
    builds.push({ type: 'skinny', i, from: -length / 2, to: length / 2, side, h: min(1.75, length * 0.048) })
  for (const [i, side] of layout.drops)
    builds.push({ type: 'drop', i, from: -17, to: 2, side, h: 1.95 })
  if (course === 1) builds.push({ type: 'bridge', i: 654, from: -42, to: 44, side: 0, h: 3.84, cliff: true })
  route.wood = builds.sort((a, b) => a.i - b.i)
  let b, last = -Infinity
  for (const spec of builds) {
    if (spec.i - last > 80) {
      if (b) {
        b.seal()
        yield 0.92
      }
      b = fresh()
      b.range = low ? 280 : 600
      last = spec.i
    }
    const { from, to, type, i } = spec
    const count = Math.ceil((to - from) / (type === 'kicker' ? 0.4 : 0.78))
    const sample = d => section(at, land, spec, d)
    const rows = Array.from({ length: count + 1 }, (_, j) => sample(mix(from, to, j / count)))
    const { x, y, z, yaw, bed, row } = type === 'kicker' || type === 'drop' ? rows.at(-1) : sample(0)
    Object.assign(spec, { surface: 'wood', course, x, y, z, yaw, h: y - bed,
      width: hypot(row.at(-1)[0] - row[0][0], row.at(-1)[2] - row[0][2]) })
    deck(b, trail, rows, spec, color)
    trestle(b, land, solids, rows, spec, low)
    if (type === 'start') gate(b, solids, land, at, i, 5, sample(5).y, color, layout.name, false)
    if (type === 'kicker') for (const e of [-1, 1]) flag(b, land, at, i, e, hot, -3, 2.48)
    if (type === 'wall') for (const d of [-19, -13, -7]) flag(b, land, at, i, -spec.bank, color, d, 2.7)
    if (spec.side) {
      const { side } = spec
      const { x, z, nx, nz, yaw } = at(i, from - 1.8)
      const X = x + 4.6 * side * nx, Z = z + 4.6 * side * nz
      b.frame(X, land(X, Z), Z, yaw)
      b.box(0, -0.32, 0, 0.105, 2.16, 0.105, wood[2], BOARDS)
      const label = type === 'drop' ? 'DROP' : 'SKINNY'
      const text = side < 0 ? label + '  →' : '←  ' + label
      b.sign(0, 1.2, -0.07, PI, 0.47, plaque('bike ' + text, text, '#202734', '#fff9eb'))
      b.box(0, 1.67, -0.07, 1.4, 0.11, 0.05, type === 'drop' ? hot : color, PLAIN)
      b.frame(0, 0, 0, 0)
    }
  }
  // The upper descent runs out into the middle station. Leave room to
  // brake after the gate, before reaching the building.
  const i = route.points.length - (course === 0 ? 4 : 1), { x, z } = at(i)
  route.finishIndex = i
  gate(b, solids, land, at, i, 0, land(x, z), color, 'FINISH', true)
  b.seal()
}
