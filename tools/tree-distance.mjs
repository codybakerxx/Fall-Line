// node tools/tree-distance.mjs
// Measure the Low shader itself. Hills, camera motion and overlapping trees
// would otherwise hide whether a one-pixel crown survived the cutout.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  })
  const page = await browser.newPage()
  const errors = []
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.route('**/probe.html', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Fir visibility</title>' }))
  await page.goto(server.resolvedUrls.local[0] + 'probe.html')
  const rows = await page.evaluate(async () => {
    const T = await import('/node_modules/three/build/three.module.js')
    const { addForest } = await import('/src/forest.js')
    const { foliageSheet } = await import('/src/assets.js')
    const canvas = document.createElement('canvas')
    canvas.width = 2048
    canvas.height = 256
    const trees = await foliageSheet(canvas.getContext('2d'), '/world/trees-low.webp', '/world/trees-a-low.webp', 1)
    const scene = new T.Scene()
    const empty = await new Response(new Blob([]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
    await addForest(scene, { quality: 0, height: () => 0 }, { trees, treesAlpha: null }, {},
      async name => name === 'trees.bin' ? empty : (await fetch('/world/' + name)).arrayBuffer())
    const mesh = scene.children.find(o => o.geometry.attributes.root && !o.geometry.attributes.touchAt)
    scene.clear()
    scene.add(mesh)
    mesh.frustumCulled = false
    const renderer = new T.WebGLRenderer({ alpha: true })
    // Render on transparent black. Only read alpha so daylight can't affect
    // the count. The 16 x 16 grid leaves a clear margin around every fir.
    const count = 256, rounds = 8, rows = []
    const data = new T.InstancedInterleavedBuffer(new Float32Array(count * 8), 8)
    const g = mesh.geometry
    g.setAttribute('root', new T.InterleavedBufferAttribute(data, 4, 0))
    g.setAttribute('trait', new T.InterleavedBufferAttribute(data, 4, 4))
    g.instanceCount = count
    const gl = renderer.getContext()
    for (const [w, h] of [[844, 390], [390, 844]]) {
      renderer.setSize(w, h)
      const camera = new T.PerspectiveCamera(75, w / h, .1, 40000)
      const focal = h * .5 * camera.projectionMatrix.elements[5]
      const pitch = Math.ceil(focal / 500 * 10 * 1.4) + 4, size = 16 * pitch
      const left = (w - size) / 2, bottom = (h - size) / 2
      const pixels = new Uint8Array(size * size * 4)
      for (const distance of [500, 1000, 1500, 2000, 3000, 4000, 5000]) {
        let seed = 74123, visible = 0, coverage = 0
        const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
        for (let pass = 0; pass < rounds; pass++) {
          for (let i = 0; i < count; i++) {
            // Jitter the pixel phase and tree rotation, keeping each crown
            // on a sphere around the eye. Species 3 is a ten-metre fir here.
            const x = ((i % 16 - 7.5) * pitch + random() - .5) / focal
            const y = ((Math.floor(i / 16) - 7.5) * pitch + random() - .5) / focal
            const z = distance / Math.hypot(x, y, 1)
            data.array.set([x * z, y * z - 5, -z, 10, random() * Math.PI * 2, 3, .95, random() * 255], i * 8)
          }
          data.needsUpdate = true
          renderer.render(scene, camera)
          gl.readPixels(left, bottom, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
          const hits = new Uint8Array(count)
          for (let y = 0, p = 3; y < size; y++) for (let x = 0; x < size; x++, p += 4) {
            coverage += pixels[p] / 255
            // A visible tree contributes at least 10% of one pixel.
            if (pixels[p] >= 26) hits[Math.floor(y / pitch) * 16 + Math.floor(x / pitch)] = 1
          }
          visible += hits.reduce((a, b) => a + b, 0)
        }
        rows.push({ w, h, distance, visible: visible / (rounds * count), pixels: coverage / (rounds * count) })
      }
    }
    return rows
  })
  assert.deepEqual(errors, [])
  console.table(rows)
  for (const { w, distance, visible, pixels } of rows) {
    if (distance === 500) assert.ok(visible > .95, 'Missing nearby firs')
    if (distance === 1000) assert.ok(visible > .94, 'Gaps in the middle distance')
    if (distance === 2000) assert.ok(visible > (w === 844 ? .47 : .91), 'Crown loss at 2 km')
    if (distance === 3000) assert.ok(visible > (w === 844 ? .20 : .70), 'Crown loss at 3 km')
    if (distance === 3000 && w === 844)
      assert.ok(pixels > visible * .2 && pixels < visible * .6, 'Tiny crowns must cover only part of a pixel')
    if (distance === 5000) assert.ok(visible < .45, 'Subpixel trees are too large')
  }
} finally {
  await browser?.close()
  await server.close()
}
