import { rng } from './world.js'
import { Builder, BOARDS, LOGS, SLATE, RUBBLE, PLAIN, GLASS, STEEL, PAINT, LAMP, CLOTH, CLEAR, MATTE, hex, wood, steel, dark, stoneTone, slate, white } from './build.js'
import { Site } from './solids.js'
import { plaque } from './signs.js'

// A house he can walk into. `planHouse` decides everything about it from its
// seed, `shell` builds the outside with real openings, and src/rooms.js
// furnishes it when somebody comes near.
//
// Its own frame: +z looks at the mountain and has the balcony, the fireplace
// stands against the far wall, the front door is in one of the long sides.
// `m` is that side, so x * m > 0 is the half with the door.
export const UP = 2.72 // floor to floor
const { min, max, abs, hypot, cos, sin, PI } = Math
export const STAIR = { from: -0.25, to: 3.35, wide: 0.98 }
const names = ['Solbakken', 'Fjordglimt', 'Granli', 'Utsikten', 'Bj\u00f8rkheim', 'Nordstua', 'Haugen', 'Elvebu', 'Lykkebo', 'Tunet', 'Sletta', 'Furulund', 'Kvilehuset', 'Brattbakken', 'Heimen', 'Lia', 'Stenbu', 'Ross', 'Myrstad', 'Rognli', 'Vesle', 'Storstua', 'Fagerheim', 'Skogly', 'Sj\u00f8stua', 'Engly']
export const themes = ['climber', 'fisher', 'painter', 'music', 'baker', 'books', 'weaver', 'plants', 'skier', 'clocks', 'stars', 'carpenter', 'family', 'hunter', 'tea', 'pilot']
// Colours that belong together: trim, door and shutters, timber (or none for
// bare wood), roof.
const schemes = [
  [0xe9e4d8, 0x7a2a20, null, 'slate'],
  [0xe9e4d8, 0x2f5140, 0x8a2f22, 'turf'],
  [0x5a3c28, 0x2f5140, null, 'turf'],
  [0xeee9dc, 0x31506b, null, 'slate'],
  [0xe9e4d8, 0x3a3f42, 0xb98a3a, 'slate'],
  [0x8a3526, 0x8a3526, null, 'turf'],
  [0xeee9dc, 0xb07a2a, 0x31485a, 'slate'],
  [0xe2dccb, 0x5a3c28, 0x3f5a46, 'tile'],
  [0xe9e4d8, 0x31506b, 0xe4d9bd, 'tile'],
  [0x4a3324, 0x9a3a2a, null, 'slate'],
  [0xeee9dc, 0x7a2a20, 0xd8cba8, 'slate'],
]

