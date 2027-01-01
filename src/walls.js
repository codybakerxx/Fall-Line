import * as T from 'three'
import { highland, smooth } from './world.js'

// The survey has a height every five metres, so a cliff in it is a smooth
// sheet. Around the camera this hangs real rock on every steep face: beds that
// step in and out, joints, blocks and ledges. The shape is one function of the
// place, so patches agree wherever they meet, a wall is the same each time he
// comes back, and he can touch it.
const { floor, abs, hypot, imul, min, max, sqrt } = Math

function hash(i, j, k) {
  let h = imul(i, 374761393) ^ imul(j, 668265263) ^ imul(k, 1274126177)
  h = imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function noise(x, y, z) {
  const i = floor(x),
    j = floor(y),
    k = floor(z)
  let u = x - i,
    v = y - j,
    w = z - k
  u = u * u * (3 - 2 * u)
  v = v * v * (3 - 2 * v)
  w = w * w * (3 - 2 * w)
  const a = hash(i, j, k),
    b = hash(i + 1, j, k),
    c = hash(i, j + 1, k),
    d = hash(i + 1, j + 1, k),
    e = hash(i, j, k + 1),
    f = hash(i + 1, j, k + 1),
    g = hash(i, j + 1, k + 1),
    h = hash(i + 1, j + 1, k + 1)
  const p = a + (b - a) * u,
    q = c + (d - c) * u,
    r = e + (f - e) * u,
    s = g + (h - g) * u
  const m = p + (q - p) * v,
    n = r + (s - r) * v
  return m + (n - m) * w
}
// One size of block: beds of uneven thickness, cut by two sets of joints that
// shift from bed to bed. Each block stands proud by its own amount, leans its
// own way and is rounded off towards the cracks around it.
function blocks(u, bed, w, thick, wide, seed) {
  const l = bed / thick,
    j = floor(l),
    // Every bed boundary sits a little off the regular spacing.
    lift = (hash(j, seed, 7) - 0.5) * 0.7,
    top = (hash(j + 1, seed, 7) - 0.5) * 0.7
  let f = l - j,
    row = j
  if (f < lift) {
    row = j - 1
    const under = (hash(j - 1, seed, 7) - 0.5) * 0.7
    f = (f + 1 - under) / (1 + lift - under)
  } else if (f > 1 + top) {
    row = j + 1
    const over = (hash(j + 2, seed, 7) - 0.5) * 0.7
    f = (f - 1 - top) / (1 + over - top)
  } else f = (f - lift) / (1 + top - lift)
  const long = wide * (0.7 + 0.8 * hash(row, seed, 3)),
    a = u / long + hash(row, seed, 11) * 9,
    b = w / long + hash(row, seed, 13) * 9,
    ia = floor(a),
    ib = floor(b),
    fa = a - ia - 0.5,
    fb = b - ib - 0.5,
    id = imul(ia, 73) + imul(ib, 179)
  const out = hash(id, row, seed),
    ta = hash(id, row, seed + 1) - 0.5,
    tb = hash(id, row, seed + 2) - 0.5,
    tl = hash(id, row, seed + 3) - 0.35
  const edge = min(0.5 - abs(fa), 0.5 - abs(fb), (min(f, 1 - f) * thick) / long)
  return out + 0.55 * (ta * fa + tb * fb) * 2 + 0.38 * tl * (f - 0.5) - 0.42 * (1 - smooth(0, 0.075, edge))
}
// How far the rock stands out from the survey at a point on a wall, in metres.
// A wide net (`coarse` 1 or 2) leaves out the blocks that slip through it and
// takes their mean instead.
const MEAN = 0.36
export function relief(x, y, z, coarse = 0) {
  const slow = noise(x / 34, y / 26, z / 34),
    a = noise(x / 7 + 3.1, y / 6, z / 7),
    b = noise(x / 2.3, y / 1.7 + 8.2, z / 2.3)
  const u = 0.83 * x + 0.56 * z + 1.5 * a + 0.24 * b,
    w = -0.56 * x + 0.83 * z + 1.3 * noise(x / 6 + 9, y / 7, z / 6) - 0.2 * b,
    bed = y + 0.34 * x + 0.15 * z + 2.6 * (a - 0.5) + 0.32 * (b - 0.5)
  // Some faces are clean slabs, some are shattered.
  const broken = smooth(0.28, 0.66, slow)
  const big = blocks(u, bed, w, 4.6, 6.2, 1),
    mid = coarse > 1 ? MEAN : blocks(u, bed, w, 1.75, 2.5, 5),
    small = coarse ? MEAN : blocks(u, bed, w, 0.62, 0.95, 9)
  return max(
    0.02,
    0.3 +
      1.2 * big * (0.5 + 0.5 * broken) +
      0.5 * mid * (0.35 + 0.65 * broken) +
      0.15 * small * (0.4 + 0.6 * broken) +
      1.1 * (slow - 0.4) +
      0.12 * (b - 0.5),
  )
}
// Only what is too steep to stand on becomes a wall.
const STEEP = [1.12, 1.75]
export const steepness = (s) => smooth(STEEP[0], STEEP[1], s)
// The Fourteeners shed scree: what lies at this angle there is still loose.
// Not on the granite: that is bare at any angle (rocksAt in src/ground.js).
const granite = (x, z) => {
  const t = max(0, min(1, ((x - 860) * 430 + (z - 2520) * 1200) / (430 * 430 + 1200 * 1200)))
  return max(1 - smooth(480, 700, hypot(x + 960, z - 3930)), 1 - smooth(360, 560, hypot(x - 860 - 430 * t, z - 2520 - 1200 * t)))
}
const loose = (x, z) => 0.32 * smooth(0.3, 0.7, highland(x, z)) * (1 - 1.2 * granite(x, z))
// On the two shoulders beyond the ski runs, snow covers raised rock
// until roughly 60 degrees. Sample at each point so neighbouring patches
// agree all the way out to the bare cliffs.
function snowBank(x, z) {
  const side = abs(x + 3170)
  if (side <= 325 || side >= 540) return 0
  return 0.62 * smooth(325, 350, side) * smooth(540, 430, side) * smooth(2200, 1900, abs(z + 2280))
}

const RIM = 2.6,
  rim = (above) => smooth(0.8, 5, above)

const SLAB = 16
// Settings per preset: metres between points, reach, patches kept, and how
// many milliseconds a frame may spend on new ones. Three nets hang one behind
// the other. Each has patches twice as wide as the one before with as many
// points in them, and reaches more than twice as far. At 250 km/h he covers
// 70 m in a second, and the rock has to be there long before he is.
const presets = [
  { step: 0.8, reach: [56, 130, 300], most: [230, 300, 350], ms: 2 },
  { step: 0.64, reach: [62, 145, 330], most: [280, 380, 430], ms: 2.4 },
  { step: 0.46, reach: [72, 165, 380], most: [360, 490, 560], ms: 4 },
  { step: 0.4, reach: [90, 200, 450], most: [480, 640, 740], ms: 5.5 },
]

// Heights on a fine grid over one 16 m square of ground and its surroundings.
// For the wider nets all of it is two or four times as large.
const GRID = 0.8,
  PAD = 4,
  SIDE = Math.round((SLAB + 2 * PAD) / GRID) + 1
function survey(world, x0, z0, wide, h) {
  let lo = Infinity,
    hi = -Infinity,
    steep = 0
  // The steepest climb and fall along x and along z.
  const ways = [0, 0, 0, 0]
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const v = (h[j * SIDE + i] = world.top(x0 + (i * GRID - PAD) * wide, z0 + (j * GRID - PAD) * wide))
      if (v < lo) lo = v
      if (v > hi) hi = v
      if (i > 1 && j > 1) {
        const a = (v - h[j * SIDE + i - 2]) / (2 * GRID * wide),
          b = (v - h[(j - 2) * SIDE + i]) / (2 * GRID * wide),
          s = hypot(a, b)
        if (s > steep) steep = s
        ways[0] = max(ways[0], -a)
        ways[1] = max(ways[1], -b)
        ways[2] = max(ways[2], a)
        ways[3] = max(ways[3], b)
      }
    }
  // The steps of the glacier are ice, not rock.
  if (world.onIce(x0 + (SLAB / 2) * wide, z0 + (SLAB / 2) * wide)) steep = 0
  const soft = loose(x0 + (SLAB / 2) * wide, z0 + (SLAB / 2) * wide)
  // Keep the samples only where a wall could actually be built. A whole
  // valley of flat tiles can share the same scratch grid.
  return { h: steep - soft >= STEEP[0] && hi >= 0.5 ? h : null, lo, hi, soft, ways, x0, z0, wide }
}
// Fill one patch: a net over the wall that hangs in the plane of height and
// one map axis. `way` is that axis, 0 or 1, plus 2 for the side that climbs
// along it: a ridge has two sides at one height, and a net over both would hop
// from one to the other. Returns how many indices it wrote.
export function weave(tile, k, way, n, out) {
  const { h, x0, z0, wide: size = 1, soft = 0 } = tile,
    axis = way & 1,
    climbs = way > 1,
    grid = GRID * size,
    pad = PAD * size,
    y0 = k * SLAB * size,
    step = (SLAB * size) / (n - 1),
    coarse = size > 2 ? 2 : size - 1,
    wide = n + 2
  const P = weave.p?.length === wide * wide * 8 ? weave.p : (weave.p = new Float32Array(wide * wide * 8))
  const at = (a, b) => (axis ? h[a * SIDE + b] : h[b * SIDE + a])
  const across = axis ? x0 : z0,
    along = axis ? z0 : x0
  const last = SIDE - 1.001
  // Smooth slope of the survey at a place, over about two metres.
  const read = (gx, gz) => {
    gx = min(last, max(0, gx))
    gz = min(last, max(0, gz))
    const i = floor(gx),
      j = floor(gz),
      u = gx - i,
      v = gz - j,
      q = j * SIDE + i
    return (h[q] * (1 - u) + h[q + 1] * u) * (1 - v) + (h[q + SIDE] * (1 - u) + h[q + SIDE + 1] * u) * v
  }
  let any = false
  for (let r = 0; r < wide; r++) {
    const c = across + (r - 1) * step,
      gc = (c - across + pad) / grid,
      i0 = floor(gc),
      fc = gc - i0
    // Heights along the line into the wall, for this one column.
    let m = 0
    for (let q = 0; q < wide; q++) {
      const o = (r * wide + q) * 8
      P[o + 7] = 0
    }
    for (let a = 0; a < SIDE - 1; a++) {
      const h0 = at(a, i0) * (1 - fc) + at(a, i0 + 1) * fc,
        h1 = at(a + 1, i0) * (1 - fc) + at(a + 1, i0 + 1) * fc
      if (h0 === h1 || h1 > h0 !== climbs) continue
      const from = min(h0, h1),
        to = max(h0, h1)
      let q = Math.ceil((from - y0) / step) + 1
      const stop = floor((to - y0) / step) + 1
      if (stop < 0 || q > wide - 1) continue
      for (q = max(0, q); q <= stop && q < wide; q++) {
        const y = y0 + (q - 1) * step,
          t = (y - h0) / (h1 - h0),
          g = a + t
        const o = (r * wide + q) * 8
        const gx = axis ? gc : g,
          gz = axis ? g : gc
        const sx = (read(gx + 1.4, gz) - read(gx - 1.4, gz)) / (2.8 * grid),
          sz = (read(gx, gz + 1.4) - read(gx, gz - 1.4)) / (2.8 * grid),
          s = hypot(sx, sz)
        // Where one line crosses the height twice, keep the steeper wall.
        if (P[o + 7] && P[o + 6] >= s) continue
        const x = axis ? c : along - pad + g * grid,
          z = axis ? along - pad + g * grid : c
        P[o] = x
        P[o + 1] = y
        P[o + 2] = z
        P[o + 3] = -sx
        P[o + 4] = -sz
        // How far the wall goes on above here. Its rim keeps the shape that
        // boots stand on and jumps leave from.
        P[o + 5] = read(gx + (sx / (s || 1)) * RIM / grid, gz + (sz / (s || 1)) * RIM / grid) - y
        P[o + 6] = s
        P[o + 7] = 1
        m++
      }
    }
    if (m) any = true
  }
  if (!any) return 0
  // Push each point out along the wall's own normal.
  const Q = weave.q?.length === wide * wide * 5 ? weave.q : (weave.q = new Float32Array(wide * wide * 5))
  for (let e = 0; e < wide * wide; e++) {
    const o = e * 8
    if (!P[o + 7]) continue
    const s = P[o + 6],
      w = steepness(s - soft - snowBank(P[o], P[o + 2])) * rim(P[o + 5]),
      L = sqrt(1 + s * s),
      nx = P[o + 3] / L,
      nz = P[o + 4] / L,
      ny = 1 / L
    const d = w > 0 ? relief(P[o], P[o + 1], P[o + 2], coarse) * w - 0.35 * (1 - w) : -0.35
    Q[e * 5] = nx * d
    Q[e * 5 + 1] = ny * d
    Q[e * 5 + 2] = nz * d
    Q[e * 5 + 3] = d
    Q[e * 5 + 4] = w
  }
  const { base, push, facing, index, vertex, from = vertex } = out
  const ok = (e) => P[e * 8 + 7]
  const px = (e) => P[e * 8] + Q[e * 5],
    py = (e) => P[e * 8 + 1] + Q[e * 5 + 1],
    pz = (e) => P[e * 8 + 2] + Q[e * 5 + 2]
  let count = 0
  for (let r = 1; r <= n; r++)
    for (let q = 1; q <= n; q++) {
      const e = r * wide + q,
        v = vertex + (r - 1) * n + q - 1
      if (!ok(e)) {
        base[v * 3] = base[v * 3 + 2] = 0
        base[v * 3 + 1] = -999
        continue
      }
      base[v * 3] = P[e * 8]
      base[v * 3 + 1] = P[e * 8 + 1]
      base[v * 3 + 2] = P[e * 8 + 2]
      push[v * 3] = Q[e * 5]
      push[v * 3 + 1] = Q[e * 5 + 1]
      push[v * 3 + 2] = Q[e * 5 + 2]
      if (!facing) continue // Collision needs positions only.
      const a = ok(e - wide) ? e - wide : e,
        b = ok(e + wide) ? e + wide : e,
        c = ok(e - 1) ? e - 1 : e,
        d = ok(e + 1) ? e + 1 : e
      const ux = px(b) - px(a),
        uy = py(b) - py(a),
        uz = pz(b) - pz(a),
        vx = px(d) - px(c),
        vy = py(d) - py(c),
        vz = pz(d) - pz(c)
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx
      const g = P[e * 8 + 3] * nx + ny + P[e * 8 + 4] * nz < 0 ? -1 : 1,
        L = (g / (hypot(nx, ny, nz) || 1)) * 127
      // Deep between its neighbours means dark.
      const mean = (Q[a * 5 + 3] + Q[b * 5 + 3] + Q[c * 5 + 3] + Q[d * 5 + 3]) / 4,
        cave = 0.62 + (Q[e * 5 + 3] - mean) * 1.5 + 0.22 * (Q[e * 5 + 3] - 0.7)
      facing[v * 4] = nx * L
      facing[v * 4 + 1] = ny * L
      facing[v * 4 + 2] = nz * L
      facing[v * 4 + 3] = max(0, min(1, cave)) * 127
    }
  // A net per axis. Each keeps the faces that look its way, with some overlap:
  // both lie on the same surface, so nothing shows where they cross.
  const mine = (e) => {
    const a = abs(P[e * 8 + (axis ? 4 : 3)]),
      b = abs(P[e * 8 + (axis ? 3 : 4)])
    return Q[e * 5 + 4] > 0 && a >= b * 0.72
  }
  // Two triangles per cell. Keep their winding and alternating diagonal
  // without building arrays and a distance function for every triangle.
  const far = (a, b) => hypot(P[a * 8] - P[b * 8], P[a * 8 + 2] - P[b * 8 + 2]) > 3.2 * step + 0.6
  function triangle(a, b, c, i, j, k) {
    if (!ok(a) || !ok(b) || !ok(c)) return
    if (!mine(a) && !mine(b) && !mine(c)) return
    if (far(a, b) || far(b, c) || far(a, c)) return
    index[out.first + count++] = i
    index[out.first + count++] = j
    index[out.first + count++] = k
  }
  for (let r = 1; r < n; r++)
    for (let q = 1; q < n; q++) {
      const a = r * wide + q, b = a + wide, v = from + (r - 1) * n + q - 1, w = v + n
      if ((r + q) & 1) {
        triangle(a, b, a + 1, v, w, v + 1)
        triangle(a + 1, b, b + 1, v + 1, w, w + 1)
      } else {
        triangle(a, b, b + 1, v, w, w + 1)
        triangle(a, b + 1, a + 1, v, w + 1, v + 1)
      }
    }
  return count
}

