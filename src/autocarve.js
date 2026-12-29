import { clamp, smooth } from './world.js'

const { abs, atan2, cos, sin, hypot } = Math
export const carveSpeed = 20 * 0.44704 // 20 mph in m/s

// The Superpipe has its own wall guidance. Never let a synthetic edge pick
// a bank there, even during the approach to the assisted drop-in.
function inChannel(r, pipe) {
  if (!pipe || abs(r.x - pipe.x) > pipe.rim) return false
  const q = pipe.z - r.z
  return q > (r.b.pipeAssist ? -37 : -6) && q < pipe.to
}

export function toggleCarve(r, pipe, forward = 0) {
  const b = r.b
  if (b.autoCarve) {
    b.autoCarve = null
    return 'off'
  }
  if (b.air || b.rail || b.load || b.launch || b.revert) return
  if (inChannel(r, pipe)) return 'pipe'
  if (hypot(b.vx, b.vy, b.vz) < carveSpeed) return 'slow'
  // A player may already be tucking to get up to speed. Only a new push
  // should release the edges. Start with whichever edge is already loaded.
  b.autoCarve = {
    heading: atan2(b.vx, -b.vz), phase: (b.edge < 0 ? Math.PI : 0) - 0.18,
    offset: 0, tucking: forward > 0.25,
  }
  b.stroke = null
  return 'on'
}

// Sample at touch time as well as on physics ticks, including a quick
// upward flick which ends before the next frame.
export function carveInput(b, forward, jump) {
  const a = b.autoCarve
  if (!a) return
  if (forward < 0.15) a.tucking = false
  if (jump || (forward > 0.33 && !a.tucking)) b.autoCarve = null
}

// Shape the *edge*, never the position, velocity, grab or trick input. The
// snow and sidecut still decide the radius. Bleed off any sideways drift
// over a pair of turns, and let the steering thumb move the centre line.
export function carveEdge(r, pipe, dt, x, speed) {
  const b = r.b, a = b.autoCarve
  if (b.revert || b.launch || speed < 5 || inChannel(r, pipe)) {
    b.autoCarve = null
    return x
  }
  const steer = smooth(0.035, 0.28, abs(x))
  const heading = atan2(b.vx, -b.vz), delta = heading - a.heading
  const slip = atan2(sin(delta), cos(delta))
  a.heading += slip * (1 - Math.exp(-dt * 5 * steer))
  a.offset = clamp(a.offset + sin(slip) * speed * dt, -6, 6) * Math.exp(-dt * 6 * steer)
  a.phase += dt * (2.35 - 0.55 * smooth(9, 24, speed))
  const correction = clamp(0.70 * slip + 0.03 * a.offset, -0.43, 0.43)
  const wave = 0.54 * cos(a.phase) - correction * (1 - steer)
  return clamp(x + (1 - abs(x)) * wave, -1, 1)
}
