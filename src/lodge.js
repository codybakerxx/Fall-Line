import { rng } from './world.js'
import { Builder, BOARDS, LOGS, RUBBLE, PLAIN, STEEL, PAINT, LAMP, CLOTH, CLEAR, MATTE, hex, wood, steel, dark, stoneTone, white } from './build.js'
import { DEEP, onWall, opening, roof, wallOf } from './house.js'
import { Site } from './solids.js'
import { cells, notice, plaque } from './signs.js'
import { person, skinTones } from './people.js'
import * as F from './furniture.js'

// The lodge at the top of the first lift: one tall hall under an open roof with
// a stone fire in the middle, a gallery over the bar and the board hire, and a
// sun deck outside the big window. `planLodge` measures it, `lodgeShell` builds
// the outside, `furnishLodge` everything within, like house.js and rooms.js do
// for a home.
//
// Its own frame: +z is the big gable with the deck, which looks up at the
// terrain park; -x is the terrace with the lifts.
const { min, max, abs, hypot, cos, sin, PI, floor, sqrt, atan2 } = Math
export const GALLERY = 3.15
export const FLIGHT = { from: 3.9, to: -2.3, wide: 1.5 } // of the stairs, along z
const EDGE = -2.3 // the front of the gallery
const FIRE = -1.3 // the middle of the chimney
const DECK = { x0: -13.4, x1: 9.5, z1: 21.4, back: -2.4 }
const honey = hex(0x7d5a38),
  beam = hex(0x4d3422),
  floorTone = hex(0x86664a),
  green = hex(0x2f5140),
  red = hex(0x9a3026),
  navy = hex(0x27405c),
  sand = hex(0xd9c49a),
  cream = hex(0xe9e1cf),
  mustard = hex(0xc98f2e),
  iron = hex(0x22262a),
  glow = [1, 0.8, 0.5]
const paints = [0xd8432a, 0x2b6ea8, 0xe8b33a, 0x2f7a5a, 0x14181d, 0x7cc4ee, 0xe9e6dc, 0x8a4a9a, 0xe0702a, 0x3c4a8a].map(hex)
notice('lodge', 'NORTH FALL LODGE', '#2b1d13', '#f0d9a8')
plaque('bar', 'KITCHEN & BAR', '#1d2a33', '#f4f1e8')
plaque('hire', 'BOARDS & BOOTS', '#1d2a33', '#f4f1e8')
plaque('soup', 'SOUP  WAFFLES  COCOA', '#1b1b1b', '#e9e1cf')
plaque('runs', 'NORTH FALL  TRAIL MAP', '#1d2a33', '#f4f1e8')

export function planLodge(i, [x, z, yaw], land, runs = []) {
  const w = 19,
    d = 24,
    hw = w / 2,
    hd = d / 2,
    c = cos(yaw),
    s = sin(yaw)
  let low = Infinity,
    high = -Infinity
  for (let a = -1; a <= 1.001; a += 0.25)
    for (let b = -1; b <= 1.001; b += 0.25) {
      const y = land(x + a * hw * c + b * hd * s, z - a * hw * s + b * hd * c)
      low = min(low, y)
      high = max(high, y)
    }
  const H = {
    grand: true, i, x, z, yaw, w, d, hw, hd, low, high, cos: c, sin: s,
    seed: 4242,
    top: high + 0.38,
    m: -1,
    e: 4.7,
    rise: 6.2,
    up: GALLERY,
    A: hw - 0.3,
    B: hd - 0.3,
    // Past this he is certainly not in it, and from here it is furnished.
    reach: 16,
    far: 95,
    theme: 'lodge',
    side: 'lodge',
    name: 'North Fall Lodge',
    tone: honey,
    boards: LOGS,
    trim: beam,
    roof: 'slate',
    doorTone: green,
    doorZ: 1.2,
    // Chimney: along z, how wide and deep it leaves the roof.
    stack: [FIRE, 1.7, 1.25],
    runs,
  }
  // The rooms are built in a worker, which has no sheet of signs of its own.
  H.signs = Object.fromEntries(['lodge', 'bar', 'hire', 'soup', 'runs'].map((k) => [k, cells[k]]))
  const W = (H.windows = [])
  const win = (wall, u, y, ww, hh) => W.push({ wall, u, y, w: ww, h: hh })
  // The big window, rank over rank up into the gable.
  for (const k of [-1, 1]) for (const u of [2.15, 4.4, 6.65]) win('pz', k * u, 0.5, 2.0, 2.35)
  win('pz', 0, 2.45, 2.0, 0.7)
  for (const u of [-6.65, -4.4, -2.15, 0, 2.15, 4.4, 6.65]) win('pz', u, 3.35, 2.0, 1.9)
  for (const u of [-3.2, -1.07, 1.07, 3.2]) win('pz', u, 5.65, 1.9, 1.55)
  win('pz', 0, 7.65, 2.0, 1.3)
  // Sides: tall below, a low row for the gallery.
  for (const u of [9.4, 6.6]) for (const wall of ['px', 'nx']) win(wall, u, 0.95, 1.7, 1.75)
  win('nx', 3.9, 0.95, 1.5, 1.75)
  for (const wall of ['px', 'nx']) {
    for (const u of [-5.2, -9.0]) win(wall, u, 1.05, 1.4, 1.3)
    for (const u of [-4.6, -8.4]) win(wall, u, GALLERY + 0.4, 1.3, 0.8)
  }
  for (const u of [-5.6, 5.6]) win('nz', u, 1.15, 1.6, 1.15)
  for (const u of [-5.2, -1.8, 1.8, 5.2]) win('nz', u, GALLERY + 0.75, 1.6, 1.6)
  for (const u of [-1.0, 1.0]) win('nz', u, 6.3, 1.4, 1.3)
  H.doors = [
    { wall: 'nx', u: H.doorZ, y: 0, w: 1.06, h: 2.1, front: true },
    { wall: 'pz', u: 0, y: 0, w: 0.98, h: 2.02, glazed: true },
  ]
  return H
}
const pitch = (H, x) => H.e + H.rise * (1 - abs(x) / H.hw)

// A wall from y0 up to a level or sloping top, with its openings left out and
// one run of texture over the whole of it. `o` is how far out from the wall
// line, `dim` darkens towards corners.
function clad(b, H, name, y0, top, o, look, out = true, dim = null, inset = 0) {
  const W = wallOf(H, name),
    L = W.span - inset,
    [color, layer, scale] = look,
    holes = [...H.windows, ...H.doors].filter((h) => h.wall === name),
    ridge = W.axis === 'z' && typeof top === 'function',
    lid = ridge ? top : () => top
  const cuts = [-L, L, ...(ridge ? [0] : []), ...holes.flatMap((h) => [h.u - h.w / 2, h.u + h.w / 2])]
  if (dim) cuts.push(-L + 0.5, L - 0.5)
  const us = [...new Set(cuts)].filter((u) => abs(u) <= L + 1e-6).sort((p, q) => p - q)
  for (let i = 0; i < us.length - 1; i++) {
    const [a, c] = [us[i], us[i + 1]],
      mid = (a + c) / 2,
      mine = holes.filter((h) => abs(mid - h.u) < h.w / 2).sort((p, q) => p.y - q.y)
    let y = y0
    const strip = (p, q, r, t) => {
      if (max(r, t) - p < 0.01) return
      // One face for each storey or so keeps the light even.
      const from = b.s.length,
        paint = b.c.length,
        face = onWall(W, a, c, p, q, o, out).map((v) => [...v])
      for (const v of face) if (v[1] === q) v[1] = abs((W.axis === 'x' ? v[2] : v[0]) - a) < 1e-9 ? r : t
      b.face(face, color, layer, scale)
      face.forEach((v, k) => {
        const u = W.axis === 'x' ? v[2] : v[0]
        b.s[from + k * 3] = u / scale
        b.s[from + k * 3 + 1] = v[1] / scale
        if (dim) for (let j = 0; j < 3; j++) b.c[paint + k * 3 + j] = color[j] * dim(u, v[1], L)
      })
    }
    for (const h of mine) {
      if (h.y > y) strip(y, h.y, h.y, h.y)
      y = max(y, h.y + h.h)
    }
    strip(y, 1e6, max(y, lid(a)), max(y, lid(c)))
  }
}

