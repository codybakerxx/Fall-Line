import { expandRock } from './expand-rock.js'
import { raceClearing } from './park-grade.js'
import * as T from 'three'
import { SPAN, X0, Z0, gunzip, highland, rng, smooth } from './world.js'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { coarseSurvey, drawnHeight, surfaceGLSL, surveyGLSL, terrainGrid } from './ground.js'
import { readPlants } from './forest.js'
import { iceGLSL } from './ice.js'
import { holes } from './holes.js'
import { release } from './thrift.js'
import { MIRRORED } from './mirror.js'

// Arches, spires, scanned cliff pieces and boulders. Each stands as an
// instance of a baked shape, wears the mountain's own stone, and can be
// touched: the formations through a distance volume, the scans through a
// relief of their outer face.
const bounce = new T.Vector3()
function toLocal(o, x, y, z, out = bounce) {
  const dx = x - o.x,
    dy = y - o.y,
    dz = z - o.z
  let u = (o.cos * dx - o.sin * dz) / o.scale,
    w = (o.sin * dx + o.cos * dz) / o.scale,
    v = dy / o.scale
  if (o.lean) {
    const c = Math.cos(o.lean),
      s = Math.sin(o.lean),
      a = c * v + s * w
    w = -s * v + c * w
    v = a
  }
  return out.set(u * (o.flip ?? 1), v, w)
}
// Only this threshold of the signed distance volume is used during play.
// The temporary input view lives here, outside the long-lived contact queries.
function packVolume(bytes, { at, size, packed }) {
  const count = size[0] * size[1] * size[2]
  if (packed) return new Uint8Array(bytes.buffer, bytes.byteOffset + at, Math.ceil(count / 8)).slice()
  const source = new Int8Array(bytes.buffer, bytes.byteOffset + at, count),
    bits = new Uint8Array(Math.ceil(count / 8))
  for (let i = 0; i < count; i++) if (source[i] < 4) bits[i >>> 3] |= 1 << (i & 7)
  return bits
}

// Keep just the three position shorts and a private copy of the indices.
// These arrays can also back a render level. Releasing its attributes after
// upload never clears the hull's own references, needed by later crashes.
function rockMesh(bytes, { nv, v, i, ni }) {
  const raw = new Int16Array(bytes.buffer, bytes.byteOffset + v, nv * 6),
    positions = new Int16Array(nv * 3)
  for (let j = 0; j < nv; j++) {
    positions[j * 3] = raw[j * 6]
    positions[j * 3 + 1] = raw[j * 6 + 1]
    positions[j * 3 + 2] = raw[j * 6 + 2]
  }
  return { nv, v: positions, i: new Uint16Array(bytes.buffer, bytes.byteOffset + i, ni).slice() }
}

