import * as T from 'three'
import { rng } from './world.js'

// Generate seamless microstructure in UV space. AO, perceptual roughness and
// metal response share one packed texture and one set of mipmaps.
export function swatch(kind, size = 256) {
  const { sin, cos, PI, min, max } = Math
  const random = rng(451)
  const height = new Float32Array(size * size)
  const color = new Uint8Array(height.length * 4),
    arm = new Uint8Array(color.length),
    normal = new Uint8Array(color.length)
  const fabric = kind === 'textile',
    shell = kind === 'shell',
    paint = kind === 'enamel'
  const at = (x, y) => height[((x + size) % size) + ((y + size) % size) * size]
  for (let i = 0; i < height.length; i++) {
    const x = i % size,
      y = (i - x) / size,
      u = (x / size) * PI * 2,
      v = (y / size) * PI * 2
    const grit = random() - 0.5
    const group = sin(3 * u + 2 * cos(4 * v)) * cos(7 * v + sin(u * 3))
    const thread = cos(u * 64) * cos(v * 64)
    const scar = Math.pow(max(0, sin(8 * u + v + 2 * cos(2 * v))), 80) * max(0, cos(5 * v + 4 * u))
    const nick = Math.max(0, grit + 0.1) * scar
    const rib = x % (size / 16) < 2 || y % (size / 16) < 2
    const wrinkle = cos(5 * u + 20 * v + 3 * sin(2 * u + v)) * group
    const h = (height[i] = fabric
      ? 0.23 * thread + 0.17 * grit + (rib ? 0.16 : 0) + wrinkle * 0.63
      : shell
        ? 0.025 * grit - 0.06 * nick
        : 0.12 * grit + 0.04 * group - 0.7 * nick + 0.07 * sin(13 * u + 6 * v))
    const shade = min(255, max(50, (shell ? 254 : fabric ? 239 : 242) + 24 * h + 8 * grit))
    const rough = min(
      255,
      (shell ? 240 : 231) + grit * 29 + (fabric ? 21 * thread : 17 * group) - nick * 70,
    )
    const metal = paint ? min(255, 24 + 380 * nick) : shell ? 233 : fabric ? 12 : 1
    color.set([shade, shade, shade, 255], i * 4)
    arm.set([min(255, 247 + min(h, 0) * 63), rough, metal, 255], i * 4)
  }
  for (let i = 0; i < height.length; i++) {
    const x = i % size,
      y = (i - x) / size
    const a = at(x - 1, y) - at(x + 1, y),
      b = at(x, y - 1) - at(x, y + 1),
      scale = 127 / Math.hypot(a, b, 1)
    normal.set([128 + a * scale, 128 + b * scale, 128 + scale, 255], i * 4)
  }
  function tile(data) {
    const t = new T.DataTexture(data, size, size)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.minFilter = T.LinearMipmapLinearFilter
    t.magFilter = T.LinearFilter
    t.generateMipmaps = t.needsUpdate = true
    if (data === color) t.colorSpace = T.SRGBColorSpace
    return t
  }
  return { map: tile(color), normalMap: tile(normal), arm: tile(arm) }
}
