import { rng } from './world.js'
import { BOARDS, LOGS, SLATE, RUBBLE, PLAIN, GLASS, STEEL, hex, wood, steel, dark, stoneTone, white } from './build.js'

// What stands around the houses: farm barns, boathouses, fences, parked cars
// and wrapped hay. Everything is placed from places.json with a fixed seed.
const red = hex(0x7d271d),
  ochre = hex(0xa87a34),
  grey = hex(0x77706a),
  tin = hex(0x666b6e)

function gable(b, w, d, base, h, rise, tone, roof, over = 0.7) {
  const hw = w / 2,
    hd = d / 2,
    e = base + h
  b.box(0, base, 0, w, h, d, tone, BOARDS, 2.4)
  b.face([[-hw, e, hd], [hw, e, hd], [0, e + rise, hd]], tone, BOARDS, 2.4)
  b.face([[hw, e, -hd], [-hw, e, -hd], [0, e + rise, -hd]], tone, BOARDS, 2.4)
  const y = e - (over * rise) / hw,
    z = hd + over
  for (const s of [-1, 1]) {
    const q = [[s * (hw + over), y + 0.18, z], [s * (hw + over), y + 0.18, -z], [0, e + rise + 0.18, -z], [0, e + rise + 0.18, z]]
    b.face(s > 0 ? q : [q[1], q[0], q[3], q[2]], roof, roof === tin ? PLAIN : SLATE, 3)
    const u = q.map(([a, c, f]) => [a, c - 0.18, f])
    b.face(s > 0 ? [u[1], u[0], u[3], u[2]] : u, wood[1], BOARDS, 2)
    // White barge boards close the edge of the roof.
    for (const f of [-1, 1]) {
      const g = [[s * (hw + over), y - 0.12, f * z], [0, e + rise - 0.12, f * z], [0, e + rise + 0.2, f * z], [s * (hw + over), y + 0.2, f * z]]
      b.face(s * f > 0 ? [...g].reverse() : g, white, PLAIN)
      b.face(s * f > 0 ? g : [...g].reverse(), white, PLAIN)
    }
  }
  return e + rise
}
function footing(b, x, z, yaw, w, d, land) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  let lo = 1e9,
    hi = -1e9
  for (const u of [-0.5, 0, 0.5])
    for (const v of [-0.5, 0, 0.5]) {
      const y = land(x + u * w * c + v * d * s, z - u * w * s + v * d * c)
      lo = Math.min(lo, y)
      hi = Math.max(hi, y)
    }
  return [lo, hi]
}
export function bigBarn(b, x, y, z, yaw, seed, land, solids) {
  const r = rng(seed * 53 + 3),
    w = 9.5 + r() * 2.5,
    d = 17 + r() * 7,
    h = 4.6 + r() * 0.9,
    rise = w * 0.36
  const [lo, hi] = footing(b, x, z, yaw, w, d, land),
    top = (lo + hi) / 2 + 0.3
  const tone = r() < 0.75 ? red : ochre
  b.frame(x, top, z, yaw)
  b.box(0, lo - top - 1, 0, w - 0.2, top - lo + 2.2, d - 0.2, stoneTone, RUBBLE, 2.6)
  const peak = gable(b, w, d, 1.2, h, rise, tone, r() < 0.5 ? tin : hex(0x5d5f62), 0.55)
  for (const f of [-1, 1]) {
    // Sliding doors in a white frame, and a loft hatch above.
    const zf = f * (d / 2 + 0.05)
    b.box(0, 1.2, zf, 3.9, 3.5, 0.08, white, PLAIN)
    b.box(0, 1.2, zf + f * 0.05, 3.6, 3.35, 0.08, tone, BOARDS, 1.6)
    b.box(0, 1.2, zf + f * 0.1, 0.12, 3.35, 0.06, white, PLAIN)
    b.box(0, h + 1.3, zf, 1.4, 1.5, 0.08, white, PLAIN)
    b.box(0, h + 1.4, zf + f * 0.05, 1.15, 1.25, 0.08, tone, BOARDS, 1.4)
  }
  for (const s of [-1, 1])
    for (let i = -2; i <= 2; i++) {
      const u = (s * w) / 2,
        v = (i / 2.6) * (d / 2)
      b.box(u, 2.5, v, 0.14, 1.1, 1.3, white, PLAIN)
      const q = [[u + s * 0.08, 2.6, v + s * 0.55], [u + s * 0.08, 2.6, v - s * 0.55], [u + s * 0.08, 3.5, v - s * 0.55], [u + s * 0.08, 3.5, v + s * 0.55]]
      b.face(q, dark, GLASS)
    }
  // The earth ramp up to the threshing floor.
  const e = d / 2,
    out = e + 7.5
  const g = (u, v) => land(x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)) - top - 0.2
  const grass = [0.09, 0.105, 0.042]
  b.face([[-2, g(-2, out), out], [2, g(2, out), out], [2, 1.2, e], [-2, 1.2, e]], [0.2, 0.18, 0.15], 6, 2.4)
  b.face([[2, g(2, out), out], [3.6, g(3.6, e) - 0.2, e], [2, 1.2, e]], grass, 3, 6)
  b.face([[-3.6, g(-3.6, e) - 0.2, e], [-2, g(-2, out), out], [-2, 1.2, e]], grass, 3, 6)
  solids.push({ x, z, y: lo - 1, top: top + peak - rise * 0.45, w: w / 2 + 0.3, d: d / 2 + 0.3, cos: Math.cos(yaw), sin: Math.sin(yaw) })
}
export function boathouse(b, x, y, z, yaw, seed, land, solids) {
  const r = rng(seed * 17 + 11),
    w = 4.4 + r() * 1.2,
    d = 7 + r() * 2,
    h = 2.2 + r() * 0.4,
    rise = w * 0.42
  const [lo] = footing(b, x, z, yaw, w, d, land),
    top = Math.max(1.5, y + 0.2)
  const tone = [red, red, grey, ochre][Math.floor(r() * 4)]
  b.frame(x, top, z, yaw)
  b.box(0, lo - top - 1.2, 0, w - 0.1, top - lo + 1.3, d - 0.1, stoneTone, RUBBLE, 1.8)
  const peak = gable(b, w, d, 0.1, h, rise, tone, hex(0x5a5c5e), 0.4)
  b.box(0, 0.1, d / 2 + 0.05, 2.7, 2.15, 0.08, white, PLAIN)
  for (const s of [-1, 1]) b.box(s * 0.64, 0.1, d / 2 + 0.1, 1.24, 2.05, 0.08, tone, BOARDS, 1.3)
  // Log slip down to the water.
  const far = d / 2 + 9
  for (const s of [-0.55, 0.55]) b.tube([s, 0.12, d / 2], [s, -0.35 - top, far], 0.09, 0.09, wood[2], BOARDS, 6)
  for (let i = 0; i < 10; i++) {
    const t = (i + 0.5) / 10
    b.tube([-0.95, 0.12 - t * (0.4 + top), d / 2 + t * 9], [0.95, 0.12 - t * (0.4 + top), d / 2 + t * 9], 0.07, 0.07, wood[1], BOARDS, 6)
  }
  solids.push({ x, z, y: lo - 1, top: top + peak - rise * 0.5, w: w / 2 + 0.2, d: d / 2 + 0.2, cos: Math.cos(yaw), sin: Math.sin(yaw) })
}
// A family car, nose towards +Z, wheels at y = 0. The body is lofted through
// stations that sit on the edges of the glass, so every line stays crisp.
const along = (list, z) => {
  let i = 0
  while (i < list.length - 2 && z > list[i + 1][0]) i++
  const [z0, a] = list[Math.max(0, i - 1)],
    [z1, b] = list[i],
    [z2, c] = list[i + 1],
    [z3, d] = list[Math.min(list.length - 1, i + 2)]
  const t = Math.max(0, Math.min(1, (z - z1) / (z2 - z1))),
    h = z2 - z1,
    m = i ? ((c - a) / (z2 - z0)) * h : c - b,
    n = i < list.length - 2 ? ((d - b) / (z3 - z1)) * h : c - b
  return b + t * (m + t * (3 * (c - b) - 2 * m - n + t * (m + n - 2 * (c - b))))
}
const ROOF = [[-2.15, 0.6], [-2.1, 0.9], [-1.98, 1.1], [-1.7, 1.43], [-1.2, 1.5], [-0.3, 1.5], [0.35, 1.4], [0.7, 1.19], [1.02, 0.99], [1.5, 0.92], [1.9, 0.8], [2.1, 0.62], [2.15, 0.5]],
  BELT = [[-2.15, 0.58], [-2.0, 0.92], [-1.4, 0.96], [0, 0.93], [1.0, 0.9], [1.5, 0.85], [1.95, 0.73], [2.15, 0.48]],
  WIDE = [[-2.15, 0.68], [-2.02, 0.82], [-1.5, 0.885], [0, 0.9], [1.35, 0.885], [1.9, 0.8], [2.1, 0.66], [2.15, 0.58]],
  SILL = [[-2.15, 0.44], [-2.0, 0.3], [-1.4, 0.22], [1.4, 0.2], [1.95, 0.24], [2.15, 0.36]]
