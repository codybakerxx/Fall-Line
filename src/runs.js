import { parkEnd, trail } from './park-grade.js'
import { glades } from './glades.js'

// Everything the maps and the display want to know about the runs and lifts of
// the ski area: where they go in three dimensions, how long and how steep.
const { hypot, atan2, max, min, PI } = Math

export const LIFTS = ['Fjord Express', 'Summit Chair', 'Gondola']
export const colours = { blue: '#2f7fdb', red: '#dc3a2f', black: '#20252d', park: '#f08a24', powder: '#8a6fd8', lift: '#7d2032' }
export const sorts = { blue: 'Blue run', red: 'Red run', black: 'Black run', park: 'Park', powder: 'Off-piste' }
// From a gentle slope to one that few people ski, in degrees.
const RAMP = [[8, [79, 176, 106]], [17, [61, 143, 214]], [25, [228, 170, 48]], [33, [216, 64, 47]], [42, [122, 31, 110]]]
export function steepColour(deg) {
  let i = 0
  while (i < RAMP.length - 2 && deg > RAMP[i + 1][0]) i++
  const [a, p] = RAMP[i],
    [b, q] = RAMP[i + 1],
    k = max(0, min(1, (deg - a) / (b - a)))
  return p.map((v, j) => Math.round(v + (q[j] - v) * k))
}
export const rampCSS = 'linear-gradient(90deg,' + RAMP.map(([d, c]) => 'rgb(' + c + ') ' + (((d - 8) / 34) * 100).toFixed(0) + '%').join(',') + ')'

function facts(points) {
  const at = [0],
    slope = []
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + hypot(points[i][0] - points[i - 1][0], points[i][2] - points[i - 1][2]))
  // Over forty metres, as an instructor would judge it.
  for (let i = 0, a = 0, b = 0; i < points.length; i++) {
    while (at[i] - at[a] > 20) a++
    while (b < points.length - 1 && at[b] - at[i] < 20) b++
    slope.push((atan2(points[a][1] - points[b][1], max(1, at[b] - at[a])) * 180) / PI)
  }
  const ends = points.map((p) => p[1])
  return { points, slope, length: at.at(-1), top: max(...ends), drop: ends[0] - ends.at(-1), steepest: max(...slope) }
}
export function runBook(places, H, gondola = []) {
  const run = (p, kind) => {
    const points = p.points.map(([x, z]) => [x, max(0, H(x, z)), z])
    if (points.at(-1)[1] > points[0][1]) points.reverse()
    const next = points[min(4, points.length - 1)]
    return { name: p.name, kind, half: p.half ?? 16, yaw: atan2(next[0] - points[0][0], points[0][2] - next[2]), ...facts(points) }
  }
  const runs = [
    // The way out of the park is part of the park.
    ...places.pistes.filter((p) => p.name !== 'Park out').map((p) => run(p, p.colour)),
    { ...run({ name: 'Terrain Park', points: trail(0, 740), half: places.park.half }, 'park'), key: 'rails' },
    { ...run({ name: 'Pro Line', points: trail(740, parkEnd), half: 28 }, 'park'), key: 'pro' },
    run({ name: 'Park Link', points: trail(parkEnd, 2682), half: 14 }, 'park'),
    { ...run({ name: 'Cliff Jump', points: trail(2682, 3002), half: 16 }, 'park'), key: 'cliff' },
    ...places.powder.map((p) => run(p, 'powder')),
    ...glades.map((p) => ({ ...run(p, 'powder'), glade: true })),
  ]
  const line = (name, ends) => {
    const points = []
    for (let i = 0; i < ends.length - 1; i++) {
      const [a, b] = [ends[i], ends[i + 1]],
        n = Math.ceil(hypot(b[0] - a[0], b[1] - a[1]) / 40)
      for (let k = i ? 1 : 0; k <= n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n,
          z = a[1] + ((b[1] - a[1]) * k) / n
        points.push([x, max(0, H(x, z)) + 11, z])
      }
    }
    if (points[0][1] > points.at(-1)[1]) points.reverse()
    const { length } = facts(points)
    return { name, kind: 'lift', points, length, rise: points.at(-1)[1] - points[0][1], top: points.at(-1)[1] }
  }
  const lifts = [...places.lifts.map((ends, i) => line(LIFTS[i], ends)), ...(gondola.length ? [line(LIFTS[2], gondola)] : [])]
  // What he is on right now. A run wins over the powder beside it.
  function under(x, z) {
    let best = null,
      least = 1
    for (const r of runs) {
      const reach = r.glade ? r.half / 0.6 : r.kind === 'powder' ? 34 : r.half + 5
      for (let i = 0; i < r.points.length; i += 1) {
        const d = hypot(r.points[i][0] - x, r.points[i][2] - z) / reach + (r.kind === 'powder' ? 0.4 : 0)
        if (d < least) {
          least = d
          best = r
        }
      }
    }
    return best
  }
  const groomed = runs.filter((r) => r.kind !== 'powder' && r.kind !== 'park')
  return {
    runs,
    lifts,
    under,
    longest: groomed.reduce((a, b) => (b.length > a.length ? b : a)),
    steepest: runs.reduce((a, b) => (b.steepest > a.steepest ? b : a)),
    top: max(...runs.map((r) => r.top)),
    vertical: max(...runs.map((r) => r.top)) - min(...runs.map((r) => r.top - r.drop)),
  }
}
