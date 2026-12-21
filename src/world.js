// Metres, Y up. The grid concentrates vertices around the three exit shelves.
// Collision samples the very same diagonal split as the triangles in the renderer.
export const starts = [
  {
    name: 'Eagle Rock',
    route: 'Fjord crossing',
    x: 0,
    z: 7,
    edge: 0,
    yaw: 0,
    altitude: 1040,
    lz: -2300,
    level: 9,
  },
  {
    name: 'Birch Ridge',
    route: 'Forest run',
    x: -1350,
    z: 7,
    edge: 0,
    yaw: 0,
    altitude: 925,
    lz: -1775,
    level: 74,
  },
  {
    name: 'The Needle',
    route: 'Narrow gorge',
    x: 1350,
    z: 7,
    edge: 0,
    yaw: 0,
    altitude: 1285,
    lz: -2280,
    level: 238,
  },
]
export const clamp = (x, l = 0, h = 1) => Math.max(l, Math.min(h, x))
export const mix = (a, b, t) => a + t * (b - a)
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export function rng(seed) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) | 0) >>> 0) / 4294967296
}
const random = rng(532)
const table = Float32Array.from({ length: 65536 }, random)
export function noise(x, z) {
  const X = Math.floor(x),
    Z = Math.floor(z),
    a = X & 255,
    b = (X + 1) & 255,
    c = (Z & 255) << 8,
    d = ((Z + 1) & 255) << 8
  x -= X
  z -= Z
  x *= x * (3 - 2 * x)
  z *= z * (3 - 2 * z)
  return mix(mix(table[a | c], table[b | c], x), mix(table[a | d], table[b | d], x), z)
}
const N = (x, z, k) => noise(x / k + 3.1, z / k + 2.8) - 0.5
const islets = [
  [-214, 1290, 92, 192, 72],
  [290, 856, 68, 155, 42],
  [-312, 1432, 51, 63, 34],
  [410, 959, 48, 86, 18],
]
function geology(x, z) {
  let ridge = 0,
    amp = 1,
    weight = 1
  for (let i = 0; i < 7; i++) {
    const s = 1 - Math.abs(noise(x, z) * 2 - 1)
    ridge += (s * s - 0.38) * amp * weight
    weight = 0.65 + 0.35 * s
    amp *= 0.49
    const xx = x * 1.79 - z * 1.03
    z = x * 1.03 + z * 1.79 + 7.91
    x = xx + 13.74
  }
  return ridge
}
function sculpt(x, z) {
  const t = -z,
    a = Math.abs(x)
  const center = starts[x < -675 ? 1 : x > 675 ? 2 : 0],
    dx = Math.abs(x - center.x)
  const r = geology(x / 1060 + 8.92, z / 1060 - 5.13)
  const ranges = 235 * Math.sin(x * 0.0025 + z * 0.0013) + 245 * N(x, z, 2100)
  const up =
    980 +
    275 * N(x, z, 1580) +
    358 * r +
    smooth(2100, 5200, Math.hypot(x, z)) * (286 + ranges + 172 * r) -
    355 * smooth(2300, 4700, t) * (1 - smooth(0, 3200, Math.abs(x + 1170)))
  const crag = 175 * N(x, z, 318) + 50 * N(x, z, 78) + 17 * N(x, z, 26)
  const side = smooth(8, 260, dx)
  const extension =
    center.x === 0 ? crag * 0.6 - 124 + dx * 0.18 : crag * 0.78 - 14 + Math.min(dx, 600) * 0.12
  const shelfDepth = t - extension * side
  const rim = 1 - smooth(0, 9 + 124 * side, shelfDepth)
  const tumble = 1 - smooth(2, 210 + 100 * side, shelfDepth)
  const slab =
    center.altitude + 0.098 * z + N(x, z, 6) * 0.2 + N(x, z, 1.8) * 0.07 + N(x, z, 31) * 1.25
  const cap = mix(slab, up + crag * 0.6, smooth(14, 265, Math.hypot(dx, Math.max(z, 0))))
  // Glacial trough, bending west around a low headland.
  const bend = 108 * Math.sin(t * 0.0022) + 115 * N(x, z, 580) - smooth(1150, 3060, t) * 810
  const fjord = Math.abs(x - bend) - 378 - 152 * Math.sin(t * 0.002) - crag
  const branch =
    Math.abs(x + 1340 - 215 * Math.sin(t * 0.0023) * smooth(230, 2020, t)) - 105 - crag * 0.48
  const cut =
    Math.abs(x - 1350 - 130 * Math.sin(t * 0.0031) * smooth(280, 1510, t)) - 31 - crag * 0.34
  const west = Math.abs(x + 975 + 675 * Math.sin(t * 0.00157 + 2.85)) - 470 + crag
  const river = Math.max(fjord, t - 1980 + crag)
  const coast = Math.min(
    river,
    Math.max(west, 2130 - t),
    Math.max(x + 1010, Math.abs(t - 3400 + 425 * Math.sin(x / 650)) - 320),
  )
  const bed = -92 + crag * 0.41
  const valley = bed + (up - bed) * smooth(-160, 795 + 270 * N(x, z, 420), coast)
  const lb = 345 - 0.195 * t + 52 * r + crag * 0.1
  const lane = lb + (up - lb) * smooth(-68, 520, branch)
  const floor = 540 - t * 0.245 + 72 * r
  const chute = floor + (up - floor) * smooth(-30, 318, cut)
  let h = Math.min(
    valley,
    mix(lane, up, smooth(1820, 2760, t)),
    mix(chute, up, smooth(2480, 3370, t)),
  )
  const mouth = 1 - smooth(2, 280, t)
  const toe = mix(290, 565, side) + 30 * r + (center.x == 1350 ? 210 : 0)
  h = Math.max(h, mouth * (toe + 75 * tumble) - 52)
  h = mix(h, cap, rim)
  // Folded rock bands break up the smooth glacial walls. Offset the strata
  // by the local ridgeline, and carve down the joints between buttresses.
  // Suppress these displacements in the middle of each jump corridor.
  if (h > 45 && dx > 22) {
    const bridge = center.x === -1350 ? smooth(36, 148, Math.abs(t - 1197)) : 1
    const exposed = smooth(22, 115, dx) * smooth(45, 325, h) * bridge
    const joint = N(x + 0.27 * z, z - 0.17 * x, 112) + 0.22 * N(x, z, 41)
    const flutes = Math.abs(joint + 0.09) - 0.19
    const phase = h * 0.047 + x * 0.009 + 2.45 * N(x, z, 235)
    h += exposed * (94 * flutes + 12 * Math.tanh(2.3 * Math.sin(phase)) + 10 * N(x, z, 22))
  }
  // Steep spurs on opposite sides of the Needle pass. The inner faces rise
  // abruptly from a gentler talus fan, opening again at the landing shelf.
  if (center.x === 1350 && t > 260 && t < 1980) {
    const rib = 72 + crag * 0.29 + 28 * N(x, z, 122)
    const along = (x < center.x ? t - 770 : t - 1040) / 310
    const taper = 1 - smooth(0.28, 1, Math.abs(along))
    const face = smooth(rib - 20, rib + 19, dx)
    const fan = smooth(22, 126, dx)
    h += (211 * face + 58 * fan) * taper * (1 - smooth(157, 326, dx))
  }
  // Protect the centre of the exits, keeping the first few metres truly vertical.
  h = mix(h, cap, (1 - smooth(4, 13, dx)) * (1 - smooth(0, 2.8, t)))
  // The exposed foot trail under the player is worn into the mesh, with
  // the same centre line used by the material and the vegetation mask.
  if (dx < 2.5 && z > 0 && z < 46) {
    const path = x - center.x - Math.sin(z * 0.39) * 0.31 - Math.sin(z * 0.13) * 0.71
    h -= (1 - smooth(0.24, 0.95, Math.abs(path))) * 0.055 * smooth(0, 1, z) * (1 - smooth(25, 46, z))
  }
  const flat = 1 - smooth(0, 1, Math.max((a - 255) / 535, (t - 2480) / 850, (2120 - t) / 360))
  const lawn = 6.5 + 1.6 * N(x, z, 62) + 0.011 * (t - 2120)
  h = mix(h, mix(-48, lawn, smooth(2070, 2120, t)), flat)
  // Two foothills, opening the crossing onto the open landing meadow.
  if (t > 1400 && t < 2950) {
    const reach = smooth(1400, 2050, t) * (1 - smooth(2440, 2950, t)) * (1 - smooth(270, 1120, a))
    h = Math.min(h, mix(up + 800, lawn + Math.max(0, a - 190) * 0.46, reach))
  }
  // A chain of rocky skerries in the fjord.
  if (a < 500 && t > 580 && t < 1630)
    for (const [cx, cz, w, l, v] of islets) {
      const d = ((x - cx) / w) ** 2 + ((t - cz) / l) ** 2
      if (d < 3) h = Math.max(h, v * (1 - d) + r * 22 + crag * 0.15 - 8)
    }
  // Small benches along the two steeper runs provide alternate landing options.
  if (center.x !== 0 && dx < 242 && Math.abs(z - center.lz) < 330) {
    const dist = Math.hypot(dx, (z - center.lz) * 0.71)
    h = mix(center.level + 0.55 * N(x, z, 36), h, smooth(86, 224, dist))
  }
  return h
}

