import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { below, sharpness, addMirror } from '../src/mirror.js'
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
  assert.ok(forest.data instanceof Float32Array)
  assert.equal(forest.data.BYTES_PER_ELEMENT * 8, 32)
  let sunk = 0
  for (let i = 0; i < forest.count; i++) {
    const packed = forest.data[i * 8 + 5]
    // Same float lane as before. Four species bits and two depths in
    // quarter metres replace the old single depth in half metres.
    const mid = (packed >> 4) & 63, far = packed >> 10
    assert.ok(Number.isInteger(packed) && packed >= 0 && packed < 65536)
    assert.ok((packed & 15) <= 11 && mid <= 32 && far <= 32)
    // Retain the original 1.75 m cutoff (rounding to four half metres).
    if (Math.max(mid, far) >= 7) sunk++
  }
  // A few on the ridges, not the woods.
  assert.ok(sunk > 200 && sunk < forest.count * 0.25, sunk + ' of ' + forest.count)
  assert.ok(world.near)
})

test('a reflection survives a glance but refreshes on a camera cut, resize or sky change', () => {
  const camera = new T.PerspectiveCamera(60, 2, .5, 20000)
  camera.position.set(12, 108, 70)
  let width = 512, draws = 0, disposed = 0, target
  const renderer = {
    autoClear: true, getDrawingBufferSize: v => v.set(width, 512),
    getRenderTarget: () => null, setRenderTarget(t) { if (t) target = t }, render() { draws++ },
  }
  const lakeView = addMirror(renderer, {}, 0, () => {})
  lakeView.lakes = [lake]
  const draw = (saver = false) => {
    camera.updateMatrixWorld()
    return lakeView.draw(camera, false, saver)
  }
  assert.equal(draw(), true)
  assert.equal(draw(), false)
  assert.equal(draw(), true)
  camera.position.x += 3
  assert.equal(draw(), true)
  camera.rotation.y += .25
  assert.equal(draw(), true)
  camera.fov += 12
  camera.updateProjectionMatrix()
  assert.equal(draw(), true)
  width *= 2
  assert.equal(draw(), true)
  lakeView.invalidate()
  assert.equal(draw(), true)
  assert.equal(draw(true), false)
  assert.equal(draw(true), false)
  assert.equal(draw(true), true)
  assert.equal(draws, 8)
  camera.setViewOffset(512, 256, 0, 10, 512, 256)
  assert.equal(draw(), true)
  camera.clearViewOffset()
  assert.equal(draw(), true)
  target.addEventListener('dispose', () => disposed++)
  camera.position.y = 1200
  assert.equal(draw(), false)
  assert.equal(disposed, 0)
  for (let i=0; i<180; i++) draw()
  assert.equal(disposed, 1)
  assert.equal(lakeView.uniforms.mirror.value, null)
  camera.position.y = 108
  assert.equal(draw(), true)
})
