import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Impact, preparePhysics } from '../src/impact.js'
import { createPilot } from '../src/pilot.js'
import { terrain } from '../src/world.js'

const world = terrain(true)
await preparePhysics()

// Node has no browser origin for relative URLs. Only replace transport, so
// the actual shipped GLB is parsed by Three and rigged by the game.
async function loadPilot(t) {
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
    assert.equal(url, './pilot.glb')
    const bytes = await readFile(new URL('../public/pilot.glb', import.meta.url))
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  })
  return createPilot()
}

function pose(pilot) {
  return Object.values(pilot.joints).map((node) => [
    ...node.position.toArray(),
    ...node.quaternion.toArray(),
    ...node.scale.toArray(),
  ])
}

async function crash(t, z) {
  const pilot = await loadPilot(t)
  const idle = pose(pilot)
  const y = Math.max(world.height(0, z), 0) + 0.38
  const f = { speed: 53, vy: -34, yaw: 0 }
  const run = { world, x: 0, y, z, f, speed: Math.hypot(f.speed, f.vy) }
  const { root, joints } = pilot
  root.position.set(0, y, z)
  root.rotation.set(-0.36, 0, -0.19)
  pilot.update({ flight: 1, spread: 1, bank: 0.19 })
  const impact = new Impact(pilot, run)
  t.after(() => impact.dispose())
  assert.equal(impact.parts.length, 15)
  assert.equal(impact.parts.filter((p) => p.parent).length, 14)
  const initial = joints.Pelvis.quaternion.clone()
  const joint = new Vector3()
  let tumble = 0
  let splashes = 0
  let clearance = Infinity
  let speedAtHalfSecond
  for (let i = 0; i < 360 && !impact.finished; i++) {
    impact.advance(1 / 60)
    if (i === 29) speedAtHalfSecond = impact.speed
    if (impact.splash) splashes++
    const p = root.position
    clearance = Math.min(clearance, p.y - Math.max(0, world.height(p.x, p.z)))
    tumble = Math.max(tumble, initial.angleTo(joints.Pelvis.quaternion))
    assert.ok(impact.speed >= 0 && impact.speed < run.speed * 1.5, 'bounded impact speed')
    assert.ok(impact.center.toArray().every(Number.isFinite))
    for (const { body, node, parent } of impact.parts) {
      assert.ok(Math.abs(node.quaternion.lengthSq() - 1) < 1e-5, node.name)
      if (!parent) continue
      // Check actual rigid-body pivots, not just the rendered hierarchy.
      joint.copy(node.position).applyQuaternion(parent.rotation()).add(parent.translation())
      assert.ok(joint.distanceTo(body.translation()) < 0.06, node.name + ' separated')
      joint.copy(body.translation()).sub(impact.pelvis.translation())
      assert.ok(joint.length() < 1.2, node.name + ' beyond anatomical reach')
    }
  }
  assert.equal(impact.finished, true)
  assert.ok(impact.speed < 1, 'body settled')
  for (const panel of joints.Pelvis.children.filter((o) => o.geometry?.attributes.uv)) {
    assert.ok(panel.geometry.attributes.position.array.every(Number.isFinite))
    assert.ok(panel.geometry.attributes.normal.array.every(Number.isFinite))
  }
  pilot.update()
  assert.deepEqual(pose(pilot), idle, 'all joints return to their pre-flight transforms')
  return { tumble, splashes, clearance, speedAtHalfSecond, water: impact.water, y: root.position.y }
}

test('high-speed terrain impact tumbles without tunnelling or breaking the rig', async (t) => {
  const result = await crash(t, -2300)
  assert.ok(result.tumble > Math.PI / 2)
  assert.ok(result.clearance > -0.05)
  assert.equal(result.water, false)
  assert.equal(result.splashes, 0)
})

test('fjord entry decelerates, submerges and resurfaces under buoyancy', async (t) => {
  const result = await crash(t, -1000)
  assert.equal(result.water, true)
  assert.equal(result.splashes, 1)
  assert.ok(result.speedAtHalfSecond < 5)
  assert.ok(result.clearance < -0.1 && result.clearance > -2)
  assert.ok(Math.abs(result.y) < 0.25)
})

