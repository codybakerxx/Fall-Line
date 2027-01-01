import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Scene } from 'three'
import { createWake } from '../src/wake.js'
import { addWater } from '../src/water.js'

function wading(quality = 1) {
  const scene = new Scene(), wake = createWake(scene, quality)
  const { footWaves, bootJets, wakeBounds } = wake.uniforms
  const run = { mode: 'walk', x: 42, z: 7440, y: 1494.81, yaw: 0, speed: 1.5, cycle: 0, wetDepth: .15 }
  return { scene, wake, run, waves: footWaves.value, jets: bootJets.value, bounds: wakeBounds.value, drops: scene.children[0] }
}

test('one impulse per boot plant stays fixed as he moves and turns', () => {
  const { wake, run, waves, jets, bounds, drops } = wading()
  wake.step(run, 0)
  wake.update(.1, true)
  assert.ok(drops.visible)
  assert.ok(waves[0].x < run.x && waves[0].y < run.z)
  assert.equal(jets[0].z, 1494)
  const left = waves[0].clone()
  run.x++
  run.cycle = .49
  wake.step(run, .4)
  wake.update(.41, true)
  assert.equal(waves.filter(w => w.w > 0).length, 1)
  assert.ok(!drops.visible)
  run.yaw = Math.PI / 2
  run.cycle = .5
  wake.step(run, .5)
  wake.update(.6, true)
  assert.ok(waves[1].x > run.x && waves[1].y > run.z)
  assert.ok(jets[0].w < 0 && jets[1].w > 0)
  assert.ok(waves[0].x === left.x && waves[0].y === left.y)
  assert.ok(waves[0].w > 0 && waves[0].w < left.w)
  assert.ok(bounds.w > 0 && drops.visible)
})

test('dry feet, standing still, jumping and pausing do not generate spray', () => {
  const { wake, run, bounds, drops } = wading()
  for (const change of [{ wetDepth: 0 }, { speed: 0 }, { mode: 'hop' }]) {
    wake.step({ ...run, ...change }, 0)
    wake.update(.1, true)
    assert.ok(!drops.visible && bounds.w === 0)
  }
  wake.step(run, 1)
  wake.update(1.1, false)
  assert.ok(!drops.visible && bounds.w === 0)
  wake.update(1.1, true)
  assert.ok(drops.visible && bounds.w > 0)
  wake.update(3, true)
  assert.ok(!drops.visible && bounds.w === 0)
  wake.clear()
  wake.update(1.1, true)
  assert.ok(!drops.visible && bounds.w === 0)
})

test('the waterline follows both moving shins and disappears when the pilot leaves', () => {
  const { wake, run } = wading()
  const joints = {}, root = new Object3D()
  for (const side of ['L', 'R']) {
    const x = side === 'L' ? -1 : 1
    const knee = joints['Shin' + side] = new Object3D()
    const boot = joints['Boot' + side] = new Object3D()
    knee.position.set(x, 1494.2, 2)
    boot.position.set(x, 1493.8, 0)
    root.add(knee, boot)
  }
  wake.update(1, true, run, { root, joints })
  const [a, b] = wake.uniforms.wetShins.value
  assert.equal(a.x, -1)
  assert.equal(b.x, 1)
  assert.ok(Math.abs(a.y - 1) < .0001 && a.w === 1)
  joints.BootR.position.y = 1494.2
  wake.update(2, true, run, { root, joints })
  assert.ok(a.w && !b.w)
  wake.update(3, false)
  assert.equal(a.w, 0)
})

test('a fast step displaces more water but a submerged boot throws less spray', () => {
  const { wake, run, jets, waves } = wading()
  const impulse = (speed, wetDepth) => {
    wake.clear()
    wake.step({ ...run, wetDepth, speed }, 0)
    wake.update(.08, true)
    return { slope: waves[0].w, spray: Math.abs(jets[0].w) }
  }
  const slow = impulse(.7, .1), fast = impulse(3, .1)
  assert.ok(fast.slope > slow.slope && fast.spray > slow.spray)
  assert.ok(impulse(3, .5).spray < fast.spray)
  assert.ok(impulse(.7, .02).slope < slow.slope)
})

test('lake and fjord share a fixed pool and a single instanced spray draw', () => {
  for (const quality of [0, 3]) {
    const { scene, wake, run, waves, drops } = wading(quality)
    const seed = drops.geometry.getAttribute('seed')
    assert.ok(seed.array.byteLength < 2048)
    for (let i = 0; i < 1200; i++) {
      run.cycle = i / 72
      wake.step(run, i / 120)
      wake.update(i / 120, true)
    }
    assert.equal(scene.children.length, 1)
    assert.equal(drops.geometry.getAttribute('seed'), seed)
    assert.equal(waves.length, 6)
    assert.equal(waves.filter(w => w.w > 0).length, 5)
    for (const lakes of [[], null]) {
      addWater(scene, { quality }, { waves: {} }, null, lakes, {}, wake)
      assert.equal(scene.children.at(-1).material.uniforms.footWaves.value, waves)
    }
    addWater(scene, { quality }, { waves: {} }, null, null, null)
    assert.doesNotMatch(scene.children.at(-1).material.fragmentShader, /wakeSlope/)
  }
})
