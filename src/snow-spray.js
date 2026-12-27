import { clamp, mix, smooth } from './world.js'

const { abs, cos, hypot, max, min, sin } = Math

// Snow kicked loose by the rider, measured in metres and seconds. Each
// particle leaves the board once. Its flight continues after an edge change,
// a stop or a jump, independently of the groove on the surface.
export function snowSpray(dust, snow, low, random = Math.random) {
  let remainder = 0
  return {
    reset() { remainder = 0 },
    step({ b, sole }, time, dt) {
      if (!b || b.air || b.rail) {
        remainder = 0
        return
      }
      const v = hypot(b.vx, b.vz)
      if (v < 0.8) return
      const speed = smooth(0.8, 10, v), soft = b.deep,
        skid = max(abs(sin(b.slip)), b.brake),
        load = clamp(0.84 * b.pressure + 0.38 * b.scrape + 0.85 * skid),
        // Flat running makes two low fans. Turn acceleration and pressure
        // weight the outside one. In a skid the sliding edge takes over.
        curve = clamp(b.bend * v / 11, -1, 1),
        bias = clamp(mix(0.74 * b.edge + 0.53 * curve, sin(b.slip) * 1.25, skid), -0.96, 0.96),
        rate = speed * (18 + soft * 252 + (190 + soft * 330) * load) * (low ? 0.76 : 1)
      remainder += rate * dt
      if (remainder < 1) return

      const dx = b.vx / v, dz = b.vz / v, s = sin(sole.yaw), c = cos(sole.yaw),
        forward = s * dx - c * dz < 0 ? -1 : 1,
        ski = b.gear === 'ski', y = snow(sole.x, sole.z),
        slope = -1 / max(0.26, b.ny),
        // Keep the launch tangent to the actual slope, then give the snow
        // a lift. More speed and a loaded edge throw it higher and wider.
        power = speed * (0.36 + 0.64 * min(v / 18, 1.3)),
        lift = power * (0.52 + 2.02 * soft + load * (2.05 + 2.73 * soft)),
        fan = power * (0.64 + 1.18 * soft + load * (2.9 + 1.4 * skid))
      while (remainder >= 1) {
        remainder--
        const side = random() < (1 + bias) * 0.5 ? -1 : 1,
          // Along the trailing edge in a carve, across the whole base when
          // braking. Ski wakes originate at separate tails.
          behind = mix(0.76 - 0.50 * random() ** 2, 1.42 * random() - 0.71, skid),
          across = side * ((ski ? 0.19 : 0.12) + 0.06 * random()),
          x = (c * across - s * behind) * forward,
          z = (s * across + c * behind) * forward,
          mist = random() < 0.06 + soft * 0.19 + load * 0.09,
          kick = side * fan * (0.28 + 1.09 * random()),
          up = lift * (0.32 + (mist ? 0.73 : 1.00) * random() ** 1.45),
          keep = (mist ? 0.56 : 0.61) + random() * 0.275,
          vx = b.vx * keep - dz * kick, vz = b.vz * keep + dx * kick,
          vy = (b.nx * vx + b.nz * vz) * slope + up,
          size = mist ? 0.45 + (0.22 + 0.3 * load) * random() : 0.04 + 0.22 * random()
        // Distribute births across the step rather than bunching them at
        // the end of each rendered frame.
        const age = remainder / rate
        dust.puff(time - age, sole.x + x - b.vx * age,
          y + 0.04 + (b.nx * x + b.nz * z) * slope - b.vy * age,
          sole.z + z - b.vz * age, vx, vy, vz, size)
      }
    },
  }
}
