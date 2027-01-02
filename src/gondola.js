import { Builder, BOARDS, RUBBLE, PLAIN, GLASS, STEEL, PAINT, LAMP, SIGN, NUMBER, CLOTH, CLEAR, MATTE, hex, wood, steel, dark, white } from './build.js'
import { cells } from './signs.js'
import { person, skinTones } from './people.js'
import { Site } from './solids.js'
import { Ropeway, parts, HALF_DOOR, CABIN_FLOOR } from './ropeway.js'

// The gondola: one rope loop from the valley over the middle station to the
// top and back. Cabins let go of the rope inside a station, creep past the
// platform with their doors open, turn round the big wheel and set off again.
//
// Metres. A station's own frame has +z down the line, x across it. Traffic
// keeps right, so cabins going up pass at +x and those coming down at -x.
export const GAUGE = 3.1
const RAIL = 4.4,
  HANG = -CABIN_FLOOR,
  DECK = 0.55,
  PIT = 0.2,
  // The rails run level this far out of a station, then the rope begins.
  OUT = 17,
  CRUISE = 8,
  CREEP = 0.65,
  HEADWAY = 13.5
const { PI, min, max, abs, hypot, sin, cos, floor } = Math
const concrete = hex(0x8f8d88),
  graphite = hex(0x2e3438),
  shell = hex(0xd9dbd8),
  caution = hex(0xf0b423),
  red = hex(0xad211b)
export const stationNames = ['Top station', 'Middle station', 'Valley station']

const parties = [0, -1, 1, -1, 2, -1, -1]
export class Lift extends Ropeway {
  constructor(spans) {
    super()
    const up = []
    spans.forEach((line, k) =>
      line.forEach((t, i) => {
        if (k && !i) return
        const ends = i === 0 || i === line.length - 1
        up.push({ x: t[0], y: t[1] + t[3], z: t[2], ground: t[1], h: t[3], station: ends })
      }),
    )
    // Lips: where the rails end and the rope takes over.
    const nodes = []
    up.forEach((t, i) => {
      const lip = (o) => {
        const d = hypot(o.x - t.x, o.z - t.z)
        return { x: t.x + ((o.x - t.x) / d) * OUT, y: t.y, z: t.z + ((o.z - t.z) / d) * OUT, ground: t.ground, lip: true }
      }
      if (t.station && i) nodes.push(lip(up[i - 1]))
      nodes.push(t)
      if (t.station && i < up.length - 1) nodes.push(lip(up[i + 1]))
    })
    this.up = nodes
    this.pieces = []
    let total = 0
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i],
        b = nodes[i + 1],
        d = hypot(b.x - a.x, b.z - a.z),
        rail = a.station || b.station
      this.pieces.push({ a, b, d, rail, sag: rail ? 0 : 0.022 * d, dx: (b.x - a.x) / d, dz: (b.z - a.z) / d, from: total })
      total += hypot(d, b.y - a.y)
    }
    this.total = total
    this.stations = nodes.filter((t) => t.station)
    this.stations.forEach((t) => {
      const i = nodes.indexOf(t)
      t.s = i ? (this.pieces[i]?.from ?? total) : 0
      const before = this.pieces[i - 1],
        after = this.pieces[i]
      const x = (before?.dx ?? 0) + (after?.dx ?? 0),
        z = (before?.dz ?? 0) + (after?.dz ?? 0)
      t.yaw = Math.atan2(x, z)
      t.end = !before ? -1 : !after ? 1 : 0
    })
    this.timetable()
    this.line(GAUGE, cabinSolids())
  }
  // A point on one rope, `s` metres down from the top.
  at(s, side, out) {
    s = max(0, min(this.total - 1e-3, s))
    let lo = 0,
      hi = this.pieces.length - 1
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1
      if (this.pieces[m].from <= s) lo = m
      else hi = m - 1
    }
    const p = this.pieces[lo],
      t = (s - p.from) / hypot(p.d, p.b.y - p.a.y)
    out.x = p.a.x + (p.b.x - p.a.x) * t - p.dz * side
    out.z = p.a.z + (p.b.z - p.a.z) * t + p.dx * side
    out.y = p.a.y + (p.b.y - p.a.y) * t - p.sag * 4 * t * (1 - t)
    out.yaw = Math.atan2(p.dx, p.dz)
    out.grade = (p.b.y - p.a.y) / p.d - (p.sag * 4 * (1 - 2 * t)) / p.d
    out.joint = min(t, 1 - t) * p.d < 0.32
    if (p.rail) {
      // Ease the offset tracks around the bend through the middle hall.
      // Changing the offset at one point used to jump a car by 70 cm.
      const mid = this.stations[1], distance = s - mid.s
      if (abs(distance) < 6) {
        const a = this.pieces[distance < 0 ? lo : lo - 1], b = this.pieces[distance < 0 ? lo + 1 : lo]
        const u = (distance + 6) / 12, v = u * u * (3 - 2 * u)
        out.x = mid.x + (a.dx * distance - a.dz * side) * (1 - v) + (b.dx * distance - b.dz * side) * v
        out.z = mid.z + (a.dz * distance + a.dx * side) * (1 - v) + (b.dz * distance + b.dx * side) * v
      }
    }
    return out
  }
  // Once round: up, about the top wheel, down, about the valley wheel.
  around(l, out) {
    const bend = PI * GAUGE,
      { total } = this
    this.loop = 2 * total + 2 * bend
    l = ((l % this.loop) + this.loop) % this.loop
    if (l < total) {
      this.at(total - l, -GAUGE, out)
      out.yaw += PI
      out.grade = -out.grade
      return out
    }
    const turn = (t, p, a, way) => {
      // Behind the wheel, away from the line.
      const rx = -p.dz,
        rz = p.dx,
        u = way * -GAUGE * cos(a),
        v = way * -GAUGE * sin(a)
      out.x = t.x + rx * u + p.dx * v
      out.z = t.z + rz * u + p.dz * v
      out.y = t.y
      const hx = rx * way * sin(a) - p.dx * way * cos(a),
        hz = rz * way * sin(a) - p.dz * way * cos(a)
      out.yaw = Math.atan2(hx, hz)
      out.grade = 0
      out.joint = false
      return out
    }
    l -= total
    if (l < bend) return turn(this.up[0], this.pieces[0], l / GAUGE, 1)
    l -= bend
    if (l < total) return this.at(l, GAUGE, out)
    l -= total
    return turn(this.up.at(-1), this.pieces.at(-1), l / GAUGE, -1)
  }
  // Stretches of the loop where cabins creep along a platform.
  timetable() {
    const bend = PI * GAUGE,
      { total } = this,
      [, middle] = this.stations,
      loop = 2 * total + 2 * bend,
      reach = 7.5
    this.loop = loop
    this.creeps = [
      [total - reach, total + bend + reach, 0],
      [total + bend + middle.s - reach, total + bend + middle.s + reach, 1],
      [total * 2 + bend - reach, loop + reach, 2],
      [total - middle.s - reach, total - middle.s + reach, 1],
    ]
    const away = (l) => {
      let d = Infinity
      for (const [a, b] of this.creeps) for (const m of [l, l + loop, l - loop]) d = min(d, m < a ? a - m : m > b ? m - b : 0)
      return d
    }
    this.speedAt = (l) => min(CRUISE, Math.sqrt(CREEP * CREEP + 2 * 3.3 * away(l)))
    // How far round a cabin is, a quarter of a second at a time.
    const table = []
    let l = 0
    const dt = 0.25
    while (l < loop) {
      table.push(l)
      const v = this.speedAt(l)
      l += this.speedAt(l + v * dt * 0.5) * dt
    }
    this.period = table.length * dt
    this.count = Math.round(this.period / HEADWAY)
    this.table = Float64Array.from(table)
    this.tableStep = dt
  }
  progress(i, time) {
    const t = (((time + (i * this.period) / this.count) % this.period) + this.period) % this.period,
      k = t / this.tableStep,
      j = floor(k),
      a = this.table[j],
      b = this.table[j + 1] ?? this.loop
    return a + (b - a) * (k - j)
  }
  // Everything about cabin `i` at a moment: place, heading, doors, station.
  cabin(i, time, out) {
    const l = this.progress(i, time)
    this.around(l, out)
    // The clamp bridges a change in slope for its own 62 cm length.
    // Following this chord avoids a pitch snap when passing a sheave.
    if (out.joint) {
      const q = this.chord ??= {}
      this.around(l - 0.31, q)
      const { x, y, z } = q
      this.around(l + 0.31, q)
      out.grade = (q.y - y) / hypot(q.x - x, q.z - z)
    }
    out.clock = time
    out.i = i
    out.party = parties[i % parties.length]
    out.l = l
    out.speed = this.speedAt(l)
    out.door = 0
    out.stop = -1
    for (const [a, b, k] of this.creeps) {
      const m = l < a - this.loop / 2 ? l + this.loop : l
      if (m < a || m > b) continue
      out.stop = k
      out.door = max(0, min(1, (m - a - 0.5) / 0.9, (b - 0.8 - m) / 0.9))
      // Seconds until it leaves the platform.
      out.leaves = (b - m) / CREEP
    }
    if (out.stop >= 0) {
      // Steer by the chord around a bullwheel. Doors open level with the
      // platform. All poses are evaluated here, even off camera.
      const q = this.chord ??= {}
      this.around(out.l - 1.1, q)
      const x = q.x, z = q.z
      this.around(out.l + 1.1, q)
      out.yaw = Math.atan2(q.x - x, q.z - z)
      out.pitch = out.sway = 0
    } else {
      out.sway = 0.018 * sin(time * 1.1 + i * 2.3) + 0.01 * sin(time * 0.63 + i)
      out.pitch = 0.014 * sin(time * 0.9 + i * 1.7)
      this.swing(out, time)
      // The station guides steady the cabin as the tyres slow it down.
      // Ease both the natural swing and any impact motion to rest before
      // the platform, so the floor doesn't jump sideways on the last tick.
      const u = (out.speed - CREEP) / (CRUISE - CREEP)
      const free = u * u * (3 - 2 * u)
      out.pitch *= free
      out.sway *= free
    }
    out.floor = out.y - HANG
    return out
  }
}

