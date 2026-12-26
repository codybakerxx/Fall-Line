// Keep the horizon steady across a lip. A camera operator follows the fall
// line, not the attitude of the gear, and lets the rider rise in the frame.
const ease = (rate, dt) => -Math.expm1(-rate * dt)
const clamp = (x, r) => Math.max(-r, Math.min(r, x))

export class SnowFollow {
  update(b, y, dt) {
    const speed = Math.hypot(b.vx, b.vz),
      slope = Math.atan2(b.vy, Math.max(2, speed)),
      reset = this.rider !== b
    if (reset) {
      this.rider = b
      this.y = y
      this.pitch = b.air ? 0 : slope
      this.bank = this.lead = this.speed = this.float = this.dip = 0
    }
    if (!dt) return
    // Keep following the takeoff slope through a jump. Only a long drop
    // gradually pulls the camera down. A landing compresses the legs first.
    const falling = b.air && b.air > 0.6 && slope < this.pitch
    this.pitch += (slope - this.pitch) * ease(!b.air ? 4.6 : falling ? 1.45 : 0, dt)
    this.float += ((b.air ? 1 : 0) - this.float) * ease(b.air ? 3 : 6, dt)
    this.speed += (Math.min(speed / 24, 1) - this.speed) * ease(4.5, dt)
    const travel = Math.tan(clamp(this.pitch, 1.12)) * speed
    const offset = (this.y + travel * dt - y) * Math.exp(-dt * (b.air ? 7 : 13))
    this.y = y + clamp(offset, b.air ? 0.63 : 0.38)
    // Ease from one shoulder to the other. Steering already moves the
    // velocity heading. Never chase a spin or swing round a switch landing.
    const steer = b.air || b.rail ? 0 : b.edge * Math.min(1, speed / 9)
    this.bank += (steer - this.bank) * ease(5, dt)
    this.lead += (this.bank - this.lead) * ease(8, dt)
    this.dip += (Math.min(1, b.squash) - this.dip) * ease(13, dt)
  }
}

// With just one directional input, Grab still uses the main stick. A second
// thumb (or the arrows) can take over choosing tricks until the button is
// released. Don't turn leftover arrow or right-stick input into a flip or pan.
export class GrabControl {
  constructor() {
    this.clear()
  }
  clear() {
    this.arrows = this.pad = false
    this.touch = null
  }
  drag(x, y) {
    const d = Math.hypot(x, y)
    if (!this.touch && d < 10) return
    const radius = Math.max(d, 24)
    this.touch = [x / radius, y / radius]
  }
  read(grab, arrowsX, arrowsY, pad) {
    if (grab) {
      if (arrowsX || arrowsY) this.arrows = true
      if (pad.bumper && Math.hypot(pad.rx, pad.ry) > 0.22) this.pad = true
      if (this.touch) return this.touch
      if (this.arrows) return [arrowsX, arrowsY]
      if (this.pad) return [pad.rx, -pad.ry]
    } else {
      if (!arrowsX && !arrowsY) this.arrows = false
      if (!pad.rx && !pad.ry) this.pad = false
    }
    return null
  }
}
