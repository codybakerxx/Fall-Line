// Rider-controlled downhill bike. Coordinates at the midpoint between the
// tyre patches, +Z ahead and pitch positive downhill, like the trail traffic.
import { axle, radius } from './bikes.js'
import { TrailGuide, angle } from './mtb-motion.js'
import { aerial, land, queueMove, takeOff } from './mtb-motion-air.js'
import { sweepBlocked } from './sweep.js'
import { clamp, mix, smooth } from './world.js'

const { abs, atan, atan2, cos, exp, hypot, max, min, PI, sin } = Math
const G = 9.81
const none = () => -Infinity
const coast = {}
const approach = (a, b, k, dt) => mix(a, b, 1 - exp(-k * dt))

export class MTB {
  constructor({ world, trails = [], trail = none, level = none, snow, blocked, surface = () => 'dirt' }) {
    Object.assign(this, { world, trail, level, snow, blocked, material: surface })
    this.ground = world.surface ?? world.height
    this.guide = new TrailGuide(trails, world.height ?? this.ground)
    this.safe = false
  }

  mount(x, y, z, yaw, route = -1) {
    Object.assign(this, {
      x, y, z, yaw: PI - yaw, heading: PI - yaw, pitch: 0, grade: 0,
      route, auto: false, progress: 0, finished: false, started: false, s: 0,
      line: null, option: null, choosing: 0,
      vx: 0, vy: 0, vz: 0, speed: 0, rate: 0, lean: 0, steer: 0, skid: 0, brake: 0, pedal: 0, transfer: 0.43,
      wheel: 0, crank: 0, wheelie: 0, stoppie: 0, front: 0, rear: 0,
      forkRate: 0, shockRate: 0, compress: 0, crouch: 0, load: 0, escape: 0,
      air: 0, brace: 0, lastAirtime: 0, relocated: false, spin: 0, flip: 0, trick: '', trickPhase: 0, queued: '', buffer: 0,
      landing: '', landTime: Infinity, crash: '', score: 0, jumps: 0, lastTrick: '', trickPoints: 0,
    })
    this.guide.locate(this)
    this.contact()
    this.pitch = this.grade
    this.y = this.bed
    return this
  }

  get canAuto() {
    return this.offTrail < 5 && abs(angle(this.heading - this.segment.yaw)) < 1.22
  }

  floor(x, z) {
    return max(this.ground(x, z, this.y) + (this.snow?.(x, z) ?? 0), this.trail(x, z), this.level(x, z, this.y + 0.37))
  }

  contact() {
    const { x, z, heading } = this
    const dx = sin(heading), dz = cos(heading)
    // Project the wheelbase onto the slope. The shorter chord matters on
    // the very steepest sections, particularly at the edge of a drop.
    let front, rear
    for (let i = 0; i < 2; i++) {
      const d = axle * cos(this.grade)
      front = this.floor(x + d * dx, z + d * dz)
      rear = this.floor(x - d * dx, z - d * dz)
      // Measure before the new grade shortens the wheelbase. Otherwise
      // the front patch can flick back off the vertical face of a ramp.
      if (!i) this.frontBed = front
      this.grade = atan2(rear - front, 2 * d)
    }
    const trail = this.trail(x, z)
    this.bed = (front + rear) / 2 + 0.006
    this.cross = atan((this.floor(x + dz * 0.38, z - dx * 0.38) - this.floor(x - dz * 0.38, z + dx * 0.38)) / 0.76)
    this.water = max(this.world.water?.(x, z) ?? -Infinity, this.world.wadeLevel?.(x, z) ?? -Infinity)
    this.surface = this.water > this.bed ? 'water'
      : this.trail.wood?.(x, z) >= this.bed - 0.16 ? 'wood'
      : trail >= this.bed - 0.16 ? 'dirt' : this.material(x, z)
  }

  // Estimate remaining airtime only when committing to a trick.
  airLeft() {
    for (let i = 1; i <= 64; i++) {
      const t = i / 40
      const y = this.y + this.vy * t - G * t * t / 2
      if (y <= this.floor(this.x + this.vx * t, this.z + this.vz * t)) return t
    }
    return 1.6
  }

