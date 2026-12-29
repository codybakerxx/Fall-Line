import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { addWalls, relief, steepness, touchWall, weave } from '../src/walls.js'
import { world } from './mountain.js'

// A tile the way addWalls surveys one, and a net over it.
const GRID = 0.8,
  PAD = 4,
  SIDE = 31
function tileAt(x0, z0) {
  const h = new Float32Array(SIDE * SIDE)
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) h[j * SIDE + i] = world.height(x0 - PAD + i * GRID, z0 - PAD + j * GRID)
  return { h, x0, z0 }
}
function net(x0, z0, k, axis, n = 33) {
  const out = { base: new Float32Array(n * n * 3), push: new Float32Array(n * n * 3), facing: new Int8Array(n * n * 4), index: new Uint32Array(n * n * 6), vertex: 0, first: 0 }
  out.count = weave(tileAt(x0, z0), k, axis, n, out)
  return out
}
// The gorge, the waterfall cliff and the launch face.
const walls = [[192, -3312, 540], [496, -4032, 230], [32, 0, 2290], [416, -4080, 300]]

test('steep faces get rock that lies on the survey and stands out from it', () => {
  for (const [x, z, y] of walls) {
    let faces = 0
    for (const axis of [0, 1, 2, 3]) {
      const a = net(Math.floor(x / 16) * 16, Math.floor(z / 16) * 16, Math.floor(y / 16), axis)
      faces += a.count / 3
      const used = new Set(a.index.subarray(0, a.count))
      let furthest = 0
      for (const v of used) {
        const [px, py, pz] = a.base.subarray(v * 3, v * 3 + 3),
          out = Math.hypot(...a.push.subarray(v * 3, v * 3 + 3))
        const slope = Math.hypot(world.height(px + 1, pz) - world.height(px - 1, pz), world.height(px, pz + 1) - world.height(px, pz - 1)) / 2
        assert.ok(Math.abs(world.height(px, pz) - py) < 0.4 + slope * 0.35, 'off the wall at ' + [px, py, pz])
        assert.ok(out < 4.2 && Number.isFinite(out))
        assert.ok(Math.abs(Math.hypot(...a.facing.subarray(v * 4, v * 4 + 3)) - 127) < 3)
        furthest = Math.max(furthest, out)
      }
      if (used.size > 200) assert.ok(furthest > 1, 'a flat wall')
    }
    assert.ok(faces > 150, 'no rock at ' + [x, z] + ': ' + faces)
  }
})

test('two patches of one wall meet, and the shape never depends on when it is made', () => {
  const x0 = 192,
    z0 = -3312,
    k = Math.floor(540 / 16),
    n = 33
  let most = 0
  for (const axis of [0, 1, 2, 3]) {
    const low = net(x0, z0, k - 1, axis, n),
      high = net(x0, z0, k, axis, n)
    let shared = 0
    for (let r = 0; r < n; r++) {
      const a = (r * n + n - 1) * 3,
        b = r * n * 3
      if (low.base[a + 1] < 0 || high.base[b + 1] < 0) continue
      shared++
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(low.base[a + c] + low.push[a + c] - high.base[b + c] - high.push[b + c]) < 1e-3)
    }
    most = Math.max(most, shared)
    assert.deepEqual(net(x0, z0, k, axis, n).index, high.index)
  }
  assert.ok(most > 5)
  assert.equal(relief(12.3, 400.2, -99.1), relief(12.3, 400.2, -99.1))
})

test('the rock can be touched, but not on ground he can walk on or at the edge he jumps from', () => {
  const touch = touchWall(world)
  assert.equal(steepness(1.1), 0)
  assert.equal(steepness(2), 1)
  // Creep up on the gorge wall from the air.
  const y = 540
  let hit = null
  for (let d = 30; d > -6 && hit === null; d -= 0.1) {
    const x = 196 + 0.82 * d,
      z = -3310 + 0.57 * d
    if (world.height(x, z) > y) break
    if (touch(x, y, z)) hit = d
  }
  assert.ok(hit !== null, 'flew into the survey without touching rock')
  for (let z = 14; z > -30; z -= 0.5) assert.ok(!touch(0, 2401 - Math.max(0, -z) * 0.05, z), 'something in the way of the launch at ' + z)
  for (let i = 0; i < 400; i++) {
    const x = 255 + (i % 20) * 3 - 30,
      z = -4640 + Math.floor(i / 20) * 3 - 30
    assert.ok(!touch(x, world.height(x, z) + 0.96, z))
  }
})

