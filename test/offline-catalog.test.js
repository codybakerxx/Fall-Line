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
