// One instanced mesh per seating arrangement. Metres above the cabin floor,
// +z from the backrest towards the aisle, with a 43 cm seat and 3 cm mat.
import { Builder, PLAIN, PAINT, STEEL, CLOTH, MATTE, hex } from './build.js'
import { CABIN_FLOOR } from './ropeway.js'
import { skinTones } from './people.js'

const { cos, sin, PI } = Math
const ink = hex(0x161d28),
  carbon = hex(0x303746),
  trim = hex(0xe2e5de)
const outfits = [
  [0xe65230, 0x702736, 0x262d3a, 0x203248, 0x29a5d0],
  [0x1a8291, 0x183a52, 0x343d4d, 0xede8db, 0xed7335],
  [0x4558a2, 0x273962, 0x26344d, 0x21212b, 0xf19d33],
  [0xf49e19, 0x233345, 0x263346, 0x213747, 0x35a9c0],
  [0xb02c51, 0x532741, 0x403344, 0xede1d1, 0xba618f],
].map(row => row.map(hex))

// [height, half width, half depth, optional offset along z]
function shape(b, x, z, rows, color, layer, n = 10) {
  b.loft(
    rows.map(([h, w, d, dz = 0]) =>
      Array.from({ length: n }, (_, i) => {
        const a = (-i * 2 * PI) / n
        return [x + cos(a) * w, h, z + dz + sin(a) * d]
      }),
    ),
    j => [Array.isArray(color[0]) ? color[j] : color, layer],
  )
}

// Bench side, seat position, outfit and resting glance in the car frame.
export const parties = [
  [
    [-0.304, 1, 0, -0.48, 0.048],
    [0.355, 1, 4, 0.68, -0.006],
  ],
  [
    [-0.304, 1, 2, -0.93, 0.036],
    [0.32, -1, 0, 0.4, 0.05],
  ],
  [
    [-0.304, 1, 3, -0.32, 0.073],
    [0.355, 1, 1, 0.89, -0.006],
    [-0.12, -1, 4, 0.91, 0.027],
  ],
]
const toeAt = (style, e) => 0.298 + e * (style % 2 ? 0.022 : -0.024) - (style === 3 && e > 0 ? 0.068 : 0)
const kneeAt = (style, e) => e * (style === 1 ? 0.113 : style === 4 ? 0.164 : 0.138)

export function seatShadows(shade, car, turn) {
  for (const [x, side, style] of parties[car.party]) {
    shade.cabin(car, turn, x, CABIN_FLOOR + 0.43, side * 0.815, true)
    for (const e of [-1, 1]) {
      shade.cabin(car, turn, x - side * kneeAt(style, e), CABIN_FLOOR + 0.03, side * (0.759 - toeAt(style, e)), false)
    }
  }
}