// --- What a cabin looks like. Origin on the rope, floor at -HANG, nose +z,
// doors on its right, which is -x here.
const F = -HANG
const rounded = (w, d, r, y, inset = 0) => {
  // Counter-clockwise seen from above, four corners of three points each.
  const out = [],
    hw = w / 2 - inset,
    hd = d / 2 - inset,
    q = max(0.03, r - inset)
  for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]])
    for (const t of [0, 0.5, 1]) {
      const a = (a0 + t) * (PI / 2)
      out.push([sx * (hw - q) + q * cos(a), y, sz * (hd - q) + q * sin(a)])
    }
  return out.reverse()
}
const WIDE = 1.92,
  LONG = 2.24
// Rows of the shell from the floor up: height, how far in, what it is.
const shellRows = [
  [-0.16, 0.16, 'under'],
  [-0.06, 0.03, 'skirt'],
  [0.05, 0.0, 'panel'],
  [0.74, 0.0, 'sill'],
  [0.8, 0.012, 'window'],
  [1.93, 0.075, 'cap'],
  [2.0, 0.12, 'roof'],
  [2.12, 0.3, 'lid'],
  [2.17, 0.62, null],
]
const colours = { under: graphite, skirt: graphite, panel: red, sill: dark, cap: dark, roof: shell, lid: shell }
const hanger = [[0, F + 2.2, 0], [0, F + 2.36, 0], [0.34, F + 2.62, 0], [0.42, F + 2.95, 0], [0.42, F + 3.42, 0], [0.24, F + 3.68, 0], [0, -0.06, 0]]
const rings = shellRows.map(([y, inset]) => rounded(WIDE, LONG, 0.3, F + y, inset))
const door = rings[2].findIndex(([x, , z], i, row) => x < -0.9 && Math.abs(z - row[(i + 1) % row.length][2]) > 0.6)
const D = HALF_DOOR

// Run each post into both the sill and cap, following the rake of the
// glazing. The sliding leaves have their own top rail outside these posts.
const posts = [], braces = []
for (const e of [-1, 1]) {
  const bottom = F + shellRows[4][0] - .03, top = F + shellRows[5][0] + .028
  const base = shellRows[4][1] - .004, cap = shellRows[5][1] + .016
  for (const x of [-.66, .66])
    posts.push([[x, bottom, e * (LONG / 2 - base)], [x, top, e * (LONG / 2 - cap)]])
  posts.push([[WIDE / 2 - base, bottom, e * D], [WIDE / 2 - cap, top, e * D]])
  posts.push([[-WIDE / 2 + .04, F + .05, e * (D + .03)], [-WIDE / 2 + cap, top, e * (D + .03)]])
  braces.push([[e * .1, F + 2.19, -.32], [.17, F + 2.49, -.015]])
}

