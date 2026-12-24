import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createPilot } from '../src/pilot.js'
import { tailor } from '../src/outfit.js'
import { Texture, Vector3 } from 'three'
import { preparePhysics, Impact } from '../src/impact.js'
import { world } from './mountain.js'
function count(root) {
  let n = 0
  root.traverse((m) => {
    if (m.isMesh) n += (m.geometry.index || m.geometry.attributes.position).count / 3
  })
  return n
}
test('high pilot rig, full texture sets, motion, live LOD and impact', async (t) => {
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
    const b = await readFile(new URL('../public/' + url.slice(2), import.meta.url))
    return this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
  })
  const pilot = await createPilot(2),
    low = await createPilot()
  const total = count(pilot.root)
  console.log('Pilot with canopy + membranes', total, 'vs', count(low.root))
  assert.ok(total >= 3 * count(low.root))
  for (const [name, node] of Object.entries(pilot.joints)) {
    assert.ok(node.position.distanceTo(low.joints[name].position) < 1e-5)
  }
  // Every printed or baked surface gets its own maps, laid out in the right set.
  const maps = Object.fromEntries(
    ['suit', 'suitN', 'suitS', 'wings', 'canopy'].map((name) => [name, new Texture()]),
  )
  maps.wings.channel = maps.canopy.channel = 1
  const look = tailor(maps, { survey: {}, ground: null, farGround: null }, null, null, 2)
  pilot.wear(look)
  const worn = new Set()
  pilot.root.traverse((m) => m.isMesh && worn.add(m.material))
  for (const name of ['suit', 'shell', 'visor', 'wings', 'canopy', 'webbing']) assert.ok(worn.has(look[name]), name)
  for (const name of ['suit', 'shell']) {
    const m = look[name]
    assert.ok(m.isMeshPhysicalMaterial && m.map && m.normalMap && m.roughnessMap && m.metalnessMap && m.aoMap)
  }
  pilot.root.traverse((m) => {
    if (m.isMesh && m.material.map?.channel === 1) {
      const { uv1 } = m.geometry.attributes
      assert.ok(uv1.array.every((x) => x >= 0 && x <= 1), m.name)
    }
  })
  pilot.update({ flight: 1, spread: 1, bank: 0.34, airspeed: 40 })
  // The open pressure cells must stay finite under asymmetric load.
  pilot.root.traverse((m) => {
    if (!m.isMesh || !m.name.endsWith('wing')) return
    const n = m.geometry.attributes.normal
    const v = new Vector3()
    for (let i = 0; i < n.count; i++)
      assert.ok(Math.abs(v.fromBufferAttribute(n, i).length() - 1) < 1e-5)
    const reference = m.geometry.clone()
    reference.computeVertexNormals()
    const ref = reference.attributes.normal
    let agreement = 0
    const a = new Vector3()
    for (let i = 0; i < n.count; i++)
      agreement += a.fromBufferAttribute(ref, i).dot(v.fromBufferAttribute(n, i))
    assert.ok(agreement / n.count > 0.92, m.name)
    reference.dispose()
  })
  const before = pilot.joints.GloveL.getWorldPosition(new Vector3())
  pilot.lod(15)
  assert.ok(count(pilot.root) < total)
  assert.ok(before.distanceTo(pilot.joints.GloveL.getWorldPosition(new Vector3())) < 1e-6)
  pilot.lod(3)
  assert.equal(count(pilot.root), total)
  await preparePhysics()
  const z = -700
  const run = {
    world,
    f: { speed: 45, vy: -11, yaw: 0 },
    x: 0,
    y: world.height(0, z) + 0.38,
    z,
    speed: 46,
    rollRate: 6,
  }
  pilot.root.position.set(run.x, run.y, z)
  pilot.root.rotation.set(-0.6, 0, -2.9, 'YXZ')
  const hit = new Impact(pilot, run)
  t.after(() => hit.dispose())
  hit.advance(0.13)
  assert.equal(hit.parts.length, 15)
  assert.ok(hit.parts.every((p) => Number.isFinite(p.body.translation().y)))
})
