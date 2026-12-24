// Positions are integrated by the world, after each step. SI units and radians.
// A positive turn banks to the pilot's right. A positive pitch input flares.
const G = 9.81
const GLIDE = 2.65
const TRIM_SPEED = 60
const GLIDE_ANGLE = Math.atan(1 / GLIDE)
const DRAG = (G * Math.sin(GLIDE_ANGLE)) / TRIM_SPEED ** 2
const CANOPY_SPEED = 14
const SINK = 5.6
const CANOPY_TRIM = Math.hypot(CANOPY_SPEED, SINK)
const CANOPY_DRAG = (G * SINK) / CANOPY_TRIM ** 3
export const MAX_BANK = 1.23
const REV = Math.PI * 2
const limit = (x, min, max) => Math.max(min, Math.min(max, x))
const smooth = (x) => {
  const t = limit(x, 0, 1)
  return t * t * (3 - 2 * t)
}
// Fine control near the centre of the stick, everything still there at the rim.
// The first few percent do nothing, so pushing forward does not veer off.
const finesse = (x, soft) => {
  const a = limit((Math.abs(x) - 0.06) / 0.94, 0, 1)
  return Math.sign(x) * a * (1 - soft + soft * a * a)
}
const lag = (a, b, k, dt) => a + (b - a) * -Math.expm1(-k * dt)

// Critically damped roll response. Retain angular momentum on a reversal,
// even with digital controls. A wing with air over it answers sooner: about a
// second to full bank at a slow glide, two thirds of that in a fast dive.
function bankToward(f, target, speed, dt) {
  // Let an existing bank unwind under the roll, otherwise a trick started
  // in a steep turn will visibly bank the other way for its first frames.
  const wing = 3.9 + 1.9 * smooth((speed - 30) / 60)
  const omega = f.stunt && !f.opening ? 4.6 : wing + (6 - wing) * f.chute
  const error = f.bank - target
  const v = f.bankRate + omega * error
  const decay = Math.exp(-omega * dt)
  f.bank = target + (error + v * dt) * decay
  f.bankRate = (f.bankRate - omega * v * dt) * decay
}

// Plan the roll or somersault attitude. The normal flight integrator always owns
// position, heading and speed, including at the start and end of a stunt.
function settle(f, target, duration, axis = 'roll') {
  f.motion = { axis, start: f[axis], rate: f.stuntRate, target, duration, age: 0 }
}

function advanceOrientation(f, dt) {
  const m = f.motion
  const u = Math.min(1, (m.age += dt) / m.duration)
  // Cubic Hermite with the incoming angular velocity and a zero exit rate.
  // Keeping an unwrapped angle also lets replays sample through full turns.
  const angle = m.target - m.start
  f[m.axis] = m.start + angle * smooth(u) + m.rate * m.duration * u * (1 - u) ** 2
  f.stuntRate = ((6 * angle * u) / m.duration + m.rate * (1 - 3 * u)) * (1 - u)
  if (f.stunt === 'flip') f.inverted = Math.cos(f.roll) < 0
  if (u >= 1) {
    f[m.axis] = m.target
    f.motion = null
    f.stunt = ''
  }
}

// The HUD and both control schemes share the same inflation gate.
export function stuntReady(f) {
  return !!f && (f.opening ? f.chute === 1 : f.spread > 0.95)
}

