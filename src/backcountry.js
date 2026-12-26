import * as T from 'three'
import { MIRRORED } from './mirror.js'
import { BOARDS, Builder, CLOTH, DIRT, LOGS, MATTE, PAINT, PLAIN, RUBBLE, STEEL, hex } from './build.js'
import { eagle, elk, goat, herd, hiker, marmot } from './creatures.js'
import { person } from './people.js'
import { ropeMesh } from './resort.js'
import { cells, plaque } from './signs.js'
import { meshOf } from './skins.js'
import { Site } from './solids.js'
import { release } from './thrift.js'
import { car } from './village.js'
import { rng } from './world.js'

// What people have left on the Fourteeners, and who is up there today: signed
// trails with cairns and footbridges, a trailhead, tents, hikers on their way
// up and down, an old silver mine with its ore tramway, a timber mill by the
// falls, elk, goats, marmots and an eagle.
const { PI, atan2, ceil, cos, floor, hypot, max, min, sin, sqrt } = Math
const old = [0x8b8378, 0x7a7065, 0x9a9184, 0x6d6258].map(hex),
  pine = [0x7b5c3c, 0x6b4e33, 0x8a6b48].map(hex),
  rust = [0x8a4f30, 0x75432b, 0x9b6238].map(hex),
  iron = hex(0x4a3a31),
  stone = [0x9a9186, 0x857c72, 0xab9f90, 0x8f7a68].map(hex),
  ROCK = 0
const brown = '#4f3320',
  cream = '#f3e6c4'
const words = (name, text, ground = brown, ink = cream) => plaque('high-' + name, text, ground, ink)
for (const [name, text] of [
  ['basin', 'MONARCH BASIN TRAILHEAD'],
  ['mirror', '\u2191 MIRROR LAKE  0.5 MI'],
  ['peak5', '\u2191 MONARCH PEAK  5.8 MI'],
  ['loop', 'ASPEN LOOP  2.6 MI \u2192'],
  ['spruce', '\u2191 SPRUCE LAKE  2.5 MI'],
  ['peak3', '\u2191 MONARCH PEAK  3.3 MI'],
  ['shieldlake', '\u2190 SHIELD LAKE  2.4 MI'],
  ['columbine', 'COLUMBINE BASIN  2.3 MI \u2192'],
  ['silver', '\u2190 SILVER BASIN  1.3 MI'],
  ['sapphire', '\u2191 SAPPHIRE LAKE  1.0 MI'],
  ['peak2', '\u2191 MONARCH PEAK  2.1 MI'],
  ['lake', 'SAPPHIRE LAKE  11,680 FT'],
  ['summit', 'MONARCH PEAK  14,413 FT'],
  ['shield', 'THE SHIELD  13,898 FT'],
  ['mine', 'SILVER BASIN MINE  1884'],
]) words(name, text)
words('danger', 'DANGER  KEEP OUT', '#b02a22', '#f7f2e8')
words('swing', 'SWING BRIDGE  FIVE AT A TIME', '#4f3320', '#f3e6c4')
words('bear', 'STORE FOOD IN BEAR BOXES', '#2f6b45', '#f7f2e8')

const at = (list, i) => list[max(0, min(list.length - 1, i))]
// A path as points every `step` metres, with the way it runs.
function along(points, step) {
  const out = []
  let left = 0
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]],
      d = hypot(b[0] - a[0], b[1] - a[1])
    for (; left < d; left += step) out.push([a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d])
    left -= d
  }
  return out.map((p, i) => {
    const a = at(out, i - 2),
      b = at(out, i + 2)
    return { x: p[0], z: p[1], yaw: atan2(b[0] - a[0], b[1] - a[1]), s: i * step }
  })
}
const nearest = (path, x, z) => path.reduce((a, b) => (hypot(b.x - x, b.z - z) < hypot(a.x - x, a.z - z) ? b : a))

