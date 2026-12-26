// The axes are right/up. Unwrap around the rim, clockwise positive. A
// cut through the centre, a reversal or a long pause starts a new arc.
// Used both at controller sample time and at touch event time (the phone
// can deliver an entire circle between two rendered frames).
export class StickCircle {
  constructor() {
    this.reset()
  }
  reset() {
    this.angle = null
    this.sweep = 0
  }
  sample(x, y, time) {
    if (Math.hypot(x, y) < 0.44) {
      this.reset()
      return 0
    }
    const angle = Math.atan2(x, y)
    if (this.angle === null || time - this.last > 0.32 || time - this.start > 1.4) {
      this.sweep = 0
      this.last = this.start = time
      this.angle = angle
      return 0
    }
    const d = Math.atan2(Math.sin(angle - this.angle), Math.cos(angle - this.angle))
    if (Math.abs(d) < 0.018) return 0
    this.angle = angle
    this.last = time
    if (Math.abs(d) > 2.02) {
      this.start = time
      this.sweep = 0
      return 0
    }
    if (d * this.sweep < 0 && Math.abs(d) > 0.38) {
      this.sweep = 0
      this.start = time
    }
    this.sweep += d
    // Allow about one eighth of a turn for the thumb lifting early.
    if (Math.abs(this.sweep) < 5.42) return 0
    const direction = Math.sign(this.sweep)
    this.reset()
    return direction
  }
}
