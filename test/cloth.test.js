import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createPilot } from '../src/pilot.js'

const glide = { flight: 1, spread: 1, airspeed: 78, time: 1.5 }

async function load(t, tier) {
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (path) {
    const b = await readFile(new URL('../public/' + path.slice(2), import.meta.url))
    return this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
  })
  const pilot = await createPilot(tier)
  const { Pelvis } = pilot.joints
  const wings = Pelvis.children.filter((m) => m.name.endsWith('wing'))
  assert.equal(wings.length, 3)
  return { pilot, wings }
}

function span(pilot, name) {
  const left = pilot.joints[name + 'L'].getWorldPosition(new Vector3())
  const right = pilot.joints[name + 'R'].getWorldPosition(new Vector3())
  return right.x - left.x
}

function vertex(wing, u, v) {
  const { position, uv } = wing.geometry.attributes
  for (let i = 0; i < uv.count / 2; i++) {
    if (uv.getX(i) === u && uv.getY(i) === v) return new Vector3().fromBufferAttribute(position, i)
  }
  assert.fail('missing cloth anchor')
}

function thickness(wing) {
  const { position: p, uv } = wing.geometry.attributes
  const half = p.count / 2
  let peak = 0
  for (let i = 0; i < half; i++) {
    const gap = p.getZ(i) - p.getZ(i + half)
    assert.ok(gap >= 0)
    if (uv.getX(i) % 1 === 0 || uv.getY(i) % 1 === 0) assert.equal(gap, 0)
    peak = Math.max(peak, gap)
  }
  return peak
}

test('dive closes the arms and legs and deflates the panels continuously', async (t) => {
  const { pilot, wings } = await load(t, 2)
  pilot.update(glide)
  const full = wings.map(thickness)
  const arms = span(pilot, 'Glove')
  const boots = span(pilot, 'Boot')
  assert.ok(full.every((d) => d > 0.015 && d < 0.03))
  let lastArms = arms,
    lastBoots = boots
  for (let i = 1; i <= 30; i++) {
    pilot.update({ ...glide, tuck: i / 30 })
    const nextArms = span(pilot, 'Glove')
    const nextBoots = span(pilot, 'Boot')
    assert.ok(nextArms < lastArms && lastArms - nextArms < 0.05)
    assert.ok(nextBoots < lastBoots && lastBoots - nextBoots < 0.04)
    lastArms = nextArms
    lastBoots = nextBoots
  }
  assert.ok(lastArms / arms < 0.4 && lastBoots / boots < 0.3)
  assert.ok(wings.map(thickness).every((d) => d < 0.002))
  pilot.refreshCloth(0.01, 0)
  assert.ok(wings.map(thickness).every((d) => d < 0.003), 'a tucked impact stays folded')
  pilot.update(glide)
  assert.deepEqual(wings.map(thickness), full)
})

test('cuffs stay pinned through turns, LOD changes and replay seeks', async (t) => {
  const { pilot, wings } = await load(t, 2)
  const pose = { ...glide, bank: -0.73, tuck: 0.68 }
  pilot.update(pose)
  const original = wings.map((m) => m.geometry.attributes.position.array.slice())
  for (const distance of [4, 16, 3]) {
    pilot.lod(distance)
    const { Pelvis, GloveL, GloveR } = pilot.joints
    const gloves = [GloveL, GloveR]
    for (let i = 0; i < 2; i++) {
      const point = Pelvis.worldToLocal(gloves[i].localToWorld(new Vector3(0, -0.054, 0)))
      assert.ok(point.distanceTo(vertex(wings[i], 1, 0)) < 1e-6)
      const size = wings[i].geometry.attributes.position.array.length
      assert.ok(distance > 9 ? size < original[i].length / 3 : size === original[i].length)
    }
    pilot.update({ ...glide, time: 10, bank: 1, trim: 1 })
    pilot.update(pose)
  }
  wings.forEach((m, i) => assert.deepEqual(m.geometry.attributes.position.array, original[i]))
})

test('the mobile leg wing flutters along its free edge with increasing airflow', async (t) => {
  const { pilot, wings } = await load(t, 0)
  const tail = wings.find((m) => m.name === 'Leg wing')
  function flutter(airspeed) {
    const offsets = []
    for (let i = 0; i < 45; i++) {
      pilot.update({ ...glide, time: i / 60, airspeed })
      const chord = vertex(tail, 0, 1).lerp(vertex(tail, 1, 1), 0.5)
      offsets.push(vertex(tail, 0.5, 1).z - chord.z)
    }
    return Math.max(...offsets) - Math.min(...offsets)
  }
  const slow = flutter(16)
  const fast = flutter(88)
  assert.ok(fast > 4 * slow && fast > 0.025 && fast < 0.065)
})

test('a flare swings the boots forward under the hanging leg wing', async (t) => {
  const { pilot, wings } = await load(t, 0)
  const tail = wings.find((m) => m.name === 'Leg wing')
  const { BootR, BootL } = pilot.joints
  const forward = (boot) => -boot.getWorldPosition(new Vector3()).z
  pilot.update({ chute: 1, trim: -1 })
  const dive = forward(BootR)
  pilot.update({ chute: 1, trim: 1 })
  assert.ok(forward(BootR) > dive + 0.35)
  pilot.update({ chute: 1, bank: 1 })
  const right = forward(BootR) - forward(BootL)
  pilot.update({ chute: 1, bank: -1 })
  const left = forward(BootR) - forward(BootL)
  assert.ok(right * left < 0)
  const chord = vertex(tail, 0, 1).lerp(vertex(tail, 1, 1), 0.5)
  assert.ok(vertex(tail, 0.5, 1).y < chord.y - 0.025)
  assert.ok(wings.every((m) => m.visible === (m === tail)))
})