export function lodgeShell(b, fine, H, built, land, doors) {
  const { hw, hd, top, low, high, e, rise, trim } = H,
    site = new Site(built, H.x, top, H.z, H.yaw)
  H.site = site
  b.frame(H.x, top, H.z, H.yaw)
  fine.frame(H.x, top, H.z, H.yaw)
  const foot = low - top - 1.4
  b.box(0, foot, 0, H.w - 0.1, -foot, H.d - 0.1, stoneTone, RUBBLE, 2.4)
  site.box(0, foot, 0, H.w - 0.1, -foot - 0.05, H.d - 0.1)
  const slope = (x) => pitch(H, x)
  for (const name of ['px', 'nx', 'pz', 'nz']) {
    const W = wallOf(H, name),
      L = W.span
    clad(b, H, name, 0, W.axis === 'x' ? e : slope, 0, [H.tone, LOGS, 2.1])
    // A stone skirt, proud of the logs, with a sill on it.
    const gaps = [...H.windows, ...H.doors].filter((h) => h.wall === name && h.y < 0.9).sort((p, q) => p.u - q.u)
    let a = -L - 0.1
    for (const g of [...gaps, null]) {
      const c = g ? g.u - g.w / 2 - 0.11 : L + 0.1
      if (c - a > 0.1) {
        const put = (y, h, o, d, look) => (W.axis === 'x' ? b.box(W.s * (hw + o), y, (a + c) / 2, d, h, c - a, ...look) : b.box((a + c) / 2, y, W.s * (hd + o), c - a, h, d, ...look))
        put(-0.02, 0.84, 0.06, 0.24, [stoneTone, RUBBLE, 1.7])
        put(0.82, 0.07, 0.08, 0.32, [hex(0x8d8a84), MATTE, 1.2])
      }
      if (g) a = g.u + g.w / 2 + 0.11
    }
    for (const g of gaps) if (g.y > 0.1) (W.axis === 'x' ? b.box(W.s * (hw + 0.05), -0.02, g.u, 0.2, g.y - 0.08, g.w + 0.22, stoneTone, RUBBLE, 1.7) : b.box(g.u, -0.02, W.s * (hd + 0.05), g.w + 0.22, g.y - 0.08, 0.2, stoneTone, RUBBLE, 1.7))
    for (const h of H.windows) if (h.wall === name) opening(b, fine, H, W, h)
    for (const h of H.doors) if (h.wall === name) opening(b, fine, H, W, h)
    // To bump into, with a way through at the door.
    const gap = H.doors.find((q) => q.wall === name)
    const strip = (u0, u1, y, h) => (W.axis === 'x' ? site.box(W.s * (hw - 0.13), y, (u0 + u1) / 2, 0.72, h, u1 - u0) : site.box((u0 + u1) / 2, y, W.s * (hd - 0.13), u1 - u0, h, 0.72))
    if (!gap) strip(-L, L, 0, e)
    else {
      strip(-L, gap.u - gap.w / 2 + 0.2, 0, e)
      strip(gap.u + gap.w / 2 - 0.2, L, 0, e)
      strip(gap.u - gap.w / 2, gap.u + gap.w / 2, gap.h + 0.1, e - gap.h - 0.1)
    }
    if (W.axis === 'z')
      for (let k = 0; k < 4; k++) {
        const half = hw * (1 - (k + 0.4) / 4)
        strip(-half, half, e + (k * rise) / 4, rise / 4)
      }
  }
  // Whole trunks on the corners and under the eaves of the gables.
  for (const s of [-1, 1])
    for (const t of [-1, 1]) b.tube([s * hw, -0.5, t * hd], [s * hw, e + 0.1, t * hd], 0.27, 0.25, trim, BOARDS, 12)
  for (const t of [-1, 1]) {
    const z = t * (hd + 0.8),
      at = (x, dy = -0.32) => [x, slope(x) + dy, z]
    for (const s of [-1, 1]) {
      b.tube(at(s * (hw + 0.7)), at(0), 0.17, 0.17, trim, BOARDS, 10)
      b.tube([s * 1.9, slope(3.4) - 0.32, z], at(s * 3.0 * 0.62, -0.4), 0.1, 0.1, trim, BOARDS, 8)
      b.tube([s * (hw - 0.4), t > 0 ? 0 : high - top - 0.2, z], [s * (hw - 0.4), slope(hw - 0.4) - 0.3, z], 0.2, 0.18, trim, BOARDS, 12)
      b.tube([s * (hw - 0.4), 3.4, z], [s * (hw - 1.7), slope(hw - 1.7) - 0.35, z], 0.1, 0.1, trim, BOARDS, 8)
      site.box(s * (hw - 0.4), -1, z, 0.6, e + 1, 0.6)
    }
    b.tube([-3.55, slope(3.4) - 0.32, z], [3.55, slope(3.4) - 0.32, z], 0.15, 0.15, trim, BOARDS, 10)
    b.tube([0, slope(3.4) - 0.6, z], at(0, -0.1), 0.14, 0.14, trim, BOARDS, 10)
  }
  roof(b, fine, H, site)
  b.sign(0, slope(3.4) + 0.05, hd + 0.98, 0, 0.62, H.signs.lodge, beam, 0.05)
  deck(b, fine, H, site, land)
  // Floors inside.
  const { A, B } = H,
    sx = A - FLIGHT.wide / 2,
    run = FLIGHT.from - FLIGHT.to
  site.floor(0, 0, 0, H.w, H.d)
  const back = B + EDGE
  site.floor(0, GALLERY, (EDGE - B) / 2 - 0.05, 2 * A + 0.3, back + 0.3)
  site.box(0, GALLERY - 0.3, (EDGE - B) / 2, 2 * A, 0.24, back)
  site.floor(sx, GALLERY / 2, (FLIGHT.from + FLIGHT.to) / 2, FLIGHT.wide + 0.1, run + 0.06, -GALLERY / run)
  for (let k = 1; k < 5; k++) {
    const z = FLIGHT.from - (run * k) / 5,
      h = (k / 5) * GALLERY
    if (h > 1) site.box(sx, 0, z - run / 10, FLIGHT.wide + 0.1, h - 0.15, run / 5)
  }
  for (const h of H.doors) {
    const W = wallOf(H, h.wall),
      x = W.axis === 'x' ? W.s * (hw - 0.1) : h.u - W.s * h.w * 0.5,
      z = W.axis === 'x' ? h.u + W.s * h.w * 0.5 : W.s * (hd - 0.1)
    const [wx, wz] = site.world(x, z),
      face = W.axis === 'x' ? (W.s * PI) / 2 : W.s > 0 ? 0 : PI
    const wall = W.axis === 'x' ? site.box(W.s * (hw - 0.13), h.y, h.u, 0.6, h.h, h.w) : site.box(h.u, h.y, W.s * (hd - 0.13), h.w, h.h, 0.6)
    const mid = W.axis === 'x' ? site.world(W.s * hw, h.u) : site.world(h.u, W.s * hd)
    doors.push({ house: H, kind: h.glazed ? 1 : 0, x: wx, y: top + h.y, z: wz, yaw: H.yaw + face, w: h.w, h: h.h, at: mid, solid: wall, open: 0, want: 0, tone: H.doorTone, front: !!h.front })
  }
  return site
}