// A hollow shell with a real opening. Narrow corner panels follow the
// chamfer, the windows lean in, and the two doors move independently.
function cabinSolids() {
  const model = []
  let kind = 'cabin', leaf = 0
  const hull = parts(o => model.push({ ...o, kind, leaf }))
  function wall(part, row, column, width, slide = 0) {
    const middle = (index) => {
      const ring = rings[index]
      const [x, y, z] = ring[column], [u, , w] = ring[(column + 1) % ring.length]
      return { x: (x + u) / 2, y, z: (z + w) / 2, angle: Math.atan2(z - w, u - x), size: hypot(u - x, w - z) }
    }
    const a = middle(row), b = middle(row === 2 ? 4 : row + 1)
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z
    const h = hypot(dx, dy, dz)
    const pitch = Math.atan2(dx * sin(a.angle) + dz * cos(a.angle), dy)
    hull.box(part, (a.x + b.x) / 2 - (leaf ? 0.014 : 0), (a.y + b.y - h) / 2,
      (a.z + b.z) / 2 + slide, width ?? max(a.size, b.size), h, 0.028, pitch, 0, a.angle)
  }
  for (const row of [2, 4]) {
    const part = row === 4 ? 'window' : 'body'
    for (let i = 0; i < rings[row].length; i++) {
      if (i !== door) wall(part, row, i)
      else for (const sign of [-1, 1]) {
        wall(part, row, i, 0.2, sign * (D + 0.1))
        leaf = sign
        wall(row === 4 ? 'window' : 'door', row, i, D, sign * D / 2)
        leaf = 0
      }
    }
  }
  hull.box('underside', 0, F - 0.16, 0, 1.65, 0.2, 1.96)
  hull.box('skirt', 0, F - 0.07, 0, 1.85, 0.13, 2.12)
  hull.box('step', -WIDE / 2 - 0.05, F - 0.03, 0, 0.16, 0.05, 1.3)
  hull.box('roof', 0, F + 1.93, 0, 1.66, 0.1, 1.99)
  hull.box('roof', 0, F + 2.03, 0, 1.32, 0.1, 1.64)
  hull.box('roof', 0, F + 2.12, 0, 0.8, 0.05, 1.12)
  hull.box('frame', 0, F + 2.14, 0, 0.5, 0.07, 1.3)
  for (const sign of [-1, 1]) {
    hull.box('frame', -(WIDE / 2 + 0.05), F + 0.2, sign * 0.86, 0.09, 0.5, 0.26)
    leaf = sign
    hull.box('frame', -WIDE / 2 + .056, F + 1.898, sign * D / 2, .052, .054, D - .006)
    leaf = 0
  }
  for (const post of posts) hull.pipe('frame', post, .028)
  kind = 'hanger'
  hull.pipe('arm', hanger, 0.055)
  for (const brace of braces) hull.pipe('brace', brace, .03)
  kind = 'grip'
  hull.box('clamp', 0.02, -0.13, 0, 0.16, 0.2, 0.62)
  hull.box('jaw', 0, 0.05, 0, 0.1, 0.09, 0.34)
  for (const e of [-1, 1]) hull.pipe('roller', [[-0.12, 0.06, e * 0.2], [0.12, 0.06, e * 0.2]], 0.085)
  return model
}
export function cabinParts() {
  const body = new Builder(),
    glass = new Builder(),
    far = new Builder()
  const kind = (r) => shellRows[r][2]
  const between = (r) => r >= 1 && r <= 4
  // Outside, with an opening for the doors and see-through windows.
  body.loft(rings, (r, i) => {
    if (kind(r) === 'window' || (i === door && between(r))) return null
    return [colours[kind(r)], PAINT]
  }, { crease: 0.55 })
  glass.loft(rings, (r, i) => (kind(r) === 'window' && i !== door ? [[1, 1, 1], CLEAR] : null), { crease: 0.55 })
  far.loft(rings, (r) => (kind(r) === 'window' ? [dark, GLASS] : [colours[kind(r)], PAINT]), { crease: 0.55 })
  // Either side of the door opening the wall goes on.
  for (const e of [-1, 1])
    for (let r = 1; r <= 4; r++) {
      const [y0, i0] = shellRows[r],
        [y1, i1] = shellRows[r + 1],
        x0 = -WIDE / 2 + i0,
        x1 = -WIDE / 2 + i1,
        a = e * D,
        z = e * (LONG / 2 - 0.3)
      const q = [[x0, F + y0, a], [x0, F + y0, z], [x1, F + y1, z], [x1, F + y1, a]],
        f = e > 0 ? [...q] : [...q].reverse()
      if (kind(r) === 'window') glass.face(f, [1, 1, 1], CLEAR)
      else body.face(f, colours[kind(r)], PAINT)
    }
  // Inside: lining, floor, benches, poles.
  const lining = hex(0xc9c6bd),
    inner = rings.slice(1, 7).map((ring) => ring.map(([x, y, z]) => [x * 0.965, y, z * 0.965]).reverse())
  inner.push(rounded(WIDE, LONG, 0.3, F + 2.03, 0.2).reverse())
  const lineDoor = [...Array(rings[0].length).keys()].find((i) => {
    const p = inner[2][i],
      q = inner[2][(i + 1) % rings[0].length]
    return hypot(p[0] - q[0], p[2] - q[2]) > 0.6 && p[0] < -0.5 && q[0] < -0.5
  })
  body.loft(inner, (r, i) => (r === 3 || (i === lineDoor && r <= 3) ? null : [r < 3 ? lining : shell, MATTE]), { crease: 0.5 })
  body.face(rounded(WIDE, LONG, 0.3, F + 0.03, 0.04), hex(0x33373a), PLAIN, 0.6)
  body.face(inner.at(-1), shell, MATTE, 0.6)
  for (const e of [-1, 1]) {
    const z = e * (LONG / 2 - 0.3)
    // Split bench cushions, setback seam and a continuous grab handle.
    for (const u of [-0.32, 0.43]) {
      body.box(u, F + 0.36, z, 0.735, 0.07, 0.42, hex(0x374455), CLOTH, 0.6)
      body.box(u, F + 0.48, z + e * 0.21, 0.735, 0.3, 0.05, hex(0x374455), CLOTH, 0.6)
    }
    body.tube([-0.66, F + 0.84, e * 1.006], [0.66, F + 0.84, e * 1.006], 0.017, 0.017, steel, STEEL, 8)
    // Louvered vents just below the weather seal and a narrow polished
    // sill at the belt line, all inside the existing bumper envelope.
    const lip = e * (LONG / 2 + 0.006)
    body.box(0, F + 0.707, lip, 1.34, 0.027, 0.018, steel, STEEL)
    for (const x of [-0.51, 0.51]) {
      body.box(x, F + 0.405, lip, 0.197, 0.128, 0.012, dark, PLAIN)
      for (let j = 0; j < 4; j++) body.box(x, F + 0.413 + 0.032 * j, lip + e * 0.008, 0.19, 0.011, 0.017, graphite, PAINT)
    }
    body.box(0, F + 0.085, lip, 1.32, 0.061, 0.016, graphite, PAINT)
    body.box(0, F + 0.154, lip, 1.32, 0.014, 0.014, shell, PAINT)
    // A sliding ventilation pane on each end beneath the roof moulding.
    body.box(0, F + 1.682, e * 1.057, 1.32, 0.024, 0.033, dark, PAINT)
    body.box(0, F + 1.706, e * 1.05, 0.022, 0.23, 0.035, dark, PAINT)
    body.box(0.065, F + 1.708, e * 1.028, 0.082, 0.032, 0.023, graphite, PAINT)
    body.box(0.06, F + 0.03, z + e * 0.12, 1.4, 0.33, 0.1, graphite, PAINT)
  }
  for (const [a, b] of posts) body.tube(a, b, .028, .028, dark, PAINT, 6)
  for (const e of [-1, 1]) {
    body.box(0.839, F + 1.816, e * 0.76, 0.116, 0.056, 0.052, graphite, PAINT)
    // Quarter lights and a sun visor frame, with recessed latches.
    body.box(0.898, F + 1.682, e * 0.416, 0.031, 0.025, 0.84, dark, PAINT)
    body.box(0.894, F + 1.712, e * 0.36, 0.036, 0.034, 0.106, graphite, PAINT)
    body.box(0.964, F + 0.208, e * 0.702, 0.017, 0.426, 0.012, graphite, PAINT)
    body.box(0.967, F + 0.366, e * 0.64, 0.019, 0.093, 0.073, graphite, PAINT)
    body.box(0.978, F + 0.392, e * 0.64, 0.009, 0.028, 0.059, steel, STEEL)
  }
  body.box(0.964, F + 0.707, 0, 0.018, 0.027, 1.65, steel, STEEL)
  body.box(0.964, F + 0.085, 0, 0.016, 0.061, 1.65, graphite, PAINT)
  body.box(0.964, F + 0.154, 0, 0.014, 0.014, 1.65, shell, PAINT)
  body.tube([0.806, F + 0.03, 0], [0.806, F + 2.03, 0], 0.018, 0.018, steel, STEEL, 8)
  body.tube([0.806, F + 1.82, -0.76], [0.806, F + 1.82, 0.76], 0.016, 0.016, steel, STEEL, 8)
  body.box(0, F + 2.009, 0, 0.5, 0.023, 0.16, [1, 0.95, 0.82], LAMP)
  body.sign(0.86, F + 0.52, 0, -PI / 2, 0.09, cells.eight, null, 0.012)
  // Rubber buffer, step and ski racks.
  body.box(-(WIDE / 2 + 0.05), F - 0.03, 0, 0.16, 0.05, 1.3, steel, STEEL)
  for (const e of [-1, 1]) {
    body.box(-(WIDE / 2 + 0.05), F + 0.2, e * 0.86, 0.09, 0.5, 0.26, graphite, PAINT)
    for (let k = -1; k <= 1; k++) body.box(-(WIDE / 2 + 0.11), F + 0.56, e * 0.86 + k * 0.08, 0.05, 0.12, 0.02, steel, STEEL)
  }
  // Roof frame, sprung hanger arm and the grip that bites the rope.
  // The arm bends in the XY plane. Share a mitred ring at each elbow
  // so there's no daylight between tube ends, even in the far model.
  const angles = hanger.slice(1).map(([x, y], i) => Math.atan2(x - hanger[i][0], y - hanger[i][1]))
  for (const x of [body, far]) {
    x.box(0, F + 2.14, 0, 0.5, 0.07, 1.3, graphite, PAINT)
    const sides = x === far ? 5 : 9
    const arm = hanger.map(([px, py, pz], i) => {
      const a = angles[i - 1] ?? angles[0], b = angles[i] ?? a
      const m = (a + b) / 2, radius = 0.055 / Math.cos((a - b) / 2)
      return Array.from({ length: sides }, (_, j) => {
        const t = 2 * PI * j / sides, r = radius * Math.cos(t)
        return [px + r * Math.cos(m), py - r * Math.sin(m), pz - 0.055 * Math.sin(t)]
      })
    })
    x.loft(arm, () => [steel, STEEL], { crease: 0.2 })
    x.face([...rings[0]].reverse(), graphite, PAINT)
    x.face(rings.at(-1), shell, PAINT)
  }
  // The grip and its rollers travel at rope grade above the pivot.
  const grip = new Builder()
  grip.box(0.02, -0.13, 0, 0.16, 0.2, 0.62, graphite, PAINT)
  grip.box(0, 0.05, 0, 0.1, 0.09, 0.34, steel, STEEL)
  grip.tube([-0.115, -0.065, 0], [0.115, -0.065, 0], 0.065, 0.065, steel, STEEL, 10)
  for (const e of [-1, 1]) {
    grip.tube([-0.17, 0.06, e * 0.2], [-0.09, 0.06, e * 0.2], 0.085, 0.085, dark, PLAIN, 12)
    grip.tube([0.09, 0.06, e * 0.2], [0.17, 0.06, e * 0.2], 0.085, 0.085, dark, PLAIN, 12)
  }
  for (const [a, b] of braces) body.tube(a, b, .03, .03, dark, STEEL, 8)
  // Its number: nose, tail, window side, and the panels beside the doors.
  for (const x of [body, far]) {
    for (const e of [-1, 1]) {
      const z = e * (LONG / 2 + 0.012),
        f = (u, y) => [e * u, F + y, z]
      x.decal([f(-0.3, 0.2), f(0.3, 0.2), f(0.3, 0.66), f(-0.3, 0.66)], [0, 0, 1, 1], white, NUMBER)
    }
    const s = (u, y) => [WIDE / 2 + 0.012, F + y, -u]
    x.decal([s(-0.34, 0.16), s(0.34, 0.16), s(0.34, 0.68), s(-0.34, 0.68)], [0, 0, 1, 1], white, NUMBER)
  }
  far.box(-(WIDE / 2 + 0.01), F + 0.05, 0, 0.03, 1.82, 0.03, dark, PAINT)
  // One door leaf: panel below, glass above, a handle strip. Origin like the
  // cabin's; the other leaf is the same one turned round its middle.
  const leaf = new Builder(),
    leafGlass = new Builder(),
    lx = -WIDE / 2 - 0.028
  for (const [r, builder, look] of [[1, leaf, graphite], [2, leaf, red], [3, leaf, dark], [4, leafGlass, null]]) {
    const [y0, i0] = shellRows[r],
      [y1, i1] = shellRows[r + 1]
    const q = [[lx + i0, F + y0, 0.012], [lx + i0, F + y0, D - 0.01], [lx + i1, F + y1, D - 0.01], [lx + i1, F + y1, 0.012]]
    if (look) {
      builder.face(q, look, PAINT)
      builder.face(q.map(([x, y, z]) => [x + 0.035, y, z]).reverse(), lining, MATTE)
    } else builder.face(q, [1, 1, 1], CLEAR)
  }
  for (const z of [0.025, D - 0.025]) leaf.tube([lx + 0.02, F, z], [lx + 0.083, F + 1.923, z], 0.022, 0.022, dark, PAINT, 6)
  leaf.box(lx + .084, F + 1.898, D / 2, .052, .054, D - .006, dark, PAINT)
  leaf.box(lx - 0.004, F + 0.707, D / 2, 0.016, 0.027, D - 0.04, steel, STEEL)
  for (const y of [0.955, 1.285]) {
    leaf.box(lx + 0.018, F + y, 0.048, 0.08, 0.027, 0.067, graphite, PAINT)
  }
  leaf.tube([lx - 0.016, F + 0.95, 0.07], [lx - 0.016, F + 1.31, 0.07], 0.013, 0.013, steel, STEEL, 8)
  return { body, glass, far, grip, leaf, leafGlass, D }
}
// The leaf at -z is the one at +z mirrored, so it needs its own copy.
export function mirrored(b) {
  const m = new Builder()
  m.p = b.p.map((v, i) => (i % 3 === 2 ? -v : v))
  m.n = b.n.map((v, i) => (i % 3 === 2 ? -v : v))
  m.c = [...b.c]
  m.s = [...b.s]
  for (let i = 0; i < b.i.length; i += 3) m.i.push(b.i[i], b.i[i + 2], b.i[i + 1])
  return m
}

