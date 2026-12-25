import * as T from 'three'
import { horizonRing } from './sky.js'
import { CELLS, ROWS, gunzip } from './world.js'
import { putAway } from './thrift.js'

const at = (name) => './world/' + name
export async function read(name) {
  const r = await fetch(at(name))
  if (!r.ok) throw Error('Missing ' + name)
  return r.arrayBuffer()
}
const loader = new T.TextureLoader()
async function picture(name, { color = false, repeat = false, anisotropy = 1, one = false } = {}) {
  const t = await loader.loadAsync(at(name))
  t.flipY = false
  if (color) t.colorSpace = T.SRGBColorSpace
  // Only its red channel counts.
  if (one) t.format = T.RedFormat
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
  putAway(image)
  putAway(c)
  const t = new T.DataArrayTexture(data, n, n, layers)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.anisotropy = anisotropy
  t.generateMipmaps = t.needsUpdate = true
  return t
}
// Grey pictures stacked in one file become the channels of one texture. The
// detailed map comes in two files, north and south, `rows` high together,
// because a phone may not unpack a picture that has it all.
async function channels(names, anisotropy, layers, rows) {
  const c = document.createElement('canvas'),
    g = c.getContext('2d', { willReadFrequently: true })
  let data,
    n,
    from = 0
  for (const name of names) {
    const { image } = await loader.loadAsync(at(name)),
      tall = image.height / layers
    n = image.width
    data ??= new Uint8Array(n * rows * 4).fill(255)
    c.width = n
    c.height = 256
    for (let i = 0; i < layers; i++)
      for (let y = 0; y < tall; y += 256) {
        g.drawImage(image, 0, i * tall + y, n, 256, 0, 0, n, 256)
        const px = g.getImageData(0, 0, n, 256).data
        for (let k = 0, o = (from + y) * n * 4 + i; k < px.length; k += 4) data[o + k] = px[k]
      }
    from += tall
    putAway(image)
  }
  putAway(c)
  const t = new T.DataTexture(data, n, rows)
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.anisotropy = anisotropy
  t.generateMipmaps = t.needsUpdate = true
  return t
}
// Offsets to the nearest path in red, green and blue. In alpha, fifths of a
// metre from the middle of the nearest ski run.
async function waysAndRuns() {
  const [{ image }, combed] = await Promise.all([loader.loadAsync(at('ways.webp')), read('runs.bin').then(gunzip)])
  const c = document.createElement('canvas'),
    n = (c.width = image.width),
    rows = (c.height = image.height)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(image, 0, 0)
  const data = new Uint8Array(g.getImageData(0, 0, n, rows).data.buffer)
  putAway(image)
  putAway(c)
  for (let k = 3; k < data.length; k += 4) data[k] = 255
  // The box is written down in tools/mountain/layout.py as well.
  const [x, z, w, h] = [284, 508, 152, 1044]
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[((z + j) * CELLS + x + i) * 4 + 3] = combed[j * w + i]
  const t = new T.DataTexture(data, n, rows)
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = t.needsUpdate = true
  return t
}
// `give` takes each picture as soon as it is ready and may keep nothing of it.
export async function loadMaps(quality, give = (t) => t) {
  const fine = quality > 1,
    a = [2, 4, 8, 16][quality]
  const [ground, farGround, cover, light, farLight, ways, sky, detail, relief, trees, treesAlpha, treesNormal, boughs, boughsAlpha] = await Promise.all([
    picture(fine ? 'ground.webp' : 'ground-low.webp', { color: true, anisotropy: a }).then(give),
    picture('far-ground.webp', { color: true, anisotropy: a }).then(give),
    channels(['cover.webp', 'cover-south.webp'], a, 4, ROWS).then(probed(3)).then(give),
    channels(['light.webp', 'light-south.webp'], a, 4, ROWS).then(probed(0)).then(give),
    channels(['far-light.webp'], a, 3, CELLS).then(give),
    waysAndRuns().then(give),
    picture(fine ? 'sky.webp' : 'sky-low.webp'),
    stack(quality ? 'detail.webp' : 'detail-low.webp', a).then(give),
    stack(quality ? 'relief.webp' : 'relief-low.webp', Math.max(2, a / 2)).then(give),
    picture(fine ? 'trees.webp' : 'trees-low.webp', { color: true }).then(give),
    picture(fine ? 'trees-a.webp' : 'trees-a-low.webp', { one: true }).then(give),
    picture('trees-n.webp').then(give),
    picture(fine ? 'boughs.webp' : 'boughs-low.webp', { color: true, anisotropy: a }).then(give),
    picture(fine ? 'boughs-a.webp' : 'boughs-a-low.webp', { anisotropy: a, one: true }).then(give),
  ])
  sky.wrapS = T.RepeatWrapping
  const horizon = horizonRing(sky.image)
  give(sky)
  return { ground, farGround, cover, light, farLight, ways, sky, detail, relief, trees, treesAlpha, treesNormal, boughs, boughsAlpha, horizon, give }
}
// One channel of a map at a point on the ground, for things decided on the CPU.
const probed = (channel) => (t) => {
  t.probe = lightProbe(t, channel)
  return t
}
function lightProbe({ image: { data, width: n, height: rows } }, channel) {
  const one = new Uint8Array(n * rows)
  for (let i = 0; i < one.length; i++) one[i] = data[4 * i + channel]
  return (u, v) => {
    const i = Math.max(0, Math.min(n - 1, Math.floor(u * n))),
      j = Math.max(0, Math.min(rows - 1, Math.floor(v * rows)))
    return one[j * n + i] / 255
  }
}
