import { raceClearing } from './park-grade.js'
import { glades } from './glades.js'
import { BOARDS, CLOTH, GLASS, LAMP, PAINT, PLAIN, STEEL, Builder, dark, hex, steel, white, wood } from './build.js'
import { cells, plaque } from './signs.js'
import { Site } from './solids.js'

// What stands beside the runs: a board with the name at the top of each one, a
// warning where nobody grooms, snow guns, and the machines that comb the snow.
const { atan2, hypot, max, min, sin, cos } = Math
const paint = { blue: '#2360a8', red: '#b3261e', black: '#15171a', park: '#d9781c', powder: '#e7b52c' }
const label = (p) => 'run ' + p.name

export function planSigns({ pistes, powder, park }) {
  const at = (points, i, half, side) => {
    const [x, z] = points[i],
      [a, b] = points[i + 1],
      l = hypot(a - x, b - z),
      dx = (a - x) / l,
      dz = (b - z) / l
    // Beside the run, turned to whoever comes down.
    return { x: x - dz * side * (half + 2.4), z: z + dx * side * (half + 2.4), turn: atan2(-dx, -dz) }
  }
  return [
    ...pistes.filter(p => p.name !== 'Park out').map((p) => ({ ...p, words: p.name.toUpperCase(), ink: '#f4f1e8', ...at(p.points, 3, p.half, 1) })),
    ...powder.map((p) => ({ ...p, colour: 'powder', words: p.name.toUpperCase() + '  NOT GROOMED', ink: '#16181b', ...at(p.points, 1, 9, -1) })),
    ...glades.map((p) => ({ name: p.name, colour: 'powder', words: p.name.toUpperCase(), ink: '#16181b', ...at(p.points, 3, 4, -1) })),
    { name: 'park', colour: 'park', words: 'TERRAIN PARK', ink: '#16181b', ...at(park.points, 2, park.half, -1) },
  ]
}

// Before the sheet of signs is painted.
export function nameRuns(places) {
  for (const s of planSigns(places)) plaque(label(s), s.words, paint[s.colour], s.ink)
}
function board(b, H, s) {
  const y = H(s.x, s.z)
  b.frame(s.x, y, s.z, s.turn)
  const w = 0.42 * cells[label(s)].wide
  for (const e of [-1, 1]) {
    // On a steep bank the downhill foot can be well below the sign centre.
    const x = e * (w / 2 - 0.12), [u, , v] = b.world([x, 0, -0.08])
    const foot = min(-0.6, H(u, v) - y - 0.4)
    b.tube([x, foot, -0.08], [x, 2.35, -0.08], 0.05, 0.045, wood[1], BOARDS, 7)
    b.ball(x, 2.38, -0.08, 0.09, 0.05, 0.09, white, CLOTH, 7)
  }
  b.sign(0, 1.75, 0, 0, 0.42, cells[label(s)], [0.05, 0.05, 0.055])
}

// A fan in a drum on a mast, blowing over the run.
function gun(b, x, y, z, turn) {
  b.frame(x, y, z, turn)
  const yellow = hex(0xe0a81c)
  b.tube([0, -0.8, 0], [0, 3.1, 0], 0.11, 0.09, steel, STEEL, 9)
  b.box(0, 0, 0.0, 0.5, 0.9, 0.4, hex(0x2c5d8f), PAINT)
  b.tube([0, 3.25, -0.7], [0, 3.62, 0.62], 0.42, 0.4, yellow, PAINT, 16)
  b.tube([0, 3.62, 0.62], [0, 3.66, 0.76], 0.43, 0.43, hex(0x2a2e31), PLAIN, 16)
  b.tube([0, 3.62, 0.68], [0, 3.67, 0.78], 0.3, 0.1, dark, PLAIN, 12)
  b.lathe(0, 3.0, -0.05, [[0.2, 0], [0.24, 0.12], [0.2, 0.3], [0, 0.31]], hex(0x2a2e31), PLAIN, 12)
}

