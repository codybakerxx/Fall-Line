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
  STEEL = 41,
  // Lacquered metal, a lamp that glows, words and numbers from signs.js, woven
  // cloth, and glass that can be seen through (drawn by its own material).
  PAINT = 42,
  LAMP = 43,
  SIGN = 44,
  NUMBER = 45,
  CLOTH = 46,
  CLEAR = 47,
  // Cast concrete, plaster and stone flags: plain, with a little wear.
  MATTE = 48,
  // Groomed takeoffs, half pipe walls and course dye.
  PARK_SNOW = 49,
  PARK_NET = 50
// Directions and colors do not need more than 16 bits. In fours, because graphics
// cards read those straight away; together a third less for a phone to hold.
function slim(list) {
  if (list instanceof Int16Array) return list
  const n = list.length / 3,
    out = new Int16Array(n * 4)
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const v = list[i * 3 + k]
      if (v > 1 || v < -1) return list
      out[i * 4 + k] = Math.round(v * 32767)
    }
  return out
}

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
  // A flat face, in one colour or with one for every corner. Texture runs along
  // its first edge.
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
    for (const [i, v] of q.entries()) {
      const d = v.map((a, k) => a - q[0][k])
      this.p.push(...v)
      this.n.push(...n)
      this.c.push(...(color[0].length ? color[i] : color))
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
    const base = this.p.length / 3,
      row = Math.floor(Math.abs(p[0] * 7.3 + p[1] * 3.1 + p[2] * 11.7)) % 13
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * 6.2831853,
        c = Math.cos(t),
        s = Math.sin(t)
      for (const [o, r, k] of [[p, ra, 0], [q, rb, 1]]) {
        const n = u.map((e, j) => e * c + v[j] * s)
        this.p.push(...o.map((e, j) => e + n[j] * r))
        this.n.push(...n)
        this.c.push(...color)
        // The scan of the logs has their grain across it: one of its rows goes round the pole.
        if (layer === LOGS) this.s.push((k * L) / scale / 2.2 + row * 0.37, 0.041 + 0.072 * row + 0.062 * Math.abs((2 * i) / sides - 1), layer)
        else this.s.push((i / sides) * 2, (k * L) / scale / 2, layer)
      }
      if (i < sides) {
        const k = base + i * 2
        this.i.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
      }
    }
    // Where it was sawn off.
    if (layer === LOGS)
      for (const [o, r, way] of [[p, ra, -1], [q, rb, 1]]) {
        const at = this.p.length / 3
        for (let i = 0; i < sides; i++) {
          const t = (i / sides) * 6.2831853
          this.p.push(...o.map((e, j) => e + (u[j] * Math.cos(t) + v[j] * Math.sin(t)) * r))
          this.n.push(...w.map((e) => e * way))
          this.c.push(...color.map((e) => e * 1.25))
          this.s.push(0.5 + 0.1 * Math.cos(t), 0.5 + 0.1 * Math.sin(t), PLAIN)
        }
        for (let i = 1; i < sides - 1; i++) this.i.push(at, ...(way > 0 ? [at + i, at + i + 1] : [at + i + 1, at + i]))
      }
  }
  // A single board, its grain along x: one row of the scanned logs, another for each `row`.
  plank(x, y, z, w, h, d, color, row = 0) {
    const from = this.s.length
    this.box(x, y, z, w, h, d, color, LOGS, 1)
    for (let i = from; i < this.s.length; i += 3) {
      const wide = Math.floor((i - from) / 12) > 3 ? d : h
      this.s[i] = this.s[i] / 2.2 + row * 0.37
      this.s[i + 1] = 0.043 + 0.072 * (row % 13) + 0.06 * (this.s[i + 1] / wide)
    }
  }
  // Four corners that show one cell of the sign sheet: [left, top, right,
  // bottom] in its own units, written from the first corner along the first edge.
  decal([a, b, c, d], [l, t, r, m], color, layer = SIGN) {
    const at = this.s.length
    this.face([a, b, c, d], color, layer, 1)
    ;[[l, m], [r, m], [r, t], [l, t]].forEach(([u, v], i) => {
      this.s[at + i * 3] = u
      this.s[at + i * 3 + 1] = v
    })
  }
  // A board with words on it, facing +z of a frame turned by `turn`.
  sign(x, y, z, turn, h, cell, color, back = 0.03) {
    const w = h * cell.wide,
      c = Math.cos(turn),
      s = Math.sin(turn)
    const p = (u, v, o) => [x + u * c + o * s, y + v, z - u * s + o * c]
    if (back) {
      const q = [p(-w / 2, 0, 0), p(w / 2, 0, 0), p(w / 2, h, 0), p(-w / 2, h, 0)],
        r = [p(-w / 2, 0, -back), p(w / 2, 0, -back), p(w / 2, h, -back), p(-w / 2, h, -back)]
      this.face([r[1], r[0], r[3], r[2]], color ?? [0.2, 0.2, 0.2], PAINT, 1)
      for (let i = 0; i < 4; i++) this.face([r[i], r[(i + 1) % 4], q[(i + 1) % 4], q[i]], color ?? [0.2, 0.2, 0.2], PAINT, 1)
    }
    this.decal([p(-w / 2, 0, 0), p(w / 2, 0, 0), p(w / 2, h, 0), p(-w / 2, h, 0)], cell.at, [1, 1, 1], SIGN)
  }
  // Skin over a stack of closed rings with the same number of points, smooth
  // all round. `paint(row, column)` gives [color, layer] or null for a hole.
  loft(rings, paint, { crease = 0.7, scale = 1, closed = true } = {}) {
    const R = rings.length,
      N = rings[0].length,
      m = closed ? N : N - 1
    const sub = (a, b) => a.map((v, k) => v - b[k]),
      cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
      unit = (v) => {
        const l = Math.hypot(...v) || 1
        return v.map((e) => e / l)
      }
    const flat = []
    for (let r = 0; r < R - 1; r++) {
      flat.push([])
      for (let i = 0; i < m; i++) {
        const a = rings[r][i],
          b = rings[r][(i + 1) % N],
          c = rings[r + 1][(i + 1) % N],
          d = rings[r + 1][i]
        flat[r].push(unit(cross(sub(c, a), sub(d, b))))
      }
    }
    for (let r = 0; r < R - 1; r++)
      for (let i = 0; i < m; i++) {
        const look = paint(r, i)
        if (!look) continue
        const [color, layer] = look,
          own = flat[r][i],
          base = this.p.length / 3
        const corners = [[r, i], [r, i + 1], [r + 1, i + 1], [r + 1, i]]
        corners.forEach(([rr, ii], k) => {
          let n = [0, 0, 0]
          for (const dr of [-1, 0])
            for (const di of [-1, 0]) {
              const f = flat[rr + dr]?.[closed ? (ii + di + m) % m : ii + di]
              if (f && f[0] * own[0] + f[1] * own[1] + f[2] * own[2] > crease) n = n.map((v, j) => v + f[j])
            }
          n = unit(n)
          const p = this.world(rings[rr][ii % N])
          this.p.push(...p)
          this.n.push(n[0] * this.cos + n[2] * this.sin, n[1], -n[0] * this.sin + n[2] * this.cos)
          this.c.push(...color)
          this.s.push((k === 1 || k === 2 ? i + 1 : i) / scale, r / scale + (k > 1 ? 1 / scale : 0), layer)
        })
        this.i.push(base, base + 1, base + 2, base, base + 2, base + 3)
      }
  }
  // Turned on a lathe: [radius, height] pairs from the foot up.
  lathe(x, y, z, profile, color, layer = PLAIN, sides = 14) {
    const rings = profile.map(([r, h]) =>
      Array.from({ length: sides }, (_, i) => {
        const a = (-i / sides) * Math.PI * 2
        return [x + r * Math.cos(a), y + h, z + r * Math.sin(a)]
      }),
    )
    const own = typeof color === 'function' ? color : () => [color, layer]
    this.loft(rings, own, { crease: 0.6 })
  }
  // An egg, for heads, cushions and bread.
  ball(x, y, z, rx, ry, rz, color, layer = PLAIN, sides = 12) {
    const rows = Math.max(5, Math.round(sides * 0.6)),
      rings = Array.from({ length: rows + 1 }, (_, j) => {
        const t = -Math.PI / 2 + (j / rows) * Math.PI,
          k = Math.max(0.02, Math.cos(t))
        return Array.from({ length: sides }, (_, i) => {
          const a = (-i / sides) * Math.PI * 2
          return [x + rx * k * Math.cos(a), y + ry * Math.sin(t), z + rz * k * Math.sin(a)]
        })
      })
    this.loft(rings, () => [color, layer], { crease: -1 })
  }
  // A bent pipe through a list of points.
  pipe(points, r, color, layer = STEEL, sides = 8) {
    for (let i = 0; i < points.length - 1; i++) this.tube(points[i], points[i + 1], r, r, color, layer, sides)
  }
  // What a GPU wants, and what a worker can hand over without copying.
  arrays() {
    this.seal()
    this.n = slim(this.n)
    this.c = slim(this.c)
    return { position: this.p, normal: this.n, paint: this.c, skin: this.s, index: this.i }
  }
  // Between two things: pack what is there, since a growing list of numbers
  // takes several times the room.
  flush() {
    if (!this.p.length) return
    const { p, n, c, s, i } = this
    ;(this.packed ??= []).push({ p: new Float32Array(p), n: new Float32Array(n), c: new Float32Array(c), s: new Float32Array(s), i: new Uint32Array(i) })
    for (const k of ['p', 'n', 'c', 's', 'i']) this[k] = []
  }
  // Nothing more will be added.
  seal() {
    if (this.packed) {
      this.flush()
      const all = this.packed,
        sum = (k) => all.reduce((n, b) => n + b[k].length, 0),
        count = sum('p')
      this.packed = null
      for (const k of ['p', 'n', 'c', 's']) {
        this[k] = new Float32Array(count)
        let at = 0
        for (const b of all) {
          this[k].set(b[k], at)
          at += b[k].length
          b.count = b[k].length / 3
          b[k] = null
        }
      }
      this.i = new (count / 3 > 65535 ? Uint32Array : Uint16Array)(sum('i'))
      let at = 0,
        from = 0
      for (const b of all) {
        for (const v of b.i) this.i[at++] = v + from
        from += b.count
      }
      return this
    }
    for (const k of ['p', 'n', 'c', 's']) if (Array.isArray(this[k])) this[k] = new Float32Array(this[k])
    if (Array.isArray(this.i)) this.i = this.p.length / 3 > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i)
    return this
  }
}
const linear = (v) => (v < 0.04045 ? v * 0.0773993808 : Math.pow(v * 0.9478672986 + 0.0521327014, 2.4))
export const hex = (h) => [h >> 16, (h >> 8) & 255, h & 255].map((v) => linear(v / 255))
export const wood = [0x6b4a30, 0x5a3c28, 0x7a5a3c, 0x4b3424, 0x8a6a48].map(hex),
  painted = [0x8e2f22, 0xb8a078, 0xd8d2c2, 0x7d8b78, 0xa3762f].map(hex)
export const steel = hex(0x8d9498),
  dark = hex(0x2a2d2f),
  stoneTone = hex(0x9a938a),
  slate = hex(0x565b60),
  dirt = [0.172, 0.122, 0.078],
  white = hex(0xe6e2d8)