// The sun deck with its tables, the porch over the front door, racks and people.
function deck(b, fine, H, site, land) {
  const { hw, hd, high, top, trim } = H,
    { x0, x1, z1, back } = DECK,
    drop = top - high,
    r = rng(77)
  const boards = (a, c, p, q) => {
    b.box((a + c) / 2, -0.12, (p + q) / 2, c - a, 0.1, q - p, hex(0x7a5f45), BOARDS, 1.5)
    b.box((a + c) / 2, -drop - 0.9, (p + q) / 2, c - a - 0.16, drop + 0.78, q - p - 0.16, beam, BOARDS, 1.4)
    site.floor((a + c) / 2, -0.02, (p + q) / 2, c - a, q - p)
  }
  boards(x0, x1, hd - 0.05, z1)
  boards(x0, -hw + 0.05, back, hd - 0.05)
  // One broad step all along, except where there is a rail.
  const tread = (a, c, p, q) => {
    b.box((a + c) / 2, -drop - 0.7, (p + q) / 2, c - a, drop + 0.5, q - p, wood[2], BOARDS, 1.4)
    site.floor((a + c) / 2, -0.2, (p + q) / 2, c - a, q - p)
  }
  tread(x0 - 0.42, x0 + 0.02, back + 0.4, 6.4)
  tread(-4.4, 4.4, z1 - 0.02, z1 + 0.42)
  // Rails of peeled poles.
  const rail = (ax, az, cx, cz) => {
    const L = hypot(cx - ax, cz - az),
      n = max(1, Math.round(L / 1.9)),
      p = (t, y) => [ax + (cx - ax) * t, y, az + (cz - az) * t]
    for (let i = 0; i <= n; i++) b.tube(p(i / n, -0.05), p(i / n, 1.05), 0.065, 0.06, trim, BOARDS, 8)
    for (const y of [0.42, 0.98]) b.tube(p(0, y), p(1, y), y > 0.9 ? 0.06 : 0.045, y > 0.9 ? 0.06 : 0.045, honey, BOARDS, 8)
    const along = abs(cx - ax) > abs(cz - az)
    site.box((ax + cx) / 2, 0, (az + cz) / 2, along ? L + 0.15 : 0.36, 1.15, along ? 0.36 : L + 0.15)
  }
  const s = 0.12
  rail(x0 + s, 6.6, x0 + s, z1 - s)
  rail(x0 + s, z1 - s, -4.5, z1 - s)
  rail(4.5, z1 - s, x1 - s, z1 - s)
  rail(x1 - s, z1 - s, x1 - s, hd + 1.4)
  rail(x0 + s, back + s, -hw - 0.3, back + s)

  // The porch.
  const z = H.doorZ,
    px = x0 + 0.35
  for (const k of [-1, 1]) {
    b.tube([px, -0.1, z + k * 2.0], [px, 2.95, z + k * 2.0], 0.17, 0.15, trim, BOARDS, 12)
    site.box(px, 0, z + k * 2.0, 0.5, 2.9, 0.5)
    b.tube([-hw, 2.9, z + k * 2.0], [px - 0.4, 2.9, z + k * 2.0], 0.13, 0.13, trim, BOARDS, 10)
    const q = [[-hw + 0.6, 4.35, z], [-hw + 0.6, 2.86, z + k * 2.55], [px - 0.65, 2.86, z + k * 2.55], [px - 0.65, 4.35, z]]
    b.face(k < 0 ? q : [...q].reverse(), hex(0x4c5054), 10, 3.2)
    b.face((k < 0 ? [...q].reverse() : [...q]).map(([a, y, c]) => [a, y - 0.1, c]), wood[1], BOARDS, 1.6)
    b.tube([px - 0.6, 2.78, z + k * 2.6], [px - 0.6, 4.3, z], 0.1, 0.1, trim, BOARDS, 8)
    b.tube([-hw + 0.1, 2.9, z + k * 2.5], [px - 0.65, 2.9, z + k * 2.5], 0.07, 0.07, trim, BOARDS, 6)
    // Lanterns either side of the door.
    fine.box(-hw - 0.14, 1.75, z + k * 0.95, 0.16, 0.3, 0.16, iron, PAINT)
    fine.box(-hw - 0.14, 1.79, z + k * 0.95, 0.18, 0.2, 0.18, [1, 0.78, 0.42], LAMP)
  }
  b.tube([px - 0.45, 2.9, z - 2.2], [px - 0.45, 2.9, z + 2.2], 0.13, 0.13, trim, BOARDS, 10)
  b.tube([px - 0.45, 2.9, z], [px - 0.45, 4.2, z], 0.1, 0.1, trim, BOARDS, 8)
  b.sign(px - 0.62, 3.0, z, -PI / 2, 0.46, H.signs.lodge, beam, 0.05)
  fine.box(-hw - 0.55, -0.015, z, 0.7, 0.02, 1.2, hex(0x5a4028), CLOTH, 0.5)

  // --- Out in the sun. Small things go into the batch that is drawn close by.
  const at = (x, zz, turn, draw, block, lift = -0.02) => {
    const [wx, wz] = site.world(x, zz)
    fine.frame(wx, top + lift, wz, H.yaw + turn)
    draw(fine)
    fine.frame(H.x, top, H.z, H.yaw)
    if (block) {
      const across = abs(sin(turn)) > 0.7
      site.box(x, 0, zz, across ? block[2] : block[0], block[1], across ? block[0] : block[2])
    }
  }
  const guest = (x, y, zz, turn, pose, k, o = {}) => {
    const p = { pose, coat: paints[(k * 3 + 1) % 10], legs: [hex(0x2b2f36), hex(0x4a4038), hex(0x3a5a7a), hex(0x6a2f2a)][k % 4], hat: k % 3 ? paints[(k * 7 + 2) % 10] : null, tone: skinTones[k % 4], hair: [hex(0x4a3423), hex(0x1c1613), hex(0xb08a4a)][k % 3], ...o }
    at(x, zz, turn, (q) => person(q, p), pose === 'sit' ? null : [0.5, 1.7, 0.4], y)
  }
  const bench = (q, w, y, zz) => {
    q.box(0, y - 0.05, zz, w, 0.05, 0.32, wood[4], BOARDS, 1.2)
    for (const k of [-1, 1]) q.box(k * (w / 2 - 0.25), 0, zz, 0.08, y - 0.05, 0.28, wood[3], BOARDS, 1)
  }
  const picnic = (x, zz, k) => {
    at(x, zz, 0, (q) => {
      q.box(0, 0.7, 0, 2.2, 0.05, 0.84, wood[4], BOARDS, 1.2)
      for (const s of [-1, 1]) q.box(s * 0.8, 0, 0, 0.09, 0.7, 0.62, wood[3], BOARDS, 1)
      bench(q, 2.1, 0.45, 0.78)
      bench(q, 2.1, 0.45, -0.78)
      for (let i = 0; i < 4; i++) F.mug(q, -0.8 + i * 0.5, 0.75, (i % 2 ? 1 : -1) * 0.22, paints[(k + i * 3) % 10])
      F.plate(q, 0.3, 0.75, -0.12, white)
      F.plate(q, -0.45, 0.75, 0.16, white)
      F.soft(q, 0.3, 0.765, -0.12, 0.13, 0.05, 0.1, hex(0xa8703a), { r: 0.02, layer: PLAIN })
      if (k % 2) {
        // A sunshade.
        q.tube([0, 0.7, 0], [0, 2.5, 0], 0.022, 0.022, hex(0xd8d2c4), PAINT, 8)
        for (let i = 0; i < 8; i++) {
          const [a, c] = [(i * PI) / 4, ((i + 1) * PI) / 4],
            tri = [[0, 2.62, 0], [1.5 * cos(c), 2.18, 1.5 * sin(c)], [1.5 * cos(a), 2.18, 1.5 * sin(a)]],
            col = i % 2 ? red : cream
          q.face(tri, col, CLOTH, 1)
          q.face([...tri].reverse(), col, CLOTH, 1)
        }
      }
    }, [2.4, 0.8, 1.9])
  }
  picnic(-7.4, 14.6, 1)
  picnic(-7.6, 18.6, 2)
  picnic(6.2, 14.8, 3)
  picnic(6.4, 18.8, 4)
  guest(-7.9, -0.07, 13.8, 0, 'sit', 1)
  guest(-7.0, -0.07, 15.4, PI, 'sit', 2)
  guest(6.6, -0.07, 14.0, 0.1, 'sit', 3)
  guest(5.7, -0.07, 14.02, 0, 'sit', 4)
  guest(6.0, -0.07, 19.6, PI, 'sit', 5)
  guest(-2.7, -0.02, 14.4, 0.6, 'stand', 6)
  guest(-1.9, -0.02, 15.1, -2.0, 'wave', 7)
  guest(-11.4, -0.02, 4.8, 2.2, 'stand', 8)
  // Deck chairs in a row, turned to the mountain.
  for (let i = 0; i < 4; i++) {
    const c = paints[(i * 3) % 10]
    at(-3.2 + i * 1.1 + (i > 1 ? 2.1 : 0), 19.6, r() * 0.24 - 0.12, (q) => {
      for (const s of [-1, 1]) {
        q.tube([s * 0.29, 0.02, 0.5], [s * 0.29, 0.86, -0.42], 0.018, 0.018, wood[4], BOARDS, 6)
        q.tube([s * 0.26, 0.02, -0.42], [s * 0.26, 0.56, 0.3], 0.018, 0.018, wood[4], BOARDS, 6)
      }
      const sling = [[0.42, 0.3], [0.31, 0.12], [0.33, -0.08], [0.55, -0.24], [0.88, -0.42]]
      for (let k = 0; k < 4; k++) {
        const [p, u] = [sling[k], sling[k + 1]],
          f = [[-0.26, p[0], p[1]], [0.26, p[0], p[1]], [0.26, u[0], u[1]], [-0.26, u[0], u[1]]]
        q.face(f, k % 2 ? c : cream, CLOTH, 0.6)
        q.face([...f].reverse(), k % 2 ? c : cream, CLOTH, 0.6)
      }
    }, [0.6, 0.7, 0.9])
  }
  // A fire in an iron bowl with stools round it.
  at(0, 16.6, 0, (q) => {
    q.lathe(0, 0, 0, [[0.3, 0], [0.26, 0.06], [0.16, 0.22], [0.2, 0.28], [0.52, 0.4], [0.62, 0.52], [0.58, 0.53], [0.46, 0.42], [0, 0.38]], iron, PAINT, 22)
    for (let i = 0; i < 5; i++) q.tube([0.34 * cos(i * 1.26), 0.44, 0.34 * sin(i * 1.26)], [-0.05 * cos(i * 1.26), 0.72, -0.05 * sin(i * 1.26)], 0.05, 0.04, hex(0x2c1c12), BOARDS, 7)
    for (let i = 0; i < 18; i++) q.ball(0.36 * sqrt(r()) * cos(i * 2.4), 0.45 + r() * 0.05, 0.36 * sqrt(r()) * sin(i * 2.4), 0.05, 0.035, 0.05, [1, 0.24 + 0.2 * r(), 0.04], LAMP, 5)
  }, [1.3, 0.6, 1.3])
  for (let i = 0; i < 5; i++) at(1.55 * cos(i * 1.256 + 0.5), 16.6 + 1.55 * sin(i * 1.256 + 0.5), i, (q) => F.stool(q, wood[4], 0.42), [0.3, 0.4, 0.3])
  // Lamps on a string from post to post.
  const posts = [[x0 + 0.12, z1 - 0.12], [x0 + 0.12, 12.4], [-4.5, z1 - 0.12], [4.5, z1 - 0.12], [x1 - 0.12, z1 - 0.12]]
  for (const [x, zz] of posts) {
    b.tube([x, 0, zz], [x, 3.4, zz], 0.05, 0.045, trim, BOARDS, 8)
    site.box(x, 0, zz, 0.3, 3.2, 0.3)
  }
  const string = (p, q) => {
    const n = 14,
      point = (t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - 1.0 * 4 * t * (1 - t) * 0.5, p[2] + (q[2] - p[2]) * t]
    for (let i = 0; i < n; i++) {
      fine.tube(point(i / n), point((i + 1) / n), 0.008, 0.008, iron, PLAIN, 4)
      if (i) {
        const [x, y, zz] = point(i / n)
        fine.ball(x, y - 0.08, zz, 0.045, 0.06, 0.045, [1, 0.8, 0.46], LAMP, 7)
      }
    }
  }
  const up = ([x, zz]) => [x, 3.35, zz]
  for (const [k, u] of [[0, -8.2], [2, -4.2], [3, 4.2], [4, 8.2]]) string([u, pitch(H, u) - 0.5, hd + 0.8], up(posts[k]))
  string(up(posts[0]), up(posts[2]))
  string(up(posts[2]), up(posts[3]))
  string(up(posts[3]), up(posts[4]))
  // Racks full of boards and skis: on the terrace, and one on the deck.
  const rack = (x, zz, turn, n, y) =>
    at(x, zz, turn, (q) => {
      for (const s of [-1, 1]) {
        q.tube([s * (n * 0.17 + 0.15), 0, -0.25], [s * (n * 0.17 + 0.15), 1.15, 0], 0.04, 0.035, trim, BOARDS, 7)
        q.tube([s * (n * 0.17 + 0.15), 0, 0.3], [s * (n * 0.17 + 0.15), 1.15, 0], 0.04, 0.035, trim, BOARDS, 7)
      }
      q.tube([-n * 0.17 - 0.3, 1.12, 0], [n * 0.17 + 0.3, 1.12, 0], 0.045, 0.045, honey, BOARDS, 8)
      for (let i = 0; i < n; i++) leaning(q, (i - (n - 1) / 2) * 0.34, 0.28, i * 5 + n, i % 3 === 1)
    }, [n * 0.34 + 0.5, 1.6, 0.7], y)
  rack(-11.6, 9.6, PI / 2, 8, -0.02)
  rack(-8.8, hd + 0.75, 0, 6, -0.02)
  for (const [x, zz, n] of [[-16.6, 9.0, 9], [-16.6, 13.4, 9], [-16.6, -4.6, 9]]) {
    const [wx, wz] = site.world(x, zz)
    rack(x, zz, PI / 2, n, land(wx, wz) - top)
  }
  // The trail map on two posts by the steps.
  const [mx, mz] = [-15.6, 4.9],
    ground = land(...site.world(mx, mz)) - top
  for (const k of [-1, 1]) b.tube([mx, ground - 0.4, mz + k * 1.35], [mx, ground + 2.75, mz + k * 1.35], 0.08, 0.075, trim, BOARDS, 8)
  site.box(mx, ground, mz, 0.4, 2.7, 3.0)
  at(mx, mz, -PI / 2, (q) => trailMap(q, H, 0, 0.75, 0.09, 2.6, 1.75), null, ground)
  at(mx, mz, PI / 2, (q) => q.box(0, 0.7, 0, 2.7, 1.85, 0.05, trim, BOARDS, 1.4), null, ground)
}

