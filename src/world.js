// Metres, Y up. Launch looks north along -Z. The mountain is baked by
// tools/mountain into public/world: 2048 x 3072 heights at 5 m, inside a
// 51 km square of distant ranges at 25 m.
import { gradePark } from './park-grade.js'
import { glades, gradeGlades } from './glades.js'
import { ICE, readHollows } from './hollows.js'

export const clamp = (x, l = 0, h = 1) => Math.max(l, Math.min(h, x))
export const mix = (a, b, t) => a + t * (b - a)
export function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export function rng(seed) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) | 0) >>> 0) / 4294967296
}
export const SPAN = 10240
export const X0 = -5120
export const Z0 = -6900
export const CELLS = 2048
// The detailed map is longer than it is wide: north to south.
export const DEEP = 15360
export const ROWS = 3072
export const FAR_CELLS = 2048
export const SUN = [0.6545, 0.6595, -0.3697]

// Places to start from. Cliffs begin a short run from the edge, `foot` ones
// anywhere on the ground, `air` ones that many metres above it. The first is
// the main exit. Links and saved distances count on the order, so new ones go
// at the end.
// Landing fields: by the village, on the beach under the red country, and on
// the snow by the frozen bay.
export const fields = [
  { x: 255, z: -4640, level: 13, name: 'Landing target' },
  { x: 3190, z: -4320, level: 6.5, name: 'Red beach target' },
  { x: -3420, z: -4340, level: 6, name: 'Snow field target' },
  { x: 205, z: 7345, level: 1514.8, name: 'Meadow target' },
]
export const field = fields[0]
// Which one a start leads to.
export const goalOf = (start) => fields[start.goal ?? (highland(start.x, start.z) > 0.5 ? 3 : redland(start.x, start.z) > 0.5 ? 1 : frostland(start.x, start.z) > 0.5 ? 2 : 0)]
export const starts = [
  { name: 'Storegg', route: 'Summit cliff · 5 km run to the fjord', x: 0, z: 13, yaw: 0, altitude: 2400 },
  { name: 'Ridge hut', route: 'On foot · alpine meadows', x: -238, z: -1026, yaw: -0.5, foot: true },
  { name: 'Lift station', route: 'On foot · forest and trails', x: -190, z: -2740, yaw: 0.3, foot: true },
  { name: 'Fjord village', route: 'On foot · landing field', x: 255, z: -4590, yaw: 0, foot: true },
  { name: 'High shoulder', route: 'The highest on the green side, over the west', x: -218.4, z: 574, yaw: 4.712, altitude: 2747 },
  { name: 'West wall', route: 'Straight off the ridge, 350 m sheer', x: -817.1, z: -1538.2, yaw: 4.974, altitude: 1791 },
  { name: 'Forest edge', route: 'Out over the trees', x: -965.8, z: -2551.3, yaw: 4.974, altitude: 1385 },
  { name: 'Last cliff', route: 'Short and quick, close to the village', x: -569.2, z: -3783.2, yaw: 5.498, altitude: 726 },
  { name: 'East wall', route: 'Looks out over the red country', x: 1130.7, z: -1010.3, yaw: 0.524, altitude: 1816 },
  { name: 'Cloud drop', route: 'Out of a plane, 1,800 m over the summit', x: 0, z: 500, yaw: 0, air: 1800 },
  { name: 'Red Rim', route: 'Over the red country, 6 km down to the beach', x: 3124, z: 1124, yaw: 0.17, altitude: 2765 },
  { name: 'Canyon edge', route: 'Off the wall into the narrows', x: 3403, z: -476, yaw: -0.5, altitude: 1803 },
  { name: 'Last wall', route: 'A quick one, straight down to the beach', x: 3326, z: -3820, yaw: -0.45, altitude: 384, short: true },
  { name: 'Red beach', route: 'On foot · sand, sea arches and the river mouth', x: 3150, z: -4250, yaw: 0, foot: true },
  { name: 'Fern canyon', route: 'On foot · by the river, a tunnel ahead', x: 2709, z: -1664, yaw: 0, foot: true },
  { name: 'The Choir', route: 'On foot · firs, flowers and hoodoos below the rim', x: 3572, z: 438, yaw: 0, foot: true },
  { name: 'Red sky', route: 'Out of a plane, 1,500 m over the rim', x: 3130, z: 1900, yaw: 0, air: 1500 },
  { name: 'The Needles', route: 'Down through the towers', x: 4120, z: -332, yaw: 0, altitude: 1870 },
  { name: 'The Fins', route: 'On foot · long walls a wingspan or two apart', x: 3265, z: -1752, yaw: 0, foot: true },
  { name: 'Blue Fork', route: 'On foot · the wide canyon and its falls', x: 4284, z: -2075, yaw: 0.79, foot: true },
  { name: 'Red wall', route: 'The west face, 700 m down to the green side', x: 2440, z: 104, yaw: -1, altitude: 1988 },
  { name: 'North Icefall', route: 'Between the horns, down to the ice cathedral', x: -3844, z: 1112, yaw: 0, altitude: 3546 },
  { name: 'Frost gorge', route: 'Down between frozen falls and black rock', x: -4644, z: 1020, yaw: 0.1, altitude: 3595 },
  { name: 'Fir ridge', route: 'Over the ski runs and the white forest', x: -3208, z: 1080, yaw: 0, altitude: 3639 },
  { name: 'Middle wall', route: 'Half way down, next to the lower icefall', x: -4492, z: -1492, yaw: -0.45, altitude: 1768 },
  { name: 'Frost step', route: 'A quick one, down to the frozen bay', x: -4500, z: -3142, yaw: -0.7, altitude: 732, short: true },
  { name: 'Cold wall', route: 'The highest wall, 2,000 m down to the green side', x: -2855, z: 1159.2, yaw: 1, altitude: 3365, goal: 0 },
  { name: 'Glacier', route: 'On foot · blue ice, the tunnel starts here', x: -3888, z: 326, yaw: 0, foot: true },
  { name: 'Blue hall', route: 'On foot · deep in the ice, where the tunnels meet', x: -3936, z: -1385, yaw: 0, foot: true, inside: true },
  { name: 'Ski village', route: 'On foot · the foot of the lifts, 1,900 m below the top', x: -3344, z: -4128, yaw: 0.2, foot: true },
  { name: 'Resort summit', route: 'Ski or board · eleven runs and deep powder, down to the fjord', x: -3317.5, z: -425.5, yaw: -0.46, foot: true, board: true },
  { name: 'Terrain park', route: 'Ski or board · jumps, rails and a half pipe', x: -3150, z: -1462, yaw: 0, foot: true, board: true },
  { name: 'The Bowl', route: 'Ski or board · deep powder nobody has groomed', x: -3258, z: -461, yaw: 0.78, foot: true, board: true },
  { name: 'Ski lodge', route: 'On foot · halfway up, by the fire', x: -3225, z: -2262, yaw: 1.5, foot: true },
  { name: 'White forest', route: 'On foot · firs under deep snow', x: -3295, z: -1605, yaw: 0, foot: true },
  { name: 'Frozen falls', route: 'On foot · at the bottom of the frost gorge', x: -4586, z: -2190, yaw: 0.77, foot: true },
  { name: 'Snow field', route: 'On foot · landing target by the bay', x: -3420, z: -4290, yaw: 0, foot: true },
  { name: 'White sky', route: 'Out of a plane, 1,500 m over the crest', x: -3860, z: 1900, yaw: 0, air: 1500 },
  { name: 'Saw teeth', route: 'Off the long ridge onto the lower glacier', x: -4260, z: -2228, yaw: 0.9, altitude: 1360 },
  { name: 'Monarch Peak', route: 'Off the top of the Rockies, 6 km down to the meadow', x: -440, z: 2235, yaw: 2.6, altitude: 4278 },
  { name: 'The Shield', route: '600 m of sheer granite over the valley', x: -850, z: 3940, yaw: 2.1, altitude: 4223 },
  { name: 'Knife Edge', route: 'Off the east ridge, over Columbine Basin', x: 1252, z: 3621, yaw: 4.2, altitude: 4076 },
  { name: 'North face', route: 'The biggest drop of all, 9 km back to the fjord', x: -455, z: 2145, yaw: 0.05, altitude: 4343, goal: 0 },
  { name: 'Balloon', route: 'Out of a hot-air balloon, 750 m over the gorge', x: 120, z: 4470, yaw: 3.0, altitude: 3440, deck: true },
  { name: 'Osprey ledge', route: 'A quick one, over the aspens to the target', x: 545, z: 6470, yaw: 3.35, altitude: 2230, short: true },
  { name: 'Rocky sky', route: 'Out of a plane, 1,500 m over the peaks', x: 0, z: 1500, yaw: 3.14, air: 1500 },
  { name: 'Flower basin', route: 'On foot · columbine and larkspur between the spruces', x: -206, z: 4248, yaw: 2.09, foot: true },
  { name: 'Swing bridge', route: 'On foot · ropes and planks, 39 m over the river', x: 179.4, z: 4507.6, yaw: 4.78, foot: true },
  { name: 'Sapphire Lake', route: 'On foot · the blue lake under the summits', x: -100, z: 2963, yaw: 0.34, foot: true },
  { name: 'Silver Basin', route: 'On foot · the old mine and its ore tramway', x: -1238, z: 2842, yaw: -1.4, foot: true },
  { name: 'Old mill', route: 'On foot · a water wheel under the falls and the railway', x: -187, z: 6940, yaw: 0.36, foot: true },
  { name: 'Mirror Lake', route: 'On foot · the whole valley stands on its head in the water', x: 60, z: 7490, yaw: 0, foot: true },
  { name: 'Trailhead', route: 'On foot · 5.8 miles and 9,500 feet to the top', x: 150, z: 7992, yaw: 0, foot: true },
  { name: 'Columbine Lake', route: 'On foot · turquoise water under the Knife Edge', x: 905, z: 3322, yaw: 2.28, foot: true },
  ...glades.map((g) => g.start),
]