// Posts with boards, facing somebody who comes along the path.
function signpost(k, site, x, y, z, yaw, names) {
  k.frame(x, y, z, yaw)
  const wide = max(...names.map((n) => cells['high-' + n].wide)) * 0.17
  for (const e of [-1, 1]) k.box(e * (wide / 2 - 0.14), -0.5, -0.09, 0.11, 2.15 + 0.06 * e, 0.11, pine[1], BOARDS, 1)
  names.forEach((n, i) => {
    const h = 0.17,
      w = h * cells['high-' + n].wide
    k.sign((w - wide) / 2 * (names.length > 1 ? 1 : 0), 1.4 - i * 0.215, 0, 0, h, cells['high-' + n], hex(0x3f2a1b), 0.05)
  })
  const s = new Site(site, x, y, z, yaw)
  s.box(0, -0.5, -0.09, wide, 2.2, 0.2)
}
function cairn(b, tall) {
  const r = rng(12)
  let y = -0.1
  for (let i = 0; i < 8; i++) {
    const s = 0.34 * (1 - i * 0.085),
      h = 0.13 * (1 - i * 0.05)
    b.ball((r() - 0.5) * 0.06, y + h * 0.6, (r() - 0.5) * 0.06, s * (0.9 + 0.3 * r()), h * 0.75, s * (0.9 + 0.3 * r()), stone[i % 4], ROCK, 7)
    if (i < 3) for (let j = 0; j < 4; j++) b.ball(cos(j * 1.6 + i) * s * 0.9, y + 0.05, sin(j * 1.6 + i) * s * 0.9, 0.14, 0.09, 0.13, stone[(i + j) % 4], ROCK, 6)
    y += h * 1.15
  }
  if (tall) b.tube([0, 0.3, 0], [0.05, 1.9, 0.02], 0.035, 0.028, old[0], BOARDS, 6)
}
// Two logs across a creek, planks on them and a rail to hold.
function footbridge(k, built, a, b, land) {
  const x = (a.x + b.x) / 2,
    z = (a.z + b.z) / 2,
    L = hypot(b.x - a.x, b.z - a.z) + 0.7,
    yaw = atan2(b.x - a.x, b.z - a.z),
    ya = land(a.x, a.z) + 0.14,
    yb = land(b.x, b.z) + 0.14,
    y = (ya + yb) / 2,
    rise = (yb - ya) / L,
    r = rng(floor(x * 7 + z))
  k.frame(x, y, z, yaw)
  for (const e of [-1, 1]) k.tube([e * 0.36, -0.2 - (rise * L) / 2, -L / 2 - 0.25], [e * 0.36, -0.2 + (rise * L) / 2, L / 2 + 0.25], 0.15, 0.13, pine[1], LOGS, 8)
  const n = ceil(L / 0.24)
  for (let i = 0; i < n; i++) {
    const v = ((i + 0.5) / n - 0.5) * L
    k.plank((r() - 0.5) * 0.05, rise * v - 0.055 + 0.012 * r(), v, 1.16, 0.055, 0.205, at(old, floor(r() * 4)), i * 5 + floor(x))
  }
  for (const e of L > 6 ? [-1, 1] : [1]) {
    const m = max(2, ceil(L / 1.9) + 1)
    for (let i = 0; i < m; i++) {
      const v = (i / (m - 1) - 0.5) * (L - 0.3)
      k.box(e * 0.56, rise * v - 0.35, v, 0.09, 1.35, 0.09, pine[0], BOARDS, 1)
    }
    k.tube([e * 0.56, 0.98 - (rise * L) / 2, -L / 2], [e * 0.56, 0.98 + (rise * L) / 2, L / 2], 0.05, 0.045, pine[2], LOGS, 7)
    k.tube([e * 0.56, 0.52 - (rise * L) / 2, -L / 2], [e * 0.56, 0.52 + (rise * L) / 2, L / 2], 0.035, 0.035, pine[2], LOGS, 6)
  }
  const s = new Site(built, x, y, z, yaw)
  s.floor(0, 0, 0, 1.25, L + 0.5, rise)
}
// A swing bridge over the gorge: planks on two cables, ropes to hold, and all
// of it hangs from two pairs of posts. It is lowest in the middle.
export function hanging(k, built, [ax, az, ay, bx, bz, by], strands, seed = 0) {
  const L = hypot(bx - ax, bz - az),
    yaw = atan2(bx - ax, bz - az),
    x = (ax + bx) / 2,
    z = (az + bz) / 2,
    ya = ay + 0.35,
    yb = by + 0.35,
    sag = 0.045 * L,
    r = rng(5 + seed),
    c = cos(yaw),
    s = sin(yaw),
    deck = (t) => ya + (yb - ya) * t - sag * 4 * t * (1 - t),
    rail = (t) => ya + (yb - ya) * t + 1.12 + 0.75 * (2 * t - 1) ** 2 - sag * 0.96 * 4 * t * (1 - t),
    p = (u, y, t) => ({ x: x + c * u + s * (t - 0.5) * L, y, z: z - s * u + c * (t - 0.5) * L })
  k.frame(x, 0, z, yaw)
  // Planks, no two alike, and here and there a new one.
  const n = floor(L / 0.31)
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n
    if (i % 41 === 23) continue
    k.plank((r() - 0.5) * 0.09, deck(t) - 0.06 + 0.014 * r(), (t - 0.5) * L, 1.22 + 0.12 * r(), 0.055, 0.235, i % 17 === 5 ? pine[2] : at(old, floor(r() * 4)), i * 3 + seed)
  }
  const m = ceil(L / 1.25)
  for (let i = 0; i < m; i++) {
    const [t, q] = [i / m, (i + 1) / m]
    for (const e of [-1, 1]) {
      const u = e * 0.62
      strands.push([p(u * 0.9, deck(t) - 0.07, t), p(u * 0.9, deck(q) - 0.07, q)], [p(u, rail(t), t), p(u, rail(q), q)], [p(u, rail(t), t), p(u * 0.95, deck(t), t)])
      // A net along both sides, so that nobody slips through.
      strands.push(i % 2 ? [p(u, rail(t) - 0.02, t), p(u * 0.95, deck(q), q)] : [p(u * 0.95, deck(t), t), p(u, rail(q) - 0.02, q)])
    }
  }
  // Ends: two posts with a beam, held back by stays, on a landing of logs.
  for (const [t, y, way] of [[0, ya, -1], [1, yb, 1]]) {
    const v = (t - 0.5) * L
    for (const e of [-1, 1]) {
      k.tube([e * 0.86, y - 2.2, v], [e * 0.74, y + 2.75, v], 0.16, 0.13, pine[1], LOGS, 8)
      strands.push([p(e * 0.62, rail(t), t), p(e * 0.76, y + 2.45, t)], [p(e * 0.76, y + 2.45, t), p(e * 1.5, y - 0.5, t + (way * 4.6) / L)])
      k.tube([e * 1.5, y - 1.3, v + way * 4.6], [e * 1.46, y + 0.05, v + way * 4.7], 0.11, 0.1, old[1], LOGS, 7)
    }
    k.tube([-1.15, y + 2.5, v], [1.15, y + 2.5, v], 0.12, 0.11, pine[0], LOGS, 8)
    for (let i = 0; i < 5; i++) k.plank(0, y - 0.075, v + way * (0.14 + i * 0.26), 1.5, 0.07, 0.24, at(old, i + 1), i + 20)
    k.box(0, y - 0.5, v + way * 0.6, 1.4, 0.42, 1.1, pine[1], BOARDS, 1.4)
    k.sign(0, y + 2.66, v + way * 0.05, way > 0 ? 0 : PI, 0.3, cells['high-swing'], pine[1], 0.05)
  }
  // Floors for his feet, and something to hit for whoever flies too low.
  const parts = ceil(L / 5),
    site = new Site(built, x, 0, z, yaw)
  for (let i = 0; i < parts; i++) {
    const [t, q] = [i / parts, (i + 1) / parts],
      long = L / parts,
      v = ((t + q) / 2 - 0.5) * L,
      y = (deck(t) + deck(q)) / 2
    site.floor(0, y, v, 1.3, long + 0.1, (deck(q) - deck(t)) / long)
    site.box(0, min(deck(t), deck(q)) - 0.3, v, 1.3, 0.16, long)
  }
  for (const [t, y, way] of [[0, ya, -1], [1, yb, 1]]) {
    site.floor(0, y, (t - 0.5) * L + way * 0.7, 1.6, 1.5)
    site.floor(0, y - 0.24, (t - 0.5) * L + way * 1.8, 1.8, 1.0)
    for (const e of [-1, 1]) site.box(e * 0.8, y - 2, (t - 0.5) * L, 0.28, 4.7, 0.28)
  }
  return { at: (t, u = 0) => ({ ...p(u, deck(t), t), yaw }), long: L }
}
// A dome tent with a fly, its door half open. Cloth hangs in a little between the poles.
function tent(k, color) {
  const n = 32,
    m = 9,
    W = 1.35,
    D = 1.15,
    H = 1.12,
    light = color.map((v) => min(1, v * 1.35 + 0.05)),
    skirt = color.map((v) => v * 0.5),
    P = (i, j) => {
      const a = (i / n) * 2 * PI,
        t = min(1.545, (j / m) * (PI / 2)),
        s = 1 - 0.075 * Math.abs(sin((a - 0.785) * 2)) * cos(t) ** 0.7
      return [W * cos(a) * cos(t) ** 0.72 * s, H * sin(t) ** 0.94 * (1 - 0.05 * (1 - s) * 10 * sin(t)) - 0.03, D * sin(a) * cos(t) ** 0.72 * s]
    },
    rings = Array.from({ length: m + 1 }, (_, j) => Array.from({ length: n }, (_, i) => P(i, m - j)))
  k.loft(rings, (r, i) => {
    const j = m - 1 - r,
      door = i >= 6 && i <= 9 && j < 5 && !(i === 9 && j > 3)
    return [door ? hex(0x211f1d) : j < 1 ? skirt : (i >= 4 && i < 12) || (i >= 20 && i < 28) ? light : color, CLOTH]
  }, { crease: 0.2 })
  for (const o of [0.785, 2.356]) {
    let p = null
    for (let i = 0; i <= 16; i++) {
      const t = (i / 16) * PI,
        q = [W * 1.01 * cos(t) * cos(o) * Math.abs(cos(t)) ** -0.24, H * 1.015 * sin(t), D * 1.01 * cos(t) * sin(o) * Math.abs(cos(t)) ** -0.24].map((v) => (Number.isFinite(v) ? v : 0))
      if (p) k.tube(p, q, 0.009, 0.009, hex(0x4a4d50), STEEL, 5)
      p = q
    }
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.tube([x * 0.62, 0.72, z * 0.54], [x * 1.5, -0.02, z * 1.35], 0.005, 0.005, hex(0xd9d4c4), CLOTH, 3)
}
function campfire(k, r) {
  for (let i = 0; i < 9; i++) k.ball(0.42 * cos(i * 0.698), 0.05, 0.42 * sin(i * 0.698), 0.12, 0.1, 0.11, stone[i % 4], ROCK, 6)
  for (let i = 0; i < 4; i++) k.tube([0.26 * cos(i * 1.6), 0.02, 0.26 * sin(i * 1.6)], [0.05 * cos(i), 0.24, 0.05 * sin(i)], 0.035, 0.03, hex(0x2a211b), LOGS, 5)
}
const jackets = [0xb23f2b, 0x2c6890, 0xbd8a30, 0x3f7a58, 0x65487c, 0xc06a80].map(hex)
function camp(k, built, land, [x, z, yaw], tents, colors) {
  const put = (u, v, turn = 0) => {
    const px = x + u * cos(yaw) + v * sin(yaw),
      pz = z - u * sin(yaw) + v * cos(yaw)
    k.frame(px, land(px, pz), pz, yaw + turn)
    return [px, pz]
  }
  tents.forEach(([u, v, turn], i) => {
    const [px, pz] = put(u, v, turn)
    tent(k, hex(colors[i]))
    built.add({ x: px, z: pz, y: land(px, pz) - 1, top: land(px, pz) + 0.95, w: 1.05, d: 0.95, cos: cos(yaw + turn), sin: sin(yaw + turn) })
  })
  put(0, 0)
  campfire(k)
  for (const [u, v, turn] of [[-1.5, 0.3, 0.2], [1.4, -0.5, 2.9]]) {
    put(u, v, turn)
    k.tube([-0.9, 0.16, 0], [0.9, 0.16, 0], 0.19, 0.17, old[1], LOGS, 9)
  }
  put(-1.45, 0.35, 1.35)
  person(k, { at: [0, -0.16, 0], pose: 'sit', coat: hex(colors[0]), legs: hex(0x3b4a55), hat: hex(0x8a3324) })
  put(1.3, -0.9, -1.5)
  person(k, { at: [0, -0.16, 0], pose: 'sit', coat: hex(0x3d7a6a), legs: hex(0x4a4038), hair: hex(0x2a1c14), height: 0.96 })
  // A pack against the log, a pot, a bear box.
  put(0.75, 1.15, 0.6)
  k.loft([[0, 0.17], [0.08, 0.2], [0.42, 0.19], [0.6, 0.12], [0.66, 0.02]].map(([y, w]) => Array.from({ length: 8 }, (_, i) => [w * cos((i / 8) * 2 * PI), y, w * 0.7 * sin((i / 8) * 2 * PI)])).reverse(), () => [jackets[2], CLOTH], { crease: 0.4 })
  put(-3.6, -2.2, 0.4)
  // Steel, on feet, with two doors and a sloping lid, as the rangers put them up.
  const steel = hex(0x7d6a4c),
    door = hex(0x8a7656)
  for (const u of [-0.5, 0.5]) for (const v of [-0.24, 0.24]) k.box(u, -0.25, v, 0.06, 0.4, 0.06, steel, PAINT)
  k.box(0, 0.12, 0, 1.15, 0.7, 0.62, steel, PAINT)
  k.box(0, 0.82, 0.02, 1.21, 0.035, 0.7, hex(0x6b5b41), PAINT)
  for (const e of [-1, 1]) {
    k.box(e * 0.28, 0.16, 0.315, 0.52, 0.6, 0.02, door, PAINT)
    k.tube([e * 0.07, 0.4, 0.35], [e * 0.07, 0.54, 0.35], 0.011, 0.011, hex(0x9a9a92), STEEL, 6)
  }
  k.sign(0, 0.62, 0.34, 0, 0.09, cells['high-bear'], null, 0)
}
// A canoe, bow and stern alike. Upside down when it is put away for the night.
function canoe(k, color, [x, y, z], turned = false) {
  const n = 14,
    side = 7,
    up = turned ? -1 : 1,
    hull = (t, w, inner) => {
      const v = 2 * t - 1,
        beam = 0.44 * (1 - Math.abs(v) ** 2.3) + 0.012,
        keel = -0.3 + 0.14 * v ** 4,
        rim = 0.04 + 0.2 * Math.abs(v) ** 3.2,
        a = w * (PI / 2),
        q = inner ? 0.955 : 1
      return [x + up * beam * q * Math.sign(sin(a)) * Math.abs(sin(a)) ** 0.75, y + up * (rim + (keel - rim) * cos(a) ** 0.8 * (inner ? 0.94 : 1)), z + v * 2.35 * (inner ? 0.985 : 1)]
    }
  const rings = Array.from({ length: n + 1 }, (_, i) => {
    const out = [],
      back = []
    for (let j = 0; j <= side; j++) out.push(hull(i / n, (2 * j) / side - 1, false))
    for (let j = 0; j <= side; j++) back.push(hull(i / n, 1 - (2 * j) / side, true))
    return [...out, ...back]
  })
  k.loft(rings, (r, i) => [i < side ? color : i === side || i === 2 * side + 1 ? hex(0x8a6a42) : hex(0xa98b5e), i < side ? PAINT : BOARDS], { crease: 0.55 })
  if (!turned) {
    for (const v of [-1.25, 1.15]) k.box(x, y - 0.06, z + v, 0.62, 0.025, 0.24, hex(0xb08d5a), BOARDS, 2)
    k.tube([x - 0.42, y + 0.04, z - 0.1], [x + 0.42, y + 0.04, z - 0.1], 0.016, 0.016, hex(0xa9834e), LOGS, 6)
    // A paddle across the seats.
    k.tube([x + 0.16, y + 0.0, z - 1.2], [x + 0.05, y + 0.02, z + 0.35], 0.014, 0.014, hex(0xc09a62), LOGS, 6)
    k.box(x + 0.03, y + 0.005, z + 0.6, 0.15, 0.014, 0.5, hex(0xc09a62), BOARDS, 2)
  }
}
// A landing stage out into the lake, a boat at the side of it and two on the grass.
function dock(k, built, land, { x, z, yaw, level, long }) {
  const r = rng(77),
    y = level + 0.52
  k.frame(x, y, z, yaw)
  const site = new Site(built, x, y, z, yaw),
    bed = (u, v) => land(x + u * cos(yaw) + v * sin(yaw), z - u * sin(yaw) + v * cos(yaw)) - y
  const deck = (u, v, w, d) => {
    const n = Math.round(d / 0.17)
    for (let i = 0; i < n; i++) k.plank(u + (r() - 0.5) * 0.05, -0.045 + 0.008 * r(), v + ((i + 0.5) / n) * d, w + 0.05 * r(), 0.045, 0.155, at(old, floor(r() * 4)), i * 5)
    for (const e of [-1, 1]) k.box(u + e * (w / 2 - 0.16), -0.2, v + d / 2, 0.09, 0.15, d, old[1], BOARDS, 1)
  }
  deck(0, 0, 1.7, long)
  deck(0, long, 5.2, 2.2)
  site.floor(0, 0, long / 2, 1.7, long, 0)
  site.floor(0, 0, long + 1.1, 5.2, 2.2, 0)
  const post = (u, v, high) => k.tube([u, bed(u, v) - 0.4, v], [u, high, v], 0.095, 0.085, old[(floor(v) + (u > 0 ? 1 : 0)) % 4], LOGS, 9)
  for (let v = 1; v < long; v += 2.9) for (const e of [-1, 1]) post(e * 0.92, v, v > 5 && e > 0 ? 0.62 : 0.03)
  for (const u of [-2.55, 0, 2.55]) post(u, long + 2.24, 0.6)
  for (const u of [-2.65, 2.65]) post(u, long + 0.2, 0.03)
  // The boat rides on the water, with a line round a post.
  k.frame(x + 1.62 * cos(yaw) + 9.2 * sin(yaw), level + 0.27, z - 1.62 * sin(yaw) + 9.2 * cos(yaw), yaw + 0.06)
  canoe(k, hex(0xa32a1f), [0, 0, 0])
  k.tube([-0.05, 0.14, -2.2], [-0.68, 0.72, -2.5], 0.009, 0.009, hex(0xd8d0b8), CLOTH, 4)
  for (const [u, v, turn, c] of [[3.6, -3.4, 1.35, 0x2f6b4a], [4.3, -4.7, 1.5, 0xc98a22]]) {
    const px = x + u * cos(yaw) + v * sin(yaw),
      pz = z - u * sin(yaw) + v * cos(yaw),
      py = land(px, pz)
    k.frame(px, py, pz, yaw + turn)
    for (const e of [-1.3, 1.3]) k.tube([-0.55, 0.1, e], [0.55, 0.1, e], 0.1, 0.09, old[2], LOGS, 8)
    canoe(k, hex(c), [0, 0.36, 0], true)
    built.add({ x: px, z: pz, y: py - 0.5, top: py + 0.7, w: 0.45, d: 2.2, cos: cos(yaw + turn), sin: sin(yaw + turn) })
  }
}
// Split rails between crossed posts, silver with age.
function fence(k, points, land) {
  const p = along(points, 3)
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[i + 1],
      y = land(a.x, a.z)
    k.frame(a.x, y, a.z, a.yaw)
    for (const e of [-1, 1]) k.tube([e * 0.42, -0.1, 0], [-e * 0.14, 1.25, 0], 0.055, 0.045, at(old, i % 4), LOGS, 6)
    if (!b) break
    const d = land(b.x, b.z) - y
    k.frame(a.x, y, a.z, atan2(b.x - a.x, b.z - a.z))
    for (const [h, w] of [[0.42, 0.045], [0.78, 0.045], [1.1, 0.055]]) k.tube([0.16 - h * 0.1, h, -0.15], [0.16 - h * 0.1, h + d, 3.15], w, w * 0.85, at(old, i + floor(h * 7)), LOGS, 6)
  }
}
// A shed of upright boards with a rusted roof, walls standing on posts.
function shed(k, site, u, y, v, w, h, d, rise, { roof = rust[0], open = false, down = 3, lean = 0 } = {}) {
  const r = rng(floor(u * 31 + v * 17 + h * 7) + 5),
    hw = w / 2,
    hd = d / 2,
    wall = (x0, z0, x1, z1, top0, top1) => {
      const L = hypot(x1 - x0, z1 - z0),
        n = ceil(L / 0.3)
      for (let i = 0; i < n; i++) {
        // Single boards, each its own grey, a few of them gone.
        if (r() < 0.035) continue
        const a = i / n,
          b = (i + 0.96) / n,
          X = (t) => u + x0 + (x1 - x0) * t,
          Z = (t) => v + z0 + (z1 - z0) * t,
          low = y - (r() < 0.2 ? 0.12 : 0) + r() * 0.05,
          t0 = y + top0(a),
          t1 = y + top0(b)
        // The grain runs up the board.
        k.face([[X(b), low, Z(b)], [X(b) + lean, t1, Z(b)], [X(a) + lean, t0, Z(a)], [X(a), low, Z(a)]], at(old, floor(r() * 4)).map((c) => c * (0.88 + 0.28 * r())), BOARDS, 2.4, r())
      }
    },
    flat = () => h,
    peak = (t) => h + rise * (1 - Math.abs(t * 2 - 1))
  wall(-hw, hd, hw, hd, peak)
  wall(hw, -hd, -hw, -hd, peak)
  wall(hw, hd, hw, -hd, flat)
  wall(-hw, -hd, -hw, hd, flat)
  // Dark inside.
  k.box(u + lean * 0.4, y - 0.02, v, w - 0.16, h, d - 0.16, hex(0x17130f), PLAIN)
  for (const s of [-1, 1]) {
    const n = ceil(d / 0.62)
    for (let i = 0; i < n; i++) {
      const z0 = v - hd - 0.35 + ((d + 0.7) * i) / n,
        z1 = v - hd - 0.35 + ((d + 0.7) * (i + 1)) / n,
        // Tin that has rusted at its own pace, sheet by sheet, and here and there is still grey.
        bare = r() < 0.3 ? 0.55 : 0.12 + 0.2 * r(),
        shade = 0.72 + 0.36 * r(),
        c = at(rust, floor(r() * 3)).map((q, j) => ((q * 0.75 + roof[j] * 0.25) * (1 - bare) + [0.2, 0.185, 0.165][j] * bare) * shade),
        e = [u + s * (hw + 0.4) + lean, y + h - (0.4 * rise) / hw],
        t = [u + lean, y + h + rise + 0.05],
        lift = 0.03 * (i % 2),
        f = [[e[0], e[1] + lift, z1], [e[0], e[1] + lift, z0], [t[0], t[1] + lift, z0], [t[0], t[1] + lift, z1]]
      k.face(s > 0 ? f : [f[1], f[0], f[3], f[2]], c, STEEL, 1)
      k.face(s > 0 ? [f[1], f[0], f[3], f[2]] : f, old[3], BOARDS, 1.5)
    }
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(u + a * (hw - 0.12), y - down, v + b * (hd - 0.12), 0.2, down, 0.2, old[1], BOARDS, 1.8)
  if (open) {
    k.box(u + lean * 0.3, y, v + hd + 0.015, 1.3, 2.1, 0.03, hex(0x1d1813), PLAIN)
    for (const e of [-1, 1]) k.box(u + e * 0.72 + lean * 0.3, y, v + hd + 0.05, 0.15, 2.2, 0.07, old[2], BOARDS, 1.8)
    k.box(u + lean * 0.5, y + 2.1, v + hd + 0.055, 1.7, 0.17, 0.08, old[0], BOARDS, 1.8)
    // The door has dropped off its upper hinge.
    k.plank(u + 1.45, y + 1.02, v + hd + 0.12, 0.95, 1.95, 0.05, old[1], 3)
  }
  site.box(u, y - down, v, w, h + down + rise * 0.6, d)
}
// The frame over the shaft, with its two wheels.
function headframe(k, site, tall) {
  const beam = (p, q, w = 0.16) => k.tube(p, q, w, w * 0.9, at(old, floor((p[0] + q[2] + 9) * 3) % 4), LOGS, 6)
  const P = (e, f, t) => [e * (1.9 - 1.0 * t), t * tall, f * (1.9 - 1.0 * t)]
  for (const e of [-1, 1])
    for (const f of [-1, 1]) {
      beam([P(e, f, 0)[0], -1.5, P(e, f, 0)[2]], P(e, f, 1), 0.19)
      // The long legs that take the pull of the hoist.
      if (f > 0) beam([e * 1.4, -2, 7.5], [e * 0.9, tall * 0.96, 0.9], 0.2)
    }
  for (let i = 0; i < 4; i++) {
    const a = i / 4,
      b = (i + 1) / 4
    for (const s of [-1, 1]) {
      beam(P(-1, s, b), P(1, s, b), 0.12)
      beam(P(s, -1, b), P(s, 1, b), 0.12)
      beam(P(-1, s, a), P(1, s, b), 0.075)
      beam(P(s, 1, a), P(s, -1, b), 0.075)
    }
  }
  for (const e of [-0.55, 0.55]) {
    const R = 0.95,
      ring = (t) => [e, tall + 0.75 + R * sin(t), R * cos(t)]
    for (let i = 0; i < 18; i++) k.tube(ring((i / 18) * 2 * PI), ring(((i + 1) / 18) * 2 * PI), 0.055, 0.055, iron, STEEL, 5)
    for (let i = 0; i < 6; i++) k.tube([e, tall + 0.75, 0], ring((i / 6) * 2 * PI), 0.025, 0.025, iron, STEEL, 4)
    k.tube([e, tall + 0.75 + R * 0.75, R * 0.65], [e, 0.8, 13], 0.018, 0.018, iron, STEEL, 4)
    k.tube([e, tall + 0.75 - 0.05, -R], [e, 0, -0.5], 0.018, 0.018, iron, STEEL, 4)
  }
  k.tube([-0.9, tall + 0.75, 0], [0.9, tall + 0.75, 0], 0.07, 0.07, iron, STEEL, 6)
  k.box(0, tall - 0.12, 0, 2.5, 0.12, 2.5, old[0], BOARDS, 1.4)
  site.box(0, -1, 0, 3.2, tall * 0.55, 3.2)
  site.box(0, tall * 0.5, 0, 2.2, tall * 0.5 + 1.8, 2.2)
}
function oreCart(k, x, y, z, turn, full) {
  const c = cos(turn),
    s = sin(turn),
    P = (u, h, v) => [x + u * c + v * s, y + h, z - u * s + v * c]
  const ring = (w, d, h) => [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => P(u, h, v))
  const [a, b] = [ring(0.36, 0.55, 0.34), ring(0.5, 0.72, 1.0)]
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    k.face([a[j], a[i], b[i], b[j]], rust[i % 3], STEEL, 1)
    k.face([a[i], a[j], b[j], b[i]], iron, STEEL, 1)
  }
  if (full) {
    k.ball(...P(0, 0.84, 0), 0.44, 0.24, 0.62, hex(0x5a4c3c), ROCK, 8)
    for (let i = 0; i < 15; i++) k.ball(...P(0.34 * cos(i * 2.4) * Math.sqrt((i + 1) / 15), 1.05 - 0.09 * (i / 15), 0.5 * sin(i * 2.4) * Math.sqrt((i + 1) / 15)), 0.1 + 0.03 * sin(i * 5), 0.08, 0.11, at([0x6b5a48, 0x574c44, 0x7a6248, 0x4d4640].map(hex), i % 4), ROCK, 5)
  }
  for (const u of [-0.36, 0.36]) for (const v of [-0.38, 0.38]) {
    // Spoked in one piece, with a flange that keeps it on the rail.
    const e = Math.sign(u),
      rim = (x, r, m) => Array.from({ length: 12 }, (_, i) => P(u + e * x, 0.17 + r * sin((m * i * PI) / 6), v + r * cos((m * i * PI) / 6)))
    k.tube(P(u - 0.035, 0.17, v), P(u + 0.035, 0.17, v), 0.155, 0.155, iron, STEEL, 12)
    k.tube(P(u - e * 0.04, 0.17, v), P(u - e * 0.028, 0.17, v), 0.185, 0.185, rust[1], STEEL, 12)
    for (const [x, r, c] of [[0.036, 0.155, iron], [-0.041, 0.185, rust[1]]]) for (const m of [1, -1]) k.face(rim(x, r, m), c, STEEL, 1)
    k.tube(P(u, 0.17, v), P(u + e * 0.07, 0.17, v), 0.045, 0.035, rust[0], STEEL, 7)
  }
  // The frame the box rides on.
  for (const u of [-0.24, 0.24]) k.tube(P(u, 0.29, -0.62), P(u, 0.29, 0.62), 0.045, 0.045, iron, STEEL, 4)
  for (const v of [-0.38, 0.38]) k.tube(P(-0.36, 0.17, v), P(0.36, 0.17, v), 0.03, 0.03, iron, STEEL, 6)
  k.tube(P(0, 0.16, -0.38), P(0, 0.16, 0.38), 0.03, 0.03, iron, STEEL, 5)
}
function track(k, land, points) {
  const p = along(points, 0.7)
  p.forEach((q, i) => {
    k.frame(q.x, land(q.x, q.z), q.z, q.yaw)
    k.box(0, -0.05, 0, 1.15, 0.1, 0.17, at(old, i % 4), BOARDS, 1)
  })
  k.frame(0, 0, 0, 0)
  for (const e of [-0.36, 0.36])
    for (let i = 1; i < p.length; i++) {
      const w = [p[i - 1], p[i]].map((q) => [q.x + e * cos(q.yaw), land(q.x, q.z) + 0.09, q.z - e * sin(q.yaw)])
      k.tube(...w, 0.032, 0.032, rust[1], STEEL, 4)
    }
}
// Timber towers that carried ore over the valley, buckets still on the rope.
const TRAM = [[-1196, 2822], [-1120, 2965], [-1015, 3085], [-890, 3210], [-745, 3345], [-585, 3465], [-430, 3580], [-270, 3690], [-120, 3785]]
function tramway(fresh, built, land, strands) {
  const tops = TRAM.map(([x, z], i) => ({ x, z, y: land(x, z) + (i && i < TRAM.length - 1 ? 8.5 : 5.4) }))
  let k
  TRAM.forEach(([x, z], i) => {
    if (i % 3 === 0) k = fresh(2200)
    const a = at(TRAM, i - 1),
      b = at(TRAM, i + 1),
      yaw = atan2(b[0] - a[0], b[1] - a[1]),
      y = land(x, z),
      H = tops[i].y - y
    k.frame(x, y, z, yaw)
    for (const e of [-1, 1]) for (const f of [-1, 1]) k.tube([e * 1.5, -1.2, f * 1.1], [e * 0.45, H - 0.2, f * 0.3], 0.14, 0.11, at(old, i + e + 1), LOGS, 6)
    for (const t of [0.33, 0.66]) for (const f of [-1, 1]) {
      const w = 1.5 - 1.05 * t
      k.tube([-w, H * t, f * (1.1 - 0.8 * t)], [w, H * t, f * (1.1 - 0.8 * t)], 0.07, 0.07, old[0], LOGS, 5)
      k.tube([-w, H * t, f * (1.1 - 0.8 * t)], [w * 0.7, H * (t + 0.3), f * (1.1 - 0.8 * (t + 0.3))], 0.05, 0.05, old[2], LOGS, 5)
    }
    k.box(0, H - 0.2, 0, 3.4, 0.2, 0.3, old[1], LOGS, 1)
    for (const e of [-1, 1]) k.tube([e * 1.45, H + 0.06, -0.35], [e * 1.45, H + 0.06, 0.35], 0.07, 0.07, iron, STEEL, 6)
    new Site(built, x, y, z, yaw).box(0, -1, 0, 2, H + 1, 1.5)
    if (i === TRAM.length - 1) return
    // The rope, and what still hangs on it.
    const c = tops[i + 1],
      d = hypot(c.x - x, c.z - z),
      way = atan2(c.x - x, c.z - z),
      sag = d * 0.035
    for (const e of [-1, 1]) {
      const P = (t) => ({ x: x + (c.x - x) * t + e * 1.45 * cos(way), y: tops[i].y + 0.1 + (c.y - tops[i].y) * t - sag * 4 * t * (1 - t), z: z + (c.z - z) * t - e * 1.45 * sin(way) })
      for (let q = 0; q < 14; q++) strands.push([P(q / 14), P((q + 1) / 14)])
      for (const t of e > 0 ? [0.3, 0.72] : [0.52]) {
        if ((i * 3 + e + floor(t * 10)) % 4 === 0) continue
        const p = P(t)
        k.frame(p.x, p.y, p.z, way + 0.15 * sin(i * 5 + t * 9))
        k.tube([0, 0, 0], [0, -0.75, 0], 0.03, 0.03, iron, STEEL, 5)
        for (const s of [-1, 1]) k.tube([s * 0.42, -0.72, 0], [s * 0.42, -1.25, 0], 0.025, 0.025, iron, STEEL, 4)
        k.tube([-0.42, -0.73, 0], [0.42, -0.73, 0], 0.025, 0.025, iron, STEEL, 4)
        k.loft([[-1.75, 0.2], [-1.6, 0.36], [-1.1, 0.42]].map(([h, w]) => Array.from({ length: 10 }, (_, j) => [w * cos((j / 10) * 2 * PI), h, w * 1.15 * sin((j / 10) * 2 * PI)])).reverse(), () => [rust[i % 3], STEEL], { crease: 0.4 })
        k.face(Array.from({ length: 10 }, (_, j) => [0.4 * cos((-j / 10) * 2 * PI), -1.13, 0.46 * sin((-j / 10) * 2 * PI)]), hex(0x2c2520), PLAIN)
      }
    }
  })
}
// The old mill on its crib of logs, with a wheel in the spray of the falls.
// Where it stands comes with the river: [x, z, heading, level of the water].
function mill(k, built, MILL) {
  const y = MILL.y,
    site = new Site(built, MILL.x, y, MILL.z, MILL.yaw)
  k.frame(MILL.x, y, MILL.z, MILL.yaw)
  // Crib: logs laid crosswise all the way down to the rock.
  const [w, d] = [6.6, 7.4]
  for (let i = 0; i < 40; i++) {
    const h = -0.28 - i * 0.3,
      s = 1 + i * 0.012
    if (h < -13) break
    for (const e of [-1, 1])
      if (i % 2) k.tube([e * (w / 2) * s, h, -d / 2 - 0.5], [e * (w / 2) * s, h, d / 2 + 0.5], 0.17, 0.16, at(old, i % 4), LOGS, 7)
      else k.tube([-w / 2 - 0.5, h, e * (d / 2) * s], [w / 2 + 0.5, h, e * (d / 2) * s], 0.17, 0.16, at(old, (i + 1) % 4), LOGS, 7)
  }
  k.box(0, -13, 0, w - 0.8, 12.7, d - 0.8, hex(0x15120f), PLAIN)
  k.box(0, -0.16, 0, w + 0.9, 0.16, d + 1.1, old[0], BOARDS, 1.6)
  shed(k, site, 0, 0, -0.4, 5.6, 3.1, 6.2, 2.5, { down: 0.2, open: true, lean: 0.12 })
  shed(k, site, -3.7, -0.6, -1.4, 2.4, 2.2, 3.6, 0.9, { down: 12 })
  // Windows without glass, but with their frames and a bar or two left.
  const hole = hex(0x2a241d),
    window = (u, y0, v, side) => {
      const put = (a, b, w, h, out, color) => (side ? k.box(u + out, y0 + b, v + a, 0.05, h, w, color, BOARDS, 1.6) : k.box(u + a, y0 + b, v + out, w, h, 0.05, color, BOARDS, 1.6))
      if (side) k.box(u, y0, v, 0.05, 1.0, 0.9, hole, PLAIN)
      else k.box(u, y0, v, 0.9, 1.0, 0.05, hole, PLAIN)
      for (const e of [-1, 1]) put(e * 0.5, -0.06, 0.12, 1.14, 0.03, old[2])
      put(0, -0.1, 1.18, 0.11, 0.045, old[2])
      put(0, 1.0, 1.16, 0.12, 0.03, old[1])
      put(0, 0, 0.045, 1.0, 0.012, old[1])
      if (v < 0) put(0, 0.48, 0.9, 0.045, 0.012, old[1])
    }
  window(2.92, 1.1, -1.8, true)
  window(2.92, 1.1, 0.8, true)
  window(0.06, 3.3, 2.75, false)
  site.box(0, -13, 0, w, 12.9, d)
  site.floor(0, 0, 0, w + 0.8, d + 1)
  // The flume that brought the water: a trough on trestles.
  const c = [2.2, 3.6, 4.6]
  k.face([[c[0] - 0.4, 1.4, 3.6], [c[0] + 0.4, 1.4, 3.6], [c[0] + 0.4, 1.9, 9.5], [c[0] - 0.4, 1.9, 9.5]], old[1], BOARDS, 1.4)
  for (const e of [-1, 1]) for (const f of [1, -1]) {
    const q = [[c[0] + e * 0.4, 1.4, 3.6], [c[0] + e * 0.4, 1.9, 9.5], [c[0] + e * 0.4, 2.35, 9.5], [c[0] + e * 0.4, 1.85, 3.6]]
    k.face(f > 0 ? q : q.reverse(), old[2], BOARDS, 1.4)
  }
  for (const v of [5.4, 8.8]) for (const e of [-1, 1]) k.tube([c[0] + e * 0.9, -9, v], [c[0] + e * 0.4, 1.5 + (v - 3.6) * 0.085, v], 0.1, 0.09, old[3], LOGS, 6)
}
// The wheel turns, so it is a thing of its own. It lies across the x axis.
function waterwheel(b) {
  const R = 2.5,
    n = 14
  for (const e of [-0.62, 0.62]) {
    for (let i = 0; i < 28; i++) {
      const p = (t, r) => [e, r * sin((t / 28) * 2 * PI), r * cos((t / 28) * 2 * PI)]
      b.tube(p(i, R), p(i + 1, R), 0.06, 0.06, old[1], LOGS, 5)
      // The sides of the buckets: a rim as deep as a forearm.
      for (const [q, m] of [[0.035, 1], [-0.035, -1]]) {
        const f = [p(i, R), p(i + 1, R), p(i + 1, R * 0.79), p(i, R * 0.79)].map(([x, y, z]) => [x + q, y, z])
        b.face(m > 0 ? f : f.reverse(), old[(i >> 1) % 4], BOARDS, 1.2)
      }
      b.tube(p(i, R * 0.79), p(i + 1, R * 0.79), 0.045, 0.045, old[2], LOGS, 4)
    }
    for (let i = 0; i < 7; i++) b.tube([e, 0, 0], [e, R * 0.98 * sin((i / 7) * 2 * PI), R * 0.98 * cos((i / 7) * 2 * PI)], 0.1, 0.085, old[0], LOGS, 6)
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * PI,
      q = (r, t) => [r * sin(a + t), r * cos(a + t)],
      [i0, i1] = [q(R * 0.79, 0), q(R * 1.0, 0.16)],
      f = [[-0.6, ...i0], [0.6, ...i0], [0.6, ...i1], [-0.6, ...i1]]
    b.face(f, old[3], BOARDS, 1)
    b.face([...f].reverse(), old[0], BOARDS, 1)
  }
  b.tube([-1.6, 0, 0], [1.1, 0, 0], 0.17, 0.17, old[3], LOGS, 8)
}

