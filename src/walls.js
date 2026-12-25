import * as T from 'three'
import { smooth } from './world.js'
import { surveyGLSL } from './ground.js'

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
export function relief(x, y, z) {
  const slow = noise(x / 34, y / 26, z / 34),
    a = noise(x / 7 + 3.1, y / 6, z / 7),
    b = noise(x / 2.3, y / 1.7 + 8.2, z / 2.3)
  const u = 0.83 * x + 0.56 * z + 1.5 * a + 0.24 * b,
    w = -0.56 * x + 0.83 * z + 1.3 * noise(x / 6 + 9, y / 7, z / 6) - 0.2 * b,
    bed = y + 0.34 * x + 0.15 * z + 2.6 * (a - 0.5) + 0.32 * (b - 0.5)
  // Some faces are clean slabs, some are shattered.
  const broken = smooth(0.28, 0.66, slow)
  const big = blocks(u, bed, w, 4.6, 6.2, 1),
    mid = blocks(u, bed, w, 1.75, 2.5, 5),
    small = blocks(u, bed, w, 0.62, 0.95, 9)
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

const RIM = 2.6,
  rim = (above) => smooth(0.8, 5, above)

const SLAB = 16
// Settings per preset: metres between points, reach, patches kept, and how
// many milliseconds a frame may spend on new ones.
const presets = [
  { step: 0.8, reach: 46, most: 90, ms: 1.6 },
  { step: 0.64, reach: 62, most: 130, ms: 2 },
  { step: 0.46, reach: 84, most: 200, ms: 3 },
  { step: 0.4, reach: 104, most: 300, ms: 4 },
]

// Heights on a fine grid over one 16 m square of ground and its surroundings.
const GRID = 0.8,
  PAD = 4,
  SIDE = Math.round((SLAB + 2 * PAD) / GRID) + 1
function survey(world, x0, z0) {
  const h = new Float32Array(SIDE * SIDE)
  let lo = Infinity,
    hi = -Infinity,
    steep = 0
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const v = (h[j * SIDE + i] = world.top(x0 - PAD + i * GRID, z0 - PAD + j * GRID))
      if (v < lo) lo = v
      if (v > hi) hi = v
      if (i > 1 && j > 1) {
        const s = hypot(v - h[j * SIDE + i - 2], v - h[(j - 2) * SIDE + i]) / (2 * GRID)
        if (s > steep) steep = s
      }
    }
  // The steps of the glacier are ice, not rock.
  if (world.onIce(x0 + SLAB / 2, z0 + SLAB / 2)) steep = 0
  return { h, lo, hi, steep, x0, z0 }
}
// Fill one patch: a net over the wall that hangs in the plane of height and
// one map axis. Returns how many indices it wrote.
export function weave(tile, k, axis, n, out) {
  const { h, x0, z0 } = tile,
    y0 = k * SLAB,
    step = SLAB / (n - 1),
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
      gc = (c - across + PAD) / GRID,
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
      if (h0 === h1) continue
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
        const sx = (read(gx + 1.4, gz) - read(gx - 1.4, gz)) / (2.8 * GRID),
          sz = (read(gx, gz + 1.4) - read(gx, gz - 1.4)) / (2.8 * GRID),
          s = hypot(sx, sz)
        // Where one line crosses the height twice, keep the steeper wall.
        if (P[o + 7] && P[o + 6] >= s) continue
        const x = axis ? c : along - PAD + g * GRID,
          z = axis ? along - PAD + g * GRID : c
        P[o] = x
        P[o + 1] = y
        P[o + 2] = z
        P[o + 3] = -sx
        P[o + 4] = -sz
        // How far the wall goes on above here. Its rim keeps the shape that
        // boots stand on and jumps leave from.
        P[o + 5] = read(gx + (sx / (s || 1)) * RIM / GRID, gz + (sz / (s || 1)) * RIM / GRID) - y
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
      w = steepness(s) * rim(P[o + 5]),
      L = sqrt(1 + s * s),
      nx = P[o + 3] / L,
      nz = P[o + 4] / L,
      ny = 1 / L
    const d = w > 0 ? relief(P[o], P[o + 1], P[o + 2]) * w - 0.35 * (1 - w) : -0.35
    Q[e * 5] = nx * d
    Q[e * 5 + 1] = ny * d
    Q[e * 5 + 2] = nz * d
    Q[e * 5 + 3] = d
    Q[e * 5 + 4] = w
  }
  const { base, push, facing, index, vertex } = out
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
        base.set([0, -999, 0], v * 3)
        continue
      }
      base[v * 3] = P[e * 8]
      base[v * 3 + 1] = P[e * 8 + 1]
      base[v * 3 + 2] = P[e * 8 + 2]
      push[v * 3] = Q[e * 5]
      push[v * 3 + 1] = Q[e * 5 + 1]
      push[v * 3 + 2] = Q[e * 5 + 2]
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
  for (let r = 1; r < n; r++)
    for (let q = 1; q < n; q++) {
      const e = [r * wide + q, (r + 1) * wide + q, r * wide + q + 1, (r + 1) * wide + q + 1]
      const v = vertex + (r - 1) * n + q - 1,
        c = [v, v + n, v + 1, v + n + 1]
      for (const [i, j, k] of (r + q) & 1 ? [[0, 1, 2], [2, 1, 3]] : [[0, 1, 3], [0, 3, 2]]) {
        if (!ok(e[i]) || !ok(e[j]) || !ok(e[k])) continue
        if (!mine(e[i]) && !mine(e[j]) && !mine(e[k])) continue
        // A line that jumps to another wall is no face.
        const far = (a, b) => hypot(P[e[a] * 8] - P[e[b] * 8], P[e[a] * 8 + 2] - P[e[b] * 8 + 2]) > 3.2 * step + 0.6
        if (far(i, j) || far(j, k) || far(i, k)) continue
        index[out.first + count++] = c[i]
        index[out.first + count++] = c[j]
        index[out.first + count++] = c[k]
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
      s = hypot(sx, sz)
    if (s < STEEP[0]) return false
    const L = sqrt(1 + s * s),
      out = (y - h) / L
    if (out > 3) return false
    const above = world.top(x + (sx / s) * RIM, z + (sz / s) * RIM) - y
    if (above < 0.8) return false
    // Foot of the perpendicular, near enough.
    return out < relief(x + (sx / L) * out, y - out / L, z + (sz / L) * out) * steepness(s) * rim(above) * 0.85
  }
}

