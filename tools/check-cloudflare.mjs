// Validate what Vite actually ships. Several files are requested at runtime
// by name, so a successful bundler exit alone cannot catch a missing GLB.
import assert from 'node:assert/strict'
import { readFile, readdir, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { offlineCatalog } from './offline-catalog.mjs'
import { clips } from '../src/recordings.js'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const files = new Set()
let total = 0
for (const item of await readdir(root, { recursive: true, withFileTypes: true })) {
  const path = join(item.parentPath, item.name)
  const name = relative(root, path).replaceAll('\\', '/')
  assert.ok(!name.startsWith('.') && !name.includes('/.'), 'Hidden build output: ' + name)
  if (item.isDirectory()) continue
  assert.ok(item.isFile(), 'Unexpected file type: ' + name)
  assert.ok(!/\.(?:pem|key|map|env|blend|py)$/i.test(name), 'Unexpected public file: ' + name)
  const { size } = await stat(path)
  assert.ok(size > 0 && size <= 25 * 1024 ** 2, 'Empty or oversized file: ' + name)
  files.add(name)
  total += size
}
assert.ok(files.size <= 20000, 'Too many static assets for Workers Free')
const required = [
  ...Object.keys(clips).map(id => 'audio/' + id + '.mp3'),
  'index.html', '404.html', '_headers', 'mark.svg', 'sw.js', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png', 'offline.json',
]
// Every file src/ asks for by name, on every graphics preset.
for (const source of ['assets', 'world', 'crags', 'forest', 'resort']) {
  const code = await readFile(fileURLToPath(new URL('../src/' + source + '.js', import.meta.url)), 'utf8')
  for (const [, name] of code.matchAll(/'([\w-]+\.(?:webp|bin|json))'/g)) required.push('world/' + name)
}
const outfit = await readFile(fileURLToPath(new URL('../src/outfit.js', import.meta.url)), 'utf8')
for (const [, name] of outfit.matchAll(/'([\w-]+\.webp)'/g)) required.push('pilot/' + name)
assert.ok(required.length > 35, 'The list of world files looks too short')
for (const prefix of ['ice', 'stone']) {
  const cores = [...files].filter(f => f.startsWith('world/' + prefix + '-core-') && f.endsWith('.json'))
  assert.equal(cores.length, 1)
  const key = cores[0].slice(0, -5)
  assert.match(key, /-core-[a-f0-9]{16}$/)
  for (const ext of ['bin', 'json']) {
    // Both the prefetch list and the consuming loader name these files.
    // All references must resolve to the one matching revision.
    const file = 'world/' + prefix + '.' + ext
    assert.ok(required.includes(file))
    required.forEach((name, i) => {
      if (name === file) required[i] = key + '.' + ext
    })
  }
  const data = JSON.parse(await readFile(join(root, cores[0]), 'utf8'))
  const pages = prefix === 'ice' ? data.pages.map(p => p.file) :
    data.shapes.flatMap(s => s.lods.map(l => l.page).filter(Boolean))
  assert.ok(pages.length)
  for (const name of pages) required.push('world/' + name)
}
for (const name of required) assert.ok(files.has(name), 'Missing production file: ' + name)
const catalog = JSON.parse(await readFile(join(root, 'offline.json'), 'utf8'))
assert.deepEqual(catalog, await offlineCatalog(root), 'Offline download does not match the built game')
for (const name of ['pilot.glb', 'pilot-hi.glb', 'rider.glb', 'rider-hi.glb']) {
  const glb = await readFile(join(root, name))
  assert.equal(glb.toString('ascii', 0, 4), 'glTF', name)
  assert.equal(glb.readUInt32LE(4), 2, name)
  assert.equal(glb.readUInt32LE(8), glb.length, 'Incomplete model: ' + name)
}
const html = await readFile(join(root, 'index.html'), 'utf8')
const linked = Array.from(html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g), (m) => m[1])
for (const ext of ['.js', '.css']) {
  assert.ok(
    linked.some((file) => file.endsWith(ext)),
    'Missing Vite entry: ' + ext,
  )
}
for (const name of linked) assert.ok(files.has(name), 'Broken asset link: ' + name)
// The test controls belong to `vite build --mode harness` only.
for (const name of files) {
  if (!name.endsWith('.js')) continue
  const code = await readFile(join(root, name), 'utf8')
  assert.ok(!code.includes('fallLineTest'), 'Test controls in the public build: ' + name)
}
console.log(
  'Cloudflare build verified. %d files, %s MiB including response rules.',
  files.size,
  (total / 1024 ** 2).toFixed(2),
)

// A supplied origin opts into a second, HTTP-level check of the same build.
// Requests are anonymous and never follow redirects to a login page.
if (process.argv[2]) {
  const origin = new URL(process.argv[2])
  assert.ok(
    origin.protocol === 'https:' ||
      (origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname)),
  )
  assert.ok(
    !origin.username && !origin.password && origin.href === origin.origin + '/',
    'Use the bare site URL',
  )
  const request = async (path, status) => {
    const r = await fetch(new URL(path, origin), {
      redirect: 'manual',
      signal: AbortSignal.timeout(30000),
    })
    assert.equal(r.status, status, 'Unexpected response for ' + path)
    return r
  }
  for (const file of files) {
    if (file === '404.html' || file === '_headers') continue
    const r = await request(file === 'index.html' ? '/?site=1&detail=2' : file, 200)
    const body = Buffer.from(await r.arrayBuffer())
    assert.ok(body.equals(await readFile(join(root, file))), 'Different build served for ' + file)
    const cache = r.headers.get('cache-control') || ''
    assert.equal(cache.includes('immutable'), file.startsWith('assets/'), 'Check cache on ' + file)
    if (file.endsWith('.js')) assert.match(r.headers.get('content-type'), /javascript/)
    if (file.endsWith('.css')) assert.match(r.headers.get('content-type'), /text\/css/)
  }
  const missing = await request('/fall-line-missing.glb', 404)
  assert.match(await missing.text(), /Off course/)
  console.log('Verified the game files and missing-file handling at ' + origin.origin)
}
