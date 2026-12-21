// Deterministic boreal woodland. All branches, leaves, flowers and blades are
// generated here. The atlas is painted once, before the first frame.
import * as T from 'three'
import { addGroves, crownFade } from './groves.js'
import { addScree, pathCentre } from './scree.js'

const clamp = (x) => Math.min(1, Math.max(0, x))
function seeded(s) {
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}
const TAU = Math.PI * 2
const SLOTS = 8

function treeAtlas(level) {
  const rnd = seeded(29803)
  const tile = [160, 256, 448, 512][level]
  const canvas = document.createElement('canvas')
  canvas.width = tile * SLOTS
  canvas.height = 2 * tile
  const ctx = canvas.getContext('2d')
  ctx.scale(tile / 256, tile / 256)
  ctx.lineCap = 'round'
  function twig(x, y, dx, dy, w, color) {
    ctx.strokeStyle = color
    ctx.lineWidth = w
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + dx, y + dy)
    ctx.stroke()
  }
  function tint(palette, t) {
    return palette[Math.min(palette.length - 1, Math.floor(clamp(t) * palette.length))]
  }
  const pine = [
    '#111f1c',
    '#1a2c23',
    '#253b2d',
    '#344931',
    '#435936',
    '#5a6f3c',
    '#768544',
    '#9a9d53',
  ]
  const birch = [
    '#1c2b1c',
    '#2a3d1d',
    '#3c5120',
    '#516a27',
    '#6f8433',
    '#8a993b',
    '#adad47',
    '#cbc660',
  ]
  for (let n = 0; n < SLOTS; n++) {
    ctx.save()
    ctx.translate(n * 256 + 128, 0)
    ctx.beginPath()
    ctx.rect(-125, 4, 250, 505)
    ctx.clip()
    const broad = n >= 5,
      lean = (rnd() - 0.5) * 19
    const center = (y) => (1 - y / 510) * lean + Math.sin(y / 92 + n) * 2
    const bark = broad ? '#746f55' : '#3b3328'
    for (let y = 510; y > 15; y -= 16) {
      const d = (y / 510) * 7 + 1.4
      twig(center(y), y, center(y - 16) - center(y), -16, d, bark)
      twig(
        center(y) - d * 0.3,
        y,
        center(y - 16) - center(y),
        -16,
        d * 0.31,
        broad ? '#b0a882' : '#70604a',
      )
    }
    if (!broad) {
      // Spruce boughs in whorls, with drooping secondaries and upturned tips.
      const end = [431, 400, 429, 440, 365][n],
        spread = [95, 108, 78, 102, 94][n]
      const droop = [0.39, 0.32, 0.57, 0.17, 0.48][n]
      for (let y = end; y > 20; y -= 8 + rnd() * 6) {
        const f = y / end
        const maxLength = spread * Math.pow(f, 0.77) * (1 - 0.19 * f)
        for (let q = 0; q < 4; q++) {
          const side = q % 2 ? -1 : 1
          const reach = q < 2 ? 0.75 + rnd() * 0.56 : 0.1 + rnd() * 0.76
          const dx = side * reach * maxLength,
            dy = (droop + (rnd() - 0.5) * 0.28) * maxLength
          const light = (1 - f) * 0.14 + (side < 0 ? 0.17 : 0) + (rnd() - 0.55) * 0.34
          const x0 = center(y),
            y0 = y + (rnd() - 0.5) * 13
          const count = Math.floor(4 + Math.abs(dx) * 0.31)
          for (let i = 0; i <= count; i++) {
            const t = i / count
            const x = x0 + dx * t,
              h = y0 + dy * (t + 0.23 * Math.sin(3.8 * t))
            const len = (0.6 + rnd()) * (6 + 16 * f) * (1 - 0.58 * t)
            const val = light + t * 0.3 + rnd() * 0.23
            const u = side * len * (0.15 + rnd() * 0.62),
              v = len * ((i % 3 === 0 ? -0.57 : 0.94) - 0.31 * t + rnd() * 0.28)
            twig(x, h, u, v, 2.8 + f * 4, tint(pine, val - 0.19))
            twig(x, h - 1, u, v * 0.79, 1.35 + rnd() * 2, tint(pine, val))
            twig(
              x + u * 0.55,
              h + v * 0.5,
              side * (1 + rnd() * 5),
              v * 0.64,
              1.05 + rnd(),
              tint(pine, val + 0.16),
            )
          }
        }
      }
    } else {
      // A crown of irregular, individually shaded leaf sprays on pale forks.
      const sprays = []
      for (let j = 0; j < 27; j++) {
        const y = 405 - j * 13 + rnd() * 12
        const side = j % 2 ? -1 : 1
        const dx = side * (0.46 + rnd() * 0.54) * 90 * Math.sin(0.3 + (2.7 * y) / 480)
        const dy = -Math.min(y - 48, 47 + rnd() * 82)
        const x = center(y)
        twig(x, y, 0.48 * dx, 0.35 * dy, 3.5, bark)
        twig(x + 0.48 * dx, y + 0.35 * dy, 0.52 * dx, 0.65 * dy, 2, bark)
        for (let k = 0; k < 6; k++) {
          const f = 0.23 + 0.77 * rnd()
          const a = x + f * dx + (rnd() - 0.45) * 36,
            b = y + dy * f - rnd() * 16
          twig(
            x + dx * f * 0.67,
            y + dy * f * 0.6,
            a - x - dx * f * 0.67,
            b - y - dy * f * 0.6,
            1.2,
            bark,
          )
          sprays.push([a, b, rnd() * 0.35 + (115 - a) * 0.00155 + (440 - b) * 0.00046])
        }
      }
      sprays.sort((a, b) => b[1] - a[1])
      for (const [x, y, v] of sprays) {
        const radius = 10 + rnd() * 16
        for (let i = 0; i < 62; i++) {
          const angle = rnd() * TAU,
            d = Math.sqrt(rnd()) * radius
          const u = Math.cos(angle) * d,
            w = Math.sin(angle) * d * 1.3
          ctx.fillStyle = tint(birch, v - (u * 0.4 + w) * 0.012 + rnd() * 0.4 - 0.17)
          ctx.fillRect(x + u, y + w, 2 + rnd() * 4, 2 + rnd() * 5)
        }
      }
    }
    ctx.restore()
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

// Kept in sync with the open meadow and cottages in landmarks.js.
const orchard = [
  [-223, -2210],
  [-194, -2254],
  [-169, -2340],
  [-175, -2415],
  [-92, -2330],
  [-48, -2397],
  [8, -2397],
  [47, -2414],
  [154, -2383],
  [174, -2332],
  [164, -2272],
  [191, -2218],
  [132, -2168],
  [-8, -2164],
  [-65, -2160],
  [-118, -2170],
  [-172, -2160],
  [200, -2160],
  [227, -2310],
  [232, -2387],
  [206, -2451],
]
const cellSize = 144
const hash = (x, z) => x + z * 2048
const stride = 10 // root, height, linear tint, atlas cell, terrain derivatives

export function forest({ height, shade, noise, starts }, ledges = []) {
  const rnd = seeded(129301)
  const tiles = new Map(),
    collisions = new Map()
  function plant(x, z, scale, birch, village = false, shelf) {
    if (Math.abs(x) > 1150 && Math.abs(x) < 1550) {
      const s = starts[x < 0 ? 1 : 2]
      if (Math.hypot(x - s.x, (z - s.lz) * 0.65) < 85) return
    }
    if (!village && Math.abs(x) < 260 && z > -2480 && z < -2100) return
    const y = shelf?.y ?? height(x, z)
    if (y < 2 || y > 740) return
    const dx = shelf?.dx ?? (height(x + 2, z) - height(x - 2, z)) * 0.25
    const dz = shelf?.dz ?? (height(x, z + 2) - height(x, z - 2)) * 0.25
    if (dx * dx + dz * dz > 1.6) return
    const light = shade(x, z)
    const s = scale * (birch ? 0.83 : 1) * (0.6 + 0.4 * clamp((755 - y) / 190))
    const index = birch ? 5 + Math.floor(rnd() * 3) : Math.floor(rnd() * 5)
    const sun = (0.73 + rnd() * 0.52) * (0.8 + clamp(-0.6 * dx - 0.35 * dz + 0.35) * 0.4)
    const tx = Math.floor(x / cellSize),
      tz = Math.floor(z / cellSize)
    const key = hash(tx, tz)
    let tile = tiles.get(key)
    if (!tile) {
      tile = { x: (tx + 0.5) * cellSize, z: (tz + 0.5) * cellSize, rows: [], d: 0 }
      tiles.set(key, tile)
    }
    const warm = (birch ? 0.9 : 0.99) + (rnd() - 0.5) * 0.44
    tile.rows.push(
      x,
      y,
      z,
      s,
      sun * (0.34 + 0.83 * light) * warm,
      sun * (0.45 + 0.61 * light),
      sun * (0.71 + 0.18 * light) * (1.05 - (rnd() - 0.5) * 0.44),
      index,
      dx,
      dz,
    )
    const id = hash(Math.floor(x / 16), Math.floor(z / 16))
    let bucket = collisions.get(id)
    if (!bucket) {
      bucket = []
      collisions.set(id, bucket)
    }
    bucket.push(x, y, z, s, birch)
  }
  for (const [x, z] of orchard) {
    plant(x, z, 10 + 4 * rnd(), true, true)
    plant(x + 2 + rnd() * 3, z + 4 * rnd() - 2, 8 + 5 * rnd(), false, true)
    if (rnd() < 0.55) plant(x - 3, z + 3, 9 + rnd() * 2, true, true)
  }
  // Jittered groves follow the grain of the valley. Thin them into isolated
  // wind-pruned trees at the treeline. Canopy cover varies on three scales.
  for (let x0 = -3400; x0 < 3400; x0 += 27) {
    for (let z0 = -5000; z0 < 1500; z0 += 27) {
      const x = x0 + rnd() * 27,
        z = z0 + rnd() * 27,
        y = height(x, z)
      if (y < 1 || y > 742) continue
      const cover = clamp(
        (noise(x / 193, z / 193) * 0.63 + noise(x / 68, z / 68) * 0.37 - 0.22) * 2.3,
      )
      if (rnd() > cover + 0.09) continue
      const size = 10 + noise(x / 65 + 22, z / 65) * 11
      const n = Math.floor(5 + 26 * cover * clamp((765 - y) / 190))
      const birch = noise(x / 92 - 7, z / 92) > 0.69 || y > 615
      for (let i = 0; i < n; i++) {
        const a = TAU * rnd(),
          d = Math.sqrt(rnd()) * 20
        plant(
          x + Math.cos(a) * d,
          z + Math.sin(a) * d,
          size * (0.42 + rnd() * 0.79),
          rnd() < 0.84 ? birch : !birch,
        )
      }
    }
  }
  // Only the exposed caps of secondary ridges can carry a small stand.
  // Plant these last so their random draws leave the valley layout intact.
  for (const shelf of ledges) plant(shelf.x, shelf.z, 7 + rnd() * 6, rnd() < 0.3, false, shelf)
  const cells = Array.from(tiles.values())
  for (const cell of cells) {
    const rows = cell.rows
    // Shuffle once, so lowering distant tree density never removes a whole grove.
    for (let i = rows.length / stride - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1))
      for (let c = 0; c < stride; c++) {
        const a = i * stride + c,
          b = j * stride + c,
          v = rows[a]
        rows[a] = rows[b]
        rows[b] = v
      }
    }
    cell.rows = new Float32Array(rows)
  }
  function collide(x, y, z) {
    for (let i = Math.floor((x - 5) / 16); i <= Math.floor((x + 5) / 16); i++) {
      for (let j = Math.floor((z - 5) / 16); j <= Math.floor((z + 5) / 16); j++) {
        const bucket = collisions.get(hash(i, j))
        if (!bucket) continue
        for (let k = 0; k < bucket.length; k += 5) {
          const h = bucket[k + 3],
            f = (y - bucket[k + 1]) / h
          if (f < -0.12 || f > 1.02) continue
          const taper = bucket[k + 4]
            ? f > 0.22
              ? Math.sin(3.9 * (f - 0.22))
              : 0
            : clamp((1 - f) * 1.15)
          const r = 0.42 + h * (0.016 + 0.143 * taper)
          if ((x - bucket[k]) ** 2 + (z - bucket[k + 2]) ** 2 < r * r) return true
        }
      }
    }
    return false
  }
  // Reuse the flight collision hash. Physics only needs the trees close to the
  // impact site, regardless of the render distance or current billboard LOD.
  function getColliders(x, y, z, radius = 20) {
    const out = []
    const reach = radius + 5
    for (let i = Math.floor((x - reach) / 16); i <= Math.floor((x + reach) / 16); i++) {
      for (let j = Math.floor((z - reach) / 16); j <= Math.floor((z + reach) / 16); j++) {
        const bucket = collisions.get(hash(i, j))
        if (!bucket) continue
        for (let k = 0; k < bucket.length; k += 5) {
          const tx = bucket[k],
            ty = bucket[k + 1],
            tz = bucket[k + 2],
            h = bucket[k + 3],
            birch = bucket[k + 4]
          if (y < ty - 100 || y > ty + h + 100) continue
          const crown = h * (birch ? 0.139 : 0.128)
          if ((x - tx) ** 2 + (z - tz) ** 2 > (radius + crown) ** 2) continue
          const cylinder = (lo, hi, r) => {
            out.push({
              shape: 'cylinder',
              x: tx,
              y: ty + h * (lo + hi) * 0.5,
              z: tz,
              r,
              hy: h * (hi - lo) * 0.5,
            })
          }
          cylinder(-0.08, 0.96, Math.max(0.1, h * 0.016))
          cylinder(birch ? 0.35 : 0.18, birch ? 0.81 : 0.55, crown)
          cylinder(birch ? 0.81 : 0.55, 0.93, h * (birch ? 0.071 : 0.059))
        }
      }
    }
    return out
  }
  return { cells, collide, getColliders }
}