export function readStone(bytes, table) {
  const shapes = new Map(table.shapes.map((s) => [s.name, s]))
  for (const s of shapes.values()) {
    if (s.volume) s.volume.field = packVolume(bytes, s.volume)
    s.hull = rockMesh(bytes, s.lods[Math.min(1, s.lods.length - 1)])
  }
  const make = ([name, x, y, z, yaw, scale, lean = 0, flip = 1]) => {
    const shape = shapes.get(name),
      r = Math.hypot(...shape.half) * scale
    return { shape, x, y, z, yaw, scale, lean, flip, cos: Math.cos(yaw), sin: Math.sin(yaw), r }
  }
  const all = [...table.formations, ...table.crags].map(make)
  // Hash by 64 m so a probe meets only what is beside it.
  const grid = new Map(),
    G = 64
  // A short sweep, camera orbit or pair of body-height tests usually
  // stays in this cube. It contains only static rocks. Every moving body
  // and newly furnished room still goes through its own collision path.
  const candidates = []
  let active, cx = NaN, cy = NaN, cz = NaN
  const put = (o) => {
    active = null
    for (let i = Math.floor((o.x - o.r) / G); i <= Math.floor((o.x + o.r) / G); i++)
      for (let j = Math.floor((o.z - o.r) / G); j <= Math.floor((o.z + o.r) / G); j++) {
        const k = i * 4096 + j
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k).push(o)
      }
  }
  all.forEach(put)
  function inside(o, x, y, z) {
    const p = toLocal(o, x, y, z),
      s = o.shape
    if (Math.abs(p.x) > s.half[0] || Math.abs(p.y) > s.half[1] || Math.abs(p.z) > s.half[2]) return false
    if (s.volume) {
      const { field, size, origin, step } = s.volume
      const i = Math.round((p.x - origin[0]) / step),
        j = Math.round((p.y - origin[1]) / step),
        k = Math.round((p.z - origin[2]) / step)
      if (i < 0 || j < 0 || k < 0 || i >= size[0] || j >= size[1] || k >= size[2]) return false
      const bit = (i * size[1] + j) * size[2] + k
      return (field[bit >>> 3] & (1 << (bit & 7))) !== 0
    }
    const a = s.front ? p.x : p.x,
      b = s.front ? p.y : p.z,
      c = s.front ? p.z : p.y
    const i = Math.floor(((a - s.low[0]) / s.span[0]) * 28),
      j = Math.floor(((b - s.low[1]) / s.span[1]) * 28)
    if (i < 0 || j < 0 || i > 27 || j > 27 || c < 0) return false
    return c < (s.relief[j * 28 + i] / 100) * s.deep
  }
  const near = (x, z) => grid.get(Math.floor(x / G) * 4096 + Math.floor(z / G))
  function solid(x, y, z) {
    const list = near(x, z)
    if (!list) return false
    if (active !== list || Math.abs(cx - x) > 4 || Math.abs(cy - y) > 4 || Math.abs(cz - z) > 4) {
      active = list
      cx = x
      cy = y
      cz = z
      candidates.length = 0
      for (const o of list) {
        const pad = 4 + o.r
        if (Math.abs(x - o.x) <= pad && Math.abs(y - o.y) <= pad && Math.abs(z - o.z) <= pad) candidates.push(o)
      }
    }
    for (const o of candidates)
      if ((x - o.x) ** 2 + (y - o.y) ** 2 + (z - o.z) ** 2 < o.r * o.r && inside(o, x, y, z)) return true
    return false
  }
  // Formations with a way through. A pilot threads one by crossing its
  // middle plane with rock overhead and rock on both sides.
  const arches = all.filter((o) => holes[o.shape.name]).map((o) => ((o.label = holes[o.shape.name][0]), o))
  const a = new T.Vector3(),
    b = new T.Vector3()
  function thread([x, y, z], to) {
    for (const o of near(x, z) ?? []) {
      if (!o.label) continue
      toLocal(o, x, y, z, a)
      toLocal(o, to.x, to.y, to.z, b)
      if (a.z > 0 === b.z > 0 || Math.abs(b.x) > o.shape.half[0] || Math.abs(b.y) > o.shape.half[1]) continue
      const reach = 2 * o.shape.half[1] * o.scale
      for (let h = 1.5; h < reach; h += 1) if (inside(o, to.x, to.y + h, to.z)) return o
    }
    return null
  }
  return {
    shapes,
    all,
    put,
    arches,
    thread,
    solid,
    collide: solid,
    // Highest ledge under a point, for the clearance readout and landing.
    floor(x, y, z) {
      if (!near(x, z)) return -1
      for (let d = 0.96; d < 60; d += d < 8 ? 0.6 : 2) if (solid(x, y - d, z)) return y - d
      return -1
    },
    getColliders(x, y, z, radius = 40) {
      const out = [],
        seen = new Set()
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const o of near(x + i * G, z + j * G) ?? []) {
            if (seen.has(o) || Math.hypot(o.x - x, o.y - y, o.z - z) > o.r + radius) continue
            seen.add(o)
            const l = o.shape.hull
            const v = l.v,
              verts = new Float32Array(l.nv * 3)
            const cl = Math.cos(o.lean),
              sl = Math.sin(o.lean)
            for (let k = 0; k < l.nv; k++) {
              let a = (v[k * 3] / 32767) * o.shape.half[0] * o.flip,
                b = (v[k * 3 + 1] / 32767) * o.shape.half[1],
                c = (v[k * 3 + 2] / 32767) * o.shape.half[2]
              const t = cl * b - sl * c
              c = sl * b + cl * c
              b = t
              verts[k * 3] = o.x - x + (o.cos * a + o.sin * c) * o.scale
              verts[k * 3 + 1] = o.y - y + b * o.scale
              verts[k * 3 + 2] = o.z - z + (-o.sin * a + o.cos * c) * o.scale
            }
            out.push({
              shape: 'trimesh',
              vertices: verts,
              indices: Uint32Array.from(l.i),
            })
          }
      return out
    },
  }
}
export function addBoulders(stone, plants, world) {
  const p = readPlants(plants),
    [leaf, grid] = terrainGrid[world.quality],
    drawn = drawnHeight(world, leaf / grid),
    random = rng(613),
    out = []
  for (let i = 0; i < p.n; i++) {
    const x = X0 + p.x[i] / 6,
      z = Z0 + p.z[i] / 4,
      // Round and mossy in the old valleys, broken off the cliffs in the high ones.
      shape = stone.shapes.get((highland(x, z) > 0.5 ? 'g' : 'b') + (p.kind[i] % 6))
    const scale = p.s[i] / 256 / (2 * shape.half[0]),
      yaw = random() * 6.283
    // A survey peak may sit metres above the triangle spanning it. Anchor
    // the stone in both surfaces before registering its collision shape.
    const h = shape.half[1] * scale,
      y = Math.min(world.height(x, z), drawn(x, z)) - h * (0.18 + 0.25 * random())
    const o = { shape, x, z, y, yaw, scale: scale * 1.3, lean: 0, flip: 1, cos: Math.cos(yaw), sin: Math.sin(yaw) }
    o.r = Math.hypot(...shape.half) * o.scale
    if (raceClearing(x, z, o.r)) continue
    out.push(o)
    if (o.r > 0.9) stone.put(o)
  }
  stone.all.push(...out)
  return out
}

