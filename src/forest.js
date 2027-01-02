import { buildNow, buildInSlices } from './build-steps.js'
import * as T from 'three'
import { raceClearing, centre, widthAt } from './park-grade.js'
import { brushwood } from './branches.js'
import { glades, thinGlades } from './glades.js'
import kinds from './trees.json' with { type: 'json' }
import { CELLS, DEEP, NEAR_STEP, ROWS, SPAN, X0, Z0, gunzip, clamp, highland } from './world.js'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { surfaceGLSL, terrainGrid } from './ground.js'
import { MIRRORED } from './mirror.js'
import { ICE } from './hollows.js'

// 310,000 planted trees. Far ones are photographs taken from 64 directions
// and blended by view angle; near ones are cards laid along every bough.
const STRIDE = 8
const BLOCK = 640
const NEAR_CELL = 40
// Planted species to grown variants.
const variants = [[0, 1, 1, 2], [3, 4, 3, 1], [5, 6], [8, 9], [10], [7], [11]]
const hash = (n) => {
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d)
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39)
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296
}
export function readPlants(bytes) {
  const n = bytes.length / 8,
    u16 = (at) => {
      const out = new Uint16Array(n)
      for (let i = 0; i < n; i++) out[i] = bytes[at + i] | (bytes[at + n + i] << 8)
      return out
    }
  const x = u16(0),
    z = u16(2 * n),
    s = u16(4 * n)
  for (let i = 1; i < n; i++) {
    x[i] += x[i - 1]
    z[i] += z[i - 1]
  }
  return { n, x, z, s, kind: bytes.subarray(6 * n, 7 * n), light: bytes.subarray(7 * n, 8 * n) }
}

// A coarser grid cuts the point off a sharp crest. Sample four offsets
// at this scale and reuse the scratch pair for the deepest and mean cut.
const cut = [0, 0]
function cutOff(near, x, z, y, N) {
  const u = ((x - X0) / SPAN) * CELLS - 0.5,
    v = ((z - Z0) / DEEP) * ROWS - 0.5
  let low = Infinity,
    all = 0
  for (let p = 0; p < N; p += N / 2)
    for (let q = 0; q < N; q += N / 2) {
      const i = clamp(Math.floor((u - p) / N) * N + p, 0, CELLS - 1 - N),
        j = clamp(Math.floor((v - q) / N) * N + q, 0, ROWS - 1 - N),
        a = (u - i) / N,
        b = (v - j) / N,
        k = j * CELLS + i
      const h = (near[k] * (1 - a) + near[k + N] * a) * (1 - b) + (near[k + N * CELLS] * (1 - a) + near[k + N * CELLS + N] * a) * b
      low = Math.min(low, h)
      all += h / 4
    }
  cut[0] = Math.max(0, y - (low * NEAR_STEP - 512))
  cut[1] = Math.max(0, y - (all * NEAR_STEP - 512))
  return cut
}