export function planHouse(i, x, z, yaw, seed, land, roads) {
  const r = rng(seed * 7919 + 13 + i * 101)
  // Turn it round if the balcony would look away from the mountain.
  if (cos(yaw) < 0) yaw += PI
  const w = 7.8 + r() * 1.7,
    d = 9.0 + r() * 1.9,
    hw = w / 2,
    hd = d / 2,
    c = cos(yaw),
    s = sin(yaw)
  const at = (u, v) => land(x + u * c + v * s, z - u * s + v * c)
  let low = Infinity,
    high = -Infinity
  for (let a = -2; a <= 2; a++)
    for (let b = -2; b <= 2; b++) {
      const y = at((a / 2) * (hw + 0.3), (b / 2) * (hd + 0.3))
      low = min(low, y)
      high = max(high, y)
    }
  const top = high + 0.16
  // The door goes where the ground is nearest to the floor, with a lean
  // towards the road.
  const reach = (m) => {
    const px = x + m * (hw + 3) * c,
      pz = z - m * (hw + 3) * s
    let road = 40
    for (const line of roads) for (let k = 0; k < line.length; k += 3) road = min(road, hypot(line[k][0] - px, line[k][1] - pz))
    return abs(top - at(m * (hw + 2.2), -0.7)) * 3 + road * 0.12
  }
  const m = reach(1) <= reach(-1) ? 1 : -1
  const e = UP + 1.95 + r() * 0.5,
    rise = hw * (0.6 + r() * 0.2)
  const theme = i % themes.length,
    [trim, accent, paint, roof] = schemes[(i * 4 + (seed % 3)) % schemes.length],
    H = {
      i, x, z, yaw, seed, w, d, hw, hd, m, top, low, high, e, rise,
      cos: c,
      sin: s,
      theme: themes[theme],
      side: themes[(theme + 3 + ((i / themes.length) | 0) * 5) % themes.length],
      name: names[(i * 7) % names.length],
      tone: paint ? hex(paint) : wood[(r() * 5) | 0],
      boards: r() < 0.45 ? LOGS : BOARDS,
      plaster: r() < 0.55,
      trim: hex(trim),
      roof,
      shutters: r() < 0.5,
      boxes: r() < 0.75,
      doorTone: hex(accent),
      firewood: r() < 0.7,
      // The upper walls are low, so their windows sit under the eaves.
      doorZ: -0.72,
    }
  H.sign = plaque('home' + i, H.name.toUpperCase() + ' ' + (i + 1))
  const A = hw - 0.24,
    B = hd - 0.24
  H.A = A
  H.B = B
  // Openings: wall, middle along it, sill, width, height, kind.
  const W = []
  const win = (wall, u, y, ww, hh) => W.push({ wall, u, y, w: ww, h: hh })
  const doorWall = m > 0 ? 'px' : 'nx',
    other = m > 0 ? 'nx' : 'px'
  win(doorWall, -B + 1.75, 0.92, 1.15, 1.2)
  win(doorWall, min(B - 1.9, 2.2), 0.98, 1.3, 1.12)
  win(other, -B + 1.75, 0.92, 1.15, 1.2)
  for (const k of [-1, 1]) win('nz', k * A * 0.62, 0.95, 1.0, 1.2)
  win('pz', m * A * 0.62, 1.08, 1.25, 1.02)
  win('pz', m * -A * 0.02, 1.08, 1.25, 1.02)
  for (const wall of [doorWall, other]) for (const k of [-1, 1]) win(wall, k * d * 0.21, UP + 0.72, 0.95, 0.95)
  for (const k of [-1, 1]) win('nz', k * A * 0.52, UP + 0.72, 1.0, 1.22)
  for (const k of [-1, 1]) win('pz', k * A * 0.6, UP + 0.72, 1.0, 1.22)
  H.windows = W
  H.doors = [
    { wall: doorWall, u: H.doorZ, y: 0, w: 1.06, h: 2.1, front: true },
    { wall: 'pz', u: 0, y: UP, w: 0.98, h: 2.02, glazed: true },
  ]
  return H
}

export const wallOf = (H, name) => (name[1] === 'x' ? { axis: 'x', s: name[0] === 'p' ? 1 : -1, half: H.hw, span: H.hd } : { axis: 'z', s: name[0] === 'p' ? 1 : -1, half: H.hd, span: H.hw })
// A rectangle on a wall. `o` is how far out from the wall line; `out` picks
// which way it faces.
export function onWall(W, a, b, y0, y1, o, out = true) {
  const k = W.s * (W.half + o)
  const q = W.axis === 'x' ? [[k, y0, a], [k, y0, b], [k, y1, b], [k, y1, a]] : [[a, y0, k], [b, y0, k], [b, y1, k], [a, y1, k]]
  const flip = (W.axis === 'x') === W.s > 0
  return flip === out ? q.reverse() : q
}
const wallBox = (b, W, u, y, o, w, h, d, color, layer, scale) => (W.axis === 'x' ? b.box(W.s * (W.half + o), y, u, d, h, w, color, layer, scale) : b.box(u, y, W.s * (W.half + o), w, h, d, color, layer, scale))

// A strip of wall with holes in it, seen from outside or inside.
export function pierced(b, W, a0, a1, y0, y1, o, holes, look, out = true) {
  const mine = holes.filter((h) => h.y + h.h > y0 + 0.01 && h.y < y1 - 0.01),
    us = [...new Set([a0, a1, ...mine.flatMap((h) => [h.u - h.w / 2, h.u + h.w / 2])])].filter((u) => u >= a0 - 1e-6 && u <= a1 + 1e-6).sort((p, q) => p - q),
    ys = [...new Set([y0, y1, ...mine.flatMap((h) => [h.y, h.y + h.h])])].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((p, q) => p - q)
  for (let i = 0; i < us.length - 1; i++) {
    // Join cells above one another where nothing is cut out.
    let from = null
    for (let j = 0; j < ys.length - 1; j++) {
      const u = (us[i] + us[i + 1]) / 2,
        y = (ys[j] + ys[j + 1]) / 2,
        hole = mine.some((h) => abs(u - h.u) < h.w / 2 && y > h.y && y < h.y + h.h)
      if (hole && from !== null) {
        b.face(onWall(W, us[i], us[i + 1], from, ys[j], o, out), ...look)
        from = null
      } else if (!hole && from === null) from = ys[j]
    }
    if (from !== null) b.face(onWall(W, us[i], us[i + 1], from, y1, o, out), ...look)
  }
}

