// How the pilot moves on foot. The feet come first: during a stance the boot
// is fixed to the ground and leaves the pelvis behind at exactly the speed of
// travel, so it cannot slide. Hips, knees and ankles are solved from that.
import { Euler, Quaternion, Vector3 } from 'three'
import { clamp, mix, smooth } from './world.js'
import { curve, strideLength } from './run.js'

const { sin, cos, PI, atan2, acos, hypot, max, min, sqrt } = Math
export const THIGH = 0.42,
  SHIN = 0.406,
  HIP = [0.088, -0.026],
  // Ankle above the sole. Roll on the solid parts of the boot.
  SOLE = 0.108,
  HEEL = 0.061,
  BALL = 0.118,
  TOE = 0.185,
  STAND = 0.96
const wave = (t) => cos(2 * PI * t)
const frac = (t) => t - Math.floor(t)

// Share of a two-step stride spent in support on one foot. At a sprint
// there are two distinct flights between the short contacts.
const stance = curve([
  [0.4, 0.68], [1.4, 0.62], [2.2, 0.49], [3.4, 0.338], [5, 0.268], [7.6, 0.201], [12, 0.15], [18, 0.112],
])
const REACH = 0.88
const support = (v, length) => min(stance(v), REACH / length)
const running = (v) => smooth(1.7, 3.2, v)
const sprinting = (v) => smooth(3.6, 7.6, v)
export const contact = (v, length = strideLength(v)) => support(v, length) - 0.032 * sprinting(v) / length

// Roll the rigid shoe about the heel, pass over a flat sole and push
// through the toe. The foot is already sweeping back as it touches down.
function planted(out, z, s, { run, sprint, calm, climb }, toe) {
  const land = mix(mix(0.31, 0.14, run), -0.051, sprint)
  const leave = mix(0.75, 1.04, run) + 0.07 * sprint
  const roll = smooth(mix(0.52, 0.4, run), 1.14, s) ** 1.35
  const pitch = calm * (land * (1 - smooth(0, mix(0.2, 0.13, run), s)) -
    mix(climb * (0.4 + 0.85 * smooth(0, 0.36, s)), leave, roll))
  const pivot = pitch > 0 ? HEEL : -toe
  out[0] = z + pivot * (1 - cos(pitch)) + SOLE * sin(pitch)
  out[1] = SOLE * cos(pitch) + pivot * sin(pitch)
  out[2] = pitch
  return out
}

// Eighths of the free swing between toe-off and strike. Each row is
// [rearward reach, ankle height, toe pitch] in metres and radians.
// The heel folds under the seat early. The knee leads the lower leg
// through, then the foot sweeps down and back before bearing weight.
const free = [
  [[0.364, 0.219, -0.79], [0.28, 0.209, -0.67], [0.15, 0.17, -0.39], [0, 0.137, -0.07],
    [-0.15, 0.131, 0.11], [-0.28, 0.146, 0.26], [-0.357, 0.144, 0.34]],
  [[0.508, 0.332, -1.16], [0.492, 0.478, -1.19], [0.336, 0.548, -1.02], [0.116, 0.461, -0.73],
    [-0.103, 0.357, -0.44], [-0.282, 0.258, -0.05], [-0.356, 0.183, 0.2]],
  [[0.58, 0.378, -1.35], [0.553, 0.593, -1.52], [0.308, 0.655, -1.21], [0.051, 0.566, -0.86],
    [-0.168, 0.483, -0.52], [-0.357, 0.356, -0.16], [-0.398, 0.212, 0.014]],
]
const points = Array.from({ length: 11 }, () => [0, 0, 0])
function spline(out, t) {
  const x = clamp(t) * 8,
    i = min(7, Math.floor(x)),
    f = x - i
  for (let c = 0; c < 3; c++) {
    const a = points[i][c],
      b = points[i + 1][c],
      d = points[i + 2][c],
      e = points[i + 3][c]
    out[c] = b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)))
  }
  return out
}

