import { BOARDS, Builder, CLOTH, LAMP, LOGS, MATTE, PAINT, PARK_NET, PARK_SNOW, PLAIN, SIGN, STEEL, dark, hex, steel, wood } from './build.js'
import { centre, parkEnd, cliffAt, widthAt } from './park-grade.js'
import { cells, plaque } from './signs.js'

// How the things in park.js look: shaped snow with the lines the shapers spray
// on it, steel and plastic to slide on, flags at the lips, a gate at the top.
const { abs, hypot, max, min, round, sin } = Math
const tones = [0xf25a25, 0x2566a2, 0xeaa12c, 0x278765, 0xa62a4e, 0x164a64].map(hex),
  cyan = hex(0x1596b5), snowBank = hex(0xd6e1ec), alloy = hex(0xbfc7c9), ice = hex(0xe8e9df), ink = hex(0x142534)
plaque('park rails', '← RAILS', '#172f43', '#f4f1ea')
plaque('park jumps', 'JUMPS →', '#f5a129', '#151e26')
plaque('park gate', 'BAKER PARK', '#15181c', '#f4f1ea')
for (const s of ['S', 'M', 'L', 'XL']) plaque('jump ' + s, s === 'XL' ? 'XL JUMP' : s + ' JUMP', { S: '#2a7d4c', M: '#1f5fae', L: '#c02a20', XL: '#17181b' }[s], '#f4f1ea')
plaque('pro', 'PRO LINE', '#142534', '#f4f1ea')
plaque('cliff', 'CLIFF JUMP', '#142534', '#f4f1ea')
plaque('finish', 'FINISH', '#142534', '#f4f1ea')
plaque('pipe', 'SUPERPIPE', '#142534', '#f4f1ea')
plaque('jump BIG', 'BIG AIR', '#142534', '#f4f1ea')