function maneuver(f, dt, stunt, turn, pitch, speed) {
  const x = Math.abs(turn)
  const y = Math.abs(pitch)
  // Hysteresis prevents a vibrating thumb stick from triggering repeated
  // half-turns. Release the chord or cross centre before the next trick.
  const threshold = f.command ? 0.32 : 0.55
  const open = f.chute === 1
  const chord =
    !stunt || Math.max(x, y) < threshold
      ? ''
      : x >= y
        ? 'roll'
        : open
          ? pitch > 0
            ? 'backflip'
            : 'frontflip'
          : pitch > 0
            ? 'flip'
            : 'tornado'
  // A sprint held through launch still means dive. Start tricks only on a
  // fresh chord with inflated wings. Deployment has priority at all times.
  const fresh = chord && !f.command && !f.stunt && stuntReady(f)
  if (f.opening && !open && chord) f.command = 'unarmed'
  else if (!chord || fresh) f.command = chord
  else if (chord !== f.command) f.command = 'unarmed'
  const pressure = smooth((speed - 20) / 70)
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
    if (open) {
      const sideways = chord === 'roll'
      const axis = sideways ? 'roll' : 'loop'
      const sign = Math.sign(sideways ? turn : pitch)
      settle(f, f[axis] + sign * REV, 2.15 - 0.65 * smooth((speed - 9) / 24), axis)
    } else if (chord === 'roll') {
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
  if (f.motion) advanceOrientation(f, dt)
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
    loop: 0,
    tuck: 0,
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

  const spin = Math.min(1, Math.abs(f.spiral))
  const pitchCommand =
    f.command && f.command !== 'unarmed' ? (f.command === 'tornado' ? -1 : 0) : pitch * side
  const incidence = Math.min(limit(pitchCommand, -1, 1), 1 - 2 * spin)
  const p = (f.trim = lag(f.trim, incidence, 9 - 2 * canopy, dt))
  const steer =
    !f.command || f.command === 'unarmed' ? side * finesse(turn, 0.5 - 0.12 * canopy) : 0
  const bankLimit = MAX_BANK * f.spread + 0.96 * canopy + 0.19 * (1 - wings)
  bankToward(f, steer * bankLimit, s, dt)

  // Fabric inflation and the pilot pulling the limbs in are separate motions.
  // Use this same closure for silhouette, pressure and the drag polar.
  const up = Math.max(0, p)
  const dive = Math.max(0, -p)
  f.tuck = lag(f.tuck, dive * f.spread, dive > f.tuck ? 8 : 14, dt)
  const gamma = Math.atan2(v, h)
  const edge = f.stunt ? Math.sin(f.roll) : 0
  const bank = Math.sin(f.bank)
  const load = bank * bank
  const speedReserve = smooth((s - 26) / 32)
  // A target flight path requests normal acceleration, never a velocity.
  // Below flying speed the available lift falls off quadratically and the
  // nose drops even if the pilot keeps pulling back.
  const cruise = -GLIDE_ANGLE - 0.15 * load * (1 - 0.75 * up)
  const target =
    cruise -
    (1.25 + cruise) * f.tuck +
    up * (0.99 * speedReserve - 0.13 * (1 - speedReserve)) -
    0.18 * edge * edge
  const authority = wings * smooth((s - 6) / 25)
  const normal = limit(
    (G * h) / s + (target - gamma) * s * (2.1 + up),
    -24 * authority * f.tuck,
    wings *
      Math.min(0.00524 * s * s * (1 + 2.95 * up), 42 + 44 * up) *
      (1 - 0.82 * f.tuck) *
      (1 - 0.17 * load) *
      (1 - 0.44 * edge * edge),
  )
  const drag =
    DRAG * s * s * (1 - 0.59 * f.tuck + 0.95 * load + 0.75 * up * up + 0.18 * edge * edge) +
    0.025 * Math.max(0, normal - 10)
  // The faster he goes, the wider the turn. Slow down to turn tightly.
  const grip = Math.min(1.25, (60 / s) ** 1.2)
  const yawRate =
    (0.035 + 0.965 * authority) *
    ((bank * (0.66 - 0.1 * f.tuck) + 0.43 * edge) * grip + 0.98 * f.spiral)

  // Short lines, fast trim and a diving turn. Held forward the wing tips over
  // until it is nearly flying at the ground. Pulling back turns that speed into
  // a swoop along the slope or a climb. Overspeed drag on opening fades as the wing slows.
  const acro = (1 - Math.cos(f.loop) * Math.cos(f.roll)) * canopy * 0.5
  // From an ordinary glide a flare levels off and floats. Only the speed of a
  // dive is enough to climb on.
  const surplus = smooth((s - 8.5) / 13)
  const canopyTarget =
    -Math.atan(SINK / CANOPY_SPEED) -
    0.9 * dive -
    0.18 * load +
    up * (1.12 * surplus + 0.08) -
    0.56 * acro
  const canopyNormal = limit(
    (G * h) / s + (canopyTarget - gamma) * s * 3.8,
    -19,
    Math.min(55, 0.38 * s * s * (1 + up)),
  )
  const reef =
    (1 - smooth((f.opening - 2.4) / 1.4)) * Math.max(0, s - CANOPY_TRIM) * 2.5 * (1 - up) * (1 - dive)
  const canopyDrag = Math.min(
    52,
    reef +
      CANOPY_DRAG *
        s *
        s *
        (1 - 0.72 * dive + up * (1.9 - 2.72 * surplus) + 0.47 * load + 0.42 * acro),
  )
  const canopyYaw =
    (1.36 * bank + 0.66 * edge) * smooth((s - 3) / 9) * Math.min(1, 17 / s) ** 0.45

  // Resolve the force perpendicular to the air velocity, then solve the
  // work balance for the next step's vertical displacement. Gravity is the
  // only source of speed. Neither banking nor cycling the brakes adds energy.
  const blend = smooth(canopy)
  const lift = normal + (canopyNormal - normal) * blend
  const path = limit(gamma + ((lift - (G * h) / s) * dt) / s, -1.54, 1.32)
  const loss = (drag + (canopyDrag - drag) * blend) * dt
  const a = G * Math.sin(path) * dt
  const next = Math.hypot(Math.max(0, s - loss), a) - a
  f.speed = next * Math.cos(path)
  f.vy = next * Math.sin(path)
  f.yaw += (yawRate + (canopyYaw - yawRate) * blend) * dt
  f.pitch = lag(
    f.pitch,
    f.flight * limit(path + 0.15 + p * 0.18, -1.41, 0.9) + canopy * limit(0.12 * p + 0.72 * (path + 0.38) - 0.08 * load, -0.86, 0.62),
    8.5,
    dt,
  )
  return f
}

// Both the live rig and its recording use unwrapped stunt angles.
export function bodyPitch(f) {
  return f.pitch + f.loop
}
export function bodyRoll(f) {
  return f.bank * (1 - 0.32 * f.chute) + f.roll
}