  drive(dt, turn, forward, brake, balance) {
    const { speed, grade, surface } = this
    const auto = this.auto && this.segment
    const horizontal = speed * cos(grade)
    const weight = G * cos(grade)
    const gravity = G * sin(grade)
    const loose = surface === 'grass' || surface === 'snow'
    const rolling = (surface === 'water' ? 1.8 : loose ? 0.64 : 0.25) + speed * speed * 0.0054
    this.escape = clamp(this.escape + dt * (abs(turn) > 0.57 ? 2.6 : -1.5))
    const help = auto ? 1 : this.line ? 1 - this.escape : smooth(4, 1.5, this.offTrail) * (1 - this.escape)
      * smooth(1.1, 0.47, abs(angle((this.segment?.yaw ?? 0) - this.heading)))
    // A rider stays over the pedals while climbing, then covers the
    // brakes before a lip or hairpin. Light trail assistance can scrub
    // excess speed, but only auto ride can pedal for the player.
    const limit = this.segment?.target ?? Infinity
    const normal = auto ? this.finished ? 0 : limit : max(11, limit + 1.65)
    const target = this.line ? min(normal, this.guide.branchSpeed(this)) : normal
    const demand = (target - speed) * 2.2 - gravity + rolling
    const force = auto ? demand : help * min(0, demand)
    const effort = (auto ? clamp(force / 4) : clamp(forward) * smooth(16, 11, speed)) * (1 - max(brake, clamp(-balance)))
    this.pedal = effort
    // Short gears for climbing. Pushing the pedals still works on the
    // long uphill traverse, even after coming to a complete stop.
    const drive = effort * mix(6.4, 0.38, smooth(4, 15, speed))
    const rear = max(clamp(-forward), brake, clamp(-force / 11))
    const front = max(balance > 0 ? 0 : brake, clamp(-balance), clamp(-force / 11))
    this.brake = max(front, rear)
    this.wheelie = approach(this.wheelie, clamp(balance) * smooth(0.2, 3.5, speed), 6, dt)
    this.stoppie = approach(this.stoppie, clamp(-balance) * smooth(0.3, 4, speed), 9, dt)
    // Braking transfers load onto the fork. A dragging rear brake loses
    // bite as the back tyre unloads, and locks much sooner in a turn.
    const transfer = clamp(0.43 + 0.19 * sin(grade) + 0.28 * front + 0.11 * rear
      + 0.34 * this.stoppie - 0.66 * this.wheelie - 0.021 * drive, 0, 1)
    const friction = surface === 'ice' ? 0.36 : loose || surface === 'water' ? 0.79 : surface === 'rock' ? 0.96 : 1.16
    const grip = G * friction
    const stopping = grip * (transfer * front + (1 - transfer) * rear)
    const slide = rear * smooth(0.39, 0.95, rear) * smooth(2, 7, speed) * (1 - front * 0.8 * (1 - abs(turn)))
    this.skid = approach(this.skid, slide, 11, dt)

    // Banking adds normal force into a bend. Spend part of the friction
    // budget on the brakes before working out the usable turning radius.
    const lateral = grip * (1 - 0.26 * front - 0.32 * this.skid) * (1 - 0.46 * this.wheelie)
    const bank = -weight * sin(this.cross)
    const left = max(3, lateral + bank), right = max(3, lateral - bank)
    const maxRate = min(2.1, (turn > 0 ? right : left) / max(1, horizontal))
    const manual = -turn * maxRate
    const guide = help ? this.guide.steer(this, horizontal, turn) : 0
    const aim = mix(manual, guide + (auto || this.line ? 0 : manual * 0.76), help)
    this.rate = approach(this.rate, clamp(aim, -right / max(1, horizontal), left / max(1, horizontal)), 13, dt)
    this.heading += this.rate * dt
    this.yaw = this.heading - turn * this.skid * 0.38
    this.lean = approach(this.lean, clamp(-atan(this.rate * horizontal / G), -0.84, 0.84), 8, dt)
    this.steer = approach(this.steer, atan(2 * axle * this.rate / max(3, horizontal)) + 0.22 * turn * this.skid, 11, dt)

    const drag = rolling + this.skid * (0.64 + abs(turn) * 2.5)
    this.speed = max(0, speed + dt * (gravity + drive - drag - stopping))
    // Put a foot down at a full stop so releasing Brake to tap Walk
    // on a steep road doesn't send the bike rolling away.
    if (brake > .7 && this.speed < .38) this.started = false
    else if (forward > .04 || auto || balance > 0) this.started = true
    if (!this.started) this.speed = 0
    this.crank += dt * effort * min(10.6, this.speed * 1.6)
    this.transfer = transfer
  }

