import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Euler, Scene, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { snaggedWing } from '../src/canopy.js'
import { Builder } from '../src/build.js'
import { launch } from '../src/flight.js'
import { Lift, station } from '../src/gondola.js'
import { Impact, preparePhysics } from '../src/impact.js'
import { LiftContact } from '../src/lift-contact.js'
import { createPilot } from '../src/pilot.js'
import { touch } from '../src/resort.js'
import { Solids } from '../src/solids.js'

await preparePhysics()
const route = JSON.parse(readFileSync(new URL('../public/world/places.json', import.meta.url))).lift
const clock = 19
let pilot

// Use the shipped rig, actual timetable and sagging spans. Only the terrain
// underneath the test span is flat, well below the collision.
async function tumble(t, lift, start, velocity, { approach, scenery = [], ground = start.y - 60, ...pose } = {}) {
  if (!pilot) {
    t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
      const b = readFileSync(new URL('../public/' + url.slice(2), import.meta.url))
      return this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
    })
    pilot = await createPilot()
  }
  const yaw = Math.atan2(velocity.x, -velocity.z)
  const f = Object.assign(launch(Math.hypot(velocity.x, velocity.z)), {
    time: 2, vy: velocity.y, yaw, flight: 1, spread: 1, pitch: 0, ...pose,
  })
  const run = { world: { height: () => ground }, ...start, f, yaw, speed: velocity.length(),
    mode: 'air', crash() { this.mode = 'crashed' } }
  let hit
  if (approach) {
    const probe = new LiftContact(lift), dt = 1 / 120
    for (let i = 0; i < 8 && !hit; i++) {
      const time = clock + i * dt
      probe.begin(run, time, dt)
      run.x += velocity.x * dt
      run.y += velocity.y * dt
      run.z += velocity.z * dt
      probe.end(run, time, dt)
      hit = probe.crash
    }
    assert.equal(run.mode, 'crashed')
  }
  pilot.root.position.copy(run)
  pilot.root.rotation.set(0, -yaw, 0, 'YXZ')
  pilot.update({ flight: f.flight, spread: f.spread, chute: f.chute })
  if (hit?.fabric) {
    const scene = new Scene(), snag = snaggedWing(scene)
    const source = pilot.root.getObjectByName('Ram air canopy')
    source.updateWorldMatrix(true, false)
    snag.catch(pilot.root, hit)
    assert.equal(scene.children.length, 1)
    const broken = scene.getObjectByName('Ram air canopy')
    snag.update(hit.time)
    scene.updateMatrixWorld(true)
    assert.equal(broken.geometry, source.geometry)
    assert.ok(broken.matrixWorld.elements.every((v, k) => Math.abs(v - source.matrixWorld.elements[k]) < 1e-5))
    snag.update(hit.time + .19)
    scene.updateMatrixWorld(true)
    const at = broken.matrixWorld.clone()
    snag.update(hit.time - .1)
    assert.equal(scene.children[0].visible, false)
    snag.update(hit.time + .19)
    scene.updateMatrixWorld(true)
    assert.ok(broken.matrixWorld.equals(at))
    snag.update(hit.time + 3)
    assert.equal(scene.children[0].visible, false)
    snag.clear()
    snag.update(hit.time)
    assert.equal(scene.children[0].visible, false)
  }
  const impact = new Impact(pilot, run, scenery, null, null, { lift, hit, time: hit?.time ?? clock })
  t.after(() => impact.dispose())
  return { hit, impact }
}

function span(lift) {
  const piece = lift.wires[6][18], point = new Vector3().copy(piece.u)
  const along = new Vector3().subVectors(piece.w, piece.u).normalize()
  const across = new Vector3(-along.z, 0, along.x).normalize()
  return { piece, point, along, across }
}

function cabin(lift) {
  const car = lift.cabin(3, clock, {})
  const rotation = new Euler(car.pitch, car.yaw, car.sway, 'YXZ')
  const direction = (x, y, z) => new Vector3(x, y, z).applyEuler(rotation)
  return { at: (x, y, z) => direction(x, y, z).add(car), direction }
}

// Check real collider depths, including limbs whose pivots are still clear.
function check(impact) {
  const p = new Vector3()
  for (const { name, node, body, parent } of impact.parts) {
    if (parent) {
      p.copy(node.position).applyQuaternion(parent.rotation()).add(parent.translation())
      assert.ok(p.distanceTo(body.translation()) < .025, name + ' came loose')
    }
    assert.ok(p.copy(body.angvel()).length() <= 38.01, name + ' spun out')
    const limb = body.collider(0)
    for (const { o, collider } of impact.ropes.members.values()) {
      const contact = collider.contactCollider(limb, 0)
      if (contact) assert.ok(contact.distance > -.015, name + ' crossed ' + o.part + ' by ' + -contact.distance)
    }
  }
}

test('a fast grazing cable strike keeps the slide along the moving rope', async t => {
  const lift = new Lift(route), { point, along, across } = span(lift)
  const start = point.clone().addScaledVector(across, 1.28).addScaledVector(along, -2.15)
  const velocity = across.clone().multiplyScalar(-30).addScaledVector(along, 145)
  const { hit, impact } = await tumble(t, lift, start, velocity, { approach: true })
  assert.equal(hit.kind, 'cable')
  const v = new Vector3().copy(impact.pelvis.linvel())
  const normal = new Vector3(hit.nx, hit.ny, hit.nz)
  assert.ok(v.dot(along) > 110 && v.dot(along) < 145)
  assert.ok(Math.abs(v.dot(normal)) < 2)
  check(impact)
  impact.advance(.17, check)
  assert.ok(new Vector3().copy(impact.pelvis.translation()).dot(along) > 7)
  assert.equal(lift.waves.size, 1)
})

