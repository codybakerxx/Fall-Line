import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fresh, GRABS, Ride } from '../src/board.js'
import { SOLE } from '../src/gait.js'
import { addKit, poise, posture } from '../src/kit.js'
import { createPilot } from '../src/pilot.js'
import { drawnHeight } from '../src/ground.js'
import { meshOf } from '../src/skins.js'

async function dress(t, tier = 0) {
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
    const b = await readFile(new URL('../public/' + url.slice(2), import.meta.url))
    return this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
  })
  return createPilot(tier)
}

// Same equipment vertices and instance transforms as the moving skin shader.
function equipment(height, park) {
  const shown = []
  function fleet(builder, n) {
    const f = {
      mesh: new T.Mesh(meshOf(builder)),
      spot: new T.InstancedBufferAttribute(new Float32Array(n * 4), 4),
      tilt: new T.InstancedBufferAttribute(new Float32Array(n * 3), 3),
    }
    shown.push(f)
    return f
  }
  const kit = addKit(new T.Scene(), { fleet }, { park }, height, true)
  return { kit, shown }
}
function clearance({ spot, tilt, mesh }, h) {
  const p = new T.Vector3(),
    q = new T.Quaternion().setFromEuler(new T.Euler(tilt.getX(0), spot.getW(0), tilt.getY(0), 'YXZ')),
    centre = new T.Vector3().fromBufferAttribute(spot, 0),
    vertices = mesh.geometry.attributes.position
  let gap = Infinity
  for (let j = 0; j < vertices.count; j++) {
    p.fromBufferAttribute(vertices, j).applyQuaternion(q).add(centre)
    gap = Math.min(gap, p.y - h(p.x, p.z))
  }
  // Vertices alone miss the crown of a ramp that runs through a
  // triangle. Sample inside the base faces and diagonals as well.
  const indices = mesh.geometry.index, v = new T.Vector3(), edge = new T.Vector3()
  for (let j = 0; j < indices.count; j += 3) {
    p.set(0, 0, 0)
    for (let k = 0; k < 3; k++) {
      v.fromBufferAttribute(vertices, indices.getX(j + k))
      p.add(v)
      if (v.y < 0.09) {
        edge.fromBufferAttribute(vertices, indices.getX(j + (k + 1) % 3)).lerp(v, 0.5).applyQuaternion(q).add(centre)
        gap = Math.min(gap, edge.y - h(edge.x, edge.z))
      }
    }
    p.multiplyScalar(1 / 3).applyQuaternion(q).add(centre)
    gap = Math.min(gap, p.y - h(p.x, p.z))
  }
  return gap
}
function inGear(p, d) {
  return p.sub(d).applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(d.pitch, -d.yaw, -d.roll, 'YXZ')).invert())
}
function checkBoots({ root, pose, joints }, gear) {
  root.updateMatrixWorld(true)
  for (let i = 0; i < 2; i++) {
    const boot = joints[i ? 'BootR' : 'BootL'],
      p = root.worldToLocal(boot.getWorldPosition(new T.Vector3())),
      board = gear === 'board',
      ankle = inGear(p, board ? pose.deck : pose.skis[i]),
      target = board ? new T.Vector3(-0.079, SOLE + 0.055, (2 * i - 1) * 0.255) : new T.Vector3(0, SOLE + 0.07, 0.03)
    assert.ok(ankle.distanceTo(target) < 0.0001, gear + ' heel drift ' + ankle.distanceTo(target))
  }
}
test('every planted edge clears rendered triangles while both boots stay in their bindings', async (t) => {
  const pilot = await dress(t),
    base = (x, z) => 1250 + 0.36 * z - 0.14 * x,
    world = { height: (x, z) => base(x, z) + 0.052 * Math.sin(x * 1.77) * Math.cos(2.2 * z) },
    ride = new Ride({ ground: base }),
    park = { drawn: (x, z) => base(x, z) + Math.max(-0.08, 0.17 - Math.abs(z * 0.23)) }
  for (const cell of [0.5, 3.3]) {
    const height = drawnHeight(world, cell),
      surface = (x, z) => Math.max(height(x, z), park.drawn(x, z)),
      { kit, shown } = equipment(height, park)
    for (const gear of ['board', 'ski']) {
      const b = fresh(0, gear)
      for (let i = -24; i <= 24; i++) {
        const x = 0.032 * i, z = 0.132 * i, yaw = 0.055 * i,
          edge = Math.sin(i * 0.24),
          run = { ride, b, yaw, sole: { x, z, y: base(x, z), yaw } }
        ride.normal(b, x, z)
        Object.assign(b, { time: (i + 24) / 60, lean: 0.86 * edge, edge, crouch: 0.23 + 0.34 * Math.abs(edge), pressure: Math.abs(edge), deep: 0.73, vz: -16 })
        poise(run, pilot.root.quaternion, pilot.root.position)
        pilot.update({ snow: kit.stance(run, pilot) })
        kit.show(pilot, 'ride', gear)
        checkBoots(pilot, gear)
        for (const fleet of shown.slice(0, 3)) if (fleet.mesh.visible) {
          const gap = clearance(fleet, surface)
          assert.ok(gap >= -0.0005 && gap < 0.012, gear + ' base clearance ' + gap)
        }
      }
    }
  }
})

