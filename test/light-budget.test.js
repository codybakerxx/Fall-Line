import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { uniforms as air } from '../src/air.js'
import { cascades } from '../src/cascades.js'
import { Daylight } from '../src/daylight.js'
import { pilotShadow } from '../src/shadow.js'

function renderer() {
  let target = null
  const draws = []
  return {
    autoClear: true,
    draws,
    setRenderTarget: (t) => (target = t),
    getRenderTarget: () => target,
    render() {
      draws.push({ target, mipmaps: target.texture.generateMipmaps, rows: target.scissor.w })
    },
  }
}

test('shadow passes use one colour byte per pixel and preserve depth comparisons and pilot filtering', () => {
  for (const tier of [0, 1, 2, 3]) {
    const r = renderer(),
      pilot = pilotShadow(r, { root: new T.Group() }, { height: () => 0 }),
      shadows = cascades(r, new T.Scene(), tier, pilot.uniforms)
    pilot.draw()
    shadows.draw(new T.Vector3())
    for (const { target } of r.draws) {
      assert.equal(target.texture.format, T.RedFormat)
      assert.equal(target.texture.type, T.UnsignedByteType)
    }
    const { target: mask } = r.draws[0]
    assert.equal(mask.texture, shadows.uniforms.silhouette.value)
    assert.equal(mask.depthBuffer, false)
    assert.equal(mask.texture.minFilter, T.LinearMipmapLinearFilter)
    assert.ok(mask.texture.generateMipmaps)
    assert.equal(r.draws.length - 1, [0, 1, 3, 3][tier])
    r.draws.slice(1).forEach(({ target }, i) => {
      assert.equal(target.depthTexture, shadows.uniforms['shadowMap' + i].value)
      assert.equal(target.depthTexture.compareFunction, T.LessEqualCompare)
      assert.equal(target.depthTexture.type, T.UnsignedIntType)
      assert.equal(target.depthTexture.minFilter, T.LinearFilter)
    })
  }
})

test('daylight primes both pairs, retires the unused pair at a fixed hour and releases both on Day', () => {
  const r = renderer(),
    maps = { light: new T.Texture(), farLight: new T.Texture({ width: 1024 }) },
    clock = new Daylight(r, maps, { low: true }),
    live = new Set()
  function startPair() {
    r.draws.length = 0
    clock.update(1 / 30)
    const pair = r.draws.slice(0, 2).map((draw) => draw.target)
    assert.deepEqual(r.draws.map((d) => d.mipmaps), [true, true, false])
    for (const t of pair) {
      assert.equal(t.texture.format, T.RGBAFormat)
      live.add(t)
      t.addEventListener('dispose', () => {
        assert.notEqual(air.lightMap.value, t.texture)
        assert.notEqual(air.farLight.value, t.texture)
        assert.ok(live.delete(t))
      })
    }
    return pair
  }
  function finishPair(pair) {
    for (let i = 0; i < 60 && clock.busy; i++) clock.update(1 / 30)
    assert.equal(clock.busy, null)
    assert.equal(air.lightMap.value, pair[0].texture)
    assert.equal(air.farLight.value, pair[1].texture)
    for (const t of pair) assert.ok(t.texture.generateMipmaps)
  }
  clock.set('cycle')
  const first = startPair()
  assert.equal(air.lightMap.value, maps.light)
  finishPair(first)
  const second = startPair()
  assert.equal(air.lightMap.value, first[0].texture)
  finishPair(second)
  assert.equal(live.size, 4)
  clock.update(1 / 30)
  assert.equal(r.draws.at(-1).target, first[0])
  clock.set('morning')
  assert.equal(clock.busy, null)
  assert.equal(live.size, 2)
  assert.equal(air.lightMap.value, second[0].texture)
  assert.equal(air.farLight.value, second[1].texture)

  clock.set('cycle')
  assert.equal(live.size, 0)
  const resumed = startPair()
  clock.set('golden')
  assert.equal(air.lightMap.value, resumed[0].texture)
  assert.equal(air.farLight.value, resumed[1].texture)
  for (const { target, rows } of r.draws.slice(-2)) assert.equal(rows, target.height)
  clock.set('cycle')
  finishPair(startPair())
  startPair()
  clock.set('day')
  assert.equal(air.lightMap.value, maps.light)
  assert.equal(air.farLight.value, maps.farLight)
  assert.equal(live.size, 0)
  assert.equal(clock.busy, null)
  assert.equal(r.getRenderTarget(), null)
  assert.equal(r.autoClear, true)
})

test('ambient contact follows both live boots and the mask restores visibility after a failed draw', () => {
  const r = renderer()
  const root = new T.Group(), joints = { BootL: new T.Bone(), BootR: new T.Bone() }
  root.visible = false
  root.add(joints.BootL, joints.BootR)
  root.position.set(12, 1, -3)
  joints.BootL.position.set(-.125, -.875, 0)
  joints.BootR.position.set(.125, -.75, 0)
  const mask = pilotShadow(r, { root, joints }, { height: () => 0 })
  r.render = scene => scene.updateMatrixWorld()
  mask.draw()
  assert.deepEqual(mask.uniforms.bootLeft.value.toArray(), [11.875, .125, -3])
  assert.deepEqual(mask.uniforms.bootRight.value.toArray(), [12.125, .25, -3])
  assert.equal(root.visible, false)
  r.render = () => { throw Error('lost context') }
  assert.throws(mask.draw, /lost context/)
  assert.equal(r.getRenderTarget(), null)
  assert.equal(root.visible, false)
})

test('the rider shadow stops at the banked bridge instead of appearing again below it', () => {
  const r = renderer(), root = new T.Group()
  const mask = pilotShadow(r, {root}, {height: () => 0})
  const bike = {center:new T.Vector3(2,3,5),silhouette: new T.Scene()}
  const support = {surface:'wood', heading:0, grade:Math.atan(.2), cross:Math.atan(.1), x:2,z:5,bed:2}
  mask.draw(bike, support)
  const depth = (x,y,z) => mask.uniforms.deckPlane.value.dot(new T.Vector4(x,y,z,1))
  assert.ok(Math.abs(depth(3,1.7,7)) < 1e-6)
  assert.ok(depth(3,.2,7) < -.6)
  mask.draw(bike,{...support,air:.2})
  assert.equal(depth(3,.2,7),1)
  mask.draw()
  assert.equal(depth(3,.2,7),1)
})
