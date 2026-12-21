// Positions are integrated by the world, after each step. SI units and radians.
// A positive turn banks to the pilot's right. A positive pitch input flares.
const G = 9.81
const GLIDE = 2.65
const TRIM_SPEED = 44
const LIFT = G / Math.hypot(1, 1 / GLIDE) / TRIM_SPEED ** 2
const DRAG = LIFT / GLIDE
export const MAX_BANK = 1.23
const REV = Math.PI * 2
const limit = (x, min, max) => Math.max(min, Math.min(max, x))
const smooth = (x) => {
  const t = limit(x, 0, 1)
  return t * t * (3 - 2 * t)
}
const lag = (a, b, k, dt) => a + (b - a) * -Math.expm1(-k * dt)

// Critically damped roll response. Retain angular momentum on a reversal,
// even with digital controls. The suspended pilot reacts more slowly.
function bankToward(f, target, dt) {
  // Let an existing bank unwind under the roll, otherwise a trick started
  // in a steep turn will visibly bank the other way for its first frames.
  const omega = f.stunt && !f.opening ? 4.6 : 16 - 8 * f.chute
  const error = f.bank - target
  const v = f.bankRate + omega * error
  const decay = Math.exp(-omega * dt)
  f.bank = target + (error + v * dt) * decay
  f.bankRate = (f.bankRate - omega * v * dt) * decay
}

// Plan only the roll attitude. The normal flight integrator always owns
// position, heading and speed, including at the start and end of a stunt.
function settle(f, target, duration) {
  f.motion = { start: f.roll, rate: f.stuntRate, target, duration, age: 0 }
}

function advanceRoll(f, dt) {
  const m = f.motion
  const u = Math.min(1, (m.age += dt) / m.duration)
  // Cubic Hermite with the incoming angular velocity and a zero exit rate.
  // Keeping an unwrapped angle also lets replays sample through full turns.
  const angle = m.target - m.start
  f.roll = m.start + angle * smooth(u) + m.rate * m.duration * u * (1 - u) ** 2
  f.stuntRate = ((6 * angle * u) / m.duration + m.rate * (1 - 3 * u)) * (1 - u)
  if (f.stunt === 'flip') f.inverted = Math.cos(f.roll) < 0
  if (u >= 1) {
    f.roll = m.target
    f.motion = null
    f.stunt = ''
  }
}

function maneuver(f, dt, stunt, turn, pitch, speed) {
  const x = Math.abs(turn)
  const y = Math.abs(pitch)
  // Hysteresis prevents a vibrating thumb stick from triggering repeated
  // half-turns. Release the chord or cross centre before the next trick.
  const threshold = f.command ? 0.32 : 0.55
  const chord =
    !stunt || f.opening || Math.max(x, y) < threshold
      ? ''
      : x >= y
        ? 'roll'
        : pitch > 0
          ? 'flip'
          : 'tornado'
  // A sprint held through launch still means dive. Start tricks only on a
  // fresh chord with inflated wings. Deployment has priority at all times.
  const fresh = chord && !f.command && !f.stunt && f.spread > 0.95
  if (!chord || fresh) f.command = chord
  else if (chord !== f.command) f.command = 'unarmed'
  const pressure = smooth((speed - 15) / 60)
  if (f.opening && !f.recovering) {
    f.recovering = true
    if (f.stunt || f.inverted) {
      // Anticipate a little rotational momentum before tension from the
      // lines brings the pilot upright. Never reset the angle to zero.
      const target = Math.round((f.roll + 0.16 * f.stuntRate) / REV) * REV
      f.stunt = 'flip'
      settle(f, target, 0.4 + 0.05 * Math.abs(target - f.roll))
    }
  } else if (fresh) {
    f.stunt = chord
    const dir = f.inverted ? -1 : 1
    if (chord === 'roll') {
      settle(f, f.roll + dir * Math.sign(turn) * REV, 1.28 - 0.38 * pressure)
    } else if (chord === 'flip') {
      settle(f, f.roll + dir * Math.PI, 0.88 - 0.25 * pressure)
    } else {
      f.spinDir = Math.abs(f.bank) > 0.12 ? Math.sign(f.bank) : dir
      f.spinStart = f.roll
    }
  }

  if (f.stunt === 'tornado' && !f.motion) {
    const dir = f.spinDir
    if (chord === 'tornado') {
      const prev = f.stuntRate
      f.stuntRate = lag(prev, dir * (10 + 3 * pressure), 7, dt)
      f.roll += (prev + f.stuntRate) * 0.5 * dt
    } else {
      // Finish on the original side. Allow enough arc for the angular
      // velocity to ease out even if released just short of a revolution.
      const rate = Math.abs(f.stuntRate)
      const arc = dir * (f.roll - f.spinStart)
      const turns = Math.ceil((arc + 0.15 * rate) / REV)
      const remaining = turns * REV - arc
      const duration = (1.5 * remaining) / (8 + rate * 0.4)
      settle(f, f.spinStart + dir * turns * REV, duration)
    }
  }
  if (f.motion) advanceRoll(f, dt)
  const spin = f.stunt === 'tornado' ? f.stuntRate / 13 : 0
  f.spiral = lag(f.spiral, spin, 8, dt)
}