function guest(b, pivot, floor, x, side, style, glance, lean) {
  const [coat, yoke, pants, helmet, lens] = outfits[style]
  const tone = skinTones[style % 4],
    azimuth = side === 1 ? PI : 0
  const z = 0.813 * side
  b.frame(x, floor, z, azimuth)
  const start = b.p.length
  const link = (p, q, a, d, dye, layer = CLOTH) => b.tube(p, q, a, d, dye, layer, 8)
  const pad = (p, a, d, h, dye, layer = CLOTH) => b.ball(...p, a, d, h, dye, layer, 7)
  for (const e of [-1, 1]) {
    const k = kneeAt(style, e),
      toe = toeAt(style, e)
    const knee = [k, 0.525, 0.397],
      shin = [k, 0.23, toe + 0.04]
    link([e * 0.09, 0.515, 0], knee, 0.101, 0.079, pants)
    pad(knee, 0.08, 0.08, 0.077, pants)
    link(knee, shin, 0.078, 0.074, pants)
    link([k, 0.29, toe + 0.05], shin, 0.078, 0.08, ink)
    shape(
      b,
      k,
      toe,
      [
        [0.03, 0.063, 0.151, 0.054],
        [0.064, 0.064, 0.151, 0.054],
        [0.113, 0.061, 0.144, 0.05],
        [0.156, 0.059, 0.089],
        [0.248, 0.068, 0.079, 0.028],
      ],
      [ink, carbon, carbon, helmet],
      PAINT,
      8,
    )
    for (const h of [0.177, 0.216]) b.box(k, h, toe + 0.096, 0.095, 0.015, 0.022, trim, STEEL)
    // Loose sleeves with contrasting shoulder panels, cinched cuffs,
    // resting hands and a tucked thumb over the top of each knee.
    const shoulder = [0.185 * e, 0.965, lean],
      elbow = [0.23 * e, 0.742, 0.048 + lean]
    // One hand braces on the seat while looking out. The other rider
    // adjusts a glove, and the forward-leaning rider rests on the thighs.
    const brace = (style === 1 && e === -1) || (style === 4 && e === 1)
    if (brace) {
      elbow[0] = e * 0.259
      elbow[1] = 0.722
      elbow[2] = -0.047
    }
    const check = style === 3 || style === 2
    const wrist = brace
      ? [e * 0.283, 0.498, 0.087]
      : check
        ? [e * 0.079, 0.719 + e * 0.022, 0.297]
        : [e * (style % 2 ? 0.099 : 0.151), 0.642, 0.295]
    pad(shoulder, 0.084, 0.078, 0.087, yoke)
    link(shoulder, elbow, 0.084, 0.062, coat)
    link(shoulder, [0.2 * e, 0.891, 0.02 + lean], 0.086, 0.082, yoke)
    pad(elbow, 0.064, 0.063, 0.072, coat)
    link(elbow, wrist, 0.066, 0.05, coat)
    link(
      wrist.map((v, i) => v * 0.83 + elbow[i] * 0.17),
      wrist,
      0.054,
      0.051,
      ink,
    )
    const hand = brace ? [wrist[0], 0.478, 0.134] : check ? [e * 0.04, wrist[1] + 0.018, 0.338] : [wrist[0] * 0.9, 0.642, 0.349]
    pad(hand, 0.051, 0.045, brace ? 0.067 : 0.078, carbon)
    pad([hand[0] - e * 0.041, hand[1] + 0.016, hand[2] + 0.016], 0.021, 0.023, 0.044, ink)
    // Woven band and a storm flap above the elbow.
    link([0.198 * e, 0.89, 0.016 + lean], [0.202 * e, 0.875, 0.018 + lean], 0.082, 0.082, style === 1 ? trim : yoke)
  }
  shape(
    b,
    0,
    0,
    [
      [0.43, 0.14, 0.106],
      [0.485, 0.183, 0.138],
      [0.562, 0.179, 0.141],
      [0.593, 0.187, 0.147],
      [0.712, 0.164, 0.129, lean * 0.35],
      [0.76, 0.172, 0.135, lean * 0.45],
      [0.91, 0.202, 0.145, lean * 0.83],
      [0.988, 0.212, 0.137, lean],
      [1.051, 0.146, 0.117, lean],
      [1.068, 0.08, 0.09, lean],
    ],
    [pants, pants, yoke, coat, coat, coat, yoke, yoke, yoke],
    CLOTH,
    12,
  )
  b.pipe(
    [
      [0, 0.573, 0.147],
      [0, 0.717, 0.13 + lean * 0.35],
      [0, 0.905, 0.148 + lean * 0.83],
      [0, 1.031, 0.128 + lean],
    ],
    0.006,
    ink,
    PLAIN,
    5,
  )
  b.box(0, 0.949, 0.145 + lean, 0.012, 0.036, 0.009, trim, STEEL)
  pad([0, 1.015, lean - 0.083], 0.157, 0.082, 0.111, coat)
  shape(
    b,
    0,
    lean,
    [
      [0.986, 0.119, 0.117],
      [1.043, 0.124, 0.122],
      [1.087, 0.107, 0.116],
      [1.103, 0.061, 0.064],
    ],
    yoke,
    CLOTH,
  )
  const head = b.p.length
  const hz = z - side * (lean + 0.038)
  b.frame(x, floor, hz, azimuth + glance)
  shape(
    b,
    0,
    0,
    [
      [1.056, 0.05, 0.064, 0.03],
      [1.098, 0.078, 0.094, 0.016],
      [1.166, 0.091, 0.107],
      [1.248, 0.084, 0.09],
    ],
    tone,
    MATTE,
  )
  // Neck gaiter, nose, ear pads, a helmet with a projecting rim.
  shape(
    b,
    0,
    0,
    [
      [1.025, 0.073, 0.083],
      [1.073, 0.089, 0.111, 0.018],
      [1.116, 0.083, 0.107, 0.015],
    ],
    ink,
    CLOTH,
  )
  pad([0, 1.136, 0.103], 0.018, 0.027, 0.025, tone, MATTE)
  for (const e of [-1, 1]) pad([e * 0.091, 1.15, -0.017], 0.022, 0.061, 0.052, ink)
  const knit = style === 4
  shape(
    b,
    0,
    0,
    [
      [1.168, 0.107, 0.125, -0.013],
      [1.205, 0.119, 0.14],
      [1.225, 0.117, 0.138],
      [1.266, 0.102, 0.111, -0.009],
      [1.302, 0.069, 0.073, -0.012],
      [1.313, 0.006, 0.006, -0.012],
    ],
    [ink, helmet, helmet, helmet, helmet],
    knit ? CLOTH : PAINT,
    12,
  )
  if (knit) pad([0, 1.321, -0.013], 0.037, 0.032, 0.037, helmet)
  else for (const e of [-1, 1]) pad([0.055 * e, 1.284, 0.057], 0.012, 0.006, 0.028, ink, PLAIN)
  // Convex mirrored lens, raised over the nose. A dark gasket separates
  // the coated lens from the helmet shell in silhouette.
  const visor = [
    [1.128, 0.14],
    [1.136, 0.146],
    [1.184, 0.15],
    [1.201, 0.146],
    [1.209, 0.141],
  ].map(([y, d]) =>
    Array.from({ length: 11 }, (_, i) => {
      const a = (i - 5) * 0.304,
        bridge = i === 5 && y < 1.14 ? 0.023 : 0
      return [0.115 * sin(a), y + bridge, d * cos(a)]
    }),
  )
  b.loft(visor, (j, i) => (j === 0 || j === 3 || i === 0 || i === 9 ? [ink, PAINT] : [lens, STEEL]), { closed: false })
  for (let i = start; i < b.p.length; i += 3) pivot.push(x, hz, i >= head ? 1 : 0)
}

