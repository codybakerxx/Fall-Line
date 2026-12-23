import * as T from 'three'

// Flat-faced building kit: every face carries its colour, a scanned skin and
// the way the grain runs. One material draws it all.
// Layers of detail.webp, then two that are made in the shader.
export const BOARDS = 8,
  LOGS = 9,
  SLATE = 10,
  RUBBLE = 11,
  DIRT = 6,
  PLAIN = 7
export const GLASS = 40,
  STEEL = 41

export class Builder {
  constructor() {
    this.p = []
    this.n = []
    this.c = []
    this.s = []
    this.i = []
    this.frame(0, 0, 0, 0)
  }
  frame(x, y, z, yaw) {
    this.o = [x, y, z]
    this.cos = Math.cos(yaw)
    this.sin = Math.sin(yaw)
  }
  world([x, y, z]) {
    return [this.o[0] + x * this.cos + z * this.sin, this.o[1] + y, this.o[2] - x * this.sin + z * this.cos]
  }
  // A flat face. Texture runs along its first edge.
  face(points, color, layer, scale = 2.4, shift = 0) {
    const q = points.map((v) => this.world(v)),
      b = this.p.length / 3
    const e = q[1].map((v, k) => v - q[0][k]),
      f = q[q.length - 1].map((v, k) => v - q[0][k])
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]
    const L = Math.hypot(...n) || 1,
      le = Math.hypot(...e) || 1
    n = n.map((v) => v / L)
    const u = e.map((v) => v / le),
      w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]
    for (const v of q) {
      const d = v.map((a, k) => a - q[0][k])
      this.p.push(...v)
      this.n.push(...n)
      this.c.push(...color)
      this.s.push(
        (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / scale + shift,
        (d[0] * w[0] + d[1] * w[1] + d[2] * w[2]) / scale + shift * 1.7,
        layer,
      )
    }
    for (let i = 1; i < q.length - 1; i++) this.i.push(b, b + i, b + i + 1)
  }
  box(x, y, z, w, h, d, color, layer, scale) {
    const l = x - w / 2,
      r = x + w / 2,
      t = y + h,
      f = z + d / 2,
      k = z - d / 2
    this.face([[l, y, f], [r, y, f], [r, t, f], [l, t, f]], color, layer, scale)
    this.face([[r, y, k], [l, y, k], [l, t, k], [r, t, k]], color, layer, scale)
    this.face([[r, y, f], [r, y, k], [r, t, k], [r, t, f]], color, layer, scale)
    this.face([[l, y, k], [l, y, f], [l, t, f], [l, t, k]], color, layer, scale)
    this.face([[l, t, f], [r, t, f], [r, t, k], [l, t, k]], color, layer, scale)
    this.face([[l, y, k], [r, y, k], [r, y, f], [l, y, f]], color, layer, scale)
  }
  // A tapered round tube between two points, smooth-shaded.
  tube(a, b, ra, rb, color, layer = STEEL, sides = 10, scale = 1) {
    const p = this.world(a),
      q = this.world(b),
      d = q.map((v, k) => v - p[k]),
      L = Math.hypot(...d) || 1
    const w = d.map((v) => v / L),
      h = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]
    let u = [w[1] * h[2] - w[2] * h[1], w[2] * h[0] - w[0] * h[2], w[0] * h[1] - w[1] * h[0]]
    const lu = Math.hypot(...u)
    u = u.map((v) => v / lu)
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]]
    const base = this.p.length / 3
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * 6.2831853,
        c = Math.cos(t),
        s = Math.sin(t)
      for (const [o, r, k] of [[p, ra, 0], [q, rb, 1]]) {
        const n = u.map((e, j) => e * c + v[j] * s)
        this.p.push(...o.map((e, j) => e + n[j] * r))
        this.n.push(...n)
        this.c.push(...color)
        this.s.push((i / sides) * 2, (k * L) / scale / 2, layer)
      }
      if (i < sides) {
        const k = base + i * 2
        this.i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
      }
    }
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3))
    g.setAttribute('paint', new T.Float32BufferAttribute(this.c, 3))
    g.setAttribute('skin', new T.Float32BufferAttribute(this.s, 3))
    g.setIndex(this.p.length / 3 > 65535 ? new T.Uint32BufferAttribute(this.i, 1) : new T.Uint16BufferAttribute(this.i, 1))
    g.computeBoundingSphere()
    return g
  }
}
export const hex = (h) => {
  const c = new T.Color(h)
  return [c.r, c.g, c.b]
}
export const wood = [0x6b4a30, 0x5a3c28, 0x7a5a3c, 0x4b3424, 0x8a6a48].map(hex),
  painted = [0x8e2f22, 0xb8a078, 0xd8d2c2, 0x7d8b78, 0xa3762f].map(hex)
export const steel = hex(0x8d9498),
  dark = hex(0x2a2d2f),
  stoneTone = hex(0x9a938a),
  slate = hex(0x565b60),
  dirt = [0.172, 0.122, 0.078],
  white = hex(0xe6e2d8)