export function car(b, color) {
  const Z = [-2.15, -2.13, -2.07, -1.99, -1.9, -1.8, -1.68, -1.58, -1.4, -1.1, -0.82, -0.62, -0.53, -0.3, 0, 0.2, 0.36, 0.48, 0.62, 0.78, 0.92, 1.0, 1.08, 1.25, 1.5, 1.72, 1.88, 1.98, 2.06, 2.12, 2.15]
  const section = (z) => {
    const top = along(ROOF, z),
      belt = Math.min(along(BELT, z), top - 0.02),
      w = along(WIDE, z),
      low = along(SILL, z),
      cab = Math.max(0, Math.min(1, (top - belt - 0.08) / 0.4)),
      in_ = w * (0.94 - 0.2 * cab),
      brow = Math.max(belt + 0.012, top - 0.035 - 0.055 * cab)
    return [[0, low], [w * 0.86, low], [w * 0.955, low + 0.05], [w * 0.99, low + (belt - low) * 0.45], [w, low + (belt - low) * 0.66], [w * 0.985, belt - 0.05], [w * 0.955, belt], [w * 0.955 + (in_ - w * 0.955) * 0.93, belt + (brow - belt) * 0.92], [in_ * 0.955, brow + 0.012], [in_ * 0.86, top - 0.022 - 0.012 * cab], [in_ * 0.5, top - 0.004], [0, top]]
  }
  const S = Z.map(section),
    J = S[0].length
  const kind = (i, j) => {
    const z = (Z[i] + Z[i + 1]) / 2
    if (j < 2) return dark
    if (j === 6 && z > -1.68 && z < 0.62 && !(z < -0.53 && z > -0.62) && !(z < -1.4 && z > -1.58)) return GLASS
    if (j > 8 && ((z > 0.36 && z < 0.92) || (z > -1.99 && z < -1.68))) return GLASS
    if (z > 2.12 && j < 5) return dark
    if (z > 1.88 && z < 2.12 && j > 4 && j < 8) return white
    if (z < -1.99 && z > -2.13 && j > 4 && j < 7) return hex(0x8c1512)
    return color
  }
  const normal = (i, j, s) => {
    const p = (a, c) => {
      const q = S[Math.max(0, Math.min(S.length - 1, a))][Math.max(0, Math.min(J - 1, c))]
      return [q[0], q[1], Z[Math.max(0, Math.min(S.length - 1, a))]]
    }
    const [a, c, d, e] = [p(i + 1, j), p(i - 1, j), p(i, j + 1), p(i, j - 1)]
    const u = [a[0] - c[0], a[1] - c[1], a[2] - c[2]],
      v = [d[0] - e[0], d[1] - e[1], d[2] - e[2]]
    if (!j) return [0, -1, 0]
    if (j === J - 1) v[0] = -Math.abs(v[0] || 1), (v[1] = 0)
    const n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]],
      L = Math.hypot(...n)
    if (L < 1e-7) return [0, 1, 0]
    return [(s * n[0]) / L, n[1] / L, n[2] / L]
  }
  for (let i = 0; i < Z.length - 1; i++)
    for (let j = 0; j < J - 1; j++) {
      const k = kind(i, j),
        glass = k === GLASS,
        paint = glass ? dark : k
      for (const s of [-1, 1]) {
        const at = b.p.length / 3
        for (const [a, c] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]) {
          b.p.push(...b.world([S[a][c][0] * s, S[a][c][1], Z[a]]))
          const n = normal(a, c, s)
          b.n.push(n[0] * b.cos + n[2] * b.sin, n[1], -n[0] * b.sin + n[2] * b.cos)
          b.c.push(...paint)
          b.s.push(Z[a], S[a][c][1], glass ? GLASS : paint === dark ? PLAIN : STEEL)
        }
        if (s > 0) b.i.push(at, at + 2, at + 1, at, at + 3, at + 2)
        else b.i.push(at, at + 1, at + 2, at, at + 2, at + 3)
      }
    }
  // Bumpers close both ends.
  for (const [i, f] of [[0, -1], [Z.length - 1, 1]]) {
    const half = S[i].map(([x, y]) => [x, y, Z[i]]),
      q = [...half, ...half.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z])]
    // Start at a corner: the face reads its direction from the first point.
    q.push(...q.splice(0, 5))
    b.face(f > 0 ? q : q.reverse(), f > 0 ? dark : color, f > 0 ? PLAIN : STEEL)
  }
  const disc = (x, z, r, tone, layer, from = -9) => {
    const q = []
    for (let i = 0; i < 20; i++) q.push([x, Math.max(from, 0.32 + r * Math.sin((i / 20) * 6.2832)), z + Math.sign(x) * -r * Math.cos((i / 20) * 6.2832)])
    b.face(q, tone, layer)
  }
  const tyre = hex(0x17181a)
  for (const s of [-1, 1]) {
    for (const z of [-1.33, 1.36]) {
      disc(s * 0.893, z, 0.385, hex(0x0b0c0d), PLAIN, 0.23)
      b.tube([s * 0.68, 0.32, z], [s * 0.9, 0.32, z], 0.325, 0.325, tyre, PLAIN, 18)
      disc(s * 0.9, z, 0.325, tyre, PLAIN)
      disc(s * 0.906, z, 0.215, steel, STEEL)
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * 6.2832
        b.tube([s * 0.908, 0.32 + 0.07 * Math.sin(a + 0.63), z + 0.07 * Math.cos(a + 0.63)], [s * 0.908, 0.32 + 0.18 * Math.sin(a + 0.63), z + 0.18 * Math.cos(a + 0.63)], 0.012, 0.034, tyre, PLAIN, 4)
      }
    }
    b.box(s * 0.97, 0.95, 0.6, 0.2, 0.12, 0.1, color, STEEL)
  }
}
export const COATS = [0xd9d9d6, 0x1d2126, 0x7b8085, 0x9c1f1a, 0x27476b, 0xe8e6e0, 0x3c4a3f, 0x55595e].map(hex)

