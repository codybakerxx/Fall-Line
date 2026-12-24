// Lays the wings out flat for print.py: where each part of the three panels
// is, in metres, with the suit spread for flight. Also the heights of the
// mountain, whose contour lines are the pattern.
import { readFile, writeFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createPilot } from '../../src/pilot.js'
import { world } from '../../test/mountain.js'

GLTFLoader.prototype.loadAsync = async function (url) {
  const b = await readFile(new URL('../../public/' + url.slice(2), import.meta.url))
  return this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
}
const pilot = await createPilot(2)
pilot.update({ flight: 1, spread: 1, airspeed: 44 })
const panels = pilot.joints.Pelvis.children
  .filter((m) => m.name.endsWith('wing'))
  .map((m) => {
    const { position: p, uv } = m.geometry.attributes,
      half = p.count / 2
    let cols = 0
    while (uv.getY(cols + 1) === 0) cols++
    const grid = []
    for (let i = 0; i < half; i++) grid.push([+p.getX(i).toFixed(5), +p.getY(i).toFixed(5)])
    return { cols, rows: half / (cols + 1) - 1, grid }
  })
const n = 1200,
  area = { x0: -3600, z0: 500, x1: 3600, z1: -5300 }
const h = new Float32Array(n * n)
for (let j = 0; j < n; j++)
  for (let i = 0; i < n; i++)
    h[j * n + i] = world.height(area.x0 + ((area.x1 - area.x0) * i) / (n - 1), area.z0 + ((area.z1 - area.z0) * j) / (n - 1))
await writeFile(process.argv[2] + '/panels.json', JSON.stringify({ panels, n, area }))
await writeFile(process.argv[2] + '/heights.bin', Buffer.from(h.buffer))