export function addWalls(scene, world, shadows, stone, quality) {
  const { step, reach, most, ms } = presets[quality],
    n = Math.round(SLAB / step) + 1,
    verts = n * n,
    faces = (n - 1) * (n - 1) * 6
  const make = (A, size, normalized) => new T.BufferAttribute(new A(most * verts * size), size, normalized).setUsage(T.DynamicDrawUsage)
  const geometry = new T.BufferGeometry(),
    base = make(Float32Array, 3),
    push = make(Float32Array, 3),
    facing = make(Int8Array, 4, true),
    index = new T.BufferAttribute(new Uint32Array(most * faces), 1).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', base)
  geometry.setAttribute('push', push)
  geometry.setAttribute('facing', facing)
  geometry.setIndex(index)
  const uniforms = { ...stone.uniforms, wallReach: { value: reach } }
  const vertexShader = `
    attribute vec3 push;attribute vec4 facing;uniform float wallReach;
    varying vec3 P,N,S;varying float cave,foot,rise;
    ${surveyGLSL}
    void main(){
      // Grow out of the hill as he comes closer, so nothing appears at once.
      float k=smoothstep(wallReach,wallReach*.66,distance(position,cameraPosition));
      P=position+push*k-facing.xyz*(1.-k)*.5;N=facing.xyz;cave=facing.w;foot=30.;rise=9.;
      vec2 e=vec2(4.,0.),q=position.xz;S=normalize(vec3(groundAt(q-e,false)-groundAt(q+e,false),8.,groundAt(q-e.yx,false)-groundAt(q+e.yx,false)));
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`
  const material = new T.ShaderMaterial({
    uniforms,
    defines: { LEVEL: quality, WALL: 1 },
    vertexShader,
    fragmentShader: stone.fragment,
    side: T.DoubleSide,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'Cliff faces'
  mesh.frustumCulled = false
  scene.add(mesh)
  shadows.add(mesh, new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: 'void main(){gl_FragColor=vec4(1.);}', side: T.DoubleSide }), 2)

  const tiles = new Map(),
    slots = Array.from({ length: most }, (_, i) => ({ i, key: null, used: 0, count: 0 })),
    live = new Map()
  let frame = 0,
    lastEye = new T.Vector3(1e9, 0, 0),
    wanted = []
  function gather(eye) {
    wanted = []
    const R = reach + 12,
      c = SLAB
    for (let i = floor((eye.x - R) / c); i <= floor((eye.x + R) / c); i++)
      for (let j = floor((eye.z - R) / c); j <= floor((eye.z + R) / c); j++) {
        const x0 = i * c,
          z0 = j * c,
          dx = max(x0 - eye.x, 0, eye.x - x0 - c),
          dz = max(z0 - eye.z, 0, eye.z - z0 - c)
        if (dx * dx + dz * dz > R * R) continue
        const id = i * 8192 + j
        let tile = tiles.get(id)
        if (!tile) tiles.set(id, (tile = survey(world, x0, z0)))
        tile.seen = frame
        if (tile.steep < STEEP[0] || tile.hi < 0.5) continue
        const from = floor(max(tile.lo, eye.y - R, 0) / c),
          to = floor(min(tile.hi, eye.y + R) / c)
        for (let k = from; k <= to; k++) {
          const dy = max(k * c - eye.y, 0, eye.y - k * c - c),
            d = sqrt(dx * dx + dy * dy + dz * dz)
          if (d < reach) for (const axis of [0, 1]) wanted.push({ key: (id * 1024 + k) * 2 + axis, tile, k, axis, d })
        }
      }
    wanted.sort((a, b) => a.d - b.d)
    if (tiles.size > 900) for (const [id, t] of tiles) if (frame - t.seen > 240) tiles.delete(id)
  }
  const target = { base: base.array, push: push.array, facing: facing.array, index: index.array, vertex: 0, first: 0 }
  const settled = new Set()
  function build(w) {
    let slot = slots.find((s) => s.key === null)
    if (!slot) {
      slot = slots.reduce((a, b) => (b.used < a.used ? b : a))
      if (slot.used >= frame) return false
      live.delete(slot.key)
    }
    slot.key = w.key
    slot.used = frame
    live.set(w.key, slot)
    target.vertex = slot.i * verts
    target.first = slot.i * faces
    slot.count = weave(w.tile, w.k, w.axis, n, target)
    index.array.fill(0, target.first + slot.count, target.first + faces)
    for (const [a, size, from] of [[base, verts * 3, target.vertex * 3], [push, verts * 3, target.vertex * 3], [facing, verts * 4, target.vertex * 4], [index, faces, target.first]]) {
      a.addUpdateRange(from, size)
      a.needsUpdate = true
    }
    // Nothing steep enough in it: remember that instead of keeping a place.
    if (!slot.count) {
      settled.add(w.key)
      if (settled.size > 20000) settled.clear()
      live.delete(w.key)
      slot.key = null
    }
    return true
  }
  // `all` fills everything in reach at once, for pictures.
  function update(camera, time, point, all = false) {
    frame++
    const eye = camera.position
    if (eye.distanceToSquared(lastEye) > 9) {
      gather(eye)
      lastEye.copy(eye)
    }
    const began = performance.now()
    for (const w of wanted) {
      const slot = live.get(w.key)
      if (slot) slot.used = frame
    }
    for (const w of wanted) {
      if (live.has(w.key) || settled.has(w.key)) continue
      if (!build(w)) break
      if (!all && performance.now() - began > ms) break
    }
    let high = 0
    for (const s of slots) if (s.key !== null) high = s.i + 1
    geometry.setDrawRange(0, high * faces)
    mesh.visible = high > 0
  }
  // Three.js uploads the marked parts after this frame's draw, then forgets.
  for (const a of [base, push, facing, index]) a.onUpload(() => a.clearUpdateRanges())
  const wall = touchWall(world)
  return { mesh, update, collide: wall, solid: wall, live: () => live.size, wanted: () => wanted.length }
}