test('all twenty grabs bring a palm to the equipment without releasing a heel', async (t) => {
  const pilot = await dress(t)
  for (const gear of ['board', 'ski']) for (const grab of GRABS[gear]) {
    const snow = { gear, air: 1, airtime: 0.65, crouch: 0.86, compact: 1, grab, held: 0.7, tweak: 0.5 }
    pilot.update({ snow })
    checkBoots(pilot, gear)
    const { deck, skis } = pilot.pose
    const hands = ['GloveL', 'GloveR'].filter((name) => {
      const palm = pilot.joints[name].localToWorld(new T.Vector3(0, -0.078, 0))
      return (gear === 'board' ? [deck] : skis).some((d) => {
        const p = inGear(palm.clone(), d)
        return Math.abs(p.x) < (gear === 'board' ? 0.151 : 0.085) && Math.abs(p.z) < 0.8 && Math.abs(p.y - 0.035) < 0.018
      })
    })
    assert.ok(hands.length >= (grab === 'Rocket air' || grab === 'Truck driver' ? 2 : 1), gear + ' ' + grab)
    if (gear === 'board' && (grab === 'Mute' || grab === 'Melon')) {
      assert.ok(hands.includes('GloveL'), grab + ' uses the front hand')
      const palm = pilot.joints.GloveL.localToWorld(new T.Vector3(0, -0.078, 0))
      const edge = inGear(palm, deck).x
      assert.ok(grab === 'Mute' ? edge > 0.1 : edge < -0.1, grab + ' edge ' + edge)
    }
  }
})

test('Method keeps the heel-edge grip as the tail kicks up at mid-air, then unwinds smoothly', async t => {
  const pilot = await dress(t), ride = new Ride({ ground: () => 0, blocked: () => false, powder: () => 0 })
  for (const release of [false, true]) {
    const b = fresh(0), run = { b, x: 0, y: 0, z: 0, yaw: 0 },
      q = new T.Quaternion(), last = new T.Quaternion(), tail = new T.Vector3()
    b.vz = -15
    b.vy = 8.5
    ride.leave(run, 0, true)
    let landed = false, peak = false, closing = false
    for (let i = 0; i < 240; i++) {
      const event = ride.step(run, 1 / 120, { grab: !release || b.air < 0.88, reach: [-1, 1] })
      pilot.update({ snow: posture(run) })
      checkBoots(pilot, 'board')
      const d = pilot.pose.deck
      q.setFromEuler(new T.Euler(d.pitch, -d.yaw, -d.roll, 'YXZ'))
      assert.ok(q.angleTo(last) < 0.24, 'abrupt board turn at ' + b.air)
      last.copy(q)
      tail.set(0, 0.115, 0.79).applyQuaternion(q).add(d)
      if (b.compact === 1) {
        const palm = pilot.joints.GloveL.localToWorld(new T.Vector3(0, -0.078, 0))
        assert.ok(inGear(palm, d).distanceTo(new T.Vector3(-0.13, 0.03, -0.1)) < 0.001)
        if (Math.abs(b.air - b.left) < 0.04) {
          peak = true
          const head = pilot.joints.Helmet.getWorldPosition(new T.Vector3())
          assert.ok(tail.y > head.y + 0.35)
          assert.ok(head.y - pilot.pose.drop < 0.36)
        }
        if (b.air < 0.33 || b.left < 0.33) assert.ok(tail.y < pilot.pose.drop)
      } else if (peak && b.compact > 0) closing = true
      if (event === 'land') {
        landed = true
        break
      }
    }
    assert.ok(peak && closing && landed)
    assert.equal(b.grab, '')
  }
})

