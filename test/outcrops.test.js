import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { Raycaster, Scene, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { addBridge } from '../src/bridge.js'
import { forest } from '../src/flora.js'
import { Impact, preparePhysics } from '../src/impact.js'
import { addLandmarks } from '../src/landmarks.js'
import { addOutcrops } from '../src/outcrops.js'
import { createPilot } from '../src/pilot.js'
import { Run } from '../src/run.js'
import { terrain, starts } from '../src/world.js'

const world = terrain(true)
const rockScene = new Scene()
const crags = addOutcrops(rockScene, world)
const townScene = new Scene()
const woods = forest(world, crags.ledges)
const rail = addBridge(townScene, world)
const town = addLandmarks(townScene, world)
const blocked = (x, y, z) =>
  crags.collide(x, y, z) || woods.collide(x, y, z) || rail.collide(x, y, z) || town.collide(x, y, z)

// Inputs only, in 120 Hz ticks after the leap. Steer left into each slot,
// unwind, pull back through the exit turn, then level off for the approach.
// The two arcs include the lost height from steering and a little recovery.
const routes = [
  {
    name: 'Split skerry',
    gate: [-94, 398, -1250],
    taps: [1920, 2640, 3600],
    duration: 34,
    flare: 34,
  },
  {
    name: 'The keyhole',
    gate: [-1445, 457, -786],
    taps: [1080, 1800, 2580],
    duration: 34,
    flare: 34,
  },
  {
    name: 'High portal',
    gate: [1251, 631, -1270],
    taps: [2520, 3120, 3720],
    duration: 45,
    flare: 22,
  },
]

for (const [i, { name, gate, taps, duration, flare }] of routes.entries()) {
  test(name + ' · thread the gap with steering and flare, then fly home', () => {
    const run = new Run(world, blocked)
    run.reset(i)
    for (let k = 0; k < 480; k++) run.step(1 / 120, { forward: 1 })
    assert.ok(run.action())
    const [left, straight, right] = taps
    let crossed = false
    for (let k = 0; k < 16000 && run.mode === 'air'; k++) {
      const hold = (start) => k >= start && k < start + duration
      const turn =
        hold(left) || hold(right + straight - left) ? -1 : hold(straight) || hold(right) ? 1 : 0
      rail.update(k / 120)
      run.step(1 / 120, { turn, forward: k >= right && k < right + flare ? -1 : 0 })
      if (!crossed && run.z <= gate[2]) {
        assert.ok(Math.hypot(run.x - gate[0], run.y - gate[1]) < 8, 'passed inside the opening')
        crossed = true
      }
      if (run.z < -1200 && !run.f.opening && run.clearance < 145) run.action()
    }
    assert.ok(crossed)
    assert.equal(run.mode, 'landed', run.reason)
    assert.ok(Math.hypot(run.x - starts[i].x, run.z - starts[i].lz) < 35, 'target landing')
  })
  test(name + ' · rendered walls and collision surfaces line up on both sides of the opening', () => {
    const rock = rockScene.getObjectByName(name),
      g = rock.geometry
    const center = new Vector3(...gate)
    const dirs = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, -1, 0],
    ]
    if (i > 0) dirs.push([0, 1, 0])
    crags.update({ position: new Vector3(4000, 1000, -3800) })
    const cheap = g.drawRange.count
    assert.ok(!crags.collide(...gate))
    crags.update({ position: center })
    assert.ok(g.drawRange.count > cheap * 3)
    for (const dir of dirs) {
      const ray = new Raycaster(center, new Vector3(...dir))
      const hit = ray.intersectObject(rock, false)[0]
      assert.ok(hit?.distance > 15 && hit.distance < 115)
      if (dir[1] === -1) {
        assert.ok(Math.abs(crags.floor(...gate) - hit.point.y) < 0.001, 'reads the sill in the gap')
      }
      if (dir[1] === 1) {
        assert.ok(crags.floor(center.x, 1100, center.z) > hit.point.y, 'reads the roof from above')
      }
      assert.ok(crags.collide(...hit.point.toArray()))
      assert.ok(!crags.collide(...hit.point.clone().addScaledVector(hit.face.normal, 2).toArray()))
      crags.update({ position: new Vector3(4000, 1000, -3800) })
      assert.ok(crags.collide(...hit.point.toArray()), 'collision remains on the full surface')
      crags.update({ position: center })
    }
  })
}

test('all rock batches use closed two-sided collision volumes and indexed LODs', () => {
  assert.equal(rockScene.children.length, 10)
  assert.ok(crags.ledges.length > 100)
  assert.equal(crags.floor(0, 1040, 0), -Infinity)
  assert.deepEqual(crags.getColliders(0, 1040, 0), [])
  for (const { geometry: g } of rockScene.children) {
    const edgeBalance = new Map()
    const index = g.index.array,
      n = g.attributes.position.count
    const count = g.drawRange.start || g.drawRange.count
    for (const [start, end] of [
      [0, count],
      [count, index.length],
    ]) {
      for (let k = start; k < end; k += 3) {
        for (let i = 0; i < 3; i++) {
          const a = index[k + i],
            b = index[k + ((i + 1) % 3)]
          const key = Math.min(a, b) * n + Math.max(a, b)
          edgeBalance.set(key, (edgeBalance.get(key) || 0) + Math.sign(a - b))
        }
      }
      assert.ok([...edgeBalance.values()].every((x) => x === 0))
      edgeBalance.clear()
    }
  }
})

test('a fast strike on the sea stack tumbles down the same wall in Rapier', async (t) => {
  await preparePhysics()
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function () {
    const bytes = await readFile(new URL('../public/pilot.glb', import.meta.url))
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  })
  const pilot = await createPilot()
  const x = -50,
    y = 406
  let z = -1120
  while (!crags.collide(x, y, z) && z > -1280) z -= 0.5
  assert.ok(z > -1280)
  const f = { speed: 56, vy: -21, yaw: 0 }
  const run = { world, x, y, z, f, speed: Math.hypot(f.speed, f.vy) }
  pilot.root.position.set(x, y, z)
  pilot.root.rotation.set(-0.2, 0, 0, 'YXZ')
  pilot.update({ flight: 1, spread: 1 })
  const hit = new Impact(pilot, run, [crags])
  t.after(() => hit.dispose())
  for (let i = 0; i < 60; i++) hit.advance(1 / 60)
  assert.ok(hit.speed < run.speed * 0.66, 'the contact absorbed the incoming velocity')
  assert.ok(hit.center.z > z - 2, 'no tunnelling into the stack')
  assert.ok(hit.center.y < y - 3, 'the body falls down the face')
})