export function addYards(fresh, places, world, solids) {
  const land = (x, z) => world.height(x, z),
    r = rng(4099)
  const roads = places.roads,
    points = roads.flat(),
    houses = places.buildings.filter((b) => b[2] < -4500)
  const roadside = (x, z) => points.reduce((d, p) => Math.min(d, (p[0] - x) ** 2 + (p[1] - z) ** 2), 1e9) ** 0.5
  const size = { house: 8, barn: 5.5, lave: 13, naust: 5, church: 13 }
  const clear = (x, z, gap = 0) => houses.every(([k, a, c]) => (a - x) ** 2 + (c - z) ** 2 > (size[k] + gap) ** 2) && Math.hypot(x - places.field[0], z - places.field[1]) > 44
  const chunk = (range) => Object.assign(fresh(), { range })
  let k = chunk(1500),
    posts = 0
  // Posts and rails that follow the ground. Gaps open wherever something stands.
  function fence(line, tone, rails, tall, gate = 0.03) {
    let last = null
    for (const [x, z, ok] of line) {
      const y = land(x, z)
      if (!ok || y < 1.3 || r() < gate) {
        last = null
        continue
      }
      if (++posts % 260 === 0) k = chunk(1500)
      k.frame(0, 0, 0, 0)
      k.tube([x, y - 0.4, z], [x + (r() - 0.5) * 0.06, y + tall + 0.12, z + (r() - 0.5) * 0.06], 0.06, 0.055, tone, BOARDS, 5)
      if (last) for (const h of rails) k.tube([last[0], last[1] + h, last[2]], [x, y + h, z], 0.045, 0.045, tone, BOARDS, 4)
      last = [x, y, z]
    }
  }
  const walk = (path, step = 2.6) => {
    const out = []
    for (let i = 0; i < path.length - 1; i++) {
      const [a, c] = [path[i], path[i + 1]],
        L = Math.hypot(c[0] - a[0], c[1] - a[1]),
        n = Math.max(1, Math.round(L / step))
      for (let j = 0; j < n; j++) out.push([a[0] + ((c[0] - a[0]) * j) / n, a[1] + ((c[1] - a[1]) * j) / n])
    }
    return out
  }
  for (const road of roads)
    for (const side of [-1, 1]) {
      const line = []
      let on = true,
        run = 14
      for (let i = 1; i < road.length - 1; i++) {
        if (--run < 0) {
          on = r() < 0.62
          run = 8 + r() * 18
        }
        const dx = road[i + 1][0] - road[i - 1][0],
          dz = road[i + 1][1] - road[i - 1][1],
          L = Math.hypot(dx, dz) || 1
        line.push([road[i][0] - (dz / L) * 4.4 * side, road[i][1] + (dx / L) * 4.4 * side, on])
      }
      const dense = line.flatMap(([x, z, ok], i) => {
        const q = line[i + 1]
        return q ? [[x, z, ok], [(x + q[0]) / 2, (z + q[1]) / 2, ok && q[2]]] : []
      })
      fence(dense.map(([x, z, ok]) => [x, z, ok && clear(x, z, -1) && roadside(x, z) > 3.4]), wood[2], [0.45, 0.95], 1.0)
    }
  // Meadow boundaries from the road to the shore.
  for (const [x, z] of [[-812, -4806], [-640, -4798], [-560, -4792], [-410, -4768], [-150, -4712], [-96, -4702], [470, -4640], [560, -4610]]) {
    const path = [[x, z]]
    for (let i = 0; i < 40 && land(...path.at(-1)) > 1.6; i++) path.push([path.at(-1)[0] + 4 * Math.sin(i * 0.31 + x), path.at(-1)[1] - 6])
    fence(walk(path).map(([a, c]) => [a, c, clear(a, c, 1) && roadside(a, c) > 3.4]), wood[4], [0.4, 0.75, 1.1], 1.15, 0.015)
  }
  // Painted garden fences round some of the houses.
  let gardens = 0
  for (const [kind, x, z, yaw, seed] of houses) {
    if (kind !== 'house' || seed % 5 > 1 || gardens > 24) continue
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      a = 9.6,
      d = 11
    const at = (u, v) => [x + u * c + v * s, z - u * s + v * c]
    const others = houses.filter((q) => q[1] !== x || q[2] !== z)
    const path = walk([at(-a, -d), at(a, -d), at(a, d), at(-a, d), at(-a, -d)], 2.2)
    fence(
      path.map(([u, v]) => [u, v, roadside(u, v) > 3.6 && others.every(([k, p, q]) => Math.hypot(p - u, q - v) > size[k]) && Math.hypot(u - places.field[0], v - places.field[1]) > 44]),
      white,
      [0.3, 0.55, 0.8],
      0.85,
      0.06,
    )
    gardens++
  }
  // Cars by the road, and a row of them at the lift.
  const parked = []
  const park = (x, z, yaw) => {
    if (land(x, z) < 1.8 || parked.some((p) => Math.hypot(p[0] - x, p[1] - z) < 5)) return
    const s = Math.sin(yaw),
      c = Math.cos(yaw),
      y = (land(x + 1.3 * s, z + 1.3 * c) + land(x - 1.3 * s, z - 1.3 * c)) / 2
    solids.push({ x, z, y: y - 1, top: y + 1.4, w: 0.95, d: 2.2, cos: c, sin: s })
    parked.push([x, z, y + 0.02, yaw, Math.floor(r() * COATS.length)])
  }
  for (const road of roads)
    for (let i = 3; i < road.length - 3; i++) {
      if (r() > 0.075) continue
      const dx = road[i + 1][0] - road[i - 1][0],
        dz = road[i + 1][1] - road[i - 1][1],
        L = Math.hypot(dx, dz) || 1,
        side = r() < 0.5 ? -1 : 1,
        off = 3.3
      const x = road[i][0] - (dz / L) * off * side,
        z = road[i][1] + (dx / L) * off * side
      const near = houses.some(([kind, a, c]) => kind === 'house' && Math.hypot(a - x, c - z) < 24)
      if (near && clear(x, z, 0) && roadside(x, z) > 2.6) park(x, z, Math.atan2(dx, dz) + (r() < 0.5 ? Math.PI : 0))
    }
  const end = roads[0].slice(-14)
  end.slice(0, -2).forEach((p, i) => {
    const q = end[i + 1],
      dx = q[0] - p[0],
      dz = q[1] - p[1],
      L = Math.hypot(dx, dz) || 1
    if (r() < 0.85) park(p[0] - (dz / L) * -5.4, p[1] + (dx / L) * -5.4, Math.atan2(dx, dz) + Math.PI / 2)
  })
  // Hay in white wrap, dropped where the baler stopped.
  k = chunk(2200)
  for (const [x, z, n] of [[-650, -4860, 11], [-430, -4836, 9], [-300, -4850, 12], [-120, -4770, 10], [-170, -4830, 8], [470, -4720, 9], [520, -4690, 7], [740, -4690, 6]])
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 4),
        a = x + (i % 4) * 13 + r() * 5,
        c = z + row * 12 + r() * 4,
        turn = r() * 6.28
      if (!clear(a, c, 1) || roadside(a, c) < 6 || land(a, c) < 1.8) continue
      const y = land(a, c) + 0.6,
        u = Math.cos(turn) * 0.62,
        v = Math.sin(turn) * 0.62,
        tone = seedTone(r())
      k.frame(a, y, c, 0)
      k.tube([-u, 0, -v], [u, 0, v], 0.66, 0.66, tone, PLAIN, 18)
      for (const s of [-1, 1]) {
        k.tube([s * u, 0, s * v], [s * u * 1.08, 0, s * v * 1.08], 0.66, 0.6, tone, PLAIN, 18)
        const e = []
        for (let q = 0; q < 18; q++) {
          const t = (q / 18) * 6.2832,
            w = 0.6 * Math.cos(t)
          e.push([s * u * 1.08 - (s * v * w) / 0.62, 0.6 * Math.sin(t), s * v * 1.08 + (s * u * w) / 0.62])
        }
        k.face(e.reverse(), tone, PLAIN)
      }
    }
  return parked
}
const seedTone = (v) => (v < 0.75 ? hex(0xdfe2dc) : hex(0xb9c8b0))