// An arch can have empty air at its centre. Take supports from its actual
// hull, one low point facing each direction, shared by every instance.
function supports({ hull: { v }, half }) {
  const feet = []
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    let k = 0, best = Infinity
    for (let n = 0; n < v.length; n += 3) {
      const score = v[n + 1] + i * v[n] + j * v[n + 2]
      if (score < best) {
        best = score
        k = n
      }
    }
    for (let a = 0; a < 3; a++) feet.push(v[k + a] / 32767 * half[a])
  }
  return feet
}

// Store 1 for a supported stone, 0 for an unvisited grid. The same bound
// must enclose lowered display copies during broad phase culling.
const MAX_DROP_CM = 65534

// As terrain triangles merge, a ridge can sink clear of a rock. Match
// that change only in the distant copies. Never move a collision proxy
// with the camera. Cache centimetres on demand, one short per rock/level.
export function rockHeight(world, items) {
  const [leaf, grid, reach] = terrainGrid[world.quality],
    coarse = { height: coarseSurvey(world) },
    top = Math.log2(SPAN / leaf),
    levels = Array.from({ length: top }, (_, i) => drawnHeight(i ? coarse : world, leaf / grid * 2 ** (i + 1))),
    drops = new Uint16Array(items.length * top),
    bases = new Map()
  function at(id, o, level) {
    if (!level) return o.y
    const k = id * top + level - 1
    if (!drops[k]) {
      const ground = levels[level - 1]
      let gap
      if (!o.shape.volume) gap = o.y + 0.2 * o.shape.half[1] * o.scale - ground(o.x, o.z)
      else {
        let feet = bases.get(o.shape)
        if (!feet) bases.set(o.shape, feet = supports(o.shape))
        const c = Math.cos(o.lean), s = Math.sin(o.lean)
        gap = Infinity
        for (let k = 0; k < feet.length && gap > 0; k += 3) {
          const u = o.flip * feet[k], v = s * feet[k + 1] + c * feet[k + 2],
            x = o.x + (o.cos * u + o.sin * v) * o.scale,
            z = o.z + (o.cos * v - o.sin * u) * o.scale,
            y = o.y + (c * feet[k + 1] - s * feet[k + 2]) * o.scale
          gap = Math.min(gap, y - ground(x, z))
        }
      }
      drops[k] = 1 + Math.min(MAX_DROP_CM, Math.max(0, Math.ceil(100 * gap)))
    }
    return o.y - (drops[k] - 1) * 0.01
  }
  return (id, distance) => {
    const o = items[id]
    if (distance < reach * 0.6 || o.y <= 0) return o.y
    let level = 0, span = reach
    while (level < top && distance >= 0.94 * span) {
      level++
      span *= 2
    }
    const y = at(id, o, level)
    return level === top || distance < 0.6 * span ? y :
      y + (at(id, o, level + 1) - y) * ((distance / span - 0.6) / 0.34)
  }
}

// A rock a few dozen pixels wide needs few faces. Points that share a cell of
// a coarse grid move to one of their own number, so it is only a new index over
// the vertices that are there. The file stride is six shorts, packed is three.
export function thin(v, index, half, cells, stride = 6, mapped = new Int32Array(v.length / stride).fill(-1)) {
  const cell = (2 * Math.max(...half)) / cells,
    first = new Map(),
    out = [],
    seen = new Set()
  const at = (i) => {
    if (mapped[i] !== -1) return mapped[i]
    let key = 0
    for (let k = 0; k < 3; k++) key = key * 64 + Math.floor(((v[i * stride + k] / 32767) * half[k] + half[k]) / cell + 0.5)
    if (!first.has(key)) first.set(key, i)
    return (mapped[i] = first.get(key))
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = at(index[i]),
      b = at(index[i + 1]),
      c = at(index[i + 2])
    if (a === b || b === c || a === c) continue
    const least = Math.min(a, b, c),
      most = Math.max(a, b, c),
      key = (least * 65536 + most) * 65536 + a + b + c - least - most
    if (seen.has(key)) continue
    seen.add(key)
    out.push(a, b, c)
  }
  return new Uint16Array(out)
}

