import { rng } from './world.js'
import { Builder, BOARDS, LOGS, RUBBLE, PLAIN, STEEL, PAINT, LAMP, CLOTH, CLEAR, MATTE, hex, wood, dark, stoneTone, white } from './build.js'
import { DEEP, STAIR, UP, onWall, wallOf } from './house.js'
import { Site } from './solids.js'
import * as F from './furniture.js'

// Furnishes one house: lining, stairs, fire, kitchen, beds and whatever its
// people care about. `H` is a plan from house.js. It runs in a worker while he
// walks up to the door, so nothing here may touch the page or three.js.
const { cos, sin, PI, max, min, abs, atan2, floor } = Math
const H3 = (...c) => c.map(hex)
// walls, panelling, floor, three cloths, wood
const palettes = [
  [0xe6dcc4, 0x6f8478, 0, [0x9a3a2a, 0xe0b65a, 0xe9e1cf], 4],
  [0xd8c49a, 0x8a5a3a, 2, [0x2f5140, 0xc8743a, 0xe9e1cf], 2],
  [0xcfd6d2, 0x3f5a66, 4, [0x2b4a66, 0xd9a02a, 0xf0ece0], 4],
  [0xe9d8c8, 0xa8563e, 0, [0x7a2a20, 0x5d7a6a, 0xf0e2c0], 1],
  [0xdfe0d0, 0x5d7044, 2, [0x55743a, 0xd8b04a, 0xf2efe8], 4],
  [0xe8e4da, 0x8a8f94, 4, [0x5a4a72, 0xb86a7a, 0xe9e1cf], 2],
  [0xd9b98a, 0x5a3c28, 1, [0xb03026, 0x2b4a66, 0xe9e1cf], 1],
  [0xe2e6e0, 0x7a3a34, 4, [0x35607a, 0xc8432e, 0xf0ece0], 4],
].map(([wall, panel, floorTone, cloth, tone]) => ({ wall: hex(wall), panel: hex(panel), floor: wood[floorTone].map((v, k) => Math.max(v, wood[4][k] * 0.62)), cloth: cloth.map(hex), tone: wood[tone] }))
const glow = [1, 0.8, 0.5]

