import * as T from 'three'
import { clamp, mix, smooth } from './world.js'
import { HIP, SOLE, STAND, leg } from './gait.js'

// The body on a snowboard, on skis and in the seat of a chairlift. As on foot
// the boots come first: they are fixed to what he rides, and hips and knees are
// solved from wherever the pelvis is. Hands are put where they belong the same
// way: on the poles, out for balance, or down on the edge of the board.
//
// Everything is in the frame of the board: -z is its nose, y up out of its deck,
// the snow 0.96 m under the origin. On the board he stands regular, left foot
// forward, so he faces the right-hand edge.
const { sin, cos, tan, PI, abs, acos, hypot, max, min } = Math
export const DECK = 0.055 // soles over the snow, on a board
export const FEET = 0.255, HEEL_X = -0.079, DUCK = 0.2
const PLATE = 0.07, // and on skis, in hard boots
  UPPER = 0.302,
  FORE = 0.345, // from the elbow to the palm
  CHEST = [0.176, 0.365],
  WAIST = 0.081
const solved = {}
const bell = (a, b, c, d, t) => smooth(a, b, t) * smooth(d, c, t)

// Undo a turn about X, then Y, then Z.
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
// Out of the frame of a board that is itself turned: pitch (nose up), yaw
// (nose right) and roll (right edge down).
function on(deck, x, y, z) {
  let t = x * cos(deck.roll) + y * sin(deck.roll)
  y = y * cos(deck.roll) - x * sin(deck.roll)
  x = t
  t = y * cos(deck.pitch) - z * sin(deck.pitch)
  z = z * cos(deck.pitch) + y * sin(deck.pitch)
  y = t
  t = x * cos(deck.yaw) - z * sin(deck.yaw)
  z = z * cos(deck.yaw) + x * sin(deck.yaw)
  return [deck.x + t, deck.y + y, deck.z + z]
}
export const plank = () => ({ x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 })
const lay = (o, x, y, z, pitch = 0, yaw = 0, roll = 0) => Object.assign(o, { x, y, z, pitch, yaw, roll })

// Direct the knee independently of the endpoint. Rotating the whole leg
// about the hip/ankle line keeps the heel fixed as the rider's hips steer.
const axis = new T.Vector3(),
  pivot = new T.Quaternion(),
  chain = new T.Quaternion(),
  desired = new T.Quaternion(),
  angle = new T.Euler(),
  axes = new T.Matrix4(),
  across = new T.Vector3()
