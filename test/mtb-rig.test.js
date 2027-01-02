import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, Scene, ShaderMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { axle, radius } from '../src/bikes.js'
import { createPilot } from '../src/pilot.js'
import { Impact, preparePhysics } from '../src/impact.js'
import { bones, hip, bar, downhillModel } from '../src/mtb-model.js'
import { bikePose, createBikeRig } from '../src/mtb-rig.js'
import { releaseBike } from '../src/mtb-fall.js'

const bike = { x: 0, y: 10, z: 0, speed: 14, yaw: 0, wheel: 3, crank: 0, pitch: 0, lean: 0 }
const air = { ...bike, front: -0.45, rear: -0.45, air: 0.53, crouch: 0.31 }
const data = new Float32Array(bones * 16)
const matrix = i => new Matrix4().fromArray(data, i * 16)
const at = (i, x = 0, y = 0, z = 0) => new Vector3(x, y, z).applyMatrix4(matrix(i))
const close = (a, b) => assert.ok(a.distanceTo(b) < 1e-5, a.toArray() + ' vs ' + b.toArray())

test('player geometry fits one indexed draw with the shared trail-rider palette', () => {
  for (const low of [false, true]) {
    const model = downhillModel(low).arrays()
    assert.ok(model.index instanceof Uint16Array)
    assert.ok(model.index.length < 15000 * 3)
    for (const id of [22, 28]) {
      const shoe = []
      for (let i = 0; i < model.paint.length; i += 3)
        if (model.paint[i] === id) shoe.push(model.position[i+1])
      assert.equal(Math.min(...shoe), 0, 'sole touches the top of the pedal')
      assert.ok(Math.max(...shoe) > .087 + .02, 'collar overlaps calf')
    }
    const joints = new Set()
    for (let i = 0; i < model.paint.length; i += 3) {
      joints.add(model.paint[i])
      assert.ok(model.paint[i + 1] >= 0 && model.paint[i + 1] < 16)
    }
    assert.deepEqual(joints, new Set(Array.from({ length: bones }, (_, i) => i)))
  }
})

test('axles track the ground while the sliders, rear linkage, hands and feet articulate', () => {
  let extension
  for (const rear of [-0.45, 0, 1]) {
    for (const front of [-0.45, 0, 1]) {
      for (const crank of [0, 1.57, 3.14, 4.71]) {
        bikePose(data, { ...bike, steer: 0.15, brake: 1, front, rear, crank })
        for (const e of [1, -1]) {
          close(at(e > 0 ? 2 : 1), new Vector3(0, radius, e * axle))
          close(at(e > 0 ? 19 : 25), at(4, e * bar, 0.061, 0.01))
          close(at(e > 0 ? 22 : 28), at(e > 0 ? 10 : 9))
        }
        close(at(3, 0, -0.015, 0.447), at(8))
        close(at(7), at(3, 0, 0.258, 0.35))
        close(at(7, 0, 0.27), at(0, 0, 0.748, 0.061))
        close(at(5, 0, at(4).distanceTo(at(5)), 0), at(4))
        if (front < 0 && rear < 0) extension = at(4).distanceTo(at(5))
        if (front === 1 && rear === 1) assert.ok(at(4).distanceTo(at(5)) < extension - 0.15)
      }
    }
  }
})

test('a locked rear tyre stops independently, and switching camera preserves the shadow', () => {
  // Observe the data texture sent to the GPU without opening a GL context.
  let mesh, matrices
  const skins = {
    flex(vertexShader, uniforms) {
      matrices = uniforms.visitorPoses.value.image.data
      return { color: new ShaderMaterial({ uniforms, vertexShader }) }
    },
    fleet(model, count, { motion }) {
      mesh = new Mesh(new InstancedBufferGeometry(), motion.color)
      mesh.geometry.instanceCount = count
      return { mesh, spot: new InstancedBufferAttribute(new Float32Array(4), 4) }
    },
  }
  const rig = createBikeRig(new Scene(), skins, { low: true, height: () => bike.y })
  const b = { ...bike, wheel: 0, skid: 1 }
  rig.update(b, 0, 0)
  const initial = matrices.slice(16, 48)
  b.wheel = 0.7
  rig.update(b, 1 / 60, 1 / 60, true)
  assert.deepEqual(matrices.slice(16, 32), initial.slice(0, 16))
  assert.notDeepEqual(matrices.slice(32, 48), initial.slice(16))
  assert.equal(mesh.material.uniforms.helmetView.value, true)
  assert.equal(rig.silhouette.children[0].material.uniforms.helmetView, undefined)
  rig.reset()
  assert.equal(mesh.visible, false)
})