// A snow groomer: tracks as wide as itself, a blade in front, the tiller behind.
export function groomer(b, x, y, z, turn, built) {
  b.frame(x, y, z, turn)
  const red = hex(0xb3261e),
    rubber = hex(0x1b1d1f),
    bar = hex(0x8b9297)
  for (const s of [-1, 1]) {
    // One loop of track with its cleats.
    const loop = [[2.1, 0.12], [2.45, 0.52], [2.2, 0.92], [-1.9, 0.98], [-2.35, 0.6], [-2.0, 0.12]]
    loop.forEach(([q, h], i) => {
      const [u, v] = loop[(i + 1) % loop.length],
        n = max(1, Math.round(hypot(u - q, v - h) / 0.42))
      const f = [[s * 1.12, h, q], [s * 2.05, h, q], [s * 2.05, v, u], [s * 1.12, v, u]]
      b.face(s > 0 ? f : [...f].reverse(), rubber, PLAIN)
      b.face(s > 0 ? [...f].reverse() : f, rubber, PLAIN)
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n
        b.box(s * 1.585, h + (v - h) * t - 0.03, q + (u - q) * t, 0.98, 0.07, 0.08, bar, STEEL)
      }
    })
    for (const q of [-1.6, -0.7, 0.2, 1.1, 1.9]) b.tube([s * 1.2, 0.5, q], [s * 1.95, 0.5, q], 0.36, 0.36, hex(0x33383b), PAINT, 14)
  }
  b.box(0, 0.55, 0.1, 2.3, 0.55, 4.0, hex(0x2a2e31), PAINT)
  b.box(0, 1.1, -0.75, 2.5, 0.62, 2.1, red, PAINT)
  b.box(0, 1.72, -1.2, 2.2, 0.12, 1.2, hex(0x2a2e31), PAINT)
  // The cab, mostly glass.
  b.loft([[1.02, 1.1, 0.25, 1.75], [1.1, 1.75, 0.2, 1.85], [0.92, 2.72, 0.32, 1.35]].map(([w, h, q0, q1]) => [[-w, h, q0], [-w, h, q1], [w, h, q1], [w, h, q0]]), (row, i) => (row ? [i === 3 ? red : dark, i === 3 ? PAINT : GLASS] : [red, PAINT]), { crease: 0.9 })
  b.box(0, 2.7, 0.84, 1.95, 0.1, 1.15, red, PAINT)
  for (const s of [-1, 1]) {
    b.box(s * 0.65, 2.8, 1.36, 0.3, 0.16, 0.14, dark, PAINT)
    b.box(s * 0.65, 2.82, 1.44, 0.24, 0.12, 0.03, [1, 0.9, 0.7], LAMP)
    b.tube([s * 0.6, 0.65, 2.0], [s * 0.6, 0.5, 2.95], 0.08, 0.08, bar, STEEL, 8)
  }
  b.ball(0, 2.87, 0.5, 0.09, 0.09, 0.09, [1, 0.5, 0.05], LAMP, 8)
  // Blade with its two wings, tiller with a rubber comb.
  const blade = (q) => {
    b.face(q, red, PAINT)
    b.face([...q].reverse(), red, PAINT)
  }
  blade([[-1.7, 0.02, 3.05], [1.7, 0.02, 3.05], [1.7, 1.0, 3.2], [-1.7, 1.0, 3.2]])
  for (const s of [-1, 1]) blade([[s * 1.7, 0.02, 3.05], [s * 2.45, 0.02, 3.6], [s * 2.45, 0.9, 3.7], [s * 1.7, 1.0, 3.2]])
  b.box(0, 0.12, -3.0, 4.6, 0.5, 0.62, red, PAINT)
  b.box(0, 0.02, -3.55, 4.7, 0.05, 0.75, rubber, PLAIN)
  for (const s of [-1, 1]) b.tube([s * 0.5, 0.75, -1.9], [s * 0.5, 0.5, -2.8], 0.09, 0.09, bar, STEEL, 8)
  new Site(built, x, y, z, turn).box(0, 0, 0, 4.4, 2.8, 6.6)
}