// Below a few pixels, keep the same stone, with the same surface light and
// silhouette, in a single instanced draw for the whole slope. Collapse the
// fourth copy onto this one's vertices before changing batches. The two
// lists agree at the hand-off and neither needs a second, blended draw.
function screeRow(g, half) {
  const { position, facing, cavityAt } = g.attributes,
    target = new Int32Array(position.count).fill(-1),
    index = thin(position.array, g.index.array, half, 3, 3, target),
    xyz = new Int16Array(position.count * 3),
    light = new Int8Array(position.count * 4)
  for (let i = 0; i < target.length; i++) {
    const j = target[i]
    if (j < 0) continue
    for (let k = 0; k < 3; k++) xyz[i * 3 + k] = position.array[j * 3 + k]
    for (let k = 0; k < 4; k++) light[i * 4 + k] = facing.data.array[j * 4 + k]
  }
  g.setAttribute('farPosition', new T.BufferAttribute(xyz, 3, true))
  g.setAttribute('farFacing', new T.BufferAttribute(light, 4, true))
  // Two texels per triangle corner, in local metres before instance scaling.
  const row = new Float32Array(index.length * 8),
    r = Math.hypot(...half)
  for (let k = 0; k < index.length; k++) {
    const i = index[k]
    row.set([position.getX(i) * half[0], position.getY(i) * half[1], position.getZ(i) * half[2], r,
      facing.getX(i), facing.getY(i), facing.getZ(i), cavityAt.getX(i)], k * 8)
  }
  return row
}

function screeGeometry(rows) {
  // Unused triangles in shorter rows have three identical vertices.
  const width = Math.max(...rows.map(row => row.length)) / 4,
    data = new Float32Array(width * rows.length * 4),
    texture = new T.DataTexture(data, width, rows.length, T.RGBAFormat, T.FloatType),
    g = new T.InstancedBufferGeometry()
  rows.forEach((row, i) => data.set(row, width * i * 4))
  texture.needsUpdate = true
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(width / 2 * 3), 3))
  return { g, texture }
}

// Three uploads one buffer for each typed view. Strip padding and keep
// normals and occlusion together so the same 12 bytes aren't uploaded twice.
function fillCopy(g, mesh, lighting) {
  g.setAttribute('position', new T.BufferAttribute(mesh.v, 3, true))
  g.setAttribute('facing', new T.InterleavedBufferAttribute(lighting, 3, 0, true))
  g.setAttribute('cavityAt', new T.InterleavedBufferAttribute(lighting, 1, 3, true))
  g.setIndex(new T.BufferAttribute(mesh.i, 1))
}

export function rockCopies(bytes, shape) {
  const levels = shape.lods.map((l, i) => {
    const g = new T.InstancedBufferGeometry()
    if (l.page) return g
    const mesh = i === Math.min(1, shape.lods.length - 1) ? shape.hull : rockMesh(bytes, l),
      raw = new Int8Array(bytes.buffer, bytes.byteOffset + l.v, l.nv * 12),
      lighting = new T.InterleavedBuffer(new Int8Array(l.nv * 4), 4)
    for (let j = 0; j < l.nv; j++)
      for (let k = 0; k < 4; k++) lighting.array[j * 4 + k] = raw[j * 12 + 8 + k]
    fillCopy(g, mesh, lighting)
    return g
  })
  // These two levels live and retire together. Only their triangle lists
  // and per-frame instance buffers differ.
  const coarse = levels.at(-1),
    distant = new T.InstancedBufferGeometry()
  for (const [name, attr] of Object.entries(coarse.attributes)) distant.setAttribute(name, attr)
  distant.setIndex(new T.BufferAttribute(thin(coarse.attributes.position.array, coarse.index.array, shape.half, 9, 3), 1))
  levels.push(distant)
  return levels
}
// Which of the four copies of a rock to draw: d metres away, r its radius.
export function copyFor(d, r, sharp) {
  const q = (d - r * 0.6) / (r + 1.5)
  return q < sharp / 12 ? 0 : q < sharp / 2.4 ? 1 : r > d * 0.028 ? 2 : 3
}

// One request serves all copies of this formation. Include the entire area
// around both positions, even behind the camera for an instant rear view.
// The ubiquitous small boulders are already resident and never scanned here.
function rockPage(l, items, { g, mesh }, sharp, stream) {
  const install = (bytes) => {
    const data = bytes.lighting ? bytes : expandRock(bytes, l)
    fillCopy(g, data, new T.InterleavedBuffer(data.lighting, 4))
    release(g, ['place', 'pose'])
  }
  const evict = () => {
    // Keep the mesh and dynamic instance list registered with the scene and
    // shadow passes. Only the optional copy owns these GPU buffers.
    mesh.visible = false
    g.instanceCount = 0
    g.dispose()
    g.setIndex(null)
    for (const attr of ['position', 'facing', 'cavityAt']) g.deleteAttribute(attr)
    g.boundingSphere = null
  }
  return (eye) => {
    let priority = Infinity
    const { ahead, lead } = stream
    for (const o of items) {
      // Order a second or more before the original finest-copy switch.
      const range = (0.6 * o.r + (o.r + 1.5) * sharp / 12 + 135) ** 2,
        d = eye.distanceToSquared(o),
        p = (o.x - ahead.x) ** 2 + (o.y - ahead.y) ** 2 + (o.z - ahead.z) ** 2
      if (d < range || p < range)
        priority = Math.min(priority, Math.sqrt(Math.min(d, p)) - o.r + (d < range ? 0 : 100))
      else if (lead) {
        // Also cover the space between the two forecasts on a fast dive,
        // behind requests for detail already visible or about to be needed.
        const x = o.x - eye.x, y = o.y - eye.y, z = o.z - eye.z,
          along = x * lead.x + y * lead.y + z * lead.z
        if (along <= 0) continue
        const fraction = Math.min(1, along / (lead.x ** 2 + lead.y ** 2 + lead.z ** 2)),
          closest = (x - fraction * lead.x) ** 2 + (y - fraction * lead.y) ** 2 + (z - fraction * lead.z) ** 2
        if (closest < range) priority = Math.min(priority, Math.sqrt(d) - o.r + 260)
      }
    }
    if (priority < Infinity) stream.want(l.page, priority, install, evict, l)
  }
}