test('ski Melon catches the outside edge behind the heel and both Mutes reach across in front', async (t) => {
  const pilot = await dress(t)
  for (const [grab, glove, ski, x, z] of [
    ['Mute', 'GloveR', 0, 0, -0.32],
    ['Melon', 'GloveR', 1, 0.05, 0.29],
    ['Mute left', 'GloveL', 1, 0, -0.32],
  ]) for (const tweak of [0, 0.5, 1]) {
    pilot.update({ snow: { gear: 'ski', air: 1, airtime: 0.65, crouch: 0.86, compact: 1, grab, held: 0.7, tweak } })
    checkBoots(pilot, 'ski')
    const palm = pilot.joints[glove].localToWorld(new T.Vector3(0, -0.078, 0)),
      p = inGear(palm, pilot.pose.skis[ski])
    assert.ok(p.distanceTo(new T.Vector3(x, 0.04, z)) < 0.018, [grab, tweak, ...p.toArray()].join(' '))
  }
})

test('park lips and both walls of the halfpipe support the whole base', async (t) => {
  const { world, places } = await import('./mountain.js'),
    { planPark } = await import('../src/park.js'),
    { buildPark } = await import('../src/parkview.js'),
    park = planPark(places, world.base)
  buildPark(park, world.height)
  const pilot = await dress(t),
    ride = new Ride({ ground: park.top }),
    height = drawnHeight(world, 3.3),
    surface = (x, z) => Math.max(height(x, z), park.drawn(x, z)),
    { kit, shown } = equipment(height, park)
  for (const piece of park.pieces.filter((p) => p.jump || p.pipe)) {
    const samples = piece.pipe
      ? [[33, -5.6], [43, -6.3], [54, -piece.rim], [64, 5.8], [81, piece.rim]]
      : [[-0.6, 0], [-0.2, 0], [0, 0], [0.6, 0], [-1, piece.wide / 2], [-1, -piece.wide / 2]]
    for (const [q, u] of samples) for (const angle of [-0.65, 0, 0.7]) for (const gear of ['board', 'ski']) {
      const [x, z] = park.from(piece, q, u), yaw = piece.yaw + angle,
        b = fresh(yaw, gear),
        run = { ride, b, yaw, sole: { x, z, y: park.top(x, z), yaw } }
      ride.normal(b, x, z)
      Object.assign(b, { crouch: 0.51, lean: 0.28 * angle, edge: angle, pressure: Math.abs(angle) })
      poise(run, pilot.root.quaternion, pilot.root.position)
      pilot.update({ snow: kit.stance(run, pilot) })
      kit.show(pilot, 'ride', gear)
      checkBoots(pilot, gear)
      for (const fleet of shown.slice(0, 3)) if (fleet.mesh.visible) {
        const gap = clearance(fleet, surface)
        assert.ok(gap >= -0.001 && gap < 0.02, [gear, piece.size ?? 'pipe', q, u, angle, gap].join(' '))
      }
    }
  }
})

