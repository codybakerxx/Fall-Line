import { BOARDS, Builder, CLOTH, LOGS, MATTE, PAINT, PLAIN, SIGN, STEEL, dark, hex, steel, wood } from './build.js'
import { cells, plaque } from './signs.js'

// How the things in park.js look: shaped snow with the lines the shapers spray
// on it, steel and plastic to slide on, flags at the lips, a gate at the top.
const { abs, atan2, cos, hypot, max, min, round, sin } = Math
const snow = [0.53, 0.57, 0.63],
  dye = [0.05, 0.19, 0.5],
  tones = [0xe4572e, 0x1f77b4, 0xf2b134, 0x2a9d5c, 0x8d3fa8, 0xe8e6df].map(hex)
plaque('park gate', 'BAKER PARK', '#15181c', '#f4f1ea')
for (const s of ['S', 'M', 'L', 'XL']) plaque('jump ' + s, s === 'XL' ? 'XL JUMP' : s + ' JUMP', { S: '#2a7d4c', M: '#1f5fae', L: '#c02a20', XL: '#17181b' }[s], '#f4f1ea')
plaque('pipe', 'HALF PIPE', '#17181b', '#f4f1ea')

// A smooth sheet of snow over one piece.
function drape(b, p, park, height) {
  const fine = p.fine ?? 0.5,
    long = p.pipe ? 1.6 : 0.5,
    nq = max(2, round((p.to - p.from) / long)),
    nu = max(2, round((2 * p.half) / fine)),
    start = b.p.length / 3,
    used = []
  for (let j = 0; j <= nq; j++)
    for (let i = 0; i <= nu; i++) {
      const q = p.from + ((p.to - p.from) * j) / nq,
        u = -p.half + (2 * p.half * i) / nu,
        h = p.h(min(p.to - 1e-3, max(p.from + 1e-3, q)), u),
        [x, z] = park.from(p, q, u)
      const e = 0.3,
        nx = (park.top(x - e, z) - park.top(x + e, z)) / (2 * e),
        nz = (park.top(x, z - e) - park.top(x, z + e)) / (2 * e),
        l = hypot(nx, 1, nz)
      used.push(h > 0.015)
      b.p.push(x, max(park.top(x, z), h < 0.12 ? height(x, z) : -1e9) + (h > 0.015 ? 0.015 : -0.12), z)
      b.n.push(nx / l, 1 / l, nz / l)
      b.c.push(...snow)
      b.s.push(q / 2.4, u / 2.4, PLAIN)
    }
  for (let j = 0; j < nq; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i,
        c = a + nu + 1
      if (!(used[a] || used[a + 1] || used[c] || used[c + 1])) continue
      b.i.push(start + a, start + a + 1, start + c, start + a + 1, start + c + 1, start + c)
    }
}
// A strip of blue dye across the snow.
function line(b, p, park, q, wide, thick = 0.14) {
  const n = max(4, round(wide / 0.6))
  for (let i = 0; i < n; i++) {
    const c = [[q - thick, -wide / 2 + (wide * i) / n], [q - thick, -wide / 2 + (wide * (i + 1)) / n], [q, -wide / 2 + (wide * (i + 1)) / n], [q, -wide / 2 + (wide * i) / n]].map(([a, u]) => {
      const [x, z] = park.from(p, a, u)
      return [x, park.top(x, z) + 0.035, z]
    })
    b.face(c, dye, PLAIN)
  }
}
// A bent beam: the same section carried along the points of a bar.
function beam(b, r, w, t, top, side, layer) {
  const cut = r.p.map(([x, y, z], i) => {
    const a = r.p[max(0, i - 1)],
      c = r.p[min(r.p.length - 1, i + 1)],
      l = hypot(c[0] - a[0], c[2] - a[2]) || 1,
      sx = -(c[2] - a[2]) / l,
      sz = (c[0] - a[0]) / l
    return [[x - sx * w, y, z - sz * w], [x + sx * w, y, z + sz * w], [x + sx * w, y - t, z + sz * w], [x - sx * w, y - t, z - sz * w]]
  })
  for (let i = 1; i < cut.length; i++) {
    const a = cut[i - 1],
      c = cut[i]
    b.face([a[0], a[1], c[1], c[0]], top, layer)
    b.face([a[1], a[2], c[2], c[1]], side, STEEL)
    b.face([a[3], a[0], c[0], c[3]], side, STEEL)
    b.face([a[2], a[3], c[3], c[2]], side, STEEL)
  }
  for (const [e, f] of [[cut[0], 1], [cut.at(-1), -1]]) b.face(f > 0 ? [e[1], e[0], e[3], e[2]] : e, side, STEEL)
}
function bar(b, r, k, height) {
  const tone = tones[k % tones.length],
    tube = (p, q, w, c, l = STEEL, n = 9) => b.tube(p, q, w, w, c, l, n)
  const rail = (off, w, c) => {
    for (let i = 1; i < r.p.length; i++) {
      const [a, q] = [r.p[i - 1], r.p[i]],
        l = hypot(q[0] - a[0], q[2] - a[2]) || 1,
        s = [(-(q[2] - a[2]) / l) * off, ((q[0] - a[0]) / l) * off],
        put = (v) => [v[0] + s[0], v[1] - w, v[2] + s[1]]
      tube(put(a), put(q), w, c, STEEL, 10)
    }
  }
  if (r.kind === 'box') beam(b, r, r.wide / 2, 0.16, tone, steel, PAINT)
  else if (r.kind === 'rail') rail(0, 0.048, r.name === 'Handrail' ? hex(0xb9bec2) : tone)
  else if (r.kind === 'double') for (const e of [-1, 1]) rail(e * 0.13, 0.042, tone)
  else if (r.kind === 'tube') {
    rail(0, 0.33, hex(0x59646a))
    for (const p of [r.p[0], r.p.at(-1)]) b.ball(p[0], p[1] - 0.33, p[2], 0.34, 0.34, 0.34, tone, PAINT, 14)
  } else {
    const [a, q] = [r.p[0], r.p.at(-1)]
    b.tube([a[0], a[1] - 0.24, a[2]], [q[0], q[1] - 0.2, q[2]], 0.24, 0.19, hex(0x6b4a30), LOGS, 12, 1.2)
  }
  // Legs down into the snow, every two metres or so.
  if (r.kind === 'log') return
  const n = max(2, round(r.long / 2.1)),
    deep = { box: 0.16, tube: 0.6 }[r.kind] ?? 0.08
  for (let i = 0; i <= n; i++) {
    const s = 0.25 + ((r.long - 0.5) * i) / n
    let j = 1
    while (j < r.s.length - 1 && s > r.s[j]) j++
    const t = (s - r.s[j - 1]) / (r.s[j] - r.s[j - 1]),
      p = [0, 1, 2].map((m) => r.p[j - 1][m] + (r.p[j][m] - r.p[j - 1][m]) * t),
      l = hypot(r.p[j][0] - r.p[j - 1][0], r.p[j][2] - r.p[j - 1][2]) || 1,
      sx = -(r.p[j][2] - r.p[j - 1][2]) / l,
      sz = (r.p[j][0] - r.p[j - 1][0]) / l
    const legs = r.kind === 'box' ? [-r.wide / 2 + 0.06, r.wide / 2 - 0.06] : r.kind === 'tube' ? [-0.26, 0.26] : [0]
    for (const e of legs) {
      const x = p[0] + sx * e,
        z = p[2] + sz * e
      tube([x, height(x, z) - 0.6, z], [x, p[1] - deep, z], 0.035, dark, STEEL, 6)
    }
  }
}
// A feather flag on a bent pole.
function flag(b, x, y, z, yaw, tone) {
  b.frame(x, y, z, yaw)
  b.tube([0, -0.5, 0], [0, 2.9, 0], 0.022, 0.014, hex(0xd9dcde), STEEL, 6)
  const rows = 7
  for (let i = 0; i < rows; i++) {
    const at = (k) => {
      const v = k / rows
      return [0.55 * min(1, (1 - v) * 4 + 0.15) * (0.75 + 0.25 * sin(v * 3)), 0.75 + 2.1 * v, 0.07 * sin(v * 6)]
    }
    const [w0, y0, z0] = at(i),
      [w1, y1, z1] = at(i + 1)
    for (const f of [1, -1]) {
      const q = [[0.02, y0, 0], [w0, y0, z0], [w1, y1, z1], [0.02, y1, 0]]
      b.face(f > 0 ? q : q.reverse(), tone, CLOTH)
    }
  }
}
function board(b, x, y, z, yaw, name, tall = 0.5) {
  b.frame(x, y, z, yaw)
  const c = cells[name],
    w = c.wide * tall
  for (const e of [-1, 1]) b.tube([e * (w / 2 - 0.1), -0.8, 0], [e * (w / 2 - 0.1), 1.5, 0], 0.035, 0.035, wood[1], BOARDS, 6)
  b.box(0, 0.95, 0, w + 0.1, tall + 0.1, 0.05, dark, PLAIN)
  for (const f of [1, -1]) {
    const q = [[(-w / 2) * f, 1, 0.03 * f], [(w / 2) * f, 1, 0.03 * f], [(w / 2) * f, 1 + tall, 0.03 * f], [(-w / 2) * f, 1 + tall, 0.03 * f]]
    b.decal(q, c.at, [1, 1, 1], SIGN)
  }
}
export function buildPark(park, height) {
  // The park in one mesh, everything along the runs in others.
  const chunks = [new Builder()],
    far = new Map(),
    near = (x, z) => {
      const k = round(z / 700)
      if (!far.has(k)) far.set(k, new Builder()), chunks.push(far.get(k))
      return far.get(k)
    }
  const mine = (o) => abs(o.x - park.x) < park.half + 8 && o.z < park.z && o.z > park.z - park.L - 30
  for (const p of park.pieces) {
    const b = mine(p) ? chunks[0] : near(p.x, p.z)
    drape(b, p, park, height)
    b.frame(0, 0, 0, 0)
    for (const [q, w] of p.lines ?? []) line(b, p, park, q, w)
    if (p.jump) {
      for (const e of [-1, 1]) {
        const [x, z] = park.from(p, -0.3, e * (p.wide / 2 + 0.35))
        flag(b, x, park.top(x, z), z, -p.yaw + (e > 0 ? 0 : Math.PI), tones[{ S: 3, M: 1, L: 0, XL: 4 }[p.size]])
      }
      const [x, z] = park.from(p, -p.run - 7, p.wide / 2 + 3.2)
      board(b, x, height(x, z), z, -p.yaw, 'jump ' + p.size)
    } else if (p.pipe) {
      const [x, z] = park.from(p, -9, p.rim + 1)
      board(b, x, height(x, z), z, -p.yaw, 'pipe')
      b.frame(0, 0, 0, 0)
      for (const e of [-1, 1])
        for (let q = 12; q < p.to - 10; q += 3) {
          const c = [[q, e * p.rim], [q + 3.02, e * p.rim], [q + 3.02, e * (p.rim + 0.16)], [q, e * (p.rim + 0.16)]].map(([a, u]) => {
            const [x_, z_] = park.from(p, a, u)
            return [x_, park.top(x_, z_) + 0.045, z_]
          })
          b.face(e > 0 ? c : c.reverse(), dye, PLAIN)
        }
    }
  }
  park.rails.forEach((r, k) => {
    const b = mine(r) ? chunks[0] : near(r.x, r.z)
    b.frame(0, 0, 0, 0)
    bar(b, r, k, height)
    if (r.kind === 'log') {
      const [a, q] = [r.p[0], r.p.at(-1)]
      for (const p of [a, q]) b.tube([p[0], p[1] - 1.4, p[2]], [p[0], p[1] - 0.4, p[2]], 0.16, 0.14, hex(0x5a3f2a), LOGS, 8)
    }
  })
  // The gate at the head of the park, and a net along either side.
  const b = chunks[0],
    [gx, gz] = park.park(116, 0),
    gy = height(gx, gz)
  b.frame(gx, gy, gz, -park.yaw)
  for (const e of [-1, 1]) {
    b.tube([e * 8.5, -2, 0], [e * 8.5, 6.2, 0], 0.17, 0.15, wood[1], LOGS, 10)
    b.tube([e * 8.5, 5.2, 0], [e * 7.2, 6.2, 0], 0.08, 0.08, wood[1], LOGS, 8)
  }
  b.box(0, 6.0, 0, 18.4, 0.34, 0.34, wood[1], LOGS)
  b.box(0, 4.6, 0, 11, 1.42, 0.08, hex(0x15181c), PLAIN)
  const c = cells['park gate'],
    w = min(10.4, c.wide * 1.25)
  for (const f of [1, -1]) b.decal([[(-w / 2) * f, 4.7, 0.05 * f], [(w / 2) * f, 4.7, 0.05 * f], [(w / 2) * f, 5.92, 0.05 * f], [(-w / 2) * f, 5.92, 0.05 * f]], c.at, [1, 1, 1], SIGN)
  for (const e of [-1, 1])
    for (let s = 120; s < park.L - 14; s += 6) {
      if ((s / 6) % 9 > 6.5) continue
      const at = [0, 6].map((d) => {
        const [x, z] = park.park(s + d, e * (park.half - 1.5))
        return [x, height(x, z), z]
      })
      b.frame(0, 0, 0, 0)
      b.tube([at[0][0], at[0][1] - 0.4, at[0][2]], [at[0][0], at[0][1] + 1.25, at[0][2]], 0.022, 0.022, hex(0xe86a1c), PLAIN, 5)
      for (let i = 0; i < 4; i++) {
        const y = 0.2 + i * 0.3
        b.tube([at[0][0], at[0][1] + y, at[0][2]], [at[1][0], at[1][1] + y, at[1][2]], 0.012, 0.012, hex(0xe86a1c), PLAIN, 3)
      }
    }
  void atan2
  void cos
  void MATTE
  return chunks.filter((q) => q.i.length)
}
