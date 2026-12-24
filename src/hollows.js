import { clamp } from './world.js'

// The inside of the glacier, made by tools/mountain/ice.py. For every metre of
// the ice sheet: how deep the floor of the hollow lies under the snow, how
// high it is, and how much daylight gets in. The survey itself knows only the
// surface of the snow.
export const ICE = { x: -4420, z: -3300, nx: 1120, nz: 3720 }
const OPEN = 255

export function readHollows(bytes, table) {
  const { nx, nz } = ICE,
    size = nx * nz,
    { dig: at, roof: over, gap, glow } = table.maps
  const dig = new Uint16Array(size), // centimetres
    roof = bytes.subarray(over, over + size), // quarter metres, or OPEN
    light = bytes.subarray(glow, glow + size / 4)
  for (let j = 0, k = 0; j < nz; j++)
    for (let i = 0, v = 0; i < nx; i++, k++) {
      const e = bytes[at + k] | (bytes[at + size + k] << 8)
      dig[k] = v += (e >>> 1) ^ -(e & 1)
    }
  const cell = (x, z) => {
    const i = Math.floor(x - ICE.x),
      j = Math.floor(z - ICE.z)
    return i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 ? -1 : j * nx + i
  }
  // Between four samples, but never halfway into a wall.
  function depth(x, z) {
    const k = cell(x, z)
    if (k < 0 || !dig[k]) return 0
    const u = x - ICE.x - 0.5,
      v = z - ICE.z - 0.5,
      i = Math.floor(u),
      j = Math.floor(v),
      a = j * nx + i,
      s = u - i,
      t = v - j,
      own = dig[k]
    let d = 0
    for (const [n, w] of [[a, (1 - s) * (1 - t)], [a + 1, s * (1 - t)], [a + nx, (1 - s) * t], [a + nx + 1, s * t]]) d += w * (Math.abs(dig[n] - own) < 260 ? dig[n] : own)
    return d / 100
  }
  const roofed = (x, z) => {
    const k = cell(x, z)
    return k >= 0 && dig[k] > 0 && roof[k] < OPEN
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
    openings: bytes.subarray(gap, gap + size),
    depth,
    roofed,
    // Height of the hollow over its floor, Infinity where it is open.
    room(x, z) {
      const k = cell(x, z)
      return k < 0 || !dig[k] ? 0 : roof[k] === OPEN ? Infinity : roof[k] / 4
    },
    // How much of the day reaches in here, 0 to 1.
    glow(x, z) {
      const i = clamp(Math.floor((x - ICE.x) / 2), 0, nx / 2 - 1),
        j = clamp(Math.floor((z - ICE.z) / 2), 0, nz / 2 - 1)
      return light[(j * nx) / 2 + i] / 255
    },
    // Is there anything hollow within a few steps?
    near(x, z) {
      for (const [a, b] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) {
        const k = cell(x + a, z + b)
        if (k >= 0 && dig[k]) return true
      }
      return false
    },
  }
}
