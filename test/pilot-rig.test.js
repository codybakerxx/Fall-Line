import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createPilot } from '../src/pilot.js'
import { ankle, contact, HIP, SHIN, THIGH } from '../src/gait.js'
import { strideLength } from '../src/run.js'

// Rest transforms are shared by the animation, fabric anchors and impact shapes.
// Check against the rig itself so a drift in both exports cannot mask a mismatch.
const rest = {
  Pelvis: [null, 0, 0, 0],
  Torso: ['Pelvis', 0, 0.081, 0],
  Helmet: ['Torso', 0, 0.5, -0.013],
  Container: ['Torso', 0, 0, 0],
}
for (const [side, sign] of [['L', -1], ['R', 1]]) {
  rest['Upper' + side] = ['Torso', sign * 0.176, 0.365, 0]
  rest['Lower' + side] = ['Upper' + side, 0, -0.302, 0]
  rest['Glove' + side] = ['Lower' + side, 0, -0.267, 0]
  rest['Thigh' + side] = ['Pelvis', sign * HIP[0], HIP[1], 0]
  rest['Shin' + side] = ['Thigh' + side, 0, -THIGH, 0]
  rest['Boot' + side] = ['Shin' + side, 0, -SHIN, 0]
}

async function open(file) {
  const bytes = await readFile(new URL('../public/' + file, import.meta.url))
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  return (await new GLTFLoader().parseAsync(buffer, '')).scene
}
async function dress(t, tier) {
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
    const b = await readFile(new URL('../public/' + url.slice(2), import.meta.url))
    return this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
  })
  return createPilot(tier)
}

test('both models share the pivots and are whole: joints, weights, normals and layout', async () => {
  const faces = {}
  for (const file of ['pilot.glb', 'pilot-hi.glb']) {
    const scene = await open(file)
    for (const [name, [parent, x, y, z]] of Object.entries(rest)) {
      const o = scene.getObjectByName(name),
        label = file + ' ' + name
      assert.equal(o.parent, parent ? scene.getObjectByName(parent) : scene, label)
      assert.ok(o.position.distanceTo(new Vector3(x, y, z)) < 1e-6, label)
      assert.ok(o.scale.equals(new Vector3(1, 1, 1)) && Math.abs(o.quaternion.w) === 1, label)
    }
    const suit = scene.getObjectByName('Suit')
    assert.deepEqual(
      new Set(suit.skeleton.bones.map((b) => b.name)),
      new Set(Object.keys(rest)),
    )
    for (const name of ['Suit', 'Shell', 'Visor']) {
      const mesh = scene.getObjectByName(name),
        { position, normal, uv, skinWeight } = mesh.geometry.attributes,
        n = new Vector3()
      if (name !== 'Suit') assert.equal(mesh.parent.name, 'Helmet')
      for (let i = 0; i < position.count; i++) {
        assert.ok(Math.abs(n.fromBufferAttribute(normal, i).length() - 1) < 2e-3, file + name)
        assert.ok(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1)
        if (skinWeight) {
          const w = skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i)
          assert.ok(Math.abs(w - 1) < 1e-3)
        }
      }
      assert.ok(mesh.geometry.index.array.every((k) => k < position.count))
      faces[file + name] = mesh.geometry.index.count / 3
    }
  }
  for (const name of ['Suit', 'Shell', 'Visor'])
    assert.ok(faces['pilot-hi.glb' + name] >= 3 * faces['pilot.glb' + name], name)
})