// How near a wall is rock instead of air. Used for his body, not his camera.
export function touchWall(world) {
  return (x, y, z) => {
    const h = world.top(x, z)
    if (y - h > 40 || world.onIce(x, z)) return false
    const sx = (world.top(x + 1.2, z) - world.top(x - 1.2, z)) / 2.4,
      sz = (world.top(x, z + 1.2) - world.top(x, z - 1.2)) / 2.4,
      s = hypot(sx, sz),
      firm = s - loose(x, z) - snowBank(x, z)
    if (firm < STEEP[0]) return false
    const L = sqrt(1 + s * s),
      out = (y - h) / L
    if (out > 3) return false
    const above = world.top(x + (sx / s) * RIM, z + (sz / s) * RIM) - y
    if (above < 0.8) return false
    // Foot of the perpendicular, near enough.
    return out < relief(x + (sx / L) * out, y - out / L, z + (sz / L) * out) * steepness(firm) * rim(above) * 0.85
  }
}

// An impact can start on the back of the hill, before the camera has ever
// seen it. Borrow the nearest net's finished patches when possible and weave
// missing ones at the same resolution, without filling or evicting GPU slots.
export function wallColliders(world, quality = world.quality ?? 0, net, work) {
  const n = Math.round(SLAB / presets[quality].step) + 1
  let grid, ids, inside, scratch
  return (x, y, z, radius = 18) => {
    net?.contact.clear()
    // Impact refreshes the window after 14 m of travel in any direction.
    // Leave room for outstretched limbs and for rock pushed out of its tile.
    const reach = min(18, radius), R = reach + PAD
    let vertices, indices, nv = 0, ni = 0
    const allocate = size => {
      const v = new Float32Array(size * 3), t = new Uint32Array(size * 6)
      if (vertices) {
        v.set(vertices)
        t.set(indices)
      }
      vertices = v
      indices = t
    }
    // Copy only triangles that reach the body. Consecutive faces in a
    // patch reuse their vertices. Rapier welds the shared patch edges.
    function append({ base, push, index, count }, way, low, coldKey) {
      ids ??= new Int32Array(n * n)
      inside ??= new Uint8Array(n * n)
      ids.fill(-1)
      for (let v = 0; v < ids.length; v++) {
        const a = 3 * v, px = base[a] + push[a] - x,
          py = base[a + 1] + push[a + 1] - y, pz = base[a + 2] + push[a + 2] - z
        const d2 = px * px + py * py + pz * pz
        inside[v] = d2 > reach * reach ? 0 : d2 < 16 ? 2 : 1
      }
      function add(v) {
        if (ids[v] < 0) {
          if (nv >= vertices.length) allocate(vertices.length * 2 / 3)
          ids[v] = nv / 3
          const a = 3 * v
          vertices[nv++] = base[a] + push[a] - x
          vertices[nv++] = base[a + 1] + push[a + 1] - y
          vertices[nv++] = base[a + 2] + push[a + 2] - z
        }
        indices[ni++] = ids[v]
      }
      // The renderer is double-sided. Present the outside to Rapier.
      const axis = way & 1 ? 2 : 0, reverse = way === 0 || way === 3
      for (let t = 0; t < count; t += 3) {
        const a = index[t], b = index[t + 1], c = index[t + 2]
        if (!inside[a] && !inside[b] && !inside[c]) continue
        // Only one tile owns the overlap of two neighbouring surveys.
        const along = (base[3 * a + axis] + base[3 * b + axis] + base[3 * c + axis]) / 3
        if (along < low || along >= low + SLAB) continue
        // On a cold approach a joint can span four patches. Queue the
        // actual contact faces together before the next live draw.
        if (coldKey != null && (inside[a] === 2 || inside[b] === 2 || inside[c] === 2)) {
          net.contact.add(coldKey)
          coldKey = null
        }
        if (!vertices) allocate(n * n * 5)
        add(a)
        add(reverse ? c : b)
        add(reverse ? b : c)
      }
    }
    for (let i = floor((x - R) / SLAB); i <= floor((x + R) / SLAB); i++)
      for (let j = floor((z - R) / SLAB); j <= floor((z + R) / SLAB); j++) {
        const x0 = i * SLAB, z0 = j * SLAB, id = i * 8192 + j,
          dx = max(0, x0 - x, x - x0 - SLAB), dz = max(0, z0 - z, z - z0 - SLAB),
          room = R * R - dx * dx - dz * dz
        if (room < 0) continue
        const tile = net?.tiles.get(id) ?? survey(world, x0, z0, 1, grid ??= new Float32Array(SIDE * SIDE))
        if (!tile.h) continue
        const dy = sqrt(room), first = floor(max(tile.lo, y - dy, 0) / SLAB), last = floor(min(tile.hi, y + dy) / SLAB)
        for (let k = first; k <= last; k++)
          for (let way = 0; way < 4; way++) {
            if (tile.ways[way] <= STEEP[0] * 0.55) continue
            const key = (id * 1024 + k) * 4 + way
            if (net?.settled.has(key)) continue
            let patch = net?.patch(key)
            if (!patch) {
              scratch ??= work ? { ...work, facing: null } : {
                base: new Float32Array(n * n * 3), push: new Float32Array(n * n * 3),
                index: new Uint16Array((n - 1) ** 2 * 6), vertex: 0, first: 0,
              }
              scratch.count = weave(tile, k, way, n, scratch)
              patch = scratch
            }
            if (patch.count) append(patch, way, way & 1 ? z0 : x0, net && patch === scratch ? key : null)
          }
      }
    return ni ? [{ shape: 'trimesh', vertices: vertices.subarray(0, nv), indices: indices.subarray(0, ni) }] : []
  }
}

