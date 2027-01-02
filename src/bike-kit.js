// Full-suspension trail bike. All rigid parts, the rider and their shadows
// follow the same joint matrices, including the two spinning wheels.
import { Builder, CLOTH, PAINT, PLAIN, STEEL, hex } from './build.js'
import { clamp, rng } from './world.js'
import { vec, rotation, place, joint, joints, figures, stride } from './figures.js'
import { contactShade } from './contact-shade.js'
import { axle, radius } from './bikes.js'

const { abs, sin, cos, PI } = Math
const bones = 22,
  crank = 0.166,
  spindle = -0.168,
  bar = 0.348
const jerseys = [0xe14721, 0xffb623, 0x158ea9, 0x1f4163, 0xc0c9b2, 0x217769, 0xe9e4d7, 0xa03a40]
const frames = [0xf39825, 0xed512e, 0xcde350, 0x22729b, 0x408378, 0xa0a4a2]
function kit(id) {
  const r = rng(4173 * id + 73)
  const pick = a => a[Math.floor(r() * a.length)]
  const colors = [
    jerseys[id % jerseys.length],
    pick([0x253041, 0x393c3e, 0x554336, 0x202626]),
    pick(jerseys),
    frames[(5 * id + 1) % frames.length],
    0x1b1c21,
    pick([0xf8f4ea, 0x202a37, 0xffb623, 0x296877, 0x971d29]),
    pick([0xe97713, 0x509cc5, 0xb34629]),
    pick([0xb37756, 0x814934, 0xe2aa82, 0xce8a62]),
    0xe6e4da,
    0x37383d,
    0x989a9d,
    0xc48a45,
    0x141417,
  ].map(hex)
  return { colors, k: 0.95 + 0.1 * r(), girth: 0.93 + 0.14 * r(), pack: r() < 0.42, style: r() }
}