// A smooth sheet of snow over one piece.
function drape(b, p, park, height, low) {
  // The pipe's section sets the edge angles. Keep it identical on phones
  // and use longer cuts down the straight decks. The contact sheet below
  // is generated from the same triangles as the visible snow.
  const fine = (p.fine ?? 0.5) * (low && p.jump ? 1.23 : 1),
    long = (p.pipe ? 1.6 : p.pro && p.jump ? .76 : .5) * (low && (p.pipe || p.jump) ? 1.52 : 1),
    nq = max(2, round((p.to - p.from) / long)),
    nu = max(2, round((2 * p.half) / fine)),
    start = b.p.length / 3,
    size = (nu + 1) * (nq + 1),
    used = new Uint8Array(size),
    y = new Float32Array(size)
  // Retain only one float and one occupancy byte per vertex for park.drawn.
  p.sheet = { nu, nq, used, y }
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
      const k = j * (nu + 1) + i
      // The pipe is milled in one pass, from deck to deck. Carry the
      // surface over the flat too so the light and grain do not jump at
      // the transition. The first and last rows taper below the piste.
      const floor = p.pipe && abs(u) <= p.rim && j > 0 && j < nq
      used[k] = floor || h > .015
      const pad = floor ? .015 + .085 * max(0, 1 - h * 2) : used[k] ? .015 : -.12
      // Let the natural snow texture and the fine relief of the piste
      // carry across the toe of each ramp, then mill the lift smooth.
      const join = p.jump ? max(0, 1 - h * 2) : 0
      const surface = park.top(x, z)
      y[k] = (join > 0 ? surface + (height(x, z) - surface + h) * join * join
        : h < .12 ? max(surface, height(x, z)) : surface) + pad
      b.p.push(x, y[k], z)
      b.n.push(nx / l, 1 / l, nz / l)
      // Encode the marking dimensions in the existing colour attribute.
      // A separate decal mesh clipped through skis and curved landings.
      b.c.push(p.jump ? p.wide / 16 : p.course ? (p.half - 0.35) / 8 : 0, p.jump ? p.gap / 32 : p.course ? 1 : p.pipe ? p.to / 512 : 0, p.pipe ? p.rim / 16 : p.jump ? min(1, h) : 0)
      b.s.push(q, u, PARK_SNOW)
    }
  for (let j = 0; j < nq; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i,
        c = a + nu + 1
      if (!(used[a] || used[a + 1] || used[c] || used[c + 1])) continue
      b.i.push(start + a, start + a + 1, start + c, start + a + 1, start + c + 1, start + c)
    }
}
// A bent beam: the same section carried along the points of a bar.
function beam(b, r, w, t, side, drop = 0) {
  const cut = r.p.map(([x, y, z], i) => {
    const a = r.p[max(0, i - 1)],
      c = r.p[min(r.p.length - 1, i + 1)],
      l = hypot(c[0] - a[0], c[2] - a[2]) || 1,
      sx = -(c[2] - a[2]) / l,
      sz = (c[0] - a[0]) / l
    y -= drop
    return [[x - sx * w, y, z - sz * w], [x + sx * w, y, z + sz * w], [x + sx * w, y - t, z + sz * w], [x - sx * w, y - t, z - sz * w]]
  })
  for (let i = 1; i < cut.length; i++) {
    const a = cut[i - 1],
      c = cut[i]
    if (r.kind === 'box') {
      // A pale plastic base, painted shoulders and steel coping. Share
      // edges along bends so there is no flicker from overlapping decals.
      const edge = (v, d) => v[0].map((q, j) => q + (v[1][j] - q) * (0.5 + d / (2 * w)))
      let prev = -w
      for (const [d, colour, skin] of [[-w + 0.035, alloy, STEEL], [-w + 0.09, side, PAINT], [w - 0.09, ice, MATTE], [w - 0.035, side, PAINT], [w, alloy, STEEL]]) {
        const left = edge(a, prev), right = edge(a, d), endL = edge(c, prev), endR = edge(c, d)
        if (skin === MATTE) {
          // Expansion joints between the plastic panels, flush with both
          // sides so even a long lens never sees an overlaid mesh.
          const length = r.s[i] - r.s[i - 1], panels = max(1, round(length / 2.3))
          const at = (start, end, k) => start.map((v, j) => v + (end[j] - v) * k)
          let l = left, h = right
          for (let k = 1; k <= panels; k++) {
            const t = k / panels, seam = t - 0.012 / length
            const u = at(left, endL, seam), v = at(right, endR, seam)
            b.face([l, h, v, u], colour, skin)
            l = at(left, endL, t)
            h = at(right, endR, t)
            b.face([u, v, h, l], alloy, MATTE)
          }
        } else b.face([left, right, endR, endL], colour, skin)
        prev = d
      }
    } else b.face([a[0], a[1], c[1], c[0]], steel, STEEL)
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
  if (r.kind === 'box') beam(b, r, r.wide / 2, 0.2, tone)
  else if (r.kind === 'rail') {
    if (r.course) beam(b, r, 0.034, 0.125, tone, 0.075)
    rail(0, r.wide / 2, r.course ? steel : alloy)
  } else if (r.kind === 'double') {
    for (const e of [-1, 1]) rail(e * 0.13, 0.042, steel)
  } else if (r.kind === 'tube') {
    rail(0, 0.33, hex(0x59646a))
    for (const p of [r.p[0], r.p.at(-1)]) b.ball(p[0], p[1] - 0.33, p[2], 0.34, 0.34, 0.34, tone, PAINT, 14)
  } else {
    const [a, q] = [r.p[0], r.p.at(-1)]
    b.tube([a[0], a[1] - 0.24, a[2]], [q[0], q[1] - 0.2, q[2]], 0.24, 0.19, hex(0x6b4a30), LOGS, 12, 1.2)
  }
  // Legs down into the snow, every two metres or so.
  if (r.kind === 'log') return
  const n = max(2, round(r.long / 2.1)),
    deep = r.kind === 'tube' ? 0.55 : r.course ? 0.185 : 0.055
  for (let i = 0; i <= n; i++) {
    const s = 0.25 + ((r.long - 0.5) * i) / n
    let j = 1
    while (j < r.s.length - 1 && s > r.s[j]) j++
    const t = (s - r.s[j - 1]) / (r.s[j] - r.s[j - 1]),
      p = [0, 1, 2].map((m) => r.p[j - 1][m] + (r.p[j][m] - r.p[j - 1][m]) * t),
      l = hypot(r.p[j][0] - r.p[j - 1][0], r.p[j][2] - r.p[j - 1][2]) || 1,
      sx = -(r.p[j][2] - r.p[j - 1][2]) / l,
      sz = (r.p[j][0] - r.p[j - 1][0]) / l
    if (r.kind === 'double') {
      const saddle = (e) => [p[0] + sx * e, p[1] - 0.126, p[2] + sz * e]
      tube(saddle(-0.16), saddle(0.16), 0.061, tone, PAINT, 8)
    }
    const legs = r.kind === 'box' ? [-r.wide / 2 + 0.06, r.wide / 2 - 0.06] : r.kind === 'tube' ? [-0.26, 0.26] : [0]
    for (const e of legs) {
      const x = p[0] + sx * e,
        z = p[2] + sz * e
      const ground = height(x, z)
      tube([x, ground - 0.6, z], [x, p[1] - deep, z], 0.041, dark, STEEL, 6)
      if (r.course && p[1] - deep - ground > 0.79 && i > 0) {
        const rise = (r.p[j][1] - r.p[j - 1][1]) / l
        tube([x, p[1] - deep - 0.6, z], [x - sz * 0.52, p[1] - deep - rise * 0.52, z + sx * 0.52], 0.027, dark, STEEL, 6)
      }
      if (r.course) tube([x, p[1] - deep - 0.08, z], [x, p[1] - deep, z], 0.058, steel, STEEL, 6)
    }
  }
}
// A feather flag on a bent pole.
function flag(b, x, y, z, yaw, tone) {
  b.frame(x, y, z, yaw)
  b.tube([0, -0.5, 0], [0, 2.9, 0], 0.022, 0.014, hex(0xd9dcde), STEEL, 6)
  const rows = 16
  for (let i = 0; i < rows; i++) {
    const at = (k) => {
      const v = k / rows
      return [0.55 * min(1, (1 - v) * 4 + 0.15) * (0.75 + 0.25 * sin(v * 3)), 0.75 + 2.1 * v, 0.07 * sin(v * 6), 0.21 * sin(v * 3)]
    }
    const [w0, y0, z0, d0] = at(i),
      [w1, y1, z1, d1] = at(i + 1)
    for (const f of [1, -1]) {
      const q = [[0.02, y0, 0], [w0, y0 + d0, z0], [w1, y1 + d1, z1], [0.02, y1, 0]]
      b.face(f > 0 ? q : q.reverse(), i === 6 || i === 8 ? ice : tone, CLOTH)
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
// Short padded markers frame each ride-on. The blues on the technical
// line and orange on the centre line make the next feature easy to read.
function guides(b, p, park, height) {
  const offset = (p.x - park.x) * park.c + (p.z - park.z) * park.s,
    colour = offset < -2 ? tones[1] : offset > 2 ? tones[3] : tones[0]
  for (const sign of [-1, 1]) {
    const [x, z] = park.from(p, p.from - 1.5, 1.72 * sign)
    b.frame(x, height(x, z), z, -p.yaw)
    b.tube([0, -0.32, 0], [0, 0.81, 0], 0.053, 0.046, ink, PLAIN, 6)
    b.box(0, 0.22, 0, 0.19, 0.62, 0.12, colour, CLOTH)
    for (const y of [0.59, 0.72]) b.box(0, y, 0, 0.194, 0.051, 0.125, ice, CLOTH)
  }
}
function directions(b, park, height) {
  const [x, z] = park.park(148, 10.9)
  b.frame(x, height(x, z), z, -park.yaw - 0.19)
  b.tube([0, -0.7, 0], [0, 3.3, 0], 0.082, 0.062, steel, STEEL, 8)
  b.box(0, -0.18, 0, 0.36, 1.46, 0.36, tones[0], CLOTH)
  for (const y of [0.23, 1.08]) b.box(0, y, 0, 0.37, 0.065, 0.37, ink, CLOTH)
  for (const [y, label] of [[2.48, 'park rails'], [1.62, 'park jumps']]) {
    const c = cells[label], w = c.wide * 0.39
    b.box(0, y - 0.04, 0.1, 2 * w + 0.08, 0.86, 0.06, ink, STEEL)
    b.decal([[-w, y, 0.135], [w, y, 0.135], [w, y + 0.78, 0.135], [-w, y + 0.78, 0.135]], c.at, [1, 1, 1], SIGN)
  }
}
// Sections of catch net hang from the top cord. Bend the poles over the
// outside of the course so the tape never encroaches on the riding surface.
function net(b, p, park, side, start, end, colour) {
  b.frame(0, 0, 0, 0)
  const n = max(1, round((end - start) / 5.5)),
    stride = (end - start) / (4 * n)
  const at = (d, v, sag) => {
    const [x, z] = park.from(p, d, side),
      h = park.top(x, z) + 0.08 + 1.16 * v - sag * (0.35 + 0.65 * v),
      lean = Math.sign(side) * (v * 0.18 + 0.55 * sag)
    return [x + p.c * lean, h, z + p.s * lean]
  }
  for (let i = 0; i <= n; i++) {
    const q = start + 4 * stride * i
    b.tube(at(q, -0.28, 0), at(q, 1.1, 0), 0.033, 0.022, colour, PLAIN, 5)
    if (i === n) break
    let prev = [at(q, 0, 0), at(q, 1, 0)]
    for (let j = 1; j <= 4; j++) {
      const u = stride * (j - 1), v = stride * j,
        sag = (0.1 + 0.028 * sin(i * 3.5)) * sin(j * Math.PI / 4),
        next = [at(q + v, 0, sag), at(q + v, 1, sag)]
      b.decal([prev[0], next[0], next[1], prev[1]], [u, 1, v, 0], colour, PARK_NET)
      b.decal([next[0], prev[0], prev[1], next[1]], [v, 1, u, 0], colour, PARK_NET)
      prev = next
    }
  }
}

// Padded fabric skirting the competition decks. Interpolate along each
// section of padding, so that even on a curved kicker the printed motif
// always lies in the same plane as the underlying fabric.
function banner(b, p, park, e, side, start, end, rise, label) {
  b.frame(0, 0, 0, 0)
  const n = max(1, round((end - start) / 5.4))
  const anchor = (k) => {
    const q = start + (end - start) * k / n,
      [x, z] = park.from(p, q, e * side)
    return [x, park.top(x, z), z]
  }
  for (let k = 0; k < n; k++) {
    const a = anchor(k), next = anchor(k + 1)
    const at = (f, t, h, d) => {
      const order = f > 0 ? t : 1 - t
      const [x, y, z] = a.map((v, i) => v + (next[i] - v) * order)
      return [x + f * p.c * d, y + rise * h, z + f * p.s * d]
    }
    for (const f of [-1, 1]) {
      const face = (q, c, d) => b.face(q.map(([t, h]) => at(f, t, h, d)), c, CLOTH)
      face([[0, -0.45], [1, -0.45], [1, 0.92], [0, 0.92]], ink, 0.085)
      face([[0, 0.92], [1, 0.92], [1, 1], [0, 1]], cyan, 0.085)
      face([[0.06, 0.21], [0.11, 0.21], [0.21, 0.76], [0.16, 0.76]], ice, 0.101)
      face([[0.135, 0.21], [0.172, 0.21], [0.272, 0.76], [0.235, 0.76]], cyan, 0.101)
      face([[0.195, 0.21], [0.247, 0.21], [0.308, 0.54], [0.283, 0.67]], tones[0], 0.101)
      const c = cells[label], width = min(0.55, 0.57 * c.wide * rise * n / (end - start))
      const x = 0.625 - width / 2
      b.decal([[x, 0.16], [x + width, 0.16], [x + width, 0.77], [x, 0.77]].map(([t, h]) => at(f, t, h, 0.102)), c.at, ice, SIGN)
      face([[0.9, 0.02], [0.94, 0.02], [1, 0.68], [1, 1], [0.986, 1]], cyan, 0.103)
      if ((f > 0 && !k) || (f < 0 && k === n - 1))
        b.face([at(f, 0, -0.45, -0.085), at(f, 0, -0.45, 0.085), at(f, 0, 1, 0.085), at(f, 0, 1, -0.085)], ink, CLOTH)
    }
    b.face([at(1, 0, 1, -0.085), at(1, 0, 1, 0.085), at(1, 1, 1, 0.085), at(1, 1, 1, -0.085)], cyan, CLOTH)
  }
}

// The competition kickers have carved, squared-off snow cheeks on both
// shoulders. Keep the inside edge behind the dye line and the poles out
// of the landing. Conform each block to its own patch of snow.
function kicker(b, p, park, e) {
  const wide = p.wide / 2, big = p.big || p.cliff
  const tone = tones[{ S: 3, M: 1, L: 0, XL: 4, BIG: 0 }[p.size]] ?? cyan
  const mast = (q, side, c) => {
    const [x, z] = park.from(p, q, e * side)
    flag(b, x, park.top(x, z), z, -p.yaw + (e > 0 ? 0 : Math.PI), c)
  }
  mast(-0.35, wide + 0.49, big ? ink : tone)
  if (p.knuckle || big) mast(p.gap, wide + 0.47, cyan)
  if (p.size === 'S') return
  const length = big ? 10 : p.size === 'M' ? 4 : 5, rise = big ? 1.5 : 1.03
  const at = (q, side, up) => {
    const [x, z] = park.from(p, q, e * (wide + side))
    return [x, park.top(x, z) + up, z]
  }
  b.frame(0, 0, 0, 0)
  for (let i = 0; i < length; i++) {
    const q = i - length - 0.6
    const inner = (q, h) => at(q, 0.13, h), outer = (q, h) => at(q, 1.56, h)
    const top = [inner(q, 0.36), inner(q + 1, 0.36), outer(q + 1, 0.36), outer(q, 0.36)]
    const bottom = [inner(q, -0.28), inner(q + 1, -0.28), outer(q + 1, -0.28), outer(q, -0.28)]
    if (e > 0) {
      top.reverse()
      bottom.reverse()
    }
    b.face(top, ice, MATTE)
    for (let j = 0; j < 4; j++) {
      const next = (j + 1) % 4
      if ((j === 1 && i + 1 < length) || (j === 3 && i > 0)) continue
      b.face([bottom[j], bottom[next], top[next], top[j]], snowBank, MATTE)
    }
  }
  banner(b, p, park, e, wide + 0.49, -length - 0.6, -0.65, rise, big ? 'jump BIG' : 'park gate')
}

// Spectators line the back of the hoarding. Stagger their shoulders,
// hats and raised mittens along the slope.
function spectators(b, p, park, side, start, count) {
  const rand = seed => abs(sin(seed * 31.713) * 25423.12) % 1
  const skin = [hex(0x8f573e), hex(0xc18059), hex(0xf0b08b)]
  const coats = [ink, cyan, ice, ...tones, hex(0x63548f)]
  for (let i = 0; i < count; i++) {
    const k = start + i + side * 20
    const setback = .64 + .32 * (i % 2) + .21 * rand(k)
    const [x, z] = park.from(p, start + i * .86 + .13 * rand(k + 11), side + Math.sign(side) * setback)
    const h = 1.36 + rand(k + 3) * .26, c = coats[Math.floor(coats.length * rand(k + 4))]
    const hat = rand(k + 9) > .43 ? ink : coats[Math.floor(coats.length * rand(k + 7))]
    b.frame(x, park.top(x, z), z, -Math.sign(side) * (Math.PI / 2 - .44) + .5 * rand(k + 1) - .25)
    b.tube([0, .02, 0], [0, .91, 0], .18, .19, ink, CLOTH, 5)
    b.tube([0, .78, 0], [0, h, 0], .19, .25, c, CLOTH, 6)
    b.tube([0, h - .07, 0], [0, h + .02, .015], .25, .15, c, CLOTH, 6)
    b.tube([0, h, .012], [0, h + .25, .034], .109, .135, skin[i % 3], MATTE, 6)
    b.tube([0, h + .16, .02], [0, h + .30, .034], .155, .114, hat, CLOTH, 7)
    b.tube([0, h + .30, .034], [0, h + .35, .034], .114, 0, hat, CLOTH, 7)
    for (const e of [-1, 1]) {
      const up = rand(k + 10 * e) < .19
      const a = [e * .2, h - .06, 0], d = [e * .33, h - (up ? -.14 : .31), .08]
      const end = [e * .37, h + (up ? .44 : -.22), up ? .19 : .29]
      b.tube(a, d, .104, .089, c, CLOTH, 5)
      b.tube(d, end, .091, .077, c, CLOTH, 5)
      b.tube(end, [end[0], end[1] + .11, end[2] + .05], .081, .057, ink, CLOTH, 4)
    }
  }
}

// Aluminium finish gantry, sleeved legs, two-sided timing fascia and
// contrast stripes so the opening stays legible when looking uphill.
function arch(b, p, park, q, wide, label) {
  const [x, z] = park.from(p, q, 0), h = 8.1
  b.frame(x, park.top(x, z), z, -p.yaw)
  for (const e of [-1, 1]) {
    const post = e * wide
    for (const s of [-1, 1]) b.tube([post + s * .33, -2, 0], [post + s * .33, h, 0], .09, .09, alloy, STEEL, 6)
    for (let j = 0; j < 7; j++) {
      const d = (j % 2 ? 1 : -1) * .33
      b.tube([post + d, 2 + .8*j, 0], [post - d, 2 + .8*(j+1), 0], .05, .05, steel, STEEL, 5)
    }
    b.box(post, -1, 0, 1.16, 3.4, .9, ink, CLOTH)
    for (const y of [1.75, 2.05]) b.box(post, y, 0, 1.18, .145, .92, y < 2 ? cyan : ice, CLOTH)
  }
  b.box(0, h-1.35, 0, wide*2+1.8, 1.66, .6, ink, CLOTH)
  b.box(0, h+.3, 0, wide*2+1.84, .105, .65, cyan, CLOTH)
  for (const f of [-1, 1]) {
    b.sign(0, h-1.24, f*.317, f>0 ? 0 : Math.PI, 1.39, cells[label], ink, 0)
    for (const e of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const x = e*(wide - j*.73 - .4)
        const corners = [[x-.29, h-1.35, f*.319],[x+.15, h-1.35, f*.319],[x+.74,h+.3,f*.319],[x+.3,h+.3,f*.319]]
        b.face(f > 0 ? corners : corners.reverse(), [cyan, ice, tones[0]][j], CLOTH)
      }
    }
  }
}

function stadium(b, p, park) {
  for (let q = 17; q < p.to; q += 76) lights(b, p, park, q, -.45)
  arch(b, p, park, p.to + 15, 10.8, 'finish')
  for (const e of [-1, 1]) {
    const rail = p.rim + 1.7
    banner(b, p, park, e, 11.2, p.to-3, p.to+14, 1.1, 'pipe')
    spectators(b, p, park, e * 11.2, p.to+1, 14)
    for (let q = 19; q < p.to - 34; q += 38) {
      banner(b, p, park, e, rail, q, q + 10.8, 1.08, q % 76 < 38 ? 'park gate' : 'pipe')
      const [x, z] = park.from(p, q + 11.5, e * rail)
      flag(b, x, park.top(x, z), z, -p.yaw + (e > 0 ? 0 : Math.PI), e > 0 ? cyan : ink)
      net(b, p, park, e * rail, q + 12, min(p.to - 21, q + 37.5), cyan)
    }
  }
}

// The height of the truss gives a reference for the gap when the landing
// is hidden. Aim the floodlights at the jump, clear of the safety fencing.
function lights(b, p, park, q, swivel, side = -16) {
  const [x, z] = park.from(p, q, side)
  b.frame(x, park.top(x, z), z, -Math.sign(side) * (Math.PI / 2 + swivel) - p.yaw)
  const foot = 1.4, h = p.pipe ? 21.4 : 19.4, n = 8
  const corner = (i, j) => {
    const r = 0.59 - 0.24 * j / n
    return [i === 1 || i === 2 ? r : -r, foot + (h - foot) * j / n, i < 2 ? r : -r]
  }
  b.box(0, -1.2, 0, 1.7, 2.6, 1.7, ink, CLOTH)
  b.box(0, 1.13, 0, 1.72, 0.1, 1.72, cyan, CLOTH)
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4
    b.tube(corner(i, 0), corner(i, n), 0.095, 0.067, steel, STEEL, 5)
    for (let j = 0; j < n; j++) {
      const m = j % 2
      b.tube(corner(i, j + m), corner(next, j + 1 - m), 0.05, 0.05, alloy, STEEL, 4)
      if (m) b.tube(corner(i, j + 1), corner(next, j + 1), 0.047, 0.047, steel, STEEL, 4)
    }
  }
  b.box(0, h - 0.13, 0, 3.65, 0.19, 0.85, steel, STEEL)
  b.box(0, h, 0, 3.4, 1.56, 0.31, dark, STEEL)
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 2; j++) {
      const x = (i - 1.5) * 0.82, y = h + 0.08 + j * 0.75
      b.box(x, y, 0.29, 0.78, 0.67, 0.36, steel, STEEL)
      const lens = (a, v) => [x + 0.325 * a, y + 0.34 + 0.24 * v, 0.59 + 0.105 * v]
      const pane = [lens(-1, -1), lens(1, -1), lens(1, 1), lens(-1, 1)]
      const back = pane.map(([x, y]) => [x, y, 0.44])
      for (let k = 0; k < 4; k++) {
        const next = (k + 1) % 4
        b.face([back[k], back[next], pane[next], pane[k]], dark, STEEL)
      }
      b.face(pane, [0.89, 0.96, 1], LAMP)
    }
}

export function buildPark(park, height, low = false) {
  // Pack completed snow sections as we go so a phone needn't hold
  // over 100,000 vertices in growing lists. Keep the world coordinates
  // precise until meshOf does the conversion for the graphics card.
  const chunks = [new Builder()],
    far = new Map(),
    near = (x, z) => {
      const k = round(z / 700)
      if (!far.has(k)) far.set(k, new Builder()), chunks.push(far.get(k))
      return far.get(k)
    }
  const mine = (o) => o.cliff || abs(o.x - park.x) < park.half + 8 && o.z < park.z && o.z > park.z - park.L - 30
  let snow = new Builder()
  const pack = () => {
    // Unused border samples are useful for estimating the ground under
    // the board. They do not need a second copy in a GPU vertex buffer.
    const remap = new Uint32Array(snow.p.length / 3)
    let next = 0
    for (const i of snow.i) remap[i] = 1
    for (let i = 0; i < remap.length; i++) if (remap[i]) {
      remap[i] = next
      for (const field of [snow.p, snow.c, snow.s, snow.n]) {
        for (let j = 0; j < 3; j++) field[next*3+j] = field[i*3+j]
      }
      next++
    }
    for (let k = 0; k < snow.i.length; k++) snow.i[k] = remap[snow.i[k]]
    for (const field of [snow.p, snow.c, snow.s, snow.n]) field.length = next*3
    for (const k of ['n', 'c', 's']) snow[k] = new Float32Array(snow[k])
    snow.i = snow.p.length / 3 > 65535 ? new Uint32Array(snow.i) : new Uint16Array(snow.i)
    chunks.push(snow)
    snow = new Builder()
  }
  for (const p of park.pieces) {
    if (snow.i.length && (p.cliff || p.pipe || p.big || snow.p.length / 3 > 18000)) pack()
    const b = mine(p) ? snow : near(p.x, p.z)
    drape(b, p, park, height, low)
    b.frame(0, 0, 0, 0)
    if (p.course) guides(b, p, park, height)
    else if (p.jump) {
      for (const e of [-1, 1]) kicker(b, p, park, e)
      const [x, z] = park.from(p, -p.run - 7, p.wide / 2 + 3.2)
      board(b, x, height(x, z), z, -p.yaw, p.cliff ? 'cliff' : 'jump ' + p.size, p.big || p.cliff ? 1.1 : 0.66)
      if (p.big || p.cliff) {
        lights(b, p, park, 1, 0.29)
        lights(b, p, park, p.gap + 32, -0.42, p.cliff ? 17 : -16)
        for (const e of [-1, 1]) {
          banner(b, p, park, e, 8.4, -p.run - 25, -p.run - 14, 1.24, 'jump BIG')
          banner(b, p, park, e, 8.4, -p.run - 13, -p.run - 2, 1.24, 'park gate')
          banner(b, p, park, e, 10.4, -p.run - 50, -p.run - 26, 1.1, 'park gate')
          spectators(b, p, park, e * 10.4, -p.run - 48, 16)
        }
      } else {
        const side = p.x === park.x ? -1 : 1
        lights(b, p, park, 2, -.55, 13 * side)
        banner(b, p, park, side, 10, -p.run - 15, -p.run - 3, 1.03, p.pro ? 'pro' : 'park gate')
        if (p.pro && side < 0) {
          banner(b, p, park, -1, 10, p.gap + 2, p.gap + 18, 1.06, 'park gate')
          spectators(b, p, park, -10, p.gap + 4, 12)
        }
      }
    } else if (p.pipe) {
      const [x, z] = park.from(p, -9, p.rim + 1)
      board(b, x, height(x, z), z, -p.yaw, 'pipe', 0.83)
      stadium(b, p, park)
    }
  }
  if (snow.i.length) pack()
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
  const pipe = park.superpipe,
    head = (pipe.x - park.x) * park.s - (pipe.z - park.z) * park.c
  for (const e of [-1, 1]) {
    for (let s = 120; s < 1410; s += 54) {
      if (e === -1 && s + 42 > head && s < head + pipe.to) continue
      net(b, park, park, e * (park.half - 1.5), s, s + 42, tones[0])
    }
  }
  arch(b, park, park, 769, 9.7, 'pro')
  // Turn the gantry with the start of the banking. Set the crowd
  // behind the pads, outside the whole 21 m landing and run-out lane.
  const finishAt = parkEnd - 10
  const yaw = Math.atan2(centre(finishAt + 10) - centre(finishAt - 10), 20)
  const finish = { x: centre(finishAt), z: park.z - finishAt, yaw, s: sin(yaw), c: Math.cos(yaw) }
  arch(b, finish, park, 0, 10.6, 'finish')
  for (const side of [-1, 1]) {
    const distance = side < 0 ? 19 : 16
    banner(b, finish, park, side, 10.9, -distance, -1.2, 1.16, 'pro')
    banner(b, finish, park, side, 10.9, 1.2, 7, 1.08, 'park gate')
    spectators(b, finish, park, side * 10.9, -distance + 1, side < 0 ? 14 : 11)
    spectators(b, finish, park, side * 10.9, 2, side < 0 ? 3 : 5)
  }
  for (let q = 146; q < 1090; q += 96) lights(b, park, park, q, -.6, 9.7)
  for (let q = parkEnd; q < cliffAt - 30; q += 56) {
    // Shorter poles follow the link, alternating sides of the trail.
    const e = (q - parkEnd) % 112 === 0 ? -1 : 1
    const x = centre(q) + e * (widthAt(q) - .9), z = park.z - q
    b.frame(x, height(x, z), z, -e * 1.3)
    b.tube([0, -1, 0], [0, 8.85, 0], .116, .078, steel, STEEL, 7)
    b.box(0, -.4, 0, .47, 2, .47, ink, CLOTH)
    b.box(0, 1.2, 0, .49, .19, .49, cyan, CLOTH)
    b.box(0, 8.3, .21, 1.6, .83, .36, dark, STEEL)
    b.face([[-.72,8.35,.41],[.72,8.35,.41],[.72,9,.69],[-.72,9,.69]], ice, LAMP)
  }
  directions(b, park, height)
  return chunks.filter((q) => q.i.length)
}