test('a moving carriage deflects the pilot sideways at the viaduct', async (t) => {
  const { Scene } = await import('three')
  const { addBridge } = await import('../src/bridge.js')
  const bridge = addBridge(new Scene(), world)
  // The first car is centred on x = -1350 at this instant.
  bridge.update(510 / 18)
  const pilot = await loadPilot(t)
  const run = {
    world,
    x: -1350,
    y: 418.4,
    z: -1198,
    f: { speed: 42, vy: -5, yaw: 0 },
    speed: Math.hypot(42, 5),
  }
  pilot.root.position.set(run.x, run.y, run.z)
  pilot.update({ flight: 1, spread: 1 })
  const impact = new Impact(pilot, run, [bridge])
  t.after(() => impact.dispose())
  let hitX = 0
  for (let i = 0; i < 45; i++) {
    impact.advance(1 / 60)
    hitX = Math.max(hitX, impact.center.x - run.x)
    assert.ok(impact.center.z > -1199, 'carriage blocks forward travel')
    assert.ok(impact.center.toArray().every(Number.isFinite))
  }
  assert.ok(hitX > 0.1, 'moving train transfers lateral momentum')
})

test('banked cliff strike keeps the leading glove outside the rock and every joint attached', async (t) => {
  const pilot = await loadPilot(t)
  const x = 0,
    z = -4.5,
    y = world.height(x, z) + 0.38
  const f = { speed: 56, vy: -20, yaw: 1.86 }
  const run = { world, x, y, z, contactY: y, f, speed: Math.hypot(f.speed, f.vy) }
  pilot.root.position.set(x, y, z)
  pilot.root.rotation.set(Math.atan2(f.vy, f.speed) + 0.17, -f.yaw, -0.08, 'YXZ')
  pilot.update({ flight: 1, spread: 1, bank: 0.08 })
  const impact = new Impact(pilot, run, [])
  t.after(() => impact.dispose())
  const p = new Vector3()
  function check() {
    for (const { body, node, parent } of impact.parts) {
      p.copy(body.worldCom()).add(impact.origin)
      assert.ok(p.y > world.height(p.x, p.z), node.name + ' crossed the cliff')
      assert.ok(p.copy(body.angvel()).length() <= 38.01, node.name + ' spun out')
      if (!parent) continue
      p.copy(node.position).applyQuaternion(parent.rotation()).add(parent.translation())
      assert.ok(p.distanceTo(body.translation()) < 0.025, node.name + ' separated')
    }
  }
  check()
  for (let i = 0; i < 4; i++) impact.advance(0.12, check)
  assert.ok(impact.center.x > 4, 'retains tangential momentum')
  assert.ok(impact.speed < run.speed)
})

test('replay callbacks see identical fixed-step motion across variable render intervals', async (t) => {
  const pilot = await loadPilot(t)
  function trace(intervals) {
    const y = world.height(0, -2300) + 0.38
    const f = { speed: 53, vy: -34, yaw: 0 }
    pilot.root.position.set(0, y, -2300)
    pilot.root.rotation.set(-0.36, 0, -0.19, 'YXZ')
    pilot.update({ flight: 1, spread: 1, bank: 0.19 })
    const impact = new Impact(pilot, {
      world,
      x: 0,
      y,
      z: -2300,
      f,
      speed: Math.hypot(f.speed, f.vy),
    })
    const result = []
    try {
      for (const delta of intervals)
        impact.advance(delta, (state) => {
          assert.equal(state, impact)
          if (state.steps % 3 !== 0) return
          state.sync()
          result.push([
            state.time,
            ...state.center.toArray(),
            ...pilot.joints.Torso.quaternion.toArray(),
          ])
        })
    } finally {
      impact.dispose()
    }
    return result
  }
  const fixed = trace(Array(72).fill(1 / 60))
  const variable = trace(Array(6).fill([0.011, 0.136, 0.022, 0.031]).flat())
  assert.ok(fixed.length > 40)
  assert.deepEqual(variable, fixed)
})
