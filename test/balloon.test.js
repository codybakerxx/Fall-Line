import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { addAloft } from '../src/aloft.js'

// Use the game meshes and instance transforms. Only the renderer is absent.
let uniforms
const skins = {
  flex(_, u) { uniforms = u },
  fleet(_, n) {
    return {
      mesh: new T.Mesh(),
      spot: new T.InstancedBufferAttribute(new Float32Array(n * 4), 4),
      tilt: new T.InstancedBufferAttribute(new Float32Array(n * 3), 3),
    }
  },
}
const air = addAloft(null, { skins }, { middles: [] })
const still = air.balloons.at(-1)
const local = (o, p) => new T.Vector3(...p).applyEuler(new T.Euler(o.sway, o.yaw, 0.7 * o.sway, 'YXZ')).add(o)
const hit = (a, b, speed = 55) => air.strike(local(still, a).toArray(), { ...local(still, b), speed }, 0)
const depth = () => uniforms.clothDent.value.w, angle = () => uniforms.basketPivot.value.w

test('the balloon door is open for launch, and thin basket walls catch fast flights', () => {
  assert.equal(hit([0, 0.96, 0], [0, 1.25, 4]), null)
  assert.equal(hit([0, 0.8, 3], [0, 0.8, 0]), null)
  assert.equal(hit([0, 2.1, -3], [0, 2.1, 3]), null)
  const h = hit([0, 0.8, -3], [0, 0.8, 0])
  assert.equal(h.kind, 'basket')
  assert.ok(h.nz < -0.98 && Math.abs(h.ny) < 0.001)
  assert.ok(Math.abs(h.speed - 55) < 0.01)
  assert.ok(Math.abs(h.at.z + 1.395) < 0.001)
  air.place(0.65)
  assert.equal(depth(), 0)
  assert.ok(angle() > 0.07 && angle() < 0.1)
  air.place(2.1)
  assert.ok(angle() < 0 && angle() > -0.04)
})

test('fabric caves in at the strike, rebounds and plays back in either direction', () => {
  assert.equal(hit([9.6, 14, 0], [9.6, 18, 0]), null)
  const h = hit([0, 16, 10], [0, 16, 8])
  assert.equal(h.kind, 'fabric')
  assert.ok(h.nz > 0.96)
  assert.ok(Math.abs(Math.hypot(h.nx, h.ny, h.nz) - 1) < 1e-6)
  air.place(0.14)
  const first = depth()
  assert.ok(first > 1.2 && first < 1.6)
  const center = new T.Vector3().copy(uniforms.clothDent.value)
  assert.ok(center.distanceTo(local(still, h.at.toArray())) < 1e-6)
  assert.ok(Math.abs(center.distanceTo(h) - 0.26) < 1e-6)
  assert.equal(angle(), 0)
  air.place(0.48)
  assert.ok(depth() < 0 && depth() > -first)
  air.place(12)
  assert.equal(depth(), 0)
  air.place(0.14)
  assert.equal(depth(), first)
  air.place(-1)
  assert.equal(depth(), 0)
  const crown = hit([0, 25, 0], [0, 23, 0], 10)
  assert.equal(crown.kind, 'fabric')
  assert.ok(crown.ny > 0.98)
  air.place(0.14)
  assert.ok(depth() > 0 && depth() < first)
  air.resetStrike()
  air.place(0.14)
  assert.equal(depth(), 0)
})

test('a drifting balloon tracks its own rotation and time even between rendered frames', () => {
  const t = 93
  air.place(t)
  const o = { ...air.balloons[2] }
  for (const [height, expected] of [[0.75, 'basket'], [15, 'fabric']]) {
    air.place(0)
    const from = local(o, [12, height, 0]), to = local(o, [0, height, 0])
    const h = air.strike(from.toArray(), { ...to, speed: 40 }, t)
    assert.equal(h.kind, expected)
    assert.ok(from.sub(to).normalize().dot(new T.Vector3(h.nx, h.ny, h.nz)) > 0.95)
    air.place(t + 0.2)
    const pivot = uniforms.basketPivot.value
    assert.ok(new T.Vector3().copy(pivot).distanceTo(air.balloons[2]) < 1e-6)
    air.resetStrike()
  }
})