export function passengers(k, floor = CABIN_FLOOR) {
  const b = new Builder(),
    pivot = []
  for (const seat of parties[k]) guest(b, pivot, floor, ...seat)
  return { ...b.arrays(), seatPivot: new Float32Array(pivot) }
}

// All poses use the simulation clock, including in replay and shadows.
// Smooth head turns and small breaths only. The boots and hips stay put.
export const guestMotion = `
  #define LOCAL_FLEX
  attribute vec3 seatPivot;
  uniform float travelTime;
  void flex(inout vec3 v,inout vec3 n,inout vec3 tint,vec3 pose){
    float u = travelTime * (1. + seatPivot.x*.23) + pose.z*3.71 + dot(seatPivot.xy,vec2(5.14,1.81));
    float t = smoothstep(-.82,.82,sin(u*.74)+.34*sin(u*1.43));
    float a = (t-.5)*.55*seatPivot.z;
    mat2 m = mat2(cos(a),-sin(a),sin(a),cos(a));
    v.xz = seatPivot.xy + m*(v.xz-seatPivot.xy);
    n.xz = m*n.xz;
    float chest = smoothstep(.60,1.03,v.y + ${-CABIN_FLOOR});
    v.y += chest*.005*sin(u*2.);
    v.xz += chest*vec2(.008*sin(u*.89)+pose.y*.14,-pose.x*.13);
  }`
