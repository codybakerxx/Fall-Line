import { launch, stepFlight, bodyPitch, bodyRoll } from './flight.js'
import { clamp, starts, field, smooth } from './world.js'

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
      cycle: 0,
      exitStride: 0,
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
    Object.assign(this, { x, z, yaw, speed: 0, walk: 0 })
    this.y = this.floor(x, z) + 0.96
    this.probe()
  }
  explore() {
    if (this.mode !== 'landed') return false
    this.mode = 'walk'
    this.speed = this.walk = this.max = this.distance = 0
    this.threaded = []
    this.f = null
    this.exploring = true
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
  action() {
    if (this.mode === 'walk') {
      if (!this.ready) return false
      this.mode = 'air'
      this.exploring = false
      this.f = launch(8 + Math.max(0, this.speed) * 0.45)
      this.f.yaw = this.yaw
      // Carry the last footfall across the takeoff impulse. Its influence
      // decays as the legs extend and the torso pitches into flight.
      this.exitStride = this.walk
      return true
    }
    if (this.mode === 'air' && !this.f.opening && this.f.time > 0.75) {
      this.f.opening = 0.001
      return true
    }
    return false
  }
  step(dt, { turn = 0, forward = 0, run = false, brake = false, stunt = false } = {}) {
    if (this.mode === 'walk') {
      this.yaw += turn * dt * 1.93
      const pace = forward * (run ? 5.8 : 3.35)
      this.speed += (pace - this.speed) * (1 - Math.exp(-dt * 13))
      const x = this.x + Math.sin(this.yaw) * this.speed * dt,
        z = this.z - Math.cos(this.yaw) * this.speed * dt
      const h = this.world.height(x, z),
        y = h + 0.96
      const steep = Math.abs(y - this.y) > 0.0005 + Math.abs(dt * this.speed) * 1.1
      if (!steep && h > 0 && !this.blocked(x, y, z)) {
        this.x = x
        this.z = z
        this.y = y
      } else {
        this.speed = 0
      }
      this.walk += (clamp(Math.abs(this.speed) / 3.35) - this.walk) * (1 - Math.exp(-dt * 10))
      this.cycle += dt * 10.5 * Math.min(1, this.walk * 1.5)
      this.probe()
    } else if (this.mode === 'air') {
      const f = this.f
      const yaw = f.yaw,
        pitch = bodyPitch(f),
        roll = bodyRoll(f)
      stepFlight(f, dt, { turn, pitch: brake ? 1 : -forward, stunt })
      this.walk = this.exitStride * (1 - smooth(0, 0.44, f.time))
      this.cycle += dt * 10.5 * Math.min(1, this.walk * 1.5)
      this.turnRate = (f.yaw - yaw) / dt
      this.pitchRate = (bodyPitch(f) - pitch) / dt
      this.rollRate = (bodyRoll(f) - roll) / dt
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
        this.finish(false, 'Clipped an obstacle')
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