// Masts with floodlights along the two long blue runs, the black one and the
// park: on one side and then on the other, never on another run. In the dark
// daylight.js lays a pool of light at the foot of each.
export function planMasts({ pistes, park }) {
  const out = [],
    ways = [...pistes, { ...park, name: 'Park', colour: 'park' }]
  for (const p of ways) {
    if (!['blue', 'park'].includes(p.colour) && p.name !== 'Fall Line') continue
    let since = 34,
      side = 1
    for (let i = 1; i < p.points.length - 1; i++) {
      const [x, z] = p.points[i],
        [a, c] = p.points[i + 1],
        l = hypot(a - x, c - z) || 1
      since += l
      if (since < 62) continue
      const spot = (s, out_) => [x - ((c - z) / l) * s * out_, z + ((a - x) / l) * s * out_],
        free = ([u, v]) => !raceClearing(u, v, 2) && !ways.some((q) => q.points.some(([m, n]) => hypot(m - u, n - v) < q.half + 2.2)) && !out.some((o) => hypot(o.x - u, o.z - v) < 34)
      side = -side
      const s = [side, -side].find((e) => free(spot(e, p.half + 3.4)))
      if (!s) continue
      const [u, v] = spot(s, p.half + 3.4),
        [m, n] = spot(s, p.half * 0.25)
      out.push({ x: u, z: v, turn: atan2(x - u, z - v), aim: [m, n], half: p.half })
      since = 0
    }
  }
  return out
}
function mast(b, H, m) {
  b.frame(m.x, H(m.x, m.z), m.z, m.turn)
  b.tube([0, -0.8, 0], [0, 9.2, 0], 0.1, 0.06, steel, STEEL, 8)
  b.tube([-0.75, 9.1, 0.05], [0.75, 9.1, 0.05], 0.04, 0.04, steel, STEEL, 6)
  for (const s of [-0.55, 0.55]) {
    b.box(s, 9.12, 0.16, 0.44, 0.34, 0.2, hex(0x2a2e31), PLAIN)
    b.face([[s - 0.19, 9.15, 0.27], [s + 0.19, 9.15, 0.27], [s + 0.19, 9.43, 0.27], [s - 0.19, 9.43, 0.27]], [0.9, 0.97, 1], LAMP)
  }
}
export function buildPiste(places, H, built) {
  const signs = planSigns(places)
  // In batches of neighbours, so that far ones cost nothing.
  const near = new Map(),
    batch = (z) => {
      const k = Math.floor(z / 700)
      if (!near.has(k)) near.set(k, new Builder())
      return near.get(k)
    }
  for (const s of signs) board(batch(s.z), H, s)
  for (const p of places.pistes) {
    if (p.colour !== 'blue') continue
    for (let i = 14; i < p.points.length - 8; i += 26) {
      const [x, z] = p.points[i],
        [a, c] = p.points[i + 1],
        l = hypot(a - x, c - z),
        side = (i / 26) % 2 < 1 ? 1 : -1,
        gx = x - ((c - z) / l) * side * (p.half + 2.2),
        gz = z + ((a - x) / l) * side * (p.half + 2.2)
      // Not on another run.
      if (raceClearing(gx,gz,2) || [...places.pistes, places.park].some((q) => q !== p && q.points.some(([u, v]) => hypot(u - gx, v - gz) < q.half + 3))) continue
      gun(batch(gz), gx, H(gx, gz), gz, atan2(x - gx, z - gz))
    }
  }
  for (const m of planMasts(places)) mast(batch(m.z), H, m)
  const [lx, lz] = places.lodge,
    foot = places.lifts[0][0]
  for (const [x, z, turn] of [[lx - 108, lz + 14, 0.5], [foot[0] + 26, foot[1] - 4, 2.4]]) groomer(batch(z), x, min(...[-1.5, 0, 1.5].map((q) => H(x + q * sin(turn), z + q * cos(turn)))) + 0.03, z, turn, built)
  return [...near.values()]
}
