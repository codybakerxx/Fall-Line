import * as T from 'three'
import { horizonRing } from './sky.js'
import { CELLS, ROWS, gunzip } from './world.js'
import { unpackGroom } from './groom.js'
import { bedProbe } from './footing.js'
import { putAway } from './thrift.js'

const at = (name) => './world/' + name
async function request(name) {
  const r = await fetch(at(name))
  if (!r.ok) throw Error('Missing ' + name)
  return r
}
export async function read(name) {
  return (await request(name)).arrayBuffer()
}

// Reserve decoded pixels until the texture has reached the graphics card.
// A small image can fit around a large one even if another large one is next.
export function decodeQueue(capacity) {
  let busy = 0
  const waiting = []
  function pump() {
    while (waiting.length) {
      const next = waiting.findIndex(task => !busy || busy + task.pixels <= capacity)
      if (next < 0) break
      const [{ pixels, load, resolve, reject }] = waiting.splice(next, 1)
      busy += pixels
      Promise.resolve().then(load).then(resolve, reject).finally(() => {
        busy -= pixels
        pump()
      })
    }
  }
  return (pixels, load) => new Promise((resolve, reject) => {
    waiting.push({ pixels, load, resolve, reject })
    pump()
  })
}

function mapJobs(low, give) {
  // In units of 1024² pixels. A northern sheet alone decodes to 64 MiB.
  // Keep downloads concurrent, but never expand two of those sheets together.
  const schedule = decodeQueue(24)
  return async (pixels, names, build) => {
    const files = Array.isArray(names) ? names : [names]
    if (!low) return give(await build(...files.map(at)))
    const blobs = await Promise.all(files.map(async name => (await request(name)).blob()))
    return schedule(pixels, async () => {
      const urls = blobs.map(blob => URL.createObjectURL(blob))
      try {
        return give(await build(...urls))
      } finally {
        for (const url of urls) URL.revokeObjectURL(url)
      }
    })
  }
}

const loader = new T.ImageLoader()
async function picture(url, { color = false, anisotropy = 1, one = false } = {}) {
  const t = new T.Texture(await loader.loadAsync(url))
  t.flipY = false
  if (color) t.colorSpace = T.SRGBColorSpace
  if (one) t.format = T.RedFormat
  t.anisotropy = anisotropy
  t.needsUpdate = true
  return t
}

// All these source images are opaque. Read synchronously in short strips on
// the same 2 MiB canvas, including the 24 MiB paths map and the tile stacks.
function strips(g, image, layers = 1, data, from = 0) {
  const n = image.width, tall = image.height / layers
  data ??= new Uint8Array(n * tall * 4)
  try {
    for (let i = 0; i < layers; i++)
      for (let y = 0; y < tall; y += 256) {
        const h = Math.min(256, tall - y)
        g.drawImage(image, 0, i * tall + y, n, h, 0, 0, n, h)
        const px = g.getImageData(0, 0, n, h).data
        const offset = (from + y) * n * 4
        if (layers === 1) data.set(px, offset)
        else for (let k = 0; k < px.length; k += 4) data[offset + i + k] = px[k]
      }
    return data
  } finally {
    putAway(image)
  }
}

function filter(t, anisotropy = 1) {
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.anisotropy = anisotropy
  t.generateMipmaps = t.needsUpdate = true
  return t
}

// A strip of square layers becomes a texture array, so tiles never bleed.
async function stack(g, url, anisotropy) {
  const image = await loader.loadAsync(url)
  const n = image.width, layers = image.height / n
  const t = new T.DataArrayTexture(strips(g, image), n, n, layers)
  t.wrapS = t.wrapT = T.RepeatWrapping
  return filter(t, anisotropy)
}

// Grey sheets supply channels of a single texture. Unpack north and south
// sequentially and release each before decoding the next.
async function channels(g, urls, anisotropy, layers, rows) {
  const data = new Uint8Array(CELLS * rows * 4)
  if (layers < 4) data.fill(255)
  let from = 0
  for (const url of urls) {
    const image = await loader.loadAsync(url)
    const tall = image.height / layers
    strips(g, image, layers, data, from)
    from += tall
  }
  return filter(new T.DataTexture(data, CELLS, rows), anisotropy)
}

// Preserve the footpaths in RGB and share the groomed snow map in alpha.
async function waysAndRuns(g, url, layout, baked) {
  const [image, places, planes] = await Promise.all([loader.loadAsync(url), layout, baked])
  const t = new T.DataTexture(strips(g, image), CELLS, ROWS)
  t.groom = unpackGroom(places, t.image.data, planes)
  return filter(t)
}

// `give` takes each picture as soon as it is ready and may keep nothing of it.
export async function loadMaps(quality, give = (t) => t) {
  const fine = quality > 1, a = [2, 4, 8, 16][quality]
  const job = mapJobs(!fine, give)
  const layout = request('places.json').then(r => r.json())
  const baked = import.meta.env?.PROD ? read('groom.bin').then(gunzip).catch(() => null) : null
  const scratch = document.createElement('canvas')
  scratch.width = CELLS
  scratch.height = 256
  const g = scratch.getContext('2d', { willReadFrequently: true })
  let horizon
  try {
    const [places, ground, farGround, cover, light, farLight, ways, sky, detail, relief, trees, treesAlpha, treesNormal, boughs, boughsAlpha] = await Promise.all([
      layout,
      job(fine ? 24 : 6, fine ? 'ground.webp' : 'ground-low.webp', url => picture(url, { color: true, anisotropy: a })),
      job(4, 'far-ground.webp', url => picture(url, { color: true, anisotropy: a })),
      job(16, ['cover.webp', 'cover-south.webp'], (...urls) => channels(g, urls, a, 4, ROWS).then(probed(3))),
      job(16, ['light.webp', 'light-south.webp'], (...urls) => channels(g, urls, a, 4, ROWS).then(probed(0))),
      job(12, 'far-light.webp', url => channels(g, [url], a, 3, CELLS)),
      job(6, 'ways.webp', url => waysAndRuns(g, url, layout, baked)),
      job(fine ? 4 : 1, fine ? 'sky.webp' : 'sky-low.webp', async url => {
        const t = await picture(url)
        t.wrapS = T.RepeatWrapping
        horizon = horizonRing(t.image)
        return t
      }),
      job(quality ? 12 : 3, quality ? 'detail.webp' : 'detail-low.webp', url => stack(g, url, a)),
      job(quality ? 12 : 3, quality ? 'relief.webp' : 'relief-low.webp', url => stack(g, url, Math.max(2, a / 2))),
      job(fine ? 24 : 6, fine ? 'trees.webp' : 'trees-low.webp', url => picture(url, { color: true })),
      job(fine ? 24 : 6, fine ? 'trees-a.webp' : 'trees-a-low.webp', url => picture(url, { one: true })),
      job(6, 'trees-n.webp', picture),
      job(fine ? 12 : 3, fine ? 'boughs.webp' : 'boughs-low.webp', url => picture(url, { color: true, anisotropy: a })),
      job(fine ? 12 : 3, fine ? 'boughs-a.webp' : 'boughs-a-low.webp', url => picture(url, { anisotropy: a, one: true })),
    ])
    return { places, ground, farGround, cover, light, farLight, ways, sky, detail, relief, trees, treesAlpha, treesNormal, boughs, boughsAlpha, horizon, give }
  } finally {
    putAway(scratch)
  }
}
// One channel of a map at a point on the ground, for things decided on the CPU.
const probed = (channel) => (t) => {
  t.probe = lightProbe(t, channel)
  if (channel === 3) t.probe.bed = bedProbe(t.image)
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