// Shared by flight, walking and snow sports. Only a direct hit on wood
// stops the player. Account for shoulders and the taper of the trunk.
export function plantForest(world, bytes, quality, trails) {
  return buildNow(plantSteps(world, bytes, quality, trails))
}
function* plantSteps(world, bytes, quality, trails = []) {
  const p = readPlants(bytes),
    keep = [0.34, 0.62, 0.92, 1][quality],
    // The woods of the Fourteeners are what he flies through: nearly all of them.
    thick = [0.62, 0.8, 0.96, 1][quality]
  const blocks = SPAN / BLOCK,
    lists = Array.from({ length: (blocks * DEEP) / BLOCK }, () => [])
  const thin = thinGlades()
  for (let i = 0; i < p.n; i++) {
    if (!(i % 8192)) yield .25 * i / p.n
    const x = X0 + p.x[i] / 6, z = Z0 + p.z[i] / 4
    if (raceClearing(x, z)) continue
    const height = thin(x, z, p.s[i] / 256)
    if (height < 0) continue
    if (height) p.s[i] = Math.round(height * 256)
    const luck = hash(i * 7 + 3)
    if (!height && luck > keep && (luck > thick || highland(x, z) < 0.5)) continue
    lists[Math.floor(p.z[i] / 4 / BLOCK) * blocks + Math.floor(p.x[i] / 6 / BLOCK)].push(i)
  }
  // Groups of young firs poke out of drifts on the shoulders. Keep them
  // with their forest neighbours for lighting, culling and branch contact.
  const tips = [], buried = new Set()
  for (let j = 0, q = 168; q < 2780; j++, q += 26 + hash(j + 823) * 37) {
    for (const side of [-1, 1]) {
      if (q < 867 && side < 0 && q > 290) continue // pipe deck
      const edge = q < 713 ? (side > 0 ? 35 : 38) : widthAt(q) - 1.5
      const id = 10543 + j * 71 + side * 13
      for (let i = 0; i < 2 + hash(id) * 3; i++) {
        const n = id + i * 7, d = q + 2.4 * i + hash(n + 2)
        const size = 2.45 + 1.7 * hash(n + 4)
        const x = centre(d) + side * (edge + hash(n + 5) * 4.3), z = -1338 - d
        if (Math.abs(world.height(x + 1, z) - world.height(x - 1, z)) > 2.4) continue
        if (glades.some(g => z < g.start.z + g.spacing && z > g.points.at(-1)[1] - g.spacing &&
          Math.abs(x - g.centre(g.start.z-z)) < g.half + g.spacing + 8)) continue
        const id_ = -tips.push({ x, z, size, low: size * (0.34 + 0.15 * hash(n + 3)) })
        lists[Math.floor((z - Z0) / BLOCK) * blocks + Math.floor((x - X0) / BLOCK)].push(id_)
      }
    }
  }
  // Young firs in sheltered groups above the timberline. Leave windows
  // to the valley and keep the full spread of the boughs off the landings.
  // These are real trunks, retained with their shadows at every setting.
  const stands = [
    [9, -17, 26, 37, -46, -59, 67, 89, -109],
    [-9, 15, -28, -39, 53, -68, 75, 94, -106],
    [5, 11, -16, 18, 21, 25, 31, 37, 39, -43, 49, 52, 60, 67, -73, 79, 91, -97, 104, 125, -128, 143, 154],
  ]
  for (const [course, { points }] of trails.entries()) {
    for (const anchor of stands[course] ?? []) {
      const i = Math.abs(anchor)
      if (!points[i + 1]) continue
      const [a, b] = points[i - 1], [u, v] = points[i + 1]
      const len = Math.hypot(u - a, v - b), dx = (u - a) / len, dz = (v - b) / len
      const id = i * 41 + 317 * course
      for (let j = 0; j < 3 + hash(id) * 4; j++) {
        const seed = id + j * 6, d = (j - 2) * 3.4 + hash(seed + 1)
        const side = Math.sign(anchor) * (6.7 + hash(seed + 2) * (j < 2 ? 3.5 : 12))
        const x = points[i][0] + d * dx + side * dz, z = points[i][1] + d * dz - side * dx
        const slope = Math.hypot(world.height(x + 1, z) - world.height(x - 1, z),
          world.height(x, z + 1) - world.height(x, z - 1)) / 2
        if (slope > 1.12) continue
        const size = (4 + 9 * hash(seed + 3)) * (1 - 0.32 * slope)
        const tree = -tips.push({ x, z, size, low: 0 })
        lists[Math.floor((z - Z0) / BLOCK) * blocks + Math.floor((x - X0) / BLOCK)].push(tree)
      }
    }
  }
  const count = lists.reduce((a, l) => a + l.length, 0),
    data = new Float32Array(count * STRIDE),
    ranges = []
  let k = 0
  for (let b = 0; b < lists.length; b++) {
    if (!(b % 8)) yield .25 + .75 * b / lists.length
    const list = lists[b]
    if (!list.length) continue
    const start = k,
      box = new T.Box3()
    for (let q = 0; q < list.length; q++) {
      const i = list[q],
        tip = i < 0 && tips[-i - 1],
        x = tip ? tip.x : X0 + p.x[i] / 6,
        z = tip ? tip.z : Z0 + p.z[i] / 4,
        size = tip ? tip.size : p.s[i] / 256,
        o = k * STRIDE
      if (tip?.low) buried.add(o)
      const v = variants[tip ? 0 : p.kind[i]]
      // The willows of the high creeks have no trunk to show: thickets, round and low.
      const low = tip ? tip.low : p.kind[i] === 3 && size < 4.5 && highland(x, z) > 0.5 ? 0.3 * size : 0,
        y = world.height(x, z) - 0.012 * size - 0.1 - low,
        [most, over] = world.near ? cutOff(world.near, x, z, y, 8) : [0, 0]
      if (most > 7 && highland(x, z) > 0.5) continue
      data[o] = x
      data[o + 1] = y
      data[o + 2] = z
      data[o + 3] = size
      data[o + 4] = hash(i * 3 + 1) * 6.2831853
      // A crest can already be cut down on the 20 m grid. Store both
      // drops in the existing attribute, keeping the species in bits 0–3.
      // Only inspect a second grid where there is relief to hide.
      const mid = most > 0.5 ? cutOff(world.near, x, z, y, 4)[0] : 0
      const slope = Math.min(32, Math.ceil(mid * 4))
      const far = Math.min(32, Math.round((over + 0.32 * (most - over)) * 4))
      data[o + 5] = v[Math.floor(hash(i * 5 + 2) * v.length)] + 16 * slope + 1024 * far
      data[o + 6] = tip ? 0.8 + hash(-i) * 0.18 : p.light[i] / 255
      // The fractional part is a stable threshold for each tree. There
      // is no need to sort an entire block to assign it a random rank.
      data[o + 7] = Math.floor(hash(i * 11 + 5) * 255) + hash(i) * .999
      // Enclose even a broad aspen seen from directly overhead.
      const r = size * 0.86
      box.min.set(Math.min(box.min.x, x - r), Math.min(box.min.y, y - 8 - r), Math.min(box.min.z, z - r))
      box.max.set(Math.max(box.max.x, x + r), Math.max(box.max.y, y + 1.1 * size), Math.max(box.max.z, z + r))
      k++
    }
    if (k > start) ranges.push({ start, count: k - start, box })
  }
  const planted = k
  // Compact lists of who stands in each 40 m square.
  const w = SPAN / NEAR_CELL,
    rows = DEEP / NEAR_CELL,
    first = new Uint32Array(w * rows + 1),
    who = new Uint32Array(count)
  const cell = (o) =>
    Math.floor((data[o + 2] - Z0) / NEAR_CELL) * w + Math.floor((data[o] - X0) / NEAR_CELL)
  for (let i = 0; i < planted; i++) first[cell(i * STRIDE) + 1]++
  for (let i = 0; i < w * rows; i++) first[i + 1] += first[i]
  const at = first.slice()
  for (let i = 0; i < planted; i++) who[at[cell(i * STRIDE)]++] = i
  function around(x, z, radius, visit) {
    const a = clamp(Math.floor((x - radius - X0) / NEAR_CELL), 0, w - 1),
      b = clamp(Math.floor((x + radius - X0) / NEAR_CELL), 0, w - 1),
      c = clamp(Math.floor((z - radius - Z0) / NEAR_CELL), 0, rows - 1),
      d = clamp(Math.floor((z + radius - Z0) / NEAR_CELL), 0, rows - 1)
    // A pair of prefix lookups per row bounds the population without
    // visiting individual trees when all species are guaranteed to fit.
    if (!visit) {
      let count = 0
      for (let j = c; j <= d; j++) count += first[j * w + b + 1] - first[j * w + a]
      return count
    }
    for (let j = c; j <= d; j++)
      for (let i = a; i <= b; i++)
        for (let q = first[j * w + i]; q < first[j * w + i + 1]; q++) if (visit(who[q] * STRIDE) === true) return true
    return false
  }
  function collide(x, y, z) {
    return around(x, z, 7, (o) => {
      if (buried.has(o)) return false
      const s = data[o + 3],
        t = (y - data[o + 1]) / s
      if (t < -0.02 || t > 0.97) return false
      const k = kinds[data[o + 5] & 15],
        d2 = (x - data[o]) ** 2 + (z - data[o + 2]) ** 2
      const r = 0.32 + k.trunk * s * (1 - 0.82 * t)
      return d2 < r * r
    })
  }
  // Calls carry from the crowns, including to a pilot gliding just over
  // them. A single tree can host a bird. Denser woods give more cover.
  function habitat(x, y, z, yaw = 0) {
    const range = 82
    let best = range * range, total = 0, east = 0, south = 0
    around(x, z, range, o => {
      const size = data[o + 3]
      if (size < 3 || buried.has(o)) return
      const dx = data[o] - x, dz = data[o + 2] - z, dy = data[o + 1] + size * 0.68 - y
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 >= range * range) return
      total += (1 - d2 / (range * range)) ** 3
      if (d2 >= best) return
      best = d2
      east = dx
      south = dz
    })
    const woods = (1 - Math.sqrt(best) / range) * (0.52 + 0.48 * Math.min(1, total / 7))
    const birdPan = (east * Math.cos(yaw) + south * Math.sin(yaw)) / Math.sqrt(4 + best)
    return { woods, birdPan }
  }
  // A map pin can be safe to stand on but face straight into a fir.
  // Check the nearest crowns at eye level without making them solid.
  function clearView(x, y, z, yaw) {
    const dx = Math.sin(yaw), dz = -Math.cos(yaw)
    return !around(x, z, 10, o => {
      const u = data[o] - x, v = data[o + 2] - z, d = u * dx + v * dz
      if (d <= 0 || d > 7) return false
      const s = data[o + 3], t = (y - data[o + 1]) / s
      if (t < 0 || t > 1) return false
      const k = kinds[data[o + 5] & 15]
      // The outer sprays are sparse. They can frame a view of the slope.
      const width = t < k.base ? k.trunk : k.r * Math.min(0.7, (1 - t) * 1.6)
      return Math.abs(v * dx - u * dz) < 0.36 + s * width
    })
  }
  function getColliders(x, y, z, radius = 20) {
    const out = []
    around(x, z, radius + 5, (o) => {
      if (buried.has(o)) return
      const s = data[o + 3],
        k = kinds[data[o + 5] & 15]
      if (y < data[o + 1] - 60 || y > data[o + 1] + s + 60) return
      // A ragdoll can drop through the leaves too. Keep both halves of
      // the trunk solid without putting an invisible shelf in the crown.
      for (const t of [0.25, 0.75]) out.push({
        x: data[o], y: data[o + 1] + s * t, z: data[o + 2],
        r: k.trunk * s * (1 - 0.82 * t), hy: s * 0.25, shape: 'cylinder',
      })
    })
    return out
  }
  return { data, count: planted, ranges, buried, around, collide, habitat, clearView, getColliders }
}