export function addWalls(scene, world, shadows, stone, quality) {
  const { step, reach, most, ms } = presets[quality],
    n = Math.round(SLAB / step) + 1,
    // Survey and weave one patch at a time. Empty patches must never grow
    // the pools, even at the very edge of a full one.
    work = { base: new Float32Array(n * n * 3), push: new Float32Array(n * n * 3), facing: new Int8Array(n * n * 4),
      index: new Uint16Array((n - 1) ** 2 * 6), vertex: 0, first: 0 }
  const nets = reach.map((r, level) => hang(scene, world, shadows, stone, quality, { level, reach: r, inner: reach[level - 1] ?? 0, most: most[level], n, work }))
  const frustum = new T.Frustum(),
    both = new T.Matrix4(),
    heading = new T.Vector3(),
    forecastOrder = [nets[1], nets[0], nets[2]]
  let turn = 0
  // `all` fills everything in reach at once, for pictures.
  function update(camera, time, point, all = false) {
    const eye = camera.position
    for (const net of nets) net.mesh.userData.viewer.copy(eye)
    // Looking around for new ground is spread over the frames.
    turn++
    frustum.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    camera.getWorldDirection(heading)
    for (let i = 0; i < nets.length; i++) nets[i].look(eye, frustum, heading, all || turn % nets.length === i, !all)
    // The middle net goes first: it stands in for the finest one until that is
    // ready, and the widest one is far enough off to wait for its turn.
    const until = performance.now() + (all ? 1e9 : ms)
    nets[1].fill(performance.now() + (until - performance.now()) * 0.6)
    nets[0].fill(performance.now() + (until - performance.now()) * 0.6)
    nets[2].fill(until)
    // Build ahead only with unused time and cache space, after all visible
    // levels have had their turn. No extra work in a still picture.
    if (!all) for (const net of forecastOrder) {
      if (performance.now() >= until) break
      net.fill(until, true)
    }
    // A net only makes way where the finer one is there to take over.
    for (let i = 1; i < nets.length; i++) nets[i].yield(nets[i - 1].missing(), all)
    for (const net of nets) net.pick(eye, frustum)
  }
  const wall = touchWall(world)
  return { meshes: nets.map((net) => net.mesh), update, collide: wall, solid: wall,
    getColliders: wallColliders(world, quality, nets[0], work),
    needsMapDraw: () => nets.some(net => net.pending()),
    live: () => nets.map((net) => net.live()), wanted: () => nets.map((net) => net.wanted()), missing: () => nets.map((net) => net.missing()) }
}
function hang(scene, world, shadows, stone, quality, { level, reach, inner, most, n, work }) {
  const size = 2 ** level,
    slab = SLAB * size,
    contactPriority = -2 * reach,
    verts = n * n,
    faces = (n - 1) * (n - 1) * 6,
    scrap = level ? faces * 0.025 * (level + 1) : 0
  // A small reserve and progressively larger pages, up to the original
  // ceiling. Keep one mesh per level, including in every shadow pass.
  const reserve = 8 * (level + 1), slots = [], live = new Map()
  let base, push, facing, kept, index, dirty = true, generation = 0
  function buffer(array, itemSize, normalized = false) {
    const a = new T.BufferAttribute(array, itemSize, normalized).setUsage(T.DynamicDrawUsage)
    return a.onUpload(() => a.clearUpdateRanges())
  }
  function move(to, from, width, i, j) {
    to.set(from.subarray(i * width, (i + 1) * width), j * width)
  }
  function resize(capacity) {
    const next = new T.BufferGeometry(),
      position = buffer(new Float32Array(capacity * verts * 3), 3),
      offset = buffer(new Float32Array(capacity * verts * 3), 3),
      normal = buffer(new Int8Array(capacity * verts * 4), 4, true),
      local = new Uint16Array(capacity * faces)
    if (slots.length && capacity > slots.length) {
      position.array.set(base.array)
      offset.array.set(push.array)
      normal.array.set(facing.array)
      local.set(kept)
    } else if (slots.length) {
      // Compact live patches in draw order, including the hidden ones he can
      // reveal by turning round. Only the stale cache entries are discarded.
      let j = 0
      for (const s of slots) {
        if (s.used !== generation) {
          live.delete(s.key)
          continue
        }
        move(position.array, base.array, verts * 3, s.i, j)
        move(offset.array, push.array, verts * 3, s.i, j)
        move(normal.array, facing.array, verts * 4, s.i, j)
        move(local, kept, faces, s.i, j)
        s.i = j
        slots[j++] = s
      }
      slots.length = j
    }
    while (slots.length < capacity) slots.push({ i: slots.length, key: null, used: 0, count: 0, shown: false, ball: new T.Sphere() })
    base = position
    push = offset
    facing = normal
    kept = local
    // A small pool might be visible in its entirety. Retain the full draw
    // budget, switching to 32 bits before crossing the 16-bit restart index.
    const Index = capacity * verts <= 65535 ? Uint16Array : Uint32Array
    index = buffer(new Index(min(capacity, most / 2) * faces), 1)
    next.setAttribute('position', base)
    next.setAttribute('push', push)
    next.setAttribute('facing', facing)
    next.setIndex(index)
    next.setDrawRange(0, 0)
    dirty = true
    return next
  }
  function replace(capacity) {
    // Three caches the old buffers and vertex bindings by geometry. Retire
    // the whole geometry while it still owns all its original attributes.
    const old = mesh.geometry
    mesh.geometry = resize(capacity)
    old.dispose()
  }
  // Where it has grown out, where it starts to, and where it makes way for the
  // finer net, which is all the way out by then.
  const uniforms = { ...stone.uniforms, span: { value: new T.Vector4(reach * 0.7, reach, inner * 0.42, inner * 0.68) },
    // His eye. In a shadow pass `cameraPosition` would be the sun's.
    viewer: { value: new T.Vector3() } }
  const vertexShader = `
    attribute vec3 push;attribute vec4 facing;uniform vec4 span;uniform vec3 viewer;
    varying vec3 P,N,S;varying float cave,foot,rise,proud,seen;
    void main(){
      // Grow out of the hill as he comes closer, so nothing appears at once.
      float d=distance(position,viewer),k=(1.-smoothstep(span.x,span.y,d))${inner ? '*smoothstep(span.z,max(span.z+.001,span.w),d)' : ''};
      P=position+push*k-facing.xyz*(1.-k)*${(0.5 * size).toFixed(1)};N=facing.xyz;cave=facing.w;foot=30.;rise=9.;
      // It is pushed out along the normal of the hill behind it.
      proud=(push.y<0.?-1.:1.)*length(push)*k;
      S=dot(push,push)>1e-9?normalize(push)*(push.y<0.?-1.:1.):facing.xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      // Seen from behind it would stand over the edge like a battlement, where
      // the drawn hill is coarser than the survey: only its front is there.
      seen=dot(S,normalize(viewer-P));
    }`
  const material = new T.ShaderMaterial({
    uniforms,
    defines: { LEVEL: quality, WALL: 1 },
    vertexShader,
    fragmentShader: stone.fragment,
    side: T.DoubleSide,
  })
  const mesh = new T.Mesh(resize(reserve), material)
  mesh.visible = false
  mesh.userData.viewer = uniforms.viewer.value
  mesh.name = 'Cliff faces ' + level
  mesh.frustumCulled = false
  scene.add(mesh)
  if (level < 2) shadows.add(mesh, new T.ShaderMaterial({ uniforms, vertexShader, // Its hem lies under the hill, but not everywhere under the coarser hill that is drawn.
    fragmentShader: 'varying float seen,proud;void main(){if(seen<-.05||proud<.3)discard;gl_FragColor=vec4(1.);}', side: T.DoubleSide }), 2)

  const tiles = new Map(), wanted = [], contact = new Set(), lastEye = new T.Vector3(1e9, 0, 0),
    lastHeading = new T.Vector3(), way = new T.Vector3(), view = new T.Sphere(new T.Vector3(), slab * 0.87 + 4)
  let frame = 0, cursor = 0, idle = 0, full = false, grid = new Float32Array(SIDE * SIDE)
  function gather(eye, frustum, forecast) {
    let count = 0
    cursor = 0
    full = false
    generation++
    way.subVectors(eye, lastEye)
    // Standing still, or put down somewhere else.
    if (way.length() > 40 * size) way.set(0, 0, 0)
    else way.normalize()
    const R = reach + 0.75 * slab,
      c = slab
    for (let i = floor((eye.x - R) / c); i <= floor((eye.x + R) / c); i++)
      for (let j = floor((eye.z - R) / c); j <= floor((eye.z + R) / c); j++) {
        const x0 = i * c,
          z0 = j * c,
          dx = max(x0 - eye.x, 0, eye.x - x0 - c),
          dz = max(z0 - eye.z, 0, eye.z - z0 - c)
        if (dx * dx + dz * dz > R * R) continue
        const id = i * 8192 + j
        let tile = tiles.get(id)
        if (!tile) {
          tile = survey(world, x0, z0, size, grid)
          tiles.set(id, tile)
          if (tile.h) grid = new Float32Array(SIDE * SIDE)
        }
        tile.seen = frame
        if (!tile.h) continue
        const from = floor(max(tile.lo, eye.y - R, 0) / c),
          to = floor(min(tile.hi, eye.y + R) / c)
        // One terrain sample per distant column, shared by all its faces.
        // A ridge only lowers priority. Never omit a patch or delay a close one.
        const ridge = level === 2 && dx * dx + dz * dz > 4 * c * c && to >= from
          ? world.top((x0 + c / 2 + eye.x) / 2, (z0 + c / 2 + eye.z) / 2)
          : -Infinity
        for (let k = from; k <= to; k++) {
          const dy = max(k * c - eye.y, 0, eye.y - k * c - c),
            d = sqrt(dx * dx + dy * dy + dz * dz)
          if (d > (forecast ? R : reach)) continue
          // All of it so close that the finer net has taken over.
          if (inner && hypot(max(eye.x - x0, x0 + c - eye.x), max(eye.y - k * c, k * c + c - eye.y), max(eye.z - z0, z0 + c - eye.z)) < inner * 0.36) continue
          // Give approaching walls a head start. Break near ties in favour
          // of exposed faces, without starving the rock behind a quick turn.
          view.center.set(x0 + c / 2, (k + 0.5) * c, z0 + c / 2)
          const ahead = (x0 + c / 2 - eye.x) * way.x + ((k + 0.5) * c - eye.y) * way.y + (z0 + c / 2 - eye.z) * way.z,
            screened = ridge > (eye.y + view.center.y) / 2 + view.radius
          // The survey already includes this margin. Queue only the part
          // we are flying towards, strictly after all in-range patches.
          if (d > reach && (ahead < 0.55 * d || screened)) continue
          const turn = (d > reach ? 3 * reach : 0) + d - 0.5 * ahead + (screened ? c : frustum.intersectsSphere(view) ? 0 : min(c * 0.5, d * 0.3))
          for (let axis = 0; axis < 4; axis++) if (tile.ways[axis] > STEEP[0] * 0.55) {
            const w = wanted[count] ?? (wanted[count] = {})
            w.key = (id * 1024 + k) * 4 + axis
            w.tile = tile
            w.k = k
            w.axis = axis
            w.d = d
            w.turn = contact.size && d <= reach && contact.has(w.key) ? contactPriority : turn
            const slot = live.get(w.key)
            if (slot && d <= reach) slot.used = generation
            count++
          }
        }
      }
    wanted.length = count
    wanted.sort((a, b) => a.turn - b.turn)
    if (tiles.size > 900) for (const [id, t] of tiles) if (frame - t.seen > 240) tiles.delete(id)
  }
  const settled = new Set()
  function write(a, data, i) {
    const start = i * data.length
    a.array.set(data, start)
    // A hidden mesh may go for minutes without an upload to clear ranges.
    if (a.updateRanges.length >= slots.length) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, a.array.length)
    } else a.addUpdateRange(start, data.length)
    a.needsUpdate = true
  }
  function build(w) {
    // Nothing steep enough in it, or a scrap nobody would see from there:
    // remember that instead of keeping a place.
    const count = weave(w.tile, w.k, w.axis, n, work)
    if (count <= scrap) {
      settled.add(w.key)
      if (settled.size > 20000) settled.clear()
      return true
    }
    let slot = slots[0]
    for (const s of slots) {
      if (s.used < slot.used) slot = s
      if (slot.key === null) break
    }
    // A speculative patch can replace only cold cache entries. It stays
    // hidden, and immediately reusable, until an in-range survey claims it.
    if (w.d > reach && slot.key !== null && slot.used >= generation - 1) return false
    if (slot.used === generation) {
      if (slots.length >= most) return false
      const first = slots.length
      replace(min(most, 2 * first))
      slot = slots[first]
    }
    if (slot.key !== null) live.delete(slot.key)
    slot.key = w.key
    slot.used = w.d > reach ? generation - 1 : generation
    live.set(w.key, slot)
    slot.count = count
    slot.ball.center.set(w.tile.x0 + slab / 2, (w.k + 0.5) * slab, w.tile.z0 + slab / 2)
    slot.ball.radius = view.radius
    write(base, work.base, slot.i)
    write(push, work.push, slot.i)
    write(facing, work.facing, slot.i)
    kept.set(work.index, slot.i * faces)
    if (slot.shown) dirty = true
    return true
  }
  return {
    mesh,
    tiles,
    contact,
    settled,
    patch(key) {
      const slot = live.get(key)
      if (!slot) return null
      const at = slot.i * verts * 3, end = at + verts * 3
      return { base: base.array.subarray(at, end), push: push.array.subarray(at, end),
        index: kept.subarray(slot.i * faces), count: slot.count }
    },
    live: () => live.size,
    wanted: () => wanted.length,
    // A saturated pool cannot fill another patch until the view moves.
    pending: () => !full && cursor < wanted.length && wanted[cursor].d <= reach,
    // Distance to the nearest patch that should show by now and is not made.
    missing() {
      let d = Infinity
      for (let i = cursor; i < wanted.length; i++) {
        const w = wanted[i]
        if (w.d > reach) break
        if (w.d < d && !live.has(w.key) && !settled.has(w.key)) d = w.d
      }
      return d
    },
    yield(missing, now) {
      const { value } = uniforms.span,
        full = inner * 0.68,
        w = value.w + (min(full, missing) - value.w) * (now ? 1 : 0.2)
      value.z = (w * 0.42) / 0.68
      value.w = w
    },
    look(eye, frustum, heading, mine, forecast) {
      frame++
      // Reprioritize queued work after a look back, even at a standstill.
      const turned = cursor < wanted.length && lastHeading.dot(heading) < 0.7
      if (!contact.size && (!mine || (!turned && eye.distanceToSquared(lastEye) < 9 * size))) return
      gather(eye, frustum, forecast)
      contact.clear()
      lastHeading.copy(heading)
      lastEye.copy(eye)
    },
    fill(until, forecast = false) {
      // Only a fresh survey can make a slot reusable at the ceiling.
      if (full) return
      while (cursor < wanted.length) {
        const w = wanted[cursor]
        if ((w.d > reach) !== forecast) break
        cursor++
        if (live.has(w.key) || settled.has(w.key)) continue
        if (!build(w)) {
          full = true
          cursor--
          break
        }
        if (wanted[cursor]?.turn !== contactPriority && performance.now() > until) break
      }
    },
    // Only what he can see goes to the graphics card, and what is close enough
    // to throw a shadow into the picture.
    pick(eye, frustum) {
      let n = 0, active = 0
      for (const s of slots) {
        const needed = s.key !== null && s.used === generation
        if (needed) active++
        const shown = needed && n + s.count <= index.count &&
          (frustum.intersectsSphere(s.ball) || (quality > 0 && level < 2 && s.ball.distanceToPoint(eye) < 70))
        if (s.shown !== shown) dirty = true
        s.shown = shown
        if (shown) n += s.count
      }
      // Leave generous slack across bends. Trim a sustained surplus after
      // travelling from a cliff to the park, never in the middle of a build.
      if (slots.length <= reserve || active * 3 > slots.length || (cursor < wanted.length && wanted[cursor].d <= reach)) idle = 0
      else if (++idle >= 300) {
        replace(max(reserve, 2 * active))
        idle = 0
      }
      if (!dirty) return
      dirty = false
      const all = index.array
      n = 0
      for (const s of slots) {
        if (!s.shown) continue
        const add = s.i * verts
        for (let i = s.i * faces, end = i + s.count; i < end; i++) all[n++] = kept[i] + add
      }
      index.clearUpdateRanges()
      index.addUpdateRange(0, n)
      index.needsUpdate = n > 0
      mesh.geometry.setDrawRange(0, n)
      mesh.visible = n > 0
    },
  }
}
