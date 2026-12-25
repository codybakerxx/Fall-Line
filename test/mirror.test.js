import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { below, sharpness } from '../src/mirror.js'
import { scenery, world } from './mountain.js'

const lake = ['l', 0, 0, 100, 60, 80]

test('a lake shows the far shore where its reflection belongs', () => {
  const camera = new T.PerspectiveCamera(60, 2, 0.5, 20000),
    eye = new T.PerspectiveCamera()
  camera.position.set(12, 108, 70)
  camera.rotation.set(-0.12, 0.2, 0.05, 'YXZ')
  camera.updateMatrixWorld()
  const read = below(camera, 100, eye)
  assert.ok(Math.abs(eye.position.y - 92) < 1e-9)
  for (const tree of [[-30, 130, -400], [40, 112, -90], [-80, 900, -3000]].map((p) => new T.Vector3(...p))) {
    // Where the water shows it: on the way from the eye under the lake to the tree.
    const t = (100 - eye.position.y) / (tree.y - eye.position.y),
      spot = eye.position.clone().lerp(tree, t),
      a = spot.clone().applyMatrix4(read),
      b = tree.clone().applyMatrix4(eye.matrixWorldInverse).applyMatrix4(eye.projectionMatrix)
    assert.ok(Math.abs(a.x - (b.x + 1) / 2) < 1e-6 && Math.abs(a.y - (b.y + 1) / 2) < 1e-6)
    // Above the water it is drawn, under it nothing is.
    assert.ok(b.z > -1 && b.z < 1)
    const drowned = tree.clone().setY(97).applyMatrix4(eye.matrixWorldInverse).applyMatrix4(eye.projectionMatrix)
    assert.ok(drowned.z < -1 || drowned.z > 1)
  }
})

test('only a lake he looks across is drawn twice', () => {
  const at = (x, y, z) => sharpness(lake, { x, y, z })
  assert.equal(at(0, 103, 100), 1)
  assert.equal(at(0, 99, 100), 0) // under water
  assert.equal(at(0, 900, 60), 0) // from high above
  assert.equal(at(0, 110, 4000), 0) // far away
  assert.ok(at(0, 200, 900) > 0 && at(0, 200, 900) < 1)
})

test('trees on a crest go down with the coarser land that is drawn far off', async () => {
  const { forest } = await scenery(3)
  let sunk = 0
  for (let i = 0; i < forest.count; i++) {
    const kind = forest.data[i * 8 + 5]
    assert.ok(Number.isInteger(kind) && kind >= 0 && kind < 256)
    if (kind > 63) sunk++
  }
  // A few on the ridges, not the woods.
  assert.ok(sunk > 200 && sunk < forest.count * 0.25, sunk + ' of ' + forest.count)
  assert.ok(world.near)
})