export function bikeModel(detail) {
  const b = new Builder()
  let bone = 0
  const c = (color, shade = 1) => [bone, color, shade]
  const tube = (a, d, r, color, end = r, layer = PAINT, n = detail ? 8 : 5) => b.tube(a, d, r, end, c(color), layer, n)
  const ball = (x, y, z, w, h, l, color, layer = CLOTH) => b.ball(x, y, z, w, h, l, c(color), layer, detail ? 9 : 6)
  const cloth = (a, d, r, color, end) => tube([0, a, 0], [0, d, 0], r, color, end, CLOTH)
  const pedal = [0, 0.35, spindle],
    seat = [0, 0.68, -0.263],
    head = [0, 0.894, 0.357]
  tube(pedal, head, 0.043, 3, 0.055)
  tube(pedal, seat, 0.031, 3)
  tube(seat, [0, 0.96, 0.32], 0.029, 3, 0.036)
  tube(head, [0, 0.99, 0.316], 0.054, 3, 0.045)
  tube(seat, [0, 0.789, -0.299], 0.018, 4)
  ball(0, 0.8, -0.3, 0.078, 0.029, 0.135, 4, PLAIN)
  if (detail) {
    tube([0, 0.61, 0.082], [0, 0.733, 0.195], 0.052, 2, 0.054)
    tube([0, 0.746, 0.201], [0, 0.769, 0.223], 0.055, 8)
    tube([0, 0.497, -0.187], [0, 0.414, -0.041], 0.03, 3)
    tube([-0.084, 0.35, spindle], [0.084, 0.35, spindle], 0.042, 9)
    tube([-0.06, 0.68, -0.26], [0.06, 0.68, -0.26], 0.022, 10)
  }
  for (const wheel of [1, 2]) {
    bone = wheel
    const n = detail ? 40 : 16
    const at = (i, x, r) => [x, r * cos((i * 2 * PI) / n), r * sin((i * 2 * PI) / n)]
    const rings = profile => profile.map(([x, r]) => Array.from({ length: n }, (_, i) => at(i, x, r)))
    // The tyre runs around the X axis. Alternate raised shoulder knobs,
    // rim transfers and the valve make the rotation legible as it slows.
    const tyre = detail
      ? [
          [-0.017, 0.298],
          [-0.032, 0.324],
          [-0.031, 0.346],
          [-0.021, 0.36],
          [0, 0.365],
          [0.021, 0.36],
          [0.031, 0.346],
          [0.032, 0.324],
          [0.017, 0.298],
          [-0.017, 0.298],
        ]
      : [
          [-0.02, 0.29],
          [-0.038, 0.347],
          [0, radius],
          [0.038, 0.347],
          [0.02, 0.29],
          [-0.02, 0.29],
        ]
    b.loft(rings(tyre), (row, i) => {
      const rim = detail && (row === 0 || row === 7)
      const stripe = rim && i % 20 < 3
      return [c(stripe ? 3 : rim ? 9 : 12, i % 2 ? 1 : 0.84), rim ? PAINT : PLAIN]
    })
    tube([-0.069, 0, 0], [0.069, 0, 0], 0.029, 9)
    if (!detail) continue
    for (let i = 0; i < n; i++) {
      const e = i % 2 ? -1 : 1
      tube(at(i, 0.012 * e, 0.361), at(i + 0.31, 0.025 * e, 0.355), 0.009, 4, 0.008, PLAIN, 4)
    }
    for (let j = 0; j < 24; j++) {
      const e = j % 2 ? 1 : -1,
        i = (j * n) / 24
      tube(at(i + (j % 4 < 2 ? 5 : -5), 0.04 * e, 0.022), at(i, 0, 0.302), 0.002, 9, 0.0017, STEEL, 3)
      if (!(j % 4)) tube([0.05, 0, 0], at(i, 0.05, 0.089), 0.008, 10, 0.008, STEEL, 4)
    }
    b.loft(
      rings([
        [0.047, 0.079],
        [0.047, 0.096],
        [0.051, 0.096],
        [0.051, 0.079],
      ]),
      () => [c(10), STEEL],
    )
    tube([-0.052, 0, 0], [-0.067, 0, 0], wheel === 1 ? 0.086 : 0.032, 9, 0.031, STEEL, 16)
  }
  // Rear triangle and drivetrain are hinged at the bottom bracket.
  bone = 3
  for (const e of [-1, 1]) {
    tube([0.063 * e, 0, 0], [0.042 * e, 0.013, 0.447], 0.014, 3, 0.023)
    tube([0.063 * e, 0, 0], [0.043 * e, 0.265, 0.349], 0.015, 3, 0.022)
    tube([0.043 * e, 0.265, 0.349], [0.042 * e, 0.013, 0.447], 0.016, 3)
  }
  if (detail) {
    for (const e of [-1, 1]) tube([-0.076, 0.039 * e, 0], [-0.076, 0.02 + 0.074 * e, 0.447], 0.004, 10, 0.004, STEEL, 4)
    tube([-0.075, 0, 0], [-0.075, -0.105, 0.015], 0.013, 4)
    tube([-0.075, -0.105, 0.015], [-0.075, -0.055, 0.45], 0.004, 9)
  }
  bone = 21
  tube([0, 0, 0], [0, 0.27, 0], 0.017, 11)
  tube([0, 0.06, 0], [0, 0.24, 0], 0.029, 4)
  if (detail) for (let k = 0; k < 6; k++) tube([0, 0.072 + 0.028 * k, 0], [0, 0.083 + 0.028 * k, 0], 0.033, 3)
  // Cockpit. The bar, levers and grips turn with the fork crown.
  bone = 4
  tube([0, 0, -0.028], [0, 0.029, 0.044], 0.023, 4)
  for (const e of [-1, 1]) {
    tube([0, 0.029, 0.044], [e * 0.135, 0.061, 0.046], 0.016, 4, 0.013)
    tube([e * 0.135, 0.061, 0.046], [e * 0.399, 0.061, 0], 0.013, 4)
    tube([e * 0.276, 0.061, 0.022], [e * 0.399, 0.061, 0], 0.018, 9)
    if (detail) {
      b.pipe(
        [
          [e * 0.255, 0.061, 0.023],
          [e * 0.285, 0.023, 0.079],
          [e * 0.354, 0.024, 0.063],
        ],
        0.006,
        c(10),
        STEEL,
        5,
      )
      b.pipe(
        [
          [e * 0.26, 0.05, 0.031],
          [e * 0.13, -0.115, 0.156],
          [-e * 0.056, -0.151, 0.147],
          [0, -0.167, -0.068],
        ],
        0.004,
        c(4),
        PLAIN,
        4,
      )
    }
  }
  bone = 5
  for (const e of [-1, 1]) {
    const x = 0.069 * e
    tube([x, 0, 0], [x, 0.36, 0], 0.025, 4, 0.028)
    tube([x, 0.342, 0], [x, 0.622, 0], 0.019, 11, 0.019, STEEL)
    tube([x, 0.615, 0], [0, 0.675, 0], 0.024, 9, 0.029)
    if (detail) {
      tube([x, 0.18, 0], [x, 0.28, 0], 0.028, 3)
      tube([x, 0.326, 0], [x, 0.348, 0], 0.03, 9)
    }
  }
  tube([-0.068, 0.362, 0], [0.068, 0.362, 0], 0.019, 4)
  bone = 6
  for (const e of [-1, 1]) {
    tube([0.078 * e, 0, 0], [0.092 * e, 0, crank * e], 0.02, 9, 0.014)
    tube([0.088 * e, 0, crank * e], [0.17 * e, 0, crank * e], 0.013, 4)
    if (detail && e < 0)
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * PI) / 5
        tube([-0.075, 0, 0], [-0.075, 0.071 * sin(a), 0.071 * cos(a)], 0.011, 9)
      }
  }
  tube([-0.082, 0, 0], [-0.071, 0, 0], 0.076, 4, 0.076, STEEL, 16)
  // Loose jersey with a two-tone yoke and a long back.
  bone = 7
  const profile = (rows, colors, layer = CLOTH, n = detail ? 14 : 7) => {
    const rings = rows.map(([y, w, d, z = 0]) =>
      Array.from({ length: n }, (_, i) => {
        const t = (-i * 2 * PI) / n
        return [w * cos(t), y, z + d * sin(t)]
      }),
    )
    b.loft(rings, i => [c(...colors[i]), layer], { scale: 12 })
  }
  profile(
    [
      [-0.065, 0.15, 0.123],
      [-0.038, 0.196, 0.142],
      [0.017, 0.19, 0.131],
      [0.085, 0.168, 0.119],
      [0.28, 0.197, 0.137],
      [0.3, 0.204, 0.139],
      [0.384, 0.205, 0.131],
      [0.449, 0.129, 0.095],
      [0.48, 0.077, 0.071],
    ],
    [[1], [0, 0.72], [0], [0], [8], [2], [2], [4]],
  )
  tube([0, 0.404, 0], [0, 0.56, 0], 0.085, 7, 0.076, PLAIN)
  if (detail) {
    b.box(0, 0.29, -0.14, 0.077, 0.09, 0.011, c(8), CLOTH)
    b.box(0, 0.29, -0.148, 0.043, 0.058, 0.009, c(0), CLOTH)
    b.box(0.087, 0.334, 0.122, 0.065, 0.022, 0.009, c(8), CLOTH)
  }
  // Wraparound shell, full chin guard, mirrored goggles and a raised peak.
  bone = 8
  ball(0, -0.025, 0.014, 0.115, 0.135, 0.122, 4, PLAIN)
  ball(0, -0.073, 0.076, 0.092, 0.093, 0.085, 9, PLAIN)
  if (detail) {
    ball(0, -0.142, -0.018, 0.094, 0.051, 0.103, 4, CLOTH)
    tube([0, -0.163, -0.066], [0, -0.176, 0.012], 0.076, 4, 0.067, CLOTH)
  }
  profile(
    [
      [-0.075, 0.12, 0.123, -0.018],
      [-0.01, 0.136, 0.152, -0.018],
      [0.016, 0.139, 0.155, -0.018],
      [0.079, 0.132, 0.14, -0.016],
      [0.118, 0.102, 0.122, -0.012],
      [0.136, 0.076, 0.082],
      [0.147, 0.002, 0.002],
    ],
    [[5], [2], [5], [5], [8], [5]],
    PAINT,
  )
  ball(0, -0.018, 0.091, 0.124, 0.068, 0.078, 4, PLAIN)
  ball(0, -0.015, 0.108, 0.117, 0.05, 0.07, 6, STEEL)
  ball(0, 0.071, 0.143, 0.143, 0.014, 0.107, 5, PAINT)
  for (const e of [-1, 1]) {
    tube([0.093 * e, -0.025, -0.025], [0.071 * e, -0.115, 0.138], 0.041, 5, 0.031)
    if (detail) {
      tube([0.095 * e, -0.036, -0.055], [0.065 * e, -0.155, 0.05], 0.014, 4)
      tube([0.117 * e, -0.023, 0.011], [0.1 * e, 0.06, 0.154], 0.018, 5)
      ball(0.061 * e, 0.118, 0.053, 0.018, 0.012, 0.049, 4, PLAIN)
      ball(0.102 * e, 0.079, -0.081, 0.019, 0.024, 0.034, 4, PLAIN)
    }
  }
  ball(0, -0.116, 0.138, 0.095, 0.042, 0.059, 5, PAINT)
  if (detail) ball(0, -0.12, 0.181, 0.057, 0.021, 0.022, 4, PLAIN)
  bone = 9
  ball(0, 0, -0.022, 0.178, 0.124, 0.131, 1)
  bone = 10
  ball(0, 0.226, -0.144, 0.137, 0.205, 0.085, 9)
  if (detail) {
    ball(0, 0.2, -0.204, 0.096, 0.125, 0.03, 2)
    for (const e of [-1, 1])
      b.pipe(
        [
          [0.142 * e, 0.072, -0.092],
          [0.138 * e, 0.17, 0.077],
          [0.119 * e, 0.36, 0.106],
          [0.117 * e, 0.443, -0.014],
          [0.107 * e, 0.36, -0.142],
        ],
        0.019,
        c(4),
        CLOTH,
        5,
      )
  }
  for (const e of [-1, 1]) {
    bone = e < 0 ? 11 : 16
    cloth(0, 0.1, 0.047, 4, 0.051)
    cloth(0.1, 0.312, 0.051, 1, 0.068)
    cloth(0.286, 0.411, 0.074, 4, 0.081)
    bone++
    ball(0, 0, 0, 0.083, 0.083, 0.087, 4)
    cloth(0.03, 0.145, 0.086, 1, 0.097)
    cloth(0.145, 0.42, 0.097, 1, 0.106)
    if (detail) {
      cloth(0.045, 0.07, 0.09, 2, 0.092)
      b.box(e * 0.079, 0.26, 0, 0.03, 0.13, 0.114, c(1, 0.78), CLOTH)
    }
    bone++
    ball(0, 0.051, -0.009, 0.061, 0.047, 0.145, 4, PLAIN)
    if (detail) {
      b.box(0, 0.02, -0.012, 0.113, 0.029, 0.25, c(9), PLAIN)
      b.box(0, 0.091, 0.027, 0.089, 0.014, 0.038, c(2), CLOTH)
      b.box(0, -0.014, 0, 0.089, 0.018, 0.089, c(3), PAINT)
    }
    bone++
    ball(0, 0.006, 0, 0.08, 0.086, 0.083, 2)
    cloth(0, 0.135, 0.084, 2, 0.073)
    cloth(0.135, 0.154, 0.075, 8, 0.074)
    cloth(0.154, 0.3, 0.073, 0, 0.061)
    bone++
    ball(0, 0, 0, 0.064, 0.069, 0.066, 0)
    cloth(0, 0.223, 0.065, 0, 0.044)
    cloth(0.223, 0.255, 0.046, 2, 0.043)
    ball(0, 0.298, 0, 0.049, 0.069, 0.05, 4)
    if (detail) {
      ball(e * 0.038, 0.301, 0.019, 0.022, 0.046, 0.021, 9)
      cloth(0.244, 0.26, 0.044, 8, 0.044)
    }
  }
  return b
}

