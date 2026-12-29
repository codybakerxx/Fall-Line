// Run after VITE_KTX2=1 npm run build, with CHROME set if needed. The
// texture loader can only read files present in the Low offline catalog.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { REVISION } from 'three'
import { colorMaps } from './bake-colors.mjs'

const dir = resolve(process.argv[2] ?? 'dist')
const pack = JSON.parse(await readFile(resolve(dir, 'offline.json'), 'utf8'))
const low = new Set(pack.files.filter(f => !f.high).map(f => f.path))
const files = ['basis_transcoder.js', 'basis_transcoder.wasm'].map(file => 'basis-' + REVISION + '/' + file)
for (const name of colorMaps) files.push('world/' + name + '.ktx2', 'world/' + name + '.webp')
for (const file of files) assert.ok(low.has(file), 'Missing offline ' + file)

const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage()
  page.on('console', m => console.log(m.text()))
  const html = '<script type="importmap">' + JSON.stringify({
    imports: { three: '/three/build/three.module.js', 'three/addons/': '/three/examples/jsm/' },
  }) + '</script>'
  await page.route('**/*', async route => {
    const name = new URL(route.request().url()).pathname.slice(1)
    if (!name) return route.fulfill({ contentType: 'text/html', body: html })
    if (name === 'color-mips.js') return route.fulfill({ path: 'src/color-mips.js' })
    if (/^three\/[\w./-]+\.js$/.test(name) && !name.includes('..')) return route.fulfill({ path: 'node_modules/' + name })
    if (!files.includes(name)) return route.abort()
    return route.fulfill({ path: resolve(dir, name) })
  })
  await page.goto('http://localhost/')
  const data = await page.evaluate(async maps => {
    const T = await import('three')
    const { colorDecoder } = await import('/color-mips.js')
    const renderer = new T.WebGLRenderer()
    const gl = renderer.getContext()
    const codec = colorDecoder(renderer)
    if (!codec) throw Error('No GPU-compressed color target is supported on this browser')
    const results = []
    for (const name of maps) {
      const begin = performance.now()
      const texture = await codec.load('./world/' + name + '.ktx2', name !== 'sky-low')
      if (!texture) throw Error('Fallback used for ' + name)
      renderer.initTexture(texture)
      gl.finish()
      const error = gl.getError()
      if (error) throw Error(name + ' upload failed with WebGL error ' + error)
      const ktxMs = Math.round(performance.now() - begin)
      const before = performance.now()
      const webp = await new T.TextureLoader().loadAsync('./world/' + name + '.webp')
      webp.flipY = false
      webp.colorSpace = texture.colorSpace
      renderer.initTexture(webp)
      gl.finish()
      if (gl.getError() || webp.image.width !== texture.image.width || webp.image.height !== texture.image.height)
        throw Error(name + ' source dimension or reference upload mismatch')
      results.push({
        name, format: texture.format, levels: texture.mipmaps.length,
        bytes: texture.mipmaps.reduce((n, m) => n + m.data.byteLength, 0),
        rgbaBytes: texture.mipmaps.reduce((n, m) => n + m.width * m.height * 4, 0),
        ktxMs, webpMs: Math.round(performance.now() - before),
      })
      texture.dispose()
      webp.dispose()
    }
    codec.dispose()
    renderer.dispose()
    return results
  }, colorMaps)
  for (const row of data) assert.ok(row.bytes < row.rgbaBytes / 2)
  console.table(data)
} finally {
  await browser.close()
}