  suspension(dt, impact, bump) {
    // Independent, damped fork and rear shock. Travel is relative to sag,
    // from full extension (-0.45) to the end of compression (1).
    const weight = this.air ? 0 : 0.45 + this.load * 0.39 + abs(this.lean) * 0.13
    const front = 2 * weight * this.transfer - 0.45
    const rear = 2 * weight * (1 - this.transfer) - 0.45
    const impulse = min(30, impact * 3.2)
    this.forkRate += impulse + dt * (710 * (front - this.front + bump) - 31 * this.forkRate)
    this.shockRate += impulse + dt * (620 * (rear - this.rear - bump) - 29 * this.shockRate)
    this.front = clamp(this.front + dt * this.forkRate, -0.45, 1)
    this.rear = clamp(this.rear + dt * this.shockRate, -0.45, 1)
    this.compress = (this.front + this.rear) / 2
    this.crouch = this.load * 0.64 + this.brace * (this.air ? -0.12 : 0.29) + 0.62 * this.compress + 0.29 * abs(this.lean) + (this.air ? 0.52 : 0)
  }

  // Sweep the leading edge of the tyre as well as the frame and rider.
  // The axle moves forwards as the bike pitches down a steep slope.
  obstructed(x, y, z, yaw, pitch, nextY) {
    if (!this.blocked) return false
    const reach = axle * cos(pitch) + radius * (1 + sin(pitch))
    const hub = y + radius * cos(pitch) - axle * sin(pitch)
    const tilt = this.air ? pitch : this.grade + 0.62 * this.stoppie - 0.57 * this.wheelie
    const ahead = axle * cos(tilt) + radius * (1 + sin(tilt))
    const height = nextY + radius * cos(tilt) - axle * sin(tilt)
    return sweepBlocked(this.blocked, x + reach * sin(yaw), hub, z + reach * cos(yaw),
      this.x + ahead * sin(this.yaw), height, this.z + ahead * cos(this.yaw)) !== null ||
      sweepBlocked(this.blocked, x, y + 0.61, z, this.x, nextY + 0.61, this.z) !== null ||
      sweepBlocked(this.blocked, x, y + 1.32, z, this.x, nextY + 1.32, this.z) !== null
  }