function stride(v, grade, crouch = 0) {
  const run = running(v),
    sprint = sprinting(v),
    calm = smooth(0, 1.2, v),
    length = strideLength(v),
    travel = support(v, length) * length,
    lead = travel * (mix(0.4, 0.345, run) - 0.05 * sprint),
    // On a climb release the trailing toe sooner. On a descent bring
    // the strike in under the hips to avoid reaching down the hill.
    // A sprint lands on the forefoot closer to the hip. Shorten the
    // support interval too, so the toe still leaves at the same reach.
    front = (lead - 0.032 * sprint) * (1 + min(0, grade) * 0.68),
    rear = (travel - lead) * (1 - max(0, grade) * 0.68 - max(0, -grade) * 0.3),
    climb = min(0.67, max(0, grade) + 1.6 * crouch),
    on = (front + rear) / length
  return { run, sprint, calm, length, front, rear, on, grade, travel, climb }
}

// Where one ankle is: [z, height, pitch] at a phase of its own stride.
// Keep debris and water on the same clock as the rig.
export function ankle(out, phase, v) {
  return place(out, frac(phase), stride(v, 0), TOE)
}
function place(out, u, stride, toe) {
  const { run, sprint, calm, length, front, rear, on, grade, travel } = stride
  if (u < on) return planted(out, -front + length * u, u / on, stride, toe)
  const t = (u - on) / (1 - on)
  planted(points[1], rear, 1, stride, toe)
  planted(points[9], -front, 0, stride, toe)
  const row = run < 1 ? 0 : 1, k = run < 1 ? run : sprint
  const scale = mix(travel / REACH, 1, run)
  for (let i = 0; i < 7; i++) {
    const a = free[row][i], b = free[row + 1][i], q = points[i + 2]
    const z = mix(a[0], b[0], k) * scale
    q[0] = z * (1 - (z < 0 ? max(0, -grade) * 0.8 : Math.abs(grade) * 0.62))
    q[1] = SOLE + (mix(a[1], b[1], k) - SOLE) * calm
    q[2] = mix(a[2], b[2], k) * calm
  }
  // Endpoint tangents follow the ground speed, softened by toe roll.
  const step = (1 - on) * length / 4
  points[0][0] = points[2][0] - step * mix(0.43, 0.64, run)
  points[10][0] = points[8][0] + step
  for (let c = 1; c < 3; c++) {
    points[0][c] = points[1][c]
    points[10][c] = points[9][c]
  }
  return spline(out, t)
}

// Thigh swing, thigh spread and knee bend that put the ankle at x, y, z from
// the hip, in the frame of the pelvis.
export function leg(out, x, y, z) {
  const reach = clamp(hypot(x, y, z), 0.24, (THIGH + SHIN) * 0.9985)
  const down = hypot(x, y) || 1e-6
  const hip = acos(clamp((THIGH ** 2 + reach ** 2 - SHIN ** 2) / (2 * THIGH * reach), -1, 1))
  const knee = acos(clamp((THIGH ** 2 + SHIN ** 2 - reach ** 2) / (2 * THIGH * SHIN), -1, 1))
  out.swing = atan2(-z, down) + hip
  out.spread = atan2(x, -y)
  out.knee = knee - PI
  return out
}

const make = () => ({
  drop: 0, sway: 0, pelvis: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0],
  // Per side, left first.
  thigh: [[0, 0, 0], [0, 0, 0]], calf: [0, 0], boot: [[0, 0, 0], [0, 0, 0]],
  upper: [[0, 0, 0], [0, 0, 0]], fore: [[0, 0, 0], [0, 0, 0]], hand: [[0, 0, 0], [0, 0, 0]],
})
export const blank = make
const feet = [{}, {}], at = [0, 0, 0],
  hip = new Vector3(), local = new Vector3(),
  pelvis = new Quaternion(), inverse = new Quaternion(), shin = new Quaternion(), boot = new Quaternion(),
  angles = new Euler(), solved = {}