// Work up from the contact points. The springs move the frame between the
// two axles. Both boots and hands are constrained to the moving bike.
function pose(data, state, suit) {
  const { id, yaw, pitch, lean, steer, distance, compress, crouch, brake } = state
  const { k, girth, pack, style } = suit
  const base = id * 4 * stride(bones)
  const { frame, limb, hide } = joints(data, base, rotation(pitch, yaw, lean), k, girth)
  const straight = rotation(0, 0, 0),
    steering = rotation(0, steer, 0)
  const x = vec(1, 0, 0)
  const sag = -0.11 * compress - 0.015 * brake
  const rear = vec(0, radius, -axle),
    front = vec(0, radius, axle)
  const bracket = vec(0, 0.35 + sag, spindle),
    stem = vec(0, 0.99 + sag, 0.316)
  const spin = rotation(distance / radius, 0, 0)
  // Rotate the rear stays down to the moving bottom bracket while
  // the rear axle remains fixed over the ground.
  const spanZ = axle + spindle
  const swing = rotation(Math.atan2(0.013, spanZ) - Math.atan2(bracket.y - radius, spanZ), 0, 0)
  const pedals = rotation(state.crank, 0, 0)
  frame(0, vec(0, sag, 0), straight, 1, 1)
  frame(1, rear, spin, 1, 1)
  frame(2, front, steering.clone().multiply(spin), 1, 1)
  frame(3, rear, swing, 1, 1)
  frame(4, stem, steering, 1, 1)
  limb(5, front, stem, 0.675, x.clone().applyQuaternion(steering))
  frame(6, bracket, pedals, 1, 1)
  limb(21, place(rear, swing, 0, 0.265, 0.349), vec(0, 0.74 + sag, 0.055), 0.27, x)
  const forward = clamp(pitch, -0.36, 0.75),
    turn = clamp(steer * 4 - 0.53 * lean, -1, 1)
  const working = abs(sin(state.crank))
  // Hips stay back on a steep descent. On the pump, soften the elbows
  // and fold the legs, while keeping the chest and eyes aimed at the exit.
  const hips = vec(
    0.19 * lean,
    0.35 + sag + k * (0.775 - 0.078 * crouch - 0.077 * working),
    -0.238 - 0.167 * forward - 0.077 * crouch - 0.048 * brake + 0.03 * style,
  )
  const pelvis = rotation(0.14, 0.073 * turn, -0.31 * lean)
  const spine = rotation(0.935 - 0.39 * forward + 0.137 * crouch + 0.08 * style, 0.134 * turn, -0.43 * lean)
  const look = rotation(0.16 - 0.62 * forward + 0.017 * crouch, 0.43 * turn, -0.78 * lean)
  const neck = place(hips, spine, 0, 0.492 * k, 0)
  const head = place(neck, look, 0, 0.112 * k, 0.089 * k)
  frame(7, hips, spine, k, k * girth)
  frame(8, head, look)
  frame(9, hips, pelvis, k, k * girth)
  if (pack) frame(10, hips, spine, k, k * girth)
  else hide(10)
  const span = x.clone().applyQuaternion(spine)
  for (const e of [-1, 1]) {
    const n = e < 0 ? 11 : 16
    const step = place(bracket, pedals, 0.141 * e, 0, crank * e)
    const foot = rotation(-0.09 - forward * 0.27 + 0.143 * e * sin(state.crank), 0.044 * e, 0)
    frame(n + 2, step, foot)
    const ankle = place(step, foot, 0, 0.087 * k, -0.062 * k)
    const socket = place(hips, pelvis, 0.099 * e * k, -0.017, 0)
    const knee = joint(ankle, socket, 0.407 * k, 0.438 * k, vec(e * (0.21 + 0.17 * crouch) + 0.15 * turn, 0, 1))
    limb(n, ankle, knee, 0.41, x)
    limb(n + 1, knee, socket, 0.42, x)
    const shoulder = place(hips, spine, e * 0.189 * k * girth, 0.373 * k, 0.008)
    const hand = place(stem, steering, bar * e, 0.061, 0.009)
    const elbow = joint(shoulder, hand, 0.306 * k, 0.31 * k, vec(e * 0.83, -0.31, -0.73))
    limb(n + 3, shoulder, elbow, 0.3, span)
    limb(n + 4, elbow, hand, 0.298, span)
  }
}

