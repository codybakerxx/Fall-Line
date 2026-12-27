// Eastings at 50 m intervals, from the head of each wood down to the piste.
// A gentle curve between samples follows the natural rolls in the snow.
// Both the map and the people thinning the trees use this same survey.
export function glade(name, note, z, half, spacing, guide) {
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
  return { name, start, half, spacing, centre, points, left: Math.min(...guide) - half, right: Math.max(...guide) + half }
}

export const glades = [
  glade('Fir Glades', 'wide turns through the firs to Elk Glade', -2380, 48, 16,
    [-3066, -3062, -3074, -3074, -3068, -3068, -3072, -3076, -3088, -3104, -3116, -3124, -3132, -3140]),
  glade('Raven Glades', 'steep rolls through the trees to Viking', -3360, 52, 12,
    [-3470, -3477, -3479, -3476, -3471, -3457, -3433, -3411, -3407, -3415, -3430, -3445, -3431]),
]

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
