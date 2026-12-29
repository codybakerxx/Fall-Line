import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createPilot } from '../src/pilot.js'
import { neckwear } from '../src/outerwear.js'

function rider(t, inspect = () => {}) {
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
    const b = await readFile(new URL('../public/' + url.slice(2), import.meta.url))
    const gltf = await this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
    if (url.includes('rider')) inspect(gltf.scene.getObjectByName('Suit').geometry.attributes.position)
    return gltf
  })
}

test('loose trouser legs and sleeves have room to move but boots, pack and hands stay fixed', async (t) => {
  let original
  rider(t, (position) => { original = position.clone() })
  for (const tier of [0, 2]) {
    const p = await createPilot(tier), flow = new T.Vector4()
    await p.winterize(() => ({ flow }))
    const cloth = p.root.getObjectByName('Snow suit')
    const scarf = p.root.getObjectByName('Scarf')
    const { position, skinIndex, skinWeight, drape } = cloth.geometry.attributes
    let sleeves = 0, legs = 0, jacket = 0
    const a = new T.Vector3(), b = new T.Vector3()
    for (let i = 0; i < position.count; ++i) {
      const joint = skinIndex.getX(i)
      const d = a.fromBufferAttribute(original, i).distanceTo(b.fromBufferAttribute(position, i))
      assert.ok(d < 0.038)
      if (skinWeight.getX(i) === 1 && [3, 6, 9, 12, 15].includes(joint)) assert.equal(d, 0)
      if (d > 0.009 && [4, 5, 10, 11].includes(joint)) sleeves++
      if (d > 0.018 && [7, 8, 13, 14].includes(joint)) legs++
      if (d > 0.009 && joint < 2) jacket++
    }
    assert.ok(sleeves > 90 && legs > 90 && jacket > 90, [sleeves, legs, jacket].join(' '))
    assert.ok(drape.array.every(Number.isFinite))
    p.dress(true)
    p.update({ time: 1, motion: { vx: 0, vy: -3, vz: -17 }, snow: { gear: 'board' } })
    assert.ok(scarf.visible && flow.z > 0.8)
    p.dress(false)
    assert.ok(!scarf.visible && !cloth.visible)
  }
})

test('both scarf meshes have a blue tail with two black bands and a black hem', () => {
  for (const high of [false, true]) {
    const scarf = neckwear(new T.Group(), new T.MeshStandardMaterial(), new T.Vector4(), high)
    const { color } = scarf.mesh.geometry.attributes, width = high ? 9 : 6
    const bands = []
    for (let i = color.count - 27 * width + Math.floor(width / 2); i < color.count; i += width) {
      const blue = color.getZ(i)
      assert.ok(blue > color.getY(i) && blue > color.getX(i))
      const dye = blue > 0.5 ? 'blue' : 'black'
      if (bands.at(-1) !== dye) bands.push(dye)
    }
    assert.deepEqual(bands, ['blue', 'black', 'blue', 'black', 'blue', 'black'])
  }
})

test('the scarf clears the turning helmet and pack in both airborne poses', async (t) => {
  rider(t)
  const p = await createPilot(2), v = new T.Vector3(), centre = new T.Vector3()
  await p.winterize(() => ({}))
  p.dress(true)
  const head = p.joints.Helmet
  let radius = 0
  for (const name of ['Snow shell', 'Snow visor']) {
    const part = p.root.getObjectByName(name), vertices = part.geometry.attributes.position
    centre.set(0, 0.075, 0.005)
    for (let i = 0; i < vertices.count; i++) {
      radius = Math.max(radius, v.fromBufferAttribute(vertices, i).add(part.position).distanceTo(centre))
    }
  }
  const points = p.root.getObjectByName('Scarf').geometry.attributes.position
  const pack = new T.Box3(new T.Vector3(-0.11, -0.05, 0), new T.Vector3(0.11, 0.39, 0.26))
  const motion = { vx: 0, vy: -3, vz: -18 }
  for (const gear of ['board', 'ski']) {
    for (let i = 0; i < 180; i++) {
      const time = i / 60
      p.root.rotation.set(0.6 * Math.sin(time * 2), 4.2 * time, 0.4 * Math.sin(time))
      p.update({ time, motion, snow: { gear, air: 1 } })
      centre.set(0, 0.075, 0.005).applyQuaternion(head.quaternion).add(head.position)
      // Only the hanging tail. The neck wrap is tucked into the collar.
      for (let j = points.count - 25 * 9; j < points.count; j++) {
        v.fromBufferAttribute(points, j)
        assert.ok(centre.distanceTo(v) > radius)
        assert.ok(pack.distanceToPoint(v) > 0.005)
      }
    }
  }
})

function simulate(hz, variable = false) {
  const torso = new T.Group()
  const scarf = neckwear(torso, new T.MeshStandardMaterial(), new T.Vector4(), true)
  const xyz = scarf.mesh.geometry.attributes.position
  const row = (i) => new T.Vector3().fromBufferAttribute(xyz, xyz.count - 5 - (13 - i) * 18)
  const change = [], v = new T.Vector3(), pack = new T.Box3(
    new T.Vector3(-0.118, -0.025, -0.088),
    new T.Vector3(0.118, 0.352, 0.215),
  )
  for (let i = 0; i <= hz * 3; ++i) {
    const t = (i + (variable && i % 2 ? 0.1 : 0)) / hz
    torso.rotation.set(0.55 * Math.sin(2 * t), t * 4.2, 0.45 * Math.sin(t * 4))
    scarf.update(t, { vx: 0, vy: -3, vz: -18 }, torso)
    for (let j = 1; j <= 13; ++j) assert.ok(row(j).distanceTo(row(j - 1)) < 0.059)
    for (let j = xyz.count - 24 * 9; j < xyz.count; ++j) {
      v.fromBufferAttribute(xyz, j)
      assert.ok(pack.distanceToPoint(v) > 0.034)
      assert.ok(Math.hypot(v.x, v.y - T.MathUtils.clamp(v.y, 0.44, 0.622), v.z + 0.01) > 0.126)
    }
    if (i % (hz / 10) === 0) change.push(row(13))
  }
  return change
}

test('the scarf follows the same arc at 30, 120 and variable refresh rates', () => {
  const reference = simulate(120)
  for (const points of [simulate(30), simulate(60, true), simulate(240)]) {
    const largest = Math.max(...points.map((p, i) => p.distanceTo(reference[i])))
    assert.ok(largest < 0.005, 'tail drift ' + largest)
  }
})

test('a scarf streams behind the moving rider, turns with travel and settles at rest', () => {
  const torso = new T.Group(), scarf = neckwear(torso, new T.MeshStandardMaterial(), new T.Vector4(), false)
  const p = scarf.mesh.geometry.attributes.position
  const tip = () => new T.Vector3().fromBufferAttribute(p, p.count - 3)
  for (let i = 0; i <= 60; ++i) scarf.update(i / 60, { vx: 0, vy: 0, vz: -20 }, torso)
  assert.ok(tip().z > 0.56)
  for (let i = 61; i <= 120; ++i) scarf.update(i / 60, { vx: -20, vy: 0, vz: 0 }, torso)
  assert.ok(tip().x > 0.5)
  for (let i = 121; i <= 420; ++i) scarf.update(i / 60, null, torso)
  const stopped = tip()
  assert.ok(stopped.y < 0.02)
  for (let i = 421; i <= 480; ++i) scarf.update(i / 60, null, torso)
  assert.ok(stopped.distanceTo(tip()) < 0.001)
})
