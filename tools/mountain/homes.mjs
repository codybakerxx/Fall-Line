// Moves houses that stood on ground too steep to walk up to. Each one goes to
// the nearest shelf that is clear of trees, rocks, roads and neighbours.
//   node tools/mountain/homes.mjs [--write]
import { writeFile } from 'node:fs/promises'
import { places, scenery, world } from '../../test/mountain.js'

const { hypot, cos, sin, PI } = Math
const LIMIT = 2.6 // metres of fall under one house
const { forest, stone, plan } = await scenery(2)
const lines = [...places.roads, places.stream, ...places.trails.map((t) => t.points)]
const drop = (x, z, yaw) => {
  let low = Infinity,
    high = -Infinity
  for (let a = -2; a <= 2; a++)
    for (let b = -2; b <= 2; b++) {
      const u = a * 2.5,
        v = b * 2.8,
        y = world.height(x + u * cos(yaw) + v * sin(yaw), z - u * sin(yaw) + v * cos(yaw))
      low = Math.min(low, y)
      high = Math.max(high, y)
    }
  return high - low
}
const free = (x, z, me) => {
  for (const b of places.buildings) if (b !== me && hypot(b[1] - x, b[2] - z) < 21) return false
  for (const t of plan.towers) if (hypot(t.x - x, t.z - z) < 16) return false
  for (const l of lines) for (const p of l) if (hypot(p[0] - x, p[1] - z) < 14) return false
  if (world.height(x, z) < 3) return false
  for (let a = -5; a <= 5; a++)
    for (let b = -5; b <= 5; b++) {
      const px = x + a * 2,
        pz = z + b * 2,
        y = world.height(px, pz)
      for (const h of [0.8, 3, 6]) if (forest.collide(px, y + h, pz) || stone.collide(px, y + h, pz)) return false
    }
  return true
}
let moved = 0
for (const b of places.buildings) {
  if (b[0] !== 'house' || drop(b[1], b[2], b[3]) <= LIMIT) continue
  let best = null
  for (let r = 4; r < 260 && !best; r += 4)
    for (let k = 0; k < r; k++) {
      const a = (k / r) * 2 * PI,
        x = b[1] + r * cos(a),
        z = b[2] + r * sin(a)
      for (const turn of [0, 0.4, -0.4]) {
        const d = drop(x, z, b[3] + turn)
        if (d < LIMIT && (!best || d < best.d) && free(x, z, b)) best = { x, z, yaw: b[3] + turn, d, r }
      }
    }
  if (!best) {
    console.log('no place for', b.slice(1, 3))
    continue
  }
  b[1] = +best.x.toFixed(2)
  b[2] = +best.z.toFixed(2)
  b[3] = +best.yaw.toFixed(3)
  moved++
  console.log('moved', best.r, 'm, falls', best.d.toFixed(1), 'm')
}
console.log(moved, 'houses moved')
if (process.argv.includes('--write')) await writeFile(new URL('../../public/world/places.json', import.meta.url), JSON.stringify(places))
