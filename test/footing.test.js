import test from 'node:test'
import assert from 'node:assert/strict'
import { bedProbe, footing, footstep } from '../src/footing.js'
import { airflow } from '../src/airflow.js'

test('the compact underfoot map keeps four cover types per byte and survives releasing the image', () => {
  const width = 8, height = 4, data = new Uint8Array(4 * width * height)
  for (let x = 0; x < width; x++) for (let z = 0; z < height; z++) {
    const channel = ((x >> 1) + (z >> 1)) % 4
    if (channel) data[4 * (z * width + x) + channel - 1] = 255
  }
  const bed = bedProbe({ data, width, height })
  data.fill(0)
  const row = v => [0, 0.36, 0.53, 1].map(u => bed(u, v))
  assert.deepEqual(row(0), ['earth', 'rock', 'gravel', 'snow'])
  assert.deepEqual(row(1), ['rock', 'gravel', 'snow', 'earth'])
})

test('boots distinguish regional ground, trails, shallow water, bridges and ice caves', () => {
  const world = { cover: () => 0.1, water: () => 0, river: () => 0 }
  const rider = { x: 0, y: 14, z: 0, world }
  assert.equal(footing(rider), 'grass')
  const places = { roads: [[[-20, 2], [20, 2]]] }
  assert.equal(footing(rider, { places }), 'gravel')
  world.cover.bed = () => 'rock'
  assert.equal(footing(rider), 'rock')
  world.cover.bed = () => 'earth'
  rider.x = 3150
  rider.z = -4250
  assert.equal(footing(rider), 'sand')
  rider.x = -3300
  rider.z = -1600
  assert.equal(footing(rider), 'snow')
  world.within = () => true
  assert.equal(footing(rider), 'ice')
  world.within = () => false
  assert.equal(footing(rider, undefined, 0, true), 'water')
  rider.z = 4300
  world.river = () => 13.25
  assert.equal(footing(rider), 'water')
  assert.equal(footing(rider, { level: () => 13.04 }, 0, true), 'wood')
  world.river = () => 0
  world.water = () => 13.3
  assert.equal(footing(rider), 'water')
  assert.equal(footing(rider, undefined, 1), 'wood')
})

test('running contacts roll through faster and footstep textures keep a bounded source count', () => {
  function contacts(name, speed, side) {
    const hits = []
    footstep({ burst: (...args) => hits.push(args) }, name, 1, side, speed)
    for (const [level, length, from, to, delay, pan, , attack] of hits) {
      assert.ok(level > 0 && level < 0.7)
      assert.ok(length > attack && attack > 0 && delay >= 0)
      assert.ok(Math.sign(pan) === side && Math.abs(pan) < 1)
      assert.ok(from > 0 && to > 0)
    }
    assert.ok(hits.length >= 3 && hits.length <= 10)
    return hits[0][1]
  }
  for (const name of ['rock', 'snow', 'ice', 'grass', 'sand', 'gravel', 'wood', 'water'])
    assert.ok(contacts(name, 7.6, 1) < contacts(name, 1.5, -1))
})

// Exercise the same Web Audio parameters sent to the existing noise graph.
function wind(speed, params, currentTime = 0) {
  const param = () => ({
    setTargetAtTime(value, t, lag) {
      assert.equal(t, currentTime)
      assert.ok(Number.isFinite(value) && value >= 0 && lag > 0)
      this.value = value
    },
  })
  const voice = () => ({ gain: { gain: param() }, filter: { frequency: param() }, flutter: { frequency: param() } })
  const sound = { ctx: { currentTime }, air: [voice(), voice()], wash: voice(), spin: [voice(), voice()], fabric: [voice(), voice()] }
  airflow(sound, speed, params)
  return sound
}
const level = voice => voice.gain.gain.value
const hz = voice => voice.filter.frequency.value

test('air thins with elevation and responds to proximity, body movement and canopy inflation', () => {
  const low = wind(50, { spread: 1 })
  const high = wind(50, { spread: 1, y: 3600 })
  assert.ok(hz(high.wash) < hz(low.wash) && hz(high.air[0]) > hz(low.air[0]))
  const dive = wind(50, { spread: 1, vy: -46, tuck: 1 })
  assert.ok(hz(dive.air[0]) > hz(low.air[0]))
  assert.ok(level(dive.fabric[0]) < level(low.fabric[0]) / 2)
  assert.ok(level(wind(50, { near: 3 }).wash) > level(low.wash))
  const turn = wind(50, { spread: 1, tilt: -1, bankRate: -2 })
  assert.ok(level(turn.air[0]) > level(turn.air[1]))
  assert.ok(level(turn.fabric[0]) > level(low.fabric[0]))
  const open = wind(50, { chute: 1 })
  assert.ok(level(open.air[0]) < level(low.air[0]) * 0.65)
  assert.ok(hz(open.air[0]) < hz(low.air[0]) * 0.65)
  assert.ok(open.fabric[0].flutter.frequency.value < low.fabric[0].flutter.frequency.value * 0.65)
  assert.ok(level(wind(50, { indoors: 1 }).wash) < level(low.wash) * 0.12)
  assert.equal(level(wind(50, { underwater: true }).wash), 0)
})

test('menu breeze ignores stale flight motion and hard turns keep both wind gains positive', () => {
  const menu = wind(87, { spread: 1, roll: 2, stuntRate: 6, menu: true })
  assert.equal(level(menu.spin[0]) + level(menu.fabric[0]), 0)
  assert.ok(level(menu.air[0]) > 0 && level(menu.air[0]) < 0.1)
  for (let t = 0; t < 60; t += 0.2) {
    const gust = wind(125, { spread: 1, roll: t * 6, bank: -1.2, tilt: -1.25, bankRate: 4, stuntRate: 6.8, y: 3000 }, t)
    assert.ok(gust.air.every(v => level(v) > 0 && level(v) < 1.25))
  }
})
