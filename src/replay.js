import { Quaternion, Vector3 } from 'three'
import { MAX_BANK, TILT, bodyPitch, bodyRoll } from './flight.js'
import { mix, clamp, smooth } from './world.js'

// A run records trajectory samples, then the actual rotations of the 15 bodies.
// Sampling follows simulation steps so slow devices still capture contact.
const motion = ['x', 'y', 'z', 'speed']
const suit = ['yaw', 'pitch', 'bank', 'tilt', 'roll', 'loop', 'tuck', 'stuntRate', 'trim', 'flight', 'spread', 'chute', 'curl', 'spring']
const fields = [...motion, 'cycle', 'walk', 'pace', ...suit]
const rotation = new Quaternion()
const before = new Quaternion()

// Index a long recording directly without keeping a JS object and typed array
// per sample. All simulation values, including time and unwrapped rotations,
// stay doubles. Joint poses use exactly the previous Float32 precision.
const PAGE = 128
class Samples {
  constructor(names) {
    this.names = names
    this.stride = names.length + 1
    this.blocks = []
    this.poses = []
    this.length = 0
  }
  clear() {
    this.length = 0
    // Keep the first page warm for restarts. Release any long flight or slide.
    if (this.blocks.length) this.blocks.length = 1
    if (this.poses.length) this.poses.length = 1
  }
  append(t, x, y, z, speed, run) {
    const index = this.length++
    const block = this.blocks[Math.floor(index / PAGE)] ??= new Float64Array(PAGE * this.stride)
    let i = (index % PAGE) * this.stride
    block[i++] = t
    block[i++] = x
    block[i++] = y
    block[i++] = z
    block[i++] = speed
    if (run) {
      block[i++] = run.cycle || 0
      block[i++] = run.walk || 0
      block[i++] = run.pace || 0
      for (const field of suit) block[i++] = run.f[field] || 0
    }
    return index
  }
  time(i) {
    return this.blocks[Math.floor(i / PAGE)][(i % PAGE) * this.stride]
  }
  // Last sample at or before a time. Also used for debris when seeking back.
  floor(t) {
    let lo = -1, hi = this.length
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1
      if (this.time(m) <= t) lo = m
      else hi = m
    }
    return lo
  }
  read(i, out) {
    const a = this.blocks[Math.floor(i / PAGE)]
    let j = (i % PAGE) * this.stride
    out.t = a[j++]
    for (const name of this.names) out[name] = a[j++]
    return out
  }
  interpolate(t, out, gear) {
    const lo = Math.max(0, Math.min(this.length - 2, this.floor(t)))
    const hi = Math.min(this.length - 1, lo + 1)
    const a = this.blocks[Math.floor(lo / PAGE)], b = this.blocks[Math.floor(hi / PAGE)]
    let i = (lo % PAGE) * this.stride, j = (hi % PAGE) * this.stride
    const ratio = hi === lo ? 0 : clamp((t - a[i]) / (b[j] - a[i]))
    // Reconstruct wind for the loose scarf from the recorded trajectory.
    if (gear && out.hit && hi !== lo) {
      const dt = b[j] - a[i]
      out.vx = (b[j + 1] - a[i + 1]) / dt
      out.vy = (b[j + 2] - a[i + 2]) / dt
      out.vz = (b[j + 3] - a[i + 3]) / dt
    }
    for (const name of this.names) out[name] = mix(a[++i], b[++j], ratio)
    if (out.hit) {
      out.poseA = this.pose(lo)
      out.poseB = this.pose(hi)
      out.ratio = ratio
    }
  }
  capture(index, parts, equipment) {
    const page = Math.floor(index / PAGE)
    const width = this.width = parts.length * 4 + (equipment?.length ?? 0) * 7
    if (this.poses[page]?.length !== width * PAGE) this.poses[page] = new Float32Array(width * PAGE)
    const block = this.poses[page], offset = (index % PAGE) * width
    for (let i = 0; i < parts.length; i++) {
      const { parent, body } = parts[i]
      rotation.copy(body.rotation())
      if (parent) rotation.premultiply(before.copy(parent.rotation()).invert())
      rotation.normalize().toArray(block, offset + i * 4)
    }
    // Only a snow wipeout records equipment as well as the pilot. Positions
    // remain relative to the solver origin so centimetres survive rounding.
    let i = offset + parts.length * 4
    if (equipment) for (const { body } of equipment) {
      const p = body.translation()
      block[i++] = p.x
      block[i++] = p.y
      block[i++] = p.z
      rotation.copy(body.rotation()).normalize().toArray(block, i)
      i += 4
    }
  }
  pose(i) {
    const start = (i % PAGE) * this.width
    return this.poses[Math.floor(i / PAGE)].subarray(start, start + this.width)
  }
}