// A separate broad phase for drawing. Each box encloses the shifted
// display spheres as well as their origins. Keep the 90 m exception for
// nearby shadows, and keep the file order even when a draw list fills.
function rockBlocks(items, batches) {
  const grid = new Map(),
    corner = new T.Vector3(),
    marked = new Uint32Array(Math.ceil(items.length / 32))
  for (let i = 0; i < items.length; i++) {
    const o = items[i],
      key = Math.floor(o.x / 320) * 4096 + Math.floor(o.z / 320)
    let block = grid.get(key)
    if (!block) {
      block = { box: new T.Box3(), ids: [], reach: 0 }
      grid.set(key, block)
    }
    block.box.min.min(corner.set(o.x - o.r, o.y - o.r, o.z - o.r))
    block.box.max.max(corner.set(o.x + o.r, o.y + o.r + o.shape.half[1] * o.scale * 0.5, o.z + o.r))
    block.ids.push(i)
    block.reach = Math.max(block.reach, o.r / batches[i].small)
  }
  const blocks = [...grid.values()], display = new T.Box3()
  return (eye, frustum) => {
    marked.fill(0)
    for (const block of blocks) {
      const d = block.box.distanceToPoint(eye)
      if (d > block.reach) continue
      if (d > 90) {
        display.copy(block.box)
        display.min.y -= MAX_DROP_CM * 0.01
        if (!frustum.intersectsBox(display)) continue
      }
      for (const id of block.ids) marked[id >>> 5] |= 1 << (id & 31)
    }
    return marked
  }
}

