import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fresh, Ride } from '../src/board.js'
import { addKit, poise } from '../src/kit.js'
import { createPilot } from '../src/pilot.js'
import { meshOf } from '../src/skins.js'
import { Impact, preparePhysics } from '../src/impact.js'
import { FlightTape } from '../src/replay.js'

test('snow wipeouts keep bindings and poles, release skis on a hard fall and seek with the rider', async t => {
  await preparePhysics()
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
    const b = await readFile(new URL('../public/' + url.slice(2), import.meta.url))
    return this.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
  })
  const pilot = await createPilot()
  const ground = () => 1200
  const fleet = (builder, n) => ({
    mesh: new T.Mesh(meshOf(builder)),
    spot: new T.InstancedBufferAttribute(new Float32Array(n * 4), 4),
    tilt: new T.InstancedBufferAttribute(new Float32Array(n * 3), 3),
  })
  const kit = addKit(new T.Scene(), { fleet }, { park: { drawn: ground } }, ground, true)
  for (const [gear, speed] of [['board', 27], ['ski', 13], ['ski', 27]]) {
    const b = fresh(0, gear)
    const x = 0, z = 0, y = ground() + .96
    const run = {
      x, y, z, b, speed, yaw: 0, ride: new Ride({ ground }),
      sole: { x, z, y: ground(), yaw: 0 }, world: { height: ground },
      f: { yaw: 0, speed, vy: -3 },
    }
    run.ride.normal(b, x, z)
    Object.assign(b, { time: .9, vz: -speed, crouch: .3, hitSolid: true })
    poise(run, pilot.root.quaternion, pilot.root.position)
    pilot.update({ time: 0, airspeed: speed, motion: b, snow: kit.stance(run, pilot) })
    const wall = { x, y, z: -.2, hx: 5, hy: 9, hz: .04 }
    const hit = new Impact(pilot, run, [{ getColliders: () => [wall] }], null, kit)
    const tape = new FlightTape()
    tape.capture(hit, true)
    const skis = gear === 'ski'
    const shade = kit.shades[+skis]
    assert.equal(hit.parts.length, 15)
    assert.equal(hit.gear.parts.length, skis ? 4 : 1)
    assert.ok(shade.visible)
    const distance = () => {
      const boot = new T.Vector3().copy(hit.limbs.BootL.translation())
      const deck = hit.gear.parts[0].body
      return boot.sub(deck.translation()).applyQuaternion(new T.Quaternion().copy(deck.rotation()).invert())
    }
    const start = distance()
    const visible = kit.shades.filter(s => s.visible)
    const before = visible.map(s => s.position.clone())
    let drift = 0, minimum = Infinity, height = Infinity, maximum = 0, angular = 0
    hit.advance(1.4, state => {
      tape.capture(state)
      drift = Math.max(drift, distance().distanceTo(start))
      for (const [index, { body }] of hit.gear.parts.entries()) {
        const pos = new T.Vector3().copy(body.translation()).add(hit.origin)
        const q = new T.Quaternion().copy(body.rotation())
        const pole = index >= 2
        for (const sign of [-1, 1]) {
          const rise = pole ? 0 : !skis ? .127 : sign < 0 ? .133 : .078
          const tip = new T.Vector3(0, rise, sign * (pole ? .57 : skis ? .88 : .79)).applyQuaternion(q).add(pos)
          minimum = Math.min(minimum, tip.z - (wall.z + wall.hz))
          height = Math.min(height, tip.y - ground())
        }
        maximum = Math.max(maximum, new T.Vector3().copy(body.linvel()).length())
        angular = Math.max(angular, new T.Vector3().copy(body.angvel()).length())
      }
    })
    if (skis && speed === 27) assert.ok(drift > .3, 'the ski should release')
    else assert.ok(drift < .01, 'loose ankle binding')
    assert.ok(minimum > -.015 && height > -.015, 'tips crossed the wall or snow')
    assert.ok(maximum < speed * 1.25 && angular < 38.01, 'gear picked up excessive speed')
    tape.capture(hit, true)
    const after = visible.map(s => s.position.clone())
    assert.ok(before.some((p, i) => p.distanceTo(after[i]) > .05))
    tape.show(pilot, tape.sample(0))
    assert.ok(visible.every((s, i) => s.position.distanceTo(before[i]) < .0001))
    tape.show(pilot, tape.sample(tape.duration))
    assert.ok(visible.every((s, i) => s.position.distanceTo(after[i]) < .0001))
    hit.dispose()
    assert.ok(kit.shades.every(shade => !shade.visible))
  }
})