// One sheep, nose towards +Z, feet at y = 0.
export function sheep(b, wool) {
  const face = wool ? hex(0x2b2624) : hex(0xcfc4b2)
  const coat = wool ? hex(0xd8d0bf) : hex(0xe4ddcd)
  const rib = [[-0.56, 0.6, 0.05], [-0.52, 0.6, 0.2], [-0.32, 0.6, 0.3], [0.05, 0.59, 0.32], [0.34, 0.62, 0.27], [0.5, 0.68, 0.17], [0.56, 0.72, 0.06]]
  for (let i = 0; i < rib.length - 1; i++) b.tube([0, rib[i][1], rib[i][0]], [0, rib[i + 1][1], rib[i + 1][0]], rib[i][2], rib[i + 1][2], coat, 4, 10, 0.8)
  b.tube([0, 0.72, 0.46], [0, 0.6, 0.72], 0.13, 0.09, coat, 4, 8, 0.8)
  b.tube([0, 0.6, 0.68], [0, 0.42, 0.88], 0.095, 0.05, face, PLAIN, 8)
  for (const s of [-1, 1]) {
    b.tube([s * 0.07, 0.62, 0.7], [s * 0.2, 0.6, 0.68], 0.035, 0.01, face, PLAIN, 5)
    for (const z of [-0.34, 0.32]) b.tube([s * 0.15, 0.42, z], [s * 0.15, 0, z], 0.045, 0.03, face, PLAIN, 6)
  }
}
