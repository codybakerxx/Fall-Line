// Where the gondola's towers stand and how tall they are. Run after places.py:
//   node tools/mountain/lift.mjs
// The three stations stay where layout.py puts them. Between them this looks
// for the cheapest set of towers that keeps a cabin clear of the ground and
// the trees, with ropes that press down on every tower.
import { readFile, writeFile } from 'node:fs/promises'
import { gunzip, openWorld } from '../../src/world.js'
import { plantForest } from '../../src/forest.js'

const read = async (name) => {
  const b = await readFile('public/world/' + name)
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)
}
const world = await openWorld(read)
const places = JSON.parse(await readFile('public/world/places.json', 'utf8'))
const forest = plantForest(world, await gunzip(await read('trees.bin')), 3)
// Rope over the ground at a station, and how far out its rails run level.
const RAIL = 4.4,
  OUT = 17,
  // Rope to cabin floor, and the air wanted below that.
  HANG = 3.8,
  AIR = 3.2,
  GAUGE = 3.1,
  STEP = 6,
  heights = [6, 8, 10, 12, 14, 17, 20, 24, 28, 32]
const stations = [places.lift[0][0], places.lift[0].at(-1), places.lift[1].at(-1)]

const spans = []
for (let k = 0; k < 2; k++) {
  const [ax, , az] = stations[k],
    [bx, , bz] = stations[k + 1],
    L = Math.hypot(bx - ax, bz - az),
    ux = (bx - ax) / L,
    uz = (bz - az) / L
  const ground = (s) => world.height(ax + ux * s, az + uz * s)
  // The highest thing below either rope, trees included.
  const n = Math.ceil(L / 2),
    top = Float64Array.from({ length: n + 1 }, (_, i) => {
      const s = (i / n) * L
      let h = -1e9
      for (const side of [-GAUGE, GAUGE]) {
        const x = ax + ux * s - uz * side,
          z = az + uz * s + ux * side,
          g = world.height(x, z)
        h = Math.max(h, g)
        if (s > 34 && s < L - 34) for (let y = 4; y < 34; y += 2) if (forest.collide(x, g + y, z)) h = Math.max(h, g + y - 1.4)
      }
      return h + HANG + AIR
    })
  const need = (s) => top[Math.max(0, Math.min(n, Math.round((s / L) * n)))]
  const A = { s: OUT, y: ground(0) + RAIL },
    B = { s: L - OUT, y: ground(L) + RAIL }
  const nodes = [[A]]
  for (let s = OUT + 16; s <= L - OUT - 16; s += STEP) nodes.push(heights.map((h) => ({ s, y: ground(s) + h, h })))
  nodes.push([B])
  const clear = (p, q) => {
    const d = q.s - p.s
    for (let s = p.s + 1; s < q.s; s += 3) {
      const t = (s - p.s) / d
      // Cabins leave a hall low, over ground that was cut back for them.
      const edge = Math.min(s - OUT, L - OUT - s),
        slack = Math.max(0, 1 - edge / 26) * 2.6
      if (p.y + (q.y - p.y) * t - 0.022 * d * 4 * t * (1 - t) < need(s) - slack) return false
    }
    return true
  }
  // Dynamic programme over (tower, slope of the rope that reaches it).
  A.cost = 0
  A.in = null
  for (let j = 1; j < nodes.length; j++)
    for (const q of nodes[j]) {
      q.cost = Infinity
      for (let i = j - 1; i >= 0; i--) {
        const d = q.s - nodes[i][0].s
        if (d > 230) break
        if (d < 26) continue
        for (const p of nodes[i]) {
          if (p.cost === Infinity) continue
          const slope = (q.y - p.y) / d
          if (Math.abs(slope) > 1.7) continue
          let c = p.cost + 1.6 + (q.h ? (q.h / 13) ** 2 * 0.9 : 0) + (d / 170) ** 4 * 0.4
          // The rope comes in at `in` and leaves at `slope`: how hard it bends.
          if (p.in !== null) {
            const press = Math.atan(p.in + 0.088) - Math.atan(slope - 0.088)
            if (press < 0.02) c += 14 * (0.02 - press) + 0.8
            if (press > 0.55) c += 20 * (press - 0.55)
          }
          if (c >= q.cost) continue
          if (!clear(p, q)) continue
          q.cost = c
          q.from = p
          q.in = slope
        }
      }
    }
  if (B.cost === Infinity) throw Error('No line from station ' + k)
  const line = []
  for (let q = B; q; q = q.from) line.unshift(q)
  const r = (v) => Math.round(v * 100) / 100
  const at = (s) => [r(ax + ux * s), r(az + uz * s)]
  spans.push(
    [{ s: 0, h: RAIL }, ...line.slice(1, -1), { s: L, h: RAIL }].map(({ s, h }) => {
      const [x, z] = at(s)
      return [x, r(world.height(x, z)), z, h]
    }),
  )
  console.log('section', k, Math.round(L) + ' m,', line.length - 2, 'towers, heights', line.slice(1, -1).map((q) => q.h).join(' '), '· spans', line.slice(1).map((q, i) => Math.round(q.s - line[i].s)).join(' '), 'cost', B.cost.toFixed(1))
}
places.lift = spans
await writeFile('public/world/places.json', JSON.stringify(places))