export async function addCrags(scene, world, maps, shadows, read, stream) {
  const quality = world.quality
  let [bytes, table, plants] = await Promise.all([
    read('stone.bin').then(gunzip),
    read('stone.json').then((b) => JSON.parse(new TextDecoder().decode(b))),
    read('rocks.bin').then(gunzip),
  ])
  const stone = readStone(bytes, table)
  addBoulders(stone, plants, world)
  const uniforms = {
    ...air,
    ...shadows.uniforms,
    ...maps.survey,
    detail: { value: maps.detail },
    relief: { value: maps.relief },
    ground: { value: maps.ground },
    slopes: { value: null },
  }
  const vertex = `
    attribute vec4 place,pose;attribute vec3 facing;attribute float cavityAt;
    varying vec3 P,N;varying float cave,foot,rise,small;
    ${surveyGLSL}
    vec3 swing(vec3 v){float c=cos(pose.y),s=sin(pose.y);v=vec3(v.x,c*v.y-s*v.z,s*v.y+c*v.z);c=cos(pose.x);s=sin(pose.x);return vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z);}
    uniform vec3 halfSize;
    #ifdef SCREE
    uniform highp sampler2D stones;
    #elif defined(COLLAPSE)
    attribute vec3 farPosition;attribute vec4 farFacing;flat varying float collapse;
    #endif
    void main(){
      #ifdef SCREE
      ivec2 cell=ivec2(2*gl_VertexID,int(pose.w));
      vec4 rock=texelFetch(stones,cell,0),light=texelFetch(stones,cell+ivec2(1,0),0);
      #elif defined(COLLAPSE)
      collapse=pose.w;
      vec4 rock=vec4(mix(position,farPosition,pose.w)*halfSize,length(halfSize));
      vec4 light=mix(vec4(facing,cavityAt),farFacing,pose.w);
      #else
      vec4 rock=vec4(position*halfSize,length(halfSize)),light=vec4(facing,cavityAt);
      #endif
      vec3 side=vec3(pose.z,1.,1.),v=rock.xyz*side;
      P=place.xyz+swing(v)*place.w;N=swing(light.xyz*side);
      rise=P.y-groundAt(P.xz,false);cave=light.w;foot=v.y*place.w;
      small=1.-smoothstep(7.,12.,rock.w*place.w);
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`
  const fragment = `
    varying vec3 P,N;varying float cave,foot,rise;uniform sampler2D ground;
    #ifndef WALL
    varying float small;
    #endif
    #ifdef WALL
    varying vec3 S;varying float proud,seen;
    #endif
    ${airGLSL}${surfaceGLSL}${iceGLSL}${shadows.glsl}
    #ifndef FACET
    #define FACET .8
    #endif
    #ifdef COLLAPSE
    flat varying float collapse;
    #endif
    #if defined(SCREE) || defined(COLLAPSE)
    // A distant stone fills only a few pixels. Average the small facets
    // with their surroundings so a single bright face cannot flash white.
    // Both batches use this exact light at the end of the morph.
    vec3 screeLight(){
      vec3 soil=textureLod(ground,nearAt(P.xz),2.5).rgb;
      vec3 stone=mix(vec3(.115,.111,.105),soil,.62);
      float snow=max(frostAt(P.xz),smoothstep(2080.,2260.,P.y)*(1.-redAt(P.xz))*(1.-highAt(P.xz)));
      stone=mix(stone,vec3(.55,.59,.66),snow*.77);
      vec3 n=normalize(vec3(0.,1.,0.)+.52*N);
      return lit(stone,n,P,siteLight(P.xz),.74,.66+.22*cave,cameraPosition,.93);
    }
    #endif
    void main(){
      #ifdef SCREE
      vec3 c=screeLight();
      #else
      #ifdef WALL
      if(seen<-.05)discard;
      #endif
      vec3 n=normalize(N);float dist=distance(P,cameraPosition),cavity=.5;
      #ifndef WALL
      // The simpler a copy, the more of its faces lie folded over, with a normal
      // that looks into the rock. Whatever he sees faces him, or a rock would
      // brighten when the finest copy takes over.
      vec3 to=(cameraPosition-P)/dist;float in_=dot(n,to);if(in_<.12)n=normalize(n+(.12-in_)*1.5*to);
      #endif
      #if !defined(ICY)&&!defined(WALL)
      // Rock breaks in planes. Its faces are flat up to the edge, not rounded off.
      vec3 plane=cross(dFdx(P),dFdy(P));plane*=sign(dot(plane,to))/max(length(plane),1e-9);
      n=normalize(mix(n,plane,FACET*(1.-smoothstep(240.,700.,dist))));
      #endif
      vec3 flatN=n;
      #ifdef ICY
      vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;float dimple;vec3 m=n;wrapStone(7.,P/vec3(11.,8.,11.),w,m,.8,dimple);
      if(dist<150.){vec3 k=m;float q;wrapStone(7.,P/2.9+.4,w,k,.5,q);m=normalize(mix(m,k,1.-smoothstep(60.,150.,dist)));}
      n=m;cavity=dimple;vec3 grain=vec3(1.),base=iceAt(P*1.7,dimple)*1.15;
      #elif defined(WALL)
      vec3 wall=normalize(S),grain=vec3(1.),base=strata(P,wall);float face=faceAt(dist),split_=step(.99,highAt(P.xz));
      if(split_>0.)grain=fractured(P,n,dist,rocksAt(P.xz).y,cavity);else{
      if(face>0.)grain=cliffStone(P,wall,n,dist,cavity);
      if(face<1.){vec3 m=flatN;float q;vec3 e=stone(P,m,dist,q);grain=mix(e,grain,face);n=normalize(mix(m,n,face));cavity=mix(q,cavity,face);}
      }
      #else
      vec3 grain,base=strata(P,flatN);
      if(small<.5&&highAt(P.xz)>.99)grain=fractured(P,n,dist,rocksAt(P.xz).y,cavity);else grain=brokenStone(P,n,dist,small,cavity);
      #endif
      float alp=highAt(P.xz);
      #ifdef WALL
      if(split_<.5)grain=mix(grain,vec3(1.),alp>.01?alp*mix(.26,.52,rocksAt(P.xz).y):0.);
      #endif
      vec3 albedo=base*grain;
      // Turf and moss settle where soil can lie.
      vec2 st=nearAt(P.xz);vec3 soil=textureLod(ground,st,2.5).rgb;
      float speck=texture2D(drift,P.xz/7.).g-.5+(texture2D(drift,P.xz/1.7).a-.5)*.7;
      float k=smoothstep(.55,.95,mix(flatN.y,n.y,.6)+(cavity-.5)*.45+speck*.65);
      float red=redAt(P.xz),high=alp,green=step(soil.r,soil.g)*k*(1.-smoothstep(1700.+1500.*high,2100.+1500.*high,P.y))*(1.-red)*(1.-step(.3,frostland(P.xz)));
      albedo=mix(albedo,mix(soil,vec3(.085,.098,.040),.5)*tone(2.,P.xz/3.1),green*.8);
      // Soil, turf and rubble bank up against the foot of the rock.
      float bank=1.-smoothstep(.2,2.6,rise+speck*2.6);albedo=mix(albedo,soil*mix(vec3(1.),tone(4.,P.xz/6.),.6),bank*.85);n=normalize(mix(n,normalize(n+vec3(0.,.8,0.)),bank*.6));
      albedo=mix(albedo,vec3(.8,.83,.88),k*(1.-red)*(1.-high)*smoothstep(2080.,2260.,P.y+90.*(texture2D(drift,P.xz/70.).r-.5)));
      float white=frostAt(P.xz);
      #ifdef WALL
      float gr=grainAt(P.xz),lies=ledgeSnow(P,white),shelf=shelfAt(P,wall.y,(split_>.5?0.:n.y-flatN.y)+max(flatN.y-wall.y,0.)*.6,gr,red,white);
      albedo=mix(albedo,shelfTone(gr,lies)*mix(grain,vec3(1.),lies*.8),shelf*shelfCover(red,lies));n=normalize(mix(n,vec3(0.,1.,0.),shelf*.35));
      #endif
      if(white>.01){
        // Snow on every ledge, rime on the faces that look into the wind.
        float lie=smoothstep(.38,.62,mix(flatN.y,n.y,.55)+(cavity-.5)*.30+speck*.40),rime=0.;
        #ifdef ICY
        lie=smoothstep(.50,.72,flatN.y+speck*.35);
        #else
        rime=smoothstep(.55,.95,dot(n,normalize(vec3(-.7,.25,.6)))+(texture2D(drift,P.xz/9.+P.y/7.).a-.5)*1.1)*.5;
        #endif
        albedo=mix(albedo,vec3(.62,.67,.74),white*max(max(lie,rime),bank));n=normalize(mix(n,normalize(flatN+vec3(0.,.6,0.)),white*lie*.6));
      }
      vec3 site=siteLight(P.xz);
      #ifndef WALL
      // Tall stone stands clear of the canopy that shades the survey.
      float up_=foot+9.*(texture2D(drift,(P.xz+P.y*vec2(.4,-.3))/31.).g-.5)+4.*(texture2D(drift,(P.xz+P.y*vec2(-.5,.6))/7.3).b-.5);
      site.x=max(site.x,smoothstep(1.,18.,up_)*smoothstep(.15,.85,texture2D(lightMap,st+sunDir.xz*.0012).x+smoothstep(6.,27.,up_)));
      #endif
      #ifdef WALL
      // Where the net dips into the hill, the hill may not throw its shade on it.
      float shadow=ridgeShade(P+normalize(S)*max(0.,1.1-proud),flatN,dist);
      #else
      float shadow=ridgeShade(P,flatN,dist);
      #endif
      float ao=mix(.32,1.,cave)*(.66+.62*cavity)*(.66+.34*smoothstep(-1.,5.,foot));
      // Up here the walls are painted in full light, so the crags on them are too.
      ao=mix(ao,.95*mix(.55,1.,cave)*(.7+.6*cavity),high*.75);
      #ifdef WALL
      // As bright as the painted face behind it, on the average.
      ao=(.52+.85*cavity)*mix(mix(.42,.72,high),1.28,cave);
      #endif
      float rough=.74;
      #ifdef ICY
      rough=.12;ao=mix(ao,1.,.35);
      #endif
      vec3 c=lit(albedo,n,P,site,shadow*smoothstep(-.02,.14,dot(flatN,sunDir)),clamp(ao,.2,1.15),cameraPosition,rough);
      #ifdef ICY
      // Sun on the far side comes through, and the hollows glow blue.
      vec3 v=normalize(cameraPosition-P);float bare=1.-smoothstep(.35,.65,flatN.y);
      c+=bare*iceAt(P*1.7,dimple)*vec3(.35,.85,1.1)*(site.x*(.55*max(-dot(flatN,sunDir),0.)+.22)+.22*site.y)*(1.3-.6*cave);
      c+=bare*skyColor*site.y*.45*pow(1.-max(dot(n,v),0.),4.);
      #endif
      #ifdef COLLAPSE
      if(collapse>0.)c=mix(c,screeLight(),collapse);
      #endif
      #endif
      gl_FragColor=vec4(haze(c,P,cameraPosition),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  const depth = `void main(){gl_FragColor=vec4(1.);}`
  const groups = new Map(),
    pages = [],
    sharp = [72, 84, 110, 150][quality],
    icy = new Set(['serac', 'seracs', 'icearch', 'icering', 'curtain', 'cathedral', 'wave', 'lattice', 'sail', 'spikes'])
  const rows = [], draws = []
  function surface(own, defines = {}) {
    return {
      material: new T.ShaderMaterial({ uniforms: own, defines: { LEVEL: quality, ...defines }, vertexShader: vertex, fragmentShader: fragment, side: T.DoubleSide }),
      shadowMaterial: new T.ShaderMaterial({ uniforms: own, defines, vertexShader: vertex, fragmentShader: depth, side: T.DoubleSide }),
    }
  }
  function batch(g, name, capacity, { material, shadowMaterial }) {
    const list = new T.InstancedInterleavedBuffer(new Float32Array(capacity * 8), 8)
    list.setUsage(T.DynamicDrawUsage)
    g.setAttribute('place', new T.InterleavedBufferAttribute(list, 4, 0))
    g.setAttribute('pose', new T.InterleavedBufferAttribute(list, 4, 4))
    if (g.attributes.position) release(g, ['place', 'pose'])
    const mesh = new T.Mesh(g, material)
    mesh.visible = false
    g.instanceCount = 0
    mesh.name = 'Stone ' + name
    mesh.layers.enable(MIRRORED)
    mesh.frustumCulled = false
    mesh.renderOrder = 0
    scene.add(mesh)
    shadows.add(mesh, shadowMaterial, 2)
    const draw = { mesh, g, list, n: 0, cap: list.count }
    draws.push(draw)
    return draw
  }
  let capacity = 0
  const dressing = new Set(['crag', 'ledge', 'face'])
  for (const shape of stone.shapes.values()) {
    const items = stone.all.filter((o) => o.shape === shape),
      own = { ...uniforms, halfSize: { value: new T.Vector3(...shape.half) } },
      copies = rockCopies(bytes, shape),
      small = dressing.has(shape.name) || /^[gb]\d$/.test(shape.name),
      row = small ? rows.push(screeRow(copies.at(-1), shape.half)) - 1 : -1
    if (small) capacity += items.length
    const finish = surface(own, icy.has(shape.name) ? { ICY: 1 } : {}),
      levels = copies.map((g, i) => batch(g, shape.name, Math.min(items.length, 1200),
        small && i === 3 ? surface(own, { COLLAPSE: 1 }) : finish))
    levels.row = row
    groups.set(shape, levels)
    if (stream && shape.lods[0].page) pages.push(rockPage(shape.lods[0], items, levels[0], sharp, stream))
  }
  const { g, texture } = screeGeometry(rows),
    scree = batch(g, 'scree', capacity, surface({ ...uniforms, stones: { value: texture } }, { SCREE: 1 }))
  // No render or collision array retains the unpacked source.
  bytes = plants = null
  const frustum = new T.Frustum(),
    m = new T.Matrix4(),
    ball = new T.Sphere()
  // At 250 km/h a rock 100 m off is next to him in a second and a half, so it
  // has to be the finished one long before that.
  const least = [0.0028, 0.0022, 0.0015, 0.001][quality],
    batches = stone.all.map((o) => groups.get(o.shape))
  // Halve the former angular limits. At the old cut-off even the most
  // distant copy is fully present. Only sub-pixel stones taper away.
  for (const [shape, levels] of groups) levels.small = levels.row < 0 ? least : least * (dressing.has(shape.name) ? 0.825 : 0.5)
  const blocks = rockBlocks(stone.all, batches), visibleHeight = rockHeight(world, stone.all)
  return {
    ...stone,
    uniforms,
    fragment,
    update(camera) {
      m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(m)
      const eye = camera.position
      for (const page of pages) page(eye)
      const marked = blocks(eye, frustum)
      for (const l of draws) l.n = 0
      for (let k = 0; k < marked.length; k++)
        for (let word = marked[k]; word; word &= word - 1) {
          const id = k * 32 + 31 - Math.clz32(word & -word),
            o = stone.all[id],
            levels = batches[id],
            d = Math.sqrt(eye.distanceToSquared(o)),
            span = o.r / d
          if (span < levels.small) continue
          const y = visibleHeight(id, d)
          ball.center.set(o.x, y + o.shape.half[1] * o.scale * 0.5, o.z)
          ball.radius = o.r
          if (d > 90 + o.r && !frustum.intersectsSphere(ball)) continue
          // Even a pebble with a very short detailed range must pass
          // through the collapsing copy before entering the scree batch.
          const lod = levels.row >= 0 && span < 0.011 ? 3 : copyFor(d, o.r, sharp),
            collapse = levels.row >= 0 && lod === 3,
            far = collapse && span < 0.007,
            l = far ? scree : levels[lod === 0 && !levels[0].g.index ? 1 : lod]
          if (l.n >= l.cap) continue
          const a = l.list.array, at = 8 * l.n++
          a[at] = o.x
          a[at + 1] = y
          a[at + 2] = o.z
          a[at + 3] = o.scale * (far ? smooth(levels.small, levels.small * 1.85, span) : 1)
          a[at + 4] = o.yaw
          a[at + 5] = o.lean
          a[at + 6] = o.flip
          a[at + 7] = far ? levels.row : collapse ? 1 - smooth(0.007, 0.011, span) : 0
        }
      for (const l of draws) {
        l.g.instanceCount = l.n
        l.mesh.visible = l.n > 0
        if (!l.n) continue
        l.list.clearUpdateRanges()
        l.list.addUpdateRange(0, l.n * 8)
        l.list.needsUpdate = true
      }
    },
  }
}