function treeBatches(scene, level, cells, time) {
  const fade = crownFade(level, false)
  const capacity = [16600, 24700, 34100, 45300][level]
  const low = !level
  const buffer = new T.InstancedInterleavedBuffer(new Float32Array(stride * capacity), stride)
  buffer.setUsage(T.DynamicDrawUsage)
  function batch(material, name) {
    const geo = new T.InstancedBufferGeometry()
    const plane = new T.PlaneGeometry(1, 1)
    geo.index = plane.index
    geo.attributes = plane.attributes
    geo.setAttribute('root', new T.InterleavedBufferAttribute(buffer, 4, 0))
    geo.setAttribute('variation', new T.InterleavedBufferAttribute(buffer, 4, 4))
    geo.setAttribute('slope', new T.InterleavedBufferAttribute(buffer, 2, 8))
    const mesh = new T.Mesh(geo, material)
    mesh.frustumCulled = false
    mesh.name = name
    mesh.userData.flora = material.transparent ? 'shade' : 'billboard'
    geo.instanceCount = 0
    scene.add(mesh)
    return geo
  }
  const mat = new T.MeshBasicMaterial({ map: treeAtlas(level), alphaTest: 0.31, side: T.DoubleSide })
  // Cylindrical facing, with a small tilt to keep crowns visible on steep dives.
  // Mirror the painted key light as the player turns their back to the sun.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.groveTime = time
    shader.vertexShader =
      'attribute vec4 root,variation; varying vec3 tint; varying float distant; uniform float groveTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      vec3 right=normalize(vec3(cameraPosition.z-root.z+1e-5,0.,root.x-cameraPosition.x));
      vec3 away=vec3(right.z,0.,-right.x);
      float tilt=clamp(normalize(cameraPosition-root.xyz).y-.46,0.,.53);
      float width=variation.w>4.5 ? .68 : .49;
      vec3 transformed=root.xyz+root.w*(right*position.x*width+
        vec3(0.,uv.y-.028,0.)+away*tilt*uv.y);
      ${level ? fade.vertex : 'distant=1.;'}
      float phase = dot(root.xz,vec2(.17,.28)) - groveTime*1.41;
      transformed.xz += vec2(.008,.003)*sin(phase)*uv.y*uv.y*root.w;
      if (distant==0.) transformed=root.xyz;
      float u=dot(right,vec3(-.78,.49,-.38))<0.?uv.x:1.-uv.x;
      vMapUv.x=(variation.w+u)/${SLOTS}.;
      tint=variation.rgb*mix(.56,1.15,smoothstep(.0,.94,uv.y));
      `,
      )
    shader.fragmentShader =
      'varying vec3 tint; varying float distant;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `${level ? fade.fragment : ''}
        #include <map_fragment>
        diffuseColor.rgb*=tint;`,
      )
  }
  const woodland = batch(mat, 'Spruce and birch')
  const shadowMat = new T.MeshBasicMaterial({
    color: 0x0e1a19,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    side: T.DoubleSide,
  })
  shadowMat.forceSinglePass = true
  shadowMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec4 root; attribute vec2 slope; varying vec2 ellipse;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      ellipse=2.*position.xy;
      vec2 across=vec2(-.437,.9)*position.x*.49;
      vec2 along=vec2(.9,.437)*(position.y*.78+.12);
      vec2 p=(across+along)*root.w;
      vec3 transformed=root.xyz+vec3(p.x,.10+dot(slope,p),p.y);`,
      )
    shader.fragmentShader =
      'varying vec2 ellipse;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        'diffuseColor.a=.50*(1.-smoothstep(.02,1.,dot(ellipse,ellipse)));',
      )
  }
  const shadows = batch(shadowMat, 'Woodland contact shadows')

  // Refill one pair of instance buffers only when a new area comes into view.
  // Always include close groves, even under the mobile triangle budget.
  let px = Infinity,
    pz = Infinity
  return (x, z) => {
    if ((px - x) ** 2 + (pz - z) ** 2 < 64 ** 2) return
    px = x
    pz = z
    let near = 0,
      far = 0
    const fade = low ? 690 : 990
    for (const cell of cells) {
      cell.d = Math.hypot(x - cell.x, z - cell.z)
      const weight = 1 / (1 + (Math.max(0, cell.d - 260) / fade) ** 2.8)
      cell.amount = (cell.rows.length / stride) * weight
      if (cell.d <= 260) near += cell.amount
      else far += cell.amount
    }
    // Scale density in the distance instead of clipping whole mountainsides
    // when the player approaches the most heavily wooded stretches.
    const fraction = clamp((capacity - near) / Math.max(1, far))
    cells.sort((a, b) => a.d - b.d)
    let count = 0,
      contact = 0
    for (const cell of cells) {
      if (cell.d > 5000 || count >= capacity) break
      const n = Math.min(capacity - count, Math.round(cell.amount * (cell.d <= 260 ? 1 : fraction)))
      if (n < 1) continue
      buffer.array.set(cell.rows.subarray(0, n * stride), count * stride)
      count += n
      if (cell.d < 810) contact = count
    }
    woodland.instanceCount = count
    shadows.instanceCount = Math.min(contact, low ? 2780 : 5400)
    buffer.clearUpdateRanges()
    if (count) buffer.addUpdateRange(0, count * stride)
    buffer.needsUpdate = true
  }
}