export function planBackcountry(places, world, built) {
  const { walks, creeks } = places.high,
    land = (x, z) => world.height(x, z),
    chunks = [],
    fresh = (range = 900) => {
      const b = new Builder()
      b.range = range
      chunks.push(b)
      return b
    },
    paths = Object.fromEntries(Object.entries(walks).map(([k, p]) => [k, along(p, 1.5)]))
  let k
  // Signs where paths meet, a step to the right of whoever comes up.
  const post = (path, x, z, names, back = false, off = 1.9) => {
    const p = nearest(paths[path], x, z),
      s = back ? 1 : -1,
      px = p.x + s * off * cos(p.yaw),
      pz = p.z - s * off * sin(p.yaw)
    k = fresh(520)
    signpost(k, built, px, land(px, pz), pz, p.yaw + PI - s * 0.35 + (back ? PI : 0), names)
  }
  post('monarch', 150, 7972, ['basin', 'mirror', 'peak5'], false, 2.3)
  post('monarch', 183, 7225, ['spruce', 'loop'])
  post('monarch', 63, 5075, ['peak3', 'shieldlake'])
  post('monarch', 70, 4325, ['peak2', 'columbine'])
  post('monarch', 118, 3845, ['sapphire', 'silver'])
  post('monarch', 97, 2965, ['lake'])
  post('monarch', -385, 2145, ['summit'], false, 1.6)
  post('silver', -1012, 3880, ['shield'], false, 1.6)
  // Bridges wherever a path meets a creek that is too wide to hop over.
  const bridges = []
  for (const path of Object.values(paths).filter((p) => p !== paths.road))
    for (const c of creeks)
      for (let i = 1; i < c.length; i++) {
        const [ax, az, w] = c[i - 1],
          [bx, bz] = c[i],
          mx = (ax + bx) / 2,
          mz = (az + bz) / 2
        const q = path.findIndex((p) => {
          if (hypot(p.x - mx, p.z - mz) > 8) return false
          const t = max(0, min(1, ((p.x - ax) * (bx - ax) + (p.z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)))
          return hypot(p.x - ax - t * (bx - ax), p.z - az - t * (bz - az)) < 0.9
        })
        if (q < 0 || bridges.some((o) => hypot(o.x - path[q].x, o.z - path[q].z) < 22)) continue
        // Bank to bank, straight over.
        const half = w + 1.5,
          p = path[q],
          a = { x: p.x - sin(p.yaw) * half, z: p.z - cos(p.yaw) * half },
          b = { x: p.x + sin(p.yaw) * half, z: p.z + cos(p.yaw) * half }
        if (Math.abs(land(a.x, a.z) - land(b.x, b.z)) > 2.2 * half * 0.55) continue
        bridges.push({ x: p.x, z: p.z })
        footbridge(fresh(700), built, a, b, land)
      }
  // Cairns above the trees, where the path gets lost among stones.
  const cairns = []
  for (const path of [paths.monarch, paths.silver, paths.columbine, paths.shield])
    for (let i = 14; i < path.length - 6; i += 30) {
      const p = path[i],
        y = land(p.x, p.z)
      if (y < 3060 || bridges.some((o) => hypot(o.x - p.x, o.z - p.z) < 9)) continue
      const s = i % 60 ? 1 : -1,
        x = p.x + s * 1.35 * cos(p.yaw),
        z = p.z - s * 1.35 * sin(p.yaw)
      cairns.push([x, land(x, z), z, i * 1.7])
      built.add({ x, z, y: land(x, z) - 0.5, top: land(x, z) + 0.95, w: 0.3, d: 0.3, cos: 1, sin: 0 })
    }
  // The trailhead: cars, a roofed board, a rail fence round the meadow.
  k = fresh(900)
  const lot = [[176, 7992, 0.5, 0x9c1f1a], [184, 7998, 0.52, 0x3c4a3f], [192.5, 8003, 0.47, 0xd9d9d6], [161, 8003, 2.2, 0x27476b]]
  for (const [x, z, yaw, c] of lot) {
    const y = land(x, z)
    k.frame(x, y + 0.02, z, yaw)
    car(k, hex(c))
    built.add({ x, z, y: y - 0.5, top: y + 1.45, w: 0.95, d: 2.15, cos: cos(yaw), sin: sin(yaw) })
  }
  k = fresh(700)
  {
    const [x, z, yaw] = [142.5, 7981, 0.5],
      y = land(x, z)
    k.frame(x, y, z, yaw)
    for (const e of [-1, 1]) k.box(e * 1.15, -0.6, 0, 0.17, 3.1, 0.17, pine[1], BOARDS, 1.6)
    k.box(0, 0.75, 0, 2.15, 1.3, 0.07, pine[2], BOARDS, 1)
    k.box(-0.42, 0.87, 0.045, 1.05, 1.0, 0.015, hex(0xd8d2b2), PLAIN)
    // The map on it: green, the lakes, the trail.
    k.box(-0.42, 0.92, 0.056, 0.95, 0.9, 0.004, hex(0x8fa56a), PLAIN)
    k.box(-0.34, 1.62, 0.061, 0.5, 0.17, 0.004, hex(0xb9ada0), PLAIN)
    for (const [u, v, s] of [[-0.42, 1.0, 0.07], [-0.36, 1.42, 0.04], [-0.42, 1.6, 0.05]]) k.box(u, v, 0.064, s * 1.3, s, 0.004, hex(0x3f86b4), PLAIN)
    k.tube([-0.4, 0.95, 0.066], [-0.33, 1.3, 0.066], 0.008, 0.008, hex(0xb02a22), PLAIN, 4)
    k.tube([-0.33, 1.3, 0.066], [-0.46, 1.72, 0.066], 0.008, 0.008, hex(0xb02a22), PLAIN, 4)
    for (const [u, v, w, h, c] of [[0.45, 1.45, 0.4, 0.45, 0xf0ead8], [0.85, 1.5, 0.3, 0.38, 0xe9c86a], [0.52, 0.9, 0.5, 0.4, 0xe8e6e0]]) k.box(u, v, 0.045, w, h, 0.012, hex(c), PLAIN)
    for (const s of [-1, 1]) {
      const f = [[-1.6, 2.42, s * 0.75], [1.6, 2.42, s * 0.75], [1.6, 2.95, 0], [-1.6, 2.95, 0]]
      k.face(s > 0 ? f : [f[1], f[0], f[3], f[2]], pine[1], BOARDS, 0.8)
      k.face(s > 0 ? [f[1], f[0], f[3], f[2]] : f, pine[0], BOARDS, 1.2)
    }
    new Site(built, x, y, z, yaw).box(0, -0.5, 0, 2.5, 3.2, 0.3)
  }
  k = fresh(800)
  fence(k, [[128, 7968], [70, 7925], [22, 7880], [8, 7815], [28, 7745]], land)
  k = fresh(800)
  fence(k, [[172, 7965], [205, 7925], [226, 7870], [230, 7810], [212, 7748]], land)
  // Tents by the water.
  camp(fresh(700), built, land, [-84, 4460, 2.6], [[-3.6, 2.6, 0.6], [3.4, 2.9, -0.6], [0.4, -4.4, 2.8]], [0xe0762a, 0x3c8f8a, 0xd8b43a])
  camp(fresh(700), built, land, [954, 3516, 2.2], [[-3.2, 2.2, 0.7], [2.9, 2.6, -0.5]], [0xc23b34, 0x3f6fae])
  dock(fresh(900), built, land, { x: 68.5, z: 7470, yaw: -PI / 2, level: 1494, long: 14 })
  // The mine in Silver Basin.
  const strands = [],
    [mx, mz, myaw] = [-1256, 2798, 1.95]
  k = fresh(2600)
  k.frame(mx, land(mx, mz) + 0.3, mz, myaw)
  headframe(k, new Site(built, mx, land(mx, mz) + 0.3, mz, myaw), 13)
  k = fresh(2600)
  {
    const [x, z, yaw] = [-1221, 2812, 1.95],
      y = land(x, z) + 1.2,
      s = new Site(built, x, y, z, yaw)
    k.frame(x, y, z, yaw)
    shed(k, s, 0, 0, 0, 7.5, 4.4, 8, 2.4, { down: 5, open: true })
    shed(k, s, 1.2, -3.4, 7.6, 6.4, 4.0, 7, 2.0, { down: 6, roof: rust[2] })
    shed(k, s, -0.6, -6.6, 14.4, 5.4, 3.6, 6.6, 1.8, { down: 7 })
    // A stovepipe with stays.
    k.tube([2.2, 4.4, -2], [2.2, 9.6, -2], 0.24, 0.22, rust[1], STEEL, 9)
  }
  k = fresh(700)
  track(k, land, [[-1262, 2838], [-1250, 2838], [-1241, 2834], [-1234, 2824], [-1231, 2814]])
  {
    const [x, z, yaw] = [-1262.5, 2838, PI / 2],
      y = land(x, z)
    // The mouth of the tunnel: three heavy timbers and the dark.
    k.frame(x, y, z, yaw)
    for (const e of [-1, 1]) k.box(e * 1.15, -0.4, 0, 0.34, 2.9, 0.34, old[1], BOARDS, 3)
    k.plank(0, 2.45, 0, 3.1, 0.36, 0.42, old[0], 4)
    k.box(0, -0.4, -0.55, 2.1, 2.9, 0.6, hex(0x080706), PLAIN)
    // Logs on both sides keep the hill from sliding into the doorway.
    for (const e of [-1, 1])
      for (let i = 0; i < 10; i++) k.tube([e * 1.2, -0.1 + i * 0.29, -0.25], [e * (4.6 - 0.16 * i), -0.1 + i * 0.29 - 0.03, -0.25 - 0.4 * (i % 2 ? 1 : 0.8)], 0.15, 0.14, at(old, i + e + 1), LOGS, 7)
    for (let i = 0; i < 5; i++) k.tube([-1.9, 2.98 + 0.02 * i, -0.1 - i * 0.3], [1.9, 2.98 + 0.02 * i, -0.1 - i * 0.3], 0.16, 0.15, at(old, i), LOGS, 7)
    k.sign(0, 2.5, 0.22, 0, 0.22, cells['high-mine'], null, 0)
    for (const t of [0.7, 1.35]) k.box(0, t, 0.16, 2.6, 0.2, 0.05, at(old, floor(t * 3)), BOARDS, 1)
    k.sign(0, 1.02, 0.2, 0.05, 0.2, cells['high-danger'], hex(0x7a1f18), 0.02)
    new Site(built, x, y, z, yaw).box(0, -0.5, -0.4, 8, 3.4, 1.1)
  }
  k.frame(-1251, land(-1251, 2838), 2838, PI / 2)
  oreCart(k, 0, 0.08, 0, 0, true)
  k.frame(-1246, land(-1246, 2844.5), 2844.5, 0.4)
  oreCart(k, 0, -0.05, 0, 0.4, false)
  tramway(fresh, built, land, strands)
  // Two bridges that hang high over the gorge.
  const spans = (places.high.spans ?? []).map((q, i) => hanging(fresh(1100), built, q, strands, i * 9))
  k = fresh(2400)
  const MILL = places.high.mill && { x: places.high.mill[0], z: places.high.mill[1], yaw: places.high.mill[2], y: places.high.mill[3] + 3.1 }
  if (MILL) mill(k, built, MILL)
  return { mill: MILL, spans, chunks, cairns, strands, paths, bridges, land }
}

export function addBackcountry(scene, world, maps, shadows, resort) {
  const plan = planBackcountry(resort.places, world, resort.built),
    { paths, land, mill: MILL } = plan,
    { skins } = resort
  const parts = plan.chunks.filter((c) => c.i.length).map((c) => {
    const mesh = new T.Mesh(release(meshOf(c)), skins.still)
    mesh.matrixAutoUpdate = false
    mesh.userData.range = c.range
    mesh.layers.enable(MIRRORED)
    scene.add(mesh)
    shadows.add(mesh, skins.stillShade, 2)
    return mesh
  })
  const ropes = ropeMesh(plan.strands, resort.size)
  scene.add(ropes)
  // Cairns, all alike but for the way they are turned.
  const pile = new Builder()
  cairn(pile)
  const { spot } = skins.fleet(pile, plan.cairns.length)
  plan.cairns.forEach(([x, y, z, yaw], i) => spot.setXYZW(i, x, y, z, yaw))
  spot.needsUpdate = true
  const wheel = new Builder()
  waterwheel(wheel)
  const turning = skins.fleet(wheel, 1),
    hub = { x: MILL.x + 4.3 * cos(MILL.yaw), z: MILL.z - 4.3 * sin(MILL.yaw), y: 0 }
  hub.y = MILL.y - 1.1
  // Hikers. Half go up, half come down, and nobody is in a hurry.
  const looks = [
      { coat: jackets[0], legs: hex(0x4b5148), pack: hex(0x33597a), hat: hex(0xb79a68), tone: hex(0xd9a883) },
      { coat: jackets[1], legs: hex(0x6b5a44), pack: hex(0xb8662c), hat: null, hair: hex(0x2a1c14), tone: hex(0x8f5b3b), shorts: true },
      { coat: jackets[2], legs: hex(0x2f3a45), pack: hex(0x4f7340), hat: hex(0x5b6b4a), tone: hex(0xe6bd9c), poles: false },
      { coat: jackets[4], legs: hex(0x3a3f46), pack: hex(0x8f2f35), hat: hex(0xe6dcc4), hair: hex(0xa8743a), tone: hex(0xc58c63) },
    ],
    crews = looks.map((o) => ({ show: herd(scene, world, maps, shadows, (b) => hiker(b, o), 8, 420), list: [] }))
  const walkers = []
  const parties = { monarch: 13, silver: 4, columbine: 5, aspen: 5, shield: 4 }
  for (const [name, n] of Object.entries(parties)) {
    const path = paths[name]
    if (!path) continue
    const long = path.length * 1.5
    for (let i = 0; i < n; i++)
      // They walk by twos and threes, a few steps apart.
      for (let q = 0; q < 1 + ((i * 7 + name.length) % 3); q++) {
        const o = { path, long, from: ((i + 0.3) / n) * long * 2, back: q * 2.6, pace: 0.95 + 0.12 * (i % 3), side: q % 2 ? 0.22 : -0.12 }
        walkers.push(o)
        crews[(i + q * 3) % 4].list.push(o)
      }
  }
  function walk(time) {
    for (const o of walkers) {
      // There and back again, for ever. They turn round where the path ends.
      const s = (o.from + time * o.pace - o.back + o.long * 4) % (o.long * 2),
        up = s < o.long,
        d = up ? s : o.long * 2 - s,
        i = min(o.path.length - 2, floor(d / 1.5)),
        t = d / 1.5 - i,
        a = o.path[i],
        b = o.path[i + 1],
        yaw = atan2(b.x - a.x, b.z - a.z) + (up ? 0 : PI)
      o.x = a.x + (b.x - a.x) * t + o.side * cos(yaw)
      o.z = a.z + (b.z - a.z) * t - o.side * sin(yaw)
      // Taller lines settle: no snapping round at every bend.
      o.yaw = o.yaw === undefined || Math.abs(atan2(sin(yaw - o.yaw), cos(yaw - o.yaw))) > 1.6 ? yaw : o.yaw + 0.12 * atan2(sin(yaw - o.yaw), cos(yaw - o.yaw))
      o.stride = (s / 1.32) % 1
      o.step = 1
    }
  }
  const lifted = (o) => {
    const deck = resort.built.level(o.x, o.z, land(o.x, o.z) + 1.6)
    o.y = max(land(o.x, o.z), deck) - 0.01
  }
  // Elk graze by the lake, goats stand where nobody else can.
  const r = rng(77),
    grazing = (cx, cz, n, wide, turn) =>
      Array.from({ length: n }, (_, i) => {
        const a = i * 2.39996,
          d = wide * sqrt((i + 0.4) / n),
          x = cx + cos(a) * d,
          z = cz + sin(a) * d,
          yaw = turn + (r() - 0.5) * 2.2,
          slope = (land(x + sin(yaw) * 0.8, z + cos(yaw) * 0.8) - land(x - sin(yaw) * 0.8, z - cos(yaw) * 0.8)) / 1.6
        return { x, z, y: land(x, z) - 0.02, yaw, pitch: -Math.atan(slope), when: r() * 40, up: r() }
      })
  const herds = [
    { show: herd(scene, world, maps, shadows, (b) => elk(b, false), 14, 700), list: [...grazing(110, 7800, 9, 30, 1.2), ...grazing(-300, 7560, 5, 18, 2.6)], low: 1.35, fast: 0.05 },
    { show: herd(scene, world, maps, shadows, (b) => elk(b, true), 2, 700), list: [...grazing(140, 7776, 1, 1, 2.2), ...grazing(-322, 7540, 1, 1, 1)], low: 1.3, fast: 0.035 },
    { show: herd(scene, world, maps, shadows, (b) => goat(b, false), 16, 520), list: [...grazing(paths.silver.at(-60).x, paths.silver.at(-60).z - 16, 5, 12, 1.4), ...grazing(-250, 2700, 5, 14, 2), ...grazing(1125, 3190, 5, 12, 2.4)], low: 1.0, fast: 0.07 },
    { show: herd(scene, world, maps, shadows, (b) => goat(b, true), 6, 420), list: [...grazing(paths.silver.at(-60).x + 3, paths.silver.at(-60).z - 13, 2, 4, 1), ...grazing(-246, 2704, 2, 4, 1.6)], low: 0.9, fast: 0.12 },
    { show: herd(scene, world, maps, shadows, marmot, 24, 130), list: Object.values(paths).slice(0, 4).flatMap((p) => p.filter((_, i) => i % 97 === 41).filter((q) => land(q.x, q.z) > 2950).slice(0, 9).map((q, i) => {
      const e = i % 2 ? 1 : -1,
        x = q.x + e * 4.5 * cos(q.yaw),
        z = q.z - e * 4.5 * sin(q.yaw)
      return { x, z, y: land(x, z) - 0.02, yaw: q.yaw - e * 1.4, when: i * 7, up: 0.9 }
    })), low: 0.5, fast: 0.4 },
  ]
  const graze = (time) => {
    for (const { list, low, fast } of herds)
      for (const o of list) {
        // Down to the grass for a while, then up to look round.
        const t = sin(time * fast * 2 * PI + o.when) + 0.4 * sin(time * fast * 5.1 + o.when * 3)
        o.head = low * (o.up > 0.8 ? 0.12 + 0.1 * t : max(0, min(1, 0.5 + t * 1.6)))
      }
  }
  const birds = { show: herd(scene, world, maps, shadows, eagle, 3, 2600), list: [{ x: -640, z: 3900, r: 210, h: 3780, w: 0.055 }, { x: 80, z: 5400, r: 170, h: 2720, w: -0.06 }, { x: 60, z: 7350, r: 240, h: 1720, w: 0.045 }].map((c) => ({ c })) }
  const soar = (time) => {
    for (const o of birds.list) {
      const { c } = o,
        a = time * c.w
      o.x = c.x + cos(a) * c.r
      o.z = c.z + sin(a) * c.r
      o.y = c.h + 26 * sin(time * 0.05 + c.r)
      o.yaw = atan2(-sin(a) * c.w, cos(a) * c.w)
      o.pitch = 0
    }
  }
  const eye = { x: 0, y: 0, z: 0 }
  return {
    bridges: plan.bridges,
    walkers,
    update(camera, time) {
      Object.assign(eye, { x: camera.position.x, y: camera.position.y, z: camera.position.z })
      const here = eye.z > 700
      for (const m of parts) m.visible = here && m.geometry.boundingSphere.center.distanceTo(camera.position) < m.userData.range + m.geometry.boundingSphere.radius
      ropes.visible = here
      if (!here) {
        for (const c of [...crews, ...herds, birds]) c.show([], eye)
        return
      }
      walk(time)
      for (const o of walkers) if (hypot(o.x - eye.x, o.z - eye.z) < 430) lifted(o)
      else o.y = -1e4
      graze(time)
      soar(time)
      for (const c of [...crews, ...herds, birds]) c.show(c.list, eye)
      turning.spot.setXYZW(0, hub.x, hub.y, hub.z, MILL.yaw)
      turning.tilt.setXYZ(0, -time * 0.55, 0, 0)
      turning.spot.needsUpdate = turning.tilt.needsUpdate = true
    },
  }
}
