import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createPilot } from '../src/pilot.js'
import { pilotShadow } from '../src/shadow.js'

async function setup(t, tier) {
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
    const b = await readFile(new URL('../public/' + url.slice(2), import.meta.url))
    return this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
  })
  const pilot = await createPilot(tier)
  const rig = pilot.root.getObjectByName('Parachute')
  const wing = rig.getObjectByName('Ram air canopy')
  const lines = rig.getObjectByName('Suspension lines').geometry.attributes.position
  const straps = rig.getObjectByName('Risers and brake toggles')
  return { pilot, rig, wing, lines, straps }
}

for (const tier of [0, 2]) {
  test('inflation, brake throws, line anchors and replay on tier ' + tier, async (t) => {
    const { pilot, rig, wing, lines, straps } = await setup(t, tier)
    const update = (params) => pilot.update({ chute: 1, time: 2.4, airspeed: 36, ...params })
    assert.equal(rig.visible, false)
    update({ chute: 0.5, flight: 0.5 })
    assert.ok(rig.visible && wing.scale.y > 0.85 && wing.scale.x < 0.4)
    const heights = () =>
      ['GloveL', 'GloveR'].map((n) => pilot.joints[n].getWorldPosition(new Vector3()).y)
    update()
    const level = heights()
    for (const tilt of [-0.35, 0.35]) {
      update({ tilt })
      assert.ok(pilot.joints.Pelvis.rotation.z * tilt < 0)
      assert.ok(pilot.joints.Helmet.rotation.z * tilt > 0)
      assert.equal(wing.morphTargetInfluences[0], 0)
      assert.equal(wing.morphTargetInfluences[1], 0)
    }
    for (const bank of [-0.78, 0.78]) {
      update({ bank })
      const hands = heights()
      const side = bank > 0 ? 1 : 0
      assert.ok(hands[side] < level[side] - 0.26)
      assert.ok(Math.abs(hands[1 - side] - level[1 - side]) < 0.001)
      assert.ok(wing.morphTargetInfluences[side] > 0.7)
      assert.equal(wing.morphTargetInfluences[1 - side], 0)
    }
    update({ stuntRate: 5, loop: Math.PI })
    assert.ok(heights().every((v, i) => v < level[i] - 0.26))
    update({ stuntRate: -5, loop: 2 * Math.PI })
    const roll = heights()
    assert.ok(roll[0] < level[0] - 0.26 && Math.abs(roll[1] - level[1]) < 0.001)
    update({ trim: 1 })
    assert.ok(heights().every((v, i) => v < level[i] - 0.3))
    const flare = wing.rotation.x
    update({ trim: -1 })
    assert.ok(wing.rotation.x < flare - 0.17)
    const pose = { bank: -0.53, trim: 0.37, stuntRate: -3.3, tilt: 0.35 }
    update(pose)
    const saved = lines.array.slice()
    const webbing = straps.instanceMatrix.array.slice()
    update({ time: 8, bank: 1 })
    update({ chute: 0 })
    assert.equal(rig.visible, false)
    update(pose)
    assert.deepEqual(lines.array, saved)
    assert.deepEqual(straps.instanceMatrix.array, webbing)
    assert.ok(saved.every(Number.isFinite) && webbing.every(Number.isFinite))
    // Every upper line terminates at a vertex on the deformed sail, including
    // the trailing-edge fan while the left and right brakes are asymmetric.
    const key = (v) =>
      v
        .toArray()
        .map((a) => Math.fround(a))
        .join(',')
    const skin = new Set()
    const p = new Vector3()
    for (let i = 0; i < wing.geometry.attributes.position.count; i++) {
      p.fromBufferAttribute(wing.geometry.attributes.normal, i)
      assert.ok(Math.abs(p.lengthSq() - 1) < 0.00001)
      wing.getVertexPosition(i, p).applyMatrix4(wing.matrix)
      skin.add(key(p))
    }
    const joints = new Set()
    for (let i = 0; i < lines.count; i++) {
      const id = key(p.fromBufferAttribute(lines, i))
      if (skin.has(id)) joints.add(id)
    }
    assert.equal(joints.size, 50)
  })
}

