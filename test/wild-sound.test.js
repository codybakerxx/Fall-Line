import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { brushwood } from '../src/branches.js'
import { plantForest } from '../src/forest.js'
import { trainSound } from '../src/railway.js'
import { planRiver } from '../src/river.js'
import { waterside } from '../src/stream.js'
import { gunzip, X0, Z0 } from '../src/world.js'

test('a fast near miss stirs the closest boughs once, separately from a direct brush', async () => {
  const cards = await gunzip(await readFile(new URL('../public/world/boughs.bin', import.meta.url)))
  const tree = { data: [0, 0, 0, 12, 0, 1, 1, 0], around: (x, z, r, visit) => visit(0) }
  const brush = brushwood(tree, cards)
  const pass = (x, speed, mode = 'air') => {
    brush.clear()
    const sounds = []
    const audio = {
      brush() { sounds.push({ kind: 'brush' }) },
      wake(v, strength, pan) { sounds.push({ kind: 'wake', v, strength, pan }) },
    }
    const r = { x, y: mode === 'air' ? 6 : 1.5, z: 8, f: { spread: 1 }, mode, speed }
    for (let i = 0; r.z > -9; i++) {
      const from = [r.x, r.y, r.z]
      r.z -= speed / 120
      brush.pass(from, r, i / 120, audio)
    }
    return sounds
  }
  for (const side of [-1, 1]) {
    const sounds = pass(3.25 * side, 57)
    assert.equal(sounds.length, 1)
    const [wake] = sounds
    assert.equal(wake.kind, 'wake')
    assert.equal(wake.v, 57)
    assert.ok(wake.pan * side < -0.9)
    assert.ok(brush.sample(0.195).get(0).dz < -0.05)
    assert.ok(brush.sample(0.39).get(0).dz > 0)
    assert.equal(brush.sample(1).size, 0)
    assert.ok(pass(4 * side, 57)[0].strength < wake.strength)
    assert.equal(pass(3.25 * side, 21, 'board')[0].kind, 'wake')
  }
  assert.deepEqual(pass(1.5, 57), [{ kind: 'brush' }])
  assert.deepEqual(pass(5.5, 57), [])
  assert.deepEqual(pass(3.25, 6, 'board'), [])
  assert.deepEqual(pass(1, 18, 'walk'), [])
  assert.equal(brush.sample(0.48).size, 0)
})

test('woodland calls follow actual crowns across grid lines and fade overhead', () => {
  const bytes = new Uint8Array(8), point = new DataView(bytes.buffer)
  point.setUint16(0, -X0 * 6, true)
  point.setUint16(2, -Z0 * 4, true)
  point.setUint16(4, 12 * 256, true)
  const forest = plantForest({ height: () => 0 }, bytes, 3)
  const below = forest.habitat(-10, 2, 0, 0)
  assert.ok(below.woods > 0.3 && below.birdPan > 0.7)
  assert.ok(forest.habitat(-10, 2, 0, Math.PI).birdPan < -0.7)
  assert.ok(forest.habitat(-10, 40, 0).woods < below.woods)
  assert.equal(forest.habitat(0, 120, 0).woods, 0)
  assert.equal(forest.habitat(0, 2, 100).woods, 0)
})

test('the listener can cross a wide river, turn away from a waterfall and leave both behind', () => {
  const course = Array.from({ length: 20 }, (_, i) => [0, 10 * i, 14, 0])
  const river = planRiver(course, { height: () => -2 })
  river.falls.push({ x: 45, z: 91, top: 50, foot: [45, 0, 84], to: 0, half: 4 })
  const hear = waterside([river])
  const centre = hear(0, 0.9, 90, 0), bank = hear(16, 0.9, 90, 0)
  assert.ok(centre.wet && !bank.wet)
  assert.ok(!hear(0, 2, 90, 0).wet)
  assert.ok(bank.brook > 0.75 && bank.brook < centre.brook)
  assert.ok(bank.brookPan < -0.45 && bank.roarPan > 0.7)
  const back = hear(16, 0.9, 90, Math.PI)
  assert.ok(back.brookPan > 0.45 && back.roarPan < -0.7)
  assert.equal(bank.roar, back.roar)
  assert.ok(hear(45, 25, 91, 0).roar > bank.roar)
  assert.deepEqual(hear(0, 300, 90, 0), { brook: 0, roar: 0, wet: false, brookPan: 0, roarPan: 0 })
})

test('the train passes the listener, leaving rolling stock audible after the engine enters a tunnel', () => {
  const engine = { kind: 'engine', x: 8, y: 0, z: -20, sin: 0, cos: 1, half: 4 }
  const approaching = trainSound([engine], 1, 0, 2, 0)
  assert.ok(approaching.pan > 0 && approaching.approach > 0)
  engine.z = 20
  const coach = { ...engine, kind: 'coach', z: 1, half: 6 }
  const past = trainSound([engine, coach], 2, 0, 2, 0)
  assert.ok(past.beat > approaching.beat && past.approach < 0)
  assert.ok(past.off > 20 && past.wheelOff < 9)
  assert.ok(past.wheelPan > 0.9)
  const tunnel = trainSound([coach], 3, 0, 2, 0, Math.PI)
  assert.ok(tunnel.off > 10000 && tunnel.wheelPan < -0.9)
  assert.equal(tunnel.wheelOff, past.wheelOff)
  assert.equal(trainSound([], 4, 0, 2, 0).speed, 0)
})
