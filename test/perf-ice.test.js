import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, copyFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import * as T from 'three'
import { writeIcePages } from '../tools/ice-pages.mjs'
import { addIce, iceGeometry } from '../src/ice.js'
import { ICE, readHollows } from '../src/hollows.js'
import { detailStream } from '../src/detail-stream.js'

test('the built glacier keeps its collision fields, streams the original fine tiles and falls back on eviction', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'fall-ice-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = file => join(dir, 'world', file)
  await mkdir(path(''))
  for (const name of ['ice.bin', 'ice.json'])
    await copyFile(new URL('../public/world/' + name, import.meta.url), path(name))
  const original = JSON.parse(await readFile(path('ice.json')))
  const source = await readFile(path('ice.bin'))
  const raw = gunzipSync(source)
  await writeIcePages(dir)
  const table = JSON.parse(await readFile(path('ice.json')))
  const packed = await readFile(path('ice.bin'))
  const core = gunzipSync(packed)
  assert.ok(packed.length < source.length)
  assert.ok(core.length - table.maps.dig < (raw.length - original.maps.dig) / 2)
  const before = readHollows(raw, original), after = readHollows(core, table)
  assert.deepEqual(after.openings, before.openings)
  for (let j = 0; j < ICE.nz; j++) for (let i = 0; i < ICE.nx; i++) {
    const x = ICE.x + i + .5, z = ICE.z + j + .5
    if (after.depth(x, z) !== before.depth(x, z) || after.room(x, z) !== before.room(x, z) ||
        after.roofed(x, z) !== before.roofed(x, z) || after.glow(x, z) !== before.glow(x, z))
      assert.fail('Built glacier changed at ' + x + ', ' + z)
  }

  const key = ([l, id]) => l + ':' + id
  const remaining = new Map(original.tiles.map(row => [key(row), row]))
  function check(data, rows) {
    for (const row of rows) {
      const before = remaining.get(key(row))
      assert.ok(remaining.delete(key(row)))
      assert.deepEqual(row.slice(6), before.slice(6))
      const g = iceGeometry(data, row, true)
      const ref = iceGeometry(raw, before, false)
      assert.deepEqual(g.index.array, ref.index.array)
      for (const name of ['position', 'facing', 'day']) {
        assert.ok(g.attributes[name].normalized)
        assert.deepEqual(g.attributes[name].array, ref.attributes[name].array)
        assert.notEqual(g.attributes[name].array.buffer, data.buffer)
      }
    }
  }
  check(core, table.tiles)
  const resident = new Set(table.tiles.map(([, id]) => id))
  const load = async file => gunzipSync(await readFile(path(file)))
  for (const { file, tiles } of table.pages) {
    assert.ok(tiles.every(([level, id]) => level === 0 && resident.has(id)))
    check(await load(file), tiles)
  }
  assert.equal(remaining.size, 0)

  let now = 0
  const stream = detailStream({ now: () => now, load })
  const camera = new T.PerspectiveCamera(65, 0.5, 0.1, 3000)
  camera.position.set(-3936, 1509, -1385) // Blue hall
  camera.updateMatrixWorld()
  function setup(table, bytes, stream) {
    const scene = new T.Scene()
    const world = { quality: 0, hollows: { table, bytes }, buried: () => false }
    const ice = addIce(scene, world, {}, { glsl: '', uniforms: {} }, stream)
    assert.equal(world.hollows.bytes, null)
    assert.equal(ice.collide, world.buried)
    ice.update(camera)
    const visible = () => scene.children.filter(m => m.visible).map(m => m.geometry.index.count).sort()
    return { ice, scene, visible }
  }
  stream.begin(camera.position, 0)
  const dev = setup(original, raw)
  const { ice, scene, visible } = setup(table, core, stream)
  const coarse = visible()
  assert.equal(coarse.length, dev.visible().length)
  assert.notDeepEqual(coarse, dev.visible())
  stream.end()
  const { installed } = await stream.settle()
  assert.ok(installed > 0 && installed < table.pages.length)
  assert.deepEqual(visible(), dev.visible())
  const fine = scene.children.slice(table.tiles.length)
  let disposals = 0
  for (const m of fine) m.geometry.addEventListener('dispose', () => disposals++)
  now = 9000
  camera.position.set(0, 0, 0)
  camera.updateMatrixWorld()
  stream.begin(camera.position, 9)
  ice.update(camera)
  stream.end()
  assert.equal(disposals, fine.length)
  assert.equal(stream.report().resident, 0)
  assert.equal(scene.children.length, table.tiles.length)
  camera.position.set(-3936, 1509, -1385)
  camera.updateMatrixWorld()
  stream.begin(camera.position, 10)
  ice.update(camera)
  assert.deepEqual(visible(), coarse)
})