test('on the ground the sail is laid out ahead, drawn in, shaded whole and packed away', async (t) => {
  const { pilot, rig, wing, lines } = await setup(t, 0)
  const shadow = pilotShadow({ getRenderTarget() {}, setRenderTarget() {}, render() {} }, pilot, {
    height: () => 0,
  })
  const touch = { age: 2, sink: 2, trim: 0, pitch: 0, roll: 0, fall: 1, pull: 0, stow: 0, wait: false }
  pilot.root.position.set(100, 0.96, -50)
  const p = new Vector3()
  const measure = (state) => {
    pilot.root.rotation.set(0, state.yaw ?? 0, 0, 'YXZ')
    pilot.update({ chute: 1, touch: { ...touch, ...state } })
    pilot.root.updateMatrixWorld(true)
    shadow.draw()
    const box = { low: 1e3, far: 0, wide: 0, framed: 0 }
    for (let i = 0; i < wing.geometry.attributes.position.count; i += 5) {
      wing.getVertexPosition(i, p).applyMatrix4(wing.matrix)
      box.low = Math.min(box.low, p.y)
      box.far = Math.max(box.far, -p.z)
      box.wide = Math.max(box.wide, Math.abs(p.x))
      p.applyMatrix4(pilot.root.matrixWorld).applyMatrix4(shadow.uniforms.sunMatrix.value)
      box.framed = Math.max(box.framed, Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))
    }
    assert.ok(lines.array.every(Number.isFinite))
    return box
  }
  for (const fall of [0, 0.3, 0.6, 0.8, 1])
    for (let yaw = 0; yaw < 6; yaw += 0.7) assert.ok(measure({ fall, yaw }).framed < 1, 'shadow cut at ' + fall)
  const laid = measure({}),
    half = measure({ pull: 0.5 }),
    bundle = measure({ pull: 1 })
  assert.ok(laid.low > -1.15 && laid.low < -0.75 && laid.far > 4.5 && laid.wide > 2.8, 'flat on the grass in front')
  assert.ok(half.far < laid.far && half.wide < laid.wide && half.low > -1.4)
  assert.ok(bundle.far < 1.2 && bundle.wide < 0.5 && bundle.low > -0.95, 'an armful off the ground')
  measure({ pull: 1, stow: 0.9 })
  assert.equal(rig.visible, false)
  // Nothing of it is left over for the next flight.
  pilot.update({ chute: 1, time: 2.4, airspeed: 36 })
  assert.ok(wing.position.x === 0 && wing.position.y === 0 && wing.morphTargetInfluences[4] === 0)
})

test('the complete rig stays inside the pilot shadow pass during flips', async (t) => {
  const { pilot, lines } = await setup(t, 0)
  const shadow = pilotShadow({ getRenderTarget() {}, setRenderTarget() {}, render() {} }, pilot, {
    height: () => 0,
  })
  pilot.root.position.set(1284, 13, -1836)
  pilot.update({ chute: 1, trim: 0.35, bank: 0.81, time: 4 })
  const p = new Vector3()
  for (const axis of ['x', 'z']) {
    pilot.root.rotation.set(0, 0.75, 0, 'YXZ')
    for (let i = 0; i < 16; i++) {
      pilot.root.rotation[axis] = (Math.PI * i) / 8
      pilot.root.updateMatrixWorld()
      shadow.draw()
      for (let j = 0; j < lines.count; j++) {
        p.fromBufferAttribute(lines, j).applyMatrix4(pilot.root.matrixWorld)
        p.applyMatrix4(shadow.uniforms.sunMatrix.value)
        assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1)
      }
    }
  }
})
