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
// Tilted by hand he lies on his side, close to upright on one wing.
export const TILT = 1.26
// A suspended pilot can shift weight, but the lines limit how far he can lean.
const CANOPY_TILT = 0.45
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

// A tilt is for looks and for tight places: the body lies over to one side and
// the flight path knows nothing of it. He keeps his heading and his glide.
function tiltToward(f, target, dt) {
  const omega = 8.5,
    error = f.tilt - target,
    v = f.tiltRate + omega * error,
    decay = Math.exp(-omega * dt)
  f.tilt = target + (error + v * dt) * decay
  f.tiltRate = (f.tiltRate - omega * v * dt) * decay
  if (!target && Math.abs(f.tilt) < 1e-4 && Math.abs(f.tiltRate) < 1e-3) f.tilt = f.tiltRate = 0
}

// The body can turn over about two axes at once: `roll` along the flight and
// `loop` head over heels. A turn runs at a steady rate for as long as its
// direction is held, then eases out on the next whole turn. The normal flight
// integrator always owns position, heading and speed.
const RATE = { roll: 'spin', loop: 'tumble' }
function settle(f, axis, target, duration, kind = 'flip', dir = 1) {
  f[axis + 'Turn'] = {
    kind,
    dir,
    from: f[axis],
    end: { start: f[axis], rate: f[RATE[axis]], target, duration, age: 0 },
  }
}
function turnOver(f, axis, held, dt) {
  const w = RATE[axis]
  let turn = f[axis + 'Turn']
  if (!turn) return
  const before = f[axis]
  if (!turn.end && held) {
    const rate = f[w]
    f[w] = lag(rate, turn.dir * turn.cruise, f.opening ? 3.8 : 7, dt)
    f[axis] += (rate + f[w]) * 0.5 * dt
  } else {
    if (!turn.end) {
      // Leave enough arc for the turning speed to run out, even if he lets go
      // just short of a whole turn.
      const rate = Math.abs(f[w]),
        arc = turn.dir * (f[axis] - turn.from),
        whole = Math.max(1, Math.ceil((arc + 0.15 * rate) / REV)) * REV
      const end = {
        start: f[axis],
        rate: f[w],
        target: turn.from + turn.dir * whole,
        duration: (whole - arc) / (0.55 * turn.cruise + 0.25 * rate),
        age: 0,
      }
      turn = f[axis + 'Turn'] = { ...turn, end }
    }
    const m = turn.end,
      u = Math.min(1, (m.age += dt) / m.duration),
      angle = m.target - m.start
    // Cubic Hermite with the incoming angular velocity and a zero exit rate.
    // Keeping an unwrapped angle also lets replays sample through full turns.
    f[axis] = m.start + angle * smooth(u) + m.rate * m.duration * u * (1 - u) ** 2
    f[w] = ((6 * angle * u) / m.duration + m.rate * (1 - 3 * u)) * (1 - u)
    if (u >= 1) {
      f[axis] = m.target
      f[w] = 0
      f[axis + 'Turn'] = null
      if (turn.kind === 'flip' && !f.opening) score(f, 1)
    }
  }
  if (turn.kind === 'flip') return
  const count = (a) => Math.floor((turn.dir * (a - turn.from)) / REV + 1e-6)
  if (count(f[axis]) > count(before)) score(f, 1)
}
// Tricks that follow within a breath of one another are one chain.
function score(f, n) {
  f.tricks += n
  f.chain += n
  f.bestChain = Math.max(f.bestChain, f.chain)
  f.rest = 0
}

// The HUD and both control schemes share the same inflation gate.
export function stuntReady(f) {
  return !!f && (f.opening ? f.chute === 1 : f.spread > 0.95)
}

// Eight directions. Under wings only one of them leaves him upside down, and
// that is straight down: every other trick ends the way it began.
function read(turn, pitch, open) {
  const x = Math.abs(turn),
    y = Math.abs(pitch),
    corner = Math.min(x, y) > 0.414 * Math.max(x, y)
  if (open) return corner ? 'cork' : x > y ? 'roll' : pitch > 0 ? 'backflip' : 'frontflip'
  if (x > y && !corner) return 'roll'
  if (pitch < 0) return corner ? 'tornado' : 'frontflip'
  return x < 0.5 * y ? 'flip' : 'backflip'
}