export function furnish(H) {
  const b = new Builder(),
    clear = new Builder(),
    { m, A, B, e, rise, hw } = H,
    // Where furniture keeps the light off the floor.
    shades = [],
    // Things to walk round, for the main thread to put in place.
    blocks = [],
    site = new Site({ add: (o) => blocks.push(o) }, H.x, H.top, H.z, H.yaw),
    r = rng(H.seed * 13 + H.i * 7 + 5),
    look = palettes[(H.i * 3 + (H.seed % 3)) % palettes.length],
    [c1, c2, c3] = look.cloth,
    lamps = [],
    panes = []
  const put = (x, y, z, turn, draw, block) => {
    const [wx, wz] = site.world(x, z)
    b.frame(wx, H.top + y, wz, H.yaw + turn)
    const back = draw(b)
    b.frame(H.x, H.top, H.z, H.yaw)
    if (block) {
      shades.push({ x, y, z, w: block[0] / 2 - 0.06, d: block[2] / 2 - 0.06, c: cos(turn), s: sin(turn), dark: block[1] > 0.6 ? 0.62 : 0.7 })
      const [w, h, d] = block,
        across = abs(sin(turn)) > 0.7
      site.box(x, y, z, (across ? d : w) + 0.36, h, (across ? w : d) + 0.36)
    }
    return back
  }
  const lamp = (x, y, z, w, tint = [1, 0.7, 0.4]) => {
    const [wx, wz] = site.world(x, z)
    lamps.push({ at: [wx, H.top + y, wz], w, tint })
  }
  b.frame(H.x, H.top, H.z, H.yaw)
  clear.frame(H.x, H.top, H.z, H.yaw)

  // --- Lining. Large faces are cut so that corners can be a little darker.
  const patch = (q, nu, nv, color, layer, scale, dim) => {
    const [p0, p1, p2, p3] = q,
      at = (u, v) => p0.map((_, k) => (p0[k] * (1 - u) + p1[k] * u) * (1 - v) + (p3[k] * (1 - u) + p2[k] * u) * v)
    const us = typeof nu === 'number' ? Array.from({ length: nu + 1 }, (_, i) => i / nu) : nu,
      vs = typeof nv === 'number' ? Array.from({ length: nv + 1 }, (_, i) => i / nv) : nv
    const L = Math.hypot(...p1.map((v, k) => v - p0[k])),
      M = Math.hypot(...p3.map((v, k) => v - p0[k]))
    for (let j = 0; j < vs.length - 1; j++)
      for (let i = 0; i < us.length - 1; i++) {
        const cs = [[us[i], vs[j]], [us[i + 1], vs[j]], [us[i + 1], vs[j + 1]], [us[i], vs[j + 1]]]
        const from = b.c.length,
          s = b.s.length
        b.face(cs.map(([u, v]) => at(u, v)), color, layer, scale)
        cs.forEach(([u, v], k) => {
          const d = dim(u * L, v * M, L, M)
          for (let c = 0; c < 3; c++) b.c[from + k * 3 + c] = color[c] * d
          // One run of texture over the whole face.
          b.s[s + k * 3] = (u * L) / scale
          b.s[s + k * 3 + 1] = (v * M) / scale
        })
      }
  }
  const corner = (d, k = 0.55) => 1 - k * (1 - min(1, d / 0.6)) ** 2
  const everyWay = (u, v, L, M) => corner(u) * corner(L - u) * corner(v) * corner(M - v)
  const cuts = (L) => [0, min(0.3, L * 0.3) / L, min(0.6, L * 0.45) / L, 1 - min(0.6, L * 0.45) / L, 1 - min(0.3, L * 0.3) / L, 1]
  const holes = [...H.windows, ...H.doors]
  const pale = look.tone.map((v, k) => Math.max(v, wood[4][k] * 0.75)),
    wallTone = H.i % 3 === 1 ? [pale, BOARDS, 1.8] : H.i % 5 === 2 ? [wood[4], LOGS, 1.9] : [look.wall, MATTE, 1.5]
  const line = (name, y0, y1, tone) => {
    const W = wallOf(H, name),
      half = W.axis === 'x' ? B : A,
      mine = holes.filter((h) => h.wall === name && h.y + h.h > y0 && h.y < y1)
    const us = [...new Set([-half, -half + 0.3, -half + 0.65, half - 0.65, half - 0.3, half, ...mine.flatMap((h) => [h.u - h.w / 2, h.u + h.w / 2])])].sort((p, q) => p - q),
      ys = [...new Set([y0, y0 + 0.3, y1 - 0.35, y1, ...mine.flatMap((h) => [h.y, h.y + h.h])])].filter((y) => y >= y0 && y <= y1).sort((p, q) => p - q)
    for (let i = 0; i < us.length - 1; i++)
      for (let j = 0; j < ys.length - 1; j++) {
        const u = (us[i] + us[i + 1]) / 2,
          y = (ys[j] + ys[j + 1]) / 2
        if (mine.some((h) => abs(u - h.u) < h.w / 2 && y > h.y && y < h.y + h.h)) continue
        const from = b.c.length,
          s = b.s.length,
          q = onWall(W, us[i], us[i + 1], ys[j], ys[j + 1], -DEEP, false)
        b.face(q, ...tone)
        q.forEach((p, k) => {
          const a = W.axis === 'x' ? p[2] : p[0],
            d = corner(half - abs(a)) * corner(p[1] - y0) * (y0 < 1 || W.axis === 'x' ? corner(y1 - p[1], 0.4) : 1)
          for (let c = 0; c < 3; c++) b.c[from + k * 3 + c] = tone[0][c] * d
          b.s[s + k * 3] = a / tone[2]
          b.s[s + k * 3 + 1] = p[1] / tone[2]
        })
      }
    // Skirting, and a rail above the panelling downstairs.
    const strip = (y, h, o, color) => {
      const gaps = mine.filter((g) => g.y < y + h && g.y + g.h > y).sort((p, q) => p.u - q.u)
      let a = -half
      for (const g of [...gaps, null]) {
        const c = g ? g.u - g.w / 2 - 0.05 : half
        if (c - a > 0.05) {
          const mid = (a + c) / 2,
            k = W.s * (W.half - DEEP - o / 2)
          if (W.axis === 'x') b.box(k, y, mid, o, h, c - a, color, PAINT)
          else b.box(mid, y, k, c - a, h, o, color, PAINT)
        }
        if (g) a = g.u + g.w / 2 + 0.05
      }
    }
    strip(y0, 0.12, 0.025, look.panel)
    for (const h of mine) {
      // Inner casing and the sill board.
      const k = W.s * (W.half - DEEP - 0.012),
        bar = (u, y, w, t) => (W.axis === 'x' ? b.box(k, y, u, 0.03, t, w, white, PAINT) : b.box(u, y, k, w, t, 0.03, white, PAINT))
      for (const s of [-1, 1]) bar(h.u + s * (h.w / 2 + 0.04), h.y, 0.08, h.h)
      bar(h.u, h.y + h.h, h.w + 0.16, 0.08)
      if (h.front || h.glazed) continue
      const o = W.s * (W.half - DEEP - 0.07)
      if (W.axis === 'x') b.box(o, h.y - 0.04, h.u, 0.26, 0.04, h.w + 0.2, white, PAINT)
      else b.box(h.u, h.y - 0.04, o, h.w + 0.2, 0.04, 0.26, white, PAINT)
      clear.face(onWall(W, h.u - h.w / 2, h.u + h.w / 2, h.y, h.y + h.h, -0.1), [1, 1, 1], CLEAR)
    }
    for (const h of mine) if (!h.front) {
      const [px, pz] = W.axis === 'x' ? site.world(W.s * W.half, h.u) : site.world(h.u, W.s * W.half),
        [nx, nz] = W.axis === 'x' ? [-W.s, 0] : [0, -W.s]
      panes.push({ at: [px, H.top + h.y + h.h / 2, pz], face: [nx * H.cos + nz * H.sin, 0, -nx * H.sin + nz * H.cos], area: h.w * h.h * (h.glazed ? 0.8 : 1), low: h.y < UP - 0.2 })
    }
  }
  const ceil = UP - 0.24
  // The floor normally hides the 24 cm between the ceiling and the next
  // storey. Beside the open stairs the wall lining has to span it.
  const stairWall = m > 0 ? 'nx' : 'px'
  for (const name of ['px', 'nx', 'pz', 'nz']) line(name, 0, name === stairWall ? UP : ceil, wallTone)
  for (const name of ['px', 'nx']) line(name, UP, e + rise * (1 - A / hw) - 0.02, [pale, BOARDS, 1.8])
  for (const name of ['pz', 'nz']) line(name, UP, e, [look.wall, MATTE, 1.5])
  // Gables, sloping ceiling, rafters and ridge.
  for (const s of [-1, 1]) {
    const k = s * B,
      top = (x) => e + rise * (1 - abs(x) / hw),
      g = [[-A, e, k], [-A, top(A), k], [0, top(0), k], [A, top(A), k], [A, e, k]]
    b.face(s > 0 ? g : [...g].reverse(), look.wall, MATTE, 1.5)
    const q = [[s * A, top(A) - 0.02, -B], [s * A, top(A) - 0.02, B], [0, top(0) - 0.02, B], [0, top(0) - 0.02, -B]]
    patch(s > 0 ? q : [q[1], q[0], q[3], q[2]], cuts(2 * B), [0, 0.12, 0.5, 1], wood[4], BOARDS, 1.6, (u, v, L, M) => corner(u) * corner(L - u) * corner(v) * (0.8 + 0.2 * min(1, (M - v) / 0.8)))
    for (let z = -B + 0.45; z < B; z += 1.05) {
      const p = [[s * A, top(A) - 0.03, z], [0, top(0) - 0.03, z]]
      b.tube(p[0], p[1], 0.055, 0.055, look.tone, BOARDS, 4)
      if (s > 0 && top(1.15) > UP + 2.35) b.box(0, top(1.15) - 0.09, z, 2.35, 0.11, 0.08, look.tone, BOARDS, 1.4)
    }
  }
  b.box(0, e + rise - 0.2, 0, 0.14, 0.16, 2 * B, look.tone, BOARDS, 1.6)

  // --- Floors, with the stair well cut out of the upper one.
  const well = [0.3, STAIR.to],
    sx = -m * (A - STAIR.wide / 2),
    edge = -m * (A - STAIR.wide)
  const plank = (x0, x1, z0, z1, y, up, color, dim, size = 0.8) => {
    const q = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]]
    patch(up ? q : [q[3], q[2], q[1], q[0]], max(2, Math.round((x1 - x0) / size)), max(2, Math.round(abs(z1 - z0) / size)), color, BOARDS, 1.5, dim)
  }
  const [xa, xb] = m > 0 ? [edge, A] : [-A, edge],
    [xc, xd] = m > 0 ? [-A, edge] : [edge, A]
  plank(xa, xb, -B, B, ceil, false, wood[4], () => 0.92)
  for (const [z0, z1] of [[-B, well[0]], [well[1], B]]) plank(xc, xd, z0, z1, ceil, false, wood[4], () => 0.92)
  // Walked on, so they come last: darker in corners and round whatever stands
  // on them.
  const floors = () => {
    const inRoom = (x0, z0, y) => {
      const near = shades.filter((o) => abs(o.y - y) < 0.6)
      return (u, v) => {
        const x = x0 + u,
          z = z0 - v
        let k = corner(A - abs(x)) * corner(B - abs(z))
        for (const o of near) {
          const dx = x - o.x,
            dz = z - o.z,
            a = max(0, abs(dx * o.c - dz * o.s) - o.w),
            c = max(0, abs(dx * o.s + dz * o.c) - o.d)
          k *= 1 - o.dark * (1 - min(1, Math.hypot(a, c) / 0.42)) ** 2
        }
        return k
      }
    }
    plank(-A, A, -B, B, 0.004, true, look.floor, inRoom(-A, B, 0), 0.24)
    plank(xa, xb, -B, B, UP, true, look.tone, inRoom(xa, B, UP), 0.24)
    for (const [z0, z1] of [[-B, well[0]], [well[1], B]]) plank(xc, xd, z0, z1, UP, true, look.tone, inRoom(xc, z1, UP), 0.24)
  }
  for (const [p, q] of [[[edge, well[0]], [edge, well[1]]], [[xc, well[0]], [xd, well[0]]], [[xc, well[1]], [xd, well[1]]]]) {
    const f = [[p[0], ceil, p[1]], [q[0], ceil, q[1]], [q[0], UP, q[1]], [p[0], UP, p[1]]]
    b.face(f, look.tone, BOARDS, 1.4)
    b.face([...f].reverse(), look.tone, BOARDS, 1.4)
  }
  for (let z = -B + 0.75; z < B - 0.3; z += 1.1) {
    const inWell = z > well[0] - 0.1 && z < well[1] + 0.1,
      w = inWell ? 2 * A - STAIR.wide : 2 * A
    b.box(inWell ? (m * STAIR.wide) / 2 : 0, ceil - 0.15, z, w, 0.15, 0.13, look.tone, BOARDS, 1.5)
  }
  // The flight: treads, strings, posts and a handrail that goes on upstairs.
  const run = STAIR.to - STAIR.from,
    n = 14
  for (let i = 0; i < n; i++) {
    const y = ((i + 1) * UP) / n,
      z = STAIR.from + ((i + 0.5) * run) / n
    b.box(sx, y - 0.04, z, STAIR.wide - 0.04, 0.04, run / n + 0.03, look.floor, BOARDS, 1.1)
    b.box(sx, y - UP / n, z + run / n / 2 - 0.01, STAIR.wide - 0.06, UP / n - 0.03, 0.015, white, PAINT)
    b.box(sx, y + 0.001, z, 0.62, 0.008, run / n, c1, CLOTH, 0.5)
  }
  const inner = edge + m * 0.02
  for (const x of [inner, -m * (A - 0.02)]) {
    const q = (z, o) => [x, ((z - STAIR.from) / run) * UP + o, z]
    const f = [q(STAIR.from, -0.24), q(STAIR.to, -0.24), q(STAIR.to, 0.06), q(STAIR.from, 0.06)]
    b.face(f, white, PAINT)
    b.face([...f].reverse(), white, PAINT)
  }
  const post = (x, y, z, h) => {
    b.box(x, y, z, 0.09, h, 0.09, look.tone, BOARDS, 1)
    b.ball(x, y + h + 0.05, z, 0.06, 0.06, 0.06, look.tone, BOARDS, 10)
  }
  post(inner, 0, STAIR.from - 0.05, 1.05)
  post(inner, UP, STAIR.to - 0.05, 1.0)
  post(inner, UP, well[0], 1.0)
  post(-m * (A - 0.05), UP, well[0], 1.0)
  b.tube([inner, 1.0, STAIR.from], [inner, UP + 0.72, STAIR.to - 0.4], 0.028, 0.028, look.tone, BOARDS, 8)
  for (let i = 0; i < 12; i++) {
    const z = STAIR.from + 0.12 + (i * (run - 0.6)) / 12,
      y = ((z - STAIR.from) / run) * UP
    b.tube([inner, y, z], [inner, y + 0.98, z], 0.014, 0.014, white, PAINT, 6)
  }
  b.box(inner, UP + 0.93, (well[0] + well[1]) / 2, 0.06, 0.05, well[1] - well[0], look.tone, BOARDS, 1.2)
  b.box(sx, UP + 0.93, well[0], STAIR.wide, 0.05, 0.06, look.tone, BOARDS, 1.2)
  for (let z = well[0] + 0.15; z < well[1]; z += 0.15) b.tube([inner, UP, z], [inner, UP + 0.94, z], 0.014, 0.014, white, PAINT, 6)
  for (let x = 0.12; x < STAIR.wide; x += 0.15) b.tube([edge - m * x, UP, well[0]], [edge - m * x, UP + 0.94, well[0]], 0.014, 0.014, white, PAINT, 6)

  // --- The hearth and the seats round it.
  const hearth = -B + 0.29
  put(0, 0, hearth, 0, (q) => F.fireplace(q, ceil, H.seed, look.tone), [1.9, 1.3, 0.8])
  lamp(0, 0.55, hearth + 0.62, 6.5, [1, 0.5, 0.18])
  // The breast goes on through the bedroom.
  b.box(0, UP, -B + 0.36, 0.92, e + rise - UP, 0.72, stoneTone, RUBBLE, 1.5)
  site.box(0, UP, -B + 0.36, 1.25, 3, 1.0)
  put(0, 1.36, hearth + 0.02, 0, (q) => {
    F.candle(q, -0.78, 0, 0.2, 0.16)
    F.candle(q, -0.64, 0, 0.24, 0.1)
    F.clockFace(q, 0.62, 0.16, 0.16, 0.11, H.seed)
    q.box(0.62, 0, 0.12, 0.3, 0.05, 0.14, look.tone, BOARDS, 0.8)
    for (let i = 0; i < 3; i++) F.jar(q, -0.2 + i * 0.15, 0, 0.24, [c1, c2, look.panel][i], 0.1 + 0.03 * i)
  })
  put(0, 0, hearth + 0.17, 0, (q) => F.frame(q, 0, 1.62, 0, 0.72, 0.5, H.seed + 1))
  const seat = -B + 3.05
  put(0, 0, -B + 1.95, 0, (q) => F.rug(q, 2.7, 1.9, [c1, c2, c3], H.seed + 2))
  put(0, 0, seat, PI, (q) => F.sofa(q, 1.95, H.i % 2 ? c1 : look.panel, [c2, c3, c1]), [1.9, 0.85, 0.8])
  const facing = (x, z) => atan2(-x, -B + 1.0 - z)
  const [ax, az] = [-m * 1.78, -B + 1.75]
  put(ax, 0, az, facing(ax, az), (q) => (H.i % 3 === 0 ? F.rocker(q, look.tone, c2) : F.armchair(q, c2, c3)), [0.7, 0.8, 0.7])
  put(0, 0, -B + 1.98, 0, (q) => {
    q.lathe(0, 0, 0, [[0.03, 0], [0.03, 0.36], [0.4, 0.38], [0.41, 0.42], [0, 0.421]], look.tone, BOARDS, 22)
    for (let i = 0; i < 3; i++) q.tube([0, 0.2, 0], [0.26 * cos(i * 2.09), 0, 0.26 * sin(i * 2.09)], 0.02, 0.018, look.tone, BOARDS, 6)
    F.mug(q, -0.16, 0.42, 0.1, c1)
    F.mug(q, 0.2, 0.42, 0.16, c2)
    F.candle(q, 0.05, 0.42, -0.12, 0.08)
    q.box(0.17, 0.42, -0.06, 0.16, 0.03, 0.22, c1, MATTE)
    q.box(0.16, 0.45, -0.05, 0.15, 0.025, 0.2, look.panel, MATTE)
  }, [0.5, 0.42, 0.5])
  put(m * 1.42, 0, seat - 0.15, 0, (q) => F.lampStand(q, glow), [0.1, 1.5, 0.1])
  lamp(m * 1.42, 1.5, seat - 0.15, 3.4)
  put(m * 1.38, 0, hearth + 0.35, 0, (q) => F.basket(q, 0.24, 0.3, (w) => F.logs(w, 8, H.seed)), [0.3, 0.4, 0.3])
  if (r() < 0.75) {
    const curled = r() < 0.5
    put(curled ? 0.72 : 0.5, curled ? 0.012 : 0.5, curled ? -B + 1.55 : seat, r() * 6, (q) => F.cat(q, H3(0x3a3632, 0xc48a4a, 0xd8d2c4, 0x7a6a58)[H.seed % 4], H.seed))
  }

  // --- What they live for: a big piece by the stairs, more on the wall there.
  const main = F.passions[H.theme],
    side = F.passions[H.side]
  const inward = (m * PI) / 2 // from the stair wall into the room
  const [mw, md] = main.size
  put(-m * (A - md / 2 - 0.04), 0, max(-1.4 - mw / 2, -B + 0.08 + mw / 2), inward, (q) => main.piece(q, H.seed), [mw, 1.0, md])
  // Keep the deep shelf off the stair flight and between the window and the first tread.
  const shelf = H.theme === 'plants'
  put(-m * (A - 0.005), shelf ? 1.61 : 1.52, shelf ? max(-1.23, -B + 3.16) : 0.78, inward, (q) => main.wall?.(q, H.seed))

  // --- Kitchen along the balcony side, table in the middle, coats by the door.
  const kw = min(4.5, 2 * A - STAIR.wide - 0.5),
    kx = m * (A - kw / 2 - 0.02)
  const paintwork = [look.panel, hex(0xe6e2d8), hex(0x2f5140), hex(0x3f5a66), hex(0xb8a888)][H.i % 5]
  put(kx, 0, B - 0.31, PI, (q) => F.kitchen(q, kw, paintwork, look.tone, H.seed), [kw, 0.95, 0.6])
  put(m * A * 0.31, 1.5, B - 0.004, PI, (q) => F.wallShelf(q, 0.95, look.tone, H.seed + 4))
  const tx = m * min(1.45, A - 2.2),
    tz = (B - 0.55) / 2 + 0.12,
    round = H.i % 2 === 1
  put(tx, 0, tz, 0, (q) => {
    F.table(q, round ? 1.25 : 1.6, round ? 1.25 : 0.85, look.tone, round)
    q.box(0, 0.746, 0, round ? 0.5 : 1.0, 0.004, round ? 0.5 : 0.36, c1, CLOTH, 0.5)
    // Fruit, bread, plates and something in a vase.
    q.lathe(0, 0.75, 0, [[0.06, 0], [0.15, 0.05], [0.17, 0.09], [0.15, 0.09], [0, 0.03]], wood[3], BOARDS, 16)
    for (let i = 0; i < 6; i++) q.ball(0.07 * cos(i * 1.2), 0.82 + 0.02 * (i % 2), 0.07 * sin(i * 1.2), 0.036, 0.034, 0.036, H3(0xb8232a, 0x8aa03a, 0xd8932a)[i % 3], PAINT, 9)
    for (const s of [-1, 1]) {
      F.plate(q, s * (round ? 0.38 : 0.5), 0.746, 0.22, white)
      F.plate(q, s * (round ? 0.3 : 0.42), 0.746, -0.24, white)
      F.mug(q, s * (round ? 0.22 : 0.3), 0.746, 0.3, c2)
    }
    F.candle(q, 0.24, 0.75, 0, 0.14)
    F.pot(q, -0.27, 0.746, 0.0, H.seed * 4 + 3, 0.6)
  }, [round ? 1.1 : 1.5, 0.75, round ? 1.1 : 0.75])
  for (const [x, z, t] of round ? [[0, -0.82, 0], [0, 0.82, PI], [m * 0.84, 0, -m * PI / 2]] : [[-0.42, -0.62, 0], [0.42, -0.62, 0], [-0.42, 0.62, PI], [0.42, 0.62, PI]]) put(tx + x, 0, tz + z, t + (r() - 0.5) * 0.3, (q) => F.chair(q, look.tone, c2), [0.3, 0.5, 0.3])
  put(tx, 0, tz, 0, (q) => F.pendant(q, 0, ceil, 0, 0.62, glow))
  lamp(tx, ceil - 0.95, tz, 3.6)
  put(m * (A - 0.005), 0, 0.42, -m * PI / 2, (q) => F.coats(q, 4, H.seed))
  site.box(m * (A - 0.15), 0, 0.42, 0.6, 1.9, 1.1)
  put(m * (A - 0.62), 0.004, H.doorZ, m * PI / 2, (q) => q.box(0, 0, 0, 0.9, 0.014, 0.6, c1, CLOTH, 0.5))

  // --- Upstairs.
  const bx = m * (A * 0.5 + 0.12)
  put(bx, UP, -B + 1.1, 0, (q) => F.bed(q, 1.45, look.tone, [c1, c2, c3, look.panel], H.seed + 9), [1.4, 0.55, 2.0])
  put(bx - m * 1.02, UP, -B + 0.26, 0, (q) => {
    F.nightstand(q, look.tone, H.seed)
    F.lampTable(q, 0, 0.52, 0, glow, c2)
  }, [0.4, 0.5, 0.3])
  lamp(bx - m * 1.02, UP + 0.85, -B + 0.4, 2.4)
  const nook = -m * (A * 0.56)
  if (H.theme === 'family' || H.i % 4 === 3) {
    // Two bunks for the children.
    for (const y of [0, 1.02]) put(nook, UP + y, -B + 1.05, 0, (q) => F.bed(q, 0.86, look.tone, y ? [c2, c1, c3] : [c3, look.panel, c2], H.seed + 21 + y))
    site.box(nook, UP, -B + 1.05, 1.2, 1.9, 2.3)
    put(nook + 0.1, UP + 0.6, -B + 0.62, 0.4, (q) => F.bear(q))
    put(nook + m * 1.0, UP, -B + 0.6, 0.6, (q) => F.bear(q, hex(0x6a4a34), 1.7))
  } else {
    // A corner to read in.
    put(nook, UP, -B + 0.8, m * 0.6, (q) => F.armchair(q, look.panel, c1), [0.8, 0.8, 0.8])
    put(nook + m * 0.72, UP, -B + 0.42, 0, (q) => F.stool(q, look.tone, 0.5))
    put(nook + m * 0.72, UP + 0.55, -B + 0.42, 0, (q) => F.mug(q, 0, 0, 0, c2))
    put(-m * (A - 0.17), UP, -B + 2.0, inward, (q) => F.shelf(q, 1.0, 1.35, 4, look.tone, (w, i, y, l, s) => F.books(w, l, y, 0, s, 0.25, 0.17), H.seed + 40), [1.0, 1.35, 0.3])
  }
  put(0, UP + 0.004, -B + 2.35, 0, (q) => F.rug(q, 2.2, 1.3, [c2, c1, c3], H.seed + 11))
  put(m * (A - 0.29), UP, -0.2, -m * PI / 2, (q) => F.wardrobe(q, look.tone, look.panel), [1.3, 1.7, 0.55])
  const dx = m * A * 0.58
  put(dx, UP, B - 0.33, PI, (q) => {
    F.desk(q, look.tone, H.seed)
    F.lampTable(q, -0.46, 0.746, -0.1, glow, look.panel)
  }, [1.25, 0.75, 0.6])
  lamp(dx + 0.46, UP + 1.1, B - 0.3, 2.2)
  put(dx, UP, B - 0.98, 0.2, (q) => F.chair(q, look.tone, c1), [0.35, 0.5, 0.35])
  const [sw, sd] = side.size
  put(m * (A - sd / 2 - 0.05), UP, 1.62, -m * PI / 2, (q) => side.piece(q, H.seed + 60), [sw, 1.0, sd])
  // Two more on the chimney breast, and a chest at the foot of the bed.
  put(0, UP + 1.25, -B + 0.725, 0, (q) => F.frame(q, 0, 0, 0, 0.5, 0.62, H.seed + 70))
  put(bx, UP, -B + 2.5, 0, (q) => F.chest(q, look.panel), [0.95, 0.5, 0.45])
  if (e + rise > UP + 3) {
    put(0.0, 0, 0.4, 0, (q) => F.pendant(q, 0, e + rise - 0.2, 0, max(0.2, e + rise - 0.2 - UP - 2.35), glow))
    lamp(0, UP + 2.1, 0.4, 3)
  }

  // Something to do in the middle of the loft, and more of theirs on the wall.
  put(m * 0.35, UP + 0.004, 0.55, 0, (q) => F.rug(q, 2.0, 2.0, [c3, c1, c2], H.seed * 4 + 100))
  put(m * 0.35, UP, 0.55, H.seed % 6, (q) => F.nooks[H.i % F.nooks.length](q, look.cloth, H.seed, e + rise * (1 - 0.35 / hw) - UP), [0.8, 0.5, 0.8])
  put(-m * (A - 0.005), UP + 0.95, 0.05, inward, (q) => side.wall?.(q, H.seed + 61))

  // --- Curtains, plants on the sills, pictures where there is room.
  for (const h of H.windows) {
    const W = wallOf(H, h.wall),
      turn = W.axis === 'x' ? (W.s > 0 ? -PI / 2 : PI / 2) : W.s > 0 ? PI : 0,
      k = W.s * (W.half - DEEP)
    const x = W.axis === 'x' ? k : h.u,
      z = W.axis === 'x' ? h.u : k,
      overSink = h.wall === 'pz' && h.y < UP
    put(x, h.y, z, turn, (q) => {
      if (!overSink) F.curtains(q, h.w, h.h, [c1, c2, c3, look.panel][(H.i + (h.y > UP ? 1 : 0)) % 4])
      if (r() < 0.6 || overSink) F.pot(q, (r() - 0.5) * 0.5, 0, 0.02, (H.seed + h.u * 97) | 0, 0.62)
      if (r() < 0.25) F.candle(q, 0.3 * (r() < 0.5 ? 1 : -1), 0, 0.03, 0.08)
    })
  }
  const spare = [
    [m * (A - 0.004), 1.35, -B + 2.72, -m * PI / 2],
    [m * (A - 0.004), 1.45, 1.22, -m * PI / 2],
    [-m * A * 0.3, UP + 1.0, B - 0.004, PI],
  ]
  spare.forEach(([x, y, z, t], i) => put(x, y, z, t, (q) => F.frame(q, 0, 0, 0, 0.3 + 0.12 * r(), 0.3 + 0.12 * r(), H.seed + 80 + i)))
  if (H.side === 'plants' || r() < 0.5) put(-m * (A - 1.35), 0, B - 0.45, 0, (q) => F.pot(q, 0, 0, 0, H.seed + 90, 1.8), [0.3, 0.6, 0.3])
  shades.push({ x: sx, y: 0, z: 1.8, w: 0.4, d: 1.3, c: 1, s: 0, dark: 0.55 })
  floors()
  // The biggest windows give the daylight, up to four on each floor.
  const pick = (low) => panes.filter((p) => p.low === low).sort((p, q) => q.area - p.area).slice(0, 4)
  return { solid: b.arrays(), clear: clear.arrays(), blocks, lamps, panes: [...pick(true), ...pick(false)], fire: site.world(0, hearth + 0.02) }
}