// `cycle` counts strides, `pace` is the smoothed speed in metres per second.
// `walk` fades in from rest, `lean` is turn rate. Speed leads pace on a start
// and trails it while braking. No frame history is needed to reconstruct a pose.
export function onFoot(pose, { cycle = 0, pace = 0, speed = pace, walk = 0, lean = 0, time = 0, ground = null, crouch = 0, loaded = false }) {
  const grade = ground ? clamp((ground(0.32, 0) - ground(-0.32, 0)) / 0.64, -0.8, 0.8) : 0,
    step = stride(pace, grade, crouch), { run, sprint, on } = step,
    climb = max(0, grade), descent = max(0, -grade),
    drive = clamp(speed - pace, -1, 0.8) * walk,
    brake = max(0, -drive)
  const middle = cycle - on * 0.45
  const breath = sin(time * 2.1),
    shift = sin(time * 0.43) * (1 - walk)
  const forward = 0.012 + (mix(0.05, 0.122, run) + 0.068 * sprint + 0.43 * climb - 0.28 * descent + (loaded ? 0.058 : 0)) * walk + 0.16 * drive
  const bank = clamp(-0.6 * Math.atan((lean * pace) / 9.81), -0.3, 0.3)
  // A walk vaults over the standing leg. At a run the hips load the
  // spring just past foot strike, then rise through the flight phase.
  const bob = mix(0.017, -0.035 + 0.006 * sprint, run) * walk
  let drop = -0.011 - (mix(0.022, 0.048, run) - 0.009 * sprint) * walk + bob * wave(2 * middle) + 0.0025 * breath - crouch
  drop -= 0.054 * brake + walk * (0.1 * climb + 0.136 * descent + 0.035 * Math.abs(bank))
  pose.sway = -mix(0.021, 0.013, run) * walk * wave(middle) + 0.014 * shift
  const turn = -mix(0.09, 0.135 + 0.039 * sprint, run) * walk * wave(cycle + 0.052 * run)
  const list = -mix(0.045, 0.055, run) * walk * wave(middle)
  pose.pelvis[0] = -forward * 0.48
  pose.pelvis[1] = turn
  pose.pelvis[2] = bank + list - 0.02 * shift
  pelvis.setFromEuler(angles.set(...pose.pelvis, 'XYZ'))
  inverse.copy(pelvis).invert()

  const toe = loaded ? 0.216 : TOE
  const width = mix(0.105, mix(0.075, 0.052, sprint) + 0.043 * Math.abs(bank) + 0.052 * descent, walk)
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1, target = feet[i]
    const phase = frac(cycle + i * 0.5), swing = max(0, (phase - on) / (1 - on))
    const loose = smooth(0, 0.135, swing) * smooth(1, 0.885, swing)
    place(at, phase, step, toe)
    let z = mix(0.012 - 0.012 * s, at[0], walk),
      y = mix(SOLE, at[1], walk),
      pitch = at[2] * walk
    const x = s * (width + 0.034 * loose * run * walk)
    if (loaded) z *= 1 - loose * smooth(0, 0.34, z) * (0.15 + 0.17 * descent)
    let floor = 0, gradeHere = 0
    if (ground) {
      const a = ground(-z + 0.09, x), b = ground(-z - 0.09, x)
      // Swinging feet clear rising ground but don't chase a falling
      // hillside. Blend out the local slope once the toe has lifted.
      const lift = loose * smooth(0.196, 0.49, y)
      gradeHere = clamp((a - b) / 0.18, -0.85, 0.85)
      const slope = (1 - lift) * gradeHere
      const tilt = Math.atan(slope), pivot = pitch > 0 ? HEEL : -toe
      const dz = pivot * (cos(pitch) - 1 + cos(tilt) - cos(pitch + tilt)) +
        SOLE * (sin(pitch + tilt) - sin(pitch) - sin(tilt))
      floor = clamp((a + b) / 2, -0.42, 0.42) - dz * gradeHere
      y = y / cos(tilt) + floor * (1 - lift)
      z += dz
      pitch += tilt
    }
    // During support lower the hips to keep the boot planted. In flight
    // the recovering foot gives way instead, leaving the hip arc alone.
    hip.set(s * HIP[0], HIP[1], 0).applyQuaternion(pelvis)
    const flat = (x - pose.sway - hip.x) ** 2 + (z - hip.z) ** 2
    const reach = sqrt(max(0, 0.82 ** 2 - flat))
    const over = max(0, drop + hip.y + STAND - y - reach)
    drop = min(drop, max(-0.26, drop - (1 - loose) * over))
    // A recovering boot still has to clear the hillside under its tip.
    const rise = sin(pitch) - gradeHere * cos(pitch)
    target.floor = floor + SOLE * (cos(pitch) + gradeHere * sin(pitch)) + max(HEEL * rise, -toe * rise)
    target.z = z
    target.y = y + loose * over
    target.pitch = pitch
    target.x = x
    target.loose = loose
  }
  pose.drop = drop
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1
    const { z, y, pitch, x, loose, floor } = feet[i]
    let dy = min(-0.25, y - STAND - drop)
    // Leave room for the skis or board on the pack during recovery.
    if (loaded) dy -= loose * 0.65 * smooth(-0.06, 0.23, z) * max(0, dy + 0.5)
    local.set(x - pose.sway, max(floor - STAND - drop, dy), z).applyQuaternion(inverse)
    leg(solved, local.x - s * HIP[0], local.y - HIP[1], local.z)
    pose.thigh[i][0] = solved.swing
    pose.thigh[i][1] = 0
    pose.thigh[i][2] = solved.spread
    pose.calf[i] = solved.knee
    // Undo the entire shin orientation, including hip twist and bank,
    // before pointing the sole down the track.
    shin.setFromEuler(angles.set(solved.swing + solved.knee, 0, solved.spread, 'ZXY')).premultiply(pelvis)
    boot.setFromEuler(angles.set(pitch, -s * mix(0.13, 0.053, walk), 0, 'XYZ'))
    angles.setFromQuaternion(shin.invert().multiply(boot), 'XYZ')
    pose.boot[i][0] = clamp(angles.x, -1.15, 0.76)
    pose.boot[i][1] = angles.y
    pose.boot[i][2] = angles.z

    // The upper arm reverses while both feet are in the air. The elbow
    // closes as the glove rises and opens as it passes the hip.
    const arm = cycle + mix(-0.01, 0.081 + 0.069 * sprint, run)
    const swing = s * wave(arm)
    const reach = mix(0.37, 0.51 + 0.36 * sprint, run) * walk
    const bend = mix(0.2, mix(0.38, 1.61 + 0.025 * sprint, run), walk)
    const balance = (0.34 * descent + 0.52 * Math.abs(bank) + 0.14 * brake) * walk
    pose.upper[i][0] = reach * swing + mix(0.03, -0.02 - 0.105 * run, walk) + 0.012 * breath
    if (loaded) pose.upper[i][0] += 0.5 * smooth(0.5, 1.22, -pose.upper[i][0])
    pose.upper[i][1] = s * mix(0.12, 0.13 + run * (0.12 + 0.09 * swing), walk)
    pose.upper[i][2] = s * (mix(0.2, 0.17 + run * (0.11 - 0.066 * swing), walk) + balance + 0.008 * breath)
    pose.fore[i][0] = bend + walk * s * wave(arm - 0.044 * run) * (0.16 + 0.13 * sprint)
    pose.fore[i][1] = s * 0.08
    pose.fore[i][2] = -s * 0.05
    pose.hand[i][0] = mix(0.08, -0.045, run * walk)
    pose.hand[i][1] = s * mix(0.18, 0.32, run * walk)
    pose.hand[i][2] = -s * 0.04
  }
  // Shoulders follow the drive arm opposite the advancing hip. The
  // helmet steadies against that twist and looks into the turn.
  const chest = mix(0.065, 0.13 + 0.055 * sprint, run) * walk * wave(cycle + run * (0.063 + 0.042 * sprint))
  pose.torso[0] = -forward * 0.52 + 0.007 * breath - 0.016 * walk * wave(2 * middle - 0.07)
  pose.torso[1] = chest - turn
  pose.torso[2] = -list * 1.1 - bank * 0.25 + 0.018 * shift
  pose.head[0] = forward * 0.86 + 0.24 * grade * walk + 0.018 * breath * (1 - walk) - 0.01
  pose.head[1] = -chest * 0.92 + (1 - walk) * 0.09 * sin(0.6 * time) - clamp(lean * 0.11, -0.3, 0.3)
  pose.head[2] = -bank * 0.6
  return pose
}