function maneuver(f, dt, stunt, turn, pitch, speed) {
  // Hysteresis prevents a vibrating thumb stick from triggering repeated
  // half-turns.
  const threshold = f.command ? 0.32 : 0.55
  const open = f.chute === 1
  const chord = !stunt || Math.hypot(turn, pitch) < threshold ? '' : read(turn, pitch, open)
  // A sprint held through launch still means dive, and a trick held through
  // the opening does not start another. Both wait for a new direction.
  const way = chord && 1 + ((Math.round((Math.atan2(pitch, turn) / Math.PI) * 4) + 8) % 8)
  if (!chord || way !== f.stale) f.stale = 0
  if (chord && !stuntReady(f)) f.stale = way
  const fresh = chord !== f.command
  f.command = f.stale ? 'unarmed' : chord
  const pressure = smooth((speed - 20) / 70)
  let roll = false,
    loop = false
  if (f.opening && !f.recovering) {
    f.recovering = true
    // Anticipate a little rotational momentum before tension from the
    // lines brings the pilot upright. Never reset an angle to zero.
    for (const axis of ['roll', 'loop'])
      if (f[axis + 'Turn'] || (axis === 'roll' && f.inverted)) {
        const target = Math.round((f[axis] + 0.16 * f[RATE[axis]]) / REV) * REV
        settle(f, axis, target, 0.4 + 0.05 * Math.abs(target - f[axis]))
      }
  } else if (chord && !f.stale) {
    const side = f.inverted && !open ? -1 : 1
    const start = (axis, kind, dir, cruise) => {
      const now = f[axis + 'Turn']
      if (!now) f[axis + 'Turn'] = { kind, dir, cruise, from: f[axis], end: null }
      // The same way again before it has come to rest: carry straight on.
      else if (now.end && now.kind === kind && now.dir === dir && f[RATE[axis]] * dir > 0.35 * cruise)
        f[axis + 'Turn'] = { kind, dir, cruise, from: now.from, end: null }
      const mine = f[axis + 'Turn']
      return mine.kind === kind && mine.dir === dir
    }
    const x = side * Math.sign(turn),
      y = side * Math.sign(pitch)
    const slow = 3.9 + 1.5 * smooth((speed - 9) / 24)
    if (chord === 'roll') roll = start('roll', 'roll', x, open ? slow : 7.2 + 1.9 * pressure)
    else if (chord === 'tornado') roll = start('roll', 'tornado', x, 10 + 3 * pressure)
    else if (chord === 'backflip' || chord === 'frontflip') loop = start('loop', chord, y, open ? slow : 6.3 + 1.5 * pressure)
    else if (chord === 'cork') {
      roll = start('roll', 'roll', x, slow)
      loop = start('loop', y > 0 ? 'backflip' : 'frontflip', y, slow)
    } else if (fresh && !f.rollTurn) settle(f, 'roll', f.roll + (x || side) * Math.PI, 0.88 - 0.25 * pressure, 'flip', x || side)
  }
  turnOver(f, 'roll', roll, dt)
  turnOver(f, 'loop', loop, dt)
  // Which way up he is counts between rolls, not in the middle of one.
  if (f.rollTurn?.kind === 'flip' || !f.rollTurn) f.inverted = Math.cos(f.roll) < 0
  const over = f.loopTurn && f.loopTurn.kind !== 'flip'
  f.stunt = f.rollTurn && over ? 'cork' : over ? f.loopTurn.kind : (f.rollTurn?.kind ?? (f.loopTurn ? 'flip' : ''))
  f.stuntRate = Math.abs(f.spin) >= Math.abs(f.tumble) ? f.spin : f.tumble
  f.curl = lag(f.curl, over && !f.opening ? 1 : 0, over ? 9 : 6, dt)
  f.rest += dt
  if (f.stunt) f.rest = 0
  if (f.rest > 0.8) f.chain = 0
  const spin = f.rollTurn?.kind === 'tornado' ? f.spin / 13 : 0
  f.spiral = lag(f.spiral, spin, 8, dt)
}
// Carry a turn that began on foot into the flight, and finish it there.
export function carry(f, axis, angle, rate, target, time) {
  if (axis === 'roll') f.spin = rate
  else f.tumble = rate
  f[axis] = angle
  const dir = Math.sign(target) || 1
  settle(f, axis, target, Math.max(0.12, time), axis === 'roll' ? 'roll' : dir > 0 ? 'backflip' : 'frontflip', dir)
  f[axis + 'Turn'].from = 0
  f.stunt = f[axis + 'Turn'].kind
}
// How many times round he is, counting the turn he is in now.
export function turnsSoFar(f) {
  const n = (axis) => {
    const t = f[axis + 'Turn']
    return t && t.kind !== 'flip' ? Math.floor((t.dir * (f[axis] - t.from)) / REV + 1e-6) + 1 : 0
  }
  return Math.max(n('roll'), n('loop'))
}