function store(target, q, order) {
  angle.setFromQuaternion(q, order)
  target[0] = angle.x
  target[1] = angle.y
  target[2] = angle.z
}
// Both anchors share one pelvis. Keep each leg in a comfortable range
// before solving the angles, including when one ski is higher on the slope
// or a grab has pulled the nose up against the leading leg.
const joint = new T.Vector3()
function balance(pose, feet) {
  pivot.setFromEuler(angle.set(...pose.pelvis, 'XYZ'))
  let lower = -Infinity, upper = Infinity
  for (let i = 0; i < 2; i++) {
    const [x, y, z] = feet[i]
    joint.set((2 * i - 1) * HIP[0], HIP[1], 0).applyQuaternion(pivot)
    const flat = (x - pose.sway - joint.x) ** 2 + (z - pose.slide - joint.z) ** 2,
      centre = y - joint.y
    lower = max(lower, centre + Math.sqrt(max(0.055 ** 2, 0.292 ** 2 - flat)))
    upper = min(upper, centre + Math.sqrt(max(0, 0.819 ** 2 - flat)))
  }
  pose.drop = clamp(pose.drop, lower, upper)
}
function step(pose, i, [x, y, z], deck, yaw, twist) {
  const s = i * 2 - 1,
    [dx, dy, dz] = within(pose.pelvis, x - pose.sway, y - pose.drop, z - pose.slide)
  axis.set(dx - s * HIP[0], dy - HIP[1], dz)
  leg(solved, axis.x, axis.y, axis.z)
  chain.setFromEuler(angle.set(solved.swing, 0, solved.spread, 'ZXY'))
  chain.premultiply(pivot.setFromAxisAngle(axis.normalize(), twist))
  store(pose.thigh[i], chain, 'ZXY')
  pose.calf[i] = solved.knee
  chain.multiply(pivot.setFromEuler(angle.set(solved.knee, 0, 0)))
  chain.premultiply(pivot.setFromEuler(angle.set(...pose.pelvis, 'XYZ')))
  desired.setFromEuler(angle.set(deck.pitch, -deck.yaw, -deck.roll, 'YXZ'))
  desired.multiply(pivot.setFromEuler(angle.set(0, yaw, 0)))
  store(pose.boot[i], chain.invert().multiply(desired), 'XYZ')
}
// Bank the shoulders less than the feet. This is a turn around the board's
// long axis no matter how far the pelvis has rotated across the deck.
function counter(pose, bank) {
  pivot.setFromEuler(angle.set(...pose.pelvis, 'XYZ'))
  chain.setFromEuler(angle.set(...pose.torso, 'XYZ')).premultiply(pivot)
  chain.premultiply(desired.setFromEuler(angle.set(0, 0, bank)))
  store(pose.torso, chain.premultiply(pivot.invert()), 'XYZ')
}
// Stabilize gaze in a carve. Preserve a little follow-through at the neck.
function look(pose, bank, yaw, weight) {
  chain.setFromEuler(angle.set(...pose.pelvis, 'XYZ'))
  chain.multiply(pivot.setFromEuler(angle.set(...pose.torso)))
  desired.setFromEuler(angle.set(-0.08, yaw, bank, 'ZYX')).premultiply(chain.invert())
  pivot.setFromEuler(angle.set(...pose.head, 'XYZ')).slerp(desired, weight)
  store(pose.head, pivot, 'XYZ')
}
// Bring the reaching shoulder round with the palm. Solve the smallest turn
// of the ribcage about the waist that leaves a little bend in the elbow.
function reachFor(pose, i, [x, y, z], k) {
  const [dx, dy, dz] = within(pose.pelvis, x - pose.sway, y - pose.drop, z - pose.slide)
  axis.set(dx, dy - WAIST, dz)
  chain.setFromEuler(angle.set(...pose.torso, 'XYZ'))
  joint.set((2 * i - 1) * CHEST[0], CHEST[1], 0).applyQuaternion(chain)
  const a = joint.length(), b = axis.length(),
    limit = acos(clamp((a * a + b * b - 0.616 ** 2) / (2 * a * b), -1, 1)),
    extra = joint.angleTo(axis) - limit
  if (extra <= 0) return
  axis.crossVectors(joint, axis).normalize()
  chain.premultiply(pivot.setFromAxisAngle(axis, min(extra, 1.10) * smooth(0.28, 0.96, k)))
  store(pose.torso, chain, 'XYZ')
}
// An arm to a point in the same frame, all the way or part of it.
function hold(pose, i, [x, y, z], k = 1, bent = 0) {
  const s = i * 2 - 1
  let [dx, dy, dz] = within(pose.pelvis, x - pose.sway, y - pose.drop, z - pose.slide)
  ;[dx, dy, dz] = within(pose.torso, dx, dy - WAIST, dz)
  dx -= s * CHEST[0]
  dy -= CHEST[1]
  const u = pose.upper[i], f = pose.fore[i]
  if (k < 1) {
    // Interpolate the palm through space before solving the elbow, so
    // changing the grip cannot flip the arc round a shoulder.
    joint.set(0, -UPPER - FORE * cos(f[0]), -FORE * sin(f[0])).applyEuler(angle.set(...u, 'ZXY'))
    dx = mix(joint.x, dx, k)
    dy = mix(joint.y, dy, k)
    dz = mix(joint.z, dz, k)
  }
  const far = clamp(hypot(dx, dy, dz), 0.2, (UPPER + FORE) * 0.995),
    a = acos(clamp((UPPER ** 2 + far ** 2 - FORE ** 2) / (2 * UPPER * far), -1, 1)),
    e = acos(clamp((UPPER ** 2 + FORE ** 2 - far ** 2) / (2 * UPPER * FORE), -1, 1))
  // Elbows point out, down and slightly back, even if the hand crosses
  // the chest. Build the bend plane first to avoid an elbow flipping up.
  axis.set(-dx, -dy, -dz).normalize()
  joint.set(s * (0.52 + bent), -0.97, 0.67)
  across.crossVectors(axis, joint).normalize()
  joint.crossVectors(across, axis)
  chain.setFromRotationMatrix(axes.makeBasis(across, axis, joint))
  chain.multiply(pivot.setFromEuler(angle.set(-a, 0, 0)))
  store(u, chain, 'ZXY')
  f[0] = PI - e
  f[1] = f[2] = 0
}
// Where a hand goes for a grab: which hand (0 left, 1 right), the point it holds
// on the board (x across, z along), and what the board does: pitch, yaw, roll,
// and how far it is pulled up. Front hand is left. Heel edge is -x.
const BOARD_GRABS = {
  Indy: { hands: [[1, 0.13, 0.05]], roll: -0.12 },
  'Nose grab': { hands: [[0, 0.02, -0.72]], pitch: 0.42, slide: 0.1 },
  Japan: { hands: [[0, 0.13, -0.14]], roll: 0.5, yaw: 0.35, pitch: -0.18 },
  Mute: { hands: [[0, 0.13, -0.04]], roll: -0.1, yaw: 0.1 },
  Crail: { hands: [[1, 0.12, -0.42]], pitch: 0.2, roll: -0.15 },
  'Tail grab': { hands: [[1, 0.02, 0.72]], pitch: -0.42, slide: -0.1 },
  Stalefish: { hands: [[1, -0.13, 0.06]], roll: 0.34, yaw: -0.25, back: 1, seat: -0.077 },
  Melon: { hands: [[0, -0.134, -0.145]], roll: 0.43, yaw: -0.19, pitch: 0.24, slide: 0.055, back: 1, hip: -0.32, seat: -0.178 },
  Method: { hands: [[0, -0.13, -0.1]], roll: 0.85, yaw: 0.55, back: 1.6 },
  'Rocket air': { hands: [[0, -0.05, -0.7], [1, 0.07, -0.68]], pitch: 0.4, slide: 0.13, seat: -0.23, hip: -0.42 },
}
// The same on skis: hand, which ski, and where on it. `cross` lays the skis over
// each other.
const SKI_GRABS = {
  Safety: { hands: [[1, 1, 0.08, 0.04]], roll: 0.12 },
  'Nose grab': { hands: [[1, 1, 0.02, -0.66]], pitch: 0.5 },
  Blunt: { hands: [[1, 1, 0.05, 0.62]], pitch: -0.45, cross: 0.12 },
  Mute: { hands: [[1, 0, 0.0, -0.32]], cross: 0.34, pitch: 0.1 },
  // The ski version of Melon catches the outside edge just behind the heel.
  Melon: { hands: [[1, 1, 0.05, 0.29]], pitch: -0.24, roll: -0.29 },
  Stale: { hands: [[1, 0, 0.04, 0.24]], cross: 0.15, pitch: -0.1 },
  'Tail grab': { hands: [[0, 0, -0.04, 0.68]], pitch: -0.5, cross: 0.1 },
  Japan: { hands: [[0, 1, -0.05, 0.2]], cross: 0.4, roll: 0.3, pitch: -0.12 },
  // Keep the old mirrored pose available by name.
  'Mute left': { hands: [[0, 1, 0.0, -0.32]], cross: -0.34, pitch: 0.1 },
  Critical: { hands: [[0, 1, 0.0, -0.6]], cross: -0.3, pitch: 0.42 },
  'Truck driver': { hands: [[0, 0, 0, -0.66], [1, 1, 0, -0.66]], pitch: 0.55 },
}

