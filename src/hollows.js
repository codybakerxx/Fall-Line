import { clamp } from './world.js'

// The inside of the glacier, made by tools/mountain/ice.py. For every metre of
// the ice sheet: how deep the floor of the hollow lies under the snow, how
// high it is, and how much daylight gets in. The survey itself knows only the
// surface of the snow.
export const ICE = { x: -4420, z: -3300, nx: 1120, nz: 3720 }
const OPEN = 255

// Most of the sheet has no hollow. Store only runs of 32 samples with
// something in them. Every empty run points at the same block of zeros.
// A lookup still takes two array reads, even across a tile or row edge.
function sparse(samples) {
  const offsets = new Uint32Array(Math.ceil(samples.length / 32))
  let length = 32
  for (let i = 0; i < samples.length; i++) {
    if (!samples[i]) continue
    offsets[i >>> 5] = length
    length += 32
    i |= 31
  }
  const packed = samples.BYTES_PER_ELEMENT === 2 ? new Uint16Array(length) : new Uint8Array(length)
  for (let i = 0; i < offsets.length; i++) {
    if (offsets[i]) packed.set(samples.subarray(i * 32, i * 32 + 32), offsets[i])
  }
  return i => packed[offsets[i >>> 5] + (i & 31)]
}

// Decode only the occupied 32 m runs. The first pass counts storage, the
// second fills it directly. Neither pass allocates a full 8 MB height map.
function depths(bytes, at, nx, size) {
  const offsets = new Uint32Array(size >>> 5)
  let length = 32
  for (let k = 0; k < size; k += nx) {
    let v = 0
    for (let i = k; i < k + nx; i++) {
      const e = bytes[at + i] | (bytes[at + size + i] << 8)
      v += (e >>> 1) ^ -(e & 1)
      if (v && !offsets[i >>> 5]) {
        offsets[i >>> 5] = length
        length += 32
      }
    }
  }
  const packed = new Uint16Array(length)
  for (let k = 0; k < size; k += nx) {
    let v = 0
    for (let i = k; i < k + nx; i++) {
      const e = bytes[at + i] | (bytes[at + size + i] << 8)
      v += (e >>> 1) ^ -(e & 1)
      if (v) packed[offsets[i >>> 5] + (i & 31)] = v
    }
  }
  return i => packed[offsets[i >>> 5] + (i & 31)]
}

// Production assets carry the run masks and only occupied samples.
// Keep the first 32 entries zero, as in the development survey above.
function runs(bytes, at, size, count, depth = false) {
  const offsets = new Uint32Array(Math.ceil(size / 32))
  let next = 32
  for (let i = 0; i < offsets.length; i++) {
    if (!(bytes[at + (i >>> 3)] & (1 << (i & 7)))) continue
    offsets[i] = next
    next += 32
  }
  if (next !== count + 32) throw new Error('Invalid ice survey mask')
  at += Math.ceil(size / 256)
  const packed = depth ? new Uint16Array(next) : new Uint8Array(next)
  if (depth) {
    let cm = 0
    for (let i = 0; i < count; i++) {
      const e = bytes[at + i] | (bytes[at + count + i] << 8)
      cm = (cm + ((e >>> 1) ^ -(e & 1))) & 65535
      packed[32 + i] = cm
    }
  } else packed.set(bytes.subarray(at, at + count), 32)
  return i => packed[offsets[i >>> 5] + (i & 31)]
}

export function readHollows(bytes, table) {
  const { nx, nz } = ICE,
    size = nx * nz,
    counts = table.runs,
    { dig: at, roof: over, gap, glow } = table.maps
  const dig = counts ? runs(bytes, at, size, counts.dig, true) : depths(bytes, at, nx, size),
    roof = counts ? runs(bytes, over, size, counts.roof) : sparse(bytes.subarray(over, over + size)), // quarter metres, or OPEN
    light = counts ? runs(bytes, glow, size / 4, counts.glow) : sparse(bytes.subarray(glow, glow + size / 4))
  const cell = (x, z) => {
    const i = Math.floor(x - ICE.x),
      j = Math.floor(z - ICE.z)
    return i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 ? -1 : j * nx + i
  }
  // Between four samples, but never halfway into a wall.
  function neighbor(n, own) {
    const value = dig(n)
    return Math.abs(value - own) < 260 ? value : own
  }
  function depth(x, z) {
    const k = cell(x, z)
    const own = k < 0 ? 0 : dig(k)
    if (!own) return 0
    const u = x - ICE.x - 0.5,
      v = z - ICE.z - 0.5,
      i = Math.floor(u),
      j = Math.floor(v),
      a = j * nx + i,
      s = u - i,
      t = v - j
    const d = (1 - s) * (1 - t) * neighbor(a, own) + s * (1 - t) * neighbor(a + 1, own)
      + (1 - s) * t * neighbor(a + nx, own) + s * t * neighbor(a + nx + 1, own)
    return d / 100
  }
  const roofed = (x, z) => {
    const k = cell(x, z)
    return k >= 0 && dig(k) > 0 && roof(k) < OPEN
  }
  // The glacier itself: its middle and half width at every fifty metres.
  function sheet(x, z) {
    if (x < ICE.x || x > ICE.x + nx || z < ICE.z || z > 1000) return false
    const c = table.sheet,
      t = clamp((c[0][0] - z) / 50, 0, c.length - 1.001),
      i = Math.floor(t),
      u = t - i
    return Math.abs(x - c[i][1] * (1 - u) - c[i + 1][1] * u) < c[i][2] * (1 - u) + c[i + 1][2] * u
  }
  return {
    sheet,
    openings: bytes.slice(gap, gap + size),
    depth,
    roofed,
    // Height of the hollow over its floor, Infinity where it is open.
    room(x, z) {
      const k = cell(x, z)
      if (k < 0 || !dig(k)) return 0
      const h = roof(k)
      return h === OPEN ? Infinity : h / 4
    },
    // How much of the day reaches in here, 0 to 1.
    glow(x, z) {
      const i = clamp(Math.floor((x - ICE.x) / 2), 0, nx / 2 - 1),
        j = clamp(Math.floor((z - ICE.z) / 2), 0, nz / 2 - 1)
      return light((j * nx) / 2 + i) / 255
    },
    // Is there anything hollow within a few steps?
    near(x, z) {
      for (const [a, b] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) {
        const k = cell(x + a, z + b)
        if (k >= 0 && dig(k)) return true
      }
      return false
    },
  }
}
