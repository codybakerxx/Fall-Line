import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { traffic } from '../src/ski-traffic.js'
import { visitors, pose } from '../src/ski-suits.js'
import { Track, spray, remoteTracks } from '../src/tracks.js'
import { festivities } from '../src/cheer.js'
import { createSplash } from '../src/splash.js'

const row = x => [x, 100, 10, 1, 0, 0, 1, 0, .61, .99]
test('unchanged tips are clean, a wrapped ribbon sends both edges and the retiring depth', () => {
  const track = new Track(6)
  for (let i = 0; i < 5; i++) track.add(...row(i))
  track.flush()
  for (const a of [track.at, track.mark, track.lie]) a.clearUpdateRanges()
  track.add(...row(5))
  track.tip(...row(5.4))
  track.flush()
  const sort = a => a.updateRanges.slice().sort((x, y) => x.start - y.start)
  assert.deepEqual(sort(track.at), [{ start: 0, count: 6 }, { start: 30, count: 6 }])
  assert.deepEqual(sort(track.lie), sort(track.at))
  assert.deepEqual(sort(track.mark), [{ start: 0, count: 16 }, { start: 40, count: 8 }])
  const v = track.at.version
  track.tip(...row(5.4))
  track.flush()
  assert.equal(track.at.version, v)
  track.tip(...row(5.4), 1)
  track.flush()
  assert.equal(track.at.version, v + 1)
  track.clear()
  assert.equal(track.geometry.drawRange.count, 0)
})

test('spray uploads new births alone, including both ends after a wrap, then runs on shader time', () => {
  const dust = spray(6)
  const { at, go } = dust.mesh.geometry.attributes
  const emit = t => dust.puff(t, 0, 2, 3, 0, 3, 0, .8)
  for (let i = 0; i < 5; i++) emit(i / 10)
  dust.update(.5)
  for (const a of [at, go]) {
    assert.deepEqual(a.updateRanges, [{ start: 0, count: 20 }])
    a.clearUpdateRanges()
  }
  emit(.55)
  emit(.59)
  dust.update(.6)
  assert.deepEqual(at.updateRanges, [{ start: 20, count: 4 }, { start: 0, count: 4 }])
  assert.deepEqual(go.updateRanges, at.updateRanges)
  const v = at.version
  dust.update(1)
  assert.equal(at.version, v)
  dust.update(2.5)
  assert.equal(dust.mesh.visible, false)
  dust.update(.7)
  assert.ok(dust.mesh.visible)
  dust.clear()
  emit(3)
  dust.update(3)
  assert.equal(dust.mesh.geometry.drawRange.count, 1)
})

test('distant tracks batch locally without joining different riders, with a hard cap through repeated returns', () => {
  const scene = new T.Scene()
  const segments = Array.from({ length: 25 }, (_, i) => ({ x: Math.floor(i / 2) * 520 + 20 * (i % 2), y: 0, z: 0 }))
  const update = remoteTracks(scene, null, segments, 3, 2, (b, track) => {
    for (let j = 0; j < 3; j++) track.add(...row(b.x + j))
  })
  for (let i = 0; i < 50; i++) {
    const at = segments[2 * (i % 12)]
    update(at, 120)
    update(at, 120)
    const visible = scene.children.filter(m => m.visible)
    assert.ok(scene.children.length <= 2)
    assert.equal(visible.length, 1)
    const { index, attributes, drawRange } = visible[0].geometry
    assert.equal(drawRange.count, 24)
    assert.equal(attributes.position.getX(index.getX(0)), at.x)
    for (let k = 0; k < drawRange.count; k += 6)
      assert.equal(attributes.position.getX(index.getX(k + 1)) - attributes.position.getX(index.getX(k)), 1)
  }
})

test('route bounds retain every near rider, including lateral offsets, stops, loops and impact slides', () => {
  const l = { from: 0, n: 100 }, data = new Float32Array(700)
  for (let i = 0; i < l.n; i++) data.set([i, 0, 2 * i, -i, 0, 0, .5], i * 7)
  const p = { l, seed: 3, lag: 0, delay: 0, T: 15.4, stop: 5, wait: 3, aside: 8 }
  const hill = traffic([p], { data, rate: 10 }, { top: () => 0 }, [])
  for (let i = 0; i < 1900; i++) {
    const t = i / 60
    if (i === 800) p.hit = { at: t, span: 4, pause: 1, side: 1, severe: false, vx: 75, vz: 4 }
    const state = hill.sample(p, t, {}, true)
    assert.deepEqual(hill.sample(p, t, {}, true, state, .7), state)
    if (!p.hit) assert.equal(hill.sample(p, t, {}, false, { x: 1000, z: 4000 }, 48), null)
  }
})

test('a nearby rider always has a fresh pose after distant animation or reverse scrubbing', () => {
  let texture
  const skins = {
    flex(shader, vars) { texture = vars.visitorPoses.value },
    fleet() { return { mesh: new T.Mesh(new T.InstancedBufferGeometry()), spot: new T.InstancedBufferAttribute(new Float32Array(4), 4) } },
  }
  const p = { seed: 3, kind: 'ski' }
  const bodies = visitors(skins, [p])
  const state = { x: 1, y: 0, z: 3, yaw: .2, pitch: .05, roll: 0, speed: 20, deep: .43, stagger: 0, drop: 0, brake: 0, turn: .1 }
  for (const t of [0, .16, .18, .19, 1.2, .1]) {
    bodies.begin()
    bodies.add(p, state, 0, t, t === .1 ? 30 : 200)
    bodies.flush()
    assert.ok(texture.image.data.every(Number.isFinite))
  }
  const expected = new Float32Array(320)
  pose(expected, 0, p, state, 0, .1)
  assert.deepEqual(texture.image.data, expected)
})

test('finished effects sleep and restore their visible phase on a backward seek', () => {
  const scene = new T.Scene()
  const party = festivities(scene, () => 0, true)
  const at = { x: 0, z: 0 }
  party.start(1, at, { ...at, ring: 0, points: 100 })
  party.shower(1.5, at)
  party.update(15)
  assert.ok(scene.children.every(m => !m.visible))
  party.update(2)
  assert.ok(scene.children.every(m => m.visible))
  party.stop()
  assert.ok(scene.children.every(m => !m.visible))
  const splash = createSplash(true)
  splash.userData.animate(6)
  assert.ok(!splash.visible)
  splash.userData.animate(.45)
  assert.ok(splash.visible && splash.children.every(m => m.visible))
})
