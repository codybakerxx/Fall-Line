import { carveEdge, carveInput } from './autocarve.js'
import { ridePipe } from './superpipe.js'
import { sweepBlocked } from './sweep.js'
import { StickCircle } from './revert.js'
import { clamp, mix, smooth } from './world.js'
export { snowOf } from './groom.js'

// Snowboarding and skiing. The stick leans him, the jump button bends his
// knees, and what comes of it is up to speed, timing and the shape of the snow.
// Everything here is in metres and seconds, and none of it draws anything.
const { abs, atan2, cos, exp, hypot, max, min, sign, sin, sqrt, PI } = Math
const TAU = PI * 2,
  G = 9.81
const wrap = (a) => a - TAU * Math.round(a / TAU)
// The angle between two lines, when it does not matter which end is which.
const across = (a) => a - PI * Math.round(a / PI)

export const fresh = (yaw = 0, gear = 'board') => ({
  // On a board, or on two skis.
  gear,
  vx: 0, vy: 0, vz: 0,
  // How far he leans (-1 left to 1 right), how low he crouches, how much of a
  // jump is wound up in his legs and in his shoulders.
  edge: 0, pressure: 0, crouch: 0, load: 0, wind: 0, tuck: 0, brake: 0,
  // Inclination: how far he has to lie over so that the snow holds him, which
  // side his last turn went to, and how fast the way he goes is turning.
  lean: 0, last: -1, bend: 0,
  // Straightening his legs for a jump, and pushing himself along with a foot or his poles.
  switch: false, launch: null, reach: 0, stroke: null, foot: 1, plant: null,
  // The board against the way it moves, how hard it scrapes, how deep it is in.
  slip: 0, scrape: 0, deep: 0, sink: 0,
  // Remember a held carve or tuck separately from new air input.
  stale: null, edgeTime: 0, pitchTime: 0, revert: null, airTurn: null, circle: new StickCircle(), revertRequest: 0,
  // Travel the camera follows, turning rate, and the ground under the board.
  way: yaw, base: yaw, rate: 0, nx: 0, ny: 1, nz: 0,
  autoCarve: null,
  hitSolid: false,
  pipeAssist: false, pipeTarget: 0, pipeBlend: 0, pipeSide: 0,
  // In the air: time, turned so far, somersault so far, their speeds.
  air: 0, whole: 0, spin: 0, flip: 0, spinning: 0, flipping: 0, grab: '', compact: 0, hand: 0, folded: 0, held: 0, grabs: [], tweak: 0, tall: 0, from: 0,
  spinEase: 0.94, flipPeriod: 0, flipGoal: null, impulse: 0, cork: 0, corkPeak: 0, axisTilt: 0,
  spinTilt: 0, flipTilt: 0, wantSpinTilt: 0, wantFlipTilt: 0,
  // On a bar: which one, how far along, angle of the board to it.
  rail: null, railArc: null, rotating: false, s: 0, turn: 0, aim: 0, slid: 0, missed: 0, press: 0, grind: '',
  // Knees giving after a landing, a wobble after a bad one.
  squash: 0, wobble: 0, time: 0, stood: 0,
  // What the last trick was made of, until main.js has read it.
  parts: [], done: null,
})

// One call per 120 Hz physics step. The landing counts as the first
// sample, so 48 more quiet steps give the rider 0.4 s to link a trick.
// A catch-up frame can contain both the landing and the next takeoff.
export function stepCombo(combo, b) {
  if (b?.air || b?.rail) combo.quiet = 0
  else if (++combo.quiet > 48)
    return Math.round((combo.points * (1 + 0.25 * (combo.names.length - 1))) / 10) * 10
  return null
}

const SPIN = 7.6,
  WINDUP = 1.1 // seconds to full charge for a held snow jump
// Metres a second upwards. A tap is a hop of forty centimetres. All the way
// down and up again is a man's height and a half.
export const pop = (load) => 2.35 + 5.0 * load ** 1.12

// How the two ride. Two edges hold better than one, and skis are quicker across.
const RIDE = {
  board: { hold: 1.5, roll: 9.5, quick: 4.5, top: 5.6, shove: 5.2, stride: 0.86 },
  ski: { hold: 1.68, roll: 13, quick: 4.0, top: 7.4, shove: 6.4, stride: 0.74 },
}
// Angular speed in radians per second. A nudge trims the turn. Full stick
// winds it up, and pushing against the turn opens the shoulders to slow it.
// When he lets go, pick a reachable landing once, looking ahead by some of his
// momentum. The cubic through today's angle and speed and a square, still
// landing gives the acceleration, limited by how hard he can check a turn.
function spinRate(b, stick, zero, time, dt) {
  const v = b.spinning
  if (stick) {
    // A definite sideways press asks for at least one half turn. Allow
    // tiny corrections and opposite pressure to trim or cancel it.
    // The edge of the press carries the request, even if it lasts only
    // one frame. A second press in the opposite direction checks the turn.
    if (stick * b.intent < 0 && abs(stick) > 0.18) b.intent = 0
    else if (!b.intent && abs(stick) > (time < 0.75 ? 0.32 : 0.16) && abs(b.spin) < 1.55 && time >= 0.36) {
      b.intent = sign(stick)
      // A late first turn on a long jump has only a hop's worth of
      // airtime. Keep its limits steady once the rider commits.
      b.shortTurn = time < 0.66
    }
    // While the rider is steering, even the last few frames are theirs.
    // Estimate a landing angle only once the stick is released.
    b.spot = null
    b.spinEase = mix(1.65, 0.94, smooth(0.12, 0.47, abs(stick)))
    const torque = stick * v < 0 ? 21 : mix(32, 13, smooth(0.52, 1.15, time + b.air))
    const top = SPIN * (b.analog ? mix(0.9, 1.04, b.impulse) : 1)
    // Spread a committed half turn across a long, slow cork. Otherwise a
    // light diagonal saves most of the twist for the last half second.
    const remaining = b.flipPeriod && stick * b.intent > 0 ? max(0, PI - abs(b.spin)) : 0
    const pace = remaining * smooth(0.05, 0.38, b.air) / max(0.42, time - 0.2)
    const speed = sign(stick) * max(abs(stick) * top, pace)
    return v + clamp((speed - v) * (1 - exp(-dt * 10)), -torque * dt, torque * dt)
  }
  const turned = b.spin
  if (b.spot == null) {
    // Commit to the same half-turn on release, whether the rider grabs
    // now, later, or never. A new steering input always overrides it.
    const coast = turned + v * min(0.36, 0.55 * time)
    b.spot = zero + PI * Math.round((coast - zero) / PI)
    if (b.intent && abs(b.spot) < 1.2 && abs(turned) < 1.6 && time >= 0.17)
      b.spot += b.intent * PI
  }
  // Finish a spin on long jumps without hanging halfway around. Check
  // momentum early enough to avoid unwinding at the end of a grab.
  const toGo = b.spot - turned,
    budget = min(b.spinEase, v * toGo > 0.001 ? 2.72 * toGo / v : b.spinEase),
    t = max(0.11, min(time, budget)),
    accel = (6 * (b.spot - turned) / t - 4 * v) / t
  const hop = b.air + time < 0.75 || (b.intent && b.shortTurn)
  const limit = hop ? 56 : 28, maxRate = hop ? 10.5 : 9
  return clamp(v + dt * clamp(accel, -limit, limit), -maxRate, maxRate)
}

// Allow about 20° of thumb drift either side of straight down. Fade the
// sideways component back in by 25° for a deliberate twisting backflip.
// Filter the wind-up as well as the air input: a single sideways sample
// at release can already have reserved a half turn before the first air tick.
function flipSteer(x, y) {
  return y < 0 ? x * smooth(-0.37 * y, -0.46 * y, abs(x)) : x
}

