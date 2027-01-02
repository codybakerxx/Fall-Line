// The player uses the same light, fabric and joint texture as the trail riders.
// Dimensions in metres, X across the bars, Z through the front wheel.
import { Builder, CLOTH, PAINT, PLAIN, STEEL, hex } from './build.js'

export const colors = [
  0x29303b, 0x415067, 0x147bf3, 0x31c8fb, 0x141920, 0x505b6a, 0x149dea, 0x214ea2,
  0xe4f5ff, 0x353d4d, 0x939da8, 0xdba455, 0x16181b, 0x64ddff, 0x4f5660, 0x20232a,
].map(hex)

// All bike parts precede the fifteen human joints, in pilot.bones order.
export const hip = 14, bones = hip + 15, crank = 0.165, bar = 0.344
const { PI, sin, cos } = Math
const sides = [-1, 1]

export function downhillModel(low = false) {
  const b = new Builder()
  let bone = 0
  const c = (color, shade = 1) => [bone, color, shade]
  const tube = (a, d, r, color, end = r, skin = PAINT, n = 8) => b.tube(a, d, r, end, c(color), skin, n)
  const ball = (x, y, z, w, h, l, color, skin = CLOTH, n = 9) => b.ball(x, y, z, w, h, l, c(color), skin, n)
  const section = (rows, paint, skin = CLOTH, n = 12) => {
    const rings = rows.map(([y, w, d = w, z = 0, x = 0]) =>
      Array.from({ length: n }, (_, i) => {
        const t = -2 * PI * i / n
        return [x + w * cos(t), y, z + d * sin(t)]
      }))
    b.loft(rings, (r, i) => [c(typeof paint === 'function' ? paint(r, i) : paint[r]), skin], { scale: 10 })
  }

  // Monocoque front triangle, low saddle and a shroud under the bottom bracket.
  const bb = [0, 0.35, -0.168], seat = [0, 0.675, -0.262], head = [0, 0.895, 0.357]
  tube(bb, head, 0.044, 2, 0.057, PAINT, 12)
  tube(bb, [0, 0.464, -0.059], 0.048, 0, 0.049)
  tube([0, 0.724, 0.192], head, 0.056, 3, 0.059)
  tube(bb, seat, 0.036, 2, 0.028)
  tube(seat, [0, 0.952, 0.332], 0.029, 2, 0.042)
  tube(head, [0, 0.989, 0.316], 0.053, 3, 0.044)
  tube(seat, [0, 0.774, -0.292], 0.017, 4)
  tube(seat, [0, 0.707, -0.272], 0.026, 1)
  ball(0, 0.789, -0.329, 0.075, 0.029, 0.104, 4, PLAIN)
  ball(0, 0.785, -0.24, 0.042, 0.022, 0.095, 0, PLAIN)
  tube([-0.085, 0.35, -0.168], [0.085, 0.35, -0.168], 0.041, 9)
  for (const e of sides) {
    for (let j = 0; j < 3; j++) {
      const z = 0.1 + 0.027 * j
      tube([e * 0.052, 0.489 + z, z + 0.01], [e * 0.052, 0.573 + z, z - 0.026], 0.007, 8, 0.004)
    }
    tube([e * 0.021, 0.756, -0.291], [e * 0.021, 0.773, -0.345], 0.005, 10)
  }
  // A pair of tabs welded to the top tube hold the shock eye. The pin
  // coincides with the fixed end of the damper through the full stroke.
  for (const e of sides) {
    tube([e * 0.02, 0.818, 0.05], [e * 0.023, 0.748, 0.061], 0.025, 2, 0.015)
    tube([e * 0.02, 0.748, 0.061], [e * 0.039, 0.748, 0.061], 0.018, 9, 0.019)
    tube([e * 0.038, 0.748, 0.061], [e * 0.041, 0.748, 0.061], 0.011, 10, 0.01, STEEL, 6)
  }
  tube([-0.028, 0.748, 0.061], [0.028, 0.748, 0.061], 0.019, 4)
  // Blackwall tyres with staggered knobs, double-walled rims, crossed
  // spokes, freehub and floating rotors. The rim paint breaks up the spin.
  for (bone = 1; bone <= 2; bone++) {
    const n = low ? 36 : 48
    const at = (i, x, r) => [x, r * cos(2 * PI * i / n), r * sin(2 * PI * i / n)]
    const rings = rows => rows.map(([x, r]) => Array.from({ length: n }, (_, i) => at(i, x, r)))
    b.loft(rings([
      [-0.014, 0.288], [-0.018, 0.311], [-0.031, 0.329], [-0.031, 0.345], [-0.019, 0.358],
      [0, 0.361], [0.019, 0.358], [0.031, 0.345], [0.031, 0.329], [0.018, 0.311],
      [0.014, 0.288], [-0.014, 0.288],
    ]), (r, i) => {
      const k = i % (n / 2)
      if (r === 0 || r === 9) return [c(k < 3 ? 2 : k === 4 ? 3 : 1), PAINT]
      return [c((r === 2 || r === 7) && k > 9 && k < 13 ? 11 : r === 10 ? 4 : 12, i % 2 ? 1 : 0.8), PLAIN]
    })
    tube([-0.069, 0, 0], [0.069, 0, 0], 0.023, 2)
    for (let i = 0; i < n; i++) {
      const e = i % 2 ? -1 : 1
      tube(at(i, 0.027 * e, 0.352), at(i + 0.23, -0.005 * e, 0.361), 0.009, 15, 0.006, PLAIN, 4)
      if (!low) tube(at(i, -0.03 * e, 0.35), at(i + 0.19, -0.02 * e, 0.357), 0.007, 9, 0.007, PLAIN, 4)
    }
    for (let j = 0; j < 28; j++) {
      const i = j * n / 28, x = (j % 2 ? 1 : -1) * 0.04
      tube(at(i + n * (j % 4 < 2 ? 0.118 : -0.118), x, 0.024), at(i, 0, 0.291), 0.0017, 5, 0.0015, STEEL, 3)
    }
    b.loft(rings([[0.048, 0.085], [0.048, 0.102], [0.052, 0.102], [0.052, 0.085]]), () => [c(10), STEEL])
    for (let j = 0; j < 6; j++) {
      const i = j * n / 6
      tube(at(i, 0.05, 0.017), at(i + n / 15, 0.05, 0.092), 0.007, 14, 0.006, STEEL, 4)
      if (bone === 1) {
        const r = 0.084 - 0.009 * j
        tube([-0.039 - j * 0.006, 0, 0], [-0.044 - j * 0.006, 0, 0], r, 14, r - 0.009, STEEL, 16)
      }
    }
  }

  // Swingarm pivot, rear calliper, derailleur and chain.
  bone = 3
  for (const e of sides) {
    tube([0.068 * e, 0, 0], [0.042 * e, -0.015, 0.447], 0.014, 1, 0.023)
    tube([0.068 * e, 0, 0], [0.044 * e, 0.258, 0.35], 0.014, 2, 0.02)
    tube([0.044 * e, 0.258, 0.35], [0.042 * e, -0.015, 0.447], 0.017, 2)
    tube([0.05 * e, 0, 0], [0.083 * e, 0, 0], 0.024, 10, 0.018, STEEL)
  }
  tube([-0.076, 0.053, 0], [-0.076, 0.053, 0.447], 0.004, 10)
  tube([-0.077, 0, 0], [-0.077, -0.107, 0.015], 0.013, 4)
  tube([-0.077, -0.107, 0.015], [-0.076, -0.088, 0.447], 0.004, 10)
  tube([0.059, 0.076, 0.036], [0.059, 0.044, 0.089], 0.024, 0)
  tube([-0.056, 0.258, 0.35], [0.056, 0.258, 0.35], 0.023, 9)

  // Bar, stem, grips and hoses all on the steering axis.
  bone = 4
  tube([0, 0, 0], [0, 0.024, 0.051], 0.025, 9)
  for (const e of sides) {
    tube([0, 0.024, 0.051], [e * 0.134, 0.061, 0.047], 0.017, 0, 0.014)
    tube([e * 0.134, 0.061, 0.047], [e * 0.4, 0.061, 0], 0.014, 0)
    tube([e * 0.275, 0.061, 0.023], [e * 0.402, 0.061, 0], 0.018, 9, 0.018, PLAIN)
    tube([e * 0.27, 0.061, 0.024], [e * 0.282, 0.061, 0.022], 0.019, 3)
    b.pipe([[e * 0.261, 0.049, 0.03], [e * 0.13, -0.076, 0.146], [e * 0.052, -0.17, 0.153],
      [-e * 0.066, -0.211, 0.076], [-e * 0.067, -0.19, -0.06]], 0.004, c(4), PLAIN, 5)
    ball(e * 0.399, 0.061, 0, 0.007, 0.018, 0.018, 3, PAINT, 6)
  }
  // The sliders use real overlap. Only the exposed length of the
  // stanchions changes. The fork crown travels with the steering head.
  for (const e of sides) {
    const x = 0.069 * e
    bone = 5
    tube([x, 0, 0], [x, 0.355, 0], 0.025, 0, 0.028)
    tube([x, 0.16, 0], [x, 0.26, 0], 0.028, 2)
    tube([x, 0.278, 0], [x, 0.29, 0], 0.029, 8)
    tube([x, 0.337, 0], [x, 0.357, 0], 0.031, 9)
    tube([x, 0.351, 0], [x, 0.394, -0.036], 0.019, 0)
    bone = 6
    tube([x, -0.423, 0], [x, 0, 0], 0.018, 11, 0.018, STEEL)
    tube([x, -0.096, 0], [0, -0.077, 0], 0.022, 9)
    tube([x, -0.012, 0], [0, -0.012, 0], 0.019, 1)
    tube([x, -0.004, 0], [x, 0.009, 0], 0.019, e < 0 ? 2 : 3)
    bone = e < 0 ? 12 : 13
    b.pipe([[0, 0, 0], [e * 0.032, -0.028, 0.046], [e * 0.095, -0.029, 0.038]], 0.006, c(10), STEEL, 6)
  }
  bone = 5
  tube([-0.069, 0.394, -0.036], [0.069, 0.394, -0.036], 0.019, 0)
  tube([0.059, 0.057, -0.084], [0.059, 0.09, -0.029], 0.022, 1)
  bone = 7
  tube([0, 0, 0], [0, 0.27, 0], 0.017, 11, 0.017, STEEL)
  tube([0, 0.058, 0], [0, 0.24, 0], 0.026, 4)
  for (let i = 0; i < 56; i++) {
    const coil = k => [0.032 * cos(k * PI / 4), 0.059 + k * 0.003, 0.032 * sin(k * PI / 4)]
    tube(coil(i), coil(i + 1), 0.006, 3, 0.006, PAINT, 4)
  }
  bone = 8
  for (const e of sides) tube([0.077 * e, 0, 0], [0.091 * e, 0, e * crank], 0.021, 9, 0.015)
  tube([-0.082, 0, 0], [-0.071, 0, 0], 0.074, 4, 0.074, STEEL, 20)
  for (let j = 0; j < 5; j++) tube([-0.076, 0, 0], [-0.076, 0.071 * sin(2 * PI * j / 5), 0.071 * cos(2 * PI * j / 5)], 0.011, 9)
  for (const e of sides) {
    bone = e < 0 ? 9 : 10
    b.box(0, -0.01, 0, 0.113, 0.02, 0.1, c(2), PAINT)
    for (const z of [-0.041, 0.041]) b.box(0, -0.012, z, 0.115, 0.024, 0.014, c(3), PAINT)
  }
  bone = 11
  for (const e of sides) tube([e * 0.04, 0, 0], [e * 0.04, 0.13, 0], 0.024, 1, 0.018)
  tube([-0.055, 0.13, 0], [0.055, 0.13, 0], 0.021, 10, 0.021, STEEL)

  // The jersey is cut lower at the back. Panels meet along the same
  // rings so they stay flush against the cloth at grazing camera angles.
  bone = hip
  ball(0, -0.009, -0.014, 0.168, 0.12, 0.125, 0, CLOTH, 13)
  bone++
  section([
    [-0.153, 0.17, 0.128, -0.014], [-0.124, 0.187, 0.139, -0.01], [-0.106, 0.185, 0.139, -0.01],
    [-0.096, 0.182, 0.136, -0.01], [-0.041, 0.171, 0.126, -0.006], [0.011, 0.174, 0.126],
    [0.055, 0.164, 0.12], [0.158, 0.18, 0.131], [0.27, 0.201, 0.137],
    [0.318, 0.206, 0.138], [0.335, 0.21, 0.138], [0.384, 0.204, 0.13],
    [0.423, 0.159, 0.111], [0.457, 0.095, 0.086], [0.474, 0.078, 0.073],
  ], (r, i) => {
    const seam = Math.min(i % 10, 9 - i % 10)
    if (r <= 2) return [0, 2, 3][r]
    if (r === 9) return seam < 3 ? 13 : 3
    if (r >= 10) return r === 13 ? 0 : seam < 2 ? 3 : 2
    if (seam === 0 || seam === 1 && r > 5) return 7
    return seam < 3 ? 1 : 0
  }, CLOTH, 20)
  tube([0, 0.429, 0], [0, 0.558, 0], 0.082, 4, 0.073, CLOTH)
  // Paired mountain peaks bend across the back, with a luminous blue
  // descent on the right. Every strip is projected onto the jersey.
  function stripe(x1, y1, x2, y2, width, color) {
    const pt = (x, y) => [x, y, -0.14 * Math.sqrt(1 - (x / 0.199) ** 2) - 0.003]
    const at = (t, d) => pt(x1 + t * (x2 - x1) + d, y1 + t * (y2 - y1))
    for (let j = 0; j < 4; j++) {
      const k = j / 4, l = (j + 1) / 4
      const q = [at(k, 0), at(l, 0), at(l, width), at(k, width)]
      b.face(y2 > y1 ? q : q.reverse(), c(color), CLOTH)
    }
  }
  stripe(-0.131, 0.158, -0.044, 0.297, 0.037, 8)
  stripe(-0.044, 0.297, 0.007, 0.204, 0.037, 8)
  stripe(-0.04, 0.142, 0.039, 0.26, 0.033, 3)
  stripe(0.039, 0.26, 0.102, 0.142, 0.033, 3)

  // Full-face helmet. The angular peak is an open, curved blade with a
  // dark underside. The goggles sit inside the chin bar and temple shells.
  bone++
  ball(0, -0.033, -0.002, 0.119, 0.138, 0.134, 4, PLAIN, 14)
  section([
    [-0.099, 0.113, 0.109, -0.018], [-0.067, 0.129, 0.137, -0.023],
    [-0.025, 0.137, 0.148, -0.022], [0.003, 0.139, 0.152, -0.021],
    [0.019, 0.142, 0.153, -0.019], [0.068, 0.134, 0.145, -0.013],
    [0.097, 0.119, 0.134, -0.01], [0.129, 0.082, 0.098], [0.149, 0.042, 0.049], [0.153, 0.001],
  ], (r, i) => {
    if (r === 2) return 4
    if (r === 3) return 3
    const k = Math.min(i % 12, 11 - i % 12)
    return k === 4 ? 2 : k === 5 ? 0 : r < 2 ? 1 : (r === 5 && k < 3 ? 3 : 0)
  }, PAINT, 24)
  ball(0, -0.014, 0.103, 0.129, 0.063, 0.076, 4, PLAIN, 14)
  ball(0, -0.011, 0.114, 0.12, 0.049, 0.072, 6, STEEL, 18)
  ball(0, -0.126, 0.136, 0.085, 0.04, 0.063, 2, PAINT, 12)
  ball(0, -0.122, 0.188, 0.06, 0.026, 0.015, 4, PLAIN)
  for (const e of sides) {
    tube([e * 0.097, -0.049, -0.035], [e * 0.064, -0.12, 0.149], 0.043, 0, 0.035)
    tube([e * 0.116, -0.071, -0.038], [e * 0.078, -0.14, 0.127], 0.014, 2)
    tube([e * 0.123, -0.021, 0.017], [e * 0.116, 0.067, 0.117], 0.018, 2)
    ball(e * 0.136, 0.007, 0.032, 0.009, 0.017, 0.018, 10, STEEL)
    ball(e * 0.079, 0.11, 0.047, 0.016, 0.014, 0.051, 4, PLAIN)
    ball(e * 0.069, 0.072, -0.132, 0.02, 0.019, 0.023, 4, PLAIN)
    for (let j = 0; j < 3; j++) b.box(e * (0.008 + j * 0.014), -0.139, 0.201 - j * j * 0.001, 0.004, 0.032, 0.006, c(1), PAINT)
  }
  const blade = (i, d, u) => {
    const x = (i - 5) / 5
    return [x * (0.142 - d * 0.022), 0.082 + 0.012 * d - x * x * 0.036 + u, 0.06 + 0.189 * d - x * x * 0.042]
  }
  for (let i = 0; i < 10; i++) {
    const a = blade(i, 0, 0), d = blade(i, 1, 0), f = blade(i + 1, 1, 0), g = blade(i + 1, 0, 0)
    b.face([a, d, f, g], c(i === 1 || i === 8 ? 3 : 2), PAINT)
    b.face([blade(i, 0, -0.008), blade(i + 1, 0, -0.008), blade(i + 1, 1, -0.008), blade(i, 1, -0.008)], c(4), PLAIN)
    b.face([d, blade(i, 1, -0.008), blade(i + 1, 1, -0.008), f], c(3), PAINT)
  }

  // Capped, tapered sleeves and legs. Upper and lower limb axes point
  // from the distal joint back to the proximal one, as on the pilot.
  for (const e of [1, -1]) {
    bone++
    section([
      [-0.309, 0.062], [-0.256, 0.068], [-0.228, 0.067], [-0.21, 0.066],
      [-0.169, 0.076], [-0.127, 0.077], [-0.116, 0.078], [-0.067, 0.084],
      [0, 0.086], [0.043, 0.074], [0.069, 0.047], [0.08, 0.002],
    ], [0, 1, 0, 1, 7, 13, 2, 2, 2, 2, 3])
    bone++
    section([
      [-0.27, 0.042], [-0.246, 0.042], [-0.238, 0.045], [-0.195, 0.046],
      [-0.083, 0.064], [-0.041, 0.063], [0.002, 0.066], [0.047, 0.044], [0.065, 0.002],
    ], [4, 13, 2, 7, 1, 0, 0, 0])
    ball(0, -0.044, -0.039, 0.061, 0.086, 0.032, 9, PLAIN)
    bone++
    ball(0, 0.01, -0.031, 0.049, 0.035, 0.066, 0)
    ball(0, 0.023, -0.019, 0.046, 0.024, 0.045, 2)
    ball(-0.038 * e, -0.012, -0.016, 0.019, 0.027, 0.037, 4)
    for (let j = 0; j < 4; j++) {
      const x = (j - 1.5) * e * 0.021
      tube([x, 0.027, 0.002], [x, 0.004, 0.024], 0.012, j % 2 ? 0 : 1, 0.011, CLOTH)
      tube([x, 0.004, 0.024], [x, -0.02, 0.014], 0.012, 4, 0.011, CLOTH)
    }
    bone++
    section([
      [-0.422, 0.076], [-0.374, 0.081], [-0.311, 0.082], [-0.294, 0.087],
      [-0.28, 0.091], [-0.186, 0.096], [-0.108, 0.102], [-0.021, 0.099], [0.061, 0.078],
    ], (r, i) => r === 3 ? 2 : r < 2 ? 4 : i === (e < 0 ? 6 : 0) ? 7 : r === 4 ? 1 : 0)
    bone++
    section([
      [-0.416, 0.043], [-0.355, 0.049], [-0.337, 0.048], [-0.316, 0.053],
      [-0.193, 0.062], [-0.137, 0.067], [-0.121, 0.074], [-0.047, 0.074], [0.008, 0.081], [0.068, 0.042],
    ], [4, 2, 1, 0, 1, 9, 4, 9, 4])
    ball(0, 0, 0.033, 0.079, 0.094, 0.073, 9, PLAIN)
    ball(0, -0.039, 0.074, 0.061, 0.104, 0.032, 1, PLAIN)
    bone++
    // Origin is the flat of the pedal. Continue through the ankle
    // pivot at (0, .087, -.062), even when pointing the toes in air.
    section([
      [0, 0.001], [0, 0.057, 0.137, -0.006], [0.012, 0.06, 0.144, -0.006],
      [0.024, 0.061, 0.145, -0.005], [0.048, 0.061, 0.14, -0.006],
      [0.068, 0.056, 0.127, -0.009], [0.099, 0.052, 0.082, -0.042], [0.12, 0.048, 0.057, -0.06],
      [0.124, 0.042, 0.049, -0.06], [0.127, 0.001, 0.001, -0.06],
    ], [4, 4, 14, 0, 1, 0, 4, 7, 4], PLAIN)
    for (let j = 0; j < 3; j++) b.box(0, 0.094 - 0.009 * j, 0.002 + j * 0.025, 0.078, 0.01, 0.012, c(j ? 5 : 2), CLOTH)
    b.box(0, 0.034, -0.143, 0.057, 0.024, 0.008, c(3), PAINT)
  }
  return b
}