const look = /* glsl */ `
vec3 foliage(vec3 albedo,vec3 n,vec3 p,float open,float occlusion,float shadow,float tint,float thin,float coverage,float footprint){
  // Every tree is a slightly different green.
  float a=fract(tint*7.31),b=fract(tint*3.17);
  albedo*=mix(vec3(.80,.97,1.04),vec3(1.16,1.05,.80),a*a)*(.74+.46*b);
  float white=frostAt(p.xz);
  // Let distant needles scatter together, keeping the snow and close bark.
  float stand=smoothstep(90.,620.,distance(p,cameraPosition))*(1.-white);
  albedo=mix(albedo,albedo*vec3(.61,.72,.86)+vec3(.004,.005,.005),stand);
  if(white>.01){
    // The cold sky between the boughs turns the shaded needles towards blue.
    // Snow clings to the tips in bunches. Weight the upturned, exposed pads
    // more than any one needle, especially on the distant, rotating cards.
    vec4 pad=texture2D(drift,p.xz/2.3+p.y/1.9)-.5;
    float spray=texture2D(drift,vec2(p.x-p.z,p.y*1.6)/1.3).g-.5;
    float near_=1.-smoothstep(140.,350.,distance(p,cameraPosition));
    float lie=n.y*.86-(thin>.9?.14:-.105)+(occlusion-.60)*.83+(dot(albedo,vec3(.3,.6,.1))-.05)*1.45;
    lie+=near_*(pad.a*1.25+spray*.88)+.17*(b-.5)+.07*max(fresh,0.);
    // On the bark it sticks to the weather side, in long streaks.
    float bark=smoothstep(.0,.016,albedo.r-albedo.g)*step(abs(n.y),.45);
    if(bark>0.)lie=mix(lie,dot(n.xz,vec2(-.62,.78))*.75+(texture2D(drift,vec2(dot(p.xz,vec2(.9,.6)),p.y*.16)/1.7).a-.5)*1.5+(texture2D(drift,p.xz/2.3+p.y/9.).g-.5)*.8-.25,bark);
    // Fine gaps in needles cover only part of a pixel. Temper the
    // sunlit edge to avoid a white flash against dark forest.
    // Integrate several needle tips into one snowy pad once they are smaller
    // than a pixel. Resolve the branch base normally, even inside the grove.
    float soft=footprint*(1.-bark);
    // Below one pixel a bright snow cap shares its footprint with
    // darker needles. Fade its lighting with the outgoing branch as well.
    float load=white*smoothstep(.015-.32*soft,.91+.38*soft,lie)*mix(.36,1.,coverage);
    float outer=smoothstep(.34,.96,occlusion+.13*n.y+near_*pad.g*.34);
    vec3 needles=albedo*vec3(.59,.67,.82)+vec3(.006,.009,.016);
    vec3 cap=mix(vec3(.101,.144,.208),vec3(.486,.557,.653),outer*mix(.46,1.,coverage)*(1.-.16*soft));
    albedo=mix(mix(albedo,needles,white),cap,load*.96);
    thin*=1.-load;
    // Snow rounds the branch and mutes the black-to-white flash as the
    // reverse of a needle card turns towards the camera.
    n=normalize(n+vec3(.07,.34+.50*soft,.03)*load);
  }
  float s=open*shadow*cloudShade(p);
  vec3 v=normalize(cameraPosition-p);
  float l=dot(n,sunDir),front=max(l*.72+.28,0.);front*=front*1.1;
  // Needles glow when the sun is behind them.
  float back=pow(max(dot(-v,sunDir),0.),4.)*.85+max(-l,0.)*.18;
  // Light scatters inside a crown, so its shaded side is never black.
  vec3 c=albedo*sunColor*s*(front*(.16+1.05*occlusion)+back*thin*vec3(1.15,1.2,.55)*occlusion+.10*(.3+.7*occlusion));
  c+=albedo*mix(bounce*1.5,skyColor*1.25,.5+.5*n.y)*(.26+.9*occlusion)*1.85;
  c+=vec3(.045,.05,.052)*s*pow(max(dot(n,normalize(v+sunDir)),0.),14.)*occlusion*(1.-.85*stand);
  if(late.y>.02)c+=albedo*lampLight(p,n)*(.35+.65*occlusion);
  return haze(c,p,cameraPosition);
}
// The round crown of an aspen: deep green inside and underneath, light on the
// side of the sun, in clumps. Side runs from away from the sun (-1) to facing it.
vec3 aspenLeaf(vec3 col,vec3 p,float side,float inner,float tint){
  float bark=smoothstep(.34,.16,(max(col.r,col.g)-col.b)/max(col.g,.01));
  float clump=texture2D(drift,vec2(p.x+p.z*.7,p.y*1.2+p.z*.4)/7.3).a*.55+texture2D(drift,vec2(p.x-p.z,p.y*1.4)/2.9).g*.45-.5;
  float k=smoothstep(-.85,.80,side+clump*2.1);
  // None of them is as blue as a spruce.
  col*=mix(vec3(1.26,1.02,.74),vec3(1.),fract(tint*7.31))*mix(1.,mix(.26,1.16,k)*mix(.58,1.,inner),1.-bark);
  return col*mix(vec3(1.),mix(vec3(.82,1.,1.08),vec3(1.10,1.02,.80),k),1.-bark);
}
float dither(vec2 q){return fract(52.9829189*fract(dot(q,vec2(.06711056,.00583715))));}
`

