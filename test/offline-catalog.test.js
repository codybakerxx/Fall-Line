import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { offlineCatalog } from '../tools/offline-catalog.mjs'

test('the offline catalog covers the full build and changes on a same-size terrain update', async t => {
  const root = await mkdtemp(join(tmpdir(), 'fall-line-catalog-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const resources = {
    'world/stone.bin': Buffer.from([255, 0, 11]),
    'pilot-hi.glb': 'hi',
    'places/storegg.webp': 'image',
    'assets/impact-abc.js': 'physics',
    'assets/ui.woff2': 'font',
    'manifest.webmanifest': '{}',
    'icon-180.png': 'icon',
    'index.html': 'Mølle',
  }
  for (const [path, data] of Object.entries(resources)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), data)
  }
  const original = await offlineCatalog(root)
  assert.deepEqual(original.files.map(f => f.path), Object.keys(resources).sort())
  assert.equal(original.bytes, Object.values(resources).reduce((sum, data) => sum + Buffer.byteLength(data), 0))
  for (const { path, bytes, sha256 } of original.files) {
    assert.equal(bytes, Buffer.byteLength(resources[path]))
    assert.equal(sha256, createHash('sha256').update(resources[path]).digest('hex'))
  }
  assert.equal(original.version, createHash('sha256').update(JSON.stringify(original.files)).digest('hex'))
  for (const path of ['_headers', '404.html', 'sw.js', 'offline.json']) await writeFile(join(root, path), 'ignored')
  assert.deepEqual(await offlineCatalog(root), original)
  await writeFile(join(root, 'world/stone.bin'), Buffer.from([255, 0, 12]))
  const updated = await offlineCatalog(root)
  assert.equal(updated.bytes, original.bytes)
  assert.notEqual(updated.version, original.version)
})

test('Low keeps unpaired assets, has a distinct receipt and coalesces only passive checks', async t => {
  const root = await mkdtemp(join(tmpdir(), 'fall-line-low-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const shared = ['index.html', 'assets/map.js', 'world/places.json', 'world/trees-n.webp', 'pilot.glb', 'pilot/snow-low.webp', 'world/detail-low.webp']
  const extras = ['pilot-hi.glb', 'pilot/snow.webp', 'world/detail.webp']
  for (const path of [...shared, ...extras]) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), path)
  }
  const full = await offlineCatalog(root)
  let scans = 0
  const location = { href: 'https://game.example/' }
  const keys = shared.map(f => ({ url: new URL(f === 'index.html' ? './' : f, location.href).href }))
  const caches = {
    has: async () => true,
    open: async () => ({ keys: async () => { scans++; return keys } }),
  }
  for (const [key, value] of Object.entries({ location, caches })) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => prior ? Object.defineProperty(globalThis, key, prior) : delete globalThis[key])
  }
  const { inventory, packFor, releaseOf, parallelDownloads, versionedAsset } = await import('../src/download.js')
  for (const name of ['ice-fine-3-2-0123456789abcdef.bin','rock-aabbccddeeff0011.bin','stone-core-0123456789abcdef.json','ice-core-0123456789abcdef.bin'])
    assert.ok(versionedAsset('world/' + name))
  assert.ok(!versionedAsset('world/ice.bin'))
  const low = await packFor(full, true)
  assert.equal(low.pack, 'low')
  assert.equal(releaseOf(low), full.version)
  assert.notEqual(low.version, full.version)
  assert.deepEqual(low.files.map(f => f.path), shared.sort())
  assert.equal(low.bytes, full.bytes - extras.join('').length)
  assert.equal(await packFor(full, false), full)
  assert.deepEqual(await Promise.all([inventory(low, true), inventory(low, true)]), [low.bytes, low.bytes])
  assert.equal(scans, 1)
  keys.pop()
  assert.ok(await inventory(low) < low.bytes, 'manual repair must bypass the badge cache')
  assert.equal(scans, 2)
  assert.equal(parallelDownloads(), 3)
  assert.equal(parallelDownloads({ type: 'cellular' }), 2)
  assert.equal(parallelDownloads({ effectiveType: '2g' }), 1)
  assert.equal(parallelDownloads({ saveData: true }), 1)
})

test('groomed snow uses the same input revision in the game and the installed catalog', async t => {
  const root = await mkdtemp(join(tmpdir(), 'fall-line-groom-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await mkdir(join(root, 'world'))
  await writeFile(join(root, 'world/groom.bin'), 'snow')
  const revision = async data => {
    await writeFile(join(root, 'world/places.json'), data)
    return (await offlineCatalog(root)).files.find(f => f.path === 'world/groom.bin')
  }
  const first = await revision('plan 1')
  const next = await revision('plan 2')
  assert.equal(first.sha256, next.sha256)
  assert.match(first.revision, /^[a-f0-9]{16}$/)
  assert.notEqual(first.revision, next.revision)
})
