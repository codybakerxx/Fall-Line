import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Pad, Orbit, RearView, chase } from '../src/view.js'

test('looking back turns smoothly, chooses a shoulder once and follows a changing heading', () => {
  const rear = new RearView()
  rear.update(0.1, true)
  assert.equal(rear.amount, 0.5)
  assert.ok(rear.yaw(0.01) > Math.PI / 2)
  assert.ok(rear.yaw(-0.01) > 1.5)
  rear.update(0.1, true)
  assert.equal(rear.yaw(-0.01), Math.PI)
  rear.update(2, true)
  assert.equal(rear.yaw(0.5), Math.PI)
  rear.update(0.2, false)
  assert.equal(rear.yaw(0.5), 0.5)
  rear.update(0.1, true)
  assert.ok(rear.yaw(-0.01) < -Math.PI / 2)
})

test('a brief glance is reversible, even after multiple orbits, without changing the walking axis', () => {
  const o = new Orbit(), rear = new RearView()
  o.drag(6 * Math.PI + 0.3, -4 * Math.PI - 0.2)
  o.update(2, true)
  const { yaw, pitch } = o
  rear.update(0.1, true)
  const half = rear.yaw(yaw)
  assert.ok(half > yaw && half - yaw < Math.PI / 2)
  rear.update(0.05, false)
  assert.ok(rear.yaw(yaw) < half && rear.yaw(yaw) > yaw)
  rear.update(0.2, true)
  assert.equal(rear.tilt(pitch), 4 * Math.PI)
  assert.equal(rear.yaw(yaw), 7 * Math.PI)
  assert.equal(o.release(), yaw)
  rear.update(0.08, false)
  assert.ok(Math.abs(rear.yaw(o.yaw)) < Math.PI)
  rear.reset()
  assert.equal(rear.tilt(pitch), pitch)
  assert.equal(rear.yaw(o.yaw), o.yaw)
})

test('L3 is a hold and releases if the controller disconnects', () => {
  const pad = new Pad(), buttons = []
  buttons[10] = { pressed: true }
  for (let i = 0; i < 2; i++) {
    pad.read({ axes: [0, -1], buttons })
    assert.ok(pad.lookBack)
    assert.equal(pad.y, 1)
  }
  pad.read(null)
  assert.equal(pad.lookBack, false)
})

test('two orbits in each axis, continuous orientation through both poles', () => {
  const c = new PerspectiveCamera(),
    p = new Vector3(2, 50, 1)
  for (let axis = 0; axis < 2; axis++) {
    for (let i = 0; i <= 720; i++) {
      const prev = c.quaternion.clone(),
        angle = (Math.PI * i) / 180
      chase(c, p, axis ? angle : 0, axis ? 0 : angle, 4, () => 0)
      assert.ok(prev.angleTo(c.quaternion) < 0.018)
      assert.ok(
        c.getWorldDirection(new Vector3()).dot(p.clone().sub(c.position).normalize()) > 0.9999,
      )
    }
  }
})
test('stick, touch and mouse accumulate and drift is filtered', () => {
  const o = new Orbit(),
    p = new Pad()
  const pad = {
    axes: [0.06, -0.03, 1, 0],
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 4 || i === 0 })),
  }
  p.read(pad)
  assert.equal(p.bumper, true)
  assert.ok(p.pressed(0))
  assert.equal(p.y, 0)
  p.read(pad)
  assert.equal(p.pressed(0), false)
  for (let i = 0; i < 180; i++) {
    o.drag(p.rx * 0.06, 0)
    o.update(1 / 60)
  }
  o.drag(3, 9)
  o.update(1, true)
  o.update(5, true)
  assert.ok(Math.abs(o.yaw - 13.8) < 0.001)
  assert.equal(o.pitch, -9)
  p.read(null)
  assert.equal(p.bumper, false)
  assert.equal(p.rx, 0)
  o.center()
  o.update(2)
  assert.ok(Math.abs(Math.sin(o.yaw)) < 0.001)
})
test('the boom shortens against the ground without changing orientation', () => {
  const c = new PerspectiveCamera(),
    p = new Vector3(0, 1, 0)
  const d = chase(c, p, 0.81, 0.6, 5, () => 0),
    q = c.quaternion.clone()
  assert.ok(c.position.y > 0.18 && d < 2)
  chase(c, p, 0.81, 0.6, 5, () => -30)
  assert.ok(c.quaternion.angleTo(q) < 0.00001)
})

test('holding the right stick can cross either vertical pole and leave the walking axis untouched', () => {
  const p = new Pad(),
    o = new Orbit()
  for (const sign of [-1, 1]) {
    o.reset()
    p.read({ axes: [0, 0, 0, sign], buttons: [] })
    for (let i = 0; i < 300; i++) {
      o.drag((3.65 * p.rx) / 60, (3.25 * p.ry) / 60)
      o.update(1 / 60)
    }
    assert.ok(-sign * o.pitch > Math.PI * 4)
    assert.equal(p.x, 0)
    assert.equal(p.y, 0)
    assert.equal(o.yaw, 0)
  }
})

test('an overhead slab shortens the chase boom while open air below remains flyable', () => {
  const c = new PerspectiveCamera()
  const p = new Vector3(3, 200, 1)
  const overhang = (x, y, z) => y >= 202 && z > 1
  const length = chase(c, p, 0, -Math.PI / 4, 8, () => 0, overhang)
  assert.ok(length > 2.8 && length < 2.84 && c.position.y < 202)
  assert.equal(
    chase(c, p, 0, 0, 8, () => 0, overhang),
    8,
  )
})