// Test a complete cross section of the bundle of rays from eye to tree box.
// A single cell below the tallest ray leaves the whole block visible. Avoid
// the survey seam, glacier openings, and the water cut. Include travel between
// checks, sliding terrain vertices and the cubic filter's possible undershoot.
export function ridgeScreen(bounds) {
  if (!bounds) return () => false
  const cell = bounds.block, nx = SPAN / cell, nz = DEEP / cell
  const floor = new Float32Array(nx * nz), out = [0, 0]
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      bounds.range(i, j, 1, out)
      floor[j * nx + i] = out[0] - 0.29 * (out[1] - out[0])
    }
  return (eye, { min, max }) => {
    const distance = Math.hypot((min.x + max.x) / 2 - eye.x, (min.z + max.z) / 2 - eye.z)
    if (distance < 1600 || eye.y < 0) return false
    slices: for (let step = 360; step <= 1080 && step < distance * 0.65; step += 360) {
      const t = step / distance, pad = 160
      const l = eye.x + (min.x - eye.x) * t - pad, r = eye.x + (max.x - eye.x) * t + pad
      const n = eye.z + (min.z - eye.z) * t - pad, s = eye.z + (max.z - eye.z) * t + pad
      if (l < X0 + cell || r >= X0 + SPAN - cell || n < Z0 + cell || s >= Z0 + DEEP - cell) continue
      if (l < ICE.x + ICE.nx && r > ICE.x && n < ICE.z + ICE.nz && s > ICE.z) continue
      const top = Math.max(0, eye.y + (max.y - eye.y) * t) + 32
      const a = Math.floor((l - X0) / cell), b = Math.floor((r - X0) / cell)
      const end = Math.floor((s - Z0) / cell)
      for (let j = Math.floor((n - Z0) / cell); j <= end; j++)
        for (let i = a; i <= b; i++) if (floor[j * nx + i] <= top) continue slices
      return true
    }
    return false
  }
}

// Side views in the bough atlas have an empty strip over the twigs. Clip
// the paired vertices and UVs together, keeping at least 8% of a cell for
// filtering on both atlases. Leave the contact model and top folds alone.
const trim = { 1: .11, 9: .11, 11: .09, 17: .15, 19: .34 }
export function trimCards(raw, fine) {
  const rows = fine ? 4 : 2, step = rows * 5
  const vertices = new Int16Array(raw), uv = new Uint16Array(raw)
  for (let i = 0; i + step * 8 <= uv.length; i += step * 8) {
    if (!vertices[i + 4 * 8 + 3]) break // trunk
    for (let k = i + rows * 24; k < i + step * 8; k += 16) {
      const y = uv[k + 5] * 6 / 65535, row = Math.floor(y + 0.32)
      const edge = trim[row * 4 + Math.floor(uv[k + 4] * 4 / 65535)]
      if (!edge || y >= row + edge) continue
      const v = Math.round((row + edge) * 65535 / 6)
      const t = (v - uv[k + 5]) / (uv[k + 13] - uv[k + 5])
      for (let j = k; j < k + 3; j++) vertices[j] += Math.round((vertices[j + 8] - vertices[j]) * t)
      uv[k + 5] = v
    }
  }
}