// The Fourteeners, the high Rockies in the south: 0 outside, 1 inside. The same
// soft edge as in tools/mountain/layout.py and in air.js. Where it meets the
// red and the winter country behind their crests, it has the last word.
export function highland(x, z) {
  return smooth(-130, 130, z - 900 - 880 * smooth(700, 2500, Math.abs(x)) - 70 * Math.sin(x / 430 + 0.6) - 40 * Math.sin(x / 171))
}
// Red Rim, the canyon country in the east: 0 outside, 1 inside. The same soft
// edge as in tools/mountain/layout.py and in air.js.
export function redland(x, z) {
  const edge = 2070 + 120 * Math.sin(z / 610 + 0.8) + 55 * Math.sin(z / 233)
  return (
    smooth(-130, 130, x - edge) *
    smooth(-5000, -4760, z) *
    (1 - highland(x, z)) *
    (1 - smooth(2500, 3600, z + 0.25 * (x - 5000))) *
    (1 - smooth(8200, 9800, x + 300 * Math.sin(z / 900)))
  )
}

// North Icefall, the winter country in the west, in the same way.
export function frostland(x, z) {
  const edge = 2440 + 110 * Math.sin(z / 540 + 0.3) + 45 * Math.sin(z / 210)
  return (
    smooth(-130, 130, -x - edge) *
    smooth(-5000, -4760, z) *
    (1 - highland(x, z)) *
    (1 - smooth(2500, 3600, z - 0.25 * (x + 5000))) *
    (1 - smooth(8200, 9800, -x + 300 * Math.sin(z / 900)))
  )
}

