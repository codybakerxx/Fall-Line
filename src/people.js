import { PLAIN, CLOTH, PAINT, hex } from './build.js'

// A person made of soft shapes, feet at the origin, facing +z. Joints are
// given as angles in the plane of the body, so a seated or working figure is
// the same one bent differently.
export const skinTones = [0xd9a883, 0xc58c63, 0x8f5b3b, 0xe6bd9c].map(hex)
export function person(b, { at = [0, 0, 0], turn = 0, pose = 'stand', coat = hex(0x2c6fb5), legs = hex(0x2b2f36), hat = null, hair = hex(0x4a3423), tone = skinTones[0], vest = null, height = 1, sides = 10 } = {}) {
  const c = Math.cos(turn),
    s = Math.sin(turn),
    k = height
  const P = (x, y, z) => [at[0] + (x * c + z * s) * k, at[1] + y * k, at[2] + (-x * s + z * c) * k]
  const tube = (p, q, r0, r1, color, layer = CLOTH) => b.tube(P(...p), P(...q), r0 * k, r1 * k, color, layer, sides)
  const ball = (p, r, color, layer = CLOTH) => b.ball(...P(...p), ...(Array.isArray(r) ? r : [r, r, r]).map((v) => v * k), color, layer, sides)
  const sit = pose === 'sit',
    hip = sit ? 0.5 : 0.92,
    lean = pose === 'work' ? 0.16 : sit ? -0.06 : 0.02
  const boot = hex(0x1c1d20)
  for (const e of [-1, 1]) {
    const x = e * 0.1,
      knee = sit ? [e * 0.13, 0.5, 0.42] : [x * 1.05, 0.49, 0.03 * (e + 1)],
      ankle = sit ? [e * 0.13, 0.1, 0.4 + 0.06 * e] : [x * 1.15, 0.1, -0.02]
    tube([x, hip, 0], knee, 0.092, 0.066, legs)
    ball(knee, 0.066, legs)
    tube(knee, ankle, 0.064, 0.05, legs)
    ball([ankle[0], 0.055, ankle[2] + 0.055], [0.052, 0.056, 0.135], boot, PLAIN)
  }
  ball([0, hip + 0.02, 0], [0.165, 0.12, 0.12], legs)
  // Trunk: three rounded sections, so that it has a waist and shoulders.
  const chest = [0, hip + 0.36, lean * 0.6],
    neck = [0, hip + 0.55, lean]
  tube([0, hip + 0.02, 0], [0, hip + 0.2, lean * 0.25], 0.15, 0.145, coat)
  tube([0, hip + 0.2, lean * 0.25], chest, 0.145, 0.168, coat)
  ball(chest, [0.2, 0.17, 0.13], coat)
  tube(chest, neck, 0.13, 0.066, coat)
  // Shoulders that run into each other, and a collar.
  ball([0, hip + 0.445, lean * 0.8], [0.215, 0.092, 0.098], coat)
  tube([0, neck[1] - 0.045, lean * 0.95], [0, neck[1] + 0.025, lean], 0.082, 0.066, coat)
  if (vest) {
    tube([0, hip + 0.1, lean * 0.1], chest, 0.166, 0.187, vest)
    ball(chest, [0.206, 0.15, 0.142], vest)
    for (const y of [0.17, 0.3]) tube([0, hip + y, lean * 0.4], [0, hip + y + 0.035, lean * 0.42], 0.186, 0.188, [0.8, 0.8, 0.76], PAINT)
  }
  for (const e of [-1, 1]) {
    const shoulder = [e * 0.19, hip + 0.46, lean * 0.8]
    let elbow = [e * 0.25, hip + 0.19, lean * 0.5 - 0.02],
      hand = [e * 0.23, hip - 0.04, lean * 0.4 + 0.09]
    if (sit) [elbow, hand] = [[e * 0.24, hip + 0.2, 0.05], [e * 0.13, hip + 0.1, 0.29]]
    if (pose === 'work') [elbow, hand] = [[e * 0.27, hip + 0.2, 0.17], [e * 0.17, hip + 0.16, 0.43]]
    if (pose === 'wave' && e > 0) [elbow, hand] = [[0.36, hip + 0.52, 0.05], [0.4, hip + 0.8, 0.12]]
    ball(shoulder, 0.074, coat)
    tube(shoulder, elbow, 0.062, 0.05, coat)
    ball(elbow, 0.05, coat)
    tube(elbow, hand, 0.048, 0.036, coat)
    ball([hand[0], hand[1] - 0.02, hand[2] + 0.015], [0.036, 0.05, 0.036], tone, PLAIN)
  }
  const head = [0, neck[1] + 0.142, lean + 0.02]
  tube(neck, [0, head[1] - 0.05, head[2]], 0.052, 0.05, tone, PLAIN)
  ball(head, [0.082, 0.112, 0.098], tone, PLAIN)
  ball([0, head[1] - 0.012, head[2] + 0.098], [0.014, 0.022, 0.02], tone, PLAIN)
  for (const e of [-1, 1]) {
    ball([e * 0.033, head[1] + 0.018, head[2] + 0.086], [0.011, 0.009, 0.01], hex(0x1a1512), PAINT)
    ball([e * 0.084, head[1], head[2] - 0.005], [0.014, 0.027, 0.018], tone, PLAIN)
  }
  ball([0, head[1] + 0.03, head[2] - 0.02], [0.09, 0.1, 0.1], hair, CLOTH)
  if (hat) {
    ball([0, head[1] + 0.055, head[2] - 0.004], [0.098, 0.092, 0.108], hat, CLOTH)
    tube([0, head[1] + 0.028, head[2] - 0.006], [0, head[1] + 0.07, head[2] - 0.006], 0.106, 0.105, hat, CLOTH)
    ball([0, head[1] + 0.155, head[2] - 0.006], 0.026, [0.85, 0.83, 0.78], CLOTH)
  }
}
