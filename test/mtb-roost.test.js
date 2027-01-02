import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { createRoost } from '../src/mtb-roost.js'

function ride() {
  const scene = new Scene(), roost = createRoost(scene)
  const bike = { x: 0, y: 0, z: 0, pitch: 0, cross: 0, yaw: 0, vx: 0, vy: 0, vz: 12,
    speed: 12, rate: 0, rear: 0, skid: 0, brake: 0, floor: () => 0, landTime: 1, surface: 'dirt' }
  let time = 0
  function move(input, ticks = 60) {
    Object.assign(bike, input)
    for (let i = 0; i < ticks; i++) {
      bike.z += 0.1
      time += 1 / 120
      roost.step(bike, 1 / 120, time)
    }
    roost.draw(time)
  }
  return { move, roost, strip: scene.children[0], dust: scene.children[1] }
}

test('skids leave a wider print and more gravel, with no new spray on wood or in flight', () => {
  const coast = ride(), skid = ride()
  coast.move({})
  skid.move({ skid: 1 })
  const width = ({ strip }) => strip.geometry.attributes.mark.getW(4)
  assert.ok(width(skid) > width(coast) * 1.7)
  assert.ok(skid.dust.geometry.drawRange.count > coast.dust.geometry.drawRange.count * 3)
  for (const input of [{ air: 0.1 }, { surface: 'wood' }, { stoppie: 1 }, { speed: 0 }]) {
    const r = ride()
    r.move(input)
    assert.equal(r.dust.visible, false)
  }
})

test('air separates the tyre prints, old particles settle, and dismount clears both pools', () => {
  const { move, strip, dust, roost } = ride()
  move({ skid: 1 })
  move({ air: 1 }, 180)
  assert.equal(dust.visible, false)
  move({ air: 0 })
  assert.ok(dust.visible && strip.visible)
  const { mark, position } = strip.geometry.attributes
  let gap = false
  for (let i = 2; i < position.count; i += 2) if (position.getZ(i) - position.getZ(i - 2) > 1) {
    gap = true
    assert.equal(mark.getZ(i), 0)
    assert.equal(mark.getZ(i - 2), 0)
  }
  assert.ok(gap)
  roost.clear()
  assert.ok(!dust.visible && !strip.visible)
})
