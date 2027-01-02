// A single outing survives changes of equipment. Measure real movement,
// never a chair ride, fast travel, a jump arc, or y jitter from suspension.
export class Trip {
  constructor() { this.clear() }
  clear() {
    this.hike = this.ride = this.climb = this.down = this.high = this.moving = 0
    this.longest = this.air = this.top = this.points = this.jumps = 0
    this.support = null
    this.direction = 0
    this.profile = []
    this.spacing = 3
  }
  step(run, before, from, dt) {
    if (before !== run.mode || run.bike?.relocated || (before !== 'walk' && before !== 'bike')) {
      this.support = null
      this.direction = 0
      this.air = 0
      return
    }
    const b = run.bike
    const horizontal = Math.hypot(run.x - from[0], run.z - from[2])
    const air = b?.air || 0
    if (b && b.landTime === 0) {
      this.longest = Math.max(this.longest, b.lastAirtime || this.air)
      this.jumps++
      this.points += b.trickPoints
    }
    this.air = air
    if (horizontal < .001 || horizontal > 75 * dt) return
    const dy = run.y - from[1]
    const metres = Math.hypot(horizontal, air || Math.abs(dy) > .6 ? 0 : dy)
    if (b) this.ride += metres
    else this.hike += metres
    this.moving += dt
    this.top = Math.max(this.top, run.speed)
    if (air) return
    const y = b ? b.bed : run.y - .96
    this.high = Math.max(this.high, y)
    // Keep the whole outing in the same small strip. When it fills,
    // retain every other sample and double the distance between points.
    if (this.hike + this.ride >= this.spacing * this.profile.length) {
      if (this.profile.length === 192) {
        for (let i = 1; i < 96; i++) this.profile[i] = this.profile[2 * i]
        this.profile.length = 96
        this.spacing *= 2
      }
      this.profile.push(y)
    }
    this.support ??= from[1] - .96
    // Follow a sustained climb to its summit. Require 75 cm of relief
    // before reversing direction to avoid counting every rut twice.
    if (this.direction * (y - this.support) <= 0 && Math.abs(this.support - y) < .75) return
    this.direction = Math.sign(y - this.support)
    this.climb += Math.max(0, y - this.support)
    this.down += Math.max(0, this.support - y)
    this.support = y
  }
}
