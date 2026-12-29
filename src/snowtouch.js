// Remove the quiet center from the radius once. Filtering x and y separately
// flattens a light diagonal into a straight flip or spin.
export function snowStick(x, y) {
  const radius = Math.hypot(x, y)
  if (radius <= 0.07) return [0, 0]
  const gain = (Math.min(1, radius) - 0.07) / (0.93 * radius)
  return [x * gain, y * gain]
}

// A complete gesture can arrive between two 120 Hz physics ticks. Keep the
// release until the next tick, including how far the thumb pulled back.
export class JumpStroke {
  constructor() {
    this.clear()
  }
  clear() {
    this.owner = null
    this.id = null
    this.held = this.pull = this.spin = this.boost = 0
    this.active = this.release = false
  }
  // On foot there is no board. A deliberate pull runs until release, and
  // the same upswing jumps. A tap without a pull is still a normal jump.
  get onFoot() { return this.id !== null && !this.owner }
  get sprinting() { return this.onFoot && this.active && this.pull >= 0.4 }
  // Leave the first 100 ms for a normal tap. Count simulation time so
  // pausing or losing focus can never charge a jump in the background.
  get power() { return Math.min(1, Math.max(0, (this.held - 0.1) / 0.5)) }
  start(b, id, x = 0, y = 0, t = 0) {
    if (this.id !== null) return
    this.clear()
    this.owner = b
    this.id = id
    this.origin = this.low = this.prev = y
    this.prevAt = t
    this.x = x
    this.active = true
    // Leave the same late-pop window as the physical buttons. After
    // that the same thumb is the second hand of a two-handed grab.
    this.trick = !!b?.air && (b.popped || b.air >= 0.17)
  }
  move(id, x, y, t) {
    if (id !== this.id || !this.active || this.trick) return
    if (y >= this.low) this.low = y
    this.pull = Math.max(this.pull, Math.min(1, (y - this.origin - 4) / 32))
    // A sideways wobble or a slow return to centre is not a flick. Measure
    // the upswing locally, even after a long stationary hold at the bottom.
    if (y >= this.prev || (t - this.prevAt > 145 && this.prev - y < 23)) {
      this.prev = y
      this.prevAt = t
    }
    const rise = this.low - y
    if (rise < 23 || this.prev - y < 14) return
    const dx = x - this.x
    // Input events are coalesced differently on each device. Use the
    // angle of the stroke, and power from preload, not the distance past
    // the release point of whichever sample first crossed it.
    if (Math.abs(dx) > rise * 0.54) this.spin = Math.sign(dx)
    this.boost = Math.min(1, Math.max(0.70, this.pull + 0.22))
    this.active = false
    this.release = true
  }
  end(id, cancelled = false) {
    if (id !== this.id) return
    if (this.onFoot) {
      const jump = !cancelled && (!this.sprinting || this.release)
      this.clear()
      return jump
    }
    this.id = null
    if (cancelled && this.active) {
      this.owner.load = this.owner.wind = 0
      this.clear()
      return
    }
    this.release ||= this.active && !this.trick
    this.active = false
  }
  // Drive the normal load, spring, rail exit and late-pop paths. A flick
  // consumes this touch, so holding the finger down cannot start another hop.
  sample(b) {
    if (this.owner !== b || (!this.active && !this.release)) return false
    if (this.trick) return this.active && !!b.air
    if (b.air && (b.popped || b.air >= 0.17)) {
      this.active = this.release = false
      b.load = b.wind = 0
      return false
    }
    if (!b.launch && !b.twoHands) {
      b.load = Math.max(b.load, this.pull, this.boost, this.release ? 0.035 : 0)
      if (this.spin) b.wind = this.spin
    }
    this.release = false
    return this.active
  }
}

// Grab and Grind use the same eight marks. Keep the dot responsive while
// the thumb passes through centre or a straight direction on its way out.
const centre = [0, 0]
const spokes = Array.from({ length: 8 }, (_, i) => {
  const a = i * Math.PI / 4
  return [Math.cos(a), Math.sin(a)]
})

