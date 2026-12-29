import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Impact, preparePhysics } from '../src/impact.js'
import { createPilot } from '../src/pilot.js'
import { FlightTape } from '../src/replay.js'
import { scenery, world } from './mountain.js'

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
  const result = await crash(t, -4700)
  assert.ok(result.tumble > Math.PI / 2)
  assert.ok(result.clearance > -0.05)
  assert.equal(result.water, false)
  assert.equal(result.splashes, 0)
})

test('fjord entry decelerates, submerges and resurfaces under buoyancy', async (t) => {
  const result = await crash(t, -5300)
  assert.equal(result.water, true)
  assert.equal(result.splashes, 1)
  assert.ok(result.speedAtHalfSecond < 5)
  assert.ok(result.clearance < -0.1 && result.clearance > -2)
  assert.ok(Math.abs(result.y) < 0.25)
})

test('balloon cloth rebounds and a basket takes the blow, then both falls replay to the ground', async (t) => {
  const pilot = await loadPilot(t)
  const f = { time: 2, yaw: 0, speed: 56, vy: -12 }
  const run = { world: { height: () => 2700 }, x: 120, y: 3440, z: 4470, f, speed: Math.hypot(f.speed, f.vy) }
  for (const kind of ['fabric', 'basket']) {
    pilot.root.position.set(run.x, run.y, run.z)
    pilot.root.rotation.set(-0.23, 0, 0)
    pilot.update({ flight: 1, spread: 1 })
    const hit = new Impact(pilot, run, [], { kind, nx: 0, ny: 0, nz: 1, speed: 56 })
    t.after(() => hit.dispose())
    const vz = hit.pelvis.linvel().z
    assert.ok(kind === 'fabric' ? vz < 0 : vz > 0 && vz < 9, kind + ' initial response ' + vz)
    const tape = new FlightTape()
    tape.record(run, true)
    tape.capture(hit, true)
    const capture = (impact) => tape.capture(impact)
    if (kind === 'fabric') {
      const start = hit.center.z
      hit.advance(0.25, capture)
      assert.ok(hit.center.z < start - 0.5, 'the pilot moves into the dent')
      hit.advance(0.34, capture)
      assert.ok(hit.center.z > start && hit.pelvis.linvel().z > 20, 'the cloth returns the pilot')
    }
    hit.advance(5, capture)
    assert.ok(!hit.finished && hit.center.y > 3200)
    assert.ok(hit.pelvis.linvel().y < -25)
    for (let i = 0; i < 300 && !hit.finished; i++) hit.advance(0.1, capture)
    assert.ok(hit.finished && hit.speed < 1)
    assert.ok(hit.center.y > 2699.9 && hit.center.y < 2701)
    if (kind === 'fabric') assert.ok(hit.center.z - run.z > 112, 'out of the initial terrain patch')
    tape.capture(hit, true)
    assert.ok(tape.sample(tape.contact + 6).y > 3100)
    assert.ok(tape.sample(tape.duration).y < 2701)
    assert.ok(tape.sample(tape.duration).poseA.every(Number.isFinite))
    assert.deepEqual(tape.strike, { kind, speed: 56 })
    tape.reset()
    assert.equal(tape.strike, null)
  }
})

test('a glancing hit on a balloon crown clears the envelope and splashes into the lake below', async (t) => {
  const pilot = await loadPilot(t)
  const f = { speed: 55, vy: -26, yaw: 0 }
  const run = {
    world: { height: () => 80 }, sea: (x, z) => z < -112 ? 100 : 0,
    x: 0, y: 330, z: 0, f, speed: Math.hypot(f.speed, f.vy),
  }
  pilot.root.position.set(0, run.y, 0)
  pilot.update({ flight: 1, spread: 1 })
  const hit = new Impact(pilot, run, [], { kind: 'fabric', nx: 0, ny: 1, nz: 0 })
  t.after(() => hit.dispose())
  hit.advance(0.8)
  assert.ok(hit.center.y > run.y + 3 && hit.center.z < -10)
  for (let i = 0; i < 200 && !hit.finished; i++) hit.advance(0.1)
  assert.ok(hit.finished && hit.water)
  assert.equal(hit.sea, 100)
  assert.ok(Math.abs(hit.center.y - hit.sea) < 0.5)
})

test('a strike on the leg of an arch stops the pilot at the rock face', async (t) => {
  const { stone } = await scenery(0),
    arch = stone.arches[0],
    pilot = await loadPilot(t)
  // Straight at the left leg, from ten metres in front of the rock.
  const u = arch.shape.half[0] * 0.62 * arch.scale
  const at = (w) => [arch.x + arch.cos * u + arch.sin * w, arch.z - arch.sin * u + arch.cos * w]
  let w = -40
  const y = arch.y + 11
  while (!stone.solid(at(w)[0], y, at(w)[1])) w += 0.1
  assert.ok(w < 10, 'found the face')
  const [x, z] = at(w - 0.4),
    yaw = Math.atan2(arch.sin, -arch.cos)
  const run = { world, x, y, z, f: { speed: 42, vy: -5, yaw }, speed: Math.hypot(42, 5) }
  pilot.root.position.set(x, y, z)
  pilot.root.rotation.set(-0.1, -yaw, 0, 'YXZ')
  pilot.update({ flight: 1, spread: 1 })
  const impact = new Impact(pilot, run, [stone])
  t.after(() => impact.dispose())
  for (let i = 0; i < 90; i++) {
    impact.advance(1 / 60)
    const c = impact.center,
      deep = (c.x - x) * arch.sin + (c.z - z) * arch.cos
    assert.ok(deep < 4, 'went through the rock')
    assert.ok(c.toArray().every(Number.isFinite))
  }
  assert.ok(impact.center.y < y, 'slides down the face')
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
    const y = world.height(0, -4700) + 0.38
    const f = { speed: 53, vy: -34, yaw: 0 }
    pilot.root.position.set(0, y, -4700)
    pilot.root.rotation.set(-0.36, 0, -0.19, 'YXZ')
    pilot.update({ flight: 1, spread: 1, bank: 0.19 })
    const impact = new Impact(pilot, {
      world,
      x: 0,
      y,
      z: -4700,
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

test('a predicted impact reuses exact rows, and moving a practice crash cannot overwrite a live collider', async t => {
  const { Run } = await import('../src/run.js')
  const pilot = await loadPilot(t)
  let samples = 0
  const run = new Run({ height: (x) => { samples++; return 20 + x * 0.01 } })
  run.reset({ x: 0, z: 0, yaw: 0, air: 4 })
  run.f.vy = -38
  run.f.time = 2
  while (run.mode === 'air') {
    run.step(1 / 120)
    if (run.mode === 'air') Impact.prepare(run)
  }
  assert.equal(run.mode, 'crashed')
  const p = run.impactPatch
  assert.equal(p.x, run.x)
  assert.equal(p.z, run.z)
  assert.equal(p.y, run.contactY)
  assert.ok(p.ready > 0)
  samples = 0
  const first = new Impact(pilot, run)
  t.after(() => first.dispose())
  assert.ok(samples < 141 * 141)
  const positions = first.ground.vertices(), faces = first.ground.indices()
  assert.equal(faces.length, 39200 * 3)
  run.x += 50
  samples = 0
  const second = new Impact(pilot, run)
  t.after(() => second.dispose())
  assert.ok(samples >= 141 * 141)
  assert.deepEqual(first.ground.vertices(), positions)
  assert.deepEqual(second.ground.indices(), faces)
  assert.notEqual(second.ground.vertices()[1], positions[1])
})
