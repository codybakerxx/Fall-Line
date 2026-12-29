import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PerspectiveCamera, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { FlightTape, frameReplay, views } from '../src/replay.js'
import { world } from './mountain.js'
import { Run } from '../src/run.js'
import { Impact, preparePhysics } from '../src/impact.js'
import { createPilot } from '../src/pilot.js'
import { pilotShadow } from '../src/shadow.js'

async function pilotRig(t) {
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function () {
    const bytes = await readFile(new URL('../public/pilot.glb', import.meta.url))
    return this.parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      '',
    )
  })
  return createPilot()
}

test('long tape scrubs both ways across page boundaries and retains a splash between solver ticks', () => {
  const tape = new FlightTape()
  const run = { x: 0, y: 3, z: 7, speed: 65, f: {} }
  for (let i = 0; i < 9000; i++) {
    run.x = i
    run.f.time = i / 30
    run.f.roll = i * 0.122334455
    tape.record(run)
  }
  const page = tape.frames.blocks[0]
  for (const i of [8959, 384, 127, 511, 255]) {
    const at = tape.sample((i + 0.5) / 30)
    assert.ok(Math.abs(at.x - i - 0.5) < 1e-9)
    assert.ok(Math.abs(at.roll - (i + 0.5) * 0.122334455) < 1e-10)
  }
  const body = { rotation: () => ({ x: 0, y: 0, z: 0, w: 1 }) }
  const hit = { parts: [{ body }], origin: new Vector3(), pelvis: { translation: () => run }, speed: 4, time: 0 }
  tape.capture(hit, true)
  hit.water = true
  hit.sea = 3
  for (let i = 1; i < 840; i++) {
    hit.time = i / 180
    tape.capture(hit, i === 839)
  }
  assert.equal(tape.splash.t, tape.contact + 1 / 180)
  assert.equal(tape.hits.time(1), tape.splash.t)
  assert.equal(tape.duration, tape.contact + hit.time)
  const crossing = tape.sample((tape.hits.time(127) + tape.hits.time(128)) / 2)
  assert.notEqual(crossing.poseA.buffer, crossing.poseB.buffer)
  assert.equal(crossing.poseB[3], 1)
  tape.reset()
  assert.equal(tape.hits.poses.length, 1)
  assert.equal(tape.frames.blocks.length, 1)
  assert.equal(tape.frames.blocks[0], page)
  assert.equal(tape.sample(0), null)
})

test('helmet view defers hidden cloth until a shadow or visible camera needs it', async (t) => {
  const pilot = await pilotRig(t)
  const wing = pilot.joints.Pelvis.children.find(o => o.name === 'Arm wing')
  const attribute = wing.geometry.attributes.position
  const shadow = pilotShadow({ getRenderTarget() {}, setRenderTarget() {}, render() {} }, pilot, { height: () => 0 })
  const state = { flight: 1, spread: 1, bank: 0.27, time: 17, airspeed: 55 }
  pilot.root.visible = false
  pilot.root.position.y = 50
  const before = attribute.version
  pilot.update(state)
  shadow.draw()
  assert.equal(attribute.version, before)
  pilot.root.position.y = 10
  shadow.draw()
  assert.ok(attribute.version > before)
  assert.equal(pilot.root.visible, false)
  const seen = attribute.array.slice()
  pilot.update({ ...state, airspeed: 9 })
  pilot.root.visible = true
  pilot.lod(4)
  assert.notDeepEqual(attribute.array, seen)
})
function record(safe) {
  const run = new Run(world),
    tape = new FlightTape()
  for (let i = 0; i < 900 && !run.ready; i++) run.step(1 / 120, { forward: 1 })
  assert.equal(run.action(), true)
  tape.reset(54)
  tape.record(run)
  for (let i = 0; i < 30000 && run.mode === 'air'; i++) {
    run.step(1 / 120, { turn: safe && run.f.chute > 0.9 && run.clearance > 60 ? 0.7 : 0 })
    if (safe && run.z < -4330 && !run.f.opening) run.action()
    tape.record(run, run.mode !== 'air')
  }
  return { run, tape }
}

test('a canopy landing replays both ways without affecting the result', () => {
  const { run, tape } = record(true)
  assert.equal(run.mode, 'landed')
  assert.ok(tape.deploy > 20 && tape.deploy < tape.duration)
  assert.equal(tape.sample(-1).t, 0)
  assert.equal(tape.sample(999).t, tape.duration)
  const t = 30.015,
    frame = tape.sample(t)
  assert.equal(frame.clock, 54 + t)
  assert.equal(frame.flight, 1)
  assert.equal(tape.sample(tape.duration).chute, 1)
  assert.deepEqual(tape.sample(t), frame)
  assert.equal(run.mode, 'landed')
  assert.equal(tape.contact, null)
  assert.ok(tape.frames.length <= Math.ceil(tape.duration * 30) + 1)
  tape.reset()
  assert.equal(tape.sample(0), null)
  assert.equal(tape.deploy, null)
})

