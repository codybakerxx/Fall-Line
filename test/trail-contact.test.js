import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Builder, DIRT, dirt } from '../src/build.js'
import { bodyPitch, bodyRoll } from '../src/flight.js'
import { Impact, preparePhysics } from '../src/impact.js'
import { createPilot } from '../src/pilot.js'
import { planResort, touch } from '../src/resort.js'
import { Run } from '../src/run.js'
import { Site } from '../src/solids.js'
import { trailSurface } from '../src/trail.js'
import { places, world } from './mountain.js'

const plan = planResort(places, world)
const built = touch(plan)
const travel = Object.assign(built.offLift, { sweep: built.sweep, flyby: built.flyby })
const { trail } = built
const dt = 1 / 120,
  sprint = { forward: 1, run: true }
const barn = plan.solids.find(o => o.x === 632.23 && o.ridge?.filled)
const site = new Site(plan.built, barn.x, barn.y, barn.z, Math.atan2(barn.sin, barn.cos))
const roof = plan.solids.find(o => o.x === barn.x && o.ridge && !o.ridge.filled)
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b)

function start(x, z, yaw) {
  const run = new Run(world, travel)
  run.trail = trail
  run.deck = built.level
  run.reset({ x, z, yaw, foot: true })
  return run
}

test('the tread, sides and bank of every bike feature support the exact drawn triangles', () => {
  let checked = 0,
    expected = 0
  for (const route of places.trails) for (const [kind] of route.features) expected += kind === 'jump' ? 16 * 3 * 2 : 12 * 2 * 2
  for (const { p, s, i } of plan.chunks) {
    if (s[2] !== DIRT) continue
    for (let k = 0; k < i.length; k += 3) {
      const a = i[k] * 3,
        b = i[k + 1] * 3,
        c = i[k + 2] * 3
      if (s[a + 2] !== DIRT) continue
      const center = j => (p[a + j] + p[b + j] + p[c + j]) / 3
      const x = center(0),
        y = center(1),
        z = center(2)
      assert.ok(trail(x, z) >= y - 1e-6, 'missing trail face at ' + [x, z])
      checked++
    }
  }
  assert.equal(checked, expected)
  assert.equal(trail(0, 0), -Infinity)
})

test('a sprint over the 1,407 m jump follows both ramps and a jump lands on the tabletop', () => {
  const x = -355.32,
    z = -1752.58,
    yaw = 1.0932266034266718
  const run = start(x - 6 * Math.sin(yaw), z + 6 * Math.cos(yaw), yaw)
  let rise = 0
  for (let i = 0; i < 330; i++) {
    run.step(dt, sprint)
    assert.equal(run.mode, 'walk')
    const bed = world.height(run.x, run.z)
    close(run.y - 0.96, Math.max(bed, trail(run.x, run.z)))
    rise = Math.max(rise, run.y - 0.96 - bed)
  }
  assert.ok(rise > 1.17)
  assert.ok(Math.hypot(run.x - x, run.z - z) > 10)
  run.moveTo({ x, z, yaw })
  run.jump(1)
  for (let i = 0; i < 150; i++) run.step(dt)
  assert.equal(run.mode, 'walk')
  close(run.y - 0.96, trail(x, z))
  close(run.clearance, 0)
})

test('a low pass catches the lip between clear endpoints, including across a grid boundary', () => {
  const b = new Builder(),
    lip = trailSurface()
  b.face(
    [
      [-1, 10, 0],
      [1, 10, 0],
      [1, 9, -0.2],
      [-1, 9, -0.2],
    ],
    dirt,
    DIRT,
  )
  b.face(
    [
      [-1, 9, 0.2],
      [1, 9, 0.2],
      [1, 10, 0],
      [-1, 10, 0],
    ],
    dirt,
    DIRT,
  )
  lip.add(b, 0)
  close(lip.sweep(0, 9.9, 0.25, 0, 9.9, -0.25), 0.46)
  const run = new Run({ height: () => 4 })
  run.trail = lip
  run.moveTo({ x: 0, z: 0.25, yaw: 0 })
  run.fallIn(0)
  run.y = 10.28
  Object.assign(run.f, { time: 3, flight: 1, spread: 1, vy: 0, speed: 60 })
  run.step(dt)
  assert.equal(run.mode, 'crashed')
  assert.ok(run.z > 0 && run.z < 0.04)
})