test('a snag during deployment tugs the harness without moving the pilot up to the canopy', async t => {
  const lift = new Lift(route), { point, across } = span(lift)
  const start = point.clone().addScaledVector(across, 3.5)
  start.y -= 5
  const { hit, impact } = await tumble(t, lift, start, across.multiplyScalar(-65),
    { flight: .5, spread: .35, chute: .79, approach: true })
  assert.ok(hit.fabric && hit.kind === 'cable')
  assert.ok(hit.py - impact.center.y > 3.5)
  assert.ok(impact.speed > 10 && impact.speed < 30)
  assert.ok(new Vector3().copy(impact.pelvis.angvel()).length() > 1)
  impact.advance(.2, check)
  assert.ok(hit.py - impact.center.y > 3.5)
})

test('a terminal-speed hit at the hanger clears the neighbouring clamp too', async t => {
  const lift = new Lift(route), { at, direction } = cabin(lift)
  const { hit, impact } = await tumble(t, lift, at(2.8, -.05, .4), direction(-155, 0, 0), { approach: true })
  assert.equal(hit.car, 3)
  assert.ok(hit.speed > 100)
  check(impact)
  assert.ok(new Vector3().copy(impact.pelvis.translation()).length() < .12)
  impact.advance(.13, check)
  assert.equal(lift.reactions.length, 1, 'the initial impulse should not be applied twice')
})

test('a cabin overtakes the tumbling pilot, pushes him onward and rocks on the same clock', async t => {
  const lift = new Lift(route), { at, direction } = cabin(lift)
  const { impact } = await tumble(t, lift, at(0, -1.3, 2.1), new Vector3(), { flight: 0, spread: 0 })
  impact.advance(.24, check)
  assert.equal(lift.reactions.length, 0)
  impact.advance(.35, check)
  assert.equal(lift.reactions.length, 1)
  const [reaction] = lift.reactions
  assert.equal(reaction.car, 3)
  assert.ok(reaction.time > clock + .1 && reaction.time < clock + impact.time)
  assert.ok(reaction.pitch > .01)
  assert.ok(new Vector3().copy(impact.pelvis.translation()).dot(direction(0, 0, 1)) > .45)
  const floor = [...impact.ropes.members.values()].find(({ o }) => o.car === 3 && o.part === 'underside')
  const p = new Vector3().copy(floor.collider.translation()).add(impact.origin)
  assert.ok(p.distanceTo(lift.pose(floor.o, clock + impact.time)) < .0001)
})

test('a ragdoll already travelling at 155 m/s cannot tunnel through the glass or a wire', async t => {
  for (const glass of [true, false]) {
    const lift = new Lift(route), { at, direction } = cabin(lift)
    const { piece, point, across } = span(lift)
    const start = glass ? at(3.3, -2.45, 0) : point.addScaledVector(across, 2.1)
    const velocity = glass ? direction(-155, 0, 0) : across.multiplyScalar(-155)
    const { impact } = await tumble(t, lift, start, velocity)
    assert.equal(lift.reactions.length + lift.waves.size, 0)
    impact.advance(.12, check)
    assert.ok(impact.speed < 50)
    if (glass) {
      assert.equal(lift.reactions.length, 1)
      assert.ok(Math.abs(lift.reactions[0].roll) > .2)
    } else {
      assert.equal(lift.waves.size, 1)
      assert.ok(Math.abs(piece.u.wave.s - piece.u.s) < .12)
      const body = impact.ropes.members.get(piece.id).body
      const p = new Vector3().copy(body.translation()).add(impact.origin)
      assert.ok(p.distanceTo(lift.pose(piece, clock + impact.time)) < .0001)
      assert.ok(p.distanceTo(new Vector3().lerpVectors(piece.u, piece.w, .5)) > .02)
    }
  }
})

test('the station platform supports both boots without a second set of walking boxes', async t => {
  const lift = new Lift(route), built = new Solids(), stop = lift.stations[1]
  station(new Builder(), new Builder(), built, lift, stop, 1, () => stop.ground)
  const at = (x, y, z) => new Vector3(x, y, z).applyAxisAngle(new Vector3(0, 1, 0), stop.yaw)
    .add({ x: stop.x, y: stop.ground, z: stop.z })
  const { impact } = await tumble(t, lift, at(6, 1.44, 3), new Vector3(0, -5, 0),
    { ground: stop.ground, scenery: [touch({ lift, built })], flight: 0, spread: 0 })
  // The wide legacy box across the roof also covers the space above the
  // machinery. Only the individual curved roof sections belong in Rapier.
  const space = at(0, 7.2, 2).sub(impact.origin)
  assert.ok(impact.proxies.every(c => !c.containsPoint(space)))
  assert.ok([...impact.ropes.members.values()].some(({ o }) => o.part === 'platform'))
  check(impact)
  impact.advance(.17, state => {
    for (const boot of [state.limbs.BootL, state.limbs.BootR])
      assert.ok(boot.worldCom().y + state.origin.y > stop.ground + .55)
  })
  check(impact)
})