// Stick direction chooses the axis in the plane across the takeoff.
// A spin can dip one shoulder towards the snow, a full flip can twist
// towards the same shoulder. The axis keeps moving with the stick, with
// a limit on how fast a rider can redirect momentum through their hips.
function invert(b, x, y, left, dt, strength, share) {
  const pitch = abs(y) > max(0.14, 0.94 * abs(x)) ? -y : 0
  const driving = pitch && strength >= 0.21
  if (driving) {
    const period = TAU * (1 + 0.48 * share) * mix(1.08, 0.96, b.impulse) * (1 + 0.1 * abs(x)) / mix(1.72, 5.75, strength ** 1.25)
    if (!b.flipPeriod) {
      // A quick flick can still initiate a full somersault on a big
      // enough jump. On a hop, let the rider try it at their own risk.
      b.flipIntent = left >= max(0.91, 0.61 * period) ? sign(pitch) : 0
      // Even at full deflection a 20° flick is only ~0.28 across after
      // the dead zone. Preserve the turn if the thumb lifts immediately.
      if (abs(x) > 0.17 * strength && !b.intent && abs(b.spin) < 1.55) b.intent = sign(x)
    }
    if (pitch * b.flipIntent < 0) b.flipIntent = 0
    b.flipPeriod = period
    b.flipGoal = null
  }

  if (strength >= 0.18) {
    b.axisTilt = atan2(abs(y), abs(x))
    if (b.flipPeriod) {
      b.wantSpinTilt = 0
      if (driving) b.wantFlipTilt = sign(y) * atan2(x, abs(y))
    } else if (abs(x) > 0.11) {
      b.wantSpinTilt = sign(x) * clamp(atan2(y, abs(x)), -0.88, 0.88)
    }
  }
  const steer = (to, from) => from + dt * clamp((to - from) * 11, -4.2, 4.2)
  b.spinTilt = steer(b.wantSpinTilt, b.spinTilt)
  b.flipTilt = steer(b.wantFlipTilt, b.flipTilt)
  const tilt = b.flipPeriod ? b.flipTilt : b.spinTilt
  b.cork = sign(tilt) * smooth(0.12, 0.72, abs(tilt))
  b.corkPeak = max(b.corkPeak, abs(b.cork))

  if (!b.flipPeriod) {
    // Below the flip threshold the stick tweaks the board.
    if (abs(b.flip) > 0.45) return b.flipping * exp(-dt)
    const tweak = pitch * 0.32 * smooth(0.07, 0.4, left)
    return b.flipping + (14 * (tweak - b.flip) - 2 * b.flipping) * 14 * dt
  }
  // A held pitch controls angular speed through every revolution.
  // Counter-pressure costs time to check the previous rotation.
  if (driving) {
    const rate = sign(pitch) * TAU / b.flipPeriod * (1 + 0.09 * b.folded)
    const torque = pitch * b.flipping < 0 ? 21 : 36
    return b.flipping + clamp((rate - b.flipping) * (1 - exp(-dt * 10)), -torque * dt, torque * dt)
  }
  // On release, spot the nearest upright position allowing for momentum.
  // Choose once, then limit both torque and speed. Letting go too late
  // can still leave the board upside down at contact.
  if (b.flipGoal == null) {
    const coast = b.flip + b.flipping * min(0.4, left * 0.62)
    b.flipGoal = TAU * (Math.round(coast / TAU) || b.flipIntent)
    b.flipIntent = 0
    // Allow time to open out, especially after overshooting upright.
    const delta = b.flipGoal - b.flip
    const settle = delta * b.flipping < 0 ? 0.65 : 0.36
    b.flipEnd = b.air + max(settle, b.flipPeriod * min(1, abs(delta) / TAU + 0.14))
  }
  const t = max(0.09, min(b.flipEnd - b.air, left - 0.03))
  const accel = (6 * (b.flipGoal - b.flip) / t - 4 * b.flipping) / t
  return clamp(b.flipping + dt * clamp(accel, -49, 49), -11.1, 11.1)
}

// What he takes hold of, by where the stick points while the grab button is
// down: nothing, up, up and right, right, and so on round. The last one is with
// the jump button as well.
export const GRABS = {
  board: ['Indy', 'Nose grab', 'Japan', 'Melon', 'Crail', 'Tail grab', 'Stalefish', 'Mute', 'Method', 'Rocket air'],
  ski: ['Safety', 'Nose grab', 'Blunt', 'Melon', 'Stale', 'Tail grab', 'Japan', 'Mute', 'Critical', 'Truck driver'],
}
export const grabAt = (gear, x, y, both) => GRABS[gear][both ? 9 : hypot(x, y) < 0.4 ? 0 : 1 + ((Math.round(atan2(x, y) / (PI / 4)) + 8) % 8)]

// Radians per second on steel. A traced arc has a little room to catch up
// with the thumb, but cannot skip straight to a new stance.
const RAIL_HOLD = 4, RAIL_LIMIT = 5

// Follow the change of stick angle, clockwise positive. The first sample
// can be anywhere on the rim. Keep the target through a lift, even when
// the entire touch path arrives between physics steps.
export function railSweep(b, x, y) {
  const arc = b.railArc
  const radius = hypot(x, y)
  // A digital diagonal is a slide plus a nose/tail press.
  if (b.load || radius < (arc ? 0.28 : 0.4) || radius > 1.2) {
    b.railArc = null
    return
  }
  const angle = atan2(x, y)
  const delta = arc ? wrap(angle - arc.angle) : 0
  // Crossing straight through the centre between samples starts a new
  // gesture. Never infer a half turn from two opposing points.
  if (!arc || abs(delta) > 2.3) {
    b.railArc = { angle, start: b.aim, sweep: 0, last: b.time, began: b.time, active: false }
    return
  }
  if (abs(delta) < 0.02) return
  if (!arc.active && b.time - arc.last > 0.4) {
    arc.start = b.aim
    arc.sweep = 0
  }
  arc.angle = angle
  arc.sweep += delta
  arc.last = b.time
  if (!arc.active && abs(arc.sweep) < 0.24) return
  arc.active = b.rotating = true
  b.aim = arc.start + arc.sweep
  b.swap = b.holdTurn = b.tapTime = 0
}