export async function addForest(scene, world, maps, shadows, read, bounds, progress) {
  const quality = world.quality
  const [plants, cards] = await Promise.all([
    read('trees.bin').then(gunzip),
    read('boughs.bin').then(gunzip),
  ])
  const forest = await buildInSlices(plantSteps(world, plants, quality, maps.places?.trails), progress)
  const brush = brushwood(forest, cards)
  // How far trees are modelled. A photograph is 128 dots high on Low and
  // Medium and 256 on the others, and it may only take over from a tree where it
  // has a dot for every pixel. Nearer than that it is a blur, and he would see
  // it turn into a tree right in front of him. Then how far the finest ones are
  // used, and how far trees throw live shadows.
  const [near, detail, shade] = [
    [220, 0, 0],
    [270, 30, 75],
    [250, 60, 235],
    [340, 90, 255],
  ][quality]
  const reach = [9000, 12000, 14000, 16000][quality]
  const [leaf, grid, range] = terrainGrid[quality]
  // Metres of camera distance per metre of vertex spacing. Terrain
  // starts merging pairs at 60% of the previous grid's range.
  const metres = grid * range / leaf
  const midReach = Math.max(near + 130, metres * 8.5).toFixed(2)
  const modelRange = new Float32Array(kinds.length).fill(near)
  const rangesGLSL = `uniform float modelRange[${kinds.length}];`
  // A null mask means the WebP pair shares one texture. Reuse that first
  // sample after the discard. Separate masks can still skip colour entirely.
  const packed = maps.treesAlpha === null
  const mask = packed ? 'treeColor' : 'treeAlpha'
  const alpha = packed ? 'a' : 'r'
  const rgb = (sample, uv) => packed ? `${sample}.rgb` : `SEE(treeColor,${uv}).rgb`
  const uniforms = {
    ...air,
    ...shadows.uniforms,
    treeColor: { value: maps.trees },
    treeNormal: { value: maps.treesNormal },
    boughColor: { value: maps.boughs },
    nearLimit: { value: near },
    modelRange: { value: modelRange },
    reach: { value: reach },
    halfHeight: { value: 384 },
  }
  if (!packed) {
    uniforms.treeAlpha = { value: maps.treesAlpha }
    uniforms.boughAlpha = { value: maps.boughsAlpha }
  }
  // --- photographs -------------------------------------------------------
  const buffer = new T.InstancedInterleavedBuffer(forest.data, STRIDE)
  const quad = new T.PlaneGeometry(2, 2)
  // Aspens of one grove are slim and broad.
  const broad = `float broad(float kind,float who){return kind>10.5?.80+.55*fract(floor(who)*.381):1.;}`
  const spin = `vec3 turn(vec3 v,float a){float c=cos(a),s=sin(a);return vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z);}`
  const photo = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    // Keep the opaque depth pass and one draw per block. On Low and Medium
    // blend the last few pixels over the landscape without a second pass.
    blending: quality > 1 ? T.NoBlending : T.CustomBlending,
    blendSrcAlpha: T.OneFactor,
    alphaToCoverage: quality > 1,
    defines: { BLEND: quality > 0 ? 1 : 0 },
    vertexShader: `
    attribute vec4 root,trait;uniform float nearLimit,reach,halfHeight;uniform vec3 clearing;
    varying vec3 P;varying vec3 weight;varying vec2 a,b,c;varying vec4 info;flat varying vec2 slot,ga,gb,gc;varying float fade;flat varying float aspen;
    ${spin}${broad}${rangesGLSL}
    // Undo the camera's position on the view hemisphere.
    vec3 aim(vec2 g){vec2 e=g/7.*2.-1.;vec3 d=vec3((e.x+e.y)*.5,0.,(e.x-e.y)*.5);d.y=1.-abs(d.x)-abs(d.z);return normalize(d);}
    vec2 onto(vec3 d,vec3 cam,vec3 v){
      vec3 r=d.y>.999?vec3(1.,0.,0.):normalize(vec3(d.z,0.,-d.x)),u=cross(d,r),w=v-cam;
      vec3 h=cam-w*dot(cam,d)/dot(w,d);
      return vec2(dot(h,r)/.60,dot(h,u)/1.12)+.5;
    }
    void main(){
      float size=root.w,rank=fract(trait.w);
      float kind=mod(trait.y,16.),away=distance(cameraPosition,root.xyz);
      float mid=mod(floor(trait.y/16.),64.)*.25,far=floor(trait.y/1024.)*.25;
      float cover=min(.55,.075*size)*smoothstep(.3,1.8,mid);
      float sink=(mid+cover)*smoothstep(nearLimit,${midReach},away);
      sink=mix(sink,max(mid,far)+cover,smoothstep(${midReach},${(metres * 18).toFixed(2)},away));
      vec3 center=root.xyz+vec3(0.,size*.5-sink,0.),view=cameraPosition-center;float L=length(view);
      // Use planting rank only for subpixel trees. Every photograph should
      // match its full-size branches when the pilot flies into the grove.
      float footprint=size*projectionMatrix[1][1]*halfHeight/max(L,1.);
      float grow=mix(1.,smoothstep(.08,.54,footprint-rank*.15),smoothstep(2400.,3600.,L));
      float limit=min(nearLimit,modelRange[int(kind)]);
      fade=smoothstep(limit*.74,limit*.88,away);
      grow*=(1.-smoothstep(reach*.86,reach,L))*step(clearing.z,distance(root.xz,clearing.xy));
      if(fade<=0.||grow<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
      vec3 z=view/L,x=normalize(vec3(z.z,0.,-z.x)+vec3(1e-5,0.,0.)),y=cross(z,x);
      vec3 q=(x*position.x*.30+y*position.y*.56);
      center.y-=size*.5*(1.-grow);
      // Filter slender silhouettes across adjacent pixels at distance.
      // Keep the base planted and the full-size crown at the bough handoff.
      float spread=1.+${['.58','.38','.22','.16'][quality]}*(1.-smoothstep(2.,18.,footprint))*smoothstep(nearLimit,nearLimit*2.,L);
      P=center+(q+x*position.x*.30*(broad(kind,trait.w)*spread-1.))*size*grow;aspen=step(10.5,kind);
      vec3 cam=turn(view,-trait.x)/size,v=turn(q,-trait.x);
      vec3 d=normalize(cam);d.y=max(d.y,.015);d/=abs(d.x)+abs(d.y)+abs(d.z);
      vec2 g=clamp((vec2(d.x+d.z,d.x-d.z)*.5+.5)*7.,0.,6.9999),f=fract(g),i=floor(g);
      vec2 g0,g1,g2;
      if(f.x+f.y<1.){g0=i;g1=i+vec2(1.,0.);g2=i+vec2(0.,1.);weight=vec3(1.-f.x-f.y,f.x,f.y);}
      else{g0=i+1.;g1=i+vec2(0.,1.);g2=i+vec2(1.,0.);weight=vec3(f.x+f.y-1.,1.-f.x,1.-f.y);}
      vec2 k=vec2(mod(kind,4.),floor(kind*.25));
      slot=k;
      a=onto(aim(g0),cam,v);b=onto(aim(g1),cam,v);c=onto(aim(g2),cam,v);
      info=vec4(trait.z,trait.w,trait.x,.5+position.y*.56);
      ga=g0;gb=g1;gc=g2;
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`,
    fragmentShader: `
    varying vec3 P;varying vec3 weight;varying vec2 a,b,c;varying vec4 info;flat varying vec2 slot,ga,gb,gc;varying float fade;flat varying float aspen;
    uniform sampler2D treeColor,treeNormal${packed ? '' : ',treeAlpha'};
    ${airGLSL}${look}${spin}
    // Cells are packed eight across, first row on top. Gradients come from
    // the smooth position inside a cell, so its border never smears.
    const vec2 SHEET=vec2(4096.,6144.);
    vec3 unfold(vec2 q){q=q*2.-1.;vec3 v=vec3(q,1.-abs(q.x)-abs(q.y));float t=max(-v.z,0.);v.xy-=vec2(v.x>=0.?t:-t,v.y>=0.?t:-t);return normalize(v);}
    vec2 st(vec2 q,vec2 g){q=clamp(q,.006,.994);return (slot+(g+vec2(q.x,1.-q.y))/8.)/vec2(4.,3.);}
    void main(){
      vec2 dx=dFdx(a)*vec2(1.,-1.)/vec2(32.,24.),dy=dFdy(a)*vec2(1.,-1.)/vec2(32.,24.);
      float width=max(length(dx*SHEET),length(dy*SHEET));
      float keep=min(${quality ? '.62' : '.86'},20./max(width,1.));
      dx*=keep;dy*=keep;
      vec2 A=st(a,ga),B=st(b,gb),C=st(c,gc);
      vec3 w=weight;
      #define SEE(m,q) textureGrad(m,q,dx,dy)
      #if BLEND
        w=w*w;w=w*w*w;w/=w.x+w.y+w.z;
        vec4 q0=SEE(${mask},A),q1=SEE(${mask},B),q2=SEE(${mask},C);
        float s0=q0.${alpha}*w.x,s1=q1.${alpha}*w.y,s2=q2.${alpha}*w.z,t=s0+s1+s2;
        float al=t;
      #else
        vec2 M=w.x>w.y?(w.x>w.z?A:C):(w.y>w.z?B:C);
        vec4 q0=SEE(${mask},M);float al=q0.${alpha};
      #endif
      // Mipmaps thin out needles; widen them again as they shrink.
      // Match the width sampled by textureGrad on the phone.
      float mip=log2(max(1.,width*${quality ? '.62' : 'keep'}));
      al*=1.+.28*min(mip,6.);
      // Only the sampled footprint can cross into the next atlas cell.
      // Letting the guard grow past the gradient cap erases entire crowns.
      vec2 rim=min(a,1.-a)*vec2(128.,256.)/max(1.,width*keep);
      al*=smoothstep(.15,1.1,min(rim.x,rim.y));
      float coverage=${quality ? '1.' : 'smoothstep(.42,1.14,al*fade)'};
      float footprint=${quality ? '0.' : 'smoothstep(.7,3.6,mip)'};
      #ifdef ALPHA_TO_COVERAGE
        float edge=max(fwidth(al),.06);al=clamp((al-.40)/edge+.5,0.,1.);if(al<=.02)discard;
      #else
        // A binary mask turns one-pixel firs on and off during a glide.
        // Blend partial coverage, including the transition to branches.
        float tiny=smoothstep(7.,58.,width);
        al=smoothstep(.29-.20*tiny,.68+.63*tiny,al)*fade;
        if(al<.07)discard;
      #endif
      #ifdef ALPHA_TO_COVERAGE
        al*=clamp(fade*1.25+(dither(gl_FragCoord.xy)-.5)*.25-.125,0.,1.);if(al<=.02)discard;
      #endif
      // Below about three pixels tall a crown fills only part of a pixel.
      // Use its projected width here, independent of the atlas filter cap.
      al*=min(1.,94./max(1.,width));
      #if BLEND
        if(t<.004)discard;
        vec3 col=(${rgb('q0', 'A')}*s0+${rgb('q1', 'B')}*s1+${rgb('q2', 'C')}*s2)/t;
        vec3 h0=SEE(treeNormal,A).rgb,h1=SEE(treeNormal,B).rgb,h2=SEE(treeNormal,C).rgb,n=unfold(h0.xy)*s0+unfold(h1.xy)*s1+unfold(h2.xy)*s2;float ao=(h0.z*s0+h1.z*s1+h2.z*s2)/t;
      #else
        vec3 col=${rgb('q0', 'M')},h0=SEE(treeNormal,M).rgb,n=unfold(h0.xy);float ao=h0.z;
      #endif
      n=normalize(turn(n,info.z));
      // A grove shades its own trunks. From afar they are grey, not white sticks.
      if(aspen>.5){float bark=smoothstep(.34,.16,(max(col.r,col.g)-col.b)/max(col.g,.01));col*=1.-bark*(.30+.36*smoothstep(150.,900.,distance(P,cameraPosition)))*smoothstep(.62,.30,info.w);
        // Across a valley their light green is greyer, and no two clones are quite the same.
        float off=smoothstep(200.,1600.,distance(P,cameraPosition)),clone=texture2D(drift,P.xz/170.).g-.5;col=mix(col,vec3(dot(col,vec3(.3,.6,.1)))*vec3(1.02,1.02,.72),.34*off)*(1.-.10*off)*(1.+vec3(.55,.18,-.1)*clone);
        col=aspenLeaf(col,P,dot(n,sunDir)*.62+(ao-.62)*.5+.10,1.,fract(floor(info.y)/255.));}
      vec3 site=siteLight(P.xz);
      float deep=mix(1.,.56+.44*smoothstep(-.35,.75,info.w),site.z*.8);
      gl_FragColor=vec4(foliage(col,n,P,info.x,ao*deep,1.,fract(floor(info.y)/255.),.8,coverage,footprint),al);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const viewport = new T.Vector4()
  let measured = -1
  photo.onBeforeRender = renderer => {
    if (renderer.info.render.frame === measured) return
    measured = renderer.info.render.frame
    uniforms.halfHeight.value = Math.max(384, renderer.getCurrentViewport(viewport).w * 0.5)
  }
  const blocks = forest.ranges.map(({ start, count, box }) => {
    const g = new T.InstancedBufferGeometry()
    g.index = quad.index
    g.setAttribute('position', quad.attributes.position)
    g.setAttribute('root', new T.InterleavedBufferAttribute(buffer, 4, start * STRIDE))
    g.setAttribute('trait', new T.InterleavedBufferAttribute(buffer, 4, start * STRIDE + 4))
    g.instanceCount = count
    g.boundingBox = box
    g.boundingSphere = box.getBoundingSphere(new T.Sphere())
    const mesh = new T.Mesh(g, photo)
    // The sky draws at 5. A partially covered ridge pixel needs its sky first.
    mesh.renderOrder = quality > 1 ? 3 : 6
    mesh.matrixAutoUpdate = false
    mesh.layers.enable(MIRRORED)
    scene.add(mesh)
    return { mesh, box, visible: true, hidden: false }
  })
  // --- boughs ------------------------------------------------------------
  const boughVertex = `
    attribute vec3 touchAt,deflect;
    attribute vec4 root,trait;attribute vec4 shape;attribute vec2 leaf;attribute vec4 facing;
    varying vec3 P,N,bulk;varying vec2 st;varying vec4 info;varying float open;flat varying float aspen;uniform float airTime;uniform vec3 clearing;
    ${spin}${broad}${rangesGLSL}
    void main(){
      float size=root.w;vec3 v=shape.xyz*1.2;
      vec3 w=turn(v*size,trait.x);w.xz*=broad(mod(trait.y,16.),trait.w);
      float gust=sin(airTime*1.3+root.x*.05+root.z*.07)*.6+sin(airTime*2.9+root.x*.31)*.4;
      float flex=shape.w;
      // Flex grows toward a branch tip. Keep the bark and the far side
      // still, including in the shadow pass, as the touched needles recoil.
      if(dot(deflect,deflect)>0.000001){
        vec3 q=w-touchAt;
        float range=clamp(size*.13,1.35,3.4);
        float bend=1.-smoothstep(.05,1.,dot(q,q)/(range*range));
        // A buried sapling yields along its whole exposed stem.
        float tip=1.-step(0.,touchAt.y);
        w+=deflect*mix(bend*min(1.,flex*4.8),smoothstep(.32,.95,v.y),tip);
      }
      w.xz+=vec2(.8,.6)*(gust*.012*size*v.y*v.y+flex*size*.10*sin(airTime*2.3+trait.x*9.+v.y*31.+v.x*40.)*.16);
      w.y+=flex*size*.018*sin(airTime*1.9+trait.x*5.+v.x*50.+v.z*47.);
      aspen=step(10.5,mod(trait.y,16.));bulk=vec3(w.x/size*5.6,(v.y-.16)*2.4,w.z/size*5.6);
      P=root.xyz+w;N=turn(facing.xyz,trait.x);st=leaf;open=facing.w;
      float limit=modelRange[int(mod(trait.y,16.))];
      // Both representations use the root, even for a tall tree seen from above.
      info=vec4(trait.z,trait.w,v.y,1.-smoothstep(limit*.88,limit,distance(cameraPosition,root.xyz)));
      gl_Position=distance(root.xz,clearing.xy)<clearing.z?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(P,1.);
    }`
  const boughFragment = (depth) => `
    varying vec3 P,N,bulk;varying vec2 st;varying vec4 info;varying float open;flat varying float aspen;uniform sampler2D boughColor${packed ? '' : ',boughAlpha'};
    ${depth ? '' : airGLSL + shadows.glsl + look}
    void main(){
      // The single-sample phone pass needs a slightly wider footprint
      // for the snow on moving boughs. Keep matching colour and cutout mips.
      const float bias=${quality || depth ? '0.' : '.58'};
      vec4 q=texture2D(${packed ? 'boughColor' : 'boughAlpha'},st,bias);float al=q.${alpha};
      ${
        depth
          ? 'if(al<.35)discard;gl_FragColor=vec4(1.);'
          : `
      // A bough right in front of the lens gives way.
      float d=distance(cameraPosition,P),fade=info.w*smoothstep(.9,3.6,d);
      vec2 e=fwidth(st)*vec2(4096.,3072.);float mip=max(0.,log2(max(e.x,e.y)));al*=1.+.22*min(mip,5.);
      float coverage=${quality ? '1.' : 'smoothstep(.42,1.14,al*fade)'};
      float footprint=${quality ? '0.' : 'smoothstep(.7,3.6,mip)'};
      #ifdef ALPHA_TO_COVERAGE
        float edge=max(fwidth(al),.05);al=clamp((al-.40)/edge+.5,0.,1.);if(al<=.02)discard;
      #else
        // Match the photograph fade, except immediately at the lens.
        if(al*(d<3.6 ? 1. : fade)<.42)discard;al=1.;
      #endif
      #ifdef ALPHA_TO_COVERAGE
        al*=clamp(fade*1.25+(dither(gl_FragCoord.xy)-.5)*.25-.125,0.,1.);if(al<=.02)discard;
      #else
        if(d<3.6&&dither(gl_FragCoord.xy)>fade)discard;
      #endif
      vec3 n=normalize(N);
      // Light the side of the card that faces us, keep the crown rounded.
      vec3 face=normalize(cross(dFdx(P),dFdy(P)));if(dot(face,cameraPosition-P)<0.)face=-face;
      n=normalize(n+face*.35);
      vec3 col=${packed ? 'q' : 'texture2D(boughColor,st,bias)'}.rgb;
      if(aspen>.5)col=aspenLeaf(col,P,dot(normalize(bulk+n*.30),sunDir)*1.25-.28,smoothstep(.20,1.05,length(bulk)),fract(floor(info.y)/255.));
      vec3 site=siteLight(P.xz);
      float deep=mix(1.,.56+.44*smoothstep(-.35,.75,info.z),site.z*.8);
      float shadow=ridgeShade(P,n,d);
      gl_FragColor=vec4(foliage(col,n,P,info.x,open*deep,shadow,fract(floor(info.y)/255.),1.,coverage,footprint),al);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>`
      }
    }`
  const card = new T.ShaderMaterial({ uniforms, side: T.DoubleSide, alphaToCoverage: quality > 1, vertexShader: boughVertex, fragmentShader: boughFragment(false) })
  const cardDepth = new T.ShaderMaterial({ uniforms, side: T.DoubleSide, vertexShader: boughVertex, fragmentShader: boughFragment(true) })
  // Room for each species: the finest, those with a shadow, those beyond.
  const room = [
    [0, 0, 340],
    [50, 160, 560],
    [170, 1000, 420],
    [300, 1500, 900],
  ][quality]
  // In dense stands one species (especially aspen) can fill all three
  // buffers. Reserve complete distance rings, independent of view direction,
  // so a turn cannot displace a nearby tree with one on the horizon.
  const capacity = room[0] + room[1] + room[2], bins = near + 2
  const rings = new Uint32Array(kinds.length * bins), totals = new Uint32Array(kinds.length)
  function fitModels(eye) {
    modelRange.fill(near)
    if (forest.around(eye.x, eye.z, near + 1.5) <= capacity) return
    rings.fill(0)
    totals.fill(0)
    const d = forest.data
    forest.around(eye.x, eye.z, near + 1.5, o => {
      const r2 = (d[o] - eye.x) ** 2 + (d[o + 1] - eye.y) ** 2 + (d[o + 2] - eye.z) ** 2
      if (r2 > (near + 1.5) ** 2) return
      const kind = d[o + 5] & 15
      rings[kind * bins + Math.floor(Math.sqrt(r2))]++
      totals[kind]++
    })
    for (let k = 0; k < kinds.length; k++) {
      if (totals[k] <= capacity) continue
      let left = capacity, r = 0
      while ((left -= rings[k * bins + r]) >= 0) r++
      // Retain the 1.5 m movement guard used by the cached instance list.
      modelRange[k] = Math.max(1, r - 1.5)
    }
  }
  // Only nearby, modelled trees need the two contact vectors.
  const stride = STRIDE + 6
  const batches = kinds.map((k) =>
    [k.lods[0], k.lods[1], k.lods[1]].map((l, level) => {
      const cap = room[level]
      if (!cap) return null
      const g = new T.InstancedBufferGeometry(),
        raw = cards.buffer.slice(cards.byteOffset + l.v, cards.byteOffset + l.v + l.nv * 16)
      trimCards(raw, level === 0)
      const i16 = new T.InterleavedBuffer(new Int16Array(raw), 8),
        u16 = new T.InterleavedBuffer(new Uint16Array(raw), 8),
        i8 = new T.InterleavedBuffer(new Int8Array(raw), 16)
      g.setAttribute('shape', new T.InterleavedBufferAttribute(i16, 4, 0, true))
      g.setAttribute('leaf', new T.InterleavedBufferAttribute(u16, 2, 4, true))
      g.setAttribute('facing', new T.InterleavedBufferAttribute(i8, 4, 12, true))
      g.setIndex(new T.BufferAttribute(new Uint16Array(cards.buffer.slice(cards.byteOffset + l.i, cards.byteOffset + l.i + l.ni * 2)), 1))
      const list = new T.InstancedInterleavedBuffer(new Float32Array(cap * stride), stride)
      list.setUsage(T.DynamicDrawUsage)
      g.setAttribute('root', new T.InterleavedBufferAttribute(list, 4, 0))
      g.setAttribute('trait', new T.InterleavedBufferAttribute(list, 4, 4))
      g.setAttribute('touchAt', new T.InterleavedBufferAttribute(list, 3, STRIDE))
      g.setAttribute('deflect', new T.InterleavedBufferAttribute(list, 3, STRIDE + 3))
      const mesh = new T.Mesh(g, card)
      mesh.frustumCulled = false
      mesh.renderOrder = 0
      scene.add(mesh)
      if (level < 2) shadows.add(mesh, cardDepth, 2)
      return { mesh, g, list, cap, n: 0 }
    }),
  )
  const frustum = new T.Frustum(),
    m = new T.Matrix4(),
    sphere = new T.Sphere()
  const blocked = ridgeScreen(bounds), ridgeEye = new T.Vector3(Infinity, 0, 0)
  const lastEye = new T.Vector3(Infinity, 0, 0), lastView = new T.Quaternion(), lens = new T.Matrix4()
  let touched = false
  return {
    ...forest,
    brush,
    // In a lake all trees are photographs, and only those that count.
    mirrored(on, eye) {
      const far = on ? [1700, 2300, 3000, 3600][quality] : reach
      uniforms.nearLimit.value = on ? 0.01 : near
      uniforms.reach.value = far
      for (const b of blocks) b.mesh.visible = on ? b.box.distanceToPoint(eye) < far : b.visible
    },
    update(camera, time) {
      const active = brush.sample(time)
      const eye = camera.position
      m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(m)
      const check = eye.distanceToSquared(ridgeEye) >= 16 ** 2
      if (check) ridgeEye.copy(eye)
      for (const b of blocks) {
        if (check) b.hidden = blocked(eye, b.box)
        // A sphere enclosing a whole stand extends far past the treetops,
        // especially when gliding just above a hillside.
        b.mesh.visible = b.visible = !b.hidden && frustum.intersectsBox(b.box) && b.box.distanceToPoint(eye) < reach
      }
      // Wind stays live in the shader. Keep resampling during branch recoil
      // and on the first clear frame so the last deflection never sticks.
      if (!active.size && !touched && eye.distanceToSquared(lastEye) < 1.5 ** 2 &&
          Math.abs(lastView.dot(camera.quaternion)) > 0.99999 && lens.equals(camera.projectionMatrix)) return
      touched = !!active.size
      lastEye.copy(eye)
      lastView.copy(camera.quaternion)
      lens.copy(camera.projectionMatrix)
      fitModels(eye)
      for (const row of batches) for (const b of row) if (b) b.n = 0
      forest.around(eye.x, eye.z, near + 1.5, (o) => {
        const d = forest.data,
          size = d[o + 3]
        const r2 = (d[o] - eye.x) ** 2 + (d[o + 1] - eye.y) ** 2 + (d[o + 2] - eye.z) ** 2
        const kind = d[o + 5] & 15
        if (r2 >= (modelRange[kind] + 1.5) ** 2) return
        const dist = Math.sqrt(r2)
        sphere.center.set(d[o], d[o + 1] + size * 0.5, d[o + 2])
        sphere.radius = size * 0.6 + 1.5 + dist * .01
        // Trees just out of frame can still throw a shadow into it.
        if (dist > (shade ? 70 : 10) && !frustum.intersectsSphere(sphere)) return
        const row = batches[kind]
        // Never leave one out: its photograph is hidden here as well.
        let k = row[0] && dist < detail * (0.6 + size * 0.02) ? 0 : dist < shade ? 1 : 2
        while (row[k] && row[k].n >= row[k].cap) k++
        const b = row[k] ?? row.find((b) => b && b.n < b.cap)
        if (!b) return
        const dst = b.list.array, at = b.n++ * stride
        for (let i = 0; i < STRIDE; i++) dst[at + i] = d[o + i]
        const hit = active.size && active.get(o)
        if (hit) {
          dst[at + 8] = hit.x
          dst[at + 9] = forest.buried.has(o) ? -1 : hit.y
          dst[at + 10] = hit.z
          dst[at + 11] = hit.dx
          dst[at + 12] = hit.dy
          dst[at + 13] = hit.dz
        } else dst[at + 11] = dst[at + 12] = dst[at + 13] = 0
      })
      for (const row of batches)
        for (const b of row) {
          if (!b) continue
          b.g.instanceCount = b.n
          b.mesh.visible = b.n > 0
          if (!b.n) continue
          b.list.clearUpdateRanges()
          b.list.addUpdateRange(0, b.n * stride)
          b.list.needsUpdate = true
        }
    },
  }
}
