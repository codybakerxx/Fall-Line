import * as T from 'three'
import { horizonRing } from './sky.js'
import { CELLS, gunzip } from './world.js'

const at = (name) => './world/' + name
export async function read(name) {
  const r = await fetch(at(name))
  if (!r.ok) throw Error('Missing ' + name)
  return r.arrayBuffer()
}
const loader = new T.TextureLoader()
async function picture(name, { color = false, repeat = false, anisotropy = 1 } = {}) {
  const t = await loader.loadAsync(at(name))
  t.flipY = false
  if (color) t.colorSpace = T.SRGBColorSpace
  t.wrapS = t.wrapT = repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping
  t.anisotropy = anisotropy
  t.needsUpdate = true
  return t
}
// A strip of square layers becomes a texture array, so tiles never bleed.
async function stack(name, anisotropy) {
  const { image } = await loader.loadAsync(at(name))
  const n = image.width,
    layers = Math.round(image.height / n),
    data = new Uint8Array(n * n * layers * 4)
  const c = document.createElement('canvas')
  c.width = c.height = n
  const g = c.getContext('2d', { willReadFrequently: true })
  for (let i = 0; i < layers; i++) {
    g.drawImage(image, 0, i * n, n, n, 0, 0, n, n)
    data.set(g.getImageData(0, 0, n, n).data, i * n * n * 4)
  }
  const t = new T.DataArrayTexture(data, n, n, layers)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.anisotropy = anisotropy
  t.generateMipmaps = t.needsUpdate = true
  return t
}
// Grey pictures stacked in one file become the channels of one texture.
async function channels(name, anisotropy) {
  const { image } = await loader.loadAsync(at(name)),
    n = image.width,
    layers = Math.round(image.height / n),
    data = new Uint8Array(n * n * 4).fill(255)
  const c = document.createElement('canvas')
  c.width = n
  c.height = 256
  const g = c.getContext('2d', { willReadFrequently: true })
  for (let i = 0; i < layers; i++)
    for (let y = 0; y < n; y += 256) {
      g.drawImage(image, 0, i * n + y, n, 256, 0, 0, n, 256)
      const px = g.getImageData(0, 0, n, 256).data
      for (let k = 0, o = y * n * 4 + i; k < px.length; k += 4) data[o + k] = px[k]
    }
  const t = new T.DataTexture(data, n, n)
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.anisotropy = anisotropy
  t.generateMipmaps = t.needsUpdate = true
  return t
}
// Offsets to the nearest path in red, green and blue. In alpha, eighths of a
// metre from the middle of the nearest ski run.
async function waysAndRuns() {
  const [{ image }, combed] = await Promise.all([loader.loadAsync(at('ways.webp')), read('runs.bin').then(gunzip)])
  const c = document.createElement('canvas'),
    n = (c.width = c.height = image.width)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(image, 0, 0)
  const data = new Uint8Array(g.getImageData(0, 0, n, n).data.buffer)
  for (let k = 3; k < data.length; k += 4) data[k] = 255
  // The box is written down in tools/mountain/layout.py as well.
  const [x, z, w, h] = [284, 508, 152, 1044]
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[((z + j) * CELLS + x + i) * 4 + 3] = combed[j * w + i]
  const t = new T.DataTexture(data, n, n)
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = t.needsUpdate = true
  return t
}
export async function loadMaps(quality) {
  const fine = quality > 1,
    a = [2, 4, 8, 16][quality]
  const [ground, farGround, cover, light, farLight, ways, sky, detail, relief, trees, treesAlpha, treesNormal, boughs, boughsAlpha] = await Promise.all([
    picture(fine ? 'ground.webp' : 'ground-low.webp', { color: true, anisotropy: a }),
    picture('far-ground.webp', { color: true, anisotropy: a }),
    channels('cover.webp', a),
    channels('light.webp', a),
    channels('far-light.webp', a),
    waysAndRuns(),
    picture(fine ? 'sky.webp' : 'sky-low.webp'),
    stack(quality ? 'detail.webp' : 'detail-low.webp', a),
    stack(quality ? 'relief.webp' : 'relief-low.webp', Math.max(2, a / 2)),
    picture(fine ? 'trees.webp' : 'trees-low.webp', { color: true }),
    picture(fine ? 'trees-a.webp' : 'trees-a-low.webp'),
    picture('trees-n.webp'),
    picture(fine ? 'boughs.webp' : 'boughs-low.webp', { color: true, anisotropy: a }),
    picture(fine ? 'boughs-a.webp' : 'boughs-a-low.webp', { anisotropy: a }),
  ])
  sky.wrapS = T.RepeatWrapping
  return { ground, farGround, cover, light, farLight, ways, sky, detail, relief, trees, treesAlpha, treesNormal, boughs, boughsAlpha, horizon: horizonRing(sky.image) }
}
// One channel of a map at a point on the ground, for things decided on the CPU.
export function lightProbe({ image: { data, width: n } }, channel = 0) {
  return (u, v) => {
    const i = Math.max(0, Math.min(n - 1, Math.floor(u * n))),
      j = Math.max(0, Math.min(n - 1, Math.floor(v * n)))
    return data[4 * (j * n + i) + channel] / 255
  }
}
