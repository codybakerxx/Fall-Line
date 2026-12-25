import { clamp, mix, smooth } from './world.js'
import { HIP, SOLE, STAND, leg } from './gait.js'

// The body on a snowboard and in the seat of a chairlift. As on foot the boots
// come first: they are strapped to the board, and hips and knees are solved
// from wherever the pelvis is. Regular stance, left foot forward, so he faces
// the right-hand edge.
const { sin, cos, PI, abs, max, min } = Math
export const DECK = 0.055 // soles over the snow
const FEET = 0.255 // each binding from the middle of the board
const solved = {}

// Undo the pose of the pelvis (X, then Y, then Z) for a point below it.
function within(p, dx, dy, dz) {
  const [px, py, pz] = p
  let t = dy * cos(px) + dz * sin(px)
  dz = dz * cos(px) - dy * sin(px)
  dy = t
  t = dx * cos(py) - dz * sin(py)
  dz = dz * cos(py) + dx * sin(py)
  dx = t
  t = dx * cos(pz) + dy * sin(pz)
  dy = dy * cos(pz) - dx * sin(pz)
  return [t, dy, dz]
}
// Everything in the frame of the board: -z is its nose, y up out of its deck.
// `crouch` 0 to 1, `edge` -1 (left, on his heels) to 1 (right, on his toes).
export function riding(pose, { crouch = 0.2, give = 0, edge = 0, air = 0, grab = '', held = 0, wind = 0, spin = 0, brake = 0, slide = 0, wobble = 0, tuck = 0, time = 0, back = false, speed = 0 }) {
  const sway = 0.02 * sin(time * 1.7) * smooth(6, 0, speed),
    shake = wobble * sin(time * 17) * 0.35,
    low = clamp(crouch)
  // How far the hips come down, out over the working edge, and towards which foot.
  const drop = -mix(0.045, 0.46, low),
    out = edge * mix(0.06, 0.17, abs(edge)) + 0.05 * low - 0.03,
    lead = back ? 1 : -1
  pose.sway = out + shake * 0.12
  // What the snow does under the board stays in his knees.
  pose.drop = clamp(drop - give, -0.62, -0.035) + DECK
  pose.slide = lead * (0.015 + 0.06 * tuck) + 0.06 * slide
  // Turned across the board, opened towards the way he goes.
  const open = mix(0.42, 0.24, air) * (back ? -1 : 1)
  const bend = mix(0.12, 0.62, low) + 0.25 * tuck + 0.12 * max(0, edge)
  pose.pelvis[0] = 0
  pose.pelvis[1] = -PI / 2 + open + 0.35 * wind
  pose.pelvis[2] = 0
  // Forward fold is about his own hips, which are turned: done in the chest.
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1,
      z = i === 0 ? -FEET : FEET
    const [dx, dy, dz] = within(pose.pelvis, -0.06 - pose.sway, SOLE - STAND + DECK - pose.drop, z - pose.slide)
    leg(solved, dx - s * HIP[0], dy - HIP[1], dz)
    // Knees out over the toes.
    pose.thigh[i][0] = solved.swing
    pose.thigh[i][1] = -s * 0.12
    pose.thigh[i][2] = solved.spread
    pose.calf[i] = solved.knee
    pose.boot[i][0] = clamp(-solved.swing - solved.knee, -0.6, 0.75)
    // Toes a little apart, whichever way the hips are turned.
    pose.boot[i][1] = clamp(-(pose.pelvis[1] + PI / 2) - s * 0.2, -0.7, 0.7)
    pose.boot[i][2] = -solved.spread
  }
  const breath = 0.02 * sin(time * 2.1)
  pose.torso[0] = -bend + 0.10 * max(0, -edge) + breath
  pose.torso[1] = 0.38 * open + 0.75 * wind + 0.18 * clamp(spin / 8, -1, 1) + sway
  pose.torso[2] = -0.10 * lead * low + shake + 0.12 * slide
  // He looks where he is going, over the leading shoulder.
  pose.head[0] = bend * 0.62 + 0.05
  pose.head[1] = (back ? -1 : 1) * mix(0.95, 0.7, air) - 0.5 * wind + 0.35 * clamp(spin / 8, -1, 1)
  pose.head[2] = 0.05 * edge
  // Arms: low and wide for balance, wide in the air, one down for a grab.
  const wide = mix(0.75, 1.15, max(air, wobble)) - 0.45 * tuck - 0.2 * low
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1,
      flap = 0.1 * sin(time * 2.3 + i * 2) * smooth(2, 9, speed) + shake * s
    pose.upper[i][0] = 0.35 + 0.25 * bend + 0.2 * tuck - 0.35 * wind * s + flap * 0.4
    pose.upper[i][1] = s * 0.2
    pose.upper[i][2] = s * (wide + 0.25 * edge * s) + flap
    pose.fore[i][0] = 0.55 + 0.5 * tuck
    pose.fore[i][1] = s * 0.05
    pose.fore[i][2] = -s * 0.1
    pose.hand[i][0] = 0.1
    pose.hand[i][1] = s * 0.2
    pose.hand[i][2] = -s * 0.05
  }
  if (grab && held > 0) {
    const k = smooth(0, 0.22, held)
    // Which hand, and how far along the board it reaches.
    const hand = grab === 'Melon' || grab === 'Nose grab' || grab === 'Mute' ? 0 : 1,
      reach = { Indy: 0.1, Melon: -0.1, Mute: -0.05, 'Nose grab': -0.55, 'Tail grab': 0.55 }[grab] ?? 0,
      s = hand * 2 - 1
    pose.torso[0] = mix(pose.torso[0], -0.85, k)
    pose.torso[2] += k * reach * 0.5
    const u = pose.upper[hand],
      f = pose.fore[hand]
    u[0] = mix(u[0], grab === 'Melon' ? -0.2 : 0.55, k)
    u[2] = mix(u[2], s * (0.12 + 0.5 * abs(reach)), k)
    f[0] = mix(f[0], 0.12, k)
    f[2] = mix(f[2], 0, k)
    // The other arm flies up.
    const o = pose.upper[1 - hand]
    o[2] = mix(o[2], -s * 1.75, k)
    pose.fore[1 - hand][0] = mix(pose.fore[1 - hand][0], 0.3, k)
  }
  void brake
  return pose
}
// On the chair: thighs level, shins hanging with the board on them, hands on
// the bar.
export function seated(pose, { time = 0, board = false }) {
  const swing = 0.05 * sin(time * 1.3)
  pose.sway = 0
  pose.drop = 0
  pose.slide = 0
  pose.pelvis[0] = 0.1
  pose.pelvis[1] = pose.pelvis[2] = 0
  pose.torso[0] = -0.12 + 0.015 * sin(time * 2.1)
  pose.torso[1] = 0.05 * sin(time * 0.31)
  pose.torso[2] = 0
  pose.head[0] = 0.02
  pose.head[1] = 0.45 * sin(time * 0.23)
  pose.head[2] = 0
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1
    pose.thigh[i] = [1.38 + 0.02 * s, -s * 0.05, s * (board ? 0.2 : 0.08)]
    pose.calf[i] = -1.32 + swing * (board ? 1 : 0.6 + 0.4 * s)
    pose.boot[i] = [-0.1 - swing, -s * 0.1, 0]
    pose.upper[i] = [0.62, s * 0.2, s * 0.16]
    pose.fore[i] = [0.95, -s * 0.3, 0]
    pose.hand[i] = [0.2, 0, 0]
  }
  return pose
}
