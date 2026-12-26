import { holes } from '../src/holes.js'

// An automatic pilot for tests and pictures. It follows a list of waypoints,
// keeps a cushion over the ground and lines up with holes in the rock.
export const CENTRES = Object.fromEntries(Object.entries(holes).map(([k, [, x, y]]) => [k, [x, y]]))

// formations: the table in stone.json. picks: arch numbers, or [x, z, height
// above ground] for a free waypoint, or { gap: [x, y, z, yaw] } for an opening
// that has no number. steep: how steeply he may dive.
export function route(formations, picks, steep = 1.1) {
  const arches = formations.filter((f) => CENTRES[f[0]])
  return picks.flatMap((q) => {
    if (Array.isArray(q)) return [{ at: [q[0], q[1]], low: q[2] ?? 34, steep }]
    if (q.gap) {
      const [x, y, z, yaw] = q.gap,
        dir = [Math.sin(yaw), -Math.cos(yaw)]
      return [{ at: [x - dir[0] * 120, z - dir[1] * 120], low: 22, gate: true, steep }, { at: [x, z], y, dir, hole: true, steep }]
    }
    const [name, x, y, z, yaw, k, , flip = 1] = arches[q],
      cx = CENTRES[name][0] * flip,
      cy = CENTRES[name][1],
      dx = Math.sin(yaw),
      dz = Math.cos(yaw)
    const c = [x + Math.cos(yaw) * cx * k, y + cy * k, z - Math.sin(yaw) * cx * k]
    return [{ at: [c[0] - dx * 170, c[2] - dz * 170], low: 30, gate: true, steep }, { at: [c[0], c[2]], y: c[1], dir: [dx, dz], hole: true, steep }]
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
  let slope = w.steep ?? 1.1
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
// The line the pictures use: seven arches from the cliff to the valley.
export const LINE = [0, 1, [-210, -1240, 50], 3, 4, 5, 7, { gap: [-117.4, 794.1, -3321.7, 0.3] }, 10, [60, -3850, 45], [180, -4200, 60], [255, -4640, 80]]
// Down the two big canyons of Red Rim, and when to open.
export const NARROWS = [[3135, 640, 200], [3010, 380, 90], [3040, 130, 60], [3150, -160, 45], 13, [2940, -780, 35], [2930, -1040, 35], [3060, -1330, 35], 15, [3190, -1640, 60], [3160, -1790, 60], [3120, -1910, 55], 16, [2905, -2440, 45], 18, 19, 20, [3150, -3440, 75], [3085, -3550, 75], [3000, -3720, 75], [2985, -3840, 75], [3030, -4090, 80], [3190, -4320, 80]]
export const BLUE = [[4160, -520, 90], [4400, -760, 90], 34, [4215, -1420, 45], [4190, -1800, 45], 36, [4310, -2300, 45], [4290, -2560, 45], 37, 38, [4040, -3240, 45], [3900, -3560, 45], 39, [3430, -3960, 80], [3190, -4320, 80]]
// Through the ice: the tunnels in the order they are flown, joined to one line
// of [x, z, floor, half width, height]. Then the stick that keeps him on it.
export const bore = (tunnels, names) => names.flatMap((n, i) => tunnels[n].slice(i ? 1 : 0))
export function burrow(s, line, memory, columns = [], high = 0.38) {
  let i = memory.i ?? 0
  const far = (k) => Math.hypot(line[k][0] - s.x, line[k][1] - s.z)
  while (i < line.length - 1 && far(i + 1) < far(i) + 1) i++
  memory.i = i
  const look = (d) => {
    let k = i
    for (let sum = 0; k < line.length - 1 && sum < d; k++) sum += Math.hypot(line[k + 1][0] - line[k][0], line[k + 1][1] - line[k][1])
    return line[k]
  }
  let [ax, az] = look(52)
  // Round the columns, on the side with more room.
  for (const [x, z, r] of columns) {
    const d = Math.hypot(x - s.x, z - s.z)
    if (d > 105) continue
    const ux = (ax - s.x) / Math.hypot(ax - s.x, az - s.z),
      uz = (az - s.z) / Math.hypot(ax - s.x, az - s.z),
      along = (x - s.x) * ux + (z - s.z) * uz,
      beside = (x - s.x) * -uz + (z - s.z) * ux,
      need = r + 8 - Math.abs(beside)
    if (along < -4 || need < 0) continue
    const [mx, mz] = line.reduce((a, b) => (Math.hypot(a[0] - x, a[1] - z) < Math.hypot(b[0] - x, b[1] - z) ? a : b)),
      side = -Math.sign((x - mx) * -uz + (z - mz) * ux || beside || 1),
      k = Math.min(3, 52 / Math.max(14, along)) * (r + 8 + side * beside)
    ax += -uz * side * k
    az += ux * side * k
    break
  }
  const b = look(66),
    e = Math.atan2(ax - s.x, s.z - az) - s.yaw,
    off = Math.atan2(Math.sin(e), Math.cos(e)),
    want = (s.y - b[2] - b[4] * high) / Math.max(12, Math.hypot(b[0] - s.x, b[1] - s.z))
  return [Math.max(-1, Math.min(1, off * 4.4 - s.bank * 1.1)), Math.max(-1, Math.min(1, (s.climb / Math.max(5, s.ahead) + want) * 8))]
}
// Under the glacier: the way in, the tunnels, the gorge below its mouth.
// The Fourteeners fall to the south.
export const MONARCH = [[-230, 2480, 120], [-40, 2800, 150], [80, 2985, 75], 125, [30, 3480, 80], 126, [-20, 4330, 90], [100, 4640, 70], 127, [60, 5150, 45], 128, [130, 5760, 60], 129, [-40, 6180, 60], 130, [-100, 6720, 70], [-90, 6830, 110], [60, 7080, 140], [205, 7345, 150]]
export const KNIFE = [[980, 3610, 150], [790, 3640, 110], 134, [290, 4270, 90], [215, 4880, 120], [235, 5500, 180], [290, 6200, 160], [300, 6800, 150], [205, 7345, 150]]
export const ICEFALL = [[-3930, 830, 70], [-4040, 650, 50], 87, [-4085, 200, 40], [-4070, -120, 45], [-4045, -560, 40], [-4010, -820, 45], [-3950, -1080, 45], 90, [-3945, -1480, 45], [-3935, -1640, 36], [-3960, -1850, 45], 91, [-3885, -2230, 45], 92, [-3870, -2780, 45], [-3860, -3130, 60], [-3872, -3500, 60], 93, [-3700, -4090, 110], [-3420, -4340, 170]]
export const TUNNEL = { before: [86, [-3888, 480, 30]], through: ['throat', 'east', 'cross', 'trunk', 'right', 'tail'], after: [[-3760, -3250, 26], [-3705, -3440, 26], 85, [-3690, -3860, 140], [-3420, -4340, 190]] }