export class FlightTape {
  constructor() {
    this.frames = new Samples(fields)
    this.hits = new Samples(motion)
    this.last = {}
    this.first = {}
    this.reset()
  }
  reset(start = 0) {
    this.start = start
    this.generation = (this.generation ?? 0) + 1
    this.last.yaw = this.last.chute = 0
    this.frames.clear()
    this.hits.clear()
    this.contact = null
    this.gear = null
    this.origin = null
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
    if (this.frames.length && (t <= this.duration || (!force && t < this.duration + 1 / 30 - 1e-6))) return
    this.frames.append(t, run.x, run.contactY ?? run.y, run.z, run.speed, run)
    this.duration = t
  }
  capture(impact, force = false) {
    if (this.contact === null) {
      this.contact = this.duration
      this.gear = impact.gear
      this.origin = impact.origin
      if (this.frames.length) this.frames.read(this.frames.length - 1, this.last)
      if (impact.strike) this.strike = { kind: impact.strike.kind, speed: impact.strike.speed ?? impact.speed }
    }
    const t = this.contact + impact.time
    const splash = impact.water && !this.splash
    if (this.hits.length && (t <= this.duration || (!splash && !force && t < this.duration + 1 / 60 - 1e-6))) return
    const p = impact.pelvis.translation(), origin = impact.origin
    const x = p.x + origin.x, y = p.y + origin.y, z = p.z + origin.z
    if (splash) this.splash = { t, x, y: impact.sea, z }
    const index = this.hits.append(t, x, y, z, impact.speed)
    this.hits.capture(index, impact.parts, this.gear?.parts)
    if (!index) this.hits.read(0, this.first)
    this.duration = t
  }
  sample(time) {
    const t = clamp(time, 0, this.duration)
    const hit = this.contact !== null && t >= this.contact
    const list = hit ? this.hits : this.frames
    if (!list.length) return null
    const sample = { t, hit, clock: this.start + t }
    list.interpolate(t, sample, this.gear)
    if (hit) {
      sample.yaw = this.last.yaw ?? 0
      sample.chute = sample.bank = sample.spread = 0
      sample.after = t - this.contact
    } else if (this.contact !== null && this.contact - t < 0.085) {
      // Ease out the small centre-to-first-contact correction from the solver.
      const k = smooth(this.contact - 0.085, this.contact, t)
      for (const field of ['x', 'y', 'z']) sample[field] += (this.first[field] - this.last[field]) * k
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
      pilot.root.getObjectByName('Container').scale.z = 1 - 0.42 * (this.last.chute || 0)
      pilot.joints.Pelvis.position.set(0, 0, 0)
      let i = 0
      for (const node of pilot.bones ?? Object.values(pilot.joints)) {
        node.quaternion
          .fromArray(sample.poseA, i)
          .slerp(rotation.fromArray(sample.poseB, i), sample.ratio)
          .normalize()
        i += 4
      }
      this.gear?.play(this.origin, sample.poseA, sample.poseB, sample.ratio, i)
      pilot.refreshCloth(sample.after, smooth(0.01, 0.49, sample.after), this.gear ? sample : null)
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
