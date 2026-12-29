import { centre, cliffAt, trail, widthAt } from './park-grade.js'
import { CELLS, ROWS, clamp, frostland, mix, smooth } from './world.js'

// The west slopes cover a narrow strip of the map. Three strips fit side by
// side in the unused alpha channel of the paths texture. The simulation only
// keeps the first (1.31 MiB) once the texture has gone to the GPU.
export const GROOM = { x: -3568, z: -4290, width: 448, step: 1.28, feather: 1.6 }
const { x: left, z: bottom, width, step, feather } = GROOM
const parkCut = ({ points, half }, link = trail(1450, cliffAt + 114)) =>
  [points[0][0], link[0][1], points[0][1], half]

// Production packs the three alpha strips as separate planes of row deltas.
// Only copy out the margin, so the two rendering planes can be reclaimed.
export function unpackGroom(places, ways, planes) {
  const size = width * ROWS
  if (planes?.length !== 3 * size) return groomRuns(places, ways)
  for (let band = 0; band < 3; band++) {
    const start = band * size
    for (let k = start + width; k < start + size; k++) planes[k] += planes[k - width]
    for (let j = 0, k = start; j < ROWS; j++) {
      let p = (j * CELLS + band * width) * 4 + 3
      for (let i = 0; i < width; i++, p += 4) ways[p] = planes[k++]
    }
  }
  return { margin: planes.slice(0, size), park: parkCut(places.park) }
}

// Positive inside the machine cut. A second coordinate follows individual
// groomer passes, at finer resolution than the margin used by the skis.
export function groomRuns(places, ways) {
  const margin = new Uint8Array(width * ROWS)
  function grade([ax, az], [bx, bz], half, first = true, last = true) {
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz)
    if (!length) return
    const box = half + 7, inv = 1 / (length * length)
    const x0 = Math.max(0, Math.ceil((Math.min(ax, bx) - left - box) / step))
    const x1 = Math.min(width - 1, Math.floor((Math.max(ax, bx) - left + box) / step))
    const z0 = Math.max(0, Math.ceil((Math.min(az, bz) - bottom - box) / step))
    const z1 = Math.min(ROWS - 1, Math.floor((Math.max(az, bz) - bottom + box) / step))
    for (let j = z0; j <= z1; j++) {
      const z = bottom + j * step, v = z - az
      for (let i = x0; i <= x1; i++) {
        const x = left + i * step, u = x - ax
        const t = clamp((dx * u + dz * v) * inv)
        const d = Math.sqrt((u - t * dx) ** 2 + (v - t * dz) ** 2)
        // A little windblown snow encroaches on the cut. This is shared
        // with the board, rather than painted over the edge in the shader.
        let m = half - d
        const k = j * width + i
        if (m + 6.5 < margin[k] * 0.2) continue
        if (Math.abs(m) < 4)
          m += (0.33 * Math.sin(z * 0.41 + x * 0.28) + 0.16 * Math.sin(x * 0.57 - z * 1.21)) * (1 - smooth(2, 4, Math.abs(m)))
        const code = Math.min(255, Math.round(5 * (m + 6)))
        if (code <= margin[k]) continue
        margin[k] = code
        if (!ways) continue
        // Round the comb around a bend, but let it run straight through
        // each end of the line into the next section.
        const across = (-u * dz + v * dx) / length
        const off = (t === 0 && !first) || (t === 1 && !last) ? Math.sign(across) * d : across
        const coarse = Math.floor(off / 0.4)
        const p = (j * CELLS + i + width) * 4 + 3
        ways[p] = coarse + 128
        ways[p + width * 4] = Math.round((off / 0.4 - coarse) * 255)
      }
    }
  }
  for (const { points, half } of places.pistes)
    for (let i = 1; i < points.length; i++) grade(points[i - 1], points[i], half, i === 1, i === points.length - 1)
  // The straight park lane only needs one pass.
  const { points, half } = places.park
  const link = trail(1450, cliffAt + 114)
  grade(points[0], link[0], half)
  for (let i = 1; i < link.length; i++)
    grade(link[i - 1], link[i], widthAt(-1338 - link[i][1]), false, i === link.length - 1)
  // Pack the short skate to each terminal, never the whole line under a lift.
  for (const lift of places.lifts ?? []) {
    for (const station of lift) {
      let best = 60, exit
      for (const run of places.pistes)
        for (const p of run.points) {
          const d = Math.hypot(p[0] - station[0], p[1] - station[1])
          if (d < best) {
            best = d
            exit = p
          }
        }
      if (exit && best > 0) grade(station, exit, 10)
      else grade(station, [station[0], station[1] - 1], 10)
    }
  }
  if (ways)
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < width; i++) ways[(j * CELLS + i) * 4 + 3] = margin[j * width + i]
  // The park crew reopens the whole lane after a snowfall, landings included.
  return { margin, park: parkCut(places.park, link) }
}

// Linear sampling at the texel centres, as in ground.js. No extra casts,
// scene lookups or allocations in the physics loop.
export function snowOf(places, world, { margin, park } = groomRuns(places)) {
  // Outside the widest possible sinusoidal frost boundary the snow
  // factor is exactly zero. Off the groomed map, keep all natural powder.
  const winter = (x, z) => x >= -2155 || x <= -10100 || z <= -5000 || z >= 2020 ? 0 : frostland(x, z)
  function loose(x, z, cold = winter(x, z)) {
    if (!cold) return 0
    const u = (x - left) / step, v = (z - bottom) / step
    let packed = 0
    if (u >= 0 && v >= 0 && u < width - 1 && v < ROWS - 1) {
      const i = Math.floor(u), j = Math.floor(v), k = j * width + i
      const a = mix(margin[k], margin[k + 1], u - i)
      const b = mix(margin[k + width], margin[k + width + 1], u - i)
      packed = smooth(-feather, feather, mix(a, b, v - j) * 0.2 - 6)
      if (packed === 1) return 0
    }
    return cold * (1 - packed) * (world.onIce?.(x, z) ? 0.25 : 1)
  }
  loose.fresh = (x, z) => {
    const cold = winter(x, z)
    if (!cold) return 0
    const q = clamp(-1338 - z, 0, cliffAt + 114)
    const dx = x - centre(q), dz = z + 1338 + q, half = widthAt(q)
    const snowfall = smooth(half - 6, half, Math.sqrt(dx * dx + dz * dz))
    return Math.max(loose(x, z, cold), 0.62 * cold * snowfall)
  }
  return loose
}