// Bent, tapered ribbons with shaded bases. Wind is phased in world space so
// flowers on a single stem move together and gusts travel across each ledge.
function ledgeGarden(scene, { height, shade, starts, noise }, level) {
  const segments = [2, 3, 5, 6][level]
  const wind = { value: 0 }
  const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.grassTime = wind
    shader.vertexShader =
      'attribute float bend; uniform float grassTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      vec3 transformed=position;
      float gust=sin(grassTime*1.85+position.x*1.43+position.z*.67);
      transformed.x+=bend*(.019*gust+.007*sin(grassTime*5.+position.z*3.));
      transformed.z+=bend*.012*gust;
      `,
      )
  }
  const gardens = []
  for (const [num, site] of starts.entries()) {
    const rnd = seeded(132 + 871 * num)
    const vertices = [],
      colors = [],
      flex = [],
      indices = []
    const sedges = [0x858447, 0xaaa45e, 0x778044, 0xb4995e, 0xb6a168, 0x777339, 0xbeb674, 0x788548]
    const petals = [0xe4d4ef, 0xb775aa, 0xe594af, 0xe8b249, 0xede7ca, 0xc68fb2, 0x87669d]
    const color = new T.Color()
    function vertex(x, y, z, k, b) {
      vertices.push(x, y, z)
      colors.push(color.r * k, color.g * k, color.b * k)
      flex.push(b)
      return flex.length - 1
    }
    function stalk(x, y, z, h, w, u, v, angle, flower) {
      const dx = Math.sin(angle) * w,
        dz = Math.cos(angle) * w
      let last
      for (let i = 0; i < segments; i++) {
        const t = i / segments
        const a = x + u * t * t,
          b = z + v * t * t
        const width = flower ? 1 - t * 0.53 : Math.sqrt(1 - t * t)
        const y1 = y + h * t * (1.27 - 0.27 * t) - 0.018 * (1 - t)
        const j = vertex(a - dx * width, y1, b - dz * width, 0.18 + 0.85 * t, h * t * t * 3)
        vertex(a + dx * width, y1, b + dz * width, 0.23 + 1.04 * t, h * t * t * 3)
        if (i) indices.push(last, last + 1, j, j, last + 1, j + 1)
        last = j
      }
      x += u
      y += h
      z += v
      const end = vertex(x, y, z, 1.17, h * 3)
      indices.push(last, last + 1, end)
      if (!flower) return
      const r = 0.012 + rnd() * 0.015
      color.setHex(0xf4bc50)
      const base = vertex(x, y, z, 0.87, h * 3)
      color.setHex(flower)
      for (let i = 0; i < 5; i++) {
        const t = (TAU * i) / 5 + angle
        const point = (d, f, k) =>
          vertex(
            x + Math.cos(t + d) * r * f,
            y + r * k,
            z + Math.sin(t + d) * r * f,
            0.92 + 0.32 * k,
            h * 3,
          )
        const j = point(-0.58, 0.67, 0.39)
        point(0.58, 0.67, 0.36)
        indices.push(base, j, j + 1)
        if (level > 0) {
          point(-0.28, 1, 0.68)
          point(0.28, 1, 0.77)
          const middle = point(0, 0.8, 0.42)
          indices.push(j, j + 2, middle, j + 2, j + 3, middle, j + 3, j + 1, middle, j + 1, j, middle)
        }
      }
    }
    // Wider scatter at the back of each shelf, close patches along the footpath.
    for (let i = 0; i < [365, 625, 910, 1340][level]; i++) {
      const side = rnd() < 0.5 ? -1 : 1,
        d = 1.56 + Math.pow(rnd(), 1.62) * 11
      const z0 = site.edge + 0.28 + Math.pow(rnd(), 1.28) * 15
      const x0 = pathCentre(site, z0) + side * d
      const patch = noise(x0 * 0.53 + 4.7, z0 * 0.53 + 32)
      if (patch < 0.22) continue
      const light = 0.51 + 0.64 * shade(x0, z0)
      const green = sedges[Math.floor(rnd() * sedges.length)]
      const flower = rnd() < 0.17 ? petals[Math.floor(rnd() * petals.length)] : 0
      const size = (0.085 + 0.34 * patch) * (0.56 + rnd() * 0.77)
      const blades = [8, 9, 10, 12][level]
      for (let j = 0; j < blades; j++) {
        const t = rnd() * TAU,
          r = 0.16 * Math.sqrt(rnd())
        const a = Math.sin(t),
          b = Math.cos(t)
        const x = x0 + a * r,
          z = z0 + b * r
        const y = height(x, z)
        if (Math.abs(y - (site.altitude ?? height(site.x, site.z))) > 6) continue
        const bloom = flower && j < 3
        const h = size * (bloom ? 1.32 + rnd() * 0.39 : 0.38 + rnd() * 0.68)
        const spread = h * (bloom ? 0.16 : 0.15 + r * 3)
        const w = bloom ? 0.0032 : 0.004 + rnd() * 0.009
        color.setHex(green).multiplyScalar(light * (0.64 + rnd() * 0.68))
        stalk(x, y, z, h, w, spread * (a + 0.29), spread * b, rnd() * TAU, bloom ? flower : 0)
      }
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('bend', new T.Float32BufferAttribute(flex, 1))
    geometry.setIndex(indices)
    const mesh = new T.Mesh(geometry, mat)
    mesh.userData.flora = 'sedge'
    mesh.name = 'Alpine sedge • ' + site.name
    scene.add(mesh)
    gardens.push({ mesh, site })
  }
  return (x, z, t) => {
    wind.value = t
    for (const { mesh, site } of gardens) {
      const d = (site.x - x) ** 2 + (site.z - z) ** 2
      mesh.visible = d < 108 ** 2
      if (mesh.visible) {
        const n = mesh.geometry.index.count
        mesh.geometry.setDrawRange(0, d < 26 ** 2 ? n : 3 * Math.floor(n / (d < 52 ** 2 ? 6 : 15)))
      }
    }
  }
}

// Mown turf. Two overlapping densities share one draw and one wind field.
// Each 8 m square owns its seed. Only squares beyond the fully faded edges
// enter or leave the buffer, even when a replay seeks backwards.
function meadow(scene, { starts, height, shade, noise, low }, level) {
  const width = 8
  const outer = low ? 90 : 166
  const inner = low ? 156 : 315
  const capacity = 25 * outer + 9 * inner
  const geom = new T.InstancedBufferGeometry()
  const rows = new T.InstancedInterleavedBuffer(new Float32Array(8 * capacity), 8)
  rows.setUsage(T.DynamicDrawUsage)
  geom.setAttribute('tuft', new T.InterleavedBufferAttribute(rows, 4, 0))
  geom.setAttribute('pigment', new T.InterleavedBufferAttribute(rows, 4, 4))
  const blades = [],
    indices = [],
    colors = []
  const rand = seeded(481)
  for (let i = 0; i < [6, 8, 8, 10][level]; i++) {
    const a = i * 2.39996,
      lean = 0.17 + rand() * 0.68
    const u = Math.cos(a),
      v = Math.sin(a)
    const w = (low ? 0.077 : 0.059) * (0.7 + rand() * 0.5)
    const x = u * 0.35,
      z = v * 0.35
    const n = [1, 1, 2, 3][level]
    const h = 0.67 + rand() * 0.49
    const sun = 0.95 + rand() * 0.48
    let prev
    for (let j = 0; j < n; j++) {
      const k = j / n,
        a = w * (1 - k * k)
      const s = x + u * lean * k * k,
        t = z + v * lean * k * k
      const offset = blades.length / 3
      blades.push(s - v * a, k * h, t + u * a, s + v * a, k * h, t - u * a)
      colors.push(
        0.17 + 0.61 * k,
        0.21 + 0.68 * k,
        0.16 + 0.53 * k,
        0.25 + 0.82 * k,
        0.27 + 0.94 * k,
        0.21 + 0.61 * k,
      )
      if (j) indices.push(prev, prev + 1, offset, offset, prev + 1, offset + 1)
      prev = offset
    }
    indices.push(prev, prev + 1, blades.length / 3)
    blades.push(x + u * lean, h, z + v * lean)
    colors.push(sun, sun * 0.97, sun * 0.81)
  }
  geom.setIndex(indices)
  geom.setAttribute('position', new T.Float32BufferAttribute(blades, 3))
  geom.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const mat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  const wind = { value: 0 }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.fieldTime = wind
    shader.vertexShader =
      'attribute vec4 tuft,pigment; uniform float fieldTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        float radius = pigment.a < 0. ? 7.88 : 15.85;
        float fade = 1.-smoothstep(radius*.47,radius,distance(tuft.xyz,cameraPosition));
        float c=cos(pigment.a), s=sin(pigment.a);
        vec2 delta=mat2(c,s,-s,c)*position.xz;
        float wave=sin(dot(tuft.xz,vec2(1.34,.82))-fieldTime*2.13);
        delta+=position.y*vec2(.17+.16*wave,.068*sin(fieldTime*3.53+tuft.x));
        vec3 transformed=tuft.xyz+vec3(delta.x,position.y,delta.y)*tuft.w*fade;
        transformed.y-=.012;
        vColor.rgb*=pigment.rgb;
      `,
      )
  }
  const mesh = new T.Mesh(geom, mat)
  mesh.userData.flora = 'meadow'
  mesh.name = 'Landing meadow'
  mesh.visible = mesh.frustumCulled = false
  geom.instanceCount = 0
  scene.add(mesh)

  const tint = new T.Color()
  const green = new T.Color(0x73963d),
    straw = new T.Color(0xd0b45a)
  let count = 0
  function square(site, i, j, dense) {
    const random = seeded(Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ (dense ? 113 : 947))
    for (let k = 0; k < (dense ? inner : outer); k++) {
      const x = width * (i + random()),
        z = width * (j + random())
      const r = Math.hypot(x - site.x, z - site.lz)
      // Fade before the village road, and mow back around each cloth panel.
      const clearance = Math.min(
        Math.abs(r - 4) - 0.58,
        Math.abs(r - 12) - 1.45,
        Math.abs(r - 25) - 1.06,
      )
      if (r >= 81 || clearance < 0.04) continue
      const y = height(x, z)
      if (Math.abs(y - site.level) > 3) continue
      const patch = noise(x * 0.49, z * 0.49)
      const scale = clamp((81 - r) / 12) * clamp(clearance * 1.7)
      const h = (0.065 + patch * 0.105) * (0.7 + random() * 0.64) * scale
      const light = 0.34 + shade(x, z) * 0.57
      tint
        .copy(green)
        .lerp(straw, 0.5 * patch * random() ** 2)
        .multiplyScalar(light * (0.65 + random() * 0.66))
      const offset = count++ * 8
      const data = rows.array
      data[offset] = x
      data[offset + 1] = y
      data[offset + 2] = z
      data[offset + 3] = h
      tint.toArray(data, offset + 4)
      data[offset + 7] = (dense ? -1 : 1) * (0.01 + random() * TAU)
    }
  }
  let prevX, prevZ
  return ({ x, y, z }, t) => {
    wind.value = t
    const site = starts.find(
      (s) => Math.abs(s.level - y) < 20 && (x - s.x) ** 2 + (z - s.lz) ** 2 < 99 ** 2,
    )
    mesh.visible = Boolean(site)
    if (!site) return
    const cx = Math.floor(x / width),
      cz = Math.floor(z / width)
    if (prevX === cx && prevZ === cz) return
    prevX = cx
    prevZ = cz
    count = 0
    for (let a = -2; a <= 2; a++) {
      for (let b = -2; b <= 2; b++) {
        square(site, cx + a, cz + b, false)
        if (Math.abs(a) < 2 && Math.abs(b) < 2) square(site, cx + a, cz + b, true)
      }
    }
    geom.instanceCount = count
    rows.clearUpdateRanges()
    if (count) rows.addUpdateRange(0, 8 * count)
    rows.needsUpdate = true
  }
}

export function addFlora(scene, world, ledges) {
  const { cells, collide, getColliders } = forest(world, ledges)
  const level = world.quality ?? (world.low ? 0 : 2)
  const wind = { value: 0 }
  const draw = treeBatches(scene, level, cells, wind)
  const groves = addGroves(scene, level, cells, stride, wind)
  const sway = ledgeGarden(scene, world, level)
  const grass = meadow(scene, world, level)
  const scree = addScree(scene, world, level)
  const { x, z } = world.starts[0]
  draw(x, z)
  sway(x, z, 0)
  return {
    collide,
    getColliders,
    update(camera, time = 0) {
      const { x, y, z } = camera.position
      wind.value = time
      draw(x, z)
      groves(x, y, z)
      scree(x, y, z)
      sway(x, z, time)
      grass(camera.position, time)
    },
  }
}
