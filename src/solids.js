// Boxes to bump into and floors to stand on, found by a 12 m grid so a village
// of furnished houses costs no more to ask about than an empty meadow.
//
// Solid: { x, z, y, top, w, d, cos, sin } with half sizes w and d along its own
// axes. Floor: { x, z, y, w, d, cos, sin, rise } where `rise` is metres of
// height per metre along its own z, for stairs and ramps. A solid that is
// `open` lets him through, a `soft` one is furniture, and one with a `ridge` is
// a pitched roof.
const CELL = 12
const key = (i, j) => i * 65536 + j

// The enclosed gable ends at the wall. Only the boards project beyond it.
// Keeping them separate leaves real headroom under the eaves on a slope.
export function closedGable(solids, x, y, z, yaw, hw, hd, e, rise, over, depth, thickness) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw)
  solids.push(
    { x, y, z, cos, sin, w: hw, d: hd, margin: 0.24, top: e + rise, ridge: { e, rise, hw, filled: true, thickness: 0 } },
    { x, y: e - over * rise / hw, z, cos, sin, w: hw + over, d: hd + depth, top: e + rise + thickness,
      ridge: { e, rise, hw, thickness } },
  )
}

function topAt(o, u, v) {
  if (o.pyramid) return o.top - (o.top - o.y) * Math.max(Math.abs(u) / o.w, Math.abs(v) / o.d)
  return o.ridge ? o.top - Math.abs(u) * o.ridge.rise / o.ridge.hw : o.top
}

// When the line a + d*t first reaches [lo, hi]. Negating the time
// for the reverse direction gives the other end of the interval.
function enter(a, d, lo, hi) {
  if (d === 0) return a < lo || a > hi ? Infinity : -Infinity
  return ((d > 0 ? lo : hi) - a) / d
}

// A short lintel or a glancing corner can fit between two point probes.
// Clip the step against the three slabs of the box in its own frame.
function entry(o, x, y, z, dx, dy, dz, below, above, side = 0, radius = 0) {
  const u = x * o.cos - z * o.sin, du = dx * o.cos - dz * o.sin
  const v = x * o.sin + z * o.cos, dv = dx * o.sin + dz * o.cos
  // Leave shoulder room on foot, without enlarging flight or camera hits.
  const margin = radius || (above ? o.margin ?? 0 : 0), d = o.d + margin
  const lo = side > 0 ? 0 : -o.w - margin, hi = side < 0 ? 0 : o.w + margin
  let start = Math.max(0, enter(u, du, lo, hi), enter(v, dv, -d, d), enter(y, dy, o.y - above - radius, o.top + below + radius))
  let end = Math.min(1, -enter(u, -du, lo, hi), -enter(v, -dv, -d, d), -enter(y, -dy, o.y - above - radius, o.top + below + radius))
  if (side && start <= end) {
    const { hw, rise, filled, thickness = 0.5 } = o.ridge, slope = side * rise / hw
    const h = y - o.top + slope * u, dh = dy + slope * du
    const pad = radius && radius * Math.hypot(1, slope)
    const underside = filled ? -Infinity : -thickness - above - pad
    start = Math.max(start, enter(h, dh, underside, below + pad))
    end = Math.min(end, -enter(h, -dh, underside, below + pad))
  } else if (o.pyramid && start <= end) {
    // Clip against all four rising planes. A single box misses the tip
    // and catches flyers in clear air around the spire.
    for (const k of [-1, 1]) {
      const sx = k * (o.top - o.y) / o.w, sz = k * (o.top - o.y) / o.d
      const a = y - o.top + sx * u, b = y - o.top + sz * v
      const da = dy + sx * du, db = dy + sz * dv
      const px = below + radius * Math.hypot(1, sx), pz = below + radius * Math.hypot(1, sz)
      start = Math.max(start, enter(a, da, -Infinity, px), enter(b, db, -Infinity, pz))
      end = Math.min(end, -enter(a, -da, -Infinity, px), -enter(b, -db, -Infinity, pz))
    }
  }
  // A point already touching the box can move away from it.
  return start <= end && end > 0 ? start : Infinity
}

