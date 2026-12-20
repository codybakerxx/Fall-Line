// Positions are integrated by the world, after each step. SI units and radians.
// A positive turn banks to the pilot's right. A positive pitch input flares.
const G = 9.81
const GLIDE = 2.65
const TRIM_SPEED = 44
const LIFT = G / Math.hypot(1, 1 / GLIDE) / TRIM_SPEED ** 2
const DRAG = LIFT / GLIDE
const limit = (x, min, max) => Math.max(min, Math.min(max, x))
const smooth = (x) => {
  const t = limit(x, 0, 1)
  return t * t * (3 - 2 * t)
}
const lag = (a, b, k, dt) => a + (b - a) * -Math.expm1(-k * dt)

export function launch(speed = 8) {
  return {
    speed,
    vy: 3.5,
    yaw: 0,
    pitch: 0,
    bank: 0,
    flight: 0,
    spread: 0,
    chute: 0,
    time: 0,
    opening: 0,
    trim: 0,
  }
}

export function stepFlight(f, dt, { turn = 0, pitch = 0, deploy = false } = {}) {
  if (dt <= 0) return f
  f.time += dt
  // The pilot chute, line stretch and inflation are one irreversible sequence.
  if (deploy || f.opening > 0) f.opening += dt
  const canopy = (f.chute = smooth((f.opening - 0.15) / 1.65))
  const prone = smooth((f.time - 0.08) / 0.88)
  const wings = smooth((f.time - 0.35) / 0.95)
  f.flight = prone * (1 - canopy)
  f.spread = wings * (1 - canopy)
  const p = (f.trim = lag(f.trim, limit(pitch, -1, 1), 5.5, dt))
  const steer = limit(turn, -1, 1)
  const bankLimit = wings * 1.1 * (1 - canopy) + 0.48 * canopy
  f.bank = lag(f.bank, steer * bankLimit, 4.5, dt)

  const h = f.speed,
    v = f.vy
  const s = Math.max(0.01, Math.hypot(h, v))
  const sin = v / s,
    cos = h / s
  const roll = Math.cos(f.bank)

  // Lift acts perpendicular to the relative wind. Rolling tips some of it
  // sideways. Adding a little angle of attack helps hold a coordinated turn.
  const up = Math.max(0, p)
  const cl = wings * (1 + 0.84 * p + 0.56 * (1 - roll))
  const cd = 0.57 + 0.43 * cl * cl + 0.52 * up * up
  const lift = LIFT * s * s * cl
  const drag = DRAG * s * s * cd
  const ax = -lift * roll * sin - drag * cos
  const ay = lift * roll * cos - drag * sin - G
  const turnRate = (lift * Math.sin(f.bank)) / Math.max(6, h)

  // A suspended canopy has a separate slow trim. Braking trades excess
  // forward speed for a brief reduction in descent, then the flare runs out.
  const forward = 10 - 4 * up - 6 * Math.min(p, 0)
  const flare = up * limit((h - forward) * 0.95, 0, 4.6)
  const sink = 4 - 0.7 * up - 3.5 * Math.min(p, 0) + 10 * (1 - roll) - flare
  const brakeX = (forward - h) * 1.45,
    brakeY = (-sink - v) * 2.1
  const openingLoad = Math.min(1, 38 / Math.max(1, Math.hypot(brakeX, brakeY)))
  const canopyRate = (G * Math.tan(f.bank)) / Math.max(8, h)
  const blend = smooth(canopy)
  f.speed = Math.max(0, h + ((1 - blend) * ax + blend * brakeX * openingLoad) * dt)
  f.vy = v + ((1 - blend) * ay + blend * brakeY * openingLoad) * dt
  f.yaw += limit((1 - blend) * turnRate + blend * canopyRate, -0.8, 0.8) * dt
  // Body incidence differs from the flight path, particularly in a flare.
  const path = Math.atan2(f.vy, f.speed)
  f.pitch = lag(f.pitch, f.flight * limit(path + 0.17 + p * 0.17, -1.32, 0.55), 7, dt)
  return f
}