test('the spire catches a fast crossing on each face and leaves the air beside its tip clear', () => {
  const o = plan.solids.find(o => o.pyramid)
  const point = (u, h, v) => [o.x + u * o.cos + v * o.sin, o.y + h, o.z - u * o.sin + v * o.cos]
  const height = o.top - o.y
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (const f of [0.15, 0.5, 0.99]) {
      const h = height * f, r = (1 - f) * o.w
      const line = offset => built.sweep(...point(4 * a - offset * b, h, 4 * b + offset * a),
        ...point(-4 * a - offset * b, h, -4 * b + offset * a))
      close(line(0), (4 - r) / 8)
      assert.equal(line(r + 0.01), null)
      assert.equal(built.collide(...point((r - 0.01) * a, h, (r - 0.01) * b)), true)
      assert.equal(built.collide(...point((r + 0.01) * a, h, (r + 0.01) * b)), false)
      close(built.floor(...point(r * a, height + 1, r * b)), o.y + h)
    }
  }
  const spire = built.getColliders(o.x, o.top, o.z, 1).find(c => c.vertices?.length === 15)
  assert.deepEqual([...spire.vertices.slice(0, 3)], [0, 0, 0])
  assert.equal(spire.indices.length, 18)
})

test('a spread arm clips the steeple while a wider pass clears on either side', () => {
  const o = plan.solids.find(o => o.pyramid)
  for (const side of [-1.5, -0.5, 0, 0.5, 1.5]) {
    const r = start(o.x + side, o.z + 10, 0)
    r.fallIn(0)
    Object.assign(r, { y: o.top - 0.64, speed: 120 })
    Object.assign(r.f, { yaw: 0, speed: 120, vy: 0, time: 3, flight: 1, spread: 1, pitch: 0 })
    for (let i = 0; i < 25 && r.mode === 'air'; i++) r.step(dt, {})
    if (Math.abs(side) < 1) {
      assert.equal(r.mode, 'crashed')
      assert.ok(r.z > o.z && r.z < o.z + 1.6)
    } else {
      assert.equal(r.mode, 'air')
      assert.ok(r.z < o.z - 10)
    }
  }
})

test('the barn has solid gables, a pitched roof and space under the overhang', () => {
  const [x, z] = site.world(0, barn.d - 0.05)
  assert.ok(built.collide(x, barn.top - 0.1, z))
  for (const side of [-1, 1]) {
    const u = side * (barn.w + 0.5)
    const [x, z] = site.world(u, 0)
    const top = roof.top - Math.abs(u) * 0.54
    close(built.level(x, z, Infinity), top)
    close(built.floor(x, top + 1, z), top)
    assert.equal(built.level(x, z, top - 0.1), -Infinity)
    assert.ok(!built.collide(x, top - 0.4, z))
    assert.ok(built.collide(x, top - 0.1, z))
    assert.ok(!built.collide(x, top + 0.1, z))
    close(built.sweep(x, top + 1, z, x, top - 1, z), 0.5)
  }
})

test('a low jump stops at the eave and a high one runs across both sides of the roof', () => {
  for (const [distance, clears] of [
    [3.5, false],
    [5, true],
  ]) {
    const [x, z] = site.world(-roof.w - distance - 5.7, 0)
    const run = start(x, z, Math.PI / 2 - site.yaw)
    for (let i = 0; i < 144; i++) run.step(dt, sprint)
    run.jump(1)
    let high = -Infinity
    for (let i = 0; i < 190; i++) {
      run.step(dt, sprint)
      const [u] = site.local(run.x, run.z)
      if (!clears) assert.ok(u < -barn.w)
      else if (run.mode === 'walk' && Math.abs(u) < roof.w) {
        close(run.y - 0.96, roof.top - Math.abs(u) * 0.54)
        high = Math.max(high, run.y - 0.96)
      }
    }
    if (clears) assert.ok(high > roof.top - 0.03)
    assert.equal(run.mode, 'walk')
  }
})

test('crash handoff keeps the posed pilot outside both the dirt and the slates', async t => {
  await preparePhysics()
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function () {
    const bytes = await readFile(new URL('../public/pilot.glb', import.meta.url))
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '')
  })
  for (const onRoof of [false, true]) {
    const run = onRoof ? start(barn.x, barn.z, -site.yaw) : start(-355.32, -1752.58, 1.0932266)
    run.fallIn(0)
    run.y -= 0.44
    Object.assign(run.f, { time: 3, flight: 1, spread: 1, vy: -31, speed: 14 })
    run.step(dt)
    assert.equal(run.mode, 'crashed')
    const pilot = await createPilot()
    pilot.root.position.set(run.x, run.contactY ?? run.y, run.z)
    pilot.root.rotation.set(bodyPitch(run.f), -run.yaw, -bodyRoll(run.f), 'YXZ')
    pilot.update({ flight: 1, spread: 1 })
    const hit = new Impact(pilot, run, [built])
    t.after(() => hit.dispose())
    const check = () => {
      for (const { body, name } of hit.parts) {
        const p = body.worldCom()
        const x = hit.origin.x + p.x,
          y = hit.origin.y + p.y,
          z = hit.origin.z + p.z
        const top = onRoof ? built.level(x, z, Infinity) : trail(x, z)
        assert.ok(y >= top - 0.05, name + ' went through ' + (onRoof ? 'the roof' : 'the jump') + ' by ' + (top - y))
      }
    }
    check()
    hit.advance(0.65, check)
  }
})