export class GrabSwipe {
  constructor(action = 'grab') {
    this.grind = action === 'grind'
    this.clear()
  }
  clear() {
    this.owner = this.rail = null
    this.until = 0
    this.choice = centre
    this.selected = null
    this.sector = null
    this.active = false
  }
  start(b, x, y, diameter = 78) {
    this.clear()
    this.owner = b
    this.active = true
    this.x = x
    this.y = y
    // Measure from the point of contact. A scaled HUD changes the reach,
    // but even the smallest buttons need space for a resting thumb.
    this.radius = Math.max(12, Math.min(22, diameter * 0.22))
    this.ready = b.time + 0.09
  }
  move(x, y) {
    if (!this.active) return
    const u = x - this.x, v = this.y - y, d = Math.hypot(u, v)
    if (d < this.radius * 0.52) {
      if (this.sector === null) return
      this.choice = centre
      this.sector = null
      this.ready = this.owner.time + 0.09
    } else if (d >= this.radius) {
      const a = Math.atan2(v, u)
      // Allow a little more wobble after reaching a diagonal. Dot product
      // handles the wrap between the upper and lower left sectors too.
      if (this.sector !== null) {
        const diagonal = this.sector % 2
        const alignment = (u * this.choice[0] + v * this.choice[1]) / d
        if (alignment > (diagonal ? 0.85 : 0.895)) {
          // A still-moving thumb can spend 100 ms passing through Up.
          // Give it a little more time, but don't slow a direct press.
          if (!diagonal && this.choice !== this.selected && Math.hypot(u - this.u, v - this.v) > 3) {
            this.ready = Math.min(this.limit, Math.max(this.ready, this.owner.time + 0.07))
            this.u = u
            this.v = v
          }
          return
        }
      }
      this.sector = (Math.round(a * 4 / Math.PI) + 8) % 8
      this.choice = spokes[this.sector]
      this.u = u
      this.v = v
      this.ready = this.owner.time + (this.sector % 2 ? 0.025 : 0.075)
      this.limit = this.owner.time + 0.125
    } else return
    this.until = this.owner.time + 0.29
  }
  end(cancelled = false) {
    this.active = false
    this.rail = this.owner?.rail
    if (cancelled || this.sector === null || !(this.grind ? this.rail : this.owner?.air)) this.clear()
  }
  sample(b) {
    if (!b || this.owner !== b) return null
    if (!this.active && (b.time >= this.until || (this.grind ? b.rail !== this.rail : !b.air))) return null
    return this.choice
  }
  settled(b) {
    const choice = this.sample(b)
    if (!choice || choice === this.selected) return choice
    // Wait for an initial press to resolve. Subsequent changes of an
    // airborne grip already have a 100 ms transfer in Ride.fly. A flick
    // ending between ticks should use its final direction immediately.
    if (!this.active || (!this.grind && this.selected && b.grab) || b.time >= this.ready)
      this.selected = choice
    return this.selected
  }
}

// A key or a touch can go down and up between display frames. Start
// counting when it first crosses the threshold, not when it ends.
export function bufferTurn(b, x, y, releasing = false) {
  if (!b.rail && !b.revert && !b.handLatch && Math.abs(y) >= Math.max(0.21, Math.abs(x) * 0.94)) {
    if (b.air || b.load || b.launch || releasing) {
      b.pitchTap = [x, y]
      b.pitchUntil = b.time + (b.air ? 0.09 : 0.19)
      if (b.stale) b.stale[1] = 0
    }
  }
  if (b.rail && (b.grindInput || b.analog)) {
    b.tapTime = 0
    return
  }
  const side = Math.abs(x) > 0.4 && Math.abs(y) < Math.max(0.55, Math.abs(x)) ? Math.sign(x) : 0
  if (side && side !== b.tapSide && !b.revert) {
    b.tapX = x
    // A new press after releasing the stick cancels the carve lock
    // even when no simulation step sampled the stick at rest.
    if (b.air && !b.handLatch) {
      b.departX = 0
      if (b.stale) b.stale[0] = 0
    }
    // Preserve a tap through the extension of the legs. On an unpowered
    // lip remember just the last instant, so a carve stays a carve.
    const extension = b.load || b.launch || releasing
    b.tapTime = b.time + (b.air || b.rail ? 0.08 : extension ? 0.17 - (b.launch?.t ?? 0) : 0.04)
  }
  b.tapSide = side
}

export function readTurn(b, x, y) {
  if (x || !(b.time < b.tapTime)) return x
  // A ramp may delay a jump by more than the normal tap buffer. Feed
  // the queued direction into the wind-up once, even if the tap and
  // jump release arrived in the same frame.
  if (b.launch && b.launch.direction !== Math.sign(b.tapX)) return b.tapX
  if ((!y || b.departY * y > 0) && (b.air || b.rail)) return b.tapX
  return x
}