// Undo tools/mountain/pack.py: low bytes, then high bytes, of zigzag
// residuals against the left, upper and upper-left neighbours. The heights stay
// whole numbers, in steps of NEAR_STEP or FAR_STEP metres from 512 m below the
// sea, because a phone has no room for them twice as wide.
export const NEAR_STEP = 0.08
export const FAR_STEP = 0.4
export function decodeHeights(bytes, n, rows = n) {
  const size = n * rows,
    out = new Uint16Array(size),
    row = new Int32Array(n),
    prev = new Int32Array(n)
  for (let j = 0, k = 0; j < rows; j++) {
    for (let i = 0; i < n; i++, k++) {
      const z = bytes[k] | (bytes[k + size] << 8)
      const e = (z >>> 1) ^ -(z & 1)
      const guess = j ? (i ? row[i - 1] + prev[i] - prev[i - 1] : prev[0]) : i ? row[i - 1] : 0
      row[i] = guess + e
      out[k] = row[i]
    }
    prev.set(row)
  }
  return out
}
export async function gunzip(buffer) {
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

// Small hummocks the 5 m survey cannot hold. ground.js reads the same table
// in its vertex shader, so boots meet the drawn surface.
export const MICRO = 128
export const MICRO_CELL = 1.7
export const micro = (() => {
  const random = rng(8841),
    a = Float32Array.from({ length: MICRO * MICRO }, () => random() - 0.5),
    b = new Float32Array(a.length)
  const at = (i, j) => a[((i + MICRO) % MICRO) + ((j + MICRO) % MICRO) * MICRO]
  for (let j = 0; j < MICRO; j++)
    for (let i = 0; i < MICRO; i++) {
      let s = 0
      for (let v = -2; v <= 2; v++)
        for (let u = -2; u <= 2; u++) s += at(i + u, j + v) * Math.exp(-(u * u + v * v) * 0.45)
      b[i + j * MICRO] = s * 0.2 + at(i, j) * 0.07
    }
  return b
})()
function hummock(x, z) {
  x = x / MICRO_CELL
  z = z / MICRO_CELL
  const i = Math.floor(x),
    j = Math.floor(z),
    u = x - i,
    v = z - j,
    m = MICRO - 1
  const a = micro[(i & m) + (j & m) * MICRO],
    b = micro[((i + 1) & m) + (j & m) * MICRO],
    c = micro[(i & m) + ((j + 1) & m) * MICRO],
    d = micro[((i + 1) & m) + ((j + 1) & m) * MICRO]
  return mix(mix(a, b, u), mix(c, d, u), v)
}
// Catmull-Rom through the survey. The shader evaluates the same curve.
function cubic(h, step, n, rows, x, z) {
  x = clamp(x, 1, n - 2.001)
  z = clamp(z, 1, rows - 2.001)
  const i = Math.floor(x),
    j = Math.floor(z),
    u = x - i,
    v = z - j
  const w0 = u * (-0.5 + u * (1 - 0.5 * u)),
    w1 = 1 + u * u * (1.5 * u - 2.5),
    w2 = u * (0.5 + u * (2 - 1.5 * u)),
    w3 = u * u * (0.5 * u - 0.5)
  const q0 = v * (-0.5 + v * (1 - 0.5 * v)),
    q1 = 1 + v * v * (1.5 * v - 2.5),
    q2 = v * (0.5 + v * (2 - 1.5 * v)),
    q3 = v * v * (0.5 * v - 0.5)
  const r = (k) => h[k - 1] * w0 + h[k] * w1 + h[k + 1] * w2 + h[k + 2] * w3
  const k = j * n + i
  return (r(k - n) * q0 + r(k) * q1 + r(k + n) * q2 + r(k + 2 * n) * q3) * step - 512
}

export async function openWorld(read, quality = 2) {
  const [near, far, hollows] = await Promise.all([
    ...[
      ['near.bin', CELLS, ROWS],
      ['far.bin', FAR_CELLS],
    ].map(async ([name, n, rows]) => decodeHeights(await gunzip(await read(name)), n, rows)),
    Promise.all([read('ice.bin').then(gunzip), read('ice.json')]).then(([b, t]) => ({ bytes: b, table: JSON.parse(new TextDecoder().decode(t)) })),
  ])
  gradeGlades(near, X0, Z0, CELLS, SPAN / CELLS, NEAR_STEP)
  gradePark(near, X0, Z0, CELLS, SPAN / CELLS, NEAR_STEP)
  Object.assign(hollows, readHollows(hollows.bytes, hollows.table))
  // Everything from dig onward now lives in sparse gameplay fields or
  // the openings texture. Never keep it alive behind a small mesh view.
  hollows.bytes = new Uint8Array(hollows.bytes.subarray(0, hollows.table.maps.dig))
  const cell = SPAN / CELLS,
    farCell = (5 * SPAN) / FAR_CELLS
  const inside = (x, z) => x > X0 && z > Z0 && x < X0 + SPAN && z < Z0 + DEEP
  // How far it is to the edge of the detailed map.
  const edge = (x, z) => Math.min(x - X0, X0 + SPAN - x, z - Z0, Z0 + DEEP - z)
  // The mountain as it lies there, with every hollow in the ice filled in.
  function top(x, z) {
    const rim = edge(x, z)
    if (rim >= 80) return cubic(near, NEAR_STEP, CELLS, ROWS, (x - X0) / cell - 0.5, (z - Z0) / cell - 0.5) + hummock(x, z)
    const outer = cubic(far, FAR_STEP, FAR_CELLS, FAR_CELLS, (x - X0 + 2 * SPAN) / farCell - 0.5, (z - Z0 + 2 * SPAN) / farCell - 0.5)
    if (rim <= 0) return outer
    const inner = cubic(near, NEAR_STEP, CELLS, ROWS, (x - X0) / cell - 0.5, (z - Z0) / cell - 0.5) + hummock(x, z)
    return mix(outer, inner, smooth(0, 80, rim))
  }
  // The same without the hummocks: what a board and bent knees make of it.
  function base(x, z) {
    const t = top(x, z) - (inside(x, z) ? hummock(x, z) * smooth(0, 80, edge(x, z)) : 0)
    // A board follows the same smooth survey all the way off-piste. Only
    // real openings in the glacier cut through to the floor below.
    return hollows.roofed(x, z) ? t : t - hollows.depth(x, z)
  }
  // Catmull-Rom has at most 1/8 negative weight per axis, so the
  // two-dimensional overshoot cannot exceed 0.28125 of the sample range.
  // Holes only lower the surface. A metre covers hummocks and rounding.
  function ceiling(x0, z0, x1, z1) {
    if (x0 < X0 + 80 || z0 < Z0 + 80 || x1 > X0 + SPAN - 80 || z1 > Z0 + DEEP - 80) return Infinity
    const left = Math.floor((x0 - X0) / cell - 0.5) - 1,
      right = Math.floor((x1 - X0) / cell - 0.5) + 2,
      start = Math.floor((z0 - Z0) / cell - 0.5) - 1,
      end = Math.floor((z1 - Z0) / cell - 0.5) + 2
    let low = 65535, high = 0
    for (let j = start; j <= end; j++)
      for (let i = left; i <= right; i++) {
        const h = near[j * CELLS + i]
        if (h < low) low = h
        if (h > high) high = h
      }
    return (high + 0.282 * (high - low)) * NEAR_STEP - 512
  }
  // A short flight crosses the same few immutable survey cells many times.
  // The board follows the bare survey, before groomed features are added.
  const keys = new Int32Array(256).fill(-1), caps = new Float64Array(256)
  base.ceiling = (x, z) => {
    if (!inside(x, z) || edge(x, z) < 80) return Infinity
    const i = Math.floor((x - X0) / cell - 0.5), j = Math.floor((z - Z0) / cell - 0.5),
      key = j * CELLS + i, k = (i + 17 * j) & 255
    if (keys[k] !== key) {
      keys[k] = key
      caps[k] = ceiling(x, z, x, z) + 0.001
    }
    return caps[k]
  }
  function cameraCeiling(x, z, u, v, r) {
    const far = Math.max(z, v) + r
    // In the lake district or across the survey seam, use the exact probes.
    if (far > 1500 || Math.abs(u - x) + Math.abs(v - z) > 128) return Infinity
    return Math.max(0, ceiling(Math.min(x, u) - r, Math.min(z, v) - r, Math.max(x, u) + r, far) + 1)
  }
  // The ground under anybody who is at height y. Beneath the roof of a tunnel
  // that is the floor of the tunnel, above it the snow on top.
  function surface(x, z, y = Infinity) {
    const t = top(x, z)
    if (x < ICE.x || x > ICE.x + ICE.nx || z < ICE.z || z > ICE.z + ICE.nz) return t
    const d = hollows.depth(x, z)
    return d && (y < t - 1.4 || !hollows.roofed(x, z)) ? t - d - hummock(x, z) : t
  }
  surface.layered = (x, z) => x >= ICE.x && x <= ICE.x + ICE.nx && z >= ICE.z && z <= ICE.z + ICE.nz
  const height = (x, z) => surface(x, z)
  // Ice between the hollow and the sky, and the walls to either side of it.
  function buried(x, y, z) {
    if (x < ICE.x || x > ICE.x + ICE.nx || z < ICE.z || z > ICE.z + ICE.nz || !hollows.near(x, z)) return false
    const t = top(x, z)
    if (y > t - 0.9) return false
    const d = hollows.depth(x, z)
    return y < t - d - 1 || (d > 0 && y > t - d + hollows.room(x, z))
  }
  // For the camera, which must see out of a hollow and never through its ice.
  const within = (x, y, z) => hollows.depth(x, z) > 0 && y < top(x, z) - 1.4
  function frozen(x, y, z) {
    const t = top(x, z)
    if (y >= t) return false
    const d = hollows.depth(x, z)
    if (!d) return true
    const low = t - d - hummock(x, z)
    return y < low || y > low + hollows.room(x, z)
  }
  // The same with room for the corners of the picture.
  const cramped = (x, y, z, r = 0.45) => frozen(x, y + r, z) || frozen(x + r, y, z) || frozen(x - r, y, z) || frozen(x, y, z + r) || frozen(x, y, z - r)
  return { near, far, height, top, base, cameraCeiling, surface, buried, within, frozen, cramped, hollows, onIce: hollows.sheet, inside, starts, quality, low: quality < 2, shade: () => 1 }
}
