// Driving line in plan view. Keep the distance along the actual survey,
// including its uneven spacing, independent of the surface under the tyres.
import { clamp, mix, smooth } from './world.js'
import { deckOffset } from './mtb-park.js'

const { abs, atan2, cos, hypot, max, min, sin, sqrt } = Math
export const angle = a => atan2(sin(a), cos(a))
const cell = x => Math.floor(x / 16)
const key = (i, j) => i * 65536 + j
const notice = 54, approach = 21, exit = 17

// Blend out from the main line before the boards, follow the centre of
// each plank, then carry the runout back to dirt.
function offset(spec, d) {
  const { from, to } = spec
  return deckOffset(spec, clamp(d, from, to)) * smooth(from - approach, from, d) * smooth(to + exit, to, d)
}

export class TrailGuide {
  constructor(trails, height) {
    this.grid = new Map()
    this.lines = trails.map(({ points, finishIndex, features = [], wood = [] }, route) => {
      const line = []
      let distance = 0
      for (let i = 1; i < points.length; i++) {
        const [x, z] = points[i - 1], [X, Z] = points[i]
        const length = hypot(X - x, Z - z)
        if (!length) continue
        const p = { x, z, route, index: line.length, distance, length,
          dx: (X - x) / length, dz: (Z - z) / length, yaw: atan2(X - x, Z - z),
          grade: (height(x, z) - height(X, Z)) / length }
        line.push(p)
        distance += length
        for (let u = cell(min(x, X)); u <= cell(max(x, X)); u++)
          for (let v = cell(min(z, Z)); v <= cell(max(z, Z)); v++) {
            const id = key(u, v)
            if (!this.grid.has(id)) this.grid.set(id, [])
            this.grid.get(id).push(p)
          }
      }
      // While lining up a jump, aim partway into the landing. A bike
      // cannot turn in midair. Scrub speed earlier on curved runouts.
      for (const [kind, i] of features) {
        if (kind !== 'jump' || !line[i]) continue
        const timber = wood.some(q => q.type === 'kicker' && q.i === i)
        const lip = line[i].distance + (timber ? 0.95 : -0.56)
        const ahead = line[min(i + (timber ? 9 : 7), line.length - 1)]
        const turn = abs(angle(ahead.yaw - line[i].yaw))
        const target = mix(timber ? 15.2 : 17, 10.6, smooth(0.03, 0.32, turn))
        const launch = { lip, target, time: timber ? 1.62 : 1.08 }
        for (let j = i + 1; j >= max(0, i - 7); j--) if (line[j]) line[j].launch = launch
      }
      // Work backwards from tight turns and steep drops. The controller
      // can then ease off several bike lengths before the corner.
      const finish = line[finishIndex]?.distance ?? distance
      let next = 2.2
      for (let i = line.length - 1; i >= 0; i--) {
        const p = line[i], a = line[max(0, i - 2)], b = line[min(line.length - 1, i + 2)]
        const bend = abs(angle(b.yaw - a.yaw)) / max(1, b.distance - a.distance)
        const limit = mix(19.5, 7, smooth(0.65, 1.3, p.grade))
        p.target = next = p.distance >= finish ? 2.2 : min(limit, p.launch?.target ?? Infinity, sqrt(5.8 / max(bend, 0.01)), sqrt(next * next + 6 * p.length))
      }
      for (const spec of wood) {
        if (!spec.side) continue
        const start = line[spec.i].distance + spec.from
        for (let i = spec.i; i >= 0 && line[i].distance + line[i].length > start - notice; i--)
          line[i].branch = spec
      }
      return { line, distance: finish }
    })
  }

