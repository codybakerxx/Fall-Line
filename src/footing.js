import { clamp, DEEP, frostland, highland, redland, SPAN, X0, Z0 } from './world.js'

// Read the same masks as ground.js before the renderer releases the pixels.
// One decision per 2 × 2 texels, four per byte. Only 384 KiB stays on the CPU.
// Keep the original alpha probe intact for ice, desert grass and alpine plants.
const beds = ['earth', 'rock', 'gravel', 'snow']
export function bedProbe({ width, height, data }) {
  const w = width >> 1, h = height >> 1
  const packed = new Uint8Array(Math.ceil(w * h / 4))
  for (let z = 0, i = 0; z < h; z++) {
    for (let x = 0; x < w; x++, i++) {
      const a = 8 * (z * width + x), b = a + width * 4
      const rock = data[a] + data[a + 4] + data[b] + data[b + 4]
      const scree = data[a + 1] + data[a + 5] + data[b + 1] + data[b + 5]
      const snow = data[a + 2] + data[a + 6] + data[b + 2] + data[b + 6]
      const code = snow >= 510 ? 3 : rock >= 510 ? 1 : scree >= 510 ? 2 : 0
      packed[i >> 2] |= code << (2 * (i & 3))
    }
  }
  return (u, v) => {
    const i = clamp(Math.floor(v * h), 0, h - 1) * w + clamp(Math.floor(u * w), 0, w - 1)
    return beds[(packed[i >> 2] >> (2 * (i & 3))) & 3]
  }
}

// Trails are narrower than the cover map. Refer to the original polylines
// and reject whole stretches at a time, without keeping another pixel map.
const routes = new WeakMap()
function onPath(places, x, z) {
  if (!places) return false
  if (!routes.has(places)) {
    const chunks = []
    function add(line, width) {
      for (let i = 0; i < line.length - 1; i += 24) {
        let l = Infinity, r = -Infinity, n = Infinity, s = -Infinity
        const end = Math.min(i + 24, line.length - 1)
        for (let j = i; j <= end; j++) {
          const [a, b] = line[j]
          l = Math.min(l, a - width)
          r = Math.max(r, a + width)
          n = Math.min(n, b - width)
          s = Math.max(s, b + width)
        }
        chunks.push({ line, i, end, l, r, n, s, width })
      }
    }
    for (const road of places.roads ?? []) add(road, 2.45)
    for (const trail of places.trails ?? []) add(trail.points, 1.55)
    for (const trail of Object.values(places.high?.walks ?? {})) add(trail, 0.43)
    routes.set(places, chunks)
  }
  for (const chunk of routes.get(places)) {
    if (x < chunk.l || x > chunk.r || z < chunk.n || z > chunk.s) continue
    const { line, i, end, width } = chunk
    for (let j = i; j < end; j++) {
      const [a, b] = line[j], dx = line[j + 1][0] - a, dz = line[j + 1][1] - b
      const t = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1))
      if ((x - a - dx * t) ** 2 + (z - b - dz * t) ** 2 < width * width) return true
    }
  }
  return false
}

export function footing({ x, y, z, world }, resort, indoors = 0, wet = false) {
  const sole = y - 0.96
  // A bridge can be over a stream, a cabin over snow. Ask for actual
  // built floors here, since run.deck also contains the park's snow ramps.
  if (indoors > 0.5 || resort?.level?.(x, z, sole + 0.04) >= sole - 0.04) return 'wood'
  if (world.within?.(x, y, z)) return 'ice'
  if (wet || sole < (world.water?.(x, z) ?? 0) || (z > 800 && sole < world.river?.(x, z))) return 'water'
  const u = (x - X0) / SPAN, v = (z - Z0) / DEEP
  const cover = world.cover?.(u, v)
  const bed = world.cover?.bed?.(u, v)
  if (frostland(x, z) > 0.5) {
    if (bed === 'rock' || bed === 'gravel') return bed
    return cover > 0.5 ? 'ice' : 'snow'
  }
  if (bed === 'snow') return 'snow'
  if (onPath(resort?.places, x, z)) return 'gravel'
  if (bed === 'rock' || bed === 'gravel') return bed
  if (redland(x, z) > 0.5) return cover > 0.45 ? 'grass' : 'sand'
  if (highland(x, z) > 0.5 && cover < 0.41) return cover > 0.08 ? 'gravel' : 'rock'
  return 'grass'
}

const vary = (amount = 0.1) => 1 + amount * (2 * Math.random() - 1)