// `ground(x, z)` is the snow without its ripples, `powder(x, z)` how loose it
// is, 0 to 1. `park` may be null.
export class Ride {
  constructor({ ground, powder, park, blocked, ceiling = ground?.ceiling }) {
    Object.assign(this, { ground, powder, park, blocked, ceiling })
    // Scratch records never join the persistent rider or replay state.
    this.nextNormal = {}
    this.railProbe = {}
    this.along = {}
    this.barPoint = {}
    this.nose = {}
    this.tail = {}
    this.bodyHits = (x, y, z) => this.blocked(x, y + 0.75, z) || this.blocked(x, y + 1.4, z)
    if (blocked?.sweep) this.bodyHits.sweep = (x, y, z, x1, y1, z1) => {
      const chest = blocked.sweep(x, y + 0.75, z, x1, y1 + 0.75, z1)
      const head = blocked.sweep(x, y + 1.4, z, x1, y1 + 1.4, z1)
      return chest === null ? head : head === null ? chest : Math.min(chest, head)
    }
    this.highSnow = (x, y, z) => this.ground(x, z) > y
    // He cannot fall, if that is what somebody wants. And how the snow is today.
    this.safe = false
    this.glide = this.grip = 1
  }
  // A revert is a grounded pivot around the moving feet. The body turns
  // through 180 while the velocity keeps travelling down the fall line.
  // Only the residual edge grip and skid drag can steer or slow that path.
  sweep(r, x, y, jump, shared) {
    const { b } = r
    const request = b.revertRequest
    b.revertRequest = 0
    if (b.airTurn || b.rail || b.launch || b.revert || (b.air ? shared : jump || hypot(b.vx, b.vz) < 2)) {
      b.circle.reset()
      return
    }
    const dir = request || b.circle.sample(x, y, b.time)
    if (!dir) return
    const travel = atan2(b.vx, -b.vz)
    if (b.air) {
      b.circle.reset()
      const left = b.left ?? this.left(r)
      // Leave room to rotate. A last-frame swipe cannot pivot the board
      // instantly and must never carry over into a ground revert.
      if (left < 0.17) return
      const zero = across(travel - b.base)
      // Start from the last completed half turn, with a small tolerance
      // for a previous 180 that has only just settled into switch.
      const half = Math.trunc((b.spin - zero + 0.06 * sign(b.spin - zero)) / PI)
      b.airTurn = {
        start: b.air, duration: min(0.58, left - 0.025), goal: zero + (half + dir) * PI,
        spin: b.spin, flip: b.flip, spinning: b.spinning, flipping: b.flipping,
      }
      b.tapTime = b.pitchUntil = b.intent = b.flipIntent = 0
      b.wantFlipTilt = b.wantSpinTilt = 0
      b.flipGoal = Math.round(b.flip / TAU) * TAU
      if (!b.flipGoal) b.corkPeak = 0
      return
    }
    const slip = across(r.yaw - travel)
    b.revert = { t: 0, dir, slip, travel, duration: mix(0.62, 0.48, smooth(3, 17, hypot(b.vx, b.vz))) }
    b.circle.reset()
    b.stroke = b.plant = null
    b.rate = 0
  }
  // One push: the back foot beside the board, or both poles and a ski.
  push(b) {
    if (b.air || b.rail || b.launch || b.revert) return false
    if (b.stroke) {
      // Tapped again before this one is over: the next follows at once.
      if (b.stroke.t > 0.3) b.stroke.more = true
      return false
    }
    b.stroke = { t: 0, side: (b.foot = -b.foot), more: false }
    return true
  }
  normal(b, x, z, e = 0.55) {
    const { ground: h } = this,
      nx = (h(x - e, z) - h(x + e, z)) / (2 * e),
      nz = (h(x, z - e) - h(x, z + e)) / (2 * e),
      l = hypot(nx, 1, nz)
    b.nx = nx / l
    b.ny = 1 / l
    b.nz = nz / l
  }
  // A steep bank can be ridden along its tangent. A wall in front of the
  // nose cannot. Test before the averaged snow normal turns forward speed
  // into uphill speed and before the binding height snaps up to the crest.
  face(r, dt) {
    const { b, x, y, z } = r
    const speed = sqrt(b.vx * b.vx + b.vz * b.vz)
    if (speed < 0.01) return false
    const tip = b.gear === 'ski' ? 0.9 : 0.79
    const reach = tip + speed * dt
    const t = reach / speed
    const rise = this.ground(x + b.vx * t, z + b.vz * t) - y
    // Smooth takeoffs and open banks stay rideable. The pipe has its own
    // solver for following the tangent through the near-vertical section.
    return rise > 1.45 * reach && rise > b.vy * t + 0.35
  }
  // Check the intervening snow too. On fast traverses a narrow ridge
  // can lie between the old and new bindings, behind the leading tip.
  crossesFace(r, x, y, z, g) {
    const limit = max(r.y, y) + 0.35
    if (g > limit) return true
    return (x - r.x) ** 2 + (z - r.z) ** 2 > 0.12 ** 2 &&
      sweepBlocked(this.highSnow, r.x, limit, r.z, x, limit, z) !== null
  }
  // Sweep the torso and helmet, including vertical travel during the tick.
  // A hard hit leaves the boot centre on the clear side for the ragdoll.
  obstruction(r, x, y, z) {
    return sweepBlocked(this.bodyHits, r.x, r.y, r.z, x, y, z) !== null
  }
  // `r` has x, y, z (the snow under his boots), yaw and b. Returns what became
  // of it: '', 'air', 'land', 'rail', 'off', or a reason he fell.
  step(r, dt, { x = 0, y = 0, jump = false, grab = false, reach = null, grind = r.b.grindInput } = {}) {
    const b = r.b
    b.time += dt
    if (b.autoCarve) carveInput(b, y, jump)
    this.sweep(r, x, y, jump, grab && !reach)
    // Soften steering only while actively tracing the second half of
    // the circle. A partial sweep followed by a brake must bite at once.
    if (b.revert || (abs(b.circle.sweep) > PI && b.time - b.circle.last < 0.042)) {
      x = y = 0
      if (b.revert) {
        b.load = b.wind = 0
        jump = false
      }
    }
    b.squash *= exp(-dt * 5.5)
    b.wobble *= exp(-dt * 1.7)
    b.missed = max(0, b.missed - dt)
    // Jump plus Grab uses both hands. Keep that chord from loading a
    // second jump on landing, even if Grab is the first button released.
    if (!jump) b.twoHands = false
    // Preserve a charge carried across a lip until the late-pop window
    // closes. Pressing Grab a fraction early must not cancel that jump.
    else if (b.air && grab && (b.popped || b.air >= 0.17 || !b.load)) b.twoHands = true
    if (b.twoHands) b.load = b.wind = 0
    if (!b.air && !b.rail) {
      // Distinguish the last instant of a pop from a held carve over a
      // natural bump. An input sampled on the lip is still a new press.
      if (abs(x) < 0.2 || x * b.edgeTime < 0) b.edgeTime = 0
      if (abs(x) >= 0.2) b.edgeTime += sign(x) * dt
      if (abs(y) < 0.17 || y * b.pitchTime < 0) b.pitchTime = 0
      if (abs(y) >= 0.17) b.pitchTime += sign(y) * dt
    }
    // The first sampled button-down is a hop even on a fast display.
    const was = !jump && b.load ? max(0.035, b.load) : b.load
    const twist = b.rail ? x : flipSteer(x, y)
    if (jump && !b.twoHands && (!b.air || (!b.popped && b.air < 0.17))) {
      b.load = min(1, b.load + dt / WINDUP)
      b.wind += ((grab && !reach ? 0 : twist) - b.wind) * (1 - exp(-dt * 7))
    }
    // A sustained stop between rails must actually let him brake instead
    // of snapping him onto the next feature. Allow presses once on steel.
    if (b.rail || y > -0.5) b.brakingIn = false
    else if (!b.air && b.brake > 0.55) b.brakingIn = true
    let out
    // A short lateral press during leg extension also counts, even if
    // the player centres the stick before the boots leave the snow.
    const launchTurn = (b.launch || (!jump && was > 0.02)) && abs(twist) > 0.34 && (!grab || reach)
    if (b.rail) out = this.slide(r, dt, x, y, jump, was, grind)
    else if (b.air > 0) {
      // Let go a moment after the lip, and it still counts.
      if (!jump && was > 0.02 && !b.popped && b.air < 0.17) {
        // A late pop in the pipe still needs room to land on the wall.
        b.vy += min(b.reserve ?? Infinity, pop(was) * 0.92 * (1 - 0.62 * smooth(1, 5.5, b.vy)))
        // A late release replaces the neutral landing chosen at the lip.
        // Free the steering hand without turning a held tuck into a flip.
        if (!grab || reach) {
          const wind = was * smooth(0.1, 0.5, abs(b.wind)) * sign(b.wind) * mix(0.5, 1, abs(b.wind))
          if (!launchTurn || x * wind >= 0) {
            b.spinning += wind * SPIN
            if (abs(wind) > 0.22) b.intent = sign(wind)
          }
          if (launchTurn) b.intent = sign(x)
          if (b.stale && !b.handLatch) b.stale[0] = 0
          b.spot = null
        }
        b.popped = true
      }
      out = this.fly(r, dt, x, y, grab, jump, reach)
    }
    else out = this.carve(r, dt, x, y, jump, was)
    if (out && b.autoCarve) b.autoCarve = null
    if (b.launch && launchTurn) b.launch.direction = sign(x)
    if ((out === 'air' || out === 'off') && launchTurn) b.intent = sign(x)
    // During extension the edge can still check a wind-up in the wrong
    // direction. Once flying, changes of direction cost angular momentum.
    if (out === 'air' && b.popped && b.intent * b.spinning < 0) b.spinning = 0
    // Remember which way the steering stick actually pointed at the lip.
    // A separate grab is allowed to steer on frame one, but must never
    // convert an existing tuck or carve into an unintended trick.
    if (out === 'air' || out === 'off') {
      b.departX = out === 'off' || abs(b.edgeTime) > 0.04 ? x : 0
      // A fresh push during extension belongs to the trick. A straight
      // tuck held through takeoff still belongs to the approach.
      b.departY = out === 'off' || abs(b.pitchTime) > (b.popped ? 0.18 : 0.04) ? y : 0
      b.edgeTime = b.pitchTime = 0
    }
    if (!jump) {
      b.load = 0
      b.wind *= exp(-dt * 9)
    }
    // In the air: long as he leaves the snow, drawn up at the top, reaching for
    // the ground again before he comes down.
    const up_ = b.air ? smooth(0.08, 0.34, b.air) * smooth(0.04, 0.33, b.left ?? 1) : 0
    const low = b.revert ? 0.28 + 0.22 * sin(PI * b.revert.t) : b.rail ? 0.35 : b.air ? 0.05 + mix(0.42, 0.72, b.folded) * up_ * min(1, b.air + (b.left ?? 0)) : 0.16 + 0.3 * b.tuck + 0.34 * b.pressure + 0.3 * b.brake
    const extending = b.launch && b.launch.t >= 0
    b.reach += ((extending ? 1 : 0) - b.reach) * (1 - exp(-dt * (b.launch ? 34 : 6)))
    b.crouch += (b.launch ? (extending ? -0.05 : 0.16 + 0.84 * b.launch.load) - b.crouch : min(1, max(low, 0.16 + 0.84 * b.load * (b.air ? 0 : 1)) + b.squash) - b.crouch) * (1 - exp(-dt * (b.launch ? 30 : b.load > 0.02 ? 8 : 13)))
    return out
  }
  carve(r, dt, x, y, jump, was) {
    const b = r.b,
      { ground } = this
    const last = this.nextNormal
    if (this.ceiling && r.x === last.x && r.z === last.z) {
      b.nx = last.nx
      b.ny = last.ny
      b.nz = last.nz
    } else this.normal(b, r.x, r.z)
    // When he has already lined up a bar, the lateral input during a
    // preload winds his shoulders. It must not carve him off the run-in.
    if ((was || jump || b.launch) && !b.brakingIn && this.park?.approach) {
      const line = this.park.approach(r.x, r.z)
      if (b.launch && b.launch.t < 0) x = 0
      if (line && abs(line.cross) < 1.2 && abs(wrap(b.way - this.park.yaw)) < 0.22) x = 0
    }
    const loose = this.powder(r.x, r.z)
    let speed = hypot(b.vx, b.vy, b.vz)
    if (b.autoCarve) x = carveEdge(r, this.park?.superpipe, dt, x, speed)
    b.deep += (loose - b.deep) * (1 - exp(-dt * 5))
    // Up on top of the snow at speed. Standing, the tail goes in, never the deck.
    b.sink += (b.deep * mix(0.06, 0, smooth(1, 6, speed)) - b.sink) * (1 - exp(-dt * 4))
    // Roll first, then load the new edge. Unweight on crossing the bases
    // flat. Skis change edges faster and the wide board floats in loose snow.
    const way = RIDE[b.gear],
      slow = 1 - smooth(1.2, 4, speed),
      roll = way.roll * (1 - 0.16 * b.deep),
      release = x * b.edge <= 0
    b.edge += (x * (1 - 0.35 * b.brake) - b.edge) * (1 - exp(-dt * (release ? 15 : roll)))
    const load = abs(b.edge) * smooth(1.5, 10, speed) * (1 - 0.24 * b.deep) * (1 - 0.6 * b.brake)
    b.pressure += (load - b.pressure) * (1 - exp(-dt * (load < b.pressure ? 22 : roll)))
    b.tuck += (clamp((y - 0.25) / 0.6) - b.tuck) * (1 - exp(-dt * 6))
    b.brake += (clamp((-y - 0.2) / 0.65) - b.brake) * (1 - exp(-dt * 9))
    if (abs(b.edge) > 0.25 && sign(b.edge) !== b.last) {
      b.last = sign(b.edge)
      // Skiers touch the snow with the inside pole as the new turn begins.
      if (speed > 4) b.plant = { t: 0, side: b.last }
    }
    if (b.plant && (b.plant.t += dt) > 0.4) b.plant = null
    const pipe = this.park?.superpipe
    if (pipe && abs(r.x - pipe.x) <= pipe.rim) {
      const outcome = ridePipe(this, r, pipe, dt, jump, was)
      if (outcome !== undefined) return outcome
    }
    if (this.face(r, dt)) return this.stop(r, speed, 'Hit a steep face')
    const heading = speed > 0.4 ? atan2(b.vx, -b.vz) : r.yaw
    // Which end goes first.
    const pivot = b.revert
    const back = speed > 0.8 && cos(heading - r.yaw) < 0 ? -1 : 1
    if (back > 0) b.switch = false
    const hold = mix(way.hold, b.gear === 'ski' ? 1.2 : 1.31, b.deep) * G * this.grip
    // As far as the stick says and no further: the board turns as fast as the
    // edge can take him along. A nose that is ahead of the turn waits for him.
    // Let go, and it swings back in line with the way he goes, so the turn ends
    // when his thumb does.
    const early = b.slip * (sign(b.edge) || 1),
      fast = smooth(1, 4, speed),
      align = max(1 - min(1, abs(x) * 3), smooth(0, 0.14, -x * b.slip))
    // A loaded edge bends into a tighter radius. Flat bases can smear.
    const arc = mix(0.84, 1.06, b.pressure)
    let pull = b.edge * arc * (0.25 + min(speed / way.quick, hold / max(1, speed)) + 1.5 * slow) * (1 - fast * smooth(0.08, 0.32, early))
    pull -= clamp(b.slip, -0.8, 0.8) * 7 * fast * align * (1 - b.brake)
    // Stick down: the board comes round across the way he goes, as far as he
    // pulls, and scrapes. That is how one stops, on one edge or on four.
    if (b.brake > 0.02) pull = mix(pull, clamp((b.last * 1.42 * b.brake ** 0.7 * (back < 0 ? -1 : 1) - across(b.slip)) * 8, -7.5, 7.5), min(1, b.brake * 1.6) * smooth(0.8, 2.4, speed))
    // Slid off tails first, a skier steps round until he sees where he is going.
    if (back < 0 && b.gear === 'ski' && !b.switch) pull = 4.2 * (sign(wrap(heading - r.yaw)) || 1)
    if (pivot) {
      const t = pivot.t = min(1, pivot.t + dt / pivot.duration)
      // Pivot around the approach direction, even if momentum runs out
      // uphill. The instantaneous heading can reverse as he rolls back.
      const yaw = pivot.travel + pivot.slip + (pivot.dir * PI - pivot.slip) * smooth(0, 1, t)
      const delta = across(yaw - r.yaw)
      b.rate = delta / dt
      r.yaw += delta
    } else {
      b.rate += (pull - b.rate) * (1 - exp(-dt * 16))
      r.yaw += b.rate * dt
    }
    // Gravity along the slope.
    const nx = b.nx, ny = b.ny, nz = b.nz
    b.vx += G * ny * nx * dt
    b.vy += G * (ny * ny - 1) * dt
    b.vz += G * ny * nz * dt
    speed = hypot(b.vx, b.vy, b.vz)
    // On the level, or uphill, he pushes himself along: when the stick asks for
    // speed and there is none, or for every tap.
    if (y > 0.45 && speed < 2.6 && b.brake < 0.1 && !b.stroke) this.push(b)
    if (b.stroke) {
      const t = b.stroke.t / way.stride,
        push = way.shove * smooth(0.22, 0.34, t) * smooth(0.66, 0.5, t) * smooth(way.top, way.top - 2.5, speed)
      b.vx += back * sin(r.yaw) * push * dt
      b.vz -= back * cos(r.yaw) * push * dt
      speed = hypot(b.vx, b.vy, b.vz)
    }
    const nose = r.yaw + (back < 0 ? PI : 0)
    if (speed > 0.05) {
      // The edge turns the way he goes towards the way the board points, as
      // hard as the snow can hold it. What it cannot hold is scraped away.
      const go = atan2(b.vx, -b.vz),
        slip = wrap(nose - go)
      b.slip = pivot ? pivot.dir * abs(sin(slip)) * PI / 2 : slip
      const most = (hold * (0.57 + 0.49 * b.pressure) * dt) / max(0.8, speed),
        // Set across, the edges mostly brake. A lean still steers the slide a little.
        turn = pivot ? 0 : mix(clamp(slip * (1 - exp(-dt * 17)), -most, most), b.edge * 0.75 * dt, min(1, b.brake * 1.5))
      const vx = b.vx,
        vz = b.vz
      b.vx = vx * cos(turn) - vz * sin(turn)
      b.vz = vz * cos(turn) + vx * sin(turn)
      // Turn in the tangent plane. Merely rotating the horizontal velocity
      // makes a traverse look like an impact or takeoff on a steep slope.
      b.vy = -(nx * b.vx + nz * b.vz) / ny
      b.bend += (turn / dt - b.bend) * (1 - exp(-dt * 16))
      const side = abs(sin(slip)) * (1 - 0.25 * b.deep),
        cut = smooth(0.02, 0.3, side) * side,
        // Digging the edges in stops a full skid even on the steep pitches.
        // In powder a broadside stop pushes a bank of snow ahead of the base.
        bite = smooth(0.4, 1, b.brake) * ((b.gear === 'ski' ? 0.41 : 0.34) + 0.16 * b.deep)
      // Use the flat between features to set an edge. Unweighting on a
      // small pop must not launch him back into a full downhill tuck.
      const lane = this.park?.railLane?.(r.x, r.z) ?? 0
      const fastTrack = (this.park?.inrun?.(r.x, r.z) ?? 0) * (1 - b.brake) * (1 - abs(b.edge))
      // The downhill speed limit costs too much momentum on a flat runout.
      // Ease passive losses below about 8°, fading back to normal at walking
      // speed. Keep the tuned park approaches, brakes and edge drag intact.
      const level = smooth(0.14, 0.02, sqrt(nx * nx + nz * nz))
      const coast = pivot || y < -0.2 ? 0 : level * smooth(1, 4, speed) * (1 - max(lane, fastTrack, b.brake))
      const air = mix(mix(0.0092, 0.0056, b.tuck), mix(0.00525, 0.0048, b.tuck), fastTrack)
      const drag =
        lane * smooth(9, 16, speed) * mix(2.0, 1.12, b.tuck) +
        G * ny * mix(0.035, 0.062, b.deep) * this.glide * (1 - 0.48 * coast) +
        G * ny * (pivot ? 0.41 : 0.76 + 0.13 * b.brake + 0.14 * b.deep + bite) * cut +
        speed * speed * ((air + 0.0052 * b.deep) * (1 - 0.65 * coast) + 0.0026 * abs(b.edge) * (1 - 0.5 * b.pressure))
      const kept = max(0, speed - drag * dt)
      b.scrape = clamp(side * smooth(1, 7, speed) + 0.48 * b.pressure + 0.3 * b.squash)
      const k = kept / max(1e-6, hypot(b.vx, b.vy, b.vz))
      b.vx *= k
      b.vy *= k
      b.vz *= k
      // Standing across the slope holds, even on a steep one.
      if (kept < 0.7 && !b.stroke && (b.brake > 0.4 || (abs(y) < 0.3 && abs(x) < 0.3 && b.stood > 0.1))) {
        b.vx = b.vy = b.vz = 0
        // Turn the board across the fall line, the short way round.
        const fall = atan2(nx, -nz)
        if (!pivot && ny < 0.995) r.yaw += clamp(across(fall + PI / 2 - r.yaw), -2.4 * dt, 2.4 * dt)
      }
    } else b.bend *= exp(-dt * 8)
    if (b.stroke && (b.stroke.t += dt) > way.stride) {
      const more = b.stroke.more
      b.stroke = null
      if (more) this.push(b)
    }
    speed = hypot(b.vx, b.vy, b.vz)
    b.stood = speed < 0.75 ? b.stood + dt : 0
    // He lies over as far as the turn throws him out, and on a traverse stands
    // up straight although the snow does not. Braking he sits back into the hill.
    {
      const go = speed > 0.6 ? atan2(b.vx, -b.vz) : r.yaw,
        aside = G * ny * (nx * cos(go) + nz * sin(go)),
        // To the right of the way he goes is his left if he rides switch.
        // He moves his mass into a new arc before the tails come round.
        target = b.edge * min(hold, speed * speed / way.quick),
        force = mix(speed * b.bend, target, 0.54) - aside,
        need = 0.88 * atan2(force * smooth(0.5, 3, speed), G * ny) * (back < 0 ? -1 : 1),
        stop = sign(across(b.slip) || b.last) * (back < 0 ? -1 : 1) * 0.62 * b.brake * smooth(0.8, 5, speed)
      b.lean += (clamp(mix(need, stop, min(1, b.brake * 1.4)), -0.9, 0.9) - b.lean) * (1 - exp(-dt * 13))
    }
    // Let go: his legs straighten, and only then does he leave the snow, out of
    // it and not just upwards.
    if (!jump && was > 0.02 && !b.launch) {
      // Wait through the last fraction of a rising transition. Popping
      // into its face would kill the selected spin before the real jump.
      const delay = max(0, (this.park?.toLip?.(r.x, r.z, b.vx, b.vz) ?? 0) - 0.075)
      b.launch = { t: -delay, load: was, wind: was * smooth(0.1, 0.5, abs(b.wind)) * sign(b.wind) * mix(0.5, 1, abs(b.wind)) }
      b.stroke = null
    }
    if (b.launch && (b.launch.t += dt) > 0.075) return this.spring(r, nx, nz)
    this.align(r, dt, x)
    const x1 = r.x + b.vx * dt,
      z1 = r.z + b.vz * dt
    const y1 = r.y + b.vy * dt - 0.5 * G * dt * dt,
      g1 = ground(x1, z1)
    if (this.crossesFace(r, x1, y1, z1, g1)) return this.stop(r, speed, 'Hit a steep face')
    if (this.obstruction(r, x1, y1, z1)) return this.stop(r, speed, 'Hit something solid')
    // Would the snow have to fall away faster than his legs can follow?
    const o = this.nextNormal
    this.normal(o, x1, z1)
    o.x = x1
    o.z = z1
    const away = b.vx * o.nx + b.vy * o.ny + b.vz * o.nz
    r.x = x1
    r.z = z1
    if (speed > 2.5 && (away / dt > G * o.ny * 1.35 + 6 || y1 - g1 > 0.16)) {
      r.y = max(y1, g1)
      // Over the lip while his legs were still straightening.
      return b.launch ? this.spring(r, nx, nz) : this.leave(r, 0, false)
    }
    // Pressed into a hollow: knees bend, nothing is lost but a little speed.
    if (away < 0) b.squash = min(0.7, b.squash + min(6 * dt, -away * 0.026))
    b.vx -= away * o.nx
    b.vy -= away * o.ny
    b.vz -= away * o.nz
    r.y = g1
    this.track(b, r, dt)
    if (pivot) {
      if (pivot.t >= 1) {
        b.switch = b.vx * sin(r.yaw) - b.vz * cos(r.yaw) < 0
        b.revert = null
        b.rate = b.slip = 0
        b.parts.push({ name: 'Revert 180°', points: 90 })
        b.sketchy = false
      }
      return ''
    }
    // Over a low bar without jumping: up on it if he comes along it, a stumble if not.
    return this.catch(r, false) ? 'rail' : ''
  }
  // The camera rests behind where he is going, not behind the board.
  track(b, r, dt) {
    const v = hypot(b.vx, b.vz)
    // Film a pipe run from inside the channel. Following every traverse
    // would swing the camera through the wall on each re-entry.
    let to = v > 1.2 ? atan2(b.vx, -b.vz) : cos(b.way - r.yaw) < 0 && v > 0.3 ? r.yaw + PI : v > 0.3 ? r.yaw : b.way
    const p = this.park?.superpipe
    b.inPipe = false
    b.pipeSide = b.pipeBlend = 0
    if (p && abs(r.x - p.x) < p.rim + 2) {
      const u = r.x - p.x, q = p.z - r.z,
        follow = smooth(-6, 4, q) * smooth(p.to + 9, p.to - 6, q) * smooth(p.rim + 2, p.rim, abs(u))
      b.inPipe = follow > 0.95
      b.pipeBlend = follow
      b.pipeSide = follow * u / p.rim
      to += follow * wrap(p.yaw + 0.075 * u / p.rim - to)
    }
    b.way += wrap(to - b.way) * (1 - exp(-dt * mix(1.6, 5.2, smooth(1, 9, v))))
  }
  spring(r, nx, nz) {
    const { b } = r,
      { load, wind, direction } = b.launch,
      // A ramp that is already throwing him up leaves less for his legs to do.
      // Give a quick tap a little more extension for a low, fast 180.
      // Longer preloads, park takeoffs and the rail exit keep their power.
      lift = (pop(load) + 0.54 * (1 - smooth(0, 0.36, load))) * (1 - 0.62 * smooth(1, 5.5, b.vy))
    b.vx += nx * lift * 0.45
    b.vy += lift
    b.vz += nz * lift * 0.45
    b.jumped = load
    const out = this.leave(r, wind, true)
    if (direction) b.intent = direction
    return out
  }
  leave(r, spin, popped) {
    const b = r.b
    if (b.revert) {
      spin = clamp(b.rate / SPIN, -1, 1)
      b.revert = null
    }
    b.launch = b.stroke = null
    b.circle.reset()
    b.airTurn = null
    if (!popped) b.jumped = 0
    b.air = 1e-4
    b.spin = b.flip = 0
    b.spinning = spin * SPIN
    b.intent = abs(spin) > 0.22 ? sign(spin) : 0
    b.shortTurn = false
    b.flipPeriod = b.flipIntent = 0
    b.flipGoal = null
    b.flipping = b.cork = 0
    b.spinTilt = b.flipTilt = b.wantSpinTilt = b.wantFlipTilt = b.axisTilt = b.corkPeak = 0
    b.spinEase = 0.94
    b.pipeRise = null
    b.impulse = smooth(6, 22, hypot(b.vx, b.vz) + max(0, b.vy) * 0.55)
    b.tall = 0
    b.from = r.y
    b.popped = popped
    b.offRail = false
    b.start = [r.x, r.y, r.z]
    b.reserve = null
    b.held = b.compact = b.hand = b.folded = b.sure = 0
    b.grab = b.wanted = ''
    b.spot = b.left = null
    b.grabs = []
    b.tweak = 0
    b.stale = null
    b.departX = b.departY = 0
    b.handSteering = b.handLatch = false
    b.base = r.yaw
    b.scrape = 0
    // The slope he left is the one his board still lies along.
    b.tilt = [b.nx, b.ny, b.nz]
    return 'air'
  }
  // Seconds until the snow, straight on from here.
  left(r) {
    const b = r.b
    // Reuse the last prediction only to skip provably clear approach
    // samples. A lip, a reversal or an uncertain cell gets the exact test.
    // Always interpolate the same first pair as the full 60 ms scan.
    const approach = this.ceiling && b.left ? min(49, Math.floor(b.left / 0.06) - 1) : 0
    let y
    for (let i = 1; i <= 50; i++) {
      const t = i * 0.06, x = r.x + b.vx * t, z = r.z + b.vz * t,
        altitude = r.y + b.vy * t - 0.5 * G * t * t
      if (i <= approach && altitude > this.ceiling(x, z)) {
        y = undefined
        continue
      }
      const gap = altitude - this.ground(x, z)
      if (gap <= 0) {
        if (y === undefined) {
          const prev = (i - 1) * 0.06
          y = r.y + b.vy * prev - 0.5 * G * prev * prev - this.ground(r.x + b.vx * prev, r.z + b.vz * prev)
        }
        return y > 0 ? t - 0.06 * gap / (gap - y) : t
      }
      y = gap
    }
    return 3
  }
  fly(r, dt, x, y, grab, both, reach) {
    const b = r.b
    // With a second stick or thumb, reach and rotation are independent.
    // A lone stick picks the grab while he turns on with his momentum.
    if (grab && b.air > 0.1) {
      const handX = reach ? reach[0] : x,
        handY = reach ? reach[1] : y,
        name = grabAt(b.gear, handX, handY, both)
      // A brief crossing of a sector on the stick is not a change of grab.
      // Release the old hold before reaching down for the new one.
      if (name !== b.wanted) {
        b.wanted = name
        b.sure = 0
      }
      b.sure += dt
      if (name !== b.grab && b.sure > 0.03) b.hand = max(0, b.hand - dt * (b.grab === 'Method' ? 7 : 12))
      else b.hand = min(1, b.hand + dt * 7)
      if (!b.grab || (name !== b.grab && !b.hand && b.sure >= 0.1)) {
        b.grab = name
        b.held = 0
        b.grabs.push({ name, held: 0 })
      }
      b.held += dt
      b.grabs.at(-1).held += dt
      b.tweak += (min(1, hypot(handX, handY)) - b.tweak) * (1 - exp(-dt * 6))
    } else if (b.grab) {
      // Give a laid-out Method time to unwind. Fade it with the hand alone,
      // so releasing at full extension doesn't also snap the hold timer back.
      const method = b.grab === 'Method'
      b.hand = max(0, b.hand - dt * (method ? 5 : 8))
      if (!method) b.held = max(0, min(0.22, b.held) - dt * 1.2)
      if (!b.hand) {
        b.grab = b.wanted = ''
        b.held = 0
      }
    }
    // The stick belongs to the hand from the first frame. After releasing
    // it, a held direction is still a grab direction until centred or reversed.
    const shared = grab && !reach
    if (grab && reach && b.handSteering) b.stale = [0, 0]
    b.handSteering = shared
    if (shared) {
      b.handLatch = true
      b.stale ??= [0, 0]
      b.stale[0] = abs(x) > 0.15 ? sign(x) : 0
      b.stale[1] = abs(y) > 0.3 ? sign(y) : 0
    }
    // Whatever he was steering or tucking when the snow fell away is no trick.
    // Off a pop he has wound up for, the lean goes on into the spin.
    if (!b.stale) {
      const steer = b.departX, tuck = b.departY
      b.stale = [b.popped ? 0 : abs(steer) > 0.15 ? sign(steer) : 0, abs(tuck) > 0.16 ? sign(tuck) : 0]
    }
    if (b.stale[0] && (x * b.stale[0] < 0.15 || abs(x) > abs(b.departX) + 0.32 && !b.handSteering && !b.handLatch)) b.stale[0] = 0
    if (b.stale[1] && y * b.stale[1] < 0.13) b.stale[1] = 0
    const free = !shared && !b.handLatch && !b.offRail
    if (free && b.pitchUntil > b.time && abs(y) < 0.15) [x, y] = b.pitchTap
    // Grab selection and circle gestures see the original direction.
    // Keep the same radial pressure (and flip speed) when straightening.
    const steer = flipSteer(x, y)
    if (steer !== x) {
      y = -sqrt(y * y + x * x - steer * steer)
      x = steer
    }
    // Tilting off an existing tuck is also a deliberate turning flip.
    if (free && abs(x) > 0.14 && abs(y) > max(0.21, abs(x) * 1.35)) b.stale[0] = b.stale[1] = 0
    if (shared || b.stale[0]) x = 0
    if (shared || b.stale[1]) y = 0
    // The last direction traced by the thumb is part of the circle, not
    // a fresh flip. Centre the stick to steer again on longer jumps.
    const tracing = abs(b.circle.sweep) > 0.85 && b.time - b.circle.last < 0.07
    if (tracing) {
      // Suppress the opposite flicks as the thumb rounds the rim, before
      // they can commit the rider to an unrequested flip or a second spin.
      x = y = 0
      b.intent = b.flipIntent = 0
      if (abs(b.flip) < 1.5) b.flipGoal = null
      if (abs(b.spin) < 1.5) b.spot = null
    }
    if (b.airTurn) {
      if (b.air >= b.airTurn.start + b.airTurn.duration && hypot(x, y) < 0.15) {
        b.spot = b.airTurn.goal
        b.airTurn = null
        b.spinning = b.flipping = 0
        if (!b.flipGoal) b.flipPeriod = 0
      } else x = y = 0
    }
    b.air += dt
    b.edge *= exp(-dt * 5)
    b.pressure *= exp(-dt * 12)
    b.tuck *= exp(-dt * 5)
    b.brake *= exp(-dt * 8)
    b.sink *= exp(-dt * 9)
    b.vy -= G * dt
    const drag = exp(-0.0022 * hypot(b.vx, b.vy, b.vz) * dt)
    b.vx *= drag
    b.vz *= drag
    // Pulling the knees in reduces the moment of inertia. Changing which
    // hand is on the board never resets a spin or gives it an extra impulse.
    const before = b.folded,
      left = (b.left = this.left(r)),
      clear = smooth(0.035, 0.27, left)
    b.compact = smooth(0, 1, b.hand) * clear
    b.folded += ((grab && b.grab ? clear : 0) - b.folded) * (1 - exp(-dt * 13))
    const quick = (1 + 0.14 * b.folded) / (1 + 0.14 * before),
      // Reach full authority a little inside the rim. A thumb rarely
      // stays on the last pixel of the stick while the other hand grabs.
      // Carry the same twist into a tilted spin when the stick crosses
      // the flip threshold. Leave shallow hops and straight axes alone.
      strength = min(1, hypot(x, y)),
      angle = atan2(abs(x), abs(y)),
      diagonal = smooth(0.45, 0.82, angle) * smooth(1.42, 0.82, angle),
      steering = abs(x) + 0.48 * (1 - strength) * diagonal * smooth(0.12, 0.34, strength) * smooth(0.78, 1.16, left + b.air),
      turn = sign(x) * clamp((steering - 0.10) / 0.70),
      travel = hypot(b.vx, b.vz) > 0.4 ? atan2(b.vx, -b.vz) : b.base
    b.lean *= exp(-dt * 3)
    b.bend *= exp(-dt * 8)
    b.spinning *= quick
    b.flipping *= quick
    // A strong diagonal shares one takeoff impulse across both axes. Avoid
    // doubling angular speed where a tilted spin becomes a twisting flip.
    const share = smooth(0.36, 0.82, angle) * smooth(0.38, 1, strength)
    if (b.airTurn) {
      // Shorten the same cubic as a spotted spin to finish before contact.
      // Undo incidental pitch from crossing the top and bottom of the stick.
      const a = b.airTurn, f = clamp((b.air - a.start) / a.duration)
      const settle = (at, from, to, rate) => {
        const target = mix(from, to, smooth(0, 1, f)) + a.duration * rate * f * (1 - f) ** 2
        return clamp((target - at) / dt, -19, 19)
      }
      b.spinning = settle(b.spin, a.spin, a.goal, a.spinning)
      b.flipping = settle(b.flip, a.flip, b.flipGoal, a.flipping)
      b.flipTilt *= exp(-12 * dt)
      b.spinTilt *= exp(-12 * dt)
      b.cork *= exp(-12 * dt)
    } else {
      b.flipping = invert(b, x, y, left, dt, strength, share)
      const twist = b.flipPeriod ? (1 - 0.4 * share) * sign(x) * clamp((abs(x) - 0.07 * strength) / 0.85) : turn
      b.spinning = spinRate(b, twist, travel - b.base, left, dt)
    }
    b.spin += b.spinning * dt
    b.flip += b.flipping * dt
    r.yaw = b.base + b.spin
    const x1 = r.x + b.vx * dt,
      z1 = r.z + b.vz * dt,
      y1 = r.y + b.vy * dt,
      g = this.ground(x1, z1)
    if (this.crossesFace(r, x1, y1, z1, g) || this.face(r, dt)) return this.fall(r, 'Hit a steep face')
    if (this.obstruction(r, x1, max(g, y1), z1)) return this.fall(r, 'Hit something solid')
    r.x = x1
    r.z = z1
    r.y = y1
    b.tall = max(b.tall, r.y - g)
    this.track(b, r, dt)
    if (this.catch(r, true)) return 'rail'
    return r.y <= g ? this.touch(r, g) : ''
  }
  touch(r, g) {
    const b = r.b
    this.normal(b, r.x, r.z)
    r.y = g
    const hit = -(b.vx * b.nx + b.vy * b.ny + b.vz * b.nz),
      speed = hypot(b.vx, b.vz),
      loose = this.powder(r.x, r.z)
    // The last hand's breadth of a ramp, still under the tail: that is no landing.
    if (b.air < 0.12 && hit < 4) return ''
    const off = abs(across(atan2(b.vx, -b.vz) - r.yaw)),
      tip = abs(wrap(b.flip)),
      // Landings are built up with softer snow. It helps if he gets
      // the bases flat in time, never if he comes in sideways or headfirst.
      apron = (this.park?.landing?.(r.x, r.z) ?? 0) * (1 - smooth(0.3, 0.9, max(off, tip))),
      soft = 1 + max(0.4 * loose, 0.36 * apron)
    // A failed landing still carries its incoming speed and airborne pose
    // into the impact. Only a successful catch absorbs the normal impulse.
    const reason = hit > 14 * soft ? 'Landed too hard'
      : tip > 1.2 ? tip > 2.4 ? 'Landed on his head' : 'Not all the way round'
      : off > 1.3 && speed > 6 ? 'Caught an edge' : ''
    if (reason && !this.safe) return this.fall(r, reason)
    const air = b.air
    b.air = 0
    b.airTurn = null
    b.circle.reset()
    b.vx += hit * b.nx
    b.vy += hit * b.ny
    b.vz += hit * b.nz
    if (reason) return this.fall(r, reason)
    const rough = max(smooth(0.4, 1.3, off) * smooth(2, 8, speed), smooth(0.45, 1.2, tip), smooth(8.5, 14, hit / soft))
    b.wobble = max(b.wobble, rough)
    // Loose snow cushions impact. A landing across the fall line skids
    // away some speed, a clean one keeps the velocity tangent to the slope.
    const carry = 1 - rough * (0.08 + 0.12 * smooth(0.4, 1.3, off))
    b.vx *= carry
    b.vy *= carry
    b.vz *= carry
    b.squash = clamp(0.1 + hit * 0.073 / soft, 0.05, 0.75)
    b.impactAt = b.time
    b.impactLoad = smooth(0.2, 0.64, air) * smooth(1.3, 10.5, hit / soft)
    b.whole = Math.round(b.flip / TAU)
    b.flip = b.flipping = 0
    b.scrape = min(1, 0.3 + hit * 0.08)
    // Down the wrong way round is riding switch: the board has two noses. On
    // skis he only stays that way round if he meant it.
    b.switch = cos(atan2(b.vx, -b.vz) - r.yaw) < 0
    this.score(r, air, rough)
    b.rate = 0
    b.stood = 0
    return 'land'
  }
  // What it was called and what it is worth.
  score(r, air, rough) {
    const b = r.b
    const half = Math.round(abs(b.spin) / PI),
      flips = abs(b.whole)
    const parts = []
    let points = 0
    const cork = b.corkPeak > 0.28 && half > 0 && !b.offRail
    const count = flips > 3 ? flips + '× ' : flips === 3 ? 'Triple ' : flips === 2 ? 'Double ' : ''
    if (cork) {
      parts.push(count + 'Cork ' + (flips * 360 + half * 180))
      points += 320 * flips + 65
    } else if (flips) {
      parts.push(count + (b.whole > 0 ? 'Backflip' : 'Front flip'))
      points += 320 * flips
    }
    if (b.offRail && abs(b.spin) > PI / 3) {
      const quarters = Math.round(abs(b.spin) * 2 / PI)
      parts.push(quarters * 90 + '° out')
      points += quarters * 65
    } else if (half) {
      if (!cork) parts.push((flips ? '' : b.spin < 0 ? 'Frontside ' : 'Backside ') + half * 180)
      points += 90 * half * (1 + 0.12 * half)
    }
    const held = b.grabs.filter((g) => g.held > 0.16)
    if (held.length) {
      parts.push(held.slice(-2).map((g) => g.name).join(' to '))
      for (const g of held) points += 60 + 140 * min(1.2, g.held)
    }
    if (!parts.length && air > 0.7) parts.push('Straight air')
    if (air > 0.45) points += 90 * air
    b.grab = ''
    b.held = b.compact = b.hand = b.folded = 0
    if (parts.length && points) {
      b.parts.push({ name: parts.join(' '), points: Math.round((points * (1 - 0.6 * rough)) / 5) * 5 })
      b.sketchy = rough > 0.45
    }
    b.whole = 0
    // The trick is over once he rides away from it.
    b.done = { air, tall: b.tall, long: hypot(r.x - b.start[0], r.z - b.start[2]), rough }
  }
  // Steer into the run-in as he lets go of the edge. This changes
  // direction, never position, and drops out when he steers past a feature.
  align(r, dt, x) {
    const b = r.b
    if (b.revert || !this.park?.approach || abs(x) > 0.35 || b.brake > 0.25) return
    const run = this.park.approach(r.x, r.z)
    if (!run) return
    const speed = hypot(b.vx, b.vz),
      angle = wrap(atan2(b.vx, -b.vz) - this.park.yaw)
    if (speed < 2 || abs(angle) > 0.42) return
    const aim = atan2(-2 * run.cross, run.distance + 2.5),
      limit = min(1.8, 16 / speed) * dt,
      turn = clamp((aim - angle) * (1 - exp(-dt * 8)), -limit, limit) * (1 - smooth(0.08, 0.35, abs(x))),
      vx = b.vx
    b.vx = vx * cos(turn) - b.vz * sin(turn)
    b.vz = b.vz * cos(turn) + vx * sin(turn)
    r.yaw += turn
  }
  // Onto a bar, if he comes down on one and more or less along it.
  catch(r, flying) {
    const b = r.b
    if (!this.park || b.missed || b.brakingIn) return false
    const near = this.park.rail(r.x, r.y, r.z, flying ? 0.56 : 0.42, this.railProbe)
    if (!near || near.up > (flying ? 0.16 : 0.12) || near.up < (flying ? -0.32 : -0.2) || b.vy > 1.4 || abs(wrap(b.flip)) > 1) return false
    const o = this.park.on(near.r, near.s, this.along),
      v = b.vx * o.dx + b.vz * o.dz + b.vy * o.dy,
      alongFlat = (b.vx * o.dx + b.vz * o.dz) / hypot(o.dx, o.dz)
    if (abs(v) < 1.5 || alongFlat * sign(v) < hypot(b.vx, b.vz) * 0.72 || (v > 0 ? near.r.long - near.s : near.s) < 0.4 || v * o.dy - b.vy > 13) return false
    b.rail = near.r
    b.s = near.s
    b.slid = b.press = b.settled = b.holdTurn = b.railSpin = 0
    b.pivot = flying ? clamp(b.spinning, -RAIL_LIMIT, RAIL_LIMIT) : 0
    b.exitAim = null
    b.grind = '50-50'
    b.moves = []
    b.heldSlides = new Set()
    b.join = { x: r.x - o.x, y: near.up - 0.015, z: r.z - o.z, time: 0 }
    b.pace = v
    if (flying) this.mount(r, b)
    b.air = 0
    b.airTurn = null
    b.circle.reset()
    const along = atan2(o.dx, -o.dz) + (v < 0 ? PI : 0)
    // Let the shoulders settle just ahead of the incoming rotation.
    b.turn = across(r.yaw - along)
    b.lap = Math.round((r.yaw - along - b.turn) / PI)
    b.aim = b.turn + 0.055 * b.pivot
    b.grindOffset = null
    b.railTurned = false
    b.entry = b.aim
    b.spinning = 0
    b.flip = b.flipping = 0
    b.squash = min(0.6, 0.2 + max(0, v * o.dy - b.vy) * 0.05)
    b.edge = b.brake = b.tuck = b.pressure = b.compact = b.hand = b.folded = b.held = 0
    b.grab = ''
    b.swap = 0
    return true
  }
  // A spin onto the bar counts too.
  mount(r, b) {
    const quarters = Math.round(abs(b.spin) * 2 / PI)
    if (quarters) b.parts.push({ name: quarters * 90 + '° on', points: 70 * quarters })
    const held = b.grabs.findLast(g => g.held > 0.16)
    if (held) b.parts.push({ name: held.name, points: 80 })
    b.spin = 0
  }
  slide(r, dt, x, y, jump, was, grind) {
    const b = r.b,
      bar = b.rail,
      o = this.park.on(bar, b.s, this.along)
    // s is distance along the 3D centreline. The tangent already includes
    // pitch. Using the horizontal velocity here loses speed on steep bars.
    const dir = sign(b.pace) || 1
    // Pressure against the steel scrubs the extra downhill acceleration.
    // Settle the last few metres progressively, never snap velocity on exit.
    const remaining = dir > 0 ? bar.long - b.s : b.s
    const friction = bar.course
      ? 0.56 + 0.014 * b.pace ** 2 + smooth(15, 1, remaining) * smooth(9, 15, abs(b.pace)) * 2.2
      : (bar.kind === 'log' ? 0.09 : 0.045) * G + 0.005 * b.pace ** 2
    b.pace -= (G * o.dy + friction * dir) * dt
    const prev = b.s
    b.s = clamp(b.s + b.pace * dt, 0, bar.long)
    b.slid += abs(b.s - prev)
    const p = this.park.on(bar, b.s, this.barPoint),
      left = (dir > 0 ? bar.long - b.s : b.s) / max(0.5, abs(b.pace))
    if (grind) {
      // The right thumb sets a stance, the left pivots from it. Apply only
      // the change in stance so a held Grind never rewinds a partial turn.
      // Move the origin of any sweep in progress by the same amount.
      const offset = sign(grind[0]) * smooth(0.1, 0.65, abs(grind[0])) * PI / 2
      // Keep this offset through a lift. Re-gripping the same slide
      // shouldn't add another quarter turn or erase an earlier sweep.
      const change = offset - (b.grindOffset ?? (b.railTurned || b.rotating ? 0 : across(b.aim)))
      b.aim += change
      if (b.railArc) b.railArc.start += change
      b.grindOffset = offset
    }
    railSweep(b, x, y)
    // A sweep starting at the side can go either way. Reserve the first
    // few samples for direction, a little longer for a slow moving thumb.
    // A tap still commits immediately on lift.
    const arc = b.railArc
    const deciding = arc && !arc.active && (b.time - arc.began < 0.065 ||
      (b.time - arc.began < 0.26 && abs(arc.sweep) > 0.035 && b.time - arc.last < 0.085))
    // Once a sweep begins, crossing left or right must not trigger
    // another slide. Pause over the nose or tail to press there.
    const settling = abs(b.aim - b.turn) > 0.05 || abs(b.pivot) > 0.45
    const sweeping = arc?.active && (settling || b.time - arc.last < 0.16)
    if (arc?.active) x = 0
    if (sweeping || (deciding && abs(b.press) < 0.1)) y = 0
    // Analogue pressure controls angular speed. Only digital keys have
    // a tap-to-slide shortcut. On release both settle at the exact angle.
    const sideInput = abs(x) > (b.analog ? 0.15 : 0.43) ? sign(x) : 0
    const spinning = !jump && !was && (grind || abs(y) < 0.48) && sideInput
    if (abs(x) < 0.22 || b.swap * x < 0) {
      b.swap = b.holdTurn = 0
    }
    if (!b.analog && sideInput && !jump && !was && !b.swap && left > 0.21) {
      b.aim = (Math.round(b.aim * 2 / PI) + sideInput) * PI / 2
      b.swap = sideInput
    }
    if (b.analog) {
      if (spinning && !deciding)
        b.aim += sideInput * RAIL_HOLD * clamp((abs(x) - 0.15) / 0.85) * dt
    } else if (spinning) {
      b.holdTurn += dt
      if (b.holdTurn > 0.43 && left > 0.23) b.aim += sideInput * RAIL_HOLD * abs(x) * dt
    } else {
      // Keyboard players can wind an ollie from the nearest slide.
      if (jump && b.holdTurn > 0.43) b.aim = Math.round(b.aim * 2 / PI) * PI / 2
      b.holdTurn = 0
    }
    // A sideways hold may become a sweep without lifting the thumb.
    if (arc && !arc.active && !deciding) arc.start = b.aim
    b.rotating = !!sweeping || (b.analog ? !!spinning && !deciding : b.holdTurn > 0.43) || (b.rotating && settling)
    // Count a spin from the selected slide in either direction. A quarter
    // turn into a boardslide is neither a head start nor a penalty.
    if (b.rotating) b.railTurned = true
    if (grind && !b.railTurned) b.entry = b.turn
    // Only line up the dismount when the steering thumb lets go.
    if (sweeping || (b.analog && spinning)) b.exitAim = null
    else if (left <= 0.23 && b.exitAim == null) {
      // In motion, finish forward through the pivot instead of reversing
      // to the last stance. A held slide unwinds to the previous 50-50.
      b.exitAim = (b.rotating ? Math.round((b.turn + b.pivot * 0.12) / PI) : Math.trunc(b.aim / PI)) * PI
    }
    const finish = 1 - smooth(0, 0.23, left),
      goal = mix(deciding ? arc.start : b.aim, b.exitAim ?? b.aim, finish),
      rate = clamp((goal - b.turn) * 9, -RAIL_LIMIT, RAIL_LIMIT)
    // Ease into a bounded turn rate, including on reversals. Close to
    // the goal this is critically damped, so short arcs settle in place.
    b.pivot += (rate - b.pivot) * (1 - exp(-36 * dt))
    b.turn += b.pivot * dt
    if (grind) y = sign(grind[1]) * smooth(0.1, 0.65, abs(grind[1]))
    const press = sign(y) * smooth(0.2, 0.9, abs(y)) * (1 - finish)
    b.press += (press - b.press) * (1 - exp(-dt * 14))
    const lateral = sin(b.turn), acrossRail = abs(lateral), side = acrossRail > 0.82
    const degrees = 180 * Math.floor((abs(b.turn - b.entry) + 0.28) / PI)
    b.railSpin = max(b.railSpin, degrees)
    let move = abs(b.turn - b.entry) > 2.7 ? 'Switch-up' : '50-50'
    if (abs(b.press) > 0.56) move = (b.press > 0 ? 'Nose' : 'Tail') + (side ? ' slide' : ' press')
    else if (side && b.gear === 'ski') move = lateral > 0 ? 'Right slide' : 'Left slide'
    else if (side) move = lateral > 0 ? 'Boardslide' : 'Lipslide'
    if (b.rotating || (degrees >= 360 && move === 'Switch-up')) {
      const quarter = 90 * Math.round(abs(b.turn - b.entry) * 2 / PI)
      move = quarter ? 'Rail spin ' + quarter + '°' : 'Rail spin'
    }
    // A diagonal loads the nose or tail faster than the feet turn across
    // the bar. Don't flash or credit a separate press on the way there.
    const shifting = !b.rotating && (side !== (abs(sin(b.aim)) > 0.82) ||
      (grind && (abs(b.press) > 0.56) !== (abs(press) > 0.56)))
    // Lifting Grind relaxes the press without changing the board angle.
    // Keep the last slide until the rider actually selects another stance.
    const released = !grind && b.grindOffset && !b.rotating && !sideInput && !press && side &&
      (b.grind === 'Nose slide' || b.grind === 'Tail slide')
    if (shifting || released) move = b.grind
    if (shifting || move !== b.grind) b.settled = 0
    b.grind = move
    b.settled += dt
    if (!finish && b.settled > 0.08 && move !== '50-50' && !move.startsWith('Rail spin') && !b.moves.includes(move)) b.moves.push(move)
    // A deliberate pause in a slide still counts when he spins later.
    // Passing briefly through the same angle during a full turn does not.
    if (!finish && !sideInput && side && b.settled >= 0.16 && abs(b.pivot) < 1.5) b.heldSlides.add(move)
    // Look a board length along the feature. The contact follows the
    // steel precisely, but the shoulders and pitch ease through each kink.
    const tail = this.park.on(bar, max(0, b.s - 0.76), this.tail),
      nose = this.park.on(bar, min(bar.long, b.s + 0.76), this.nose),
      dx = nose.x - tail.x, dz = nose.z - tail.z,
      grade = (nose.y - tail.y) / (dx * dx + dz * dz),
      along = atan2(dx, -dz) + (dir < 0 ? PI : 0)
    r.yaw += wrap(along + b.turn + b.lap * PI - r.yaw)
    // Ease the board onto the line instead of snapping to its centre. A
    // slide pivots over one binding, a press lifts the opposite end.
    const join = b.join
    join.time += dt
    const offset = 1 - smooth(0, 0.21, join.time),
      shift = -0.29 * b.press * acrossRail,
      tip = 0.13 * b.press * (1 - acrossRail),
      nx = -dx * grade + sin(r.yaw) * tip,
      nz = -dz * grade - cos(r.yaw) * tip
    b.ny = 1 / hypot(nx, 1, nz)
    b.nx = nx * b.ny
    b.nz = nz * b.ny
    r.x = p.x + join.x * offset + sin(r.yaw) * shift
    r.y = p.y + 0.015 + join.y * offset + 0.59 * abs(tip)
    r.z = p.z + join.z * offset - cos(r.yaw) * shift
    b.vx = p.dx * b.pace
    b.vy = p.dy * b.pace
    b.vz = p.dz * b.pace
    b.rate = 0
    this.track(b, r, dt)
    if (!jump && was > 0.02) {
      b.vy += pop(was) * 0.85
      b.jumped = was
      return this.drop(r, was * smooth(0.1, 0.5, abs(b.wind)) * sign(b.wind) * mix(0.5, 1, abs(b.wind)), true)
    }
    if (b.s <= 0 || b.s >= bar.long || b.pace * dir < 0.5) return this.drop(r, 0, false)
    return ''
  }
  drop(r, spin, popped) {
    const b = r.b
    if (b.railSpin >= 360) {
      b.moves = b.moves.filter(m => /Nose|Tail/.test(m) || b.heldSlides.has(m))
      b.moves.push('Rail spin ' + b.railSpin + '°')
    }
    const name = b.moves.length ? b.moves.join(' to ') : '50-50',
      points = 60 + 5 * Math.round(b.slid * 3.4) + 80 * b.moves.length + (b.railSpin >= 360 ? b.railSpin / 3 : 0)
    b.parts.push({ name, points })
    b.rail = b.join = b.railArc = null
    b.rotating = false
    b.grind = ''
    b.press = 0
    b.missed = 0.35
    this.leave(r, spin, popped)
    b.offRail = true
    // Carry the last part of the pivot through the dismount. An ollie
    // takes its rotation from the winding of his shoulders instead.
    if (!popped) b.spinning = clamp(b.pivot * 0.5, -4, 4)
    return 'off'
  }
  stop(r, speed, reason) {
    if (speed > 6.5) return this.fall(r, reason)
    r.b.vx *= -0.25
    r.b.vz *= -0.25
    r.b.vy = 0
    return ''
  }
  fall(r, reason) {
    const b = r.b
    if (this.safe) {
      b.airTurn = null
      b.circle.reset()
      // A stumble instead: slower, shaken, still on his feet.
      const solid = reason.startsWith('Hit')
      b.vx *= solid ? -0.25 : 0.6
      b.vz *= solid ? -0.25 : 0.6
      if (!solid || !b.air) b.vy = 0
      b.flip = b.flipping = b.spinning = 0
      b.wobble = 1
      b.squash = 0.6
      b.grab = ''
      b.held = b.compact = b.hand = b.folded = 0
      b.parts = []
      if (solid) return ''
      b.air = 0
      b.whole = 0
      r.yaw = atan2(b.vx, -b.vz)
      return 'land'
    }
    b.parts = []
    b.done = null
    b.hitSolid = reason === 'Hit something solid'
    b.why = reason
    return reason
  }
}