// --- Towers
export function tower(b, t, number, lift, towers) {
  const i = lift.up.indexOf(t), p = lift.pieces[i], q = lift.pieces[i - 1]
  const yaw = Math.atan2(p.dx + q.dx, p.dz + q.dz)
  const h = t.h, frame = lift.fixed('tower', t, yaw)
  b.frame(t.x, t.ground, t.z, yaw)
  b.tube([0, -9, 0], [0, 0.55, 0], 1.5, 1.35, concrete, MATTE, 16, 2)
  b.tube([0, 0.55, 0], [0, 0.56, 0], 1.35, 0.03, concrete, MATTE, 16, 2)
  b.tube([0, 0.56, 0], [0, 0.66, 0], 0.98, 0.98, steel, STEEL, 18)
  b.tube([0, 0.66, 0], [0, 0.67, 0], 0.98, 0.03, steel, STEEL, 18)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 2 * PI
    b.tube([0.85 * cos(a), 0.6, 0.85 * sin(a)], [0.85 * cos(a), 0.8, 0.85 * sin(a)], 0.04, 0.035, dark, STEEL, 6)
  }
  const r0 = 0.42 + h * 0.012
  b.tube([0, 0.66, 0], [0, h * 0.55, 0], r0, r0 * 0.88, steel, PAINT, 18)
  b.tube([0, h * 0.55, 0], [0, h + 0.7, 0], r0 * 0.88, r0 * 0.72, steel, PAINT, 18)
  b.tube([0, h * 0.55 - 0.08, 0], [0, h * 0.55 + 0.08, 0], r0 * 1.12, r0 * 1.12, steel, STEEL, 18)
  // Short overlapping sections follow the change in diameter up the pole.
  frame.pipe('foot', [[0, -8, 0], [0, -0.76, 0]], 1.39)
  frame.pipe('mast', [[0, 0.43, 0], [0, h * 0.55, 0]], r0 * 0.96)
  frame.pipe('mast', [[0, h * 0.55, 0], [0, h + 0.66 - r0 * 0.8, 0]], r0 * 0.8)
  // Crossarm, tapered towards the ropes, with a lifting frame on top.
  for (const s of [-1, 1]) {
    const ring = (x, w, y0, y1) => [[s * x, y0, -w], [s * x, y1, -w], [s * x, y1, w], [s * x, y0, w]]
    const a = ring(0.1, 0.32, h + 0.28, h + 0.86),
      c = ring(GAUGE + 0.35, 0.2, h + 0.42, h + 0.74)
    for (let i = 0; i < 4; i++) {
      const q = [a[i], a[(i + 1) % 4], c[(i + 1) % 4], c[i]]
      b.face(s > 0 ? q : [...q].reverse(), steel, PAINT)
    }
    b.face(s > 0 ? [...c] : [...c].reverse(), steel, PAINT)
    const arch = [[s * 1.2, h + 0.7, 0], [s * 1.2, h + 1.8, 0], [s * (GAUGE + 0.5), h + 1.8, 0], [s * (GAUGE + 0.5), h + 0.7, 0]]
    b.pipe(arch, 0.045, steel, STEEL, 6)
    frame.pipe('lifting frame', arch, 0.045)
    frame.box('crossarm', s * 1.73, h + 0.33, 0, 3.45, 0.48, 0.54)
    // Pitch each bank of four sheaves to the tangent on its side of
    // the tower. Their rims touch the underside of the 52 mm rope.
    const x = s * GAUGE
    for (const e of [-1, 1]) {
      const span = e < 0 ? q : p
      const slope = Math.atan((span.b.y - span.a.y - e * 4 * span.sag) / span.d)
      const rail = (x, y, z) => [x, h + y * cos(slope) + z * sin(slope), z * cos(slope) - y * sin(slope)]
      const beam = (u, y, z, w, height, length, color) => {
        const ring = f => [rail(u - w / 2, y, f), rail(u + w / 2, y, f), rail(u + w / 2, y + height, f), rail(u - w / 2, y + height, f)]
        const ends = [ring(z - length / 2), ring(z + length / 2)]
        b.loft(ends, () => [color, PAINT])
        b.face(ends[0].reverse(), color, PAINT)
        b.face(ends[1], color, PAINT)
        const [cx, cy, cz] = rail(u, y + height / 2, z)
        frame.box('sheave beam', cx, cy - height / 2, cz, w, height, length, -slope)
      }
      beam(x + s * 0.17, 0.12, e * 0.475, 0.09, 0.32, 0.95, graphite)
      beam(x + s * 0.13, -0.04, e * 1.02, 0.07, 0.2, 1.75, caution)
      for (const k of [-0.62, -0.21, 0.21, 0.62]) {
        const z = e * 1.02 + k
        const roller = u => rail(x + u, -0.191, z)
        b.tube(roller(-0.07), roller(0.07), 0.165, 0.165, dark, PLAIN, 14)
        for (const u of [-1, 1]) b.tube(roller(u * 0.071), roller(u * 0.074), 0.12, 0.02, steel, STEEL, 12)
        const [, cy, cz] = roller(0)
        frame.box('sheave', x, cy - 0.165, cz, 0.145, 0.33, 0.33, -slope)
      }
    }
    // Catwalk with a handrail outside the rollers.
    const cx = s * (GAUGE + 0.72)
    b.box(cx, h + 0.0, 0, 0.62, 0.05, 4.2, steel, STEEL, 0.4)
    frame.box('catwalk', cx, h, 0, 0.62, 0.05, 4.2)
    for (const z of [-2.05, -0.7, 0.7, 2.05]) {
      const post = [[cx + s * 0.29, h, z], [cx + s * 0.29, h + 1.05, z]]
      b.pipe(post, 0.02, caution, PAINT, 6)
      frame.pipe('railing', post, 0.02)
    }
    for (const y of [0.55, 1.05]) {
      const rail = [[cx + s * 0.29, h + y, -2.05], [cx + s * 0.29, h + y, 2.05]]
      b.pipe(rail, 0.02, caution, PAINT, 6)
      frame.pipe('railing', rail, 0.02)
    }
  }
  // Ladder inside safety hoops.
  const lz = r0 + 0.3
  frame.box('ladder', 0, 1, lz, 0.44, h + 0.1, 0.044)
  for (const x of [-0.2, 0.2]) b.tube([x, 1, lz], [x, h + 1.1, lz], 0.022, 0.022, steel, STEEL, 6)
  for (let y = 1.2; y < h + 1; y += 0.3) b.tube([-0.2, y, lz], [0.2, y, lz], 0.014, 0.014, steel, STEEL, 5)
  for (let y = 2.6; y < h + 0.9; y += 1.1) {
    const hoop = [-1, -0.6, 0, 0.6, 1].map((k) => [0.36 * Math.sin((k * PI) / 2), y, lz + 0.62 * Math.cos((k * PI) / 2)])
    b.pipe([[-0.2, y, lz], ...hoop, [0.2, y, lz]], 0.016, steel, STEEL, 5)
  }
  // Its number on a plate, for whoever has to find it in fog.
  for (const e of [-1, 1]) {
    const f = (u, y) => [e * u, 2.4 + y, e * (r0 + 0.03)]
    b.face([f(-0.3, 0), f(0.3, 0), f(0.3, 0.42), f(-0.3, 0.42)], white, PAINT)
    towerDigits(b, number, (u, y) => [e * u, 2.4 + y, e * (r0 + 0.045)])
  }
  towers.push({ x: t.x, z: t.z, y: t.ground - 2, top: t.y + 1, r: r0 + 0.3 })
}
import { DIGIT } from './signs.js'
function towerDigits(b, number, f) {
  const text = String(number),
    w = 0.2
  ;[...text].forEach((d, i) => {
    const x = (i - text.length / 2) * w,
      u = +d * DIGIT.u
    b.decal([f(x, 0.04), f(x + w, 0.04), f(x + w, 0.38), f(x, 0.38)], [u, 0, u + DIGIT.u, DIGIT.v], [1, 1, 1], SIGN)
  })
}

