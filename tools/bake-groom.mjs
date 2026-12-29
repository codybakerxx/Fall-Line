import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { GROOM, groomRuns } from '../src/groom.js'
import { CELLS, ROWS } from '../src/world.js'

// ways.webp is opaque. The grader leaves untouched machine marks at 255.
export function bakeGroom(places) {
  const { width } = GROOM
  const ways = new Uint8Array(CELLS * ROWS * 4).fill(255)
  groomRuns(places, ways)
  const planes = new Uint8Array(3 * width * ROWS)
  for (let band = 0, k = 0; band < 3; band++)
    for (let j = 0; j < ROWS; j++) {
      let p = (j * CELLS + band * width) * 4 + 3
      for (let i = 0; i < width; i++, p += 4)
        planes[k++] = ways[p] - (j ? ways[p - 4 * CELLS] : 0)
    }
  return gzipSync(planes)
}

export async function writeGroom(dir) {
  const layout = JSON.parse(await readFile(join(dir, 'world/places.json'), 'utf8'))
  await writeFile(join(dir, 'world/groom.bin'), bakeGroom(layout))
}