// A board or a pair of skis stood up against a rail.
function leaning(q, x, z, k, skis) {
  const c = paints[k % 10],
    h = skis ? 1.72 : 1.52,
    n = 7
  for (const [dx, w] of skis ? [[-0.05, 0.045], [0.05, 0.045]] : [[0, 0.135]]) {
    let last = null
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        y = 0.02 + t * h,
        round = sqrt(max(0.06, 1 - max(0, abs(t - 0.5) * 2 - 0.8) ** 2 * 24)),
        zz = z * (1 - t * 0.95) + (t > 0.9 ? -0.03 : 0),
        row = [[x + dx - w * round, y, zz], [x + dx + w * round, y, zz]]
      if (last) {
        const f = [last[0], last[1], row[1], row[0]],
          tone = !skis && i === 4 ? paints[(k + 4) % 10] : c
        q.face(f, tone, PAINT, 1)
        q.face([...f].reverse().map(([a, e, d]) => [a, e, d - 0.012]), skis ? iron : paints[(k + (i > 3 ? 3 : 6)) % 10], PAINT, 1)
      }
      last = row
    }
  }
  if (!skis) for (const y of [0.52, 0.98]) q.box(x, y, z * (1 - (y / h) * 0.95) + 0.05, 0.19, 0.12, 0.09, iron, PLAIN)
}

// The mountain as a painter would show it, with every run in its colour.
const colours = { green: hex(0x3f8a4c), blue: hex(0x2f6fb4), red: hex(0xc8322a), black: hex(0x16181b), powder: hex(0x8fb0c8), park: hex(0xe08a2a) }
export function trailMap(q, H, x, y, z, w, h) {
  const p = (u, v, o = 0) => [x + (u - 0.5) * w, y + v * h, z + o],
    quad = (pts, c, o) => q.face(pts.map(([u, v]) => p(u, v, o)), c, MATTE, 1)
  q.box(x, y - 0.04, z - 0.025, w + 0.08, h + 0.08, 0.05, beam, PAINT)
  quad([[0, 0], [1, 0], [1, 1], [0, 1]], hex(0xa9c6d8), 0.002)
  quad([[0, 0], [1, 0], [0.86, 0.6], [0.66, 0.8], [0.52, 0.93], [0.36, 0.84], [0.16, 0.62], [0, 0.34]], hex(0xeef2f4), 0.003)
  quad([[0.66, 0.8], [0.58, 0.62], [0.52, 0.93]], hex(0xc6d4de), 0.004)
  quad([[0.36, 0.84], [0.33, 0.6], [0.16, 0.62]], hex(0xc6d4de), 0.004)
  quad([[0, 0], [1, 0], [1, 0.05], [0, 0.07]], hex(0x7fa2b6), 0.004)
  if (H.runs?.length) {
    const all = H.runs.flatMap((r) => r.points),
      xs = all.map((a) => a[0]),
      zs = all.map((a) => a[1]),
      [l, r, n, f] = [min(...xs), max(...xs), min(...zs), max(...zs)],
      // Looking up from the bay: west is on the right.
      uv = ([a, c]) => [0.74 - (0.48 * (a - l)) / (r - l), 0.09 + (0.7 * (c - n)) / (f - n)]
    H.runs.forEach((run, k) => {
      const c = colours[run.colour] ?? colours.blue,
        half = run.lift ? 0.0016 : 0.0052,
        o = 0.006 + k * 0.0002
      const pts = run.points.map(uv)
      for (let i = 0; i < pts.length - 1; i++) {
        const [a, d] = [pts[i], pts[i + 1]],
          L = hypot((d[0] - a[0]) * w, (d[1] - a[1]) * h) || 1,
          nx = (-(d[1] - a[1]) * h * half) / L,
          ny = ((d[0] - a[0]) * w * half) / L,
          e = [[a[0] - nx, a[1] - (ny * w) / h], [d[0] - nx, d[1] - (ny * w) / h], [d[0] + nx, d[1] + (ny * w) / h], [a[0] + nx, a[1] + (ny * w) / h]]
        quad(e, run.lift ? iron : c, o)
        quad([...e].reverse(), run.lift ? iron : c, o)
      }
    })
    const [hu, hv] = uv([H.x, H.z])
    quad([[hu - 0.012, hv], [hu + 0.012, hv], [hu + 0.012, hv + 0.02], [hu, hv + 0.036], [hu - 0.012, hv + 0.02]], red, 0.02)
  }
  q.sign(x, y + h - 0.2, z + 0.012, 0, 0.15, H.signs.runs, null, 0)
}