export class Solids {
  constructor() {
    this.boxes = new Map()
    this.floors = new Map()
    this.list = []
  }
  put(map, o) {
    const m = o.margin ?? 0, r = Math.hypot(o.w + m, o.d + m)
    for (let i = Math.floor((o.x - r) / CELL); i <= Math.floor((o.x + r) / CELL); i++)
      for (let j = Math.floor((o.z - r) / CELL); j <= Math.floor((o.z + r) / CELL); j++) {
        const k = key(i, j)
        if (!map.has(k)) map.set(k, [])
        map.get(k).push(o)
      }
  }
  add(o) {
    // A tall balcony door can leave no space for a lintel below the
    // eaves. Never pass an inverted or empty box to the crash solver.
    if (o.top <= o.y || o.w <= 0 || o.d <= 0) return o
    this.list.push(o)
    this.put(this.boxes, o)
    if ((o.ridge && !o.ridge.filled) || o.walkable) this.floor(o)
    return o
  }
  floor(o) {
    this.put(this.floors, o)
    return o
  }
  // `eye` looks over furniture, as a camera may.
  hit(x, y, z, eye = false, skipLift = false) {
    const near = this.boxes.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))
    if (!near) return null
    for (const o of near) {
      if (y > o.top || y < o.y || o.open || (eye && o.soft) || (skipLift && o.lift)) continue
      const dx = x - o.x,
        dz = z - o.z
      const u = Math.abs(dx * o.cos - dz * o.sin), v = Math.abs(dx * o.sin + dz * o.cos)
      if (u > o.w || v > o.d) continue
      if (o.ridge || o.pyramid) {
        const top = topAt(o, u, v)
        if (y > top || (o.ridge && !o.ridge.filled && y < top - (o.ridge.thickness ?? 0.5))) continue
      }
      return o
    }
    return null
  }
  // Check the local grid before posing any limbs for a flyby.
  nearBuilding(x, y, z, r) {
    const right = Math.floor((x + r) / CELL), front = Math.floor((z + r) / CELL)
    for (let i = Math.floor((x - r) / CELL); i <= right; i++)
      for (let j = Math.floor((z - r) / CELL); j <= front; j++) {
        const near = this.boxes.get(key(i, j))
        if (!near) continue
        for (const o of near) if (!o.open && !o.lift && !o.soft && o.y <= y + r && o.top >= y - r) return true
      }
    return false
  }
  // Usually one empty cell. Reusing the point-query grid also covers the
  // two side cells when the step cuts diagonally across a grid corner.
  sweep(x, y, z, x1, y1, z1, skipLift = false, below = 0, above = 0, radius = 0) {
    const left = Math.floor((Math.min(x, x1) - radius) / CELL), right = Math.floor((Math.max(x, x1) + radius) / CELL)
    const back = Math.floor((Math.min(z, z1) - radius) / CELL), front = Math.floor((Math.max(z, z1) + radius) / CELL)
    const low = Math.min(y, y1) - below - radius, high = Math.max(y, y1) + above + radius
    const dx = x1 - x, dy = y1 - y, dz = z1 - z
    let first = Infinity
    for (let i = left; i <= right; i++) for (let j = back; j <= front; j++) {
      const near = this.boxes.get(key(i, j))
      if (!near) continue
      for (const o of near) {
        if (o.open || o.top < low || o.y > high || (skipLift && o.lift)) continue
        const a = x - o.x, b = z - o.z
        // Furniture already has extra width for the body. The open space
        // over a chair seat still has to be usable in a narrow room.
        if (o.soft) {
          if (!radius) first = Math.min(first, entry(o, a, y, b, dx, dy, dz, 0, 0))
        } else if (o.ridge) {
          first = Math.min(first, entry(o, a, y, b, dx, dy, dz, below, above, -1, radius),
            entry(o, a, y, b, dx, dy, dz, below, above, 1, radius))
        } else first = Math.min(first, entry(o, a, y, b, dx, dy, dz, below, above, 0, radius))
      }
    }
    return first === Infinity ? null : first
  }
  // Top of the highest box under a point.
  under(x, y, z) {
    let top = -1
    for (const o of this.boxes.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      if (o.top <= top || o.open) continue
      const dx = x - o.x,
        dz = z - o.z, u = dx * o.cos - dz * o.sin, v = dx * o.sin + dz * o.cos
      if (Math.abs(u) > o.w || Math.abs(v) > o.d) continue
      const h = topAt(o, u, v)
      if (h <= y && h > top) top = h
    }
    return top
  }
  // The highest floor at (x, z) that is not above `feet`.
  level(x, z, feet) {
    let best = -Infinity
    for (const o of this.floors.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const dx = x - o.x,
        dz = z - o.z,
        u = dx * o.cos - dz * o.sin,
        v = dx * o.sin + dz * o.cos
      if (Math.abs(u) > o.w || Math.abs(v) > o.d || o.open) continue
      const y = o.top === undefined ? o.y + v * (o.rise ?? 0) : topAt(o, u, v)
      if (y <= feet && y > best) best = y
    }
    return best
  }
  near(x, z, radius) {
    return this.list.filter((o) => Math.hypot(o.x - x, o.z - z) < radius + Math.hypot(o.w, o.d))
  }
}

// Collects both in the frame of one building.
export class Site {
  constructor(solids, x, y, z, yaw) {
    Object.assign(this, { solids, x, y, z, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) })
  }
  world(u, v) {
    return [this.x + u * this.cos + v * this.sin, this.z - u * this.sin + v * this.cos]
  }
  local(x, z) {
    const dx = x - this.x,
      dz = z - this.z
    return [dx * this.cos - dz * this.sin, dx * this.sin + dz * this.cos]
  }
  // Middle of the foot, full sizes: like Builder.box.
  box(u, y, v, w, h, d, extra) {
    const [x, z] = this.world(u, v)
    return this.solids.add({ x, z, y: this.y + y, top: this.y + y + h, w: w / 2, d: d / 2, cos: this.cos, sin: this.sin, ...extra })
  }
  floor(u, y, v, w, d, rise = 0, turn = 0) {
    const [x, z] = this.world(u, v),
      a = this.yaw + turn
    return this.solids.floor({ x, z, y: this.y + y, w: w / 2, d: d / 2, cos: Math.cos(a), sin: Math.sin(a), rise })
  }
}