test('a loaded jump, independent grab and switch landing keep the edges above the snow every frame', async (t) => {
  const pilot = await dress(t),
    ground = (x, z) => 1540 + 0.32 * z,
    world = { height: (x, z) => ground(x, z) + 0.045 * Math.cos(x + z * 1.6) },
    ride = new Ride({ ground, powder: () => 0.8, blocked: () => false })
  for (const gear of ['ski', 'board']) for (const [direction, grab] of [[-1, 'Mute'], [1, 'Melon']]) {
    const b = fresh(0, gear), sole = { b, x: 0, z: 0, yaw: 0, y: ground(0, 0) },
      height = drawnHeight(world, gear === 'ski' ? 3.3 : 0.5),
      run = { b, sole, ride },
      { kit, shown } = equipment(height, { over: () => 0 })
    ride.normal(b, 0, 0)
    b.vz = -15
    b.vy = -15 * 0.32
    let landed = 0, held = 0, peak = 0
    for (let frame = 0; frame < 210; frame++) {
      for (let k = 0; k < 2; k++) {
        const event = ride.step(sole, 1 / 120, {
          jump: frame < 60, x: b.air > 0.05 && b.air < 0.36 ? 1 : 0,
          grab: b.air > 0.15 && b.air < 1.12, reach: [direction, 0],
        })
        if (event === 'land') landed++
      }
      held += Number(b.grab === grab)
      run.yaw = sole.yaw
      run.height = sole.y - ground(sole.x, sole.z)
      peak = Math.max(peak, run.height)
      poise(run, pilot.root.quaternion, pilot.root.position)
      pilot.update({ snow: kit.stance(run, pilot) })
      kit.show(pilot, 'ride', gear)
      checkBoots(pilot, gear)
      for (const fleet of shown.slice(0, 3)) if (fleet.mesh.visible) {
        const gap = clearance(fleet, height)
        assert.ok(gap >= -0.001 && (b.air || gap < 0.015), [gear, frame, gap].join(' '))
      }
    }
    assert.ok(peak > 2 && held > 35)
    assert.equal(landed, 1)
    assert.equal(b.switch, true)
  }
})

test('a skating push drives the free boot behind the rider and keeps the leading foot locked', async (t) => {
  const pilot = await dress(t)
  for (const facing of [-1, 1]) {
    const rear = facing === 1 ? 'BootR' : 'BootL'
    let reach = 0
    for (let frame = 0; frame <= 60; frame++) {
      pilot.update({ snow: { gear: 'board', facing, speed: 4, crouch: 0.14, stroke: { u: frame / 60, side: 1 } } })
      pilot.root.updateMatrixWorld(true)
      for (const name of ['BootL', 'BootR']) {
        const p = inGear(pilot.root.worldToLocal(pilot.joints[name].getWorldPosition(new T.Vector3())), pilot.pose.deck)
        if (name === rear) {
          assert.ok(facing * p.z > 0.2 && p.x < -0.075)
          reach = Math.max(reach, facing * p.z)
        } else assert.ok(p.distanceTo(new T.Vector3(-0.079, SOLE + 0.055, -0.255 * facing)) < 0.0001)
      }
    }
    assert.ok(reach > 0.55)
    checkBoots(pilot, 'board')
  }
})

test('snow ripples move the equipment independently under a steady hip, with no heel drift', async (t) => {
  const pilot = await dress(t)
  for (const gear of ['ski', 'board']) {
    const b = fresh(0, gear), sole = { x: 0, y: 0, z: 0, yaw: 0 },
      run = { b, sole, yaw: 0 },
      { kit, shown } = equipment(() => b.ripple, { over: () => 0 }),
      body = [], snow = []
    b.vz = -15
    b.crouch = 0.3
    for (let i = 0; i < 120; i++) {
      b.time = i / 60
      b.ripple = Math.sin(i * 0.94) * 0.03
      poise(run, pilot.root.quaternion, pilot.root.position)
      pilot.update({ snow: kit.stance(run, pilot) })
      kit.show(pilot, 'ride', gear)
      checkBoots(pilot, gear)
      if (i < 20) continue
      body.push(pilot.root.position.y + pilot.pose.drop)
      snow.push(shown[gear === 'board' ? 0 : 1].spot.getY(0))
    }
    const range = a => Math.max(...a) - Math.min(...a)
    assert.ok(range(snow) > 0.059)
    assert.ok(range(body) < range(snow) * 0.18)
  }
})

test('the knees clear the edge even in the deepest two-handed and heel-side holds', async (t) => {
  const pilot = await dress(t)
  for (const grab of ['Melon', 'Stalefish', 'Rocket air']) for (const tweak of [0, 0.5, 1]) {
    pilot.update({ snow: { gear: 'board', air: 1, airtime: 0.7, compact: 1, held: 0.6, crouch: 0.8, grab, tweak } })
    checkBoots(pilot, 'board')
    for (const knee of ['ShinL', 'ShinR']) {
      const p = inGear(pilot.joints[knee].getWorldPosition(new T.Vector3()), pilot.pose.deck)
      assert.ok(p.y > 0.21, [grab, knee, tweak, p.y].join(' '))
    }
  }
})