export const DEEP = 0.26 // thickness of the walls
export const PANE = -4096 // marks a window that can be left out
// `fine` takes what nobody can make out from across the village.
export function shell(b, fine, H, built, land, doors) {
  const { hw, hd, top, low, e, rise, w, d, m, trim } = H,
    site = new Site(built, H.x, top, H.z, H.yaw)
  H.site = site
  b.frame(H.x, top, H.z, H.yaw)
  fine.frame(H.x, top, H.z, H.yaw)
  const base = H.plaster ? [hex(0xe9e3d3), MATTE, 1.6] : [stoneTone, RUBBLE, 2.4],
    upper = [H.tone, H.boards, 2.1]
  // Foundation down into the slope.
  const foot = low - top - 1.2
  b.box(0, foot, 0, w - 0.1, -foot, d - 0.1, stoneTone, RUBBLE, 2.4)
  site.box(0, foot, 0, w - 0.1, -foot - 0.05, d - 0.1)
  const holes = [...H.windows, ...H.doors]
  for (const name of ['px', 'nx', 'pz', 'nz']) {
    const W = wallOf(H, name),
      mine = holes.filter((h) => h.wall === name),
      L = W.span
    pierced(b, W, -L + 0.06, L - 0.06, 0, UP - 0.2, -0.06, mine, base)
    pierced(b, W, -L, L, UP - 0.2, e, 0, mine, upper)
    if (W.axis === 'z') {
      const k = W.s * hd,
        tri = [[-hw, e, k], [hw, e, k], [0, e + rise, k]]
      b.face(W.s > 0 ? tri : tri.reverse(), H.tone, H.boards, 2.1)
      site.box(0, e - 0.1, k - W.s * 0.13, w, rise + 0.1, DEEP, {
        ridge: { e: top + e, rise, hw, filled: true, thickness: 0 },
      })
    }
    // The drip board between the storeys, and boards on the corners.
    wallBox(b, W, 0, UP - 0.28, 0.03, 2 * L + 0.1, 0.13, 0.08, trim, PAINT)
    for (const k of [-1, 1]) wallBox(b, W, k * (L - 0.07), UP - 0.2, 0.012, 0.16, e - UP + 0.2, 0.05, trim, PAINT)
    for (const h of mine) opening(b, fine, H, W, h)
    // Where the hill falls away there is a cellar, with small deep windows.
    for (const u of [-0.55, 0.05, 0.6]) {
      const [gx, gz] = W.axis === 'x' ? site.world(W.s * hw, u * L) : site.world(u * L, W.s * hd)
      if (top - land(gx, gz) < 2.2 || (H.doors.some((q) => q.front && q.wall === name) && abs(u * L - H.doorZ) < 1.6)) continue
      wallBox(b, W, u * L, -1.42, 0, 0.8, 0.66, 0.1, trim, PAINT)
      b.face(onWall(W, u * L - 0.31, u * L + 0.31, -1.33, -0.85, 0.055), dark, GLASS)
      wallBox(fine, W, u * L, -1.33, 0.06, 0.04, 0.48, 0.03, trim, PAINT)
    }
    // Walls to bump into, with a way through at a door.
    const gaps = H.doors.filter((q) => q.wall === name)
    for (const [y, tall] of [[0, UP - 0.1], [UP - 0.1, e - UP + 0.1]]) {
      const gap = gaps.find((q) => abs(q.y - y) < 0.5)
      const strip = (a, c, y0, h) => {
        if (c - a < 0.05) return
        const mid = (a + c) / 2,
          long = c - a
        if (W.axis === 'x') site.box(W.s * (hw - 0.13), y0, mid, 0.72, h, long)
        else site.box(mid, y0, W.s * (hd - 0.13), long, h, 0.72)
      }
      if (!gap) strip(-L, L, y, tall)
      else {
        strip(-L, gap.u - gap.w / 2 + 0.2, y, tall)
        strip(gap.u + gap.w / 2 - 0.2, L, y, tall)
        strip(gap.u - gap.w / 2, gap.u + gap.w / 2, gap.y + gap.h + 0.1, tall - (gap.y - y) - gap.h - 0.1)
      }
    }
  }
  roof(b, fine, H, site)
  balcony(b, fine, H, site, land)
  entrance(b, fine, H, site, land)
  // Floors to stand on: below, above around the stairs, and the flight itself.
  const A = H.A,
    B = H.B,
    sx = -m * (A - STAIR.wide / 2),
    open = [0.3, STAIR.to]
  site.floor(0, 0, 0, w, d)
  const wide = 2 * A - STAIR.wide
  site.floor(m * (STAIR.wide / 2 + 0.05), UP, 0, wide + 0.3, 2 * B + 0.5)
  for (const [a, c] of [[-B - 0.25, open[0]], [open[1], B + 0.25]]) site.floor(sx, UP, (a + c) / 2, STAIR.wide + 0.2, c - a)
  const run = STAIR.to - STAIR.from,
    pitch = UP / run
  site.floor(sx, UP / 2, (STAIR.from + STAIR.to) / 2, STAIR.wide + 0.1, run + 0.06, pitch)
  // The ceiling between them stops heads and cameras.
  site.box(m * (STAIR.wide / 2), UP - 0.24, 0, wide, 0.2, 2 * B)
  for (const [a, c] of [[-B, open[0]], [open[1], B]]) site.box(sx, UP - 0.24, (a + c) / 2, STAIR.wide, 0.2, c - a)
  // Nobody walks through the flight from the side.
  for (let k = 1; k < 4; k++) {
    const z = STAIR.from + (run * k) / 4,
      h = (z - STAIR.from) * pitch
    if (h > 1) site.box(sx, 0, z + run / 8, STAIR.wide + 0.1, h - 0.1, run / 4)
  }
  // Rail round the opening upstairs.
  site.box(sx + m * (STAIR.wide / 2 + 0.05), UP, (open[0] + open[1] - 0.25) / 2, 0.42, 1.15, open[1] - open[0] - 0.25)
  site.box(sx, UP, open[0] - 0.05, STAIR.wide + 0.1, 1.15, 0.42)
  for (const h of H.doors) {
    const W = wallOf(H, h.wall),
      // Hinge on the left as seen from outside.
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
// Frame, sill, bars, glass and what hangs beside it.
export function opening(b, fine, H, W, h) {
  const { trim } = H,
    lower = h.y < UP - 0.2,
    out = lower ? -0.06 : 0,
    a = h.u - h.w / 2,
    c = h.u + h.w / 2,
    y1 = h.y + h.h
  // The sides of the hole.
  const k = (o) => W.s * (W.half + o),
    pt = (u, y, o) => (W.axis === 'x' ? [k(o), y, u] : [u, y, k(o)])
  const jamb = [[[a, h.y], [a, y1]], [[a, y1], [c, y1]], [[c, y1], [c, h.y]], [[c, h.y], [a, h.y]]]
  for (const [p, q] of jamb) {
    const f = [pt(...p, out), pt(...q, out), pt(...q, -DEEP), pt(...p, -DEEP)]
    b.face((W.axis === 'x') === W.s > 0 ? f : f.reverse(), trim, PAINT)
  }
  // Casing proud of the wall.
  for (const u of [a - 0.05, c + 0.05]) wallBox(b, W, u, h.y - (h.front || h.glazed ? 0 : 0.05), out + 0.02, 0.11, h.h + 0.1, 0.07, trim, PAINT)
  wallBox(b, W, h.u, y1, out + 0.03, h.w + 0.3, 0.13, 0.1, trim, PAINT)
  if (h.front || h.glazed) return
  wallBox(b, W, h.u, h.y - 0.09, out + 0.07, h.w + 0.3, 0.07, 0.2, trim, PAINT)
  // Sash and bars.
  for (const u of [a + 0.035, c - 0.035]) wallBox(fine, W, u, h.y, -0.11, 0.07, h.h, 0.05, trim, PAINT)
  for (const y of [h.y, y1 - 0.07]) wallBox(fine, W, h.u, y, -0.11, h.w, 0.07, 0.05, trim, PAINT)
  wallBox(fine, W, h.u, h.y, -0.11, 0.035, h.h, 0.04, trim, PAINT)
  wallBox(fine, W, h.u, h.y + h.h * 0.62, -0.11, h.w, 0.035, 0.04, trim, PAINT)
  // From afar the glass is a dark mirror. It carries the number of its house, so
  // the shader can leave it out where a furnished room is behind it.
  const at = b.s.length
  b.face(onWall(W, a, c, h.y, y1, -0.11), dark, GLASS)
  for (let i = at; i < b.s.length; i += 3) {
    b.s[i] = H.i
    b.s[i + 1] = PANE
  }
  if (H.shutters)
    for (const e of [-1, 1]) {
      const u = h.u + e * (h.w / 2 + 0.1 + h.w * 0.24)
      wallBox(b, W, u, h.y - 0.02, out + 0.03, h.w * 0.46, h.h + 0.04, 0.04, H.doorTone, BOARDS, 0.8)
      for (const y of [0.18, 0.78]) wallBox(fine, W, u, h.y + h.h * y, out + 0.055, h.w * 0.46, 0.07, 0.03, H.doorTone, PAINT)
    }
  if (H.boxes && lower && W.half) {
    wallBox(b, W, h.u, h.y - 0.33, out + 0.17, h.w + 0.1, 0.2, 0.22, wood[2], BOARDS, 0.9)
    const r = rng(H.seed + ((h.u * 100) | 0))
    const blooms = [0xd8332a, 0xf3c33a, 0xf2efe8, 0xd86aa0, 0x7a55b8].map(hex)
    for (let i = 0; i < 9; i++) {
      const u = h.u + (i / 8 - 0.5) * h.w,
        p = pt(u, h.y - 0.1 + r() * 0.07, out + 0.12 + r() * 0.12)
      fine.ball(p[0], p[1] - 0.03, p[2], 0.085, 0.075, 0.085, [0.05, 0.1, 0.035], CLOTH, 6)
      fine.ball(p[0], p[1] + 0.045, p[2], 0.045, 0.035, 0.045, blooms[(r() * 5) | 0], CLOTH, 6)
    }
  }
}
export function roof(b, fine, H, site) {
  const { hw, hd, e, rise } = H,
    o = 0.95,
    oz = 1.05,
    k = rise / hw,
    ey = e - o * k,
    th = 0.26
  const [color, layer, scale] = { slate: [slate, SLATE, 3.2], tile: [hex(0x8a4a34), SLATE, 2.4], turf: [[0.075, 0.095, 0.035], 3, 5] }[H.roof]
  for (const s of [-1, 1]) {
    const E = [s * (hw + o), ey + th],
      R = [0, e + rise + th],
      quad = [[E[0], E[1], hd + oz], [E[0], E[1], -hd - oz], [R[0], R[1], -hd - oz], [R[0], R[1], hd + oz]],
      flip = ([p, q, r, t]) => [q, p, t, r]
    b.face(s > 0 ? quad : flip(quad), color, layer, scale)
    // Boards under the eaves, only outside the walls.
    const strip = (x0, x1, z0, z1) => {
      const y = (x) => e + rise * (1 - abs(x) / hw)
      const q = [[s * x0, y(x0), z1], [s * x0, y(x0), z0], [s * x1, y(x1), z0], [s * x1, y(x1), z1]]
      b.face(s > 0 ? q : flip(q), wood[1], BOARDS, 2)
    }
    strip(hw - 0.02, hw + o, -hd - oz, hd + oz)
    strip(0, hw, hd - 0.02, hd + oz)
    strip(0, hw, -hd - oz, -hd + 0.02)
    // Rafter tails and the board along the eaves.
    b.box(s * (hw + o - 0.02), ey - 0.03, 0, 0.05, th + 0.06, 2 * (hd + oz), H.trim, PAINT)
    for (let z = -hd - 0.6; z <= hd + 0.6; z += 0.9) {
      const q = (x, dy) => [s * x, e + rise * (1 - x / hw) + dy, z]
      fine.tube(q(hw - 0.02, -0.07), q(hw + o - 0.05, -0.07), 0.05, 0.05, wood[3], BOARDS, 4)
    }
    // Gutter and downpipe.
    fine.tube([s * (hw + o + 0.07), ey + 0.1, -hd - oz], [s * (hw + o + 0.07), ey + 0.06, hd + oz], 0.06, 0.06, steel, STEEL, 8)
    fine.pipe([[s * (hw + o + 0.07), ey + 0.05, hd + 0.3], [s * (hw + 0.1), ey - 0.55, hd - 0.18], [s * (hw + 0.1), 0.2, hd - 0.18]], 0.04, steel, STEEL, 6)
    for (const f of [-1, 1]) {
      const z = f * (hd + oz),
        q = [[E[0], ey - 0.06, z], [0, e + rise - 0.06, z], [0, R[1] + 0.03, z], [E[0], E[1] + 0.03, z]]
      b.face(s * f > 0 ? q.reverse() : q, H.trim, PAINT)
      const p = q.map(([x, y]) => [x, y, z - f * 0.05])
      b.face(s * f > 0 ? p.reverse() : p, H.trim, PAINT)
    }
  }
  b.tube([0, e + rise + th + 0.02, -hd - oz], [0, e + rise + th + 0.02, hd + oz], 0.09, 0.09, H.roof === 'turf' ? wood[3] : dark, PLAIN, 8)
  // The chimney goes up from the hearth, just inside the far gable.
  const [cz, cw, cd] = H.stack ?? [-hd + 0.52, 0.86, 0.74],
    high = e + rise + 1.05,
    from = H.stack ? high - 2.4 : e
  b.box(0, from, cz, cw, high - from, cd, stoneTone, RUBBLE, 1.5)
  b.box(0, high, cz, cw + 0.18, 0.12, cd + 0.18, stoneTone, RUBBLE, 1.5)
  for (const x of [-0.2, 0.2]) fine.lathe(x, high + 0.12, cz, [[0.14, 0], [0.12, 0.34], [0.15, 0.36], [0.15, 0.42], [0.09, 0.42], [0.08, 0.1]], hex(0x9a5238), MATTE, 10)
  const [wx, wz] = site.world(0, cz)
  H.chimney = [wx, H.top + high + 0.55, wz]
  site.box(0, from, cz, cw, high + 0.12 - from, cd, { walkable: true })
  site.box(0, ey, 0, H.w + 2 * o, e + rise + th - ey, H.d + 2 * oz, {
    ridge: { e: H.top + e, rise, hw, thickness: th },
  })
}
function balcony(b, fine, H, site, land) {
  const { hd, w, trim } = H,
    deep = 1.75,
    wide = w - 0.5,
    z = hd + deep / 2
  b.box(0, UP - 0.17, z, wide, 0.12, deep, wood[2], BOARDS, 1.4)
  for (let x = -wide / 2 + 0.3; x <= wide / 2; x += (wide - 0.6) / 4) b.box(x, UP - 0.33, z, 0.12, 0.17, deep + 0.1, wood[3], BOARDS, 1.2)
  site.floor(0, UP - 0.05, z, wide, deep + 0.4)
  site.box(0, UP - 0.35, z, wide, 0.24, deep)
  for (const x of [-wide / 2 + 0.12, wide / 2 - 0.12]) {
    const [px, pz] = site.world(x, hd + deep - 0.12),
      g = land(px, pz) - H.top - 0.3
    b.box(x, g, hd + deep - 0.12, 0.17, UP - g, 0.17, wood[2], BOARDS, 1.2)
    b.tube([x, UP - 1.0, hd + deep - 0.12], [x, UP - 0.32, hd + deep - 0.85], 0.05, 0.05, wood[2], BOARDS, 6)
    site.box(x, g, hd + deep - 0.12, 0.5, UP - g - 0.3, 0.5)
  }
  // Rail with sawn balusters.
  const y = UP - 0.05,
    rail = (x0, z0, x1, z1) => {
      const L = hypot(x1 - x0, z1 - z0),
        n = Math.round(L / 0.24),
        along = abs(x1 - x0) > abs(z1 - z0)
      b.box((x0 + x1) / 2, y + 0.94, (z0 + z1) / 2, along ? L + 0.12 : 0.13, 0.06, along ? 0.13 : L + 0.12, trim, PAINT)
      b.box((x0 + x1) / 2, y + 0.1, (z0 + z1) / 2, along ? L : 0.07, 0.06, along ? 0.07 : L, trim, PAINT)
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          x = x0 + (x1 - x0) * t,
          q = z0 + (z1 - z0) * t
        fine.box(x, y + 0.14, q, along ? 0.1 : 0.03, 0.82, along ? 0.03 : 0.1, i % 2 ? trim : H.tone, PAINT)
        fine.box(x, y + 0.45, q, along ? 0.15 : 0.032, 0.2, along ? 0.032 : 0.15, i % 2 ? trim : H.tone, PAINT)
      }
      site.box((x0 + x1) / 2, y, (z0 + z1) / 2, along ? L + 0.2 : 0.5, 1.2, along ? 0.5 : L + 0.2)
    }
  const X = wide / 2 - 0.06,
    Z = hd + deep - 0.06
  rail(-X, Z, X, Z)
  rail(-X, hd + 0.1, -X, Z)
  rail(X, hd + 0.1, X, Z)
  // Two chairs to look at the mountain from.
  for (const k of [-1, 1]) {
    const x = k * 0.95 + (H.i % 3 - 1) * 0.5
    fine.box(x, y + 0.4, hd + 0.75, 0.52, 0.05, 0.5, wood[4], BOARDS, 0.8)
    fine.box(x, y + 0.42, hd + 0.5, 0.52, 0.55, 0.05, wood[4], BOARDS, 0.8)
    for (const u of [-0.22, 0.22]) for (const v of [-0.2, 0.2]) fine.box(x + u, y, hd + 0.75 + v, 0.05, 0.4, 0.05, wood[3], BOARDS, 1)
    for (const u of [-0.25, 0.25]) fine.box(x + u, y + 0.62, hd + 0.73, 0.06, 0.04, 0.46, wood[3], BOARDS, 1)
    site.box(x, y, hd + 0.7, 0.8, 0.7, 0.75)
  }
}
function entrance(b, fine, H, site, land) {
  const { hw, m, doorZ: z, trim } = H,
    out = (o) => m * (hw + o)
  // A stone landing, then as many steps as the slope asks for.
  const deep = 1.25,
    ground = (o) => {
      const [x, q] = site.world(out(o), z)
      return land(x, q) - H.top
    }
  b.box(out(deep / 2 - 0.08), -0.75, z, deep, 0.73, 1.9, stoneTone, RUBBLE, 1.3)
  b.box(out(deep / 2 - 0.08), -0.03, z, deep + 0.06, 0.035, 1.96, hex(0x8d8a84), MATTE, 1.2)
  site.floor(out(deep / 2 - 0.2), 0, z, deep + 0.4, 1.9)
  let run = 0.4
  while (run < 9 && -ground(deep + run) > run * 0.62) run += 0.2
  const drop = max(0.05, -ground(deep + run)),
    n = max(1, Math.round(drop / 0.175)),
    far = deep - 0.1
  for (let i = 0; i < n; i++) {
    const y = -((i + 1) * drop) / (n + 0.0),
      o = far + (run * (i + 0.5)) / n
    b.box(out(o), y - 0.9, z, run / n + 0.03, 0.9, 1.7, stoneTone, RUBBLE, 1.3)
    b.box(out(o), y - 0.004, z, run / n + 0.05, 0.03, 1.74, hex(0x8d8a84), MATTE, 1.2)
  }
  const at = far + run / 2
  site.floor(out(at), -drop / 2, z, 1.75, run + 0.3, -drop / run, (m * PI) / 2)
  if (drop > 0.75)
    for (const k of [-0.86, 0.86]) {
      fine.tube([out(far), 0.95, z + k], [out(far + run), 0.95 - drop, z + k], 0.03, 0.03, dark, STEEL, 6)
      for (const t of [0, 0.5, 1]) fine.tube([out(far + run * t), -drop * t - 0.1, z + k], [out(far + run * t), 0.95 - drop * t, z + k], 0.022, 0.022, dark, STEEL, 6)
      site.box(out(at), -drop - 0.4, z + k, run, drop + 1.6, 0.3)
    }
  // Little roof on two posts, lantern, name board and a mat.
  const awning = new Site(site.solids, site.x, site.y, site.z, site.yaw + PI / 2)
  awning.box(-z, 2.36, out((deep + 0.05) / 2), 2.3, 0.59, deep + 0.15, {
    ridge: { e: H.top + 2.36, rise: 0.53, hw: 1.15, thickness: 0.06 },
  })
  for (const k of [-1, 1]) {
    b.box(out(deep - 0.2), 0, z + k * 0.88, 0.1, 2.5, 0.1, trim, PAINT)
    site.box(out(deep - 0.2), 0, z + k * 0.88, 0.45, 2.2, 0.45)
    const p = [[out(-0.05), 2.95, z], [out(-0.05), 2.42, z + k * 1.15], [out(deep + 0.1), 2.42, z + k * 1.15], [out(deep + 0.1), 2.95, z]]
    b.face(k * m > 0 ? p : [...p].reverse(), H.roof === 'tile' ? hex(0x8a4a34) : slate, SLATE, 2)
    b.face((k * m > 0 ? [...p].reverse() : [...p]).map(([x, y, q]) => [x, y - 0.06, q]), wood[1], BOARDS, 1.4)
  }
  const g = [[out(deep + 0.08), 2.4, z - 1.12], [out(deep + 0.08), 2.4, z + 1.12], [out(deep + 0.08), 2.93, z]]
  b.face(m > 0 ? [...g].reverse() : g, H.tone, BOARDS, 1.4)
  for (const k of [-1, 1]) b.tube([out(deep + 0.12), 2.42, z + k * 1.2], [out(deep + 0.12), 2.98, z], 0.06, 0.06, trim, PAINT, 4)
  fine.sign(out(deep + 0.14), 2.44, z, (m * PI) / 2, 0.26, H.sign, wood[3], 0.02)
  fine.box(out(0.09), 1.72, z + 0.78, 0.1, 0.2, 0.1, dark, PAINT)
  fine.box(out(0.09), 1.75, z + 0.78, 0.12, 0.13, 0.12, [1, 0.78, 0.42], LAMP)
  fine.box(out(0.45), 0.004, z, 0.5, 0.02, 0.8, hex(0x6a5236), CLOTH, 0.5)
  // Firewood under the eaves, further along.
  if (H.firewood)
    for (let q = 0; q < 6; q++)
      for (let j = 0; j < 8; j++) {
        const y = 0.13 + q * 0.2,
          v = z - 1.75 - j * 0.21
        if (v < -H.hd + 0.3) continue
        if (abs(v - (-H.B + 1.75)) < 0.95 && y > 0.45) continue
        fine.tube([out(-0.05), y + 0.005, v], [out(0.4), y, v], 0.1, 0.1, wood[(q * 3 + j) % 5], BOARDS, 6)
      }
}
// One door leaf, hinge at the origin, opening towards -z (into the house).
export function doorLeaf(tone, glazed) {
  const b = new Builder(),
    glass = new Builder(),
    w = glazed ? 0.98 : 1.06,
    h = glazed ? 2.02 : 2.1
  if (glazed) {
    for (const x of [0.06, w - 0.06]) b.box(x, 0, 0, 0.12, h, 0.05, white, PAINT)
    for (const [y, t] of [[0, 0.5], [h - 0.12, 0.12], [1.22, 0.04]]) b.box(w / 2, y, 0, w - 0.2, t, 0.045, white, PAINT)
    b.box(w / 2, 0.5, 0, 0.035, h - 0.6, 0.04, white, PAINT)
    for (const q of [[[0.12, 0.5, 0], [w - 0.12, 0.5, 0], [w - 0.12, h - 0.12, 0], [0.12, h - 0.12, 0]]]) glass.face(q, [1, 1, 1], CLEAR)
  } else {
    b.box(w / 2, 0, 0, w, h, 0.05, tone, BOARDS, 0.9)
    for (const s of [-1, 1]) {
      for (const [y, t] of [[0.12, 0.16], [0.98, 0.14], [h - 0.26, 0.16]]) b.box(w / 2, y, s * 0.035, w - 0.08, t, 0.025, tone, PAINT)
      for (const x of [0.1, w - 0.1]) b.box(x, 0.1, s * 0.034, 0.12, h - 0.2, 0.024, tone, PAINT)
      b.box(0.24, 0.2, s * 0.04, 0.4, 0.03, 0.02, dark, STEEL)
      b.box(0.24, h - 0.24, s * 0.04, 0.4, 0.03, 0.02, dark, STEEL)
    }
    // A small window at eye height.
    b.box(w / 2, 1.42, 0, 0.36, 0.36, 0.062, white, PAINT)
    b.box(w / 2, 1.45, 0, 0.3, 0.3, 0.07, [0.5, 0.42, 0.28], LAMP)
  }
  for (const s of [-1, 1]) {
    b.lathe(w - 0.09, 1.0, s * 0.04, [[0.03, -0.03], [0.03, 0.03]], steel, STEEL, 8)
    b.tube([w - 0.09, 1.02, s * 0.03], [w - 0.09, 1.02, s * 0.08], 0.012, 0.012, steel, STEEL, 8)
    b.tube([w - 0.09, 1.02, s * 0.08], [w - 0.22, 1.02, s * 0.08], 0.012, 0.011, steel, STEEL, 8)
  }
  return { leaf: b, glass }
}