// --- Furniture of a station
function cone(b, x, y, z) {
  b.box(x, y, z, 0.38, 0.035, 0.38, hex(0x26282a), PLAIN)
  const o = hex(0xe8551c)
  b.lathe(x, y + 0.035, z, [[0.145, 0], [0.108, 0.2], [0.076, 0.36], [0.03, 0.62], [0.0, 0.64]], (r) => [r === 1 ? [0.85, 0.85, 0.82] : o, PLAIN], 16)
}
function rail(b, site, points, y, { h = 1.05, color = steel } = {}) {
  // Posts and two bars, solid enough to keep a queue in line.
  const layer = color === steel ? STEEL : PAINT
  points.forEach(([x, z], i) => {
    b.tube([x, y, z], [x, y + h, z], 0.026, 0.026, color, layer, 8)
    b.lathe(x, y, z, [[0.07, 0], [0.07, 0.02], [0.026, 0.03]], color, layer, 10)
    const n = points[i + 1]
    if (!n) return
    b.tube([x, y + h, z], [n[0], y + h, n[1]], 0.026, 0.026, color, layer, 8)
    b.tube([x, y + h * 0.52, z], [n[0], y + h * 0.52, n[1]], 0.018, 0.018, color, layer, 6)
    const L = hypot(n[0] - x, n[1] - z)
    for (let k = 1; k < L / 1.6; k++) {
      const t = k / (L / 1.6)
      if (t < 0.92) b.tube([x + (n[0] - x) * t, y, z + (n[1] - z) * t], [x + (n[0] - x) * t, y + h, z + (n[1] - z) * t], 0.022, 0.022, color, layer, 7)
    }
    const across = abs(n[0] - x) > abs(n[1] - z)
    site.box((x + n[0]) / 2, y - 0.3, (z + n[1]) / 2, across ? L + 0.3 : 0.44, h + 0.36, across ? 0.44 : L + 0.3)
  })
}
function gate(b, site, x, y, z) {
  // A turnstile: a steel cabinet with three arms and a green light.
  b.box(x, y, z, 0.24, 1.0, 0.9, hex(0xb9bdbf), STEEL)
  b.box(x, y + 1.0, z, 0.28, 0.05, 0.94, graphite, PAINT)
  b.box(x, y + 1.05, z + 0.3, 0.1, 0.012, 0.1, [0.15, 0.9, 0.3], LAMP)
  for (const a of [0.2, 2.3, 4.4]) b.tube([x + 0.12, y + 0.82, z], [x + 0.62, y + 0.82 + 0.16 * sin(a), z + 0.3 * cos(a)], 0.018, 0.018, steel, STEEL, 6)
  site.box(x, y, z, 0.6, 1.1, 1.1)
}
function hut(b, site, x, y, z) {
  // The operator's cabin: windows all round, a desk of lights, someone in it.
  const w = 2.3,
    d = 2.9,
    tone = hex(0x7c5a3a)
  b.box(x, y, z, w, 0.12, d, graphite, PAINT)
  for (const s of [-1, 1]) {
    b.box(x + (s * w) / 2 - s * 0.04, y + 0.12, z, 0.08, 0.86, d, tone, BOARDS, 1.4)
    b.box(x, y + 0.12, z + (s * d) / 2 - s * 0.04, w, 0.86, 0.08, tone, BOARDS, 1.4)
    for (const e of [-1, 1]) b.box(x + s * (w / 2 - 0.05), y + 0.1, z + e * (d / 2 - 0.05), 0.1, 2.3, 0.1, dark, PAINT)
    b.box(x + s * (w / 2 - 0.04), y + 0.98, z, 0.1, 0.06, d, dark, PAINT)
    b.box(x, y + 0.98, z + s * (d / 2 - 0.04), w, 0.06, 0.1, dark, PAINT)
  }
  b.box(x, y + 2.36, z, w + 0.5, 0.16, d + 0.5, graphite, PAINT)
  b.box(x, y + 2.33, z, 0.9, 0.03, 0.2, [1, 0.92, 0.75], LAMP)
  // Desk towards the cabins, which pass at lower x.
  b.box(x - w / 2 + 0.42, y + 0.12, z, 0.62, 0.72, d - 0.3, hex(0x50585d), PAINT)
  b.face([[x - w / 2 + 0.74, y + 0.84, z + d / 2 - 0.2], [x - w / 2 + 0.74, y + 0.84, z - d / 2 + 0.2], [x - w / 2 + 0.14, y + 1.02, z - d / 2 + 0.2], [x - w / 2 + 0.14, y + 1.02, z + d / 2 - 0.2]], hex(0x3a4146), PAINT)
  const lamps = [[0.1, 0.85, 0.25], [0.95, 0.2, 0.12], [1, 0.7, 0.1], [0.2, 0.5, 1]]
  for (let i = 0; i < 14; i++) b.box(x - w / 2 + 0.3 + (i % 2) * 0.16, y + 0.975 - (i % 2) * 0.045, z - 1.0 + i * 0.15, 0.05, 0.035, 0.05, lamps[(i * 7) % 4], LAMP)
  for (const k of [-0.7, 0.15]) {
    b.box(x - w / 2 + 0.2, y + 1.06, z + k, 0.04, 0.36, 0.56, dark, PAINT)
    b.face([[x - w / 2 + 0.225, y + 1.09, z + k + 0.25], [x - w / 2 + 0.225, y + 1.09, z + k - 0.25], [x - w / 2 + 0.225, y + 1.39, z + k - 0.25], [x - w / 2 + 0.225, y + 1.39, z + k + 0.25]], [0.12, 0.35, 0.42], LAMP)
  }
  b.lathe(x - w / 2 + 0.5, y + 0.93, z + 1.0, [[0.03, 0], [0.036, 0.09], [0.03, 0.09], [0.0, 0.02]], hex(0xe8e4da), PAINT, 12)
  b.tube([x + 0.2, y + 0.12, z - 0.1], [x + 0.2, y + 0.6, z - 0.1], 0.03, 0.03, steel, STEEL, 8)
  b.lathe(x + 0.2, y + 0.6, z - 0.1, [[0.2, 0], [0.21, 0.05], [0.0, 0.08]], graphite, CLOTH, 14)
  b.box(x + w / 2 - 0.12, y + 1.3, z + 0.7, 0.05, 0.5, 0.7, white, PLAIN)
  person(b, { at: [x - 0.08, y + 0.12, z + 0.35], turn: -PI / 2, pose: 'work', coat: hex(0xb02a22), legs: hex(0x23272c), hat: hex(0x27323a), tone: skinTones[0] })
  b.sign(x, y + 2.1, z + d / 2 + 0.03, 0, 0.2, cells.staff, red)
  b.sign(x, y + 2.1, z - d / 2 - 0.03, PI, 0.2, cells.staff, red)
  site.box(x, y - 0.2, z, w + 0.5, 2.9, d + 0.5)
  // Glass for the see-through pass, given back to the caller.
  const g = []
  for (const s of [-1, 1]) {
    g.push([[x + s * (w / 2 - 0.04), y + 1.04, z - d / 2 + 0.1], [x + s * (w / 2 - 0.04), y + 1.04, z + d / 2 - 0.1], [x + s * (w / 2 - 0.04), y + 2.36, z + d / 2 - 0.1], [x + s * (w / 2 - 0.04), y + 2.36, z - d / 2 + 0.1]])
    g.push([[x - w / 2 + 0.1, y + 1.04, z + s * (d / 2 - 0.04)], [x + w / 2 - 0.1, y + 1.04, z + s * (d / 2 - 0.04)], [x + w / 2 - 0.1, y + 2.36, z + s * (d / 2 - 0.04)], [x - w / 2 + 0.1, y + 2.36, z + s * (d / 2 - 0.04)]])
  }
  return g
}