test('at 250 km/h along a big face there is always rock in front of the bare survey', (t) => {
  // A clock that says every patch took a third of a millisecond, so that the
  // test does not depend on how busy the machine is.
  let clock = 0
  t.mock.method(performance, 'now', () => (clock += 0.36))
  const nets = addWalls({ add() {} }, world, { add() {} }, { uniforms: {}, fragment: '' }, 0),
    camera = new T.PerspectiveCamera(65, 0.5)
  let x = -2560,
    seen = 0
  for (let k = 0; k < 240; k++) {
    const z = 300 + (k * 70) / 60,
      y = 1200
    while (world.height(x, z) < y) x -= 1
    while (world.height(x + 40, z) > y - 60) x += 1
    camera.position.set(x + 45, y, z)
    camera.lookAt(x, y - 20, z + 60)
    camera.updateMatrixWorld()
    nets.update(camera, k / 60, null, k === 0)
    // The widest net may be late far out, but nothing near him is bare.
    const late = nets.missing()
    assert.ok(late[2] > 130, `frame ${k}: nothing at ${late[2]} m`)
    seen += nets.meshes.some((m) => m.visible)
  }
  assert.ok(seen > 200)
})
test('a wide net hangs on the same wall as a fine one', () => {
  for (const [x, z, y] of walls) {
    const n = 21,
      out = { base: new Float32Array(n * n * 3), push: new Float32Array(n * n * 3), facing: new Int8Array(n * n * 4), index: new Uint16Array(n * n * 6), vertex: 0, first: 0 },
      wide = 2,
      x0 = Math.floor(x / 32) * 32,
      z0 = Math.floor(z / 32) * 32,
      h = new Float32Array(SIDE * SIDE)
    for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) h[j * SIDE + i] = world.top(x0 + (i * GRID - PAD) * wide, z0 + (j * GRID - PAD) * wide)
    let faces = 0
    for (const axis of [0, 1, 2, 3]) {
      const count = weave({ h, x0, z0, wide }, Math.floor(y / 32), axis, n, out)
      faces += count / 3
      for (const v of new Set(out.index.subarray(0, count))) {
        const [px, py, pz] = out.base.subarray(v * 3, v * 3 + 3),
          slope = Math.hypot(world.height(px + 1, pz) - world.height(px - 1, pz), world.height(px, pz + 1) - world.height(px, pz - 1)) / 2
        assert.ok(Math.abs(world.height(px, pz) - py) < 1 + slope * 0.7, 'off the wall at ' + [px, py, pz])
      }
    }
    assert.ok(faces > 60, 'no rock at ' + [x, z])
  }
})

test('a stationary diorama finishes all three cliff levels and stops requesting frames', t => {
  let clock = 0
  t.mock.method(performance, 'now', () => (clock += .36))
  const nets = addWalls({ add() {} }, world, { add() {} }, { uniforms: {}, fragment: '' }, 0)
  const camera = new T.PerspectiveCamera(65, .5)
  camera.position.set(210, 540, -3310)
  camera.lookAt(192, 518, -3312)
  camera.updateMatrixWorld()
  for (let i = 0; i < 3; i++) nets.update(camera, 0)
  assert(nets.wanted().every(count => count > 0))
  assert(nets.needsMapDraw())
  for (let i = 0; i < 2000 && nets.needsMapDraw(); i++) nets.update(camera, 0)
  assert(!nets.needsMapDraw())
  assert(nets.live().every(count => count > 0))
})
