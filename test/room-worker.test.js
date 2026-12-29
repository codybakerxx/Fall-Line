import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { addHomes } from '../src/homes.js'
import { planHouse } from '../src/house.js'
import { furnish } from '../src/rooms.js'

function setup(t, positions, failure) {
  const jobs = [], workers = [], delivered = [], blocks = []
  const previous = globalThis.Worker
  t.after(() => {
    if (previous === undefined) delete globalThis.Worker
    else globalThis.Worker = previous
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  globalThis.Worker = class {
    constructor() {
      workers.push(this)
      if (failure === 'constructor') throw new Error('workers blocked')
    }
    postMessage(plan) {
      const send = this.onmessage
      jobs.push({
        i: plan.i, error: this.onerror, messageerror: this.onmessageerror,
        reply: () => send({ data: { i: plan.i, room: furnish(plan) } }),
      })
      if (failure === 'postMessage') throw new Error('clone refused')
    }
    terminate() { this.stopped = true }
  }
  const homes = positions.map((x, i) => {
    const H = planHouse(i, x, 0, 0, 22 + i, () => 0, [])
    H.chimney = [x, 8, 0]
    return H
  })
  const door = {
    house: homes[0], x: 4, y: homes[0].top, z: 0, at: [4, 0], yaw: 0,
    open: 0, want: 0, solid: { open: false }, tone: homes[0].doorTone,
  }
  const skins = {
    skin: () => new T.MeshBasicMaterial(),
    fleet: () => ({ mesh: {}, spot: new T.InstancedBufferAttribute(new Float32Array(4), 4) }),
    uniforms: { live: { value: new T.Vector3(-1, -1, -1) } },
  }
  const village = addHomes(new T.Scene(), { homes, doors: [door] }, skins, { add: o => blocks.push(o) })
  village.onReady = i => {
    assert.ok(village.ready(i))
    delivered.push(i)
  }
  const camera = new T.PerspectiveCamera()
  let time = 0
  function visit(x, held = false) {
    camera.position.set(x, 1.7, 3)
    camera.updateMatrixWorld()
    village.move(time += .1)
    village.update(camera, time, new T.Vector3(x, 1, 0), held)
  }
  return { jobs, workers, delivered, blocks, village, visit, door }
}

for (const failure of ['constructor', 'postMessage', 'error', 'messageerror', 'timeout']) {
  test('room worker ' + failure + ' falls back once and unlocks the waiting door', t => {
    const { jobs, workers, delivered, blocks, village, visit, door } = setup(t, [0, 200], failure)
    assert.equal(village.use(door, 5, 0), 1)
    visit(5)
    if (!village.ready(0)) {
      visit(5)
      assert.equal(door.open, 0)
      if (failure === 'timeout') t.mock.timers.tick(3100)
      else jobs[0][failure]()
    }
    if (failure !== 'constructor') assert.ok(workers[0].stopped)
    assert.deepEqual(delivered, [0])
    const count = blocks.length
    assert.ok(count > 0)
    jobs[0]?.error()
    jobs[0]?.reply()
    t.mock.timers.tick(5000)
    for (let j = 0; j < 7; j++) visit(5)
    assert.equal(door.open, 1)
    assert.ok(door.solid.open)
    assert.equal(blocks.length, count)
    visit(200)
    assert.deepEqual(delivered, [0, 1])
    assert.equal(workers.length, 1)
  })
}

test('quick travel and a return to the same house reject old replies, errors and timers', t => {
  const { jobs, workers, delivered, blocks, visit } = setup(t, [0, 200])
  visit(0)
  visit(200)
  visit(0)
  assert.deepEqual(jobs.map(j => j.i), [0, 1, 0])
  assert.ok(workers[0].stopped && workers[1].stopped)
  jobs[0].reply()
  jobs[1].messageerror()
  assert.deepEqual(delivered, [])
  assert.equal(blocks.length, 0)
  jobs[2].reply()
  t.mock.timers.tick(5000)
  assert.deepEqual(delivered, [0])
  assert.ok(!workers[2].stopped)
})

test('the room arriving after a turn evicts the currently farthest house', t => {
  const { jobs, delivered, village, visit } = setup(t, [0, 10, 20, 15])
  for (const x of [0, 10, 20]) visit(x, true)
  visit(15)
  visit(15)
  assert.equal(jobs[0].i, 3)
  visit(8) // Now 20 is farther away than 0.
  jobs[0].reply()
  assert.deepEqual(delivered, [0, 1, 2, 3])
  assert.ok(village.ready(0) && village.ready(1) && village.ready(3))
  assert.ok(!village.ready(2))
})

test('a late room cannot displace any of three closer rooms', t => {
  const { jobs, delivered, village, visit } = setup(t, [0, 10, 20, 30])
  for (const x of [0, 10, 20]) visit(x, true)
  visit(30)
  visit(30)
  assert.equal(jobs[0].i, 3)
  visit(0)
  jobs[0].reply()
  t.mock.timers.tick(5000)
  assert.deepEqual(delivered, [0, 1, 2])
  assert.ok(!village.ready(3))
})

test('a tap on a door supersedes pending furniture at a closer window', t => {
  const { jobs, delivered, village, visit, door } = setup(t, [0, 9])
  visit(6)
  assert.equal(village.use(door, 6, 0), 1)
  visit(6)
  assert.deepEqual(jobs.map(j => j.i), [1, 0])
  jobs[0].reply()
  assert.deepEqual(delivered, [])
  jobs[1].reply()
  visit(6)
  assert.ok(door.open > 0)
  assert.deepEqual(delivered, [0])
})
