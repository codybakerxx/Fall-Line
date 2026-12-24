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

export class Solids {
  constructor() {
    this.boxes = new Map()
    this.floors = new Map()
    this.list = []
  }
  put(map, o) {
    const r = Math.hypot(o.w, o.d)
    for (let i = Math.floor((o.x - r) / CELL); i <= Math.floor((o.x + r) / CELL); i++)
      for (let j = Math.floor((o.z - r) / CELL); j <= Math.floor((o.z + r) / CELL); j++) {
        const k = key(i, j)
        if (!map.has(k)) map.set(k, [])
        map.get(k).push(o)
      }
  }
  add(o) {
    this.list.push(o)
    this.put(this.boxes, o)
    return o
  }
  floor(o) {
    this.put(this.floors, o)
    return o
  }
  // `eye` looks over furniture, as a camera may.
  hit(x, y, z, eye = false) {
    const near = this.boxes.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))
    if (!near) return null
    for (const o of near) {
      if (y > o.top || y < o.y || o.open || (eye && o.soft)) continue
      const dx = x - o.x,
        dz = z - o.z
      const u = Math.abs(dx * o.cos - dz * o.sin)
      if (u > o.w || Math.abs(dx * o.sin + dz * o.cos) > o.d) continue
      if (o.ridge) {
        // Only the two slopes of a roof, half a metre thick.
        const y0 = o.ridge.e + o.ridge.rise * (1 - u / o.ridge.hw)
        if (y < y0 - 0.04 || y > y0 + 0.5) continue
      }
      return o
    }
    return null
  }
  // Top of the highest box under a point.
  under(x, y, z) {
    let top = -1
    for (const o of this.boxes.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      if (o.top > y || o.top <= top || o.open || o.ridge) continue
      const dx = x - o.x,
        dz = z - o.z
      if (Math.abs(dx * o.cos - dz * o.sin) < o.w && Math.abs(dx * o.sin + dz * o.cos) < o.d) top = o.top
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
      if (Math.abs(u) > o.w || Math.abs(v) > o.d) continue
      const y = o.y + v * (o.rise ?? 0)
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
