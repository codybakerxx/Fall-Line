// A single survey for the snowcats, the map, tree clearance and the turn
// under the Fjord Express. q is distance north from the head of Baker Park.
const clamp = t => Math.max(0, Math.min(1, t))
const ease = t => clamp(t) ** 2 * (3 - 2 * clamp(t))

export const parkEnd = 1720
export const cliffAt = 2814
export const centre = q => -3150 - 270 * ease((q - 1630) / 1035)
export const widthAt = q => 36 - 22 * ease((q - 1450) / 160) + 2 * ease((q - 2640) / 70)

// Two cabins originally stood on the new pistes. The neighbouring
// terraces are cut into the hillside behind the safety fencing.
const terraces = [
  [-3118, -2330, -3101, -2330, 984],
  [-3095, -2372, -3095, -2372, 953],
  [-3420, -4120, -3376, -4120, 75],
  [-3448, -4165, -3360, -4147, 74],
]

export function cabinSite(x, z) {
  const site = terraces.find(([a, b]) => x === a && z === b)
  return site ? [site[2], site[3]] : [x, z]
}

export function raceClearing(x, z, extra = 0) {
  if (x < -3470 || x > -3076 || z > -2038 || z < -4280) return false
  for (const [, , a, b] of terraces)
    if (Math.abs(x - a) < 10 + extra && Math.abs(z - b) < 10 + extra) return true
  const q = -1338 - z
  return Math.abs(x - centre(q)) <= widthAt(q) + 3 + extra
}

export function trail(a, b, step = 9) {
  const n = Math.ceil((b - a) / step)
  return Array.from({ length: n + 1 }, (_, i) => {
    const q = a + (b - a) * i / n
    return [centre(q), -1338 - q]
  })
}

// Surveyed elevation and grade. Keep steady pitch through the rails, ease
// down onto the traversing trail, then roll over the natural cliff edge.
const profile = [
  [700, 1095.8, .358], [850, 1042.1, .358], [1080, 948, .42],
  [1340, 837, .46], [1640, 679, .56], [1920, 516, .49],
  [2070, 462, .44], [2230, 370, .63], [2420, 251, .54],
  [2630, 139, .51], [2814, 55, .43], [2833, 39, .16],
  [2848, 37, .43], [2904, 11, .61], [2915, 5.8, .16], [2927, 5, 0],
]
function elevation(s) {
  for (let i = 1; i < profile.length; i++) {
    const [b, y1, k1] = profile[i]
    if (s > b) continue
    const [a, y0, k0] = profile[i - 1], t = (s - a) / (b - a)
    return y0 + (y1 - y0) * ease(t) + (b - a) * t * (1 - t) * (t * k1 - (1 - t) * k0)
  }
  return 5
}

// Work directly on the 5 m survey, before either the collision code or
// the renderer sees it. The far survey and the original files stay intact.
export function gradePark(near, left, south, cols, step, unit) {
  const row = z => Math.floor((z - south) / step)
  for (let j = row(-4265); j <= row(-2038); j++) {
    const q = -1338 - (south + (j + .5) * step)
    const fade = ease((q - 700) / 40) * ease((2927 - q) / 20)
    if (!fade) continue
    const x = centre(q), w = widthAt(q)
    const h = elevation(q)
    const bank = (centre(q + 5) - centre(q - 5)) / 10
    const slope = (elevation(q + 5) - elevation(q - 5)) / 10
    const end = Math.ceil((x + w + 24 - left) / step)
    for (let i = Math.floor((x - w - 24 - left) / step); i < end; i++) {
      const u = left + (i + .5) * step - x
      // Keep the lodge, including its front steps, on its original pad.
      const lodge = ease((q - 858) / 31) * ease((1000 - q) / 31) * ease((-u - 19) / 15)
      const t = fade * ease((w + 24 - Math.abs(u)) / 24) * (1 - lodge)
      if (!t) continue
      // Tilt towards the line through the S-bend. Gentle banks guide a
      // loose board back into the trough without trapping a traverse.
      const y = h + bank * slope * u / (1 + bank * bank)
        + .008 * u * u * ease((q - 1630) / 70) * ease((2680 - q) / 70)
      const k = j * cols + i
      near[k] = Math.round(near[k] + ((y + 512) / unit - near[k]) * t)
    }
  }
  for (const [, , x, z, h] of terraces) {
    const middle = Math.floor((x - left) / step)
    for (let j = row(z) - 5; j <= row(z) + 5; j++) {
      for (let i = middle - 5; i <= middle + 5; i++) {
        const dx = Math.abs(left + (i + .5) * step - x)
        const dz = Math.abs(south + (j + .5) * step - z)
        const t = ease((20 - dx) / 11) * ease((22 - dz) / 13)
        const k = j * cols + i
        near[k] = Math.round(near[k] + ((h + 512) / unit - near[k]) * t)
      }
    }
  }
}