export function furnishLodge(H) {
  const b = new Builder(),
    clear = new Builder(),
    { A, B, e, rise, hw, hd } = H,
    shades = [],
    blocks = [],
    site = new Site({ add: (o) => blocks.push(o) }, H.x, H.top, H.z, H.yaw),
    r = rng(H.seed),
    lamps = [],
    panes = [],
    top = (x) => pitch(H, x)
  b.frame(H.x, H.top, H.z, H.yaw)
  clear.frame(H.x, H.top, H.z, H.yaw)
  const put = (x, y, z, turn, draw, block, solid = true) => {
    const [wx, wz] = site.world(x, z)
    b.frame(wx, H.top + y, wz, H.yaw + turn)
    draw(b)
    b.frame(H.x, H.top, H.z, H.yaw)
    if (!block) return
    const [w, h, d] = block,
      across = abs(sin(turn)) > 0.7
    shades.push({ x, y, z, w: w / 2 - 0.06, d: d / 2 - 0.06, c: cos(turn), s: sin(turn), dark: h > 0.6 ? 0.6 : 0.68 })
    if (solid) site.box(x, y, z, (across ? d : w) + 0.3, h, (across ? w : d) + 0.3)
  }
  const lamp = (x, y, z, w, tint = [1, 0.7, 0.4]) => {
    const [wx, wz] = site.world(x, z)
    lamps.push({ at: [wx, H.top + y, wz], w, tint })
  }
  const corner = (d, k = 0.5) => 1 - k * (1 - min(1, max(0, d) / 0.8)) ** 2

  // --- Walls: logs, with the glass and the casing of every opening.
  const inner = [hex(0x9a7448), LOGS, 1.9]
  for (const name of ['px', 'nx', 'pz', 'nz']) {
    const W = wallOf(H, name),
      flat = W.axis === 'x'
    clad(b, H, name, 0, flat ? top(A) : top, -DEEP - 0.02, inner, false, (u, y, L) => corner(L - abs(u)) * corner(y + 0.25, 0.4) * (flat ? corner(top(A) - y, 0.35) : 1), 0.2)
    const k = W.s * (W.half - DEEP - 0.03),
      bar = (u, y, w, t, o = 0) => (flat ? b.box(k - W.s * o, y, u, 0.06, t, w, beam, BOARDS, 1.2) : b.box(u, y, k - W.s * o, w, t, 0.06, beam, BOARDS, 1.2))
    for (const h of [...H.windows, ...H.doors]) {
      if (h.wall !== name) continue
      for (const s of [-1, 1]) bar(h.u + s * (h.w / 2 + 0.05), h.y, 0.12, h.h)
      bar(h.u, h.y + h.h, h.w + 0.22, 0.12)
      if (!h.front && !h.glazed) {
        bar(h.u, h.y - 0.08, h.w + 0.22, 0.08, 0.05)
        clear.face(onWall(W, h.u - h.w / 2, h.u + h.w / 2, h.y, h.y + h.h, -0.1), [1, 1, 1], CLEAR)
      }
    }
  }
  // Daylight: the big window counts as four tall panes, then the others.
  const pane = (wall, u, y, area) => {
    const W = wallOf(H, wall),
      [px, pz] = W.axis === 'x' ? site.world(W.s * W.half, u) : site.world(u, W.s * W.half),
      [nx, nz] = W.axis === 'x' ? [-W.s, 0] : [0, -W.s]
    panes.push({ at: [px, H.top + y, pz], face: [nx * H.cos + nz * H.sin, 0, -nx * H.sin + nz * H.cos], area })
  }
  for (const s of [-1, 1]) {
    pane('pz', s * 4.4, 2.4, 22)
    pane(s > 0 ? 'px' : 'nx', 8, 1.9, 5)
    pane('nz', s * 3.6, GALLERY + 1.5, 5)
  }
  pane('pz', 0, 5.6, 22)
  pane('nx', -7, 2.2, 4)

  // --- Roof: boards between rafters, purlins, and three trusses of whole logs.
  for (const s of [-1, 1]) {
    const q = [[s * A, top(A) - 0.02, -B], [s * A, top(A) - 0.02, B], [0, top(0) - 0.02, B], [0, top(0) - 0.02, -B]],
      f = s > 0 ? q : [q[1], q[0], q[3], q[2]]
    const n = 12
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 4; j++) {
        const at = (u, v) => f[0].map((_, k) => (f[0][k] * (1 - u) + f[1][k] * u) * (1 - v) + (f[3][k] * (1 - u) + f[2][k] * u) * v),
          from = b.c.length,
          cs = [[i / n, j / 4], [(i + 1) / n, j / 4], [(i + 1) / n, (j + 1) / 4], [i / n, (j + 1) / 4]]
        b.face(cs.map(([u, v]) => at(u, v)), hex(0x8a6844), BOARDS, 1.7)
        cs.forEach(([u, v], k) => {
          const d = corner(min(u, 1 - u) * 2 * B) * corner(v * 11, 0.4) * (0.72 + 0.28 * (1 - v))
          for (let c = 0; c < 3; c++) b.c[from + k * 3 + c] *= d
        })
      }
    for (let z = -B + 0.6; z < B; z += 1.2) b.tube([s * A, top(A) - 0.09, z], [0, top(0) - 0.09, z], 0.075, 0.075, beam, BOARDS, 6)
    for (const x of [3.1, 6.3]) b.tube([s * x, top(x) - 0.26, -B], [s * x, top(x) - 0.26, B], 0.13, 0.13, honey, BOARDS, 10)
  }
  b.tube([0, top(0) - 0.3, -B], [0, top(0) - 0.3, B], 0.17, 0.17, honey, BOARDS, 10)
  const trusses = [-7.4, EDGE - 0.15, 3.9, 8.4]
  for (const z of trusses) {
    const tie = e + 0.15
    b.tube([-A, tie, z], [A, tie, z], 0.19, 0.19, honey, BOARDS, 12)
    if (z !== trusses[1]) b.tube([0, tie, z], [0, top(0) - 0.3, z], 0.15, 0.15, honey, BOARDS, 10)
    for (const s of [-1, 1]) {
      b.tube([s * A, top(A) - 0.32, z], [0, top(0) - 0.4, z], 0.15, 0.15, honey, BOARDS, 10)
      b.tube([s * (z === trusses[1] ? 1.8 : 0.1), tie + 0.1, z], [s * 4.3, top(4.3) - 0.38, z], 0.11, 0.11, honey, BOARDS, 8)
      // The posts that carry it.
      b.tube([s * (A - 0.16), 0, z], [s * (A - 0.16), tie, z], 0.18, 0.17, honey, BOARDS, 10)
      b.tube([s * (A - 0.2), tie - 1.1, z], [s * (A - 1.3), tie - 0.05, z], 0.085, 0.085, honey, BOARDS, 8)
    }
  }

  // --- Floors.
  const plank = (x0, x1, z0, z1, y, up, color, dim, size = 0.5) => {
    const nx = max(1, Math.round((x1 - x0) / size)),
      nz = max(1, Math.round((z1 - z0) / size))
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const [a, c] = [x0 + ((x1 - x0) * i) / nx, x0 + ((x1 - x0) * (i + 1)) / nx],
          [p, q] = [z0 + ((z1 - z0) * j) / nz, z0 + ((z1 - z0) * (j + 1)) / nz],
          f = up ? [[a, y, q], [c, y, q], [c, y, p], [a, y, p]] : [[a, y, p], [c, y, p], [c, y, q], [a, y, q]],
          from = b.c.length,
          s = b.s.length
        b.face(f, color, BOARDS, 1.7)
        f.forEach(([x, , z], k) => {
          const d = dim(x, z)
          for (let v = 0; v < 3; v++) b.c[from + k * 3 + v] = color[v] * d
          b.s[s + k * 3] = x / 1.7
          b.s[s + k * 3 + 1] = z / 1.7
        })
      }
  }
  const ceil = GALLERY - 0.3
  plank(-A, A, -B, EDGE, ceil, false, hex(0x9a7448), (x, z) => corner(A - abs(x)) * corner(z + B), 1.6)
  for (let z = -B + 0.7; z < EDGE - 0.4; z += 1.25) b.tube([-A, ceil - 0.08, z], [A, ceil - 0.08, z], 0.12, 0.12, honey, BOARDS, 8)
  b.tube([-A, GALLERY - 0.17, EDGE], [A, GALLERY - 0.17, EDGE], 0.21, 0.21, honey, BOARDS, 12)
  for (const x of [-5.6, -2.5, 2.5, 5.6]) {
    b.tube([x, 0, EDGE], [x, GALLERY - 0.2, EDGE], 0.17, 0.16, honey, BOARDS, 12)
    site.box(x, 0, EDGE, 0.55, 2.7, 0.55)
    shades.push({ x, y: 0, z: EDGE, w: 0.12, d: 0.12, c: 1, s: 0, dark: 0.5 })
  }
  // The gallery rail, open at the head of the stairs.
  const stairs = A - FLIGHT.wide
  for (const [x0, x1] of [[-A, -1.75], [1.75, stairs]]) {
    const n = Math.round((x1 - x0) / 0.2)
    for (const y of [0.12, 0.98]) b.tube([x0, GALLERY + y, EDGE], [x1, GALLERY + y, EDGE], y > 0.5 ? 0.06 : 0.04, y > 0.5 ? 0.06 : 0.04, honey, BOARDS, 8)
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n
      b.tube([x, GALLERY, EDGE], [x, GALLERY + (i % 8 ? 0.95 : 1.05), EDGE], i % 8 ? 0.018 : 0.055, i % 8 ? 0.018 : 0.055, i % 8 ? iron : honey, i % 8 ? PAINT : BOARDS, 6)
    }
    site.box((x0 + x1) / 2, GALLERY, EDGE, x1 - x0, 1.15, 0.36)
  }

  // --- Stairs: half logs on two strings, and a rail.
  const sx = A - FLIGHT.wide / 2,
    run = FLIGHT.from - FLIGHT.to,
    n = 17
  for (let i = 0; i < n; i++) {
    const y = ((i + 1) * GALLERY) / n,
      z = FLIGHT.from - ((i + 0.5) * run) / n
    b.box(sx, y - 0.08, z, FLIGHT.wide - 0.06, 0.08, run / n + 0.05, honey, BOARDS, 1.1)
    b.box(sx, y + 0.001, z, 0.8, 0.008, run / n + 0.02, red, CLOTH, 0.5)
  }
  for (const x of [stairs + 0.06, A - 0.06]) b.tube([x, -0.1, FLIGHT.from], [x, GALLERY - 0.2, FLIGHT.to], 0.13, 0.13, honey, BOARDS, 8)
  b.tube([stairs, 1.0, FLIGHT.from], [stairs, GALLERY + 0.98, FLIGHT.to], 0.05, 0.05, honey, BOARDS, 8)
  for (let i = 0; i <= 14; i++) {
    const t = i / 14,
      z = FLIGHT.from - run * t,
      y = GALLERY * t
    b.tube([stairs, y, z], [stairs, y + 1.0, z], i % 14 ? 0.018 : 0.07, i % 14 ? 0.018 : 0.07, i % 14 ? iron : honey, i % 14 ? PAINT : BOARDS, 6)
  }
  site.box(stairs, 0, 0, 0.24, 2.4, 3.2)
  shades.push({ x: sx, y: 0, z: -0.4, w: 0.7, d: 1.6, c: 1, s: 0, dark: 0.6 })
  // Firewood under them.
  for (let q = 0; q < 6; q++) for (let j = 0; j < 9 - q; j++) b.tube([stairs + 0.25, 0.12 + q * 0.2, -2.0 + j * 0.23 + (q % 2) * 0.1], [A - 0.25, 0.12 + q * 0.2, -2.0 + j * 0.23 + (q % 2) * 0.1], 0.11, 0.105, wood[(q * 3 + j) % 5], BOARDS, 7)

  // --- The fire: a tower of field stone from the floor out through the roof.
  const face = FIRE + 0.75
  put(0, 0, 0, 0, (q) => {
    const stone = [hex(0x8b8780), RUBBLE, 1.9]
    const mouth = [1.7, 1.35]
    for (const s of [-1, 1]) q.box(s * 1.35, 0, FIRE, 1.0, 1.5, 1.5, ...stone)
    q.box(0, 1.35, FIRE, 1.72, 0.5, 1.5, ...stone)
    q.box(0, 0, FIRE - 0.6, 1.8, 1.5, 0.3, hex(0x17130f), RUBBLE, 1.2)
    for (const s of [-1, 1]) q.box(s * 0.87, 0.1, FIRE, 0.05, 1.3, 1.4, hex(0x17130f), RUBBLE, 1.2)
    const rows = [[1.85, 1.85, 0.75], [2.6, 1.7, 0.72], [4.4, 1.2, 0.64], [top(0) - 0.05, 0.95, 0.6]]
    q.loft(rows.map(([y, w, d]) => [[-w, y, FIRE + d], [w, y, FIRE + d], [w, y, FIRE - d], [-w, y, FIRE - d]]), () => [stone[0], RUBBLE], { crease: 0.9, scale: 1.4 })
    q.box(0, 1.5, FIRE, 3.7, 0.36, 1.5, ...stone)
    // Raised hearth to sit on, and a mantel cut from one trunk.
    q.box(0, 0, face + 0.35, 4.2, 0.36, 1.0, hex(0x77736d), RUBBLE, 1.6)
    q.box(0, 0.36, face + 0.35, 4.3, 0.06, 1.06, hex(0x96928b), MATTE, 1.4)
    q.box(0, 1.72, face + 0.14, 4.0, 0.2, 0.5, beam, BOARDS, 1.4)
    q.box(0, 0.3, FIRE + 0.1, mouth[0], 0.12, 1.2, hex(0x2a2521), RUBBLE, 1.2)
    for (const s of [-1, 1]) {
      q.tube([s * 0.5, 0.42, face - 0.1], [s * 0.5, 0.78, face - 0.08], 0.02, 0.02, iron, STEEL, 6)
      q.tube([s * 0.5, 0.55, face - 0.1], [s * 0.5, 0.55, FIRE - 0.35], 0.02, 0.02, iron, STEEL, 6)
    }
    for (const [y, z, a] of [[0.63, 0.35, 0.03], [0.63, 0.1, -0.04], [0.63, -0.16, 0.02], [0.79, 0.22, 0.06], [0.79, -0.02, -0.05]]) q.tube([-0.68, y - a, FIRE + z], [0.68, y + a, FIRE + z + a], 0.09, 0.08, hex(0x2c1c12), BOARDS, 8)
    for (let i = 0; i < 34; i++) q.ball((r() - 0.5) * 1.3, 0.44 + r() * 0.05, FIRE + 0.1 + (r() - 0.5) * 0.7, 0.06, 0.035, 0.055, [1, 0.2 + 0.2 * r(), 0.03], LAMP, 5)
    // Tools, and things on the mantel.
    q.tube([1.62, 0.42, face + 0.3], [1.62, 1.35, face + 0.3], 0.014, 0.014, iron, STEEL, 6)
    for (const [x, l] of [[1.54, 0.8], [1.62, 0.7], [1.7, 0.75]]) q.tube([x, 1.3, face + 0.34], [x, 1.3 - l, face + 0.36], 0.011, 0.011, iron, STEEL, 5)
    F.clockFace(q, 0, 2.35, face + 0.02, 0.3, H.seed)
    for (const [x, h] of [[-1.7, 0.2], [-1.5, 0.14], [1.55, 0.18], [1.75, 0.12]]) F.candle(q, x, 1.92, face + 0.16, h)
    for (let i = 0; i < 3; i++) {
      // Old cups.
      q.lathe(-0.9 + i * 0.24, 1.92, face + 0.18, [[0.05, 0], [0.015, 0.03], [0.015, 0.09], [0.055, 0.15], [0.06, 0.24], [0.052, 0.24], [0, 0.15]], F.brass, PAINT, 12)
    }
    // Crossed skis on the breast.
    for (const s of [-1, 1]) q.tube([s * -0.9, 2.95, face - 0.08], [s * 0.9, 4.35, face - 0.12], 0.05, 0.04, wood[4], BOARDS, 4)
  })
  site.box(0, 0, FIRE, 4.0, top(0), 1.8)
  site.box(0, 0, face + 0.35, 4.3, 0.42, 1.1)
  shades.push({ x: 0, y: 0, z: FIRE + 0.3, w: 2.1, d: 1.3, c: 1, s: 0, dark: 0.5 })
  lamp(0, 1.0, face + 0.5, 17, [1, 0.5, 0.18])
  put(-2.55, 0, face + 0.5, 0, (q) => F.basket(q, 0.36, 0.42, (w) => F.logs(w, 9, 3)), [0.6, 0.5, 0.6])

  // --- Seats round it.
  put(0, 0.004, 2.9, 0, (q) => F.rug(q, 6.2, 4.0, [red, navy, sand], 11))
  put(-2.75, 0, 2.7, PI / 2, (q) => F.sofa(q, 2.7, hex(0x6a4128), [mustard, green, cream]), [2.7, 0.85, 0.9])
  put(2.75, 0, 2.7, -PI / 2, (q) => F.sofa(q, 2.7, hex(0x6a4128), [red, cream, navy]), [2.7, 0.85, 0.9])
  put(-1.05, 0, 4.6, PI - 0.25, (q) => F.armchair(q, green, sand), [0.9, 0.85, 0.85])
  put(1.05, 0, 4.6, PI + 0.25, (q) => F.armchair(q, green, red), [0.9, 0.85, 0.85])
  put(0, 0, 2.75, 0, (q) => {
    // A slice of trunk for a table.
    q.lathe(0, 0, 0, [[0.42, 0], [0.34, 0.1], [0.32, 0.3], [0.66, 0.36], [0.7, 0.4], [0.68, 0.45], [0, 0.451]], wood[2], BOARDS, 26)
    F.mug(q, -0.3, 0.45, 0.2, red)
    F.mug(q, 0.34, 0.45, 0.1, navy)
    F.mug(q, 0.1, 0.45, -0.34, green)
    F.plate(q, -0.05, 0.452, 0.05, white, 0.16)
    for (let i = 0; i < 5; i++) q.ball(-0.05 + 0.07 * cos(i * 1.26), 0.49, 0.05 + 0.07 * sin(i * 1.26), 0.035, 0.022, 0.035, hex(0xa8703a), PLAIN, 8)
    F.candle(q, 0.36, 0.45, -0.24, 0.12)
    q.box(-0.36, 0.452, -0.18, 0.24, 0.025, 0.3, navy, MATTE)
  }, [1.2, 0.46, 1.2])
  put(-1.35, 0.01, 1.05, 0.5, (q) => F.cat(q, hex(0xc48a4a), 5))
  // A Saint Bernard would be too much. A dog asleep on the rug is not.
  put(1.25, 0.01, 1.15, -0.4, (q) => {
    const c = hex(0xb98a56),
      w = hex(0xe8e0d0)
    q.ball(0, 0.14, 0, 0.36, 0.14, 0.2, c, CLOTH, 14)
    q.ball(0.3, 0.14, 0.05, 0.17, 0.13, 0.15, c, CLOTH, 12)
    q.ball(0.47, 0.1, 0.12, 0.11, 0.085, 0.09, c, CLOTH, 12)
    q.ball(0.56, 0.075, 0.16, 0.055, 0.045, 0.05, w, CLOTH, 9)
    q.ball(0.6, 0.085, 0.17, 0.016, 0.014, 0.018, iron, PAINT, 6)
    for (const s of [-1, 1]) q.ball(0.43, 0.13, 0.12 + s * 0.08, 0.05, 0.025, 0.035, hex(0x8a5f36), CLOTH, 8)
    for (const [x, z] of [[0.3, 0.24], [0.1, 0.24], [-0.24, 0.22]]) q.tube([x - 0.05, 0.07, z - 0.1], [x + 0.14, 0.045, z + 0.06], 0.042, 0.034, x > 0.2 ? w : c, CLOTH, 7)
    q.pipe([[-0.33, 0.08, 0.02], [-0.45, 0.06, 0.12], [-0.42, 0.05, 0.27]], 0.035, c, CLOTH, 7)
  })

  // --- Long tables under the big window.
  const table = (x, z, k) => {
    put(x, 0, z, 0, (q) => {
      q.box(0, 0.7, 0, 3.0, 0.07, 0.95, floorTone, BOARDS, 1.2)
      for (const s of [-1, 1]) {
        q.tube([s * 1.15, 0, -0.34], [s * 1.15, 0.7, 0.1], 0.055, 0.055, honey, BOARDS, 8)
        q.tube([s * 1.15, 0, 0.34], [s * 1.15, 0.7, -0.1], 0.055, 0.055, honey, BOARDS, 8)
        q.box(0, 0.4, s * 0.86, 2.9, 0.06, 0.34, floorTone, BOARDS, 1.2)
        for (const t of [-1, 1]) q.box(t * 1.1, 0, s * 0.86, 0.09, 0.4, 0.28, honey, BOARDS, 1)
      }
      q.box(0, 0.771, 0, 2.2, 0.004, 0.34, k % 2 ? red : green, CLOTH, 0.5)
      F.candle(q, 0.12, 0.775, 0, 0.16)
      F.pot(q, -0.16, 0.775, 0, k * 31 + 5, 0.55)
      for (let i = 0; i < 6; i++) {
        const [u, v] = [-1.05 + (i % 3) * 1.0, i < 3 ? 0.28 : -0.28]
        F.plate(q, u, 0.771, v, white)
        F.mug(q, u + 0.22, 0.771, v * 0.8, paints[(i * 3 + k) % 10])
        if ((i + k) % 2) q.lathe(u, 0.775, v, [[0.05, 0], [0.09, 0.05], [0.085, 0.05], [0, 0.035]], [hex(0xc86a2a), hex(0x9a3a1a)][i % 2], PLAIN, 12)
      }
    }, [3.0, 0.76, 2.1])
  }
  table(-5.6, 6.9, 1)
  table(-5.6, 10.0, 2)
  table(4.9, 6.9, 3)
  table(4.9, 10.0, 4)

  // --- The kitchen and bar, under the gallery on the right.
  const barX = 4.7,
    barZ = -6.4
  put(barX, 0, barZ, 0, (q) => {
    q.box(0, 0, 0, 6.2, 1.02, 0.55, honey, LOGS, 1.4)
    q.box(0, 1.02, 0.08, 6.5, 0.08, 0.86, floorTone, BOARDS, 1.3)
    q.tube([-3.0, 0.2, 0.42], [3.0, 0.2, 0.42], 0.024, 0.024, F.brass, PAINT, 8)
    // Taps, cakes under glass, a till and a pile of plates.
    for (let i = 0; i < 3; i++) {
      q.tube([-0.2 + i * 0.16, 1.1, 0], [-0.2 + i * 0.16, 1.46, 0], 0.02, 0.02, F.brass, PAINT, 8)
      q.tube([-0.2 + i * 0.16, 1.42, 0], [-0.2 + i * 0.16, 1.42, 0.1], 0.014, 0.014, F.brass, PAINT, 6)
      q.ball(-0.2 + i * 0.16, 1.54, 0, 0.026, 0.07, 0.026, [red, green, navy][i], PAINT, 8)
    }
    for (const [x, c] of [[-2.1, 0x5a3018], [-1.5, 0xd8b070]]) {
      q.lathe(x, 1.1, 0.12, [[0.09, 0], [0.03, 0.03], [0.03, 0.1], [0.2, 0.12], [0.2, 0.13], [0, 0.131]], white, PAINT, 18)
      q.lathe(x, 1.23, 0.12, [[0.15, 0], [0.155, 0.02], [0.15, 0.1], [0, 0.105]], hex(c), PLAIN, 18)
    }
    q.box(2.3, 1.1, 0, 0.4, 0.2, 0.36, iron, PAINT)
    q.box(2.3, 1.3, -0.06, 0.34, 0.2, 0.05, hex(0x3a5a66), LAMP)
    for (let i = 0; i < 9; i++) F.plate(q, 1.5, 1.1 + i * 0.012, 0.1, white, 0.13)
    for (let i = 0; i < 6; i++) F.mug(q, 0.72 + (i % 3) * 0.11, 1.1 + floor(i / 3) * 0.09, -0.02, cream)
    q.sign(0, 0.55, 0.285, 0, 0.3, H.signs.soup, beam, 0.01)
  }, [6.3, 1.1, 0.75])
  for (let i = 0; i < 6; i++) put(barX - 2.6 + i * 1.02, 0, barZ + 0.95, 0, (q) => {
    F.stool(q, floorTone, 0.72)
    q.lathe(0, 0.77, 0, [[0.17, 0], [0.185, 0.03], [0.16, 0.06], [0, 0.065]], red, CLOTH, 16)
  }, [0.3, 0.7, 0.3])
  put(barX, 0, -B + 0.32, 0, (q) => F.kitchen(q, 6.6, green, floorTone, 9), [6.6, 0.95, 0.6])
  put(barX - 2.6, 1.55, -B + 0.02, 0, (q) => F.wallShelf(q, 1.6, floorTone, 12))
  put(barX + 2.9, 1.7, -B + 0.02, 0, (q) => F.pans(q, 1.1))
  b.sign(barX, 2.28, barZ + 0.42, 0, 0.3, H.signs.bar, beam, 0.04)
  for (const s of [-1, 1]) b.tube([barX + s * 0.6, 2.58, barZ + 0.41], [barX + s * 0.6, ceil, barZ + 0.41], 0.012, 0.012, iron, PLAIN, 5)
  for (const x of [-2, 0, 2]) put(barX + x, 0, barZ + 0.1, 0, (q) => F.pendant(q, 0, ceil, 0, 0.55, glow))
  lamp(barX, 2.0, barZ + 0.5, 8)
  // A shelf of bottles along the end.
  put(1.35, 0, -B + 0.2, 0, (q) => F.shelf(q, 0.9, 2.2, 5, floorTone, (w, i, y, l, seed) => {
    const g = rng(seed)
    for (let k = 0; k < 6; k++) F.bottle(w, -l / 2 + 0.08 + (k * (l - 0.16)) / 5, y, 0, [hex(0x2f5140), hex(0x6a2a1a), hex(0xb07a2a), hex(0x1f3a4a)][floor(g() * 4)])
  }, 8), [0.9, 2.2, 0.3])

  // --- Boards and boots, on the left.
  const hireX = -5.4
  put(hireX, 0, -6.6, 0, (q) => {
    q.box(0, 0, 0, 4.0, 1.0, 0.5, honey, LOGS, 1.4)
    q.box(0, 1.0, 0.04, 4.2, 0.07, 0.72, floorTone, BOARDS, 1.3)
    q.box(-1.2, 1.07, 0, 0.42, 0.03, 0.3, cream, MATTE)
    // A board being waxed.
    q.box(0.7, 1.16, 0.05, 1.5, 0.014, 0.26, paints[5], PAINT)
    for (const x of [0.2, 1.2]) q.box(x, 1.07, 0.05, 0.1, 0.09, 0.2, iron, PAINT)
    q.box(0.5, 1.175, 0.05, 0.16, 0.09, 0.1, red, PAINT)
  }, [4.1, 1.05, 0.7])
  b.sign(hireX, 2.28, -6.2, 0, 0.3, H.signs.hire, beam, 0.04)
  for (const s of [-1, 1]) b.tube([hireX + s * 0.6, 2.58, -6.21], [hireX + s * 0.6, ceil, -6.21], 0.012, 0.012, iron, PLAIN, 5)
  put(hireX, 0, -6.4, 0, (q) => F.pendant(q, 0, ceil, 0, 0.55, glow))
  lamp(hireX, 2.0, -7.4, 8)
  const wallOfBoards = (x, z, turn, m, k) =>
    put(x, 0, z, turn, (q) => {
      q.tube([-m * 0.18 - 0.1, 1.0, 0.05], [m * 0.18 + 0.1, 1.0, 0.05], 0.035, 0.035, honey, BOARDS, 7)
      q.box(0, 0.02, 0.16, m * 0.36 + 0.2, 0.05, 0.36, floorTone, BOARDS, 1.2)
      for (let i = 0; i < m; i++) leaning(q, (i - (m - 1) / 2) * 0.36, 0.3, i * 3 + k, i % 4 === 3)
    }, [m * 0.36 + 0.2, 1.6, 0.4])
  wallOfBoards(-3.1, -B + 0.06, 0, 6, 1)
  wallOfBoards(-7.7, -B + 0.06, 0, 5, 4)
  wallOfBoards(-A + 0.06, -7.1, PI / 2, 5, 7)
  // Boots on shelves by the door, and a bench to put them on.
  put(-A + 0.2, 0, -3.5, PI / 2, (q) => F.shelf(q, 1.9, 1.5, 4, floorTone, (w, i, y, l, seed) => {
    for (let k = 0; k < 4; k++)
      for (const s of [-1, 1]) {
        const x = -l / 2 + 0.24 + (k * (l - 0.44)) / 3 + s * 0.07,
          c = paints[(seed + k * 3) % 10]
        w.box(x, y, 0.02, 0.09, 0.07, 0.21, c, PAINT)
        w.box(x, y + 0.06, -0.035, 0.09, 0.17, 0.1, c, PAINT)
      }
  }, 5), [1.9, 1.5, 0.3])
  put(-7.0, 0, -2.6, 0, (q) => {
    q.box(0, 0.4, 0, 1.9, 0.06, 0.4, floorTone, BOARDS, 1.2)
    for (const s of [-1, 1]) q.box(s * 0.75, 0, 0, 0.09, 0.4, 0.34, honey, BOARDS, 1)
    for (const [x, c] of [[-0.5, 4], [0.45, 0]]) for (const s of [-1, 1]) {
      q.box(x + s * 0.07, 0, 0.3, 0.1, 0.08, 0.26, paints[c], PAINT)
      q.box(x + s * 0.07, 0.07, 0.24, 0.1, 0.18, 0.12, paints[c], PAINT)
    }
  }, [1.9, 0.45, 0.4])
  put(-A + 0.01, 0, 2.75, PI / 2, (q) => F.coats(q, 4, 21), [1.1, 1.8, 0.35])
  put(-A + 0.6, 0.004, H.doorZ, PI / 2, (q) => q.box(0, 0, 0, 1.4, 0.014, 0.9, hex(0x5a4028), CLOTH, 0.5))
  put(-A + 0.03, 1.15, -1.1, PI / 2, (q) => trailMap(q, H, 0, 0, 0.05, 1.9, 1.3))

  // --- Up on the gallery: a corner to read in, and a pool table.
  put(-5.4, GALLERY + 0.004, -7.4, 0, (q) => F.rug(q, 4.0, 3.0, [green, mustard, cream], 31))
  put(-5.4, GALLERY, -9.1, 0, (q) => F.sofa(q, 2.4, navy, [mustard, cream, red]), [2.4, 0.85, 0.9])
  put(-7.3, GALLERY, -7.3, PI / 2, (q) => F.armchair(q, hex(0x6a4128), sand), [0.9, 0.85, 0.85])
  put(-3.5, GALLERY, -7.3, -PI / 2, (q) => F.armchair(q, hex(0x6a4128), green), [0.9, 0.85, 0.85])
  put(-5.4, GALLERY, -7.3, 0.2, (q) => {
    F.table(q, 0.95, 0.95, floorTone, true)
    // A game of chess that somebody left.
    q.box(0, 0.748, 0, 0.42, 0.02, 0.42, beam, PAINT)
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) % 2) q.box(-0.175 + i * 0.05, 0.768, -0.175 + j * 0.05, 0.05, 0.002, 0.05, cream, PAINT)
    for (let i = 0; i < 14; i++) q.lathe(-0.175 + ((i * 5) % 8) * 0.05, 0.77, -0.175 + ((i * 3) % 8) * 0.05, [[0.016, 0], [0.008, 0.02], [0.014, 0.05], [0, 0.06]], i % 2 ? cream : iron, PAINT, 8)
  }, [0.9, 0.75, 0.9])
  for (const x of [-7.7, -2.7]) put(x, GALLERY, -B + 0.2, 0, (q) => F.shelf(q, 1.3, 1.9, 5, floorTone, (w, i, y, l, s) => F.books(w, l, y, 0, s, 0.27, 0.17), 40 + x), [1.3, 1.9, 0.3])
  put(-6.9, GALLERY, -9.2, 0, (q) => F.lampStand(q, glow), [0.15, 1.5, 0.15])
  lamp(-6.6, GALLERY + 1.6, -8.6, 9)
  put(4.4, GALLERY, -6.6, 0, (q) => {
    const cloth = hex(0x1f6a4a)
    for (const s of [-1, 1]) for (const t of [-1, 1]) q.lathe(s * 1.05, 0, t * 0.5, [[0.09, 0], [0.06, 0.1], [0.08, 0.45], [0.1, 0.6]], honey, BOARDS, 10)
    q.box(0, 0.58, 0, 2.5, 0.2, 1.4, honey, BOARDS, 1.4)
    q.box(0, 0.78, 0, 2.3, 0.03, 1.2, cloth, CLOTH, 0.6)
    for (const s of [-1, 1]) {
      q.box(0, 0.76, s * 0.66, 2.56, 0.1, 0.13, beam, BOARDS, 1.2)
      q.box(s * 1.21, 0.76, 0, 0.13, 0.1, 1.4, beam, BOARDS, 1.2)
      for (const x of [-1.12, 0, 1.12]) q.lathe(x, 0.812, s * 0.57, [[0, 0], [0.055, 0.001]], [0.01, 0.01, 0.01], PLAIN, 12)
    }
    let k = 0
    for (let i = 0; i < 4; i++) for (let j = 0; j <= i; j++) q.ball(0.55 + i * 0.055, 0.838, (j - i / 2) * 0.062, 0.028, 0.028, 0.028, paints[k++ % 10], PAINT, 9)
    q.ball(-0.6, 0.838, 0.1, 0.028, 0.028, 0.028, white, PAINT, 9)
    q.tube([-0.7, 0.86, 0.12], [-1.7, 1.02, 0.34], 0.007, 0.014, wood[4], BOARDS, 6)
  }, [2.6, 0.85, 1.5])
  for (const x of [-0.6, 0.6]) put(4.4 + x, GALLERY, -6.6, 0, (q) => F.pendant(q, 0, 3.6, 0, 1.55, glow))
  lamp(4.4, GALLERY + 1.9, -6.6, 9)
  // Football on rods.
  put(5.6, GALLERY, -10.2, 0, (q) => {
    q.box(0, 0.55, 0, 1.4, 0.3, 0.76, navy, PAINT)
    q.box(0, 0.8, 0, 1.24, 0.005, 0.6, green, PAINT)
    for (const s of [-1, 1]) for (const t of [-1, 1]) q.box(s * 0.6, 0, t * 0.3, 0.1, 0.56, 0.1, beam, PAINT)
    for (let i = 0; i < 8; i++) {
      const x = -0.56 + i * 0.16
      q.tube([x, 0.93, -0.62], [x, 0.93, 0.62], 0.008, 0.008, steel, STEEL, 6)
      for (let j = 0; j < 3; j++) q.box(x, 0.82, -0.2 + j * 0.2, 0.025, 0.14, 0.035, i % 3 ? red : white, PAINT)
      q.tube([x, 0.93, i % 2 ? 0.62 : -0.62], [x, 0.93, i % 2 ? 0.74 : -0.74], 0.016, 0.016, iron, PLAIN, 7)
    }
  }, [1.5, 0.95, 0.9])
  put(1.2, GALLERY, -10.6, 0.3, (q) => F.pot(q, 0, 0, 0, 91, 2.0), [0.4, 0.6, 0.4])
  put(8.2, GALLERY, -10.9, 0.3, (q) => F.pot(q, 0, 0, 0, 95, 2.0), [0.4, 0.6, 0.4])

  // --- Wheels of lamps on chains.
  for (const [x, z] of [[-3.9, 7.2], [3.9, 7.2]]) {
    const y = 4.15,
      R = 0.95
    for (let i = 0; i < 16; i++) {
      const [a, c] = [(i * PI) / 8, ((i + 1) * PI) / 8]
      b.tube([x + R * cos(a), y, z + R * sin(a)], [x + R * cos(c), y, z + R * sin(c)], 0.055, 0.055, beam, BOARDS, 7)
    }
    for (let i = 0; i < 4; i++) {
      const a = (i * PI) / 4
      b.tube([x - R * cos(a), y, z - R * sin(a)], [x + R * cos(a), y, z + R * sin(a)], 0.035, 0.035, beam, BOARDS, 6)
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4 + PI / 8,
        p = [x + R * cos(a), y, z + R * sin(a)]
      b.lathe(p[0], y + 0.05, p[2], [[0.05, 0], [0.055, 0.02], [0.022, 0.03], [0.022, 0.13], [0, 0.131]], cream, PAINT, 9)
      b.ball(p[0], y + 0.24, p[2], 0.034, 0.06, 0.034, [1, 0.84, 0.55], LAMP, 7)
      if (i % 2) b.tube([p[0], y, p[2]], [x, y + 1.1, z], 0.01, 0.01, iron, PLAIN, 4)
    }
    b.tube([x, y + 1.1, z], [x, top(x) - 0.2, z], 0.014, 0.014, iron, PLAIN, 5)
    lamp(x, y - 0.3, z, 17, [1, 0.76, 0.46])
  }

  // --- A spruce with lights on, by the window.
  put(8.1, 0, 7.6, 0, (q) => {
    const H0 = 3.6,
      g = rng(9)
    q.tube([0, 0, 0], [0, H0 * 0.9, 0], 0.08, 0.02, wood[3], BOARDS, 8)
    q.lathe(0, 0, 0, [[0.3, 0], [0.34, 0.02], [0.36, 0.34], [0.3, 0.34], [0, 0.3]], red, PAINT, 18)
    for (let i = 0; i < 15; i++) {
      const y = 0.55 + (i / 15) * (H0 - 0.65),
        R = 1.12 * (1 - i / 15.5) ** 0.85 + 0.05,
        m = 11
      for (let k = 0; k < m; k++) {
        // One drooping bough: a folded leaf of needles.
        const a = ((k + (i % 2) * 0.5) / m) * 2 * PI + g() * 0.25,
          l = R * (0.85 + g() * 0.25),
          w = 0.1 + R * 0.17,
          p = (u, side, dy) => [u * l * cos(a) - side * w * sin(a) * (1 - u * 0.55), y + 0.16 - 0.3 * u * u * l + dy, u * l * sin(a) + side * w * cos(a) * (1 - u * 0.55)],
          c = [hex(0x24452f), hex(0x1d3a28), hex(0x2f5438)][(i + k) % 3]
        for (const s of [-1, 1]) {
          const f = [p(0.05, 0, 0.06), p(0.98, 0, 0.02), p(0.75, s, -0.09), p(0.2, s, -0.03)]
          q.face(f, c, CLOTH, 0.3)
          q.face([...f].reverse(), c.map((v) => v * 0.6), CLOTH, 0.3)
        }
        if ((k + i) % 3 === 0) q.ball(...p(0.95, 0, -0.07), 0.045, 0.045, 0.045, [red, F.brass, cream][(i + k) % 3], PAINT, 8)
        else if ((k + i) % 3 === 1) q.ball(...p(0.8, 0, 0.05), 0.02, 0.026, 0.02, [1, 0.82, 0.48], LAMP, 5)
      }
    }
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * PI) / 5 + PI / 2,
        c = a + PI / 5,
        d = a - PI / 5,
        y = H0 + 0.02
      for (const s of [0.03, -0.03]) for (const o of [c, d]) {
        const f = [[0.17 * cos(a), y + 0.17 * sin(a), 0], [0.07 * cos(o), y + 0.07 * sin(o), 0], [0, y, s]]
        q.face(f, [1, 0.8, 0.4], LAMP, 1)
        q.face([...f].reverse(), [1, 0.8, 0.4], LAMP, 1)
      }
    }
    for (const [x, z, w, h, c, t] of [[0.5, 0.45, 0.34, 0.24, green, red], [-0.55, 0.4, 0.26, 0.3, red, cream], [0.1, 0.72, 0.4, 0.16, cream, navy], [-0.2, -0.6, 0.3, 0.2, navy, mustard]]) {
      q.box(x, 0, z, w, h, w * 0.8, c, PAINT)
      q.box(x, 0, z, w + 0.006, h + 0.004, 0.04, t, PAINT)
      q.box(x, 0, z, 0.04, h + 0.005, w * 0.8 + 0.006, t, PAINT)
    }
  }, [1.4, 1.2, 1.4])

  // --- Pictures, old boards on the wall, and the people.
  const hang = (x, y, z, turn, draw) => put(x, y, z, turn, draw)
  for (const [z, k] of [[7.9, 1], [-6.9, 2]]) hang(A - 0.02, 1.35, z, -PI / 2, (q) => F.frame(q, 0, 0, 0, 0.7, 0.9, 50 + k))
  for (const [x, k] of [[-3.5, 1], [0, 2], [3.5, 3]]) hang(x, GALLERY + 1.05, -B + 0.02, 0, (q) => F.frame(q, 0, 0, 0, 0.8, 0.62, 60 + k))
  hang(-A + 0.03, 3.05, 5.3, PI / 2, (q) => {
    // Boards from forty years ago.
    for (let i = 0; i < 5; i++) {
      const x = -1.4 + i * 0.7,
        c = paints[(i * 3 + 2) % 10]
      q.box(x, 0, 0.02, 0.24, 1.15, 0.02, c, PAINT)
      q.ball(x, 1.15, 0.02, 0.12, 0.16, 0.014, c, PAINT, 12)
      q.ball(x, 0, 0.02, 0.12, 0.12, 0.014, c, PAINT, 12)
      q.box(x, 0.3, 0.034, 0.2, 0.05, 0.02, iron, PLAIN)
      q.box(x, 0.8, 0.034, 0.2, 0.05, 0.02, iron, PLAIN)
      q.box(x, 0.5, 0.032, 0.24, 0.12, 0.004, paints[(i * 3 + 6) % 10], PAINT)
    }
  })
  const guest = (x, y, z, turn, pose, k, o = {}) =>
    put(x, y, z, turn, (q) => person(q, { pose, coat: paints[(k * 3 + 2) % 10], legs: [hex(0x2b2f36), hex(0x4a4038), hex(0x3a5a7a), hex(0x6a2f2a)][k % 4], hat: null, tone: skinTones[k % 4], hair: [hex(0x4a3423), hex(0x1c1613), hex(0xb08a4a), hex(0x7a3a1a)][k % 4], ...o }), pose === 'sit' ? null : [0.4, 1.7, 0.35])
  guest(-2.72, 0.0, 2.2, PI / 2, 'sit', 1)
  guest(2.72, 0.0, 3.2, -PI / 2, 'sit', 2)
  guest(-6.2, -0.03, 6.02, 0, 'sit', 3)
  guest(-5.1, -0.03, 6.04, 0, 'sit', 4)
  guest(-5.7, -0.03, 7.78, PI, 'sit', 5)
  guest(5.7, -0.03, 10.88, PI, 'sit', 6)
  guest(3.9, 0.28, barZ + 0.95, PI, 'sit', 7)
  guest(4.9, 0, barZ - 0.75, 0, 'work', 8, { coat: cream, vest: green })
  guest(hireX + 0.6, 0, -7.35, 0.1, 'work', 9, { coat: navy, vest: mustard })
  guest(5.9, GALLERY, -5.5, PI - 0.5, 'stand', 10)

  // Floors last, darker under whatever stands on them.
  const dim = (y) => {
    const near = shades.filter((o) => abs(o.y - y) < 0.6)
    return (x, z) => {
      let k = corner(A - abs(x)) * corner(B - abs(z))
      for (const o of near) {
        const dx = x - o.x,
          dz = z - o.z,
          a = max(0, abs(dx * o.c - dz * o.s) - o.w),
          c = max(0, abs(dx * o.s + dz * o.c) - o.d)
        k *= 1 - o.dark * (1 - min(1, hypot(a, c) / 0.5)) ** 2
      }
      return k
    }
  }
  plank(-A, A, -B, B, 0.004, true, floorTone, dim(0), 0.42)
  plank(-A, A, -B, EDGE, GALLERY, true, hex(0x7a5c40), dim(GALLERY), 0.42)
  return { solid: b.arrays(), clear: clear.arrays(), blocks, lamps, panes, fire: site.world(0, FIRE + 0.25), hearth: 0.5, blaze: 2.3 }
}