// --- A whole station
export function station(b, glass, solids, lift, t, k, land, halls = []) {
  const site = new Site(solids, t.x, t.ground, t.z, t.yaw)
  const frame = lift.fixed('station', t, t.yaw)
  // Keep the walking and camera solids. The flight sweep and ragdoll share
  // the more detailed station frame, without a second set of contact walls.
  const wall = (name, ...dims) => {
    site.box(...dims, { lift: true })
    frame.box(name, ...dims)
  }
  b.frame(t.x, t.ground, t.z, t.yaw)
  glass.frame(t.x, t.ground, t.z, t.yaw)
  const end = t.end, // -1: line leaves towards +z only, +1: towards -z only
    W = end ? 9 : 10.6,
    // Platform reach along z: `line` ends are open, the closed end holds the
    // queue behind the wheel.
    lo = end === -1 ? -14 : -OUT - 1.5,
    hi = end === 1 ? 14 : OUT + 1.5,
    L = hi - lo,
    mid = (lo + hi) / 2,
    e = end || 1 // which way the public side lies
  const drive = k === 2
  {
    const [x, z] = site.world(0, mid)
    halls.push({ x, z, w: W + 0.4, d: L / 2 + 0.1, cos: site.cos, sin: site.sin })
  }
  // Ground slab, platforms either side, and the hall behind the wheel.
  const slab = (name, x, bottom, z, w, top, d, color, scale) => {
    b.box(x, bottom, z, w, top - bottom, d, color, MATTE, scale)
    frame.box(name, x, bottom, z, w, top - bottom, d)
    site.floor(x, top, z, w, d)
  }
  slab('pit', 0, -5, mid, 2 * W + 0.6, PIT, L, concrete, 4)
  site.box(0, -6, mid, 2 * W + 0.6, 6 + PIT - 0.25, L, { lift: true })
  const pale = hex(0xa5a39c)
  for (const s of [-1, 1]) {
    slab('platform', s * (W + 4.25) / 2, PIT, mid, W - 4.25, DECK, L, pale, 3)
    // The line to stay behind, and grip strips where people step across.
    b.box(s * 4.72, DECK, mid, 0.12, 0.006, L, caution, PAINT)
    for (let z = -6; z <= 6; z += 0.6) b.box(s * 4.42, DECK, z, 0.3, 0.008, 0.4, graphite, PLAIN)
  }
  if (end) {
    const z0 = 4.45,
      z1 = end > 0 ? hi : -lo
    slab('platform', 0, PIT, (e * (z0 + z1)) / 2, 8.5, DECK, z1 - z0, pale, 3)
  }
  // Glulam arches on steel feet, a boarded ceiling and a standing-seam roof.
  const eave = 5.3,
    crown = 8.3,
    bays = Math.round(L / 5.6),
    arch = (u) => [u * (W + 0.35), eave + (crown - eave) * Math.pow(max(0, 1 - u * u), 0.72)]
  for (let i = 0; i <= bays; i++) {
    const z = lo + 0.5 + ((L - 1) * i) / bays
    for (const s of [-1, 1]) {
      b.box(s * (W + 0.1), DECK, z, 0.34, 0.5, 0.34, graphite, PAINT)
      b.box(s * (W + 0.1), DECK + 0.5, z, 0.3, eave - DECK - 0.5, 0.42, wood[4], BOARDS, 1.6)
      wall('support', s * (W + 0.1), DECK, z, 0.34, eave - DECK, 0.42)
    }
    for (let q = 0; q < 12; q++) {
      const [x0, y0] = arch(-1 + q / 6),
        [x1, y1] = arch(-1 + (q + 1) / 6)
      const slope = Math.atan2(y1 - y0, x1 - x0), depth = 0.55 * cos(slope)
      frame.box('arch', (x0 + x1) / 2, (y0 + y1 - 0.55 - depth) / 2, z, hypot(x1 - x0, y1 - y0), depth, 0.26, 0, slope)
      for (const f of [-1, 1]) {
        const p = [[x0, y0 - 0.55, z + f * 0.13], [x1, y1 - 0.55, z + f * 0.13], [x1, y1, z + f * 0.13], [x0, y0, z + f * 0.13]]
        b.face(f > 0 ? p : p.reverse(), wood[4], BOARDS, 1.6)
      }
      b.face([[x0, y0 - 0.55, z - 0.13], [x1, y1 - 0.55, z - 0.13], [x1, y1 - 0.55, z + 0.13], [x0, y0 - 0.55, z + 0.13]], wood[4], BOARDS, 1.6)
    }
  }
  const R = 14,
    z0 = lo - 1.4,
    z1 = hi + 1.4
  for (let q = 0; q < R; q++) {
    const edge = (u) => {
      const [x, y] = arch(max(-1, min(1, u)))
      return abs(u) > 1 ? [Math.sign(u) * (W + 0.35 + (abs(u) - 1) * 8), y - (abs(u) - 1) * 2.4] : [x, y]
    }
    const [x0, y0] = edge(-1.12 + (2.24 * q) / R),
      [x1, y1] = edge(-1.12 + (2.24 * (q + 1)) / R)
    const slope = Math.atan2(y1 - y0, x1 - x0), depth = 0.3 * cos(slope)
    frame.box('roof', (x0 + x1) / 2, (y0 + y1 + 0.3 - depth) / 2, mid, hypot(x1 - x0, y1 - y0) + 0.1, depth, z1 - z0, 0, slope)
    b.face([[x0, y0 + 0.3, z1], [x1, y1 + 0.3, z1], [x1, y1 + 0.3, z0], [x0, y0 + 0.3, z0]], hex(0x6f7679), STEEL, 1.2)
    b.face([[x1, y1, z1], [x0, y0, z1], [x0, y0, z0], [x1, y1, z0]], wood[4], BOARDS, 1.8)
    for (const [z, f] of [[z1, 1], [z0, -1]]) {
      const p = [[x0, y0 - 0.04, z], [x1, y1 - 0.04, z], [x1, y1 + 0.32, z], [x0, y0 + 0.32, z]]
      b.face(f > 0 ? p : p.reverse(), graphite, PAINT)
    }
  }
  for (let i = 0; i < bays; i++) for (const s of [-1, 1]) b.box(s * 6.8, 6.35, lo + 0.5 + ((L - 1) * (i + 0.5)) / bays, 0.24, 0.06, 1.5, [1, 0.93, 0.8], LAMP)
  // Sides: boarded to the waist, glass above, open where people come and go.
  const doors = end ? [] : [[1, 3.5], [-1, -3.5]]
  for (const s of [-1, 1])
    for (let i = 0; i < bays; i++) {
      const za = lo + 0.5 + ((L - 1) * i) / bays + 0.25,
        zb = lo + 0.5 + ((L - 1) * (i + 1)) / bays - 0.25,
        zm = (za + zb) / 2
      if (doors.some(([ds, dz]) => ds === s && dz > za && dz < zb)) continue
      b.box(s * (W + 0.1), DECK, zm, 0.12, 0.95, zb - za, wood[2], BOARDS, 1.6)
      b.box(s * (W + 0.1), DECK + 0.95, zm, 0.2, 0.07, zb - za, dark, PAINT)
      b.box(s * (W + 0.1), 4.4, zm, 0.14, 0.1, zb - za, dark, PAINT)
      for (const u of [1 / 3, 2 / 3]) b.box(s * (W + 0.1), DECK + 1, za + (zb - za) * u, 0.07, 4.4 - DECK - 1, 0.07, dark, PAINT)
      glass.face([[s * (W + 0.1), DECK + 1, za], [s * (W + 0.1), DECK + 1, zb], [s * (W + 0.1), 4.42, zb], [s * (W + 0.1), 4.42, za]], [1, 1, 1], CLEAR)
      wall('wall', s * (W + 0.1), DECK, zm, 0.16, 4.5 - DECK, zb - za)
    }
  // The machinery: a housing over the rails, carried on two legs.
  const h0 = end === -1 ? -GAUGE - 1 : -OUT,
    h1 = end === 1 ? GAUGE + 1 : OUT,
    hz = (h0 + h1) / 2,
    hl = h1 - h0
  frame.box('housing', 0, 4.95, hz, 8.4, 1.3, hl)
  const profile = [[-4.15, 4.95], [-4.3, 5.25], [-4.2, 5.85], [-3.6, 6.25], [3.6, 6.25], [4.2, 5.85], [4.3, 5.25], [4.15, 4.95]]
  const ring = (z, r = 1) => profile.map(([x, y]) => [x * r, 5.6 + (y - 5.6) * r, z])
  b.loft([ring(h0, 0.86), ring(h0 + 0.5), ring(h1 - 0.5), ring(h1, 0.86)], (r, i) => [i === 1 || i === 5 ? red : shell, PAINT], { closed: false, crease: 0.8 })
  for (const [z, f] of [[h0, -1], [h1, 1]]) {
    const p = ring(z, 0.86)
    b.face(f > 0 ? p.reverse() : p, graphite, PAINT)
  }
  for (const s of [-1, 1]) {
    // Which way it goes and where he is, on the side of the housing.
    b.sign(s * 4.34, 5.36, hz, (s * PI) / 2, 0.44, [cells.top, cells.middle, cells.valley][k], null, 0)
    // Contour rail and the row of tyres that push the cabins along.
    frame.box('rail', s * GAUGE - 0.2, RAIL + 0.18, hz, 0.58, 0.4, hl)
    b.box(s * GAUGE, RAIL + 0.24, hz, 0.16, 0.05, hl, steel, STEEL)
    b.box(s * GAUGE, RAIL + 0.29, hz, 0.035, 0.2, hl, steel, STEEL)
    b.box(s * GAUGE, RAIL + 0.49, hz, 0.16, 0.05, hl, steel, STEEL)
    for (let z = h0 + 0.5; z < h1 - 0.3; z += 0.62) {
      if (end && z * end > 0) continue
      b.tube([s * GAUGE - 0.36, RAIL + 0.42, z], [s * GAUGE - 0.22, RAIL + 0.42, z], 0.24, 0.24, dark, PLAIN, 14)
      b.tube([s * GAUGE - 0.22, RAIL + 0.42, z], [s * GAUGE - 0.21, RAIL + 0.42, z], 0.12, 0.02, steel, STEEL, 10)
    }
    b.box(s * GAUGE - 0.45, RAIL + 0.36, hz, 0.1, 0.16, hl, caution, PAINT)
  }
  if (end) {
    // The rail goes round behind the wheel.
    const arcs = Array.from({ length: 17 }, (_, i) => {
      const a = (i / 16) * PI
      return [GAUGE * cos(a), e * GAUGE * sin(a)]
    })
    for (const y of [RAIL + 0.265, RAIL + 0.515]) {
      const path = arcs.map(([x, z]) => [x, y, z])
      b.pipe(path, 0.045, steel, STEEL, 6)
      frame.pipe('rail', path, 0.045)
    }
  }
  const legs = end ? [-e * 13, -e * 5.5] : [-9, 9]
  for (const z of legs) {
    const foot = (y, w, d) => [[-w, y, z + d], [w, y, z + d], [w, y, z - d], [-w, y, z - d]]
    b.loft([foot(PIT, 0.62, 0.5), foot(1.6, 0.44, 0.4), foot(4.2, 0.4, 0.4), foot(5.0, 1.5, 0.5)], () => [steel, PAINT], { crease: 0.9 })
    b.box(0, PIT, z, 1.7, 0.12, 1.5, graphite, PAINT)
    site.box(0, 0, z, 1.7, 5, 1.5, { lift: true })
    frame.box('base', 0, PIT, z, 1.7, 0.12, 1.5)
    frame.box('support', 0, PIT + 0.12, z, 1.08, 1.28, 0.92)
    frame.box('support', 0, 1.6, z, 0.84, 2.6, 0.8)
    frame.box('capital', 0, 4.2, z, 2.0, 0.8, 0.9)
  }
  if (end) machine(b, site, drive, e)
  // Public side. Going up starts at +x, coming down arrives at -x. At the top
  // people leave on the +x side and board for the way down at -x.
  const board = k === 0 ? -1 : 1
  if (end) {
    const back = e * (end > 0 ? hi : -lo)
    // Glazed end wall with a way in and a way out.
    const gap = [board * 6.3, -board * 6.3]
    for (const [xa, xb] of [[-W, -7.8], [-4.8, 4.8], [7.8, W]]) {
      const w = xb - xa,
        x = (xa + xb) / 2
      b.box(x, DECK, back, w, 0.95, 0.12, wood[2], BOARDS, 1.6)
      b.box(x, DECK + 0.95, back, w, 0.07, 0.2, dark, PAINT)
      glass.face([[xa, DECK + 1, back], [xb, DECK + 1, back], [xb, 4.42, back], [xa, 4.42, back]], [1, 1, 1], CLEAR)
      for (let u = xa; u <= xb + 0.01; u += w / max(1, Math.round(w / 1.6))) b.box(u, DECK + 1, back, 0.07, 3.45, 0.07, dark, PAINT)
      wall('wall', x, DECK, back, w, 4.45 - DECK, 0.16)
    }
    b.box(0, 4.4, back, 2 * W, 0.12, 0.16, dark, PAINT)
    for (const x of gap) {
      frame.box('lintel', x, 4.4, back, 3, 0.12, 0.16)
      for (const s of [-1, 1]) {
        b.box(x + s * 1.5, DECK, back, 0.16, 3.9, 0.2, wood[3], BOARDS, 1.2)
        frame.box('door frame', x + s * 1.5, DECK, back, 0.16, 3.9, 0.2)
      }
      const way = x === gap[0] ? cells.in : cells.out,
        flip = e > 0 ? 0 : PI
      b.sign(x, 3.45, back + e * 0.14, flip, 0.5, way, graphite)
      b.sign(x, 3.45, back - e * 0.14, flip + PI, 0.5, x === gap[0] ? cells.doors : cells.out, graphite)
      ramp(b, site, frame, land, x, back, e, 3)
    }
    b.sign(0, 4.75, back + e * 0.25, e > 0 ? 0 : PI, 0.95, cells.gondola, graphite, 0.08)
    // Three lanes back and forth, two turnstiles at the end of them.
    const q = (x, z) => [board * x, e * z],
      Y = DECK
    rail(b, site, [q(4.75, 12.6), q(4.75, 6.6)], Y)
    rail(b, site, [q(6.05, 10.9), q(6.05, 6.6)], Y)
    rail(b, site, [q(7.35, 12.6), q(7.35, 8.2)], Y)
    gate(b, site, board * 8.6, Y, e * 6.4)
    gate(b, site, board * 7.3, Y, e * 6.4)
    for (const [x, z] of [[4.75, 5.3], [4.9, -7.4], [8.4, -8.2]]) cone(b, board * x, Y, e * z)
    // A rope across the way out, so nobody queues there.
    rail(b, site, [q(-4.75, 12.6), q(-4.75, 8.8)], Y, { color: caution })
    for (const z of [8, 5.6]) cone(b, -board * 4.9, Y, e * z)
    for (const p of hut(b, site, board * 7.6, Y, -e * 6.6)) glass.face(p, [1, 1, 1], CLEAR)
    b.sign(board * 4.9, 3.1, -e * 4.9, board * -PI / 2, 0.34, cells.wait, caution)
    b.tube([board * 4.92, 3.44, -e * 4.9], [board * 4.92, 5.0, -e * 4.9], 0.02, 0.02, dark, STEEL, 6)
    person(b, { at: [board * 8.3, Y, e * 1.6], turn: board * -PI / 2, pose: 'wave', coat: hex(0x23313c), vest: hex(0xe8551c), hat: hex(0x23313c), tone: skinTones[1] })
    site.box(board * 8.3, Y, e * 1.6, 0.7, 1.9, 0.7)
    // Somewhere to sit, and a map of the runs.
    bench(b, site, -board * 8.2, Y, e * 3.5, 0)
    bench(b, site, -board * 8.2, Y, e * 0.8, 0)
  } else {
    for (const [s, dz] of doors) {
      ramp(b, site, frame, land, s * (W + 0.1), dz, s, 3, true)
      b.sign(s * (W + 0.45), 3.6, dz, (s * PI) / 2, 0.42, cells.in, graphite)
      b.sign(s * 6.6, 3.2, dz * 1.0, s > 0 ? -PI / 2 : PI / 2, 0.4, s > 0 ? cells.up : cells.down, graphite)
      b.tube([s * 6.6, 3.6, dz], [s * 6.6, 6.6, dz], 0.02, 0.02, dark, STEEL, 6)
      const q = (z) => [s * 7.6, dz + z]
      rail(b, site, [q(-1.9), q(-5.2)], DECK)
      rail(b, site, [[s * 9, dz - 1.9], [s * 9, dz - 5.2]], DECK)
      for (const z of [2.6, 4.4]) cone(b, s * 5.2, DECK, dz + z)
      cone(b, s * 5.2, DECK, dz - 6.5)
      bench(b, site, s * 9.9, DECK, dz + 5.5, 0)
    }
    for (const p of hut(b, site, 8.6, DECK, 12.6)) glass.face(p, [1, 1, 1], CLEAR)
    b.sign(W + 0.45, 4.7, 0, PI / 2, 0.8, cells.gondola, graphite, 0.08)
    b.sign(-W - 0.45, 4.7, 0, -PI / 2, 0.8, cells.gondola, graphite, 0.08)
  }
  return site
}
function ramp(b, site, frame, land, x, z, out, w, sideways = false) {
  // From the deck down to whatever the ground does outside.
  const run = 4.2
  const at = (u, v) => (sideways ? [x + out * v, z + u] : [x + u, z + out * v])
  const ground = min(...[-0.5, 0, 0.5].map((u) => {
    const [px, pz] = at(u * w, run),
      [wx, wz] = site.world(px, pz)
    return land(wx, wz) - site.y
  }))
  const low = min(DECK - 0.1, ground),
    rise = (low - DECK) / run
  const [a, c, d, f] = [at(-w / 2, 0), at(w / 2, 0), at(w / 2, run), at(-w / 2, run)]
  const top = [[a[0], DECK, a[1]], [c[0], DECK, c[1]], [d[0], low, d[1]], [f[0], low, f[1]]]
  const up = (q) => {
    const [p0, p1, p2] = q
    return (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]) > 0 ? q : [...q].reverse()
  }
  b.face(up(top), concrete, MATTE, 3)
  // Offset the centre along the normal, keeping both ends of the top
  // face flush with the drawn ramp. The local +z axis runs downhill.
  const turn = sideways ? (out * PI) / 2 : out > 0 ? 0 : PI
  const pitch = Math.atan(-rise), half = cos(pitch)
  const [cx, cz] = at(0, run / 2 - half * sin(pitch))
  frame.box('ramp', cx, (DECK + low) / 2 - half * (1 + cos(pitch)), cz,
    w, 2 * half, hypot(run, DECK - low), pitch, 0, turn)
  for (const [p, q] of [[top[1], top[2]], [top[0], top[3]]]) {
    const s = [p, q, [q[0], q[1] - 2, q[2]], [p[0], p[1] - 2, p[2]]]
    b.face(s, concrete, MATTE, 3)
    b.face([...s].reverse(), concrete, MATTE, 3)
  }
  for (const u of [-w / 2 + 0.08, w / 2 - 0.08]) {
    const p = at(u, 0.2),
      q = at(u, run - 0.2)
    for (const [t, y] of [[0, DECK + rise * 0.2], [0.5, DECK + rise * run * 0.5], [1, DECK + rise * (run - 0.2)]]) {
      const [px, pz] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
      b.tube([px, y - 0.05, pz], [px, y + 1.0, pz], 0.025, 0.025, steel, STEEL, 8)
      frame.pipe('railing', [[px, y - 0.05, pz], [px, y + 1.0, pz]], 0.025)
    }
    const bar = [[p[0], DECK + rise * 0.2 + 1, p[1]], [q[0], DECK + rise * (run - 0.2) + 1, q[1]]]
    b.tube(...bar, 0.028, 0.028, steel, STEEL, 8)
    frame.pipe('railing', bar, 0.028)
    const [mx, mz] = at(u, run / 2)
    site.box(mx, low - 0.5, mz, sideways ? run : 0.3, DECK - low + 1.7, sideways ? 0.3 : run, { lift: true })
  }
  // A floor whose own z runs down the ramp.
  const [mx, mz] = at(0, run / 2 - 0.2)
  site.floor(mx, DECK + rise * (run / 2 - 0.2), mz, w, run + 0.4, rise, turn)
}
function bench(b, site, x, y, z) {
  for (let i = 0; i < 4; i++) b.box(x - 0.18 + i * 0.12, y + 0.42, z, 0.1, 0.05, 1.9, wood[4], BOARDS, 1)
  for (const k of [-0.75, 0.75]) b.box(x, y, z + k, 0.44, 0.42, 0.08, graphite, PAINT)
  site.box(x, y, z, 0.8, 0.6, 2.2)
}
function machine(b, site, drive, e) {
  // Under the wheel: at the bottom the drive, at the top the tensioner.
  const Y = PIT
  b.box(0, Y, 0, 3.4, 0.14, 3.4, graphite, PAINT)
  b.tube([0, Y, 0], [0, RAIL + 0.1, 0], drive ? 0.5 : 0.32, drive ? 0.42 : 0.3, steel, PAINT, 20)
  if (drive) {
    b.lathe(0, Y + 0.14, 0, [[0.95, 0], [0.98, 0.2], [0.98, 1.0], [0.8, 1.3], [0.55, 1.45]], hex(0x2f5d7d), PAINT, 24)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 2 * PI
      b.tube([0.9 * cos(a), Y + 1.14, 0.9 * sin(a)], [0.9 * cos(a), Y + 1.22, 0.9 * sin(a)], 0.035, 0.035, dark, STEEL, 6)
    }
    // The motor lies in front, finned, with its fan cowl and cable box.
    const z = -e * 2.5
    b.box(0, Y, z, 1.3, 0.34, 1.9, graphite, PAINT)
    b.tube([0, Y + 0.85, z - 0.8], [0, Y + 0.85, z + 0.8], 0.5, 0.5, hex(0x2f5d7d), PAINT, 24)
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * 2 * PI
      b.box(0.52 * cos(a), Y + 0.85 + 0.52 * sin(a) - 0.03, z, 0.05, 0.06, 1.45, hex(0x2f5d7d), PAINT)
    }
    b.box(0.0, Y + 1.36, z, 0.5, 0.3, 0.5, hex(0xb9bdbf), PAINT)
    b.tube([0, Y + 0.85, -e * 1.68], [0, Y + 0.85, -e * 0.9], 0.13, 0.13, steel, STEEL, 12)
    b.tube([0, Y + 0.85, -e * 1.42], [0, Y + 0.85, -e * 1.36], 0.42, 0.42, steel, STEEL, 24)
    b.box(0.3, Y + 0.6, -e * 1.39, 0.2, 0.5, 0.2, caution, PAINT)
    // Oil pump and hoses, control cabinets with a warning on them.
    b.box(-1.15, Y, e * 1.6, 0.8, 0.8, 0.6, hex(0x9aa1a5), PAINT)
    b.pipe([[-0.9, Y + 0.7, e * 1.5], [-0.7, Y + 1.0, e * 1.2], [-0.6, Y + 0.9, e * 0.8]], 0.03, dark, PLAIN, 6)
    for (const x of [0.2, 0.95]) {
      b.box(x, Y, e * 2.05, 0.7, 1.9, 0.45, hex(0xb9bdbf), PAINT)
      b.box(x + 0.25, Y + 0.95, e * 1.81, 0.03, 0.16, 0.03, dark, STEEL)
    }
    b.sign(0.58, Y + 1.3, e * 1.815, e > 0 ? PI : 0, 0.16, cells.volts, caution, 0.01)
  } else {
    // A carriage on rails that hydraulic rams pull back to keep the rope tight.
    for (const s of [-1, 1]) {
      b.box(s * 0.9, Y + 0.14, 0, 0.12, 0.16, 3.2, steel, STEEL)
      b.tube([s * 0.9, Y + 0.6, -1.5], [s * 0.9, Y + 0.6, 0.2], 0.13, 0.13, caution, PAINT, 14)
      b.tube([s * 0.9, Y + 0.6, 0.2], [s * 0.9, Y + 0.6, 1.2], 0.06, 0.06, steel, STEEL, 12)
    }
    b.box(0, Y + 0.3, 0, 2.3, 0.5, 1.2, hex(0x2f5d7d), PAINT)
  }
  const g = 1.72,
    ring = [[-g, -g], [g, -g], [g, g], [-g, g], [-g, -g]].map(([x, z]) => [x, z * 1.6])
  rail(b, site, ring, Y, { color: caution })
  site.box(0, Y, 0, 3.5, 4.4, 5.4)
}
// The wheel itself turns, so it is drawn apart. Origin at its hub.
export function bullwheel() {
  const b = new Builder(),
    r = GAUGE - 0.1,
    n = 40
  const pts = Array.from({ length: n + 1 }, (_, i) => [(r - 0.02) * cos((i / n) * 2 * PI), 0, (r - 0.02) * sin((i / n) * 2 * PI)])
  b.lathe(0, -0.12, 0, [[r - 0.32, 0], [r + 0.06, 0], [r - 0.04, 0.1], [r + 0.06, 0.2], [r - 0.32, 0.2], [r - 0.32, 0]], caution, PAINT, n)
  b.pipe(pts, 0.05, dark, STEEL, 6)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 2 * PI
    b.tube([0.4 * cos(a), 0, 0.4 * sin(a)], [(r - 0.3) * cos(a), 0, (r - 0.3) * sin(a)], 0.13, 0.09, caution, PAINT, 8)
  }
  b.lathe(0, -0.22, 0, [[0.0, 0], [0.55, 0], [0.55, 0.44], [0.3, 0.52], [0, 0.52]], steel, STEEL, 24)
  return b
}