  locate(b) {
    let best = 16 * 16, segment, along
    const u = cell(b.x), v = cell(b.z)
    for (let i = u - 1; i <= u + 1; i++) for (let j = v - 1; j <= v + 1; j++) {
      const nearby = this.grid.get(key(i, j))
      if (!nearby) continue
      for (const p of nearby) {
        if (b.route >= 0 && p.route !== b.route) continue
        const x = b.x - p.x, z = b.z - p.z
        const s = clamp(x * p.dx + z * p.dz, 0, p.length)
        const d = (x - s * p.dx) ** 2 + (z - s * p.dz) ** 2
        if (d < best) {
          best = d
          segment = p
          along = s
        }
      }
    }
    b.offTrail = segment ? sqrt(best) : Infinity
    b.segment = segment
    if (!segment) {
      b.line = b.option = null
      return
    }
    const { distance, line } = this.lines[segment.route]
    b.s = segment.distance + along
    if (b.route >= 0 && b.s >= distance && b.offTrail < 2.7) b.finished = true
    b.progress = b.finished ? 1 : min(b.s / distance, 0.999)
    if (b.line) {
      const d = b.s - line[b.line.i].distance
      const across = (b.x - segment.x) * segment.dz - (b.z - segment.z) * segment.dx
      if (d > b.line.to + exit || d < b.line.from - notice ||
        abs(across - offset(b.line, d)) > 4.5 || b.escape > 0.8) b.line = null
    }
    const spec = segment.branch
    if (!b.line && spec && b.route >= 0 && b.offTrail < 2 && b.escape < 0.8 && abs(angle(b.heading - segment.yaw)) < 0.65) {
      const ahead = line[spec.i].distance + spec.from - b.s
      if (ahead <= notice && ahead >= approach) {
        b.option ??= { type: spec.type, side: spec.side }
        b.option.distance = ahead
        return
      }
    }
    b.option = null
  }

  // Scrub speed before changing lanes. Plan for 8 m/s entering the
  // narrow section, then ease back onto the pedals past the last plank.
  branchSpeed(b) {
    const { i, from, to } = b.line
    const d = b.s - this.lines[b.route].line[i].distance
    return sqrt(8 * 8 + 8 * max(0, from - approach - d, d - to))
  }

  // The rider can also pop on an unmarked bend. Aim the takeoff at the
  // forecast touchdown point while both tyres still have purchase.
  jump(b, turn) {
    const speed = hypot(b.vx, b.vz)
    const span = speed * b.airLeft()
    if (span < 3) return
    const error = this.aim(b, b.s + span, turn)
    b.heading += clamp(error, -0.2, 0.2)
    b.vx = sin(b.heading) * speed
    b.vz = cos(b.heading) * speed
  }

  // Pure pursuit. Steer towards a point farther ahead at speed. Only the
  // tyres turn the bike, never move it onto the line or set its heading.
  steer(b, speed, turn) {
    const p = b.segment
    if (!p) return 0
    const launch = p.launch
    const duration = launch ? (launch.lip - b.s) / max(speed, 1) : Infinity
    const anticipate = smooth(0.82, 0.05, duration) * smooth(-0.03, 0.04, duration)
    const look = clamp(0.55 * speed, 3, 9)
    const aim = b.s + mix(look, max(look, (launch?.time ?? 0) * speed * 0.89), anticipate)
    const error = this.aim(b, aim, turn)
    const gain = mix(2 * max(2, speed) / max(2, b.look), 6, anticipate)
    return clamp(gain * sin(error), -1.8, 1.8)
  }

  aim(b, aim, turn) {
    const p = b.segment
    const { line } = this.lines[p.route]
    let q = p
    while (q.index + 1 < line.length && aim > q.distance + q.length) q = line[q.index + 1]
    const side = b.line ? -offset(b.line, aim - line[b.line.i].distance) : b.auto ? 0.95 * turn : 0
    const x = q.x + (aim - q.distance) * q.dx - q.dz * side - b.x
    const z = q.z + (aim - q.distance) * q.dz + q.dx * side - b.z
    b.look = hypot(x, z)
    return angle(atan2(x, z) - b.heading)
  }
}
