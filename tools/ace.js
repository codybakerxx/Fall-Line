// An automatic pilot for tests and pictures. It follows a list of waypoints,
// keeps a cushion over the ground and lines up with holes in the rock.
export const CENTRES = { twin: [-17.5, 11.5], grand: [1, 14], mid: [2.5, 9], eye: [-2, 8.4], gate: [0, 12], bridge: [0, -14], window: [-3, 16], delicate: [0, 9] }

// formations: the table in stone.json. picks: arch numbers, or [x, z, height
// above ground] for a free waypoint.
export function route(formations, picks) {
  const arches = formations.filter((f) => CENTRES[f[0]])
  return picks.flatMap((q) => {
    if (Array.isArray(q)) return [{ at: [q[0], q[1]], low: q[2] ?? 34 }]
    const [name, x, y, z, yaw, k, , flip = 1] = arches[q],
      cx = CENTRES[name][0] * flip,
      cy = CENTRES[name][1],
      dx = Math.sin(yaw),
      dz = Math.cos(yaw)
    const c = [x + Math.cos(yaw) * cx * k, y + cy * k, z - Math.sin(yaw) * cx * k]
    return [{ at: [c[0] - dx * 170, c[2] - dz * 170], low: 30, gate: true }, { at: [c[0], c[2]], y: c[1], dir: [dx, dz], hole: true }]
  })
}
// s: x, y, z, yaw, bank, ahead (forward speed), climb. Returns the stick.
export function steer(s, way, height, memory) {
  let i = memory.i ?? 0
  while (i < way.length - 1) {
    const { at, hole, dir } = way[i],
      b = way[i + 1].at,
      dx = dir ? dir[0] : b[0] - at[0],
      dz = dir ? dir[1] : b[1] - at[1]
    const past = (s.x - at[0]) * dx + (s.z - at[1]) * dz > (hole ? 6 : 0)
    if (past || (!hole && Math.hypot(at[0] - s.x, at[1] - s.z) < 40)) i++
    else break
  }
  memory.i = i
  const w = way[i]
  let [x, z] = w.at
  // Join the axis of the hole early instead of cutting across to it.
  if (w.hole) {
    const along = (s.x - x) * w.dir[0] + (s.z - z) * w.dir[1]
    if (along < -30) {
      x += w.dir[0] * along * 0.45
      z += w.dir[1] * along * 0.45
    }
  }
  const dx = x - s.x,
    dz = z - s.z,
    error = Math.atan2(dx, -dz) - s.yaw,
    off = Math.atan2(Math.sin(error), Math.cos(error))
  const turn = Math.max(-1, Math.min(1, off * (w.hole ? 5 : 2.6) - s.bank * 1.1))
  const now = s.climb / Math.max(5, s.ahead),
    ux = Math.sin(s.yaw),
    uz = -Math.cos(s.yaw)
  const cushion = w.hole ? 3 : w.low,
    D = Math.max(4, Math.hypot(w.at[0] - s.x, w.at[1] - s.z))
  let slope = 1.1
  for (const d of [20, 40, 65, 95, 135, 185]) if (!w.hole || d < D) slope = Math.min(slope, (s.y - height(s.x + ux * d, s.z + uz * d) - cushion) / d)
  if (w.hole) slope = Math.min(slope, (s.y - w.y) / D)
  return [turn, Math.max(-1, Math.min(1, (now + slope) * 4.5))]
}
// Under canopy: circle off the spare height beside the field, then fly in and
// flare. Same state as steer(), plus clearance and the time since opening.
export function land(s, field) {
  const dx = field.x - s.x,
    dz = field.z - s.z,
    D = Math.hypot(dx, dz)
  const e = Math.atan2(dx, -dz) - s.yaw,
    off = Math.atan2(Math.sin(e), Math.cos(e))
  const spare = s.clearance * 2.15 - D
  // Point at the field first. Only then spend height, in wide turns.
  const turn = spare > 85 && D < 160 ? 0.9 : Math.max(-1, Math.min(1, off * 4 - s.bank * 0.8))
  return [s.clearance < 7 ? turn * 0.2 : turn, s.clearance < 3.2 ? -0.8 : 0]
}
// The line the pictures use: six arches from the cliff to the valley.
export const LINE = [0, 1, [-180, -1350], 4, 5, 7, [-60, -3350, 40], 10, [60, -3850, 45], [180, -4200, 60], [255, -4640, 80]]