test('straight airs, corks and directional grinds keep both boots on the equipment', async t => {
  const pilot = await dress(t)
  for (const gear of ['board', 'ski']) for (const facing of [-1, 1]) {
    for (let i = 0; i <= 20; ++i) {
      const strength = i / 20
      for (const pose of [
        { air: 1, airtime: 0.65, crouch: 0.77, straight: strength },
        { air: 1, airtime: 0.65, crouch: 0.48, inversion: strength, cork: strength * facing },
        { rail: 1, slide: 1, slideSide: facing, press: 2 * strength - 1, crouch: 0.35 },
      ]) {
        pilot.update({ snow: { ...pose, gear, facing } })
        checkBoots(pilot, gear)
      }
    }
  }
})

test('a hard landing has one smooth compression, a recovery and no second bounce', async () => {
  for (const gear of ['board', 'ski']) {
    const b = fresh(0, gear), r = { b, x: 0, y: 0, z: 0, yaw: 0 },
      ride = new Ride({ ground: () => 0, blocked: () => false, powder: () => 0 })
    b.vz = -14
    b.vy = 11
    ride.leave(r, 0, false)
    for (let i = 0; i < 360 && b.air; i++) {
      ride.step(r, 1 / 120)
      posture(r)
    }
    assert.equal(b.air, 0)
    const motion = []
    for (let i = 0; i < 90; i++) {
      ride.step(r, 1 / 120)
      const s = posture(r)
      assert.equal(posture(r).crouch, s.crouch)
      motion.push(s.crouch)
    }
    const peak = motion.indexOf(Math.max(...motion))
    assert.ok(peak > 10 && peak < 26 && motion[peak] > 0.75)
    assert.ok(motion.at(-1) < 0.21)
    for (let i = 1; i < motion.length; i++) {
      const d = motion[i] - motion[i - 1]
      assert.ok(Math.abs(d) < 0.085 && (i <= peak ? d >= -0.01 : d <= 0.01), [gear, i, d].join(' '))
    }
  }
})

// Reconstruct each actual instance, including the second ski pole, instead of
// sampling the intended pose. A deck translated in its tilted frame instead
// of the torso frame can have the right angle and still occupy the chest.
function carried({ spot, tilt }, i = 0) {
  const q = new T.Quaternion().setFromEuler(new T.Euler(tilt.getX(i), spot.getW(i), tilt.getY(i), 'YXZ'))
  return new T.Matrix4().makeRotationFromQuaternion(q).setPosition(spot.getX(i), spot.getY(i), spot.getZ(i))
}
for (const tier of [0, 2]) test('stowed gear clears the moving winter suit, helmet and scarf at tier ' + tier, async t => {
  const pilot = await dress(t, tier)
  await pilot.winterize(() => ({}))
  pilot.dress(true)
  const { kit, shown } = equipment(() => 0, { over: () => 0 })
  const [board, left, right, poles, boardMount, skiMount] = shown
  const parts = ['Snow suit', 'Snow shell', 'Snow visor', 'Scarf'].map(n => pilot.root.getObjectByName(n))
  const v = new T.Vector3()
  for (let i = 0; i < 48; i++) {
    const cycle = i / 24, pace = i ? (i < 24 ? 4 : 7.4) : 0
    pilot.root.rotation.set(0.12, cycle * Math.PI, 0.03)
    pilot.root.position.set(-3409, 1750, -742 - i / 15)
    pilot.update({ time: i / 60, pace, walk: +!!pace, lean: 2 * Math.sin(i / 4), cycle,
      footing: (forward, side) => 0.56 * forward * Math.sin(i / 3) + side * 0.28 })
    pilot.root.updateMatrixWorld(true)
    kit.show(pilot, 'back', 'board')
    assert.ok(board.mesh.visible && boardMount.mesh.visible && !poles.mesh.visible)
    const rack = carried(boardMount), inverse = rack.clone().invert()
    const origin = v.setFromMatrixPosition(rack).applyMatrix4(pilot.joints.Torso.matrixWorld.clone().invert())
    assert.ok(origin.z > 0.27 && origin.z < 0.32 && Math.abs(origin.x) < 0.001)
    const deck = carried(board).premultiply(inverse)
    assert.ok(Math.abs(deck.elements[13]) < 0.001 && deck.elements[5] > 0.999)
    kit.show(pilot, 'back', 'ski')
    assert.ok(!board.mesh.visible && !boardMount.mesh.visible && skiMount.mesh.visible && poles.mesh.visible)
    assert.deepEqual(carried(skiMount).elements, rack.elements)
    for (const [j, ski] of [left, right].entries()) {
      const s = 2 * j - 1, m = carried(ski).premultiply(inverse), pole = carried(poles, j).premultiply(inverse)
      assert.ok(ski.mesh.visible && m.elements[5] > 0.999 && s * m.elements[12] > 0.062)
      assert.ok(s * pole.elements[12] > 0.11 && pole.elements[6] < -0.999)
      assert.ok(ski.mesh.geometry.drawRange.count < ski.mesh.geometry.index.count, 'second boot still attached')
    }
    // Both sets share this volume. Use the real skinned vertices after
    // articulation. Include the pack, exclude the pads that attach to it.
    for (const part of parts) {
      const toRack = new T.Matrix4().multiplyMatrices(inverse, part.matrixWorld)
      for (let j = 0; j < part.geometry.attributes.position.count; j++) {
        part.getVertexPosition(j, v).applyMatrix4(toRack)
        if (Math.abs(v.x) < 0.162 && v.z >= -1.04 && v.z <= 0.723 && v.y > -0.003) {
          assert.fail(part.name + ' touches the load at frame ' + i + ', ' + v.toArray())
        }
      }
    }
  }
  pilot.update({ snow: { gear: 'ski' } })
  kit.show(pilot, 'ride', 'ski')
  assert.ok(!skiMount.mesh.visible && poles.mesh.visible)
  for (const ski of [left, right]) assert.equal(ski.mesh.geometry.drawRange.count, Infinity)
  kit.show(pilot, null, 'ski')
  assert.ok(shown.every(f => !f.mesh.visible) && kit.shades.every(m => !m.visible))
})

