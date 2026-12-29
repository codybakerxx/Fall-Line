import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

// Separate byte planes make the many small vertex and index deltas cheap
// to gzip. Each page starts over so edits don't affect unrelated hashes.
function detail(source, { v, nv, i, ni }) {
  const data = Buffer.alloc(10 * nv + 2 * ni)
  function shorts(start, stride, count, to) {
    let previous = 0
    for (let j = 0; j < count; j++) {
      const value = source.readUInt16LE(start + j * stride)
      data[to + j] = value - previous
      data[to + count + j] = (value - previous) >> 8
      previous = value
    }
  }
  for (let k = 0; k < 3; k++) shorts(v + k * 2, 12, nv, k * 2 * nv)
  for (let k = 0; k < 4; k++)
    for (let j = 0; j < nv; j++) data[(6 + k) * nv + j] = source[v + j * 12 + 8 + k]
  shorts(i, 2, ni, 10 * nv)
  return gzipSync(data, { level: 9 })
}

// Repack only Vite's copy. The authoring files retain the signed distances,
// which play only compares to 4. Keep the hull, two silhouette levels and
// the small boulders scattered throughout the mountain in the first load.
export async function writeRockPages(dir) {
  const world = join(dir, 'world'),
    bin = join(world, 'stone.bin'),
    json = join(world, 'stone.json'),
    table = JSON.parse(await readFile(json, 'utf8'))
  if (table.shapes.some(s => s.lods[0].page)) return
  const source = gunzipSync(await readFile(bin)),
    parts = []
  let size = 0
  const append = (data) => {
    const offset = size
    parts.push(data)
    size += data.length
    // The next position/index stream must be short-aligned.
    if (size & 1) {
      parts.push(Buffer.alloc(1))
      size++
    }
    return offset
  }
  for (const shape of table.shapes) {
    for (const l of shape.lods) {
      const vertices = source.subarray(l.v, l.v + l.nv * 12),
        indices = source.subarray(l.i, l.i + l.ni * 2)
      if (l === shape.lods[0] && shape.lods.length >= 3 && vertices.length + indices.length >= 65536) {
        const data = detail(source, l)
        l.page = 'rock-' + createHash('sha256').update(data).digest('hex').slice(0, 16) + '.bin'
        delete l.v
        delete l.i
        await writeFile(join(world, l.page), data)
      } else {
        l.v = append(vertices)
        l.i = append(indices)
      }
    }
    const v = shape.volume
    if (v) {
      const count = v.size[0] * v.size[1] * v.size[2],
        field = new Int8Array(source.buffer, source.byteOffset + v.at, count),
        bits = Buffer.alloc(Math.ceil(count / 8))
      for (let i = 0; i < count; i++) if (field[i] < 4) bits[i >>> 3] |= 1 << (i & 7)
      v.at = append(bits)
      v.packed = true
    }
  }
  await writeFile(bin, gzipSync(Buffer.concat(parts, size), { level: 9 }))
  await writeFile(json, JSON.stringify(table))
}
