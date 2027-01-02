import { goalOf, starts } from './world.js'

// Picking a place on the map: where he can stand near it, which way he faces.
const { hypot, sin, cos, atan2, PI } = Math
export function steepness(world, x, z, e = 1.5) {
  return hypot(world.height(x + e, z) - world.height(x - e, z), world.height(x, z + e) - world.height(x, z - e)) / (2 * e)
}
// Downhill as seen from there, over a longer stretch than one hump.
export function downhill(world, x, z, e = 30) {
  const h = (a, b) => Math.max(0, world.height(a, b)),
    gx = h(x + e, z) - h(x - e, z),
    gz = h(x, z + e) - h(x, z - e)
  const field = goalOf({ x, z })
  return hypot(gx, gz) < 0.4 ? atan2(field.x - x, z - field.z) : atan2(-gx, gz)
}
// The nearest dry, open, fairly level ground, or null. `level` finds floors
// that people built, which are somebody's house.
export function standing(world, blocked, level, x, z, far = 40) {
  const free = (px, pz) => {
    const h = world.height(px, pz)
    if (h < (world.water?.(px, pz) ?? 0) + 0.5 || h < 1 || steepness(world, px, pz) > 0.85 || level(px, pz, Infinity) > h - 0.5) return false
    for (const [u, v] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) for (const up of [0.5, 1.1, 1.8]) if (blocked(px + u, h + up, pz + v)) return false
    return true
  }
  for (let r = 0; r <= far; r += 2)
    for (let k = 0, n = Math.max(1, Math.round(r * 2)); k < n; k++) {
      const a = (k / n) * 2 * PI,
        px = x + r * sin(a),
        pz = z + r * cos(a)
      if (free(px, pz)) return { x: px, z: pz }
    }
  return null
}
// A roof is a valid place to recover. Look just below the body, never
// snap him up through a ceiling or down a cliff to the valley floor.
export function recoverySpot(world, blocked, level, x, y, z) {
  const deck = level(x, z, y + 0.1)
  if (y - deck < 1.2 && deck >= world.height(x, z)) {
    const room = [[0, 0], [0.26, 0], [-0.26, 0], [0, 0.26], [0, -0.26]].every(([u, v]) => {
      const h = level(x + u, z + v, deck + 0.26)
      if (Math.abs(h - deck) > 0.26) return false
      for (const up of [0.29, 0.85, 1.3, 1.84]) if (blocked(x + u, deck + up, z + v)) return false
      return true
    })
    if (room) return { x, z, y: deck + 0.02 }
  }
  return y - world.height(x, z) > 6 ? null : standing(world, blocked, level, x, z, 60)
}
export function onFoot(world, { x, z }, clearView) {
  const yaw = downhill(world, x, z)
  const start = { name: 'Drop point', x, z, yaw, foot: true }
  if (!clearView) return start
  const eye = world.height(x, z) + 1.64
  // Keep the pin and the downhill direction whenever possible. If a tree
  // fills the middle of the view, look through the nearest downhill gap.
  for (const offset of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
    const a = yaw + offset * PI / 12
    if (world.height(x + 8 * sin(a), z - 8 * cos(a)) >= eye || !clearView(x, eye, z, a)) continue
    start.yaw = a
    break
  }
  return start
}
export const fromAbove = (world, x, z, height) => ({ name: 'Drop point', x, z, yaw: downhill(world, x, z, 200), air: height })
// "1,240 m · steep · 310 m from Ridge hut"
export function describe(world, x, z) {
  const h = world.height(x, z),
    s = steepness(world, x, z, 6),
    near = starts.filter((q) => !q.air).reduce((a, b) => (hypot(a.x - x, a.z - z) < hypot(b.x - x, b.z - z) ? a : b)),
    far = hypot(near.x - x, near.z - z),
    fmt = (v) => Math.round(v).toLocaleString('en-US')
  return (h < (world.water?.(x, z) ?? 0) + 0.3 || h < 0.5 ? 'Water' : fmt(h) + ' m' + (s > 1.1 ? ' · cliff' : s > 0.55 ? ' · steep' : '')) + ' · ' + (far > 950 ? (far / 1000).toFixed(1) + ' km' : fmt(far) + ' m') + ' from ' + near.name
}
