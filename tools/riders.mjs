// Rides a few dozen lines over the shipped snow with the game's own physics and
// writes them down, for the skiers and snowboarders on the winter side. Run it
// after anything that changes the land, the park or src/board.js:
//   node tools/riders.mjs
import { writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { places, scenery, world } from '../test/mountain.js'
import { planPark } from '../src/park.js'
import { Ride, snowOf } from '../src/board.js'
import { FORM, RATE, record } from '../src/riders.js'

const { blocked } = await scenery(2)
const park = planPark(places, world.base),
  ride = new Ride({ ground: park.top, powder: snowOf(places, world), park, blocked })
const run = (name) => places.pistes.find((p) => p.name === name).points,
  deep = (name) => places.powder.find((p) => p.name === name).points
const crop = (points, a, b = Infinity) => {
  let d = 0
  return points.filter((p, i) => {
    if (i) d += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1])
    return d >= a && d <= b
  })
}
// The part of a run after the point nearest to where another one leaves it.
const from = (points, [x, z]) => points.slice(points.reduce((b, p, i) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(points[b][0] - x, points[b][1] - z) ? i : b), 0))
const until = (points, [x, z]) => points.slice(0, points.reduce((b, p, i) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(points[b][0] - x, points[b][1] - z) ? i : b), 0) + 1)
const long = run('Long Run'),
  home = run('Home Run')
const over = (...parts) => parts.flat()
const lines = []
const add = (name, points, how, kind, riders) => lines.push({ name, points, how, kind, riders })
// All the way down, in turns of every size.
add('Long and Home', over(long, home), { weave: 8, wave: 64, most: 13 }, 'ski', 5)
add('Long and Home, short turns', over(long, home), { weave: 4, wave: 30, most: 10.5, phase: 2 }, 'ski', 4)
add('Long and Home, carving', over(long, home), { weave: 11, wave: 96, most: 15, phase: 1 }, 'board', 4)
add('Fall Line and West Wall', over(until(long, run('Fall Line')[0]), run('Fall Line'), from(long, run('Fall Line').at(-1)), until(home, run('West Wall')[0]), run('West Wall'), run('Viking'), from(home, run('Viking').at(-1))), { weave: 6, wave: 46, most: 16 }, 'ski', 3)
add('Fall Line fast', over(until(long, run('Fall Line')[0]), run('Fall Line')), { weave: 8, wave: 88, most: 21, phase: 1.5 }, 'board', 2)
add('Straight Up', over(until(long, run('Straight Up')[0]), run('Straight Up'), from(long, run('Straight Up').at(-1)), run('Short Cut'), from(home, run('Short Cut').at(-1))), { weave: 5, wave: 40, most: 14, phase: 1 }, 'ski', 3)
add('Through the trees', over(until(long, run('Tree Run')[0]), run('Tree Run').slice(0, -10), run('Old Pine'), run('Lodge Run'), run('Elk Glade'), from(home, run('Elk Glade').at(-1))), { weave: 3.5, wave: 38, most: 12 }, 'board', 3)
// Where nobody grooms.
places.powder.forEach((p, k) => {
  for (const v of [0, 1, 2]) add(p.name + ' ' + (v + 1), crop(p.points, 14 + v * 8, p.name === 'The Bowl' ? 700 : Infinity), { weave: p.half * (0.22 + (p.half > 30 ? 0.06 : 0.13) * v), wave: [30, 44, 36][v], most: 12.5 + v, phase: v * 2.1 + k }, v === 1 ? 'ski' : 'board', v ? 1 : 2)
})
// The park.
const line = (u, a = 132, b = 735) => [a, 170, 250, 360, 480, 600, b].filter((s) => s >= a && s <= b).map((s) => park.park(s, u)),
  lips = park.pieces.filter((p) => p.jump && !p.big).map((p) => park.z - 132 - p.z)
const shows = [
  { most: 18, turns: (k) => [0, 1, -1, 2, 1][k], grab: (k) => k > 0 },
  { most: 18.5, turns: (k) => [1, 2, -2, 2, 0][k], grab: () => true, flip: (k) => (k === 4 ? 1 : 0) },
  { most: 19.5, turns: (k) => [0, 0, 2, 0, -1][k], flip: (k) => (k === 3 ? 1 : 0), grab: (k) => k !== 3 },
]
shows.forEach((how, k) => add('Jumps ' + (k + 1), line(park.JUMPS), { ...how, lips, course: 'jumps' }, k === 1 ? 'ski' : 'board', 2))
for (const [k, u] of [0, -6].entries()) add('Rails ' + (k + 1), line(u), { most: 9.5, course: 'rails' }, 'board', 2)
add('Pipe', over([park.park(369, -23)], Array.from({ length: 27 }, (_, i) => park.park(406 + i * 7, -23 + 6.2 * Math.sin((i / 26) * 4 * Math.PI + 0.4)))), { most: 12, course: 'pipe' }, 'board', 1)

const values = [],
  table = []
for (const { name, points, how, kind, riders } of lines) {
  const o = record(ride, points, how, { seconds: 420 }),
    n = o.frames.length
  const v = o.frames.map((f) => f[7])
  console.log((o.why ? '✗ ' : '  ') + name.padEnd(28), (Math.round((o.along / o.long) * 100) + ' %').padStart(6), (n / RATE).toFixed(0).padStart(4), 's', ((v.reduce((a, b) => a + b, 0) / n) * 3.6).toFixed(0).padStart(4), 'km/h', o.why, o.tricks.join(' | ').slice(0, 150))
  // Somebody who falls is not worth following. What is good before it is.
  if (n < RATE * 8 || (o.why && o.along < 0.6 * o.long)) continue
  const keep = o.why ? o.frames.slice(0, -RATE * 4) : o.frames
  table.push({ name, kind, riders, course: how.course, from: values.length / FORM.length, n: keep.length })
  for (const f of keep) values.push(...FORM.map(([, k, zero], i) => Math.round((f[i] - zero) * k)))
}
// Differences along every channel, low bytes then high bytes.
const n = values.length / FORM.length,
  out = new Uint8Array(values.length * 2)
FORM.forEach((_, c) => {
  let last = 0
  for (let i = 0; i < n; i++) {
    const v = values[i * FORM.length + c],
      d = (v - last) & 0xffff,
      z = ((d << 1) ^ -(d >>> 15)) & 0xffff
    last = v
    out[c * n + i] = z & 255
    out[values.length + c * n + i] = z >>> 8
  }
})
const packed = gzipSync(out, { level: 9 })
packed[9] = 0
await writeFile(new URL('../public/world/riders.bin', import.meta.url), packed)
await writeFile(new URL('../public/world/riders.json', import.meta.url), JSON.stringify({ rate: RATE, n, lines: table }))
console.log(table.length, 'lines,', table.reduce((a, t) => a + t.riders, 0), 'riders,', (packed.length / 1024).toFixed(0), 'KB')
