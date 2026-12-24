import { launch, stepFlight, bodyPitch, bodyRoll } from './flight.js'
import { clamp, mix, starts, field, smooth } from './world.js'

const TURN = Math.PI * 2
const wrap = (a) => a - TURN * Math.round(a / TURN)
export const curve = (points) => (v) => {
  let i = 1
  while (i < points.length - 1 && v > points[i][0]) i++
  const [x0, a] = points[i - 1],
    [x1, b] = points[i]
  return mix(a, b, clamp((v - x0) / (x1 - x0)))
}
// Metres per second for a push of the stick: a stroll, a walk, a jog. The rim
// of the stick, or Shift, is a sprint.
const pushed = curve([[0, 0], [0.12, 0.7], [0.5, 1.7], [0.94, 4.2]])
export const JOG = 3.6,
  SPRINT = 7.6
// One full stride (two steps) covers more ground the faster you go. The legs
// are posed from the same curve, which is what keeps the feet from sliding.
export const strideLength = curve([
  [0, 0.7], [1.4, 1.42], [2.2, 1.86], [3.4, 2.5], [5, 3.2], [7.6, 4.25],
])

export class Run {
  constructor(world, blocked = () => false, thread = () => null) {
    this.world = world
    this.blocked = blocked
    this.thread = thread
    this.reset(0)
  }
  reset(index = this.index, preview = false) {
    this.index = index
    const { x, z, yaw, foot = false } = starts[index]
    Object.assign(this, {
      x,
      z: preview && !foot ? 3.4 : z,
      yaw,
      speed: 0,
      walk: 0,
      pace: 0,
      cycle: 0,
      exitStride: 0,
      exitPace: 0,
      // The camera rests behind `rig`. The body turns first, the rig follows.
      rig: yaw,
      yawRate: 0,
      idle: 0,
      push: 0,
      sprinting: false,
      flop: null,
      roaming: foot,
      mode: 'walk',
      f: null,
      distance: 0,
      max: 0,
      climb: 0,
      bestClimb: 0,
      reason: '',
      ready: false,
      exploring: foot,
      threaded: [],
      contactY: null,
      turnRate: 0,
      pitchRate: 0,
      rollRate: 0,
    })
    this.y = this.floor(x, this.z) + 0.96
    this.probe()
  }
  // Step out somewhere else on foot, such as the next lift station.
  moveTo({ x, z, yaw }) {
    Object.assign(this, { x, z, yaw, rig: yaw, yawRate: 0, speed: 0, walk: 0, pace: 0 })
    this.y = this.floor(x, z) + 0.96
    this.probe()
  }
  explore() {
    if (this.mode !== 'landed') return false
    this.mode = 'walk'
    this.speed = this.walk = this.pace = this.max = this.distance = 0
    this.threaded = []
    this.f = null
    this.rig = this.yaw
    this.yawRate = 0
    this.exploring = this.roaming = true
    this.reason = ''
    this.probe()
    return true
  }
  floor(x, z) {
    return Math.max(0, this.world.height(x, z))
  }
  get clearance() {
    return Math.max(0, this.y - this.floor(this.x, this.z) - 0.96)
  }
  probe() {
    const dx = Math.sin(this.yaw),
      dz = -Math.cos(this.yaw)
    this.ready = false
    // Any edge will do in free roam, as long as there is air to fly in.
    const ahead = (d) => this.y - 0.96 - this.floor(this.x + d * dx, this.z + d * dz)
    if (ahead(22) < 16 || ahead(60) < 30) return
    for (let j = 0.35; j < 4.6; j += 0.4) {
      if (this.floor(this.x + j * dx, this.z + j * dz) < this.y - 5) {
        this.ready = true
        break
      }
    }
  }
  // You can always jump. With air ahead it is a launch. On level ground the
  // same leap runs out of sky, and step() below turns it into a belly flop.
  action() {
    if (this.mode === 'walk') {
      const pace = Math.max(0, this.speed)
      this.roaming = this.exploring
      this.mode = 'air'
      this.exploring = false
      this.f = launch(this.ready ? 8 + pace * 0.45 : 3.1 + pace * 0.9)
      this.f.yaw = this.yaw
      this.hop = !this.ready
      // Carry the last footfall across the takeoff impulse. Its influence
      // decays as the legs extend and the torso pitches into flight.
      this.exitStride = this.walk
      this.exitPace = this.pace
      return true
    }
    if (this.mode === 'air' && !this.f.opening && this.f.time > 0.75) {
      this.f.opening = 0.001
      return true
    }
    return false
  }
  step(dt, { turn = 0, forward = 0, run = false, brake = false, stunt = false, analog = false } = {}) {
    if (this.mode === 'walk') {
      this.stroll(dt, turn, forward, run, analog)
    } else if (this.mode === 'flop') {
      this.slide(dt)
    } else if (this.mode === 'air') {
      const f = this.f
      const yaw = f.yaw,
        pitch = bodyPitch(f),
        roll = bodyRoll(f)
      stepFlight(f, dt, { turn, pitch: brake ? 1 : -forward, stunt })
      const kept = 1 - smooth(0, 0.44, f.time)
      this.walk = this.exitStride * kept
      this.pace = this.exitPace * kept
      this.stride(dt)
      this.turnRate = (f.yaw - yaw) / dt
      this.pitchRate = (bodyPitch(f) - pitch) / dt
      this.rollRate = (bodyRoll(f) - roll) / dt
      // Whatever angle the camera had left at takeoff closes in flight.
      this.rig = f.yaw - wrap(yaw - this.rig) * Math.exp(-dt * 2.6)
      this.yaw = f.yaw
      const from = [this.x, this.y, this.z]
      this.x += Math.sin(f.yaw) * f.speed * dt
      this.z -= Math.cos(f.yaw) * f.speed * dt
      this.y += f.vy * dt
      const arch = this.thread(from, this)
      if (arch && !this.threaded.includes(arch)) this.threaded.push(arch)
      // Only credit a continuous climb after the initial leap.
      this.climb = f.time > 1 && f.vy > 0 ? this.climb + f.vy * dt : 0
      this.bestClimb = Math.max(this.bestClimb, this.climb)
      this.speed = Math.hypot(f.vy, f.speed)
      this.distance += f.speed * dt
      this.max = Math.max(this.max, this.speed * 3.6)
      const h = this.world.height(this.x, this.z)
      const surface = Math.max(h, 0)
      const feet = 0.96 - 0.58 * f.flight
      if (this.blocked(this.x, this.y, this.z)) {
        // A jump into a wall just drops you at the foot of it.
        if (this.gentle(0)) {
          this.x = from[0]
          this.z = from[2]
          f.speed = 0.01
          f.vy = Math.min(f.vy, 0)
          if (this.blocked(this.x, this.y, this.z)) this.belly()
        } else this.finish(false, 'Clipped an obstacle')
      } else if (f.chute > 0.6 && this.canopyStrike()) {
        this.finish(false, 'Clipped the canopy')
      } else if (this.y <= surface + feet) {
        this.contactY = this.y
        this.y = surface + feet
        const slope = Math.hypot(
          this.floor(this.x + 0.9, this.z) - h,
          this.floor(this.x, this.z + 0.9) - h,
        )
        const safe =
          f.chute > 0.95 &&
          !f.stunt &&
          Math.abs(f.bank) < 0.72 &&
          f.vy > -6.8 &&
          f.speed < 15 &&
          h > 0 &&
          slope < 0.86
        if (!safe && h > 0 && this.gentle(slope)) return this.belly()
        this.finish(
          safe,
          safe
            ? Math.hypot(this.x - field.x, this.z - field.z) < field.radius
              ? 'On target'
              : 'Safe landing'
            : h <= 0
              ? 'Water landing'
              : slope >= 0.86
                ? 'Hit the mountainside'
                : 'Hard landing',
        )
      }
    }
  }
  // The stick points where to go, measured from the resting camera. Looking
  // around with the free camera never changes the way you are walking.
  stroll(dt, x, y, run, analog) {
    const push = Math.min(1, Math.hypot(x, y))
    this.push = push
    // A thumb wobbles at the rim, so leaving a sprint takes a clear easing off.
    this.sprinting = push > 0.05 && (run || (analog && push > (this.sprinting ? 0.86 : 0.95)))
    let pace = 0
    if (push > 0.02) {
      const want = this.rig + Math.atan2(x, y)
      const error = wrap(want - this.yaw)
      // A critically damped turn, quick on the spot and wider at speed.
      const snap = 13 - 5.5 * smooth(2, SPRINT, this.speed)
      this.yawRate += (snap * snap * error - 2 * snap * this.yawRate) * dt
      this.yawRate = clamp(this.yawRate, -11, 11)
      pace = this.sprinting ? SPRINT : analog ? pushed(push) : JOG * push
      // Plant and push off again instead of drifting round a sharp turn.
      pace *= 1 - 0.8 * smooth(0.9, 2.4, Math.abs(error))
      this.idle = 0
    } else {
      this.yawRate *= Math.exp(-dt * 14)
      this.idle += dt
    }
    this.yaw += this.yawRate * dt
    // The camera swings round behind you: straight away while you steer, not at
    // all while you run towards it, and after a moment once you stand still.
    const lag = wrap(this.yaw - this.rig)
    const swing = push > 0.02 ? 1.2 * (1 - smooth(1.9, 2.8, Math.abs(lag))) : 1.7 * smooth(0.7, 1.9, this.idle)
    this.rig += lag * (1 - Math.exp(-dt * swing))
    const gap = pace - this.speed
    this.speed += clamp(gap * 7, -15, 8.5) * dt
    if (pace === 0 && this.speed < 0.06) this.speed = 0
    if (this.speed > 0) this.advance(dt)
    this.walk += (clamp(this.speed / 1.3) - this.walk) * (1 - Math.exp(-dt * 11))
    this.pace += (this.speed - this.pace) * (1 - Math.exp(-dt * 12))
    this.stride(dt)
    this.probe()
  }
  // Take the step, or slide along whatever is in the way.
  advance(dt) {
    for (const [bend, keep] of [[0, 1], [0.45, 0.86], [-0.45, 0.86], [0.95, 0.55], [-0.95, 0.55], [1.35, 0.25], [-1.35, 0.25]]) {
      const d = this.speed * keep * dt
      const x = this.x + Math.sin(this.yaw + bend) * d,
        z = this.z - Math.cos(this.yaw + bend) * d
      const h = this.world.height(x, z),
        y = h + 0.96
      if (Math.abs(y - this.y) > 0.0005 + d * 1.1 || h <= 0 || this.blocked(x, y, z)) continue
      this.x = x
      this.z = z
      this.y = y
      if (bend) this.speed *= Math.exp(-dt * (1 - keep) * 9)
      return
    }
    this.speed *= Math.exp(-dt * 16)
  }
  stride(dt) {
    this.cycle += (dt * this.pace) / strideLength(this.pace)
  }
  // Low, slow and nobody under canopy: that hurts, but only your pride.
  gentle(slope) {
    const f = this.f
    return !f.opening && f.time < 2.4 && f.vy > -10.5 && f.speed < 13 && slope < 1.15
  }
  belly() {
    const f = this.f
    this.mode = 'flop'
    this.flop = { age: 0, time: f.time, still: 0, rise: 0, flight: f.flight, spread: f.spread, hit: Math.hypot(f.vy, f.speed * 0.4), pitch: f.pitch, bank: f.bank, drop: this.y - this.floor(this.x, this.z) }
    this.speed = f.speed * 0.82
    this.walk = this.pace = 0
    this.y = this.floor(this.x, this.z) + 0.96
    this.contactY = null
    this.f = null
  }
  // Slide to a stop on your chest, lie there for a beat, get up.
  slide(dt) {
    const p = this.flop
    p.age += dt
    const dx = Math.sin(this.yaw),
      dz = -Math.cos(this.yaw)
    const at = this.floor(this.x, this.z)
    const fall = (at - this.floor(this.x + dx * 0.7, this.z + dz * 0.7)) / 0.7
    const downhill = clamp(fall, -1.4, 1.4) / Math.hypot(1, fall)
    if (!p.rise) {
      this.speed = Math.max(0, Math.min(11, this.speed + 9.81 * (downhill - 0.62) * dt))
      const x = this.x + dx * this.speed * dt,
        z = this.z + dz * this.speed * dt,
        h = this.world.height(x, z)
      if (h <= 0 || this.blocked(x, h + 0.5, z)) this.speed = 0
      else {
        this.x = x
        this.z = z
        // Off the lip of something: the slide becomes a real flight.
        if (this.speed > 1.5 && this.y - 0.96 - h > 0.55) {
          this.f = launch(Math.max(5, this.speed))
          Object.assign(this.f, { yaw: this.yaw, vy: -0.6, time: 0.9 })
          this.exitStride = this.exitPace = 0
          this.mode = 'air'
          this.hop = false
          this.flop = null
          return
        }
        this.y = Math.max(h + 0.96, this.y - dt * (2 + this.speed))
      }
      p.still = this.speed < 0.25 ? p.still + dt : 0
      if (p.still > 0.42 && p.age > 0.85) p.rise = 1e-4
      return
    }
    this.speed = 0
    this.y += (at + 0.96 - this.y) * (1 - Math.exp(-dt * 12))
    p.rise = Math.min(1, p.rise + dt / 1.45)
    if (p.rise < 1) return
    this.mode = 'walk'
    this.flop = this.f = null
    this.exploring = this.roaming
    this.rig = this.yaw
    this.yawRate = this.idle = 0
    this.distance = this.max = this.climb = this.bestClimb = 0
    this.threaded = []
    this.probe()
  }
  // Sample the arch in the same YXZ attitude used for the rendered rig.
  // In a loop the fabric can be below the pilot and hit first.
  canopyStrike() {
    const f = this.f
    const bank = bodyRoll(f),
      pitch = bodyPitch(f)
    const ca = Math.cos(bank),
      sa = Math.sin(bank)
    const cp = Math.cos(pitch),
      sp = Math.sin(pitch)
    const cy = Math.cos(f.yaw),
      sy = Math.sin(f.yaw)
    for (let i = -3; i <= 3; i++) {
      const width = i * 1.15 * f.chute
      const height = 5.8 - 0.105 * i * i
      const side = width * ca + height * sa
      const rise = height * ca - width * sa
      const x = this.x + side * cy - rise * sp * sy
      const y = this.y + rise * cp
      const z = this.z + side * sy + rise * sp * cy
      if (y < this.floor(x, z) + 0.22 || this.blocked(x, y, z)) return true
    }
    return false
  }
  finish(safe, reason) {
    this.mode = safe ? 'landed' : 'crashed'
    this.reason = reason
  }
}
