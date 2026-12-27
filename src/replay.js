import { Quaternion, Vector3 } from 'three'
import { MAX_BANK, TILT, bodyPitch, bodyRoll } from './flight.js'
import { mix, clamp, smooth } from './world.js'

// A run records trajectory samples, then the actual rotations of the 15 bodies.
// Sampling follows simulation steps so slow devices still capture contact.
const fields = [
  'x',
  'y',
  'z',
  'speed',
  'yaw',
  'pitch',
  'bank',
  'tilt',
  'cycle',
  'walk',
  'pace',
  'roll',
  'loop',
  'tuck',
  'stuntRate',
  'trim',
  'flight',
  'spread',
  'chute',
  'curl',
  'spring',
]
const rotation = new Quaternion()
const before = new Quaternion()

export class FlightTape {
  constructor() {
    this.reset()
  }
  reset(start = 0) {
    this.start = start
    this.frames = []
    this.hits = []
    this.contact = null
    this.strike = null
    this.splash = null
    this.duration = 0
    this.deploy = null
  }
  record(run, force = false) {
    const f = run.f
    if (!f) return
    const t = f.time
    if (f.opening && this.deploy === null) this.deploy = t
    if (this.frames.length && (t <= this.duration || (!force && t < this.duration + 1 / 30 - 1e-6)))
      return
    const frame = {
      t,
      x: run.x,
      y: run.contactY ?? run.y,
      z: run.z,
      speed: run.speed,
      yaw: f.yaw,
      pitch: f.pitch,
      bank: f.bank,
      tilt: f.tilt || 0,
      roll: f.roll || 0,
      loop: f.loop || 0,
      tuck: f.tuck || 0,
      stuntRate: f.stuntRate || 0,
      cycle: run.cycle || 0,
      walk: run.walk || 0,
      pace: run.pace || 0,
      trim: f.trim || 0,
      flight: f.flight,
      spread: f.spread,
      chute: f.chute,
      curl: f.curl || 0,
      spring: f.spring || 0,
    }
    this.duration = t
    this.frames.push(frame)
  }
  capture(impact, force = false) {
    if (this.contact === null) {
      this.contact = this.duration
      if (impact.strike) this.strike = { kind: impact.strike.kind, speed: impact.strike.speed ?? impact.speed }
    }
    const t = this.contact + impact.time
    const p = impact.pelvis.translation(),
      origin = impact.origin
    const x = p.x + origin.x,
      y = p.y + origin.y,
      z = p.z + origin.z
    if (impact.water && !this.splash) this.splash = { t, x, y: impact.sea, z }
    if (this.hits.length && (t <= this.duration || (!force && t < this.duration + 1 / 60 - 1e-6)))
      return
    const pose = new Float32Array(impact.parts.length * 4)
    for (let i = 0; i < impact.parts.length; i++) {
      const { parent, body } = impact.parts[i]
      rotation.copy(body.rotation())
      if (parent) rotation.premultiply(before.copy(parent.rotation()).invert())
      rotation.normalize().toArray(pose, i * 4)
    }
    this.hits.push({ t, x, y, z, speed: impact.speed, pose })
    this.duration = t
  }
  sample(time) {
    const t = clamp(time, 0, this.duration)
    const hit = this.contact !== null && t >= this.contact
    const list = hit ? this.hits : this.frames
    if (!list.length) return null
    let lo = 0,
      hi = list.length - 1
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1
      if (list[m].t <= t) lo = m
      else hi = m
    }
    const a = list[lo],
      b = list[hi],
      ratio = hi === lo ? 0 : clamp((t - a.t) / (b.t - a.t))
    const sample = { t, hit, clock: this.start + t }
    if (hit) {
      for (const field of ['x', 'y', 'z', 'speed']) sample[field] = mix(a[field], b[field], ratio)
      sample.yaw = this.frames.at(-1).yaw
      sample.chute = sample.bank = sample.spread = 0
      sample.after = t - this.contact
      sample.poseA = a.pose
      sample.poseB = b.pose
      sample.ratio = ratio
    } else {
      for (const field of fields) sample[field] = mix(a[field], b[field], ratio)
      // Ease out the small centre-to-first-contact correction from the solver.
      if (this.contact !== null && this.contact - t < 0.085) {
        const k = smooth(this.contact - 0.085, this.contact, t)
        const last = this.frames.at(-1),
          first = this.hits[0]
        for (const field of ['x', 'y', 'z']) sample[field] += (first[field] - last[field]) * k
      }
    }
    return sample
  }
  // Never mutate the actual trajectory, solver or high scores during playback.
  show(pilot, sample) {
    const { root } = pilot
    root.visible = true
    root.position.set(sample.x, sample.y, sample.z)
    if (!sample.hit) {
      root.rotation.set(bodyPitch(sample), -sample.yaw, -bodyRoll(sample), 'YXZ')
      pilot.update({
        time: sample.clock,
        cycle: sample.cycle,
        walk: sample.walk,
        pace: sample.pace,
        exitTime: sample.t,
        trim: sample.trim,
        tuck: sample.tuck,
        loop: sample.loop,
        flight: sample.flight,
        stuntRate: sample.stuntRate,
        spread: sample.spread,
        bank: sample.bank / MAX_BANK,
        tilt: sample.tilt / TILT,
        chute: sample.chute,
        curl: sample.curl,
        spring: sample.spring,
        fall: 0.4,
        airspeed: sample.speed,
      })
    } else {
      root.quaternion.identity()
      pilot.root.getObjectByName('Container').scale.z = 1 - 0.42 * this.frames.at(-1).chute
      pilot.joints.Pelvis.position.set(0, 0, 0)
      let i = 0
      for (const node of Object.values(pilot.joints)) {
        node.quaternion
          .fromArray(sample.poseA, i)
          .slerp(rotation.fromArray(sample.poseB, i), sample.ratio)
          .normalize()
        i += 4
      }
      pilot.refreshCloth(sample.after, smooth(0.01, 0.49, sample.after))
    }
  }
}

import { chase, canopyFocus } from './view.js'
const aim = new Vector3()
export const views = ['Chase', 'Side', 'Overhead', 'Front']
export function frameReplay(camera, sample, view, turn, tilt, floor, rockContact, sea = 0) {
  const narrow = clamp(1.25 - camera.aspect)
  const canopy = sample.chute
  const yaw = sample.yaw + [0, Math.PI * 0.47, 0, Math.PI][view] + turn
  let elevation =
    [sample.hit ? 0.44 : 0.32 - (sample.pitch || 0) * 0.64, 0.16, 1.44, 0.17][view] + tilt
  const range = ([4.1, 4.9, 8.5, 4.8][view] + canopy * 6.5) * (1 + narrow * 0.45)
  aim.set(sample.x, Math.max(sea + 0.28, sample.y + 0.13), sample.z)
  if (canopy) canopyFocus(aim, sample)
  // A prone pilot has very little clearance. As the bank rises behind him,
  // raise the camera over it before shortening the boom into his helmet.
  if (sample.hit) {
    aim.y = Math.max(aim.y, floor(aim.x, aim.z) + 0.35)
    const dx = -Math.sin(yaw), dz = Math.cos(yaw)
    for (let i = 1; i <= 12; i++) {
      const d = i * range / 12
      const bank = floor(aim.x + dx * d, aim.z + dz * d)
      elevation = Math.max(elevation, Math.atan2(bank + 0.38 - aim.y, d))
    }
  }
  chase(camera, aim, yaw, -elevation, range, floor, rockContact, sample.hit ? 0.08 : 0.8)
  camera.fov = 52 + narrow * 13 + canopy * 9
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}
