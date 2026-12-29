// Presentation only. All timings are milliseconds per rendered frame. The
// simulation and input clocks never follow these estimates or the saver cap.
export function adaptive() {
  let mode, elapsed, average, work, graphics, slow, stable, economy, cooldown
  let trial, blocked, result, consecutive
  function reset() {
    // Interrupted timer-less probes have no evidence of improvement.
    // Don't compound them across short runs or trips to the menu.
    const restore = trial?.quality
    consecutive = 0
    mode = undefined
    elapsed = average = work = slow = stable = cooldown = 0
    graphics = trial = null
    blocked = economy = false
    return restore
  }
  reset()

  function decision(quality) {
    // Most frames reuse the same immutable decision.
    if (!result || result.quality !== quality || result.economy !== economy) result = Object.freeze({ quality, economy })
    return result
  }

  function sample({ interval, cpu, gpu, quality = 1, saver = false }) {
    if (mode !== saver) {
      quality = reset() ?? quality
      mode = saver
      economy = saver
    }
    // A load, tab suspension, resize or shader compilation is not evidence
    // that the next few thousand frames will be expensive.
    if (!Number.isFinite(interval) || interval < 2 || !Number.isFinite(cpu) || cpu < 0)
      return decision(quality)
    // Do not confuse a single stall with sustained sub-8-fps play. Bound
    // the weight of each long frame so a tab switch cannot spend a cooldown.
    consecutive = interval > 120 ? consecutive + 1 : 0
    if (consecutive > 0 && consecutive < 4) return decision(quality)
    interval = Math.min(interval, 120)
    cpu = Math.min(cpu, 120)
    if (gpu > 120) gpu = consecutive ? 120 : null

    const budget = 1000 / (saver ? 30 : 60)
    const measured = Number.isFinite(gpu) && gpu > 0 && gpu <= 120
    const k = elapsed ? 1 - Math.exp(-interval / 650) : 1
    average += (interval - average) * k
    work += (cpu - work) * k
    graphics = measured ? (graphics === null ? gpu : graphics + (gpu - graphics) * k) : null
    elapsed += interval
    cooldown = Math.max(0, cooldown - interval)
    if (elapsed < 800) return decision(quality)

    const struggling = average > budget * 1.15
    const comfortable = average <= budget * 1.035 && work < budget * .80 &&
      (graphics === null || graphics < budget * .80)
    slow = struggling ? slow + interval : Math.max(0, slow - interval * 2)
    stable = comfortable ? stable + interval : 0
    if (slow >= 3600) economy = true
    if (stable >= 7500) {
      economy = saver
      blocked = false
    }

    // With no GPU timer a fixed refresh cap can look like graphics pressure.
    // Try one small step only with substantial CPU headroom. Undo a fruitless
    // trial and don't repeat it until sustained headroom returns.
    if (trial && elapsed - trial.start >= 2500) {
      const previous = trial
      trial = null
      if (graphics === null && average > previous.interval * .96) {
        blocked = true
        cooldown = 5000
        return decision(previous.quality)
      }
    }
    if (cooldown) return decision(quality)
    const graphicsBound = graphics === null
      ? !blocked && work < budget * .60 && work < average * .46
      : graphics > budget * .86 && graphics > work * 1.12 && graphics > average * .42
    if (struggling && slow >= 1600 && graphicsBound && quality > .72) {
      if (graphics === null) trial = { quality, interval: average, start: elapsed }
      cooldown = 3500
      const step = graphics !== null && average > budget * 1.6 ? .08 : .05
      return decision(Math.max(.72, quality - step))
    }
    if (stable >= 5500 && quality < 1) {
      cooldown = 6000
      return decision(Math.min(1, quality + .03))
    }
    return decision(quality)
  }
  return { reset, sample }
}