// Face down, then up on hands and knees, one boot forward, and standing.
// Height of the pelvis over the ground, pitch, back, head, then per side:
// thigh, spread, knee, boot, arm forward, arm out, elbow, elbow out.
const downed = {
  high: 0.112, tilt: -1.545, back: 0.05, head: 0.42,
  side: [[-0.03, 0.17, -0.1, -0.95, -0.02, 1.72, 0.06, 0.75], [-0.02, 0.2, -0.16, -0.95, 0.02, 1.6, 0.04, 0.85]],
}
// Fitted so that hands, knees and boots meet level ground at every key.
const rising = [
  [0, downed],
  [0.1, {
    high: 0.221, tilt: -1.45, back: 0.12, head: 0.36,
    side: [[0.27, 0.15, -0.381, -0.877, -0.127, 1.15, 0.966, 0.45], [0.27, 0.16, -0.382, -0.873, -0.247, 1.1, 1.108, 0.5]],
  }],
  [0.15, {
    high: 0.277, tilt: -1.41, back: 0.14, head: 0.33,
    side: [[0.374, 0.14, -0.501, -0.942, -0.343, 0.95, 2.133, 0.25], [0.383, 0.14, -0.605, -0.681, -0.411, 0.9, 2.082, 0.25]],
  }],
  [0.2, {
    high: 0.286, tilt: -1.36, back: 0.16, head: 0.3,
    side: [[0.355, 0.13, -0.629, -0.673, 1.05, 0.62, 1.49, 0.1], [0.345, 0.13, -0.584, -0.757, 0.985, 0.62, 1.54, 0.1]],
  }],
  [0.42, {
    high: 0.488, tilt: -1.18, back: -0.1, head: 0.42,
    side: [[1.204, 0.08, -1.62, -0.733, 1.636, 0.12, 0.317, 0], [1.226, 0.08, -1.72, -0.493, 1.688, 0.12, 0.241, 0]],
  }],
  [0.448, {
    high: 0.489, tilt: -1.13, back: -0.11, head: 0.42,
    side: [[1.18, 0.08, -1.65, -0.717, 1.543, 0.12, 0.311, 0], [2.002, 0.12, -2.28, -0.747, 1.577, 0.12, 0.264, 0]],
  }],
  [0.475, {
    high: 0.49, tilt: -1.08, back: -0.12, head: 0.43,
    side: [[1.15, 0.08, -1.67, -0.715, 1.455, 0.12, 0.293, 0], [2.743, 0.12, -2.356, 0.382, 1.471, 0.13, 0.271, 0]],
  }],
  [0.53, {
    high: 0.491, tilt: -0.98, back: -0.14, head: 0.44,
    side: [[1.097, 0.08, -1.72, -0.703, 1.215, 0.12, 0.305, 0], [2.634, 0.12, -2.33, 0.487, 1.272, 0.14, 0.232, 0]],
  }],
  [0.64, {
    high: 0.496, tilt: -0.62, back: -0.24, head: 0.42,
    side: [[0.731, 0.07, -1.74, -0.631, 0.72, 0.16, 0.42, 0], [1.998, 0.1, -2.155, 0.747, 1.02, 0.14, 0.55, 0]],
  }],
  [0.82, {
    high: 0.808, tilt: -0.36, back: -0.2, head: 0.36,
    side: [[0.1, 0.06, -0.8, -0.584, 0.32, 0.18, 0.5, 0], [1.039, 0.08, -1.199, 0.486, 0.55, 0.16, 0.6, 0]],
  }],
]
function key(out, a, b, k) {
  const e = k * k * (3 - 2 * k)
  for (const n of ['high', 'tilt', 'back', 'head']) out[n] = mix(a[n], b[n], e)
  for (let i = 0; i < 2; i++) for (let j = 0; j < 8; j++) out.side[i][j] = mix(a.side[i][j], b.side[i][j], e)
  return out
}
const frame = { side: [[], []] }
const standing = make()

