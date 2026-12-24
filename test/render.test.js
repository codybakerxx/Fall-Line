import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Scene,
  Vector3,
  PerspectiveCamera,
  BoxGeometry,
  Mesh,
  MeshPhysicalMaterial,
} from 'three'
import { cascades } from '../src/cascades.js'
import { optics } from '../src/finish.js'

function stub(floating) {
  const passes = []
  let target = null
  return {
    extensions: { has: () => floating },
    passes,
    clear() {},
    getDrawingBufferSize: (v) => v.set(960, 540),
    setRenderTarget: (t) => (target = t),
    getRenderTarget: () => target,
    render: (scene, camera) =>
      passes.push({ target, scene, camera, drawn: (scene.children ?? []).filter((m) => m.layers.test(camera.layers)).map((m) => [m, m.material]) }),
  }
}
test('cascades track translation, reuse stationary depth and invalidate after a device reset', () => {
  const renderer = stub(true)
  const scene = new Scene(),
    tree = new Mesh(new BoxGeometry(), new MeshPhysicalMaterial()),
    ground = new Mesh(new BoxGeometry()),
    cutout = new MeshPhysicalMaterial()
  scene.add(tree, ground)
  const shadows = cascades(renderer, scene, 2)
  shadows.add(tree, cutout)
  const center = new Vector3(1, 5, 7)
  const usual = tree.material
  shadows.draw(center)
  assert.equal(renderer.passes.length, 3)
  for (const { target, camera, drawn } of renderer.passes) {
    // Only listed casters are drawn, each with its own cut-out.
    assert.deepEqual(drawn, [[tree, cutout]])
    assert.ok(target.depthTexture.isDepthTexture)
    assert.ok(center.clone().project(camera).length() < 0.01)
  }
  assert.equal(tree.material, usual)
  assert.equal(renderer.getRenderTarget(), null)
  renderer.passes.length = 0
  shadows.draw(center)
  assert.ok(renderer.passes.length < 3, 'a still scene redraws every volume')
  renderer.passes.length = 3
  shadows.draw(new Vector3(400, 0, 0))
  assert.equal(renderer.passes.length, 6)
  shadows.invalidate()
  shadows.draw(new Vector3(400, 0, 0))
  assert.equal(renderer.passes.length, 9)
})
test('only High and Ultra use the HDR post pass and both survive missing float buffers', () => {
  for (const caps of [true, false])
    for (const tier of [0, 1, 2, 3]) {
      const r = stub(caps),
        s = new Scene(),
        camera = new PerspectiveCamera()
      const lens = optics(r, s, camera, tier)
      lens.resize()
      lens.render(0.4)
      assert.equal(r.passes.length, caps && tier > 1 ? 2 : 1)
      const last = r.passes.at(-1)
      assert.equal(last.target, null)
      if (r.passes.length > 1) {
        assert.equal(last.scene.material.uniforms.motion.value, 0.4)
        assert.equal(r.passes[0].target.width, 960)
        assert.equal(r.passes[0].target.height, 540)
      }
    }
})