// Lay the whole Method over about the rider's centre of mass. Rotate the
// pelvis and deck together after IK so the palm and bindings stay pinned.
function layOutMethod(pose, amount) {
  const d = pose.deck, centre = -0.30
  pivot.setFromEuler(angle.set(-0.31 * amount, -1.32 * amount, -1.65 * amount, 'YZX'))
  joint.set(pose.sway, pose.drop - centre, pose.slide).applyQuaternion(pivot)
  pose.sway = joint.x
  pose.drop = joint.y + centre
  pose.slide = joint.z
  chain.setFromEuler(angle.set(...pose.pelvis, 'XYZ')).premultiply(pivot)
  store(pose.pelvis, chain, 'XYZ')
  joint.set(d.x, d.y - centre, d.z).applyQuaternion(pivot)
  chain.setFromEuler(angle.set(d.pitch, -d.yaw, -d.roll, 'YXZ')).premultiply(pivot)
  angle.setFromQuaternion(chain, 'YXZ')
  lay(d, joint.x, joint.y + centre, joint.z, angle.x, -angle.y, -angle.z)
}

// On a snowboard. `crouch` 0 to 1, `lean` in radians (right, on his toes, is
// positive), `rel` how far to the right of the nose he is going.
export function riding(pose, o) {
  const { crouch = 0.2, give = 0, edge = 0, lean = 0, air = 0, rise = 0, grab = '', held = 0, tweak = 0, wind = 0, spin = 0, brake = 0, slide = 0, wobble = 0, tuck = 0, reach = 0, load = 0, time = 0, back = false, speed = 0, stroke = null, rel = 0 } = o
  const sway = 0.02 * sin(time * 1.7) * smooth(6, 0, speed),
    shake = wobble * sin(time * 17) * 0.35,
    low = clamp(crouch, -0.1, 1),
    front = -(o.facing ?? (back ? -1 : 1)),
    heel = max(0, -edge) + 0.9 * brake * (rel > 0 ? 1 : 0),
    toe = max(0, edge) + 0.9 * brake * (rel > 0 ? 0 : 1),
    g = grab ? BOARD_GRABS[grab] : null,
    k = g ? (o.compact ?? smooth(0, 0.2, held)) : 0,
    deep = 0.82 + 0.3 * tweak,
    // Catch the heel edge first. Stretch out around mid-air, then bring
    // the tail back down while the glove still holds the same spot.
    elapsed = o.airtime ?? held, left = o.left ?? elapsed,
    method = grab === 'Method' ? k * smooth(0.12, 0.36, held) * (0.78 + 0.22 * tweak) *
      smooth(0.11, 0.47, min(elapsed, left) / max(0.01, elapsed + left)) : 0
  const deck = (pose.deck ??= plank()),
    press = o.press ?? 0,
    rail = o.rail ?? 0, side = o.slideSide ?? 0,
    fold = (o.inversion ?? 0) * (1 - k),
    cork = (o.cork ?? 0) * (1 - k),
    straight = (o.straight ?? 0) * (1 - k),
    stride = stroke ? bell(0, 0.2, 0.71, 1, stroke.u) : 0,
    drive = stroke ? bell(0.16, 0.57, 0.67, 0.97, stroke.u) : 0
  // Off the snow the tail is stamped down first and the nose comes up. Then he
  // draws the board up under him, and grabs turn it.
  const ollie = 0.34 * rise * bell(-0.02, 0.05, 0.12, 0.42, o.airtime ?? 1)
  lay(
    deck,
    -0.14 * (g?.back ?? 0) * k - 0.13 * method,
    -STAND + 0.08 * k + 0.12 * straight,
    k * (g?.slide ?? 0) + 0.15 * method,
    (ollie + 0.19 * straight) * -front + k * (g?.pitch ?? 0) * deep - 0.18 * method,
    k * (g?.yaw ?? 0) * deep - 0.39 * front * straight + 0.18 * method,
    k * (g?.roll ?? 0) * deep - 0.14 * straight + 0.11 * method,
  )
  // A laid-out Method is airborne. Check snow clearance once the deck
  // has its final orientation. A grounded board needs support before IK.
  if (!method) o.settle?.(deck)
  const pressure = o.pressure ?? 0,
    sitting = smooth(0.08, 0.78, -lean) * (1 - air),
    lead = clamp(edge - lean, -0.75, 0.75) * smooth(2, 8, speed) * (1 - air),
    drop = -0.065 * stride - mix(0.08, 0.485, max(0, low)) + 0.042 * reach - 0.053 * pressure - 0.041 * sitting * (1 - load) - 0.083 * abs(press) - 0.067 * slide - 0.105 * fold,
    // On his heels he sits down over them, on his toes the knees go in and the
    // hips stay over the board.
    out = -0.093 - 0.09 * low - 0.036 * heel - 0.035 * toe + 0.035 * lead
  pose.sway = mix(out + shake * 0.12, g?.seat ?? (g?.back ? 0.055 * g.back : -0.17), k)
  pose.drop = mix(clamp(drop - give, -0.62, -0.03) + DECK, g?.hip ?? (g?.back ? -0.46 : -0.5), k)
  // Stack the hips over the loaded binding. The trailing leg lengthens,
  // the board travels underneath the rider and the shoulders counter it.
  pose.slide = front * (0.018 + 0.05 * tuck - 0.08 * load + 0.045 * abs(lead) + 0.061 * sitting - 0.047 * pressure) + 0.036 * side + front * (0.091 * stride - 0.048 * drive) - 0.234 * press
  // Turned across the board, opened towards the way he goes.
  const open = (mix(0.31, 0.18, air) + 0.62 * stride) * -front + clamp(-rel * 0.5, -0.6, 0.6) * brake
  const bend = 0.23 * stride + 0.1 * press + 0.24 * (o.absorb ?? 0) + mix(0.1, 0.66, max(0, low)) + 0.25 * tuck - 0.16 * reach + 0.16 * toe - 0.05 * heel + 0.24 * fold
  pose.pelvis[0] = 0
  pose.pelvis[1] = -PI / 2 + open + 0.28 * wind - 0.1 * lead + 0.18 * front * straight
  pose.pelvis[2] = front * (0.072 * (pressure - abs(lead)) - 0.112 * sitting)
  const feet = [-FEET, FEET].map((z) => on(deck, HEEL_X, SOLE + DECK, z))
  // Unclip the trailing foot only. Plant it on the heel side, drive
  // backwards while the board accelerates, then lift it over the binding.
  // Move the ankle before solving hip reach so the planted boot stays put.
  const backFoot = front < 0 ? 1 : 0
  if (stroke) {
    const p = feet[backFoot], u = stroke.u,
      raised = 0.096 * bell(0, 0.10, 0.13, 0.23, u) + 0.156 * bell(0.57, 0.73, 0.81, 0.99, u)
    p[0] -= 0.24 * stride
    p[1] += raised - DECK * stride
    p[2] -= (backFoot ? 1 : -1) * (0.035 * stride - 0.346 * drive)
  }
  balance(pose, feet)
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1,
      yaw = -PI / 2 - s * DUCK + (i === backFoot ? stride * s * 1.61 : 0),
      twist = s * (0.16 + 0.09 * low + 0.16 * sitting + 0.11 * k) + 0.38 * open + 0.08 * lead + 0.12 * sitting * front
    step(pose, i, feet[i], deck, yaw, twist + (i ? 0.12 : 0.59) * method)
  }
  const breath = 0.02 * sin(time * 2.1),
    // His back stays nearer to upright than the board does.
    square = clamp(lean, -1, 1)
  pose.torso[0] = mix(-bend + breath + 0.22 * max(0, square) - 0.22 * max(0, -square), g?.back ? 0.33 : -1.06, k)
  pose.torso[1] = 0.66 * open - 0.25 * lead + 0.65 * wind + 0.18 * clamp(spin / 8, -1, 1) + sway + (g?.back ? 0.3 * k : 0) + 0.38 * side - 0.34 * front * straight
  pose.torso[2] = -0.1 * -front * max(0, low) + shake + 0.12 * side + 0.21 * press - 0.16 * front * load * -1 * 0.5 + 0.32 * cork
  counter(pose, square * (square > 0 ? 0.94 : 0.66))
  if (k) for (const [i, x, z] of g.hands) reachFor(pose, i, on(deck, x, 0.03, z), k)
  // He looks where he is going, over the leading shoulder.
  pose.head[0] = bend * 0.67 + 0.035 - (g?.back ? 0.66 : 0.2) * k - 0.14 * square
  pose.head[1] = -front * mix(0.95, 0.7, air) - 0.5 * wind + 0.35 * clamp(spin / 8, -1, 1) + front * 0.78 * stride
  pose.head[2] = 0.14 * square - 0.06 * lead - 0.14 * cork
  look(pose, 1.04 * square, -0.19 * edge - 0.13 * lead, 0.74 * (1 - air) * (1 - brake) * smooth(0, -0.85, front))
  // Hands low over nose and tail, wider the less certain it is, thrown up as he jumps.
  const wide = 0.49 + 0.13 * (o.absorb ?? 0) + 0.19 * max(air, wobble) - 0.13 * tuck + 0.16 * pressure + 0.115 * rail + 0.07 * abs(press) - 0.33 * fold,
    lift = 0.2 * reach + 0.18 * air * (1 - k) - 0.14 * (o.squash ?? 0) - 0.2 * max(0, low) - 0.22 * load + 0.18 * rail - 0.23 * fold
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1,
      flap = 0.05 * sin(time * 2.3 + i * 2) * smooth(2, 9, speed) + shake * 0.3 * s
    hold(pose, i, [
      0.055 + 0.03 * toe - 0.02 * heel + 0.05 * air + s * (0.14 * lead + 0.13 * wind - front * (0.21 - 0.08 * edge + 0.19 * straight) + 0.23 * side),
      pose.drop + 0.14 + lift + flap + 0.18 * s * square + 0.15 * s * lead + pressure * 0.13 - 0.072 * sitting + s * (0.23 * press + 0.12 * front * drive + 0.31 * cork + 0.18 * front * straight),
      pose.slide + s * (wide - 0.21 * straight) - 0.2 * wind * s + 0.08 * s * load + (0.31 * drive - 0.16 * stride) * s + 0.13 * cork,
    ], 1, 0.45)
    pose.hand[i][0] = 0.1 * (1 - k)
    pose.hand[i][1] = s * 0.2
    pose.hand[i][2] = -s * 0.05 * (1 - k)
  }
  if (k) {
    for (const [i, x, z] of g.hands) hold(pose, i, on(deck, x, 0.03, z), k)
    // The other arm flies up and back.
    if (g.hands.length === 1) {
      const i = 1 - g.hands[0][0],
        s = i * 2 - 1
      hold(pose, i, [
        (g.back ? 0.42 : -0.12) - 0.66 * method,
        pose.drop + 0.62 + 0.64 * method,
        s * 0.52 - 0.82 * method,
      ], k, 0.2)
    }
  }
  if (method) {
    layOutMethod(pose, method)
    o.settle?.(deck)
  }
  return pose
}
// On skis: two edges, a pole in either hand. Each ski lies on the snow where it
// is, so that lying over into a turn the inside leg folds and the outside one,
// which carries most of him, stays long.
export function skiing(pose, o) {
  const { crouch = 0.2, give = 0, edge = 0, lean = 0, air = 0, grab = '', held = 0, tweak = 0, wind = 0, spin = 0, brake = 0, slide = 0, wobble = 0, tuck = 0, reach = 0, load = 0, time = 0, back = false, speed = 0, stroke = null, rel = 0, plant = null } = o
  const low = clamp(crouch, -0.1, 1),
    shake = wobble * sin(time * 17) * 0.35,
    g = grab ? SKI_GRABS[grab] : null,
    k = g ? (o.compact ?? smooth(0, 0.2, held)) : 0,
    cork = (o.cork ?? 0) * (1 - k),
    straight = (o.straight ?? 0) * (1 - k),
    deep = 0.82 + 0.3 * tweak,
    tilt = tan(clamp(lean, -0.95, 0.95)),
    reverse = (1 - (o.facing ?? (back ? -1 : 1))) / 2,
    // Feet closer together the harder he lies over, wide when he is unsure.
    half = mix(mix(0.151, 0.125, smooth(0.1, 0.7, abs(lean))), 0.15, max(wobble, slide)) * (1 - 0.12 * air),
    u = stroke?.u ?? 0,
    kick = stroke ? bell(0.12, 0.5, 0.6, 0.92, u) : 0,
    glide = stroke ? (stroke.side > 0 ? 0 : 1) : -1
  const skis = (pose.skis ??= [plank(), plank()])
  // Slow and unsure, or barely braking: tips together, a snowplough.
  const plough = brake * smooth(3.2, 1.2, speed) * 0.22 * (air ? 0 : 1)
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1,
      inside = lean * s > 0 ? 1 : 0,
      pusher = stroke && i !== glide ? 1 : 0
    lay(
      skis[i],
      s * (half + plough * 0.9) + pusher * s * 0.26 * kick,
      -STAND + s * half * tilt * smooth(0, 0.2, abs(lean)) + (pusher ? 0.09 * bell(0.55, 0.72, 0.8, 0.98, u) : 0) + (g ? 0.1 * k : 0) + (0.11 + 0.025 * s) * straight,
      -0.05 * inside * smooth(0.1, 0.6, abs(lean)) + 0.05 * (1 - inside) * smooth(0.1, 0.6, abs(lean)) + pusher * 0.295 * kick + air * 0.03 * s + 0.113 * s * cork,
      0.05 * air * (1 - k) + k * (g?.pitch ?? 0) * deep + 0.12 * s * cork + (0.15 - 0.04 * s) * straight,
      -s * plough * 1.3 + (stroke ? s * (0.1 + 0.32 * (pusher ? bell(0.04, 0.3, 0.75, 1, u) : 0)) * bell(0, 0.15, 0.85, 1, u) : 0) + k * s * -(g?.cross ?? 0) * deep,
      -(s * plough * 0.5) + (pusher ? s * -0.22 * kick : 0) - k * (g?.roll ?? 0) * deep + 0.1 * slide,
    )
  }
  for (let i = 0; i < 2; i++) skis[i].lift = stroke && i !== glide ? 0.09 * bell(0.55, 0.72, 0.8, 0.98, u) : 0
  o.settle?.(...skis)
  const press = o.press ?? 0, rail = o.rail ?? 0, side = o.slideSide ?? 0,
    fold = (o.inversion ?? 0) * (1 - k)
  const pressure = o.pressure ?? 0,
    lead = clamp(edge - lean, -0.7, 0.7) * smooth(2, 9, speed) * (1 - air),
    drop = -mix(0.09, 0.465, max(0, low)) + 0.05 * reach - 0.063 * pressure - 0.093 * fold - 0.055 * slide
  pose.sway = shake * 0.1 + (stroke ? (glide * 2 - 1) * 0.07 * bell(0.1, 0.4, 0.7, 1, u) : 0) + 0.038 * lead + 0.045 * lean * pressure
  pose.drop = mix(clamp(drop - give, -0.6, -0.05), -0.5, k) + PLATE * 0.6
  // Shins against the tongues of the boots: hips stay behind the toes, knees ahead.
  pose.slide = 0.075 - 0.208 * press + 0.26 * max(0, low) - 0.05 * reach + 0.045 * brake - 0.045 * pressure
  const turned = clamp(-rel * 0.62, -0.85, 0.85) * max(brake, 0.35 * smooth(0.1, 0.5, abs(rel))) + 0.22 * edge * smooth(3, 10, speed) * (1 - air)
  const bend = 0.2 * press + 0.29 * (o.absorb ?? 0) + mix(0.24, 0.72, max(0, low)) + 0.62 * tuck - 0.3 * reach + 0.45 * (stroke ? bell(0.12, 0.42, 0.55, 0.95, u) : 0)
  pose.pelvis[0] = -0.3 * bend
  pose.pelvis[1] = turned + 0.3 * wind * -1 + 0.35 * reverse
  pose.pelvis[2] = 0.18 * lean * (1 - air)
  const feet = skis.map((ski) => on(ski, 0, SOLE + PLATE, 0.03))
  balance(pose, feet)
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1
    step(pose, i, feet[i], skis[i], 0, 0.085 * s + 0.29 * lead + 0.18 * lean)
  }
  const breath = 0.015 * sin(time * 2.1),
    square = clamp(lean, -1, 1)
  // Angulation: legs lie over, shoulders stay level.
  pose.torso[0] = mix(-0.7 * bend + breath, g?.hands[0][3] > 0.1 ? 0.19 : -1.04, k)
  pose.torso[1] = 0.55 * turned + (g && g.hands[0][3] > 0.1 ? 1.03 * (g.hands[0][0] ? 1 : -1) * k : 0) - 0.8 * wind + 0.18 * clamp(spin / 8, -1, 1) + 0.4 * reverse + 0.41 * side
  pose.torso[2] = (0.52 + 0.12 * pressure) * square * (1 - air) + shake + (stroke ? 0.06 * (glide * 2 - 1) * -kick : 0) + 0.31 * cork
  pose.head[0] = bend * 0.78 + 0.04 - 0.2 * k
  pose.head[1] = -0.4 * wind * -1 - 0.35 * turned + 0.35 * clamp(spin / 8, -1, 1) + 1.05 * reverse
  pose.head[2] = 0.17 * square * (1 - air)
  if (k) for (const [i, ski, x, z] of g.hands) reachFor(pose, i, on(skis[ski], x, 0.04, z), k)
  look(pose, 1.03 * square, -0.24 * edge, 0.74 * (1 - air) * (1 - brake) * (1 - reverse))
  // Hands ahead of him where he can see them, a little lower and further
  // forward on the outside.
  const thrust = stroke ? smooth(0.18, 0.6, u) * smooth(1, 0.72, u) : 0,
    ready = stroke ? bell(0, 0.12, 0.2, 0.42, u) : 0
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1,
      outer = -square * s,
      touch = plant && plant.side === s ? bell(0, 0.1, 0.16, 0.34, plant.t) : 0,
      flap = 0.02 * sin(time * 2.3 + i * 2) * smooth(2, 9, speed) + shake * 0.3 * s
    const x = s * (mix(0.34, 0.12, tuck) + 0.12 * air + 0.05 * wobble + 0.05 * touch - 0.06 * thrust + 0.12 * (o.absorb ?? 0)),
      y = pose.drop + 0.025 + 0.03 * tuck + 0.085 * air + 0.12 * reach - 0.1 * load - 0.16 * outer + 0.24 * ready - 0.24 * thrust - 0.14 * (o.absorb ?? 0) + 0.1 * touch + flap + 0.19 * press * s,
      z = pose.slide - (mix(0.47, 0.59, tuck) - 0.105 * outer - 0.18 * lead * s + 0.16 * touch + 0.18 * ready - 0.68 * thrust - 0.3 * load + 0.1 * reach)
    hold(pose, i, [x + s * (0.275 * rail - 0.24 * fold + 0.11 * straight), y + 0.17 * rail - 0.12 * fold + s * 0.39 * cork + 0.11 * straight, z + 0.26 * rail - s * 0.27 * side], 1, 0.35 * (1 - tuck))
    pose.hand[i][0] = 0.25 * (1 - k)
    pose.hand[i][1] = s * 0.15
    pose.hand[i][2] = 0
  }
  // Which way the poles point from his fists: trailing, upright when he touches
  // the snow with one, pushed out behind him on the level.
  const poles = (pose.poles ??= [[0, -1, 0], [0, -1, 0]])
  for (let i = 0; i < 2; i++) {
    const s = i * 2 - 1,
      touch = plant && plant.side === s ? bell(0, 0.1, 0.18, 0.34, plant.t) : 0,
      up = max(touch, ready)
    // As the body crosses over the inside ski the outside hand travels
    // with it. Fan that basket back out beyond its binding.
    const outside = max(0, -lean * s),
      lateral = s * (mix(mix(0.22, 0.095, tuck) + 0.14 * air, 0.14, up) + 0.56 * outside + 0.29 * rail),
      down = mix(mix(mix(0.68, 0.12, tuck), 0.35, air), 0.98, up) - 0.2 * thrust - 0.32 * rail,
      roll = lean * 1.08
    poles[i][0] = lateral * cos(roll) + down * sin(roll)
    poles[i][1] = lateral * sin(roll) - down * cos(roll)
    poles[i][2] = mix(mix(0.62, 0.99, tuck), 0.08, up) + 0.3 * thrust
  }
  if (k)
    for (const [i, ski, x, z] of g.hands) hold(pose, i, on(skis[ski], x, 0.04, z), k)
  return pose
}
// On the chair: thighs level, shins hanging with the board on them, hands on
// the bar.
export function seated(pose, { time = 0, board = false }) {
  const swing = 0.05 * sin(time * 1.3)
  // What hangs from his boots.
  pose.poles ??= [[0, -1, 0], [0, -1, 0]]
  for (const o of pose.poles) o.splice(0, 3, 0, -0.35, -0.9)
  lay((pose.deck ??= plank()), 0, -0.665, -0.45, 0, -1.3)
  ;(pose.skis ??= [plank(), plank()]).forEach((o, i) => lay(o, (i * 2 - 1) * 0.13, -0.69, -0.47, 0.12 + swing, 0))
  for (const p of [pose.deck, ...pose.skis]) p.nose = p.tail = 0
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
