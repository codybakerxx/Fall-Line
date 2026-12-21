import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene, Vector3 } from 'three'
import { starts } from '../src/world.js'
import { addLandmarks } from '../src/landmarks.js'
import { addBridge } from '../src/bridge.js'

// Fast fixture for the prop builders. world.test.js also flies all three
// approaches over the actual collision surfaces.
function district(quality) {
  const scene = new Scene()
  const map = {
    starts,
    quality,
    low: quality === 0,
    height: (x, z) => (z < -2110 ? 6 : z < -1900 ? -2 : z < -250 ? 148 : 1040),
  }
  const bridge = addBridge(scene, map)
  const town = addLandmarks(scene, map)
  const camera = { position: new Vector3() }
  function at(x, y, z, time = 0) {
    camera.position.set(x, y, z)
    town.update(time, camera)
    bridge.update(time, camera)
    const batches = new Map()
    scene.traverseVisible((o) => {
      if (!o.isMesh) return
      const tris = (o.geometry.index.count / 3) * (o.isInstancedMesh ? o.count : 1)
      batches.set(o.name, (batches.get(o.name) || 0) + tris)
    })
    return batches
  }
  return { scene, bridge, town, at }
}

const high = district(2)
test('parallel trains meet without blocking the centre gap and replay on the same clock', () => {
  const { bridge, at } = high
  const crossing = 510 / 18
  at(-1350, 418, -1200, crossing)
  const getCars = () => bridge.getColliders(-1350, 418, -1200).filter((o) => o.vx)
  const moving = getCars()
  for (const [x, z, vx] of [
    [-1350, -1200, 18],
    [-1346, -1193.4, -18],
  ]) {
    assert(bridge.collide(x, 418, z))
    assert(moving.some((o) => o.vx === vx && o.x === x && Math.abs(o.z - z) < 1e-6))
  }
  assert(!bridge.collide(-1350, 418, -1196.7))
  at(-1350, 418, -1200, crossing + 5)
  assert(!bridge.collide(-1350, 418, -1200))
  at(-1350, 418, -1200, crossing)
  assert.deepEqual(getCars(), moving)
})

test('near batches clear the frame away from the active district on all four tiers', () => {
  const totals = []
  for (const level of [0, 1, 2, 3]) {
    const { at, scene } = level === 2 ? high : district(level)
    const far = at(0, 5000, 0)
    const town = at(70, 12, -2121)
    const ridge = at(-1350, 369, -1200, 510 / 18)
    const shelf = at(0, 1041, 7)
    for (const [set, label] of [
      [town, 'Lyse village • timber and joinery'],
      [town, 'Fishing launch • deck fittings'],
      [ridge, 'Birch gorge • viaduct hardware'],
      [ridge, 'Fjord local • running gear'],
      [shelf, 'Granite trail cairns'],
      [shelf, 'Wind sleeve'],
    ]) {
      assert(set.get(label) > 0, label)
      assert(!far.has(label), label)
    }
    totals.push(shelf.get('Granite trail cairns') + shelf.get('Wind sleeve'))
    const g = scene.getObjectByName('Wind sleeve').geometry
    assert.equal(g.attributes.uv.count, g.attributes.position.count)
    assert(g.attributes.position.array.every(Number.isFinite))
  }
  assert(totals.every((n, i) => !i || n > totals[i - 1]))
})

test('high batches have usable normals and over three times the prior close detail', () => {
  const counts = new Map()
  high.at(0, 1041, 7, 4.12)
  high.scene.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry
    assert(g.attributes.position.array.every(Number.isFinite), o.name)
    const n = g.attributes.normal.array
    for (let i = 0; i < n.length; i += 3)
      if (!(n[i] ** 2 + n[i + 1] ** 2 + n[i + 2] ** 2 > 0.5))
        assert.fail(o.name + ' degenerate normal')
    counts.set(
      o.name,
      (counts.get(o.name) || 0) + (g.index.count / 3) * (o.isInstancedMesh ? o.count : 1),
    )
  })
  for (const [name, original] of [
    ['Lyse village', 17126],
    ['Fishing launch', 654],
    ['Granite trail cairns', 52920],
    ['Windsock mast', 1224],
    ['Wind sleeve', 4800],
    ['Birch gorge', 10092],
    ['Fjord local', 1764 * 2],
  ]) {
    let triangles = 0
    for (const [label, n] of counts) if (label.startsWith(name)) triangles += n
    assert(triangles >= 3 * original, name)
  }
})
