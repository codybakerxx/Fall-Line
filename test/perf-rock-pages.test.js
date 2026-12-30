import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import * as T from 'three'
import { addCrags, readStone, rockCopies } from '../src/crags.js'
import { thrift } from '../src/thrift.js'
import { writeRockPages } from '../tools/rock-pages.mjs'

test('production rock pages preserve every collision, copy and caster through travel, upload, eviction and return', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'rock-pages-')),
    old = thrift.on
  t.after(async () => {
    thrift.on = old
    await rm(dir, { recursive: true, force: true })
  })
  const world = join(dir, 'world'),
    source = new URL('../public/world/', import.meta.url),
    read = name => readFile(join(world, name))
  await mkdir(world)
  for (const name of ['stone.json', 'stone.bin', 'rocks.bin']) await copyFile(new URL(name, source), join(world, name))
  const original = await read('stone.bin'),
    raw = gunzipSync(original),
    reference = readStone(raw, JSON.parse(await read('stone.json')))
  await writeRockPages(dir)
  const core = await read('stone.bin'),
    scene = new T.Scene(),
    shadows = new Set(),
    requests = new Map(),
    camera = new T.PerspectiveCamera(),
    stream = {
      ahead: new T.Vector3(),
      want(name, priority, install, evict) {
        assert.ok(!requests.has(name))
        requests.set(name, { priority, install, evict })
      },
    }
  const update = (point, lead = 0) => {
    camera.position.copy(point)
    stream.ahead.copy(point)
    stream.ahead.y -= lead
    camera.updateMatrixWorld()
    requests.clear()
    stone.update(camera)
  }
  thrift.on = true
  const stone = await addCrags(scene, { height: () => 0, quality: 0 }, {}, { add: mesh => shadows.add(mesh) }, read, stream)
  assert.ok(core.length < original.length / 4)
  let count = 0, optional = 0
  for (const shape of stone.shapes.values()) {
    const expected = reference.shapes.get(shape.name),
      copies = rockCopies(raw, expected),
      meshes = scene.children.filter(m => m.name === 'Stone ' + shape.name),
      [fine, middle] = meshes,
      { page } = shape.lods[0]
    assert.deepEqual(shape.volume?.field, expected.volume?.field)
    assert.deepEqual(shape.hull, expected.hull)
    const compare = k => {
      const g = meshes[k].geometry, orig = copies[k]
      assert.deepEqual(g.attributes.position.array, orig.attributes.position.array)
      assert.deepEqual(g.attributes.facing.data.array, orig.attributes.facing.data.array)
      assert.deepEqual(g.index.array, orig.index.array)
    }
    for (let k = page ? 1 : 0; k < copies.length; k++) compare(k)
    if (!page) continue
    const point = stone.all.find(o => o.shape === shape)
    update(point)
    assert.ok(middle.visible && !fine.visible)
    const { install, evict, priority } = requests.get(page)
    assert.ok(priority <= 0)
    const packed = await read(page), bytes = gunzipSync(packed)
    assert.equal(page, 'rock-' + createHash('sha256').update(packed).digest('hex').slice(0, 16) + '.bin')
    count++
    optional += packed.length
    const g = fine.geometry
    let retired = 0
    g.addEventListener('dispose', () => retired++)
    assert.throws(() => install(bytes.subarray(1)), /Incomplete/)
    assert.equal(g.index, null)
    for (let pass = 1; pass <= 2; pass++) {
      install(bytes)
      update(point)
      assert.ok(fine.visible && shadows.has(fine))
      assert.ok(g.boundingSphere.radius > 0)
      compare(0)
      g.index.onUploadCallback()
      g.attributes.position.onUploadCallback()
      g.attributes.facing.data.onUploadCallback()
      assert.equal(g.index.array, null)
      update(point)
      assert.ok(fine.visible)
      evict()
      update(point)
      assert.ok(middle.visible && !fine.visible && shadows.has(middle))
      assert.equal(retired, pass)
      assert.equal(g.index, null)
      assert.equal(g.attributes.position, undefined)
      assert.deepEqual(shape.hull, expected.hull)
    }
  }
  assert.equal(shadows.size, scene.children.length)
  assert.ok(count >= 30)
  assert.ok(core.length + optional < original.length)
  t.diagnostic('Rock transfer in bytes, original ' + original.length + ', core ' + core.length + ', ' + count + ' optional pages ' + optional)
  // Arrive from above, outside the current radius but within a 200 m lead.
  const arch = stone.all.find(o => o.shape.name === 'grand'),
    { page } = arch.shape.lods[0],
    offset = 0.6 * arch.r + 6 * (arch.r + 1.5) + 235,
    point = new T.Vector3(arch.x, arch.y + offset, arch.z)
  update(point)
  assert.ok(!requests.has(page))
  stream.lead = { x: 0, y: -240, z: 0 }
  update(point, 50)
  const forecast = requests.get(page).priority
  update(point, 200)
  assert.ok(forecast > requests.get(page).priority)
  assert.ok(Math.abs(requests.get(page).priority - (offset - 200 - arch.r + 100)) < 0.001)
})
