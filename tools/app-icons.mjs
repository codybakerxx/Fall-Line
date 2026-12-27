// Draw the same artwork at iPhone and Android sizes without native build
// dependencies. The SVG consists of a vertical gradient and flat polygons.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

function chunk(name, data) {
  const bytes = Buffer.alloc(12 + data.length)
  bytes.writeUInt32BE(data.length)
  bytes.write(name, 4)
  data.copy(bytes, 8)
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4)
  return bytes
}

const rgb = hex => hex.match(/../g).map(v => parseInt(v, 16))

function png(n, top, bottom, shapes) {
  // Sweep four subpixel rows at a time to smooth even the smallest mark.
  const samples = 4, scale = samples * n / 64
  const line = Buffer.alloc(n * samples * 3)
  const raw = Buffer.alloc(n * (1 + n * 3))
  const sums = new Uint16Array(n * 3)
  for (let y = 0; y < n; y++) {
    sums.fill(0)
    const sky = Buffer.from(top.map((v, c) => Math.round(v + (bottom[c] - v) * (y + .5) / n)))
    for (let s = 0; s < samples; s++) {
      line.fill(sky)
      const row = (y * samples + s + .5) / scale
      for (const { color, points } of shapes) {
        const edges = []
        let [a, b] = points.at(-1)
        for (const [x, z] of points) {
          if ((b > row) !== (z > row)) edges.push(Math.round((a + (x - a) * (row - b) / (z - b)) * scale))
          a = x
          b = z
        }
        edges.sort((a, b) => a - b)
        for (let i = 0; i < edges.length; i += 2) line.fill(color, edges[i] * 3, edges[i + 1] * 3)
      }
      for (let i = 0; i < line.length; i += 3) {
        const j = Math.floor(i / (3 * samples)) * 3
        for (let c = 0; c < 3; c++) sums[j + c] += line[i + c]
      }
    }
    const start = y * (1 + n * 3) + 1
    for (let i = 0; i < sums.length; i++) raw[start + i] = Math.round(sums[i] / (samples * samples))
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(n)
  header.writeUInt32BE(n, 4)
  header[8] = 8
  header[9] = 2 // RGB, fully opaque so the OS can apply its own mask.
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
}

export async function writeIcons(outDir) {
  const svg = await readFile(new URL('../public/app-icon.svg', import.meta.url), 'utf8')
  const [top, bottom] = Array.from(svg.matchAll(/stop-color="#(\w+)"/g), m => rgb(m[1]))
  const shapes = Array.from(svg.matchAll(/<polygon fill="#(\w+)" points="([^"]+)"/g), m => ({
    color: Buffer.from(rgb(m[1])),
    points: m[2].trim().split(/\s+/).map(p => p.split(',').map(Number)),
  }))
  if (!top || !bottom || !shapes.length) throw Error('Missing app icon artwork')
  for (const n of [180, 192, 512]) await writeFile(join(outDir, 'icon-' + n + '.png'), png(n, top, bottom, shapes))
}