  step(dt, { turn = 0, forward = 0, brake = 0, balance = 0, load, absorb, preload = 0, trick, auto } = coast) {
    this.relocated = false
    if (this.crash) return
    if (auto != null) this.auto = auto && (this.auto || this.canAuto)
    if (!this.segment) this.auto = false
    // A nudge towards the signed fork commits the rider. A sustained
    // hard turn still releases assistance, even on a narrow deck.
    const fork = this.option || (this.choosing && this.line)
    this.choosing = fork && -turn * fork.side > 0.28 ? this.choosing + dt : 0
    if (this.option && this.choosing >= 0.08) this.line = this.segment.branch
    // Some arrows appear over a jump. Consume just that nudge until
    // release so a keyboard tap can't also start an accidental spin.
    const spin = this.choosing ? 0 : turn
    const { x, y, z, yaw, pitch, grade, bed, frontBed } = this
    this.landTime += dt
    this.brace = approach(this.brace, this.air && absorb ? 1 : 0, 13, dt)
    this.load = load && !this.air ? min(1, this.load + dt / 1.1) : 0
    if ((this.buffer -= dt) < 0) this.queued = ''
    if (trick) queueMove(this, trick)
    if (!this.air) {
      this.shoreX = x
      this.shoreY = y
      this.shoreZ = z
      this.shoreGrade = grade
      this.drive(dt, turn, forward, brake, balance)
      this.vx = sin(this.heading) * this.speed * cos(grade)
      this.vz = cos(this.heading) * this.speed * cos(grade)
      this.vy = -this.speed * sin(grade)
      if (preload) {
        this.started = true
        this.vy += 2.15 + 4.36 * preload
        if (this.auto) this.guide.jump(this, turn)
        takeOff(this, spin, forward)
      }
    }
    this.x += this.vx * dt
    this.z += this.vz * dt
    this.contact()
    // A wheel can climb a kerb or clear a lip in flight. A higher step
    // above both the previous patch and the moving tyre is a solid face.
    const rise = this.vy * dt
    const step = this.frontBed > max(frontBed, y - axle * sin(pitch) + rise) + radius
    const nextY = this.air ? y + rise : this.bed + y - bed
    const deep = nextY + 0.23 < this.water
    if (step || deep || this.obstructed(x, y, z, yaw, pitch, nextY)) {
      this.x = x
      this.z = z
      this.grade = grade
      // No falls can stop at the bank on the ground. After a missed
      // crossing, return to the takeoff without awarding the trick.
      if (deep && this.safe && this.air) {
        this.relocated = true
        this.x = this.shoreX
        this.y = this.shoreY
        this.z = this.shoreZ
        this.grade = this.shoreGrade
        this.air = this.flip = this.spin = this.trickPhase = 0
        this.trick = this.queued = ''
      }
      this.contact()
      if (!this.safe && (deep || this.speed > 5.4)) {
        this.crash = deep ? 'Into the water' : 'Hit an obstacle'
        return
      }
      // Leave the steering and gravity live. An airborne rider stopped
      // by a post must still come down before they can pedal away.
      this.auto = false
      this.escape = 1
      this.vx = this.vz = this.speed = 0
      if (!this.air) this.vy = 0
    }
    this.guide.locate(this)
    // On a convex lip the ground drops faster than the tyres can follow.
    // Absorb small ripples with the shocks and carry real tangent velocity
    // over larger crests, even when riding away from a marked route.
    const bump = this.grade - grade
    if (!this.air && this.speed > 3 && bump > 0.038 && this.landTime > 0.22) {
      const t = 0.12
      const fall = bed + this.vy * t - G * t * t / 2 - this.floor(x + this.vx * t, z + this.vz * t)
      if (fall > 0.14) takeOff(this, spin, forward)
    }
    let impact = 0
    if (this.air) {
      this.air += dt
      this.y += this.vy * dt - G * dt * dt / 2
      this.vy -= G * dt
      const flat = hypot(this.vx, this.vz)
      this.speed = hypot(flat, this.vy)
      this.pitch = mix(this.flightPitch, atan2(-this.vy, flat + 2), smooth(0, 0.79, this.air))
      this.yaw = approach(this.yaw, this.heading, 9, dt)
      this.lean = approach(this.lean, 0, 6, dt)
      this.steer = approach(this.steer, 0, 6, dt)
      this.wheelie = this.stoppie = 0
      aerial(this, dt, spin, forward)
      const normal = -this.vy * cos(this.grade) - flat * sin(this.grade)
      // Spot the landing with both wheels. Do not drive the bike nose
      // into the dirt at the flight-path angle, then snap flat in one tick.
      if (normal > 0 && this.air > .09) {
        const left = (this.y - this.bed) / Math.max(normal, 2)
        const align = smooth(.09, .25, this.air) * smooth(.26, .025, left)
        this.pitch = mix(this.pitch, this.grade, align)
      }
      if (this.y <= this.bed && normal > 0) {
        impact = normal
        this.lastAirtime = this.air
        this.speed = max(0, flat * cos(this.grade) - this.vy * sin(this.grade))
        land(this, impact)
      }
    }
    if (!this.air) {
      this.pitch = this.grade + 0.62 * this.stoppie - 0.57 * this.wheelie
      this.y = this.bed + axle * abs(sin(this.pitch) - sin(this.grade))
    }
    this.suspension(dt, impact, this.air ? 0 : clamp(-bump * 8, -0.6, 0.6))
    this.wheel += this.speed * dt / radius
  }
}
