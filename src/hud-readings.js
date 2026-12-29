// Advance these counters with the 120 Hz simulation. A redraw, pause or
// skipped presentation must never count as another movement or warning.
export class HudReadings {
  constructor() {
    this.reset()
  }

  reset() {
    this.down = 0
    this.alarm = 0
    this.halfStep = false
  }

  step(run, previousY) {
    // Count only a descent on the board. Repositioning after a fall or
    // getting off the chair is not part of the distance ridden.
    if (run.mode === 'board') this.down += Math.max(0, previousY - run.y)

    if (run.mode !== 'air' || run.f.opening || run.f.time <= 3.2) {
      this.alarm = 0
      this.halfStep = false
      return
    }
    // Preserve the 60 Hz warning delay and decay. The terrain lookahead
    // only needs one sample every two physics ticks, even on a 120 Hz screen.
    this.halfStep = !this.halfStep
    if (this.halfStep) return
    this.alarm = outOfSlope(run) ? Math.min(90, this.alarm + 1) : Math.max(0, this.alarm - 2)
  }

  get warning() {
    return this.alarm > 24
  }
}

// Skimming a slope is part of the flight. Warn when even the best glide
// would meet the ground soon, or when he is close to the valley floor.
function outOfSlope(run) {
  if (run.y < 260 && run.clearance < 150) return true
  const ux = Math.sin(run.yaw), uz = -Math.cos(run.yaw)
  for (let d = 70; d <= 300; d += 46)
    if (run.y - d / 2.55 < run.floor(run.x + ux * d, run.z + uz * d) + 3) return true
  return false
}