export function flopped(pose, flop, { time = 0, slope = 0, speed = 0 }) {
  let i = 0
  while (i < rising.length - 2 && flop.rise > rising[i + 1][0]) i++
  const [t0, a] = rising[i],
    [t1, b] = rising[i + 1]
  key(frame, a, b, clamp((flop.rise - t0) / (t1 - t0)))
  const lying = 1 - smooth(0.05, 0.3, flop.rise)
  // The slap: he bounces once, the heels kick up, the arms shoot forward.
  const t = flop.age,
    kick = sin(min(PI, t * 5.4)) * Math.exp(-1.3 * t) * clamp(flop.hit / 6, 0.3, 1.2)
  const bounce = Math.exp(-7 * t) * Math.abs(sin(t * 15)) * 0.13 * clamp(flop.hit / 6, 0.4, 1.3)
  const rattle = clamp(speed / 7) * lying
  pose.drop = frame.high + bounce + 0.012 * rattle * sin(time * 37) - STAND
  pose.sway = 0
  pose.pelvis[0] = frame.tilt + slope * smooth(0.2, 1, -frame.tilt)
  pose.pelvis[1] = 0
  pose.pelvis[2] = lying * (0.03 * rattle * sin(time * 23) + 0.05 * kick)
  pose.torso[0] = frame.back + lying * 0.22 * kick
  pose.torso[1] = 0.05 * rattle * sin(time * 19)
  pose.torso[2] = 0
  // Helmet up while sliding, then down with a clunk.
  pose.head[0] = frame.head + lying * (0.42 * smooth(0.3, 3, speed) - 0.36 * smooth(0.12, 0.34, flop.still))
  pose.head[1] = lying * 0.5 * smooth(0.12, 0.4, flop.still)
  pose.head[2] = 0
  for (let n = 0; n < 2; n++) {
    const s = n * 2 - 1,
      f = frame.side[n]
    const mine = kick * (n ? 1 : 0.82)
    pose.thigh[n][0] = f[0] - lying * 0.16 * mine
    pose.thigh[n][1] = -s * 0.05
    pose.thigh[n][2] = s * (f[1] + lying * 0.08 * mine)
    pose.calf[n] = f[2] - lying * 1.25 * mine
    pose.boot[n][0] = f[3] - lying * 0.2 * mine
    pose.boot[n][1] = -s * 0.1
    pose.boot[n][2] = 0
    pose.upper[n][0] = f[4] + lying * 0.05 * rattle * sin(time * 29 + n * 2)
    pose.upper[n][1] = s * 0.1
    pose.upper[n][2] = s * (f[5] + lying * 0.3 * mine)
    pose.fore[n][0] = f[6]
    pose.fore[n][1] = 0
    pose.fore[n][2] = s * f[7]
    pose.hand[n][0] = -0.1
    pose.hand[n][1] = s * 0.18
    pose.hand[n][2] = 0
  }
  if (flop.rise > 0.82) {
    blend(pose, onFoot(standing, { time }), smooth(0.82, 1, flop.rise))
    pose.drop += 0.085 * sin(PI * (flop.rise - 0.82) / 0.18)
  }
  return pose
}
// A jump on foot. Standing it is a two-footed spring; at a run one knee drives
// and the other leg trails. `fall` turns from -1 going up to 1 coming down.
const arc = make()
export function springing(pose, amount, { fall = 0, pace = 0, side = 0, time = 0 }) {
  if (amount < 0.002) return pose
  const run = smooth(1.5, 5, pace),
    up = smooth(0.5, -0.9, fall),
    down = smooth(0.1, 0.95, fall)
  arc.drop = arc.sway = 0
  arc.pelvis[0] = -0.06 - 0.1 * run * up
  arc.pelvis[1] = arc.pelvis[2] = 0
  arc.torso[0] = -0.05 - 0.12 * down
  arc.torso[1] = (side ? -1 : 1) * 0.14 * run * (1 - down)
  arc.torso[2] = 0
  arc.head[0] = 0.12 - 0.3 * down
  arc.head[1] = arc.head[2] = 0
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1,
      lead = i === side ? 1 : 0,
      sway = 0.05 * sin(time * 9 + i * 2)
    // Split in the air at a run, both feet reaching for the ground at the end.
    const split = lead ? 1.12 : -0.52,
      bent = lead ? -1.35 : -0.72
    const crouch = 0.5 - 0.42 * up
    arc.thigh[i][0] = mix(mix(crouch, split, run), 0.42 + 0.16 * lead * run, down) + sway * 0.4
    arc.thigh[i][1] = -s * 0.05
    arc.thigh[i][2] = s * (0.07 + 0.05 * (1 - run))
    arc.calf[i] = mix(mix(-0.72 + 0.6 * up, bent, run), -0.38 - 0.1 * lead, down)
    arc.boot[i][0] = mix(mix(-0.62, lead ? -0.1 : -0.8, run), 0.1, down)
    arc.boot[i][1] = -s * 0.07
    arc.boot[i][2] = 0
    // Arms throw up with the jump, then spread for balance.
    arc.upper[i][0] = mix(mix(1.5, lead ? -0.55 : 1.15, run), 0.35, down)
    arc.upper[i][1] = s * 0.15
    arc.upper[i][2] = s * (mix(0.42, 0.95, down) + sway)
    arc.fore[i][0] = mix(mix(0.5, 1.15, run), 0.62, down)
    arc.fore[i][1] = s * 0.08
    arc.fore[i][2] = 0
    arc.hand[i][0] = 0.05
    arc.hand[i][1] = s * 0.2
    arc.hand[i][2] = 0
  }
  return blend(pose, arc, min(1, amount))
}
// Knees to the chest, chin down, hands on the shins.
const ball = make()
export function curled(pose, amount) {
  if (amount < 0.002) return pose
  ball.drop = ball.sway = 0
  ball.pelvis[0] = 0.1
  ball.pelvis[1] = ball.pelvis[2] = 0
  ball.torso[0] = -0.62
  ball.torso[1] = ball.torso[2] = 0
  ball.head[0] = -0.46
  ball.head[1] = ball.head[2] = 0
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1
    ball.thigh[i] = [1.82, -s * 0.05, s * 0.1]
    ball.calf[i] = -2.12
    ball.boot[i] = [-0.3, 0, 0]
    ball.upper[i] = [0.86, s * 0.1, s * 0.16]
    ball.fore[i] = [1.02, s * 0.08, -s * 0.12]
    ball.hand[i] = [0.2, s * 0.2, 0]
  }
  return blend(pose, ball, min(1, amount))
}

