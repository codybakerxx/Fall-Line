import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Scene,
  Vector3,
  PerspectiveCamera,
  BoxGeometry,
  Mesh,
  MeshPhysicalMaterial,
  Group,
} from 'three'
import { cascades } from '../src/cascades.js'
import { optics } from '../src/finish.js'

function stub(floating) {
  const passes = []
  let target = null
  return {
    extensions: { has: () => floating },
    passes,
    getDrawingBufferSize: (v) => v.set(960, 540),
    setRenderTarget: (t) => (target = t),
    getRenderTarget: () => target,
    render: (scene, camera) => passes.push({ target, scene, camera }),
  }
}
test('cascades track translation, reuse stationary depth and invalidate after a device reset', () => {
  const renderer = stub(true)
  const scene = new Scene(),
    pilot = new Group(),
    ridge = new Group()
  const indicator = new Mesh(new BoxGeometry(), new MeshPhysicalMaterial())
  const mountain = new Mesh(new BoxGeometry())
  ridge.name = 'Mountain'
  ridge.add(mountain)
  scene.add(indicator, ridge, pilot)
  const shadows = cascades(renderer, scene, 2)
  shadows.bind({ root: pilot })
  const center = new Vector3(1, 5, 7)
  shadows.draw(center)
  assert.equal(renderer.passes.length, 3)
  for (const { target, camera } of renderer.passes) {
    assert.ok(target.depthTexture.isDepthTexture)
    assert.ok(indicator.layers.test(camera.layers) && mountain.layers.test(camera.layers))
    assert.ok(center.clone().project(camera).length() < 0.01)
  }
  assert.equal(scene.overrideMaterial, null)
  assert.equal(renderer.getRenderTarget(), null)
  shadows.draw(center)
  assert.equal(renderer.passes.length, 3)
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
