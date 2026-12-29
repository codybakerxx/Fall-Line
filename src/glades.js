// Eastings at 50 m intervals, from the head of each wood down to the piste.
// A gentle curve between samples follows the natural rolls in the snow.
// Both the map and the people thinning the trees use this same survey.
export function glade(name, note, z, half, spacing, guide, grade) {
  const end = guide.length - 1
  function centre(distance) {
    const t = Math.max(0, Math.min(end, distance / 50))
    const i = Math.min(end - 1, Math.floor(t)), f = t - i
    const a = guide[Math.max(0, i - 1)], b = guide[i], c = guide[i + 1], d = guide[Math.min(end, i + 2)]
    return b + f * 0.5 * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
  }
  const points = Array.from({ length: end * 10 + 1 }, (_, i) => [centre(i * 5), z - i * 5])
  const x = guide[0], yaw = Math.atan2(centre(20) - x, 20)
  const start = { name, route: 'Ski or board · ' + note, x, z, yaw, board: true, foot: true }
  return { name, start, half, spacing, centre, points, grade, left: Math.min(...guide) - half, right: Math.max(...guide) + half }
}

// Each grade station gives metres down the wood, extra height and half-width.
// Raise the entries and carry the pitch across the flat shelves between rolls.
export const glades = [
  glade('Fir Glades', 'wide turns through the firs to Elk Glade', -2380, 48, 16,
    [-3066, -3062, -3074, -3074, -3068, -3068, -3072, -3076, -3088, -3104, -3116, -3124, -3132, -3140],
    [[-55, 0, 28], [0, 16, 28], [30, 17, 42], [100, 3, 37], [130, 8, 34],
      [190, -2, 34], [235, 2, 38], [290, -8, 38], [365, 0, 34]]),
  glade('Raven Glades', 'steep rolls through the trees to Viking', -3360, 52, 12,
    [-3465, -3475, -3479, -3476, -3471, -3457, -3433, -3411, -3407, -3415, -3430, -3445, -3431],
    [[-15, 0, 5], [0, 4, 9], [185, 0, 8], [235, 5, 20], [280, 0, 24], [365, 3, 18], [410, 0, 6]]),
]

// Shape the shared 5 m survey once, before planting the trees. Blend into the
// neighbouring slopes across the sides and leave both groomed exits alone.
export function gradeGlades(near, left, south, cols, step, unit) {
  const ease = t => t * t * (3 - 2 * t)
  for (const { start, centre, grade } of glades) {
    const row = d => Math.floor((start.z - d - south) / step)
    for (let j = row(grade.at(-1)[0]); j <= row(grade[0][0]); j++) {
      const d = start.z - (south + (j + 0.5) * step)
      const k = grade.findIndex(([at]) => at >= d)
      if (k <= 0) continue
      const [a, h0, w0] = grade[k - 1], [b, h1, w1] = grade[k]
      const t = ease((d - a) / (b - a))
      const x = centre(d), h = h0 + t * (h1 - h0), w = w0 + t * (w1 - w0)
      for (let i = Math.floor((x - w - left) / step); i <= (x + w - left) / step; i++) {
        const side = Math.abs(left + (i + 0.5) * step - x)
        if (side >= w) continue
        const weight = ease(Math.min(1, (w - side) / (w * 0.7)))
        near[j * cols + i] += Math.round(h * weight / unit)
      }
    }
  }
}

// Thin the existing irregular survey, never plant new obstacles on a ski run,
// NPC line or chair lift. One pass in planting order at every detail setting
// gives even a phone the same trunks to aim between. Return zero for ordinary
// forest, a negative size to remove a tree or the retained height in metres.
export function thinGlades() {
  const trees = []
  return (x, z, height) => {
    for (const g of glades) {
      const edge = 30
      if (x < g.left - edge || x > g.right + edge || z > g.start.z + edge || z < g.points.at(-1)[1] - edge) continue
      const d = g.start.z - z, side = x - g.centre(d)
      const border = Math.max(-d, g.points.at(-1)[1] - z, Math.abs(side) - g.half, 0)
      if (border >= edge) continue
      // Leave room to see the first turn, then a sinuous thread through
      // either side of which more lines open up between the trunks.
      if (Math.abs(side) < 9.4 + 1.5 * Math.max(0, Math.min(1, (105 - d) / 65))) return -1
      // Ease back into denser, taller woods beyond the sides of each glade.
      const fade = border / edge
      const gap = g.spacing * (1 - fade)
      for (const tree of trees) {
        if (Math.abs(tree.z - z) < g.spacing && (tree.x - x) ** 2 + (tree.z - z) ** 2 < Math.max(tree.gap, gap) ** 2)
          return -1
      }
      trees.push({ x, z, gap })
      const size = Math.min(height, 10 + 0.31 * height)
      return size + (height - size) * fade
    }
    return 0
  }
}