export function bikeFleet(scene, skins, riders, low) {
  const shade = contactShade(2 * riders.length)
  scene.add(shade.mesh)
  const { rows, data, batch, begin, flush } = figures(skins, riders.length, bones)
  batch(bikeModel(false), riders.length, 'Bikes · distant')
  batch(bikeModel(true), riders.length, 'Bikes · close')
  const suits = riders.map(({ id }) => {
    const suit = kit(id)
    const start = id * 4 * stride(bones) + bones * 16
    suit.colors.forEach((color, i) => data.set([...color, 1], start + 4 * i))
    return suit
  })
  return (time, eye) => {
    begin()
    shade.mesh.count = 0
    for (const r of riders) {
      const o = r.at(time, eye, low ? 550 : 1050)
      if (!o) continue
      const d = Math.hypot(eye.x - o.x, eye.y - o.y, eye.z - o.z)
      if (d < 32) {
        shade.wheel(o, r.ground, -axle, d)
        shade.wheel(o, r.ground, axle, d)
      }
      const row = rows[d < (low ? 38 : 64) ? 1 : 0]
      pose(data, o, suits[o.id])
      const i = row.mesh.geometry.instanceCount++
      row.spot.setXYZW(i, o.x, o.y - o.ridge, o.z, 0)
      row.index.setX(i, o.id)
    }
    for (const row of rows) row.mesh.visible = !!row.mesh.geometry.instanceCount
    shade.mesh.visible = !!shade.mesh.count
    shade.flush()
    flush()
  }
}