export function launch(speed = 8) {
  return {
    speed,
    vy: 3.5,
    yaw: 0,
    pitch: 0,
    bank: 0,
    bankRate: 0,
    roll: 0,
    inverted: false,
    stunt: '',
    stuntRate: 0,
    command: '',
    motion: null,
    spinStart: 0,
    spinDir: 1,
    spiral: 0,
    recovering: false,
    flight: 0,
    spread: 0,
    chute: 0,
    time: 0,
    opening: 0,
    trim: 0,
  }
}

export function stepFlight(f, dt, { turn = 0, pitch = 0, deploy = false, stunt = false } = {}) {
  if (dt <= 0) return f
  f.time += dt
  // The pilot chute, line stretch and inflation are one irreversible sequence.
  if (deploy || f.opening > 0) f.opening += dt
  const canopy = (f.chute = smooth((f.opening - 0.15) / 1.65))
  const prone = smooth((f.time - 0.08) / 0.88)
  const wings = smooth((f.time - 0.35) / 0.95)
  f.flight = prone * (1 - canopy)
  f.spread = wings * (1 - canopy)
  const h = f.speed,
    v = f.vy
  const s = Math.max(0.01, Math.hypot(h, v))
  maneuver(f, dt, stunt, turn, pitch, s)
  const side = f.inverted && !f.opening ? -1 : 1
  const tuck = Math.min(1, Math.abs(f.spiral))
  const pitchCommand = f.command === 'flip' ? 0 : f.command === 'tornado' ? -1 : pitch * side
  const incidence = Math.min(limit(pitchCommand, -1, 1), 1 - 2 * tuck)
  const p = (f.trim = lag(f.trim, incidence, 8 - 2.5 * canopy, dt))
  const steer = !f.command || f.command === 'unarmed' ? side * limit(turn, -1, 1) : 0
  // The pilot can lean during push-off. Only a little lateral force is
  // available from the forearms before the fabric is under pressure.
  const bankLimit = MAX_BANK * f.spread + 0.48 * canopy + 0.19 * (1 - wings)
  bankToward(f, steer * bankLimit, dt)

  const sin = v / s,
    cos = h / s
  const roll = Math.cos(f.bank)
  // During a roll the pressure shifts across the wings. Support falls as
  // the wings go edge-on, then recovers as the pilot trims onto their back.
  const edge = f.stunt ? Math.sin(f.roll) : 0
  const lateral = 0.86 * edge
  const support = Math.sqrt(1 - lateral * lateral)
  const bankSin = Math.sin(f.bank)
  const vertical = roll * support - bankSin * lateral
  const horizontal = bankSin * support + roll * lateral

  // More load in a bank buys turning force at the cost of induced drag.
  // A tucked dive reduces both the projected area and the angle of attack.
  const up = Math.max(0, p)
  const dive = Math.max(0, -p)
  const cl = wings * (1 + 0.95 * up - 0.9 * dive + 1.4 * (1 - roll)) * (1 - 0.45 * tuck)
  const cd = 0.57 - 0.055 * dive + 0.43 * cl * cl + 0.52 * up * up + 0.17 * edge * edge - 0.13 * tuck
  const lift = LIFT * s * s * cl
  const drag = DRAG * s * s * cd
  const ax = -lift * vertical * sin - drag * cos
  const ay = lift * vertical * cos - drag * sin - G
  const sideLift = lift + 0.1 * (1 - wings) * LIFT * s * s
  // Unequal arm-wing tension curves the actual flight path in a spiral.
  const spiralForce = 1.65 * LIFT * s * s * f.spiral
  const turnRate = (sideLift * horizontal + spiralForce) / Math.max(6, h)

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
  f.pitch = lag(f.pitch, f.flight * limit(path + 0.17 + p * 0.2, -1.41, 0.55), 8.5, dt)
  return f
}
