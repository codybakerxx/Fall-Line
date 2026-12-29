import { clamp, smooth } from './world.js'
import { target } from './mix.js'

// The wind uses the mixer's continuously running noise and fabric sources.
// A low pressure wash stays near the centre. The two streams by the ears
// and the loose edges of the suit respond independently on each side.
export function airflow(sound, speed, {
  y = 0, near = Infinity, indoors = 0, underwater = false, menu = false,
  bank = 0, tilt = 0, bankRate = 0, tiltRate = 0, spread = 0, chute = 0,
  pitch = 0, vy, tuck = 0, roll = 0, loop = 0, stuntRate = 0,
} = {}) {
  const t = sound.ctx.currentTime
  const mod = (param, value, lag = 0.09) => target(param, value, t, lag)
  const high = menu ? 0.45 : smooth(50, 4100, y)
  const air = menu ? 0 : clamp(Math.abs(speed) / 102) ** 0.82
  const exposed = menu ? 1 : underwater ? 0 : 1 - 0.91 * clamp(indoors)
  const canopy = menu ? 0 : smooth(0, 1, chute)
  const suit = menu ? 0 : clamp(spread)
  const dive = clamp(vy == null ? -Math.sin(pitch) : -vy / Math.max(8, Math.abs(speed)))
  const close = (1 - smooth(0.8, 43, near)) * air
  const turn = menu ? 0 : clamp((bank + 0.74 * tilt) / 1.26, -1, 1)
  const shifting = clamp((Math.abs(bankRate) + 0.65 * Math.abs(tiltRate)) / 3.8)
  const spin = clamp(Math.abs(stuntRate) / 6.8) * clamp(suit + 0.67 * canopy)
  const sway = clamp(Math.sin(roll) + 0.85 * Math.sin(loop), -1, 1)

  // Wide, slow breathing on a ridge. Independent little eddies reach the
  // two ears a fraction apart. No clocks restart when the speed changes.
  const gust = 0.09 * Math.sin(0.47 * t + Math.sin(0.16 * t)) +
    0.072 * Math.sin(1.29 * t + 0.55 * Math.sin(0.69 * t)) + 0.038 * Math.sin(2.41 * t + 0.8)
  const breath = 1 + gust * (1.35 + high * 0.5 - air)
  const lean = 0.26 * turn + 0.25 * sway * spin
  const rise = air * (1 - 0.58 * canopy)
  const rush = rise * (1 + 0.1 * dive + 0.07 * tuck)
  const wall = close * close * (1 - 0.64 * canopy)
  const headroom = 1 / (1 + 0.49 * rise * rise + 0.09 * wall)
  const weight = 0.058 + 0.055 * high + 0.78 * rise + 0.16 * wall + 0.08 * shifting * rise
  mod(sound.wash.filter.frequency, 142 + 156 * rise + 47 * wall + 74 * gust - 25 * high)
  mod(sound.wash.gain.gain, exposed * weight * breath * (1 - high * 0.19) * headroom, 0.13)

  for (let i = 0; i < 2; i++) {
    const side = 2 * i - 1
    const eddy = 0.064 * Math.sin(t * (3.27 + 0.77 * side) + Math.sin(t * 1.8))
    const stream = sound.air[i]
    const baseline = 0.024 + 0.046 * high
    const movement = 0.46 * rush + 0.075 * wall + 0.12 * rise * shifting
    const bright = 423 + 335 * high + 2180 * rush + 520 * wall + 385 * rise * shifting
    mod(stream.filter.frequency, bright * (1 + gust + eddy + 0.34 * lean * side) * (1 - 0.23 * canopy))
    mod(stream.gain.gain, (baseline + movement) * exposed * breath * (1 + eddy + side * lean) * headroom, 0.1 - 0.05 * spin)

    // A roll or a loop sweeps through the stereo field. The wing loads
    // differently during the inverted half even on a slow replay.
    const sweep = sound.spin[i]
    const pressure = 0.5 + 0.5 * side * sway
    if (spin && exposed) mod(sweep.filter.frequency, 208 + 248 * rise + 770 * pressure + 120 * eddy, 0.042)
    mod(sweep.gain.gain, exposed * (0.12 + 0.33 * rise) * spin * (0.18 + 0.82 * pressure), 0.047)

    // When the pilot tucks, fabric loses tension and the sharper rush of
    // the dive takes over. The open canopy breathes more slowly overhead.
    const cloth = sound.fabric[i]
    if (!exposed || !(suit || canopy)) {
      mod(cloth.gain.gain, 0, 0.062)
      continue
    }
    const flap = 1 + 0.18 * Math.sin(t * (5.46 + side) + 0.7 * Math.sin(t * 0.85)) + gust + eddy
    const load = 1 + 0.34 * Math.abs(turn) + 0.67 * shifting + 0.28 * spin + 0.27 * side * turn
    const tension = suit * air * (1 - 0.76 * tuck) * 0.093
    const sail = canopy * (0.014 + 0.034 * air + 0.011 * dive)
    const rate = (8 + 14 * air + 3.8 * Math.abs(turn) + 5 * spin) * (1 - 0.71 * canopy)
    mod(cloth.flutter.frequency, (rate + 1.35 * side) * flap)
    mod(cloth.filter.frequency, (332 + 482 * rise + 131 * load + 98 * eddy) * (1 - 0.26 * canopy))
    mod(cloth.gain.gain, (tension + sail) * load * exposed * flap * headroom, 0.062)
  }
}