export function launch(speed = 8) {
  return {
    speed,
    vy: 3.5,
    yaw: 0,
    pitch: 0,
    bank: 0,
    bankRate: 0,
    tilt: 0,
    tiltRate: 0,
    openingTilt: 0,
    roll: 0,
    loop: 0,
    tuck: 0,
    inverted: false,
    stunt: '',
    stuntRate: 0,
    spin: 0,
    tumble: 0,
    rollTurn: null,
    loopTurn: null,
    command: '',
    stale: 0,
    curl: 0,
    spring: 0,
    spiral: 0,
    tricks: 0,
    chain: 0,
    bestChain: 0,
    rest: 0,
    recovering: false,
    flight: 0,
    spread: 0,
    chute: 0,
    time: 0,
    opening: 0,
    trim: 0,
  }
}

export function stepFlight(f, dt, { turn = 0, pitch = 0, deploy = false, stunt = false, tilt = 0 } = {}) {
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
  // The lines pull him upright on deployment. Don't carry a held wingsuit
  // button through the opening, even when using a physical key or trigger.
  if (f.opening && canopy < 1) f.openingTilt = Math.abs(tilt) > 0.06 ? Math.sign(tilt) : 0
  else if (tilt * f.openingTilt <= 0.06) f.openingTilt = 0
  const lean = f.opening ? (canopy === 1 && !f.openingTilt ? CANOPY_TILT : 0) : TILT * f.spread
  tiltToward(f, f.stunt ? 0 : limit(tilt, -1, 1) * lean, dt)

  // Fabric inflation and the pilot pulling the limbs in are separate motions.
  // Use this same closure for silhouette, pressure and the drag polar.
  const up = Math.max(0, p)
  const dive = Math.max(0, -p)
  f.tuck = lag(f.tuck, dive * f.spread, dive > f.tuck ? 8 : 14, dt)
  const gamma = Math.atan2(v, h)
  const edge = f.stunt ? Math.sin(f.roll) : 0
  // Head over heels the wings let go of the air for half of every turn.
  const over = f.loopTurn ? 0.5 - 0.5 * Math.cos(f.loop) : 0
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
    0.18 * edge * edge -
    0.24 * over
  const authority = wings * smooth((s - 6) / 25)
  const normal = limit(
    (G * h) / s + (target - gamma) * s * (2.1 + up),
    -24 * authority * f.tuck,
    wings *
      Math.min(0.00524 * s * s * (1 + 2.95 * up), 42 + 44 * up) *
      (1 - 0.82 * f.tuck) *
      (1 - 0.17 * load) *
      (1 - 0.44 * edge * edge) *
      (1 - 0.3 * over),
  )
  const drag =
    DRAG * s * s * (1 - 0.59 * f.tuck + 0.95 * load + 0.75 * up * up + 0.18 * edge * edge + 0.22 * over) +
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
  const tilt = f.tilt || 0
  // On his side already, a turn adds little to it, or he would end up on his back.
  return f.bank * (1 - 0.32 * f.chute) * (1 - (0.72 * Math.abs(tilt)) / TILT) + f.roll + tilt
}