test('the skin follows its joints without stretching, in every pose', async (t) => {
  const pilot = await dress(t, 0)
  const suit = pilot.root.getObjectByName('Suit'),
    { index, attributes } = suit.geometry
  const edges = []
  for (let i = 0; i < index.count; i += 3)
    edges.push([index.getX(i), index.getX(i + 1)], [index.getX(i + 1), index.getX(i + 2)])
  const a = new Vector3(),
    b = new Vector3()
  const lengths = () => {
    pilot.root.updateMatrixWorld(true)
    suit.skeleton.update()
    return edges.map(([i, j]) => suit.getVertexPosition(i, a).distanceTo(suit.getVertexPosition(j, b)))
  }
  const bind = edges.map(([i, j]) =>
    a.fromBufferAttribute(attributes.position, i).distanceTo(b.fromBufferAttribute(attributes.position, j)),
  )
  const lying = { age: 1, time: 0.8, still: 1, rise: 0, flight: 0.6, spread: 0, hit: 6, pitch: 0, drop: 0.3 }
  for (const [name, pose] of Object.entries({
    standing: {},
    sprinting: { cycle: 0.1, pace: 7.6, walk: 1 },
    flying: { flight: 1, spread: 1 },
    diving: { flight: 1, spread: 1, tuck: 1 },
    canopy: { chute: 1 },
    kneeling: { flop: { ...lying, rise: 0.5 } },
  })) {
    pilot.update({ time: 2, ...pose })
    // Five kilometres out must look exactly like the launch.
    pilot.root.position.set(0, 0, 0)
    const here = lengths()
    pilot.root.position.set(-3120, 1800, -4870)
    const away = lengths()
    let worst = 0
    here.forEach((d, i) => {
      worst = Math.max(worst, d - bind[i])
      assert.ok(Math.abs(d - away[i]) < 2e-5, name + ' trembles far from the origin')
    })
    // Knee to chest pulls the seat of any suit. That pose lasts a tenth of a second.
    assert.ok(worst < (name === 'kneeling' ? 0.16 : 0.075), name + ' stretches the suit by ' + worst.toFixed(3))
  }
})

test('boots stay where they are planted at every speed', async (t) => {
  const pilot = await dress(t, 0)
  const { BootL, BootR } = pilot.joints
  const heel = new Vector3(0, -0.108, 0.052),
    ball = new Vector3(0, -0.108, -0.118)
  for (const pace of [1.4, 2.4, 4, 7.6]) {
    const length = strideLength(pace),
      n = 240
    for (const [boot, offset] of [[BootL, 0], [BootR, 0.5]]) {
      let slide = 0,
        depth = 0,
        lift = 1
      for (const tip of [heel, ball]) {
        let last = null
        for (let i = 0; i <= n; i++) {
          const phase = (i / n + offset) % 1
          pilot.update({ cycle: i / n, pace, walk: 1 })
          pilot.root.updateMatrixWorld(true)
          const p = boot.localToWorld(tip.clone())
          p.y += 0.96
          // Where that point is on the ground as the pilot moves forward.
          p.z -= (i / n) * length
          depth = Math.min(depth, p.y)
          const share = phase / contact(pace)
          // The heel leads and the ball follows; each must be still while down.
          const down = tip === heel ? share > 0.22 && share < 0.4 : share > 0.3 && share < 0.9
          if (down && last) slide = Math.max(slide, Math.hypot(p.z - last.z, p.x - last.x) * n)
          if (down) lift = Math.min(lift, 0.05 - p.y)
          last = down ? p : null
        }
      }
      // Metres of drift per whole stride, if it kept drifting that fast.
      assert.ok(slide < 0.22 * length, pace + ' m/s slides ' + slide.toFixed(2))
      assert.ok(depth > -0.035, pace + ' m/s sinks ' + depth.toFixed(3))
      assert.ok(lift > 0, pace + ' m/s floats')
    }
  }
})

test('a stride has no jumps, from the slowest stroll to a sprint and between them', () => {
  const p = [0, 0, 0],
    q = [0, 0, 0]
  for (let v = 0.3; v < 7.7; v += 0.35) {
    for (let i = 0; i < 1000; i++) {
      ankle(p, i / 1000, v)
      ankle(q, (i + 1) / 1000, v)
      assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.012 && Math.abs(p[2] - q[2]) < 0.05, v + ' at ' + i)
      ankle(q, i / 1000, v + 0.02)
      assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.03, 'speeding up at ' + v)
    }
  }
})