// Knees soak up the last of the descent.
export const absorb = (t) =>
  Math.min(0.3, 0.052 * t.sink) * sin(PI * clamp(t.age / 0.62) ** 0.62)

// Six pulls bring the canopy in. How far out each hand is, 0 at the belt.
const PULLS = 6
function haul(phase) {
  const u = frac(phase)
  return u < 0.4 ? smooth(0, 0.4, u) : 1 - smooth(0.4, 1, u)
}
// Arms and back for the time after a landing: steering up to the last step,
// then hand over hand, then the bundle over the shoulder into the container.
const arms = make()
// Both arms up, two hops: he has hit the target.
export function gleeful(pose, t, time) {
  const g = t.glee ?? 0,
    k = smooth(0.02, 0.16, g) * (1 - smooth(0.84, 1, g))
  if (k <= 0) return pose
  const pump = sin(time * 10)
  pose.torso[0] = mix(pose.torso[0], 0.1, k)
  pose.torso[1] = mix(pose.torso[1], 0.12 * sin(time * 5), k)
  pose.head[0] = mix(pose.head[0], 0.24, k)
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1
    pose.upper[i][0] = mix(pose.upper[i][0], 2.62 + 0.2 * pump, k)
    pose.upper[i][1] = mix(pose.upper[i][1], 0, k)
    pose.upper[i][2] = mix(pose.upper[i][2], s * 0.42, k)
    pose.fore[i][0] = mix(pose.fore[i][0], 0.42 - 0.3 * pump, k)
    pose.fore[i][1] = mix(pose.fore[i][1], 0, k)
    pose.fore[i][2] = mix(pose.fore[i][2], 0, k)
    pose.hand[i][0] = mix(pose.hand[i][0], 0.1, k)
  }
  return pose
}
export function packing(pose, t, time) {
  const ready = smooth(0.45, 1, t.fall)
  if (ready <= 0) return pose
  const work = ready * (1 - smooth(0.78, 1, t.stow)),
    lift = smooth(0.02, 0.36, t.stow) * (1 - smooth(0.74, 0.98, t.stow)),
    tuck = sin(PI * clamp((t.stow - 0.36) / 0.4)) ** 2
  const reach = [0, 1].map((i) => mix(haul(t.pull * PULLS + i * 0.5), 0.22, smooth(0.94, 1, t.pull)))
  const twist = (reach[0] - reach[1]) * 0.17 * (1 - lift)
  arms.drop = pose.drop - 0.05 * (1 - lift) - 0.014 * sin(t.pull * PULLS * 2 * PI)
  arms.sway = pose.sway
  arms.pelvis = [pose.pelvis[0] - 0.05, pose.pelvis[1] + twist * 0.35, pose.pelvis[2]]
  arms.torso = [mix(-0.27, 0.05, lift), twist - 0.3 * lift, 0.05 * lift]
  arms.head = [mix(-0.2, 0.05, lift), -twist * 0.8 - 0.12 * lift, 0]
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1,
      r = reach[i]
    // The right hand carries the bundle up and over; the left keeps hold of
    // the harness and then pulls the flap shut.
    const over = i ? lift : 0,
      hold = i ? 0 : lift
    arms.upper[i][0] = mix(mix(0.1, 1.12, r), i ? 2.5 - 0.16 * tuck : 0.5, i ? over : hold)
    arms.upper[i][1] = s * mix(0.5, i ? 0.5 : 0.75, i ? over : hold)
    arms.upper[i][2] = s * mix(0.1, i ? 0.36 : 0.12, i ? over : hold)
    arms.fore[i][0] = mix(mix(1.72, 0.42, r), i ? 2.02 + 0.2 * tuck : 1.85, i ? over : hold)
    arms.fore[i][1] = s * 0.1
    arms.fore[i][2] = -s * 0.06
    arms.hand[i][0] = 0.1
    arms.hand[i][1] = s * 0.3
    arms.hand[i][2] = 0
    arms.thigh[i] = pose.thigh[i]
    arms.calf[i] = pose.calf[i]
    arms.boot[i] = pose.boot[i]
  }
  // Only the upper body leans; the boots were already solved for the hips.
  arms.pelvis = pose.pelvis
  arms.drop = pose.drop
  return blend(pose, arms, work)
}

// Move `a` towards `b`.
export function blend(a, b, k) {
  const lerp = (x, y) => {
    for (let i = 0; i < x.length; i++)
      if (typeof x[i] === 'number') x[i] += (y[i] - x[i]) * k
      else lerp(x[i], y[i])
  }
  a.drop += (b.drop - a.drop) * k
  a.sway += (b.sway - a.sway) * k
  for (const n of ['pelvis', 'torso', 'head', 'thigh', 'calf', 'boot', 'upper', 'fore', 'hand']) lerp(a[n], b[n])
  return a
}
