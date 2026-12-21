// Gravel in a two metre square. Opposite edges share the same stones.
// Derive the packed tangent normal (RG), occlusion (B) and mineral value (A)
// from the same relief so shaded seams stay aligned at every mip level.
import { rng, clamp } from './world.js'

export function talus(width) {
  const random = rng(7654),
    mask = width - 1
  const area = width * width,
    h = new Float32Array(area)
  const data = new Uint8Array(area * 4)
  function chip(cx, cy, radius) {
    const theta = random() * 6.283185
    const a = Math.sin(theta),
      b = Math.cos(theta)
    const ratio = 1.05 + random() * 1.23,
      summit = 0.29 + random() * 0.42
    const mineral = 0.21 + random() * 0.56
    const bevel = random() * 0.35 - 0.17
    const tilt = random() * 0.55 - 0.28
    for (let z = Math.floor(cy - radius); z <= cy + radius; z++) {
      for (let x = Math.floor(cx - radius); x <= cx + radius; x++) {
        const dx = x - cx,
          dz = z - cy
        const u = (dx * a + dz * b) / radius
        const v = ((dx * b - dz * a) * ratio) / radius
        const edge =
          1 - Math.max(Math.abs(u), Math.abs(v), Math.abs(u + v) * 0.76, Math.abs(v - u) * 0.69)
        if (edge <= 0) continue
        const height = Math.min(summit + u * bevel + v * tilt, 1.44 * edge) * radius
        const i = (z & mask) * width + (x & mask)
        if (height > h[i]) {
          h[i] = height
          data[i * 4 + 3] = clamp(mineral + 0.09 * u) * 255
        }
      }
    }
  }
  for (const [count, size] of [
    [76, 0.023],
    [640, 0.009],
    [4800, 0.004],
  ]) {
    for (let i = 0; i < count; i++) {
      chip(random() * width, random() * width, width * size * (0.32 + random()))
    }
  }
  for (let i = 0; i < area; i++) {
    h[i] += (random() - 0.5) * 0.41
    data[4 * i + 3] = clamp((data[4 * i + 3] || 119) + (random() - 0.5) * 62, 0, 255)
  }
  for (let i = 0; i < area; i++) {
    const a = h[(i - width) & (area - 1)],
      b = h[(i + width) & (area - 1)]
    const c = h[(i & ~mask) | ((i - 1) & mask)],
      d = h[(i & ~mask) | ((i + 1) & mask)]
    const u = (c - d) * 0.5,
      v = (a - b) * 0.5
    const norm = 127 / Math.sqrt(1 + u * u + v * v)
    data[i * 4] = 128 + norm * u
    data[i * 4 + 1] = 128 + norm * v
    data[i * 4 + 2] = 255 * clamp(0.98 + 0.29 * (h[i] * 4 - a - b - c - d), 0.27, 1)
  }
  return data
}

// Use all edge vertices even at half resolution, so neighbouring tiles can
// change LOD independently without T-junctions or holes. Keep the two original
// triangles at every shoreline where terrain and the surface of the water meet.
export function landIndices(width, depth, positions) {
  const full = [],
    coarse = []
  for (let j = 0; j < depth - 1; j++)
    for (let i = 0; i < width - 1; i++) {
      const a = i + j * width
      full.push(a, a + width, a + 1, a + 1, a + width, a + width + 1)
    }
  // Mixed wet/dry tiles retain the exact collision mesh at any distance.
  if (!(width % 2) || !(depth % 2) || positions.some((v, i) => i % 3 === 1 && v <= 0))
    return { index: new Uint16Array(full), count: full.length }
  for (let j = 0; j < depth - 1; j += 2)
    for (let i = 0; i < width - 1; i += 2) {
      const a = i + j * width,
        b = a + 2,
        c = a + 2 * width,
        d = c + 2
      if (i === 0 || j === 0 || i + 2 === width - 1 || j + 2 === depth - 1) {
        // A centre fan matches the neighbouring coarser edge.
        const r = a + width + 1
        if (!i) coarse.push(a, a + width, r, a + width, c, r)
        else coarse.push(a, c, r)
        if (j + 2 === depth - 1) coarse.push(c, c + 1, r, c + 1, d, r)
        else coarse.push(c, d, r)
        if (i + 2 === width - 1) coarse.push(d, b + width, r, b + width, b, r)
        else coarse.push(d, b, r)
        if (!j) coarse.push(b, a + 1, r, a + 1, a, r)
        else coarse.push(b, a, r)
      } else coarse.push(a, c, b, b, c, d)
    }
  return { index: new Uint16Array(full.concat(coarse)), count: full.length }
}