test('a rail pivot or revert carries through the shoulders without alternating sides near 90 degrees', () => {
  for (const gear of ['ski', 'board']) for (const dir of [-1, 1]) for (const ground of [true, false]) {
    const b = fresh(0, gear), q = new T.Quaternion(), at = new T.Vector3(),
      run = { b, sole: { x: 0, z: 0, y: 0 } }
    b.vz = -15
    if (ground) b.revert = {}
    else b.rail = {}
    const advance = (yaw, speed) => {
      run.yaw = run.sole.yaw = dir * yaw
      b.time += 1 / 60
      if (ground) b.rate = speed * dir
      else b.pivot = speed * dir
      poise(run, q, at)
      return posture(run)
    }
    let pose = advance(0, 0)
    for (let i = 1; i <= 12; ++i) pose = advance(Math.PI * i / 24, 7.85)
    assert.ok(dir * pose.spin > 7)
    for (let i = 0; i < 45; ++i) {
      pose = advance(Math.PI / 2 + (i % 2 ? 0.09 : -0.09), 0)
      assert.equal(pose.facing, 1)
      assert.ok(-dir * pose.rel > 0.97)
    }
    assert.ok(Math.abs(pose.spin) < 0.01)
    for (let i = 1; i <= 36; ++i) {
      const prev = pose
      pose = advance(Math.PI / 2 + Math.PI * Math.min(12, i) / 24, i <= 12 ? 7.85 : 0)
      assert.ok(Math.abs(pose.rel - prev.rel) < 0.28)
      assert.ok(Math.abs(pose.facing - prev.facing) < 0.26)
    }
    assert.ok(pose.back && pose.facing < -0.96)
  }
})

test('a High pilot can dress from a saved Low pack even after a mid-session disconnect', async t => {
  const pilot = await dress(t, 2)
  const tiers = []
  await pilot.winterize(async tier => {
    tiers.push(tier)
    if (tier > 0) throw Error('connection lost')
    return {}
  })
  assert.deepEqual(tiers, [2, 0])
  assert.equal(pilot.dressed, true)
  assert.equal(GLTFLoader.prototype.loadAsync.mock.calls.at(-1).arguments[0], './rider.glb')
  assert.equal(pilot.root.getObjectsByProperty('name','Snow suit').length, 1)
})