test('tricks move the correct contacts, with continuous catch and normal limb lengths', () => {
  for (const trick of ['Barspin', 'Tailwhip', 'X-up', 'Superman', 'No-hander', 'Tabletop', 'Can-can', 'Tuck']) {
    bikePose(data, air)
    const start = data.slice()
    for (let i = 0; i <= 60; i++) {
      bikePose(data, { ...air, trick, trickPhase: i / 60 })
      close(at(7, 0, 0.27), at(0, 0, 0.748, 0.061))
      assert.ok(data.every(Number.isFinite))
      for (const foot of [22,28])
        close(at(foot,0,.087,-.062), at(foot - 1,0,-.406,0))
      for (const id of [17, 18, 20, 21, 23, 24, 26, 27]) {
        assert.ok(Math.abs(new Vector3().setFromMatrixColumn(matrix(id), 1).length() - 1) < 0.03, trick)
      }
      if (i === 0 || i === 60) assert.ok(data.every((v, j) => Math.abs(v - start[j]) < 1e-5))
    }
    bikePose(data, { ...air, trick, trickPhase: 0.5 })
    if (trick === 'Barspin') assert.ok(at(19).distanceTo(at(4, bar, 0.061, 0.01)) > 0.6)
    if (trick === 'Tailwhip') assert.ok(at(1).z > at(2).z && at(22).distanceTo(at(10)) > 0.6)
    if (trick === 'X-up') assert.ok(at(19).x < at(25).x)
    if (trick === 'Superman') assert.ok(at(22).z < -1.4 && at(28).z < -1.4)
    if (trick === 'No-hander') assert.ok(at(19).distanceTo(at(25)) > 1.5)
    if (trick === 'Tabletop') assert.ok(at(1).x > 0.6)
    if (trick === 'Can-can') assert.ok(at(22).x > 0 && at(28).x > 0)
    if (trick === 'Tuck') assert.ok(at(16).y < start[16 * 16 + 13] - 0.1)
  }
})

test('the high grip keeps clear of the shoulder and helmet through a tabletop at any crank angle', () => {
  for (let k = 0; k < 24; k++) {
    let elbow
    for (let i = 0; i <= 60; i++) {
      bikePose(data, { ...air, crank: k * Math.PI / 12, trick: 'Tabletop', trickPhase: i / 60 })
      const next = at(18)
      if (elbow) assert.ok(elbow.distanceTo(next) < .055, 'continuous elbow arc')
      elbow = next
      const wrist = at(19, 0, .012, -.066)
      assert.ok(wrist.distanceTo(at(17)) > .12, 'grip stays clear of the shoulder')
      assert.ok(at(19).distanceTo(at(16)) > .24, 'glove clears the helmet')
      for (const id of [17, 18, 23, 24])
        assert.ok(Math.abs(new Vector3().setFromMatrixColumn(matrix(id), 1).length() - 1) < .03)
    }
  }
})

test('crossed sleeves stay in front of the torso and below the chin guard in an X-up', () => {
  for (const crank of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    for (const pitch of [-.4, 0, .4]) {
      for (let i = 0; i <= 60; i++) {
        bikePose(data, { ...air, trick: 'X-up', crank, pitch, trickPhase: i / 60 })
        for (const id of [17, 23]) {
          assert.ok(at(id+1).distanceTo(at(16)) > .20)
          assert.ok(at(id).distanceTo(at(id+2, 0, .012, -.066)) < .58)
          if (i === 30) {
            const shoulder = at(id).applyMatrix4(matrix(0).invert())
            const elbow = at(id+1).applyMatrix4(matrix(0).invert())
            assert.ok(elbow.z > shoulder.z)
          }
        }
      }
    }
  }
})

test('a missed landing releases an independent bike and drives the same outfit from the falling pilot', async t => {
  await preparePhysics()
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function () {
    const bytes = await readFile(new URL('../public/pilot.glb', import.meta.url))
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  })
  const pilot = await createPilot()
  const world = { height: () => 10, water: () => 0 }
  const b = { ...air, vx: 0, vz: 14, vy: -4, trick: 'Superman', trickPhase: 0.5 }
  const { origin } = bikePose(data, b)
  const initial = at(hip).add(origin)
  const wreck = releaseBike(data, origin, b, world.height, pilot)
  close(initial, pilot.root.position)
  const impact = new Impact(pilot, { ...b, world, bike: b, f: { speed: 14, vy: -4, yaw: Math.PI } })
  t.after(() => impact.dispose())
  wreck.attach(impact)
  assert.equal(impact.parts.length, 15)
  assert.equal(impact.bodies.length, 16)
  for (let i = 0; i < 360 && !impact.finished; i++) {
    impact.advance(1 / 60)
    wreck.advance(1 / 60, pilot, impact)
    close(at(hip).add(origin), pilot.root.position)
    assert.equal(pilot.root.visible, false)
    assert.ok(data.every(Number.isFinite))
  }
  assert.ok(impact.finished)
  assert.ok(at(hip).distanceTo(at(8)) > 1)
  for (const wheel of [1, 2]) assert.ok(Math.abs(at(wheel).add(origin).y - 10) < 0.5)
})
