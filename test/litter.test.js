import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene } from 'three'
import { addLitter } from '../src/litter.js'
import { createDebris } from '../src/debris.js'
import { fields } from '../src/world.js'

const dirt = { bare: 1, wood: .83, dry: .9, edge: -.19, path: 1, road: 0 }
const ground = (extras = {}) => ({
  height: (x, z) => 130 + x * .2 - z * .1, quality: 0,
  soil(x, z, y, out) { Object.assign(out, dirt) },
  ...extras,
})
test('the litter cache reuses buffers and comes back to the same grounded stones and roots', () => {
  for (const quality of [0, 1, 2, 3]) {
    const scene = new Scene(), camera = new PerspectiveCamera()
    const world = ground({ quality })
    const cache = addLitter(scene, world, {}, { glsl: '', uniforms: {} }, () => false)
    const see = (x, z, t, above = 1) => {
      camera.position.set(x, world.height(x, z) + above, z)
      camera.updateMatrixWorld()
      cache.update(camera, t)
    }
    const [mesh, footprints] = scene.children
    const { anchor, paint, slope } = mesh.geometry.attributes
    assert.equal(footprints.geometry.attributes.anchor.data, anchor.data)
    assert.ok(anchor.data.array.byteLength <= (quality ? 420000 : 85000))
    see(80, -10, 0)
    assert.ok(mesh.visible && footprints.visible)
    const snapshot = anchor.data.array.slice(0, mesh.geometry.instanceCount * anchor.data.stride), version = anchor.data.version
    assert.ok(mesh.geometry.instanceCount < anchor.count / 2)
    const kinds = new Set()
    for (let i = 0; i < mesh.geometry.instanceCount; i++) {
      if (!mesh.geometry.attributes.shape.getX(i)) continue
      const h = world.height(anchor.getX(i), anchor.getZ(i))
      assert.ok(Math.abs(anchor.getY(i) + slope.getZ(i) - h) < .0001)
      kinds.add(paint.getW(i))
    }
    assert.equal(kinds.size, 3)
    see(80.1, -10.1, .1)
    assert.equal(anchor.data.version, version)
    see(100, -110, .2, 90)
    assert.ok(!mesh.visible && !footprints.visible)
    assert.equal(anchor.data.version, version)
    for (let i = 0; i < 6; i++) see(42 + 9 * i, 92 + i, .3 + i)
    see(80, -10, 7)
    assert.deepEqual(anchor.data.array.slice(0, mesh.geometry.instanceCount * anchor.data.stride), snapshot)
    assert.equal(scene.children.length, 2)
  }
})
test('no loose stones in water, on paint, on roads or on intact turf', () => {
  for (const extras of [
    { wadeLevel: () => 1e4 }, { water: () => 1e4 },
    { soil(x, z, y, out) { Object.assign(out, dirt, { road: 1 }) } },
    { soil(x, z, y, out) { Object.assign(out, dirt, { bare: 0 }) } },
    { target: fields[0] },
  ]) {
    const scene = new Scene(), world = ground(extras)
    const cache = addLitter(scene, world, {}, { glsl: '', uniforms: {} }, () => false)
    const { x, z } = world.target ?? { x: 80, z: -10 }
    const camera = new PerspectiveCamera()
    camera.position.set(x, world.height(x, z) + 1, z)
    camera.updateMatrixWorld()
    cache.update(camera, 1)
    assert.ok(scene.children.every(m => !m.visible))
  }
})
test('footfalls kick up a bounded dust puff, replay it by clock, and leave water alone', () => {
  const scene = new Scene(), world = ground(), debris = createDebris(scene, world)
  const tape = { contact: null, hits: { length: 0 }, generation: 1 }
  const walk = { mode: 'walk', cycle: 1, walk: 1, speed: 5, yaw: .2, x: 1, z: 2, y: 130.96 }
  debris.step(walk, .1, 'walk')
  debris(tape, 0, .22)
  assert.ok(debris.mesh.visible)
  const { position, style } = debris.mesh.geometry.attributes
  assert.ok(style.getZ(0) < 0)
  const snapshot = position.array.slice()
  debris(tape, 0, 1.5)
  assert.equal(debris.mesh.visible, false)
  debris(tape, 0, .22)
  assert.deepEqual(position.array, snapshot)
  debris.clear()
  debris.step({ ...walk, wetDepth: .1 }, 2, 'walk')
  debris(tape, 0, 2.1)
  assert.equal(debris.mesh.visible, false)
  world.soil = (x, z, h, out) => Object.assign(out, dirt, { bare: 0 })
  debris.step({ ...walk, cycle: 2 }, 3, 'walk')
  debris(tape, 0, 3.1)
  assert.equal(debris.mesh.visible, false)
})
