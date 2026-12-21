import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { Run } from '../src/run.js'
import { terrain, starts } from '../src/world.js'
import { addOutcrops } from '../src/outcrops.js'
import { addBridge } from '../src/bridge.js'
import { addLandmarks } from '../src/landmarks.js'
import { forest } from '../src/flora.js'

for (const [quality, tag] of ['low', 'medium', 'high', 'ultra'].entries()) {
  const scene = new Scene()
  const w = terrain(quality < 2, quality)
  const town = addLandmarks(scene, w)
  const bridge = addBridge(scene, w)
  const outcrops = addOutcrops(scene, w)
  const trees = forest(w, outcrops.ledges)
  const obstructed = (x, y, z) =>
    town.collide(x, y, z) ||
    bridge.collide(x, y, z) ||
    trees.collide(x, y, z) ||
    outcrops.collide(x, y, z)

  test(tag + ' · viaduct deck is solid and the central span is open', () => {
    assert.ok(bridge.collide(-1350, 415, -1200))
    for (let x = -1388; x <= -1312; x += 2)
      for (let y = 255; y <= 338; y += 1) assert.ok(!bridge.collide(x, y, -1200))
  })
  test(tag + ' · stand of trees has physical trunks', () => {
    const [x, y, z] = trees.cells[0].rows
    assert.ok(trees.collide(x, y + 1, z))
  })
  for (const [index, site] of starts.entries()) {
    test(tag + ' / ' + site.name + ' · complete run with live scenery, then walk', () => {
      const run = new Run(w, obstructed)
      run.reset(index)
      const dt = 1 / 120
      for (let j = 0; j < 480; j++) run.step(dt, { forward: 1 })
      assert.ok(run.action())
      for (let j = 0; j < 18000 && run.mode === 'air'; j++) {
        bridge.update(j * dt)
        run.step(dt)
        if (run.f.time > 6 && !run.f.opening && run.clearance < 145) run.action()
      }
      assert.equal(run.mode, 'landed', run.reason)
      assert.ok(Math.hypot(run.x - site.x, run.z - site.lz) < 35)
      const z = run.z
      assert.ok(run.explore())
      assert.equal(run.f, null)
      for (let j = 0; j < 120; j++) run.step(dt, { forward: 1 })
      assert.ok(run.z < z - 2)
    })
  }
}
