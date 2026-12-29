// Keep collision fields and a complete ice surface in the first load. Each
// optional file is a 3 x 3 group of the existing 160 m authoring tiles.
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

function page() {
  return { tiles: [], chunks: [], offset: 0 }
}

// Split the original 16-byte records into the three arrays WebGL consumes.
// Keep all signed normal and unsigned light bytes, with no requantization.
function append(target, raw, [level, tile, v, nv, i, ni, ...bounds]) {
  const index = 13 * nv + nv % 2
  const data = Buffer.alloc(index + ni * 2)
  for (let j = 0; j < nv; j++) {
    const at = v + 16 * j
    raw.copy(data, 6 * j, at, at + 6)
    raw.copy(data, 6 * nv + 3 * j, at + 8, at + 11)
    raw.copy(data, 9 * nv + 4 * j, at + 12, at + 16)
  }
  // Unsigned deltas wrap at 16 bits. Each tile starts over so changes to
  // one region cannot shift the data of a neighbouring page.
  let prev = 0
  for (let j = 0; j < ni; j++) {
    const next = raw.readUInt16LE(i + j * 2)
    data.writeUInt16LE((next - prev) & 65535, index + j * 2)
    prev = next
  }
  target.tiles.push([level, tile, target.offset, nv, target.offset + index, ni, ...bounds])
  target.chunks.push(data)
  target.offset += data.length
}

const compress = ({ chunks }) => gzipSync(Buffer.concat(chunks), { level: 9 })

// A bit per 32 samples followed by just the occupied runs, in order.
// Preserve centimetre deltas in separate byte planes for gzip.
function field(samples) {
  const mask = Buffer.alloc(Math.ceil(samples.length / 256))
  let count = 0
  for (let i = 0; i < samples.length; i++) {
    if (!samples[i]) continue
    mask[i >>> 8] |= 1 << ((i >>> 5) & 7)
    count += 32
    i |= 31
  }
  const data = Buffer.alloc(count * samples.BYTES_PER_ELEMENT)
  let at = 0, prev = 0
  for (let i = 0; i < samples.length; i += 32) {
    if (!(mask[i >>> 8] & (1 << ((i >>> 5) & 7)))) continue
    if (samples.BYTES_PER_ELEMENT === 1) {
      data.set(samples.subarray(i, i + 32), at)
      at += 32
      continue
    }
    for (let k = 0; k < 32; k++) {
      const next = samples[i + k]
      const delta = (next - prev) << 16 >> 16
      const encoded = (delta << 1) ^ (delta >> 31)
      data[at] = encoded
      data[count + at++] = encoded >>> 8
      prev = next
    }
  }
  return { count, bytes: Buffer.concat([mask, data]) }
}

function appendMaps(core, table, raw) {
  const { dig, roof, gap, glow } = table.maps
  const size = gap - roof, depth = new Uint16Array(size)
  // The original survey starts a new delta chain at every 1120 m row.
  if (roof - dig !== 2 * size || size % 1120) throw new Error('Unexpected ice survey dimensions')
  let cm = 0
  for (let i = 0; i < size; i++) {
    if (i % 1120 === 0) cm = 0
    const e = raw[dig + i] | (raw[dig + size + i] << 8)
    cm += (e >>> 1) ^ -(e & 1)
    depth[i] = cm
  }
  table.runs = {}
  function add(key, samples) {
    const packed = field(samples)
    table.maps[key] = core.offset
    table.runs[key] = packed.count
    core.chunks.push(packed.bytes)
    core.offset += packed.bytes.length
  }
  add('dig', depth)
  add('roof', raw.subarray(roof, gap))
  // The openings texture covers the entire sheet.
  table.maps.gap = core.offset
  core.chunks.push(raw.subarray(gap, glow))
  core.offset += glow - gap
  add('glow', raw.subarray(glow, glow + size / 4))
}

export async function writeIcePages(dir) {
  const root = join(dir, 'world')
  const table = JSON.parse(await readFile(join(root, 'ice.json'), 'utf8'))
  if (table.pages) return
  const raw = gunzipSync(await readFile(join(root, 'ice.bin')))
  const core = page(), regions = new Map()
  // A fine tile without a lower detail copy is its own permanent fallback.
  const fallback = new Set(table.tiles.filter(([level]) => level > 0).map(([, id]) => id))
  for (const row of table.tiles) {
    const [level, id] = row
    if (level || !fallback.has(id)) {
      append(core, raw, row)
      continue
    }
    const key = Math.floor(id / 300) + '-' + Math.floor((id % 100) / 3)
    if (!regions.has(key)) regions.set(key, page())
    append(regions.get(key), raw, row)
  }
  appendMaps(core, table, raw)
  table.tiles = core.tiles
  table.pages = []
  for (const [key, region] of regions) {
    const data = compress(region)
    const rev = createHash('sha256').update(data).digest('hex').slice(0, 16)
    const file = 'ice-fine-' + key + '-' + rev + '.bin'
    await writeFile(join(root, file), data)
    table.pages.push({ file, tiles: region.tiles })
  }
  await writeFile(join(root, 'ice.bin'), compress(core))
  await writeFile(join(root, 'ice.json'), JSON.stringify(table))
}
