// One aerial at a time. Rotations are relative to the moving bike so the
// camera can follow the flight path while the frame and rider turn together.
import { clamp, smooth } from './world.js'
import { angle } from './mtb-motion.js'

const { abs, max, min, PI, hypot } = Math
const TAU = 2 * PI
const moves = {
  Barspin: [0.49, 150], Tailwhip: [0.72, 300], 'X-up': [0.48, 120],
  Superman: [0.78, 280], 'No-hander': [0.55, 160], Tabletop: [0.57, 180],
  'Can-can': [0.59, 200], Tuck: [0.4, 90],
  Frontflip: [0.92, 420, 1], Backflip: [0.89, 400, -1],
  '360': [0.8, 330, 0, -1], '-360': [0.8, 330, 0, 1],
}

export function queueMove(b, name) {
  if (Object.hasOwn(moves, name)) {
    b.queued = name
    b.buffer = 0.38
  }
}

export function takeOff(b, turn, forward) {
  b.air = 1e-6
  b.flightPitch = b.pitch
  b.stale = hypot(turn, forward) > 0.36
  b.stickX = turn
  b.stickY = forward
  b.parts = []
  b.value = 0
}

function beginMove(b, name, left) {
  const [duration, , flip, spin] = moves[name]
  if (left < 0.14) return
  b.trick = name
  b.trickPhase = 0
  // Leave time to extend for the landing. A late request can run out
  // of sky, even at full tuck.
  b.period = clamp(left - 0.075, duration * (flip || spin ? 0.77 : 0.59), duration)
}

export function aerial(b, dt, turn, forward) {
  const stick = hypot(turn, forward)
  if (stick < 0.35 || hypot(turn - b.stickX, forward - b.stickY) > 0.72) b.stale = false
  const active = !b.stale && stick > 0.65
  if (!b.trick && (b.queued || active)) {
    const name = b.queued || (abs(forward) > abs(turn)
      ? forward > 0 ? 'Frontflip' : 'Backflip'
      : turn > 0 ? '360' : '-360')
    const left = b.airLeft()
    // A new flick can attempt a risky move. Don't accidentally start a
    // second revolution when holding through touchdown.
    if (b.queued || !b.parts.length || left > moves[name][0]) beginMove(b, name, left)
    else b.stale = true
    b.queued = ''
  }
  if (!b.trick) return
  const [, value, flip = 0, spin = 0] = moves[b.trick]
  b.trickPhase = min(1, b.trickPhase + dt / b.period)
  const rotation = TAU * smooth(0, 1, b.trickPhase)
  b.flip = flip * rotation
  b.spin = spin * rotation
  if (b.trickPhase >= 1) {
    b.parts.push(b.trick === '-360' ? '360' : b.trick)
    b.value += value
    b.trick = ''
    b.trickPhase = b.flip = b.spin = 0
  }
}

export function land(b, impact) {
  const twist = max(abs(angle(b.flip)), abs(angle(b.spin)))
  const unfinished = b.trick && b.trickPhase > 0.12 && b.trickPhase < 0.82
  if (!b.safe && (twist > 1 || impact > 14.8)) {
    b.crash = twist > 1 ? 'Landed sideways' : 'Hard landing'
    return
  }
  if (b.air > 0.19) {
    b.jumps++
    b.landTime = 0
    // Let bent knees absorb a moderately hard touchdown, never a crash
    // or an unfinished trick. A long fall still uses the full impact.
    const rough = unfinished || twist > 0.37 || impact > 8.7 + 2.55 * (b.brace || 0)
    b.landing = rough ? 'Sketchy' : 'Clean'
    b.lastTrick = b.parts.join(' + ') || (b.air > 0.62 ? 'Straight air' : 'Hop')
    b.trickPoints = 5 * Math.round((b.value + max(0, b.air - 0.4) * 55) * (rough ? 0.45 : 1) / 5)
    b.score += b.trickPoints
    if (rough) b.speed *= 0.79
  }
  b.air = b.flip = b.spin = b.trickPhase = 0
  b.trick = b.queued = ''
}