test('all camera angles track the pilot and clear the launch slope', () => {
  const { run, tape } = record(false)
  const camera = new PerspectiveCamera()
  for (const aspect of [0.46, 1.8]) {
    camera.aspect = aspect
    for (let k = 0; k < views.length; k++)
      for (const t of [0, 0.96, 5, 17, 45, 90]) {
        const s = tape.sample(t)
        frameReplay(camera, s, k, 0.13, 0.04, (x, z) => run.floor(x, z))
        assert.ok(camera.position.y >= run.floor(camera.position.x, camera.position.z))
        const aim = new Vector3(s.x, s.y + 0.13, s.z).project(camera)
        assert.ok(Math.hypot(aim.x, aim.y) < 0.001)
      }
  }
})

test('seeking across impact reproduces the simulated pilot and leaves live physics intact', async (t) => {
  await preparePhysics()
  const { run, tape } = record(false)
  assert.equal(run.mode, 'crashed')
  const pilot = await pilotRig(t)
  tape.show(pilot, tape.sample(tape.duration))
  const hit = new Impact(pilot, run)
  t.after(() => hit.dispose())
  tape.capture(hit, true)
  hit.advance(0.83, (s) => tape.capture(s))
  tape.capture(hit, true)
  const at = tape.duration
  const q = Object.values(pilot.joints).map((n) => n.quaternion.clone())
  const impactPos = pilot.root.position.clone()
  hit.advance(0.5, (s) => tape.capture(s))
  const live = pilot.root.position.clone()
  assert.ok(tape.hits.length > 40)
  for (let i = 0; i < 3; i++) {
    tape.show(pilot, tape.sample(25))
    assert.ok(pilot.root.position.distanceTo(impactPos) > 100)
    tape.show(pilot, tape.sample(at - 0.007))
    tape.show(pilot, tape.sample(at))
    assert.ok(impactPos.distanceTo(pilot.root.position) < 1e-5)
    Object.values(pilot.joints).forEach((n, j) =>
      assert.ok(n.quaternion.angleTo(q[j]) < 0.0001, n.name),
    )
  }
  hit.sync()
  assert.ok(pilot.root.position.distanceTo(live) < 1e-5)
  assert.equal(run.mode, 'crashed')
})

test('the replay camera stays just above the fjord when the pilot briefly submerges', () => {
  const cam = new PerspectiveCamera()
  const shot = { x: 0, y: -1.45, z: -1000, yaw: 0, chute: 0, hit: true }
  frameReplay(cam, shot, 0, 0, 0, () => 0)
  assert.ok(cam.position.y > 0.2 && cam.position.y < 4)
  const p = new Vector3(0, 0, -1000).project(cam)
  assert.ok(Math.abs(p.y) < 0.22)
})

test('the replay of a long fall clears a steep riverbank without entering the helmet', () => {
  const camera = new PerspectiveCamera()
  const shot = { x: 0, y: 2702.98, z: 0, yaw: 0, chute: 0, hit: true }
  const bank = (x, z) => 2703 + 1.2 * z
  frameReplay(camera, shot, 0, 0, 0, bank, null, 2703)
  const p = camera.position
  assert.ok(p.distanceTo(new Vector3(0, 2703, 0)) > 3)
  assert.ok(p.y > bank(p.x, p.z) + 0.2)
})

test('wing pressure changes the cloth without moving the fixed limb anchors', async (t) => {
  const pilot = await pilotRig(t)
  const state = { flight: 1, spread: 1, bank: 0.35, time: 15 }
  pilot.update({ ...state, airspeed: 14 })
  const root = pilot.joints.Pelvis
  const wing = root.children.find((o) => o.name === 'Arm wing')
  const slow = wing.geometry.attributes.position.array.slice()
  const glove = pilot.joints.GloveL.getWorldPosition(new Vector3())
  pilot.update({ ...state, airspeed: 50 })
  const fast = wing.geometry.attributes.position.array
  let peak = 0
  for (let i = 0; i < fast.length; i++) peak = Math.max(peak, Math.abs(fast[i] - slow[i]))
  assert.ok(peak > 0.01 && peak < 0.08)
  assert.ok(glove.distanceTo(pilot.joints.GloveL.getWorldPosition(new Vector3())) < 1e-6)
})

test('replay interpolates unwrapped stunt attitude, wing load and sound on both sides of inversion', () => {
  const tape = new FlightTape()
  const run = new Run(world)
  for (let i = 0; i < 900 && !run.ready; i++) run.step(1 / 120, { forward: 1 })
  assert.ok(run.action())
  tape.record(run, true)
  for (let i = 0; i < 1500; i++) {
    run.step(1 / 120, {
      forward: i >= 800 && i < 1100 ? 1 : i >= 540 && i < 580 ? -1 : 0,
      turn: (i >= 240 && i < 265) || (i >= 800 && i < 1100) ? 1 : 0,
      stunt: (i >= 240 && i < 265) || (i >= 540 && i < 580) || (i >= 800 && i < 1100),
    })
    tape.record(run)
  }
  assert.equal(tape.sample(0).walk, run.exitStride)
  assert.ok(Math.abs(tape.sample(4).roll - Math.PI * 2) < 1e-5)
  assert.ok(Math.abs(tape.sample(6).roll - Math.PI * 3) < 1e-5)
  assert.ok(Math.abs(tape.sample(7.8).stuntRate) > 6)
  let prev = 0
  for (let t = 0; t < 11; t += 1 / 120) {
    const x = tape.sample(t)
    assert.ok(Math.abs(prev - x.roll) < 0.15)
    prev = x.roll
  }
})