function axis(isZ, low, quality) {
  const set = new Set(),
    add = (v) => set.add(v)
  for (let i = -10240; i <= 10240; i += 160) add(i)
  const step = low ? 64 : 40
  for (let i = isZ ? -5200 : -3920; i <= (isZ ? 1650 : 3920); i += step) add(i)
  const inset = low ? 24 : 16
  for (let i = isZ ? -2720 : -2080; i <= (isZ ? 448 : 2080); i += inset) add(i)
  if (isZ) {
    for (let i = -16; i < 20; i++) add(i)
    for (let i = -72; i <= 92; i += 4) add(i)
    for (let i = -2150; i < -2080; i += 4) add(i)
    for (let i = -4; i <= 12; i++) add(i * 0.5)
  } else
    for (const s of starts) {
      for (let i = -22; i <= 22; i += low ? 2 : 1) add(s.x + i)
      for (let i = -120; i <= 120; i += low ? 10 : 6) add(s.x + i)
    }
  // Keep the same broad map on every device. Spend the extra samples on
  // the walkout and the steep ravines that come closest to the suit.
  if (quality >= 2) {
    const dense = quality === 3
    if (isZ) {
      for (let z = -3; z <= 13; z += 0.25) add(z)
      for (let z = -2048; z < -64; z += dense ? 8 : 12) add(z)
      for (let z = -52; z <= 52; z += dense ? 1 : 2) add(z)
    } else {
      for (const { x } of starts)
        for (let i = dense ? -8 : -5; i <= (dense ? 8 : 5); i += dense ? 0.25 : 0.5) add(x + i)
      for (let x = 1190; x <= 1510; x += dense ? 2 : 3) add(x)
    }
  }
  // Coalesce redundant sample lines away from the exits.
  const out = []
  for (const v of [...set].sort((a, b) => a - b)) {
    const dist = isZ ? Math.abs(v) : Math.min(...starts.map((s) => Math.abs(s.x - v)))
    let gap = dist < 35 ? 0.5 : dist < 152 ? 3 : isZ && Math.abs(v + 2120) < 45 ? 3 : inset * 0.66
    if (quality >= 2) {
      if (dist < 14) gap = 0.25
      else if (isZ && v < -64 && v >= -2048) gap = quality === 3 ? 6 : 8
      else if (v > 1190 && v < 1510) gap = 2
    }
    if (!out.length || v - out.at(-1) >= gap) out.push(v)
  }
  return Float32Array.from(out)
}
function indexer(axis) {
  const b = new Uint16Array(81921)
  for (let i = 0, j = 0; i < b.length; i++) {
    const v = i * 0.25 - 10240
    while (j < axis.length - 2 && axis[j + 1] <= v) j++
    b[i] = j
  }
  return (v) => b[clamp(Math.floor((v + 10240) * 4), 0, 81920)]
}
export function terrain(low = false, quality = low ? 0 : 2) {
  const xs = axis(false, low, quality),
    zs = axis(true, low, quality),
    nx = xs.length,
    nz = zs.length
  const ix = indexer(xs),
    iz = indexer(zs)
  const h = new Float32Array(nx * nz),
    light = new Float32Array(h.length)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = sculpt(xs[i], zs[j])
  function interp(arr, x, z) {
    const i = ix(x),
      j = iz(z),
      u = (x - xs[i]) / (xs[i + 1] - xs[i]),
      v = (z - zs[j]) / (zs[j + 1] - zs[j]),
      a = j * nx + i
    if (u + v < 1) return arr[a] * (1 - u - v) + arr[a + 1] * u + arr[a + nx] * v
    return arr[a + nx + 1] * (u + v - 1) + arr[a + nx] * (1 - u) + arr[a + 1] * (1 - v)
  }
  const height = (x, z) => interp(h, x, z)
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i,
        x = xs[i],
        z = zs[j],
        y = h[q]
      let sky = 1
      if (y > -130)
        for (let d = 14; d < 3740 && sky > 0; d = d * 1.39 + 2) {
          let delta = y + d * 0.56 - height(x - d * 0.9, z - d * 0.436)
          sky = Math.min(sky, smooth(-0.08 * d, 0.07 * d, delta + 4))
        }
      light[q] = sky
    }
  return {
    xs,
    zs,
    nx,
    nz,
    h,
    light,
    height,
    shade: (x, z) => interp(light, x, z),
    noise,
    starts,
    low,
    quality,
  }
}