// Gait supplies the contact time. At a run the sole rolls forward faster,
// the weight lands harder and the toe throws more loose material behind it.
export function footstep(sound, material, weight, side, speed = 0) {
  const run = clamp((Math.abs(speed) - 1.5) / 6.1)
  const force = clamp(weight, 0, 1.35) * vary(0.11) * (0.92 + 0.14 * run)
  const time = (1 - 0.34 * run) * vary(0.11)
  const pan = side * 0.31 * vary(0.16)
  const pitch = (1 + run * 0.12) * vary(0.11)
  const hit = (gain, length, from, to, delay = 0, tone = false, attack = 0.004) =>
    sound.burst(gain * force, length * time, from * pitch, to * pitch, delay * time, pan, tone, attack * time)
  const grains = (count, gain, freq, spacing) => {
    for (let i = 0; i < count; i++) {
      hit(gain * vary(0.38), 0.057 * vary(0.42), freq * vary(0.31), 740 * vary(0.2),
        0.018 + spacing * (i + Math.random() * 0.8), false, 0.002)
    }
  }

  if (material === 'wood') {
    // Heel click, two board resonances and a soft second knock from the toe.
    hit(0.24, 0.1, 2150, 320)
    hit(0.061, 0.25, 146, 111, 0.006, true)
    hit(0.024, 0.17, 323, 293, 0.009, true)
    hit(0.29, 0.17, 630, 155, 0.062)
    hit(0.032, 0.13, 169, 137, 0.065, true)
    hit(0.087, 0.37, 1310, 344, 0.086, false, 0.027)
  } else if (material === 'water') {
    hit(0.32, 0.18, 550, 148, 0, false, 0.014)
    hit(0.029, 0.092, 123, 211, 0.008, true)
    hit(0.197 + run * 0.07, 0.39, 3300, 890, 0.016, false, 0.025)
    hit(0.125, 0.56, 2150, 720, 0.13, false, 0.06)
    for (let i = 0; i < 4; i++) {
      const f = 370 + Math.random() * 1460
      hit(0.01 * vary(0.55), 0.047, f, 1.39 * f, 0.076 + 0.06 * (i + Math.random()), true)
    }
    grains(2, 0.053, 4310, 0.069)
  } else if (material === 'snow') {
    hit(0.41, 0.29, 660, 142, 0, false, 0.018)
    hit(0.16, 0.34, 1600, 360, 0.051, false, 0.046)
    hit(0.081, 0.44, 2630, 1130, 0.139, false, 0.053)
    grains(6, 0.096, 1920, 0.04)
    hit(0.016, 0.2, 490, 760 * vary(0.22), 0.06, true, 0.046)
  } else if (material === 'ice') {
    hit(0.26, 0.092, 2740, 570)
    hit(0.037, 0.11, 207, 121, 0, true)
    hit(0.011, 0.15, 1170, 1130, 0.004, true)
    hit(0.113, 0.42, 1250, 3880, 0.066, false, 0.061)
    hit(0.012, 0.14, 910, 1490, 0.09, true, 0.042)
    grains(2, 0.071, 4930, 0.046)
  } else if (material === 'grass') {
    hit(0.41, 0.24, 435, 92, 0, false, 0.011)
    hit(0.034, 0.17, 115, 57, 0.006, true, 0.012)
    hit(0.076, 0.21, 2900, 520, 0.012, false, 0.021)
    hit(0.083 + 0.032 * run, 0.34, 2110, 5150, 0.098, false, 0.082)
    hit(0.04, 0.27, 4740, 1400, 0.19, false, 0.024)
    grains(4, 0.043, 5190, 0.046)
  } else if (material === 'sand') {
    hit(0.34, 0.28, 390, 90, 0, false, 0.014)
    hit(0.145, 0.28, 1790, 390, 0.01, false, 0.018)
    hit(0.105, 0.46, 3040, 600, 0.084, false, 0.058)
    hit(0.075, 0.36, 1940, 410, 0.195, false, 0.049)
  } else if (material === 'gravel') {
    hit(0.33, 0.22, 610, 170)
    hit(0.12, 0.26, 2360, 420, 0.025, false, 0.025)
    grains(6, 0.125, 3850, 0.042)
    hit(0.024, 0.07, 774, 585, 0.048, true)
    hit(0.017, 0.052, 932, 750, 0.165 * vary(0.22), true)
  } else {
    hit(0.34, 0.19, 780, 120)
    hit(0.045, 0.17, 130, 62, 0.004, true)
    hit(0.166, 0.07, 3090, 665)
    hit(0.177, 0.17, 1360, 246, 0.051)
    hit(0.084, 0.16, 2280, 585, 0.108, false, 0.014)
  }
}
