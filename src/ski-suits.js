// Articulated winter clothing. All the passing riders draw in two batches
// (near and distant), including shadows. One row of the texture holds the
// current joint frames and the fabric swatches of one particular visitor.
import * as T from 'three'
import { Builder, CLOTH, PAINT, PLAIN, STEEL, hex } from './build.js'
import { clamp, mix, rng, smooth } from './world.js'

const { sin, cos, PI, abs, sqrt } = Math
const BONES = 16, STRIDE = 4 * BONES + 16
const cloth = [0x178da4, 0xed7534, 0x137868, 0xe7bb3e, 0x235eb8, 0xc14b64, 0xe5e0d6, 0xb52b32, 0x7a61ac, 0x94c2bc, 0xc37037, 0x36465c]
const bibs = [0x384862, 0x3c4244, 0xab845a, 0x364f5c, 0x635c80, 0x4f4346, 0x654637, 0x31343c]
const helmets = [0x19222d, 0x36597a, 0xdcded9, 0x36434d, 0xe59437, 0x25242c]
const goggles = [0xc97b24, 0x509ac0, 0x8c576f, 0x588b94, 0xc94b2a]
export function outfit(p) {
  const { patrol, seed } = p, r = rng(601 + seed * 74153)
  const pick = a => a[Math.floor(r() * a.length)]
  const paint = c => hex(c).map(v => v * (0.83 + 0.16 * r()))
  const jacket = paint(patrol ? 0xf82928 : pick(cloth)), pants = paint(patrol ? 0x262734 : pick(bibs))
  const yoke = (patrol || r() < 0.38) ? jacket : paint(pick([...bibs, ...cloth]))
  const accent = paint(patrol ? 0xe4312c : pick(cloth)), trim = hex(0x1c2530)
  const pack = patrol || r() < 0.39
  return {
    colors: [jacket, pants, yoke, accent, trim, paint(pick(helmets)), paint(pick(goggles)), paint(pick([0xf4bf9e, 0x925f46, 0xc88762, 0x845448])),
      patrol ? hex(0xfffffb) : accent, paint(patrol ? 0x32343f : pick(bibs)), hex(0xdbdcd8), hex(0x76808e), patrol ? jacket : yoke],
    pack, size: 0.91 + 0.18 * r(), girth: 0.94 + 0.18 * r(), stance: r() * 2 - 1,
  }
}

// Joint-space Y runs from one hinge to the next. The paint attribute names
// the joint and swatch. The last value shades folds without extra textures.
export function tailor(detail) {
  const b = new Builder(), side = detail ? 14 : 6
  let bone = 0
  const c = (slot, gain = 1) => [bone, slot, gain]
  const jacket = (x, z, rows, colors, material = CLOTH, n = side) => {
    const rings = rows.map(([y, w, d, offset = 0]) => Array.from({ length: n }, (_, i) => {
      const a = i * -2 * PI / n
      return [x + w * cos(a), y, z + d * sin(a) + offset]
    }))
    b.loft(rings, i => [c(...colors[i]), material], { crease: 0.24, scale: 14 })
  }
  // Longer hem behind the waist, fitted side panels, yoke and high collar.
  if (detail) {
    jacket(0, 0, [[-0.1, 0.09, 0.06], [-0.085, 0.199, 0.148], [-0.062, 0.2, 0.149], [0.03, 0.184, 0.137],
      [0.052, 0.192, 0.143], [0.085, 0.179, 0.135], [0.245, 0.2, 0.151], [0.266, 0.201, 0.152],
      [0.355, 0.218, 0.151], [0.414, 0.202, 0.132], [0.455, 0.114, 0.099]],
      [[4], [0, 0.54], [0], [0, 0.75], [0], [0], [12], [2], [2], [2]])
    b.pipe([[-0.002, -0.062, 0.146], [0, 0.06, 0.142], [0, 0.262, 0.154], [0, 0.36, 0.154], [0, 0.422, 0.135]], 0.006, c(4), CLOTH, 5)
    for (const e of [-1, 1]) {
      b.tube([e * 0.106, 0.005, 0.119], [e * 0.139, 0.123, 0.102], 0.005, 0.005, c(4), CLOTH, 5)
      b.box(e * 0.138, 0.099, 0.105, 0.008, 0.02, 0.008, c(3), PAINT)
    }
    b.box(0.078, 0.295, 0.144, 0.064, 0.02, 0.01, c(8), CLOTH)
    b.ball(0, 0.4, -0.09, 0.172, 0.119, 0.119, c(0, 0.93), CLOTH, 10)
    b.ball(0, 0.449, -0.046, 0.149, 0.074, 0.141, c(0), CLOTH, 10)
  } else jacket(0, 0, [[-0.08, 0.199, 0.147], [0.26, 0.20, 0.15], [0.4, 0.214, 0.14], [0.457, 0.11, 0.1]], [[0], [2], [2]])
  b.tube([0, 0.398, 0], [0, 0.56, 0], 0.138, 0.097, c(4), CLOTH, side)
  // Vented helmet, ear covers, gaiter, strap and a curved mirrored lens.
  bone = 1
  if (detail) {
    b.ball(0, -0.038, 0.019, 0.103, 0.123, 0.117, c(7), PLAIN, 12)
    b.tube([0, -0.077, 0.124], [0, -0.035, 0.119], 0.018, 0.016, c(7), PLAIN, 9)
    b.ball(0, -0.118, 0.029, 0.104, 0.061, 0.106, c(4), CLOTH, 10)
    b.ball(0, 0, -0.022, 0.126, 0.102, 0.132, c(4), PLAIN, side)
    jacket(0, 0, [[-0.025, 0.123, 0.144], [0.022, 0.126, 0.146], [0.1, 0.106, 0.114], [0.137, 0.06, 0.065], [0.143, 0.001, 0.001]],
      [[4], [5], [5], [5]], PAINT)
    for (const e of [-1, 1]) {
      b.ball(e * 0.101, -0.05, -0.012, 0.026, 0.065, 0.062, c(4), CLOTH, 7)
      b.box(e * 0.123, -0.014, 0.019, 0.012, 0.026, 0.045, c(3), PAINT)
      b.ball(e * 0.053, 0.124, 0.04, 0.009, 0.006, 0.03, c(4), PLAIN, 6)
    }
    b.ball(0, 0.04, 0.107, 0.109, 0.012, 0.064, c(5), PAINT, 10)
    b.ball(0, -0.013, 0.083, 0.122, 0.059, 0.068, c(4), PLAIN, 12)
  } else b.ball(0, 0, 0, 0.13, 0.14, 0.14, c(5), PAINT, side)
  b.ball(0, -0.013, 0.099, 0.114, 0.047, 0.057, c(6, 1.3), STEEL, side)
  // Backpack and webbing. A rescue cross sits on the patroller's pack.
  bone = 2
  b.ball(0, 0.232, -0.178, 0.161, 0.226, 0.108, c(9), CLOTH, side)
  if (detail) {
    b.ball(0, 0.203, -0.225, 0.127, 0.148, 0.085, c(9, 1.4), CLOTH, 9)
    for (const e of [-1, 1]) {
      b.pipe([[e * 0.152, 0.045, 0.054], [e * 0.111, 0.25, 0.129], [e * 0.136, 0.409, 0.096], [e * 0.129, 0.436, -0.061], [e * 0.12, 0.385, -0.173]], 0.023, c(9), CLOTH, 5)
      b.tube([e * 0.12, 0.215, -0.256], [e * 0.114, 0.303, -0.24], 0.009, 0.01, c(3), CLOTH, 5)
    }
  }
  b.box(0, 0.181, -0.309, 0.167, 0.055, 0.012, c(8), CLOTH)
  b.box(0, 0.125, -0.31, 0.055, 0.164, 0.012, c(8), CLOTH)
  bone = 3
  b.ball(0, -0.025, -0.02, 0.19, 0.134, 0.139, c(1), CLOTH, side)
  for (const e of [-1, 1]) {
    const base = e < 0 ? 4 : 10
    // Trousers, articulated knee, reinforcement around the boot.
    bone = base
    if (detail) {
      b.lathe(0, 0, 0, [[0.073, -0.035], [0.09, -0.012], [0.091, 0.047], [0.087, 0.054], [0.096, 0.075], [0.086, 0.165], [0.094, 0.32], [0.087, 0.37]],
        i => [c(1, [0.5, 0.74, 0.58, 0.92, 1, 1, 0.72][i]), CLOTH], CLOTH, 9)
    } else b.tube([0, -0.03, 0], [0, 0.373, 0], 0.087, 0.092, c(1), CLOTH, 6)
    bone++
    b.ball(0, 0, 0, 0.095, 0.098, 0.094, c(1, 0.91), CLOTH, detail ? 8 : 6)
    b.tube([0, -0.01, 0], [0, 0.42, 0], 0.094, 0.112, c(1), CLOTH, detail ? 10 : 6)
    if (detail) {
      b.ball(0, 0.41, 0, 0.113, 0.102, 0.112, c(1), CLOTH, 8)
      b.box(e * 0.09, 0.142, 0, 0.025, 0.131, 0.139, c(1, 0.83), CLOTH)
    }
    // Armoured shoulder, panel, sleeve, gauntlet and mitt.
    bone++
    b.ball(0, 0, 0, 0.093, 0.092, 0.101, c(2), CLOTH, detail ? 9 : 6)
    if (detail) {
      b.lathe(0, 0, 0, [[0.09, 0], [0.082, 0.074], [0.083, 0.112], [0.081, 0.181], [0.074, 0.268], [0.073, 0.29]],
        i => [c([2, 12, 0, 0, 0][i]), CLOTH], CLOTH, 9)
      b.box(e * 0.083, 0.095, 0, 0.009, 0.03, 0.092, c(8), CLOTH)
      b.box(e * 0.084, 0.064, 0, 0.009, 0.093, 0.03, c(8), CLOTH)
    } else b.tube([0, 0, 0], [0, 0.29, 0], 0.088, 0.074, c(0), CLOTH, 6)
    bone++
    b.ball(0, 0, 0, 0.077, 0.078, 0.075, c(0, 0.86), CLOTH, detail ? 8 : 6)
    b.tube([0, 0, 0], [0, 0.244, 0], 0.075, 0.062, c(0), CLOTH, detail ? 9 : 6)
    if (detail) {
      b.tube([0, 0.19, 0], [0, 0.274, 0], 0.068, 0.061, c(4), CLOTH, 8)
      b.tube([0, 0.211, 0], [0, 0.226, 0], 0.07, 0.066, c(3), CLOTH, 8)
      b.ball(e * 0.052, 0.279, 0.02, 0.026, 0.048, 0.033, c(4), CLOTH, 6)
    }
    b.ball(0, 0.299, 0, 0.058, 0.089, 0.062, c(4), CLOTH, detail ? 8 : 6)
    bone++
    b.tube([0, -0.09, 0], [0, 1.064, 0], 0.01, 0.007, c(11), STEEL, 5)
    b.tube([0, -0.093, 0], [0, 0.097, 0], 0.02, 0.019, c(4), PAINT, 6)
    b.tube([0, 0.98, 0], [0, 0.992, 0], 0.044, 0.043, c(4), PAINT, 6)
    bone++
    b.ball(0, -0.085, 0.041, 0.064, 0.065, 0.157, c(4), PLAIN, 8)
    b.tube([0, -0.092, -0.032], [0, 0.065, 0.014], 0.067, 0.08, c(4), PLAIN, 8)
  }
  return b
}

const V = T.Vector3, vec = (x, y, z) => new V(x, y, z)
const rotation = (pitch, yaw, bank) => new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, bank, 'YXZ'))
const orientation = new T.Quaternion(), direction = new V(), mat = new T.Matrix4(), size = new V(), shift = new V()
const axisX = new V(), axisZ = new V(), unit = new T.Quaternion()
const place = (origin, q, x, y, z) => vec(x, y, z).applyQuaternion(q).add(origin)

// The knee lies at the intersection of two spheres. Keep the soles at the
// edges of the bindings when the hips cross over them during an edge change.
function joint(a, b, length, reach, forward) {
  const axis = b.clone().sub(a), d = Math.max(0.01, axis.length())
  axis.divideScalar(d)
  const along = (length * length - reach * reach + d * d) / (2 * d)
  forward.addScaledVector(axis, -forward.dot(axis)).normalize()
  return forward.multiplyScalar(sqrt(Math.max(0.0004, length * length - along * along))).addScaledVector(axis, along).add(a)
}

export function pose(buffer, index, p, s, edge, time) {
  const { colors, size: k, girth, stance, pack } = p.suit
  const base = STRIDE * 4 * index
  const ground = rotation(s.pitch, PI - s.yaw, edge)
  const frame = (id, foot, q, sy = k, width = k) => {
    orientation.copy(ground).multiply(q)
    shift.copy(foot).applyQuaternion(ground)
    size.set(width, sy, width)
    mat.compose(shift, orientation, size).toArray(buffer, base + 16 * id)
  }
  const hide = id => buffer.fill(0, base + 16 * id, base + 16 * (id + 1))
  const limb = (id, a, b, length, side) => {
    direction.subVectors(b, a)
    const dist = direction.length()
    direction.normalize()
    axisZ.crossVectors(side, direction).normalize()
    axisX.crossVectors(direction, axisZ)
    const q = unit.setFromRotationMatrix(mat.makeBasis(axisX, direction, axisZ))
    frame(id, a, q, dist / length, k * girth)
  }
  for (let i = 0; i < colors.length; i++) {
    const at = base + BONES * 16 + i * 4
    buffer.set(colors[i], at)
    buffer[at + 3] = i !== 8 || p.patrol ? 1 : 0
  }
  const phase = time * (1.56 + stance * 0.25) + p.seed * 1.53
  const patient = p.role === 'patient', medic = p.role === 'medic', lookout = p.role === 'lookout'
  const skier = p.kind === 'ski'
  const idle = s.brake, fall = patient ? 1 : s.drop
  const airborne = 1 - smooth(0, 0.25, s.deep)
  const turn = s.turn, speed = smooth(1, 18, s.speed)
  const counter = (1 - airborne) * clamp(-0.72 * s.pitch, -0.54, 0.54)
  const lean = (1 - airborne) * clamp(s.roll - edge * 1.38 + 0.19 * turn, -0.53, 0.53)
  const pressured = Math.max(abs(lean), 0.55 * abs(turn), abs(s.stagger))
  const lower = clamp(0.28 * speed + 0.48 * pressured + 0.75 * airborne + 0.035 * cos(phase) + 0.06 * stance)
  const high = k * mix(medic ? 0.515 : 0.951 - lower * 0.223, patient ? 0.14 : 0.205, fall)
  const open = skier || medic || patient ? 0 : 1.13 + 0.12 * stance
  const hip = vec(-0.52 * lean - (open ? 0.091 : 0), high,
    -0.031 - lower * 0.109 - (medic ? 0.12 : 0) - (patient ? 0 : 0.28 * fall))
  const pelvis = rotation(0, (1 - fall) * (open * 1.27 - turn * 0.044), lean * 0.23)
  const spine = (medic ? 0.61 + 0.04 * sin(phase) : 0.085 + 0.44 * lower) + counter
  const torso = rotation(mix(spine, patient ? -1.39 : -1.23, fall), (open - 0.13 * turn) * (1 - fall), 0.28 * lean + 0.21 * s.stagger)
  const neck = place(hip, torso, 0, 0.408 * k, 0)
  const glance = idle * (0.28 * sin(phase * 0.55) + (lookout ? 0.78 : 0))
  const facing = rotation(mix(medic ? 0.8 : 0.12 + counter, -0.85, fall), mix(0.27 * open - 0.34 * turn + glance, -0.19, fall), 0.07 * lean)
  const head = place(neck, facing, 0, 0.162 * k, 0.048 * k)
  frame(0, hip, torso, k, k * girth)
  frame(1, head, facing)
  if (pack && !patient) frame(2, hip, torso, k, k * girth)
  else hide(2)
  frame(3, hip, pelvis, k, k * girth)
  const side = vec(1, 0, 0).applyQuaternion(torso)
  for (const e of [-1, 1]) {
    const id = e < 0 ? 4 : 10
    const ankle = skier ? vec(e * 0.155, 0.168, 0) : vec(0, 0.166, -e * 0.27)
    if (medic) ankle.set(0.22 * e, 0.167, e < 0 ? -0.57 : 0.19)
    if (patient) ankle.set(0.133 * e, 0.062, e < 0 ? 0.719 : 0.854)
    const socket = place(hip, pelvis, 0.094 * k * e, -0.009, 0)
    const knee = medic && e < 0 ? vec(e * 0.209, 0.081, -0.179)
      : joint(ankle, socket, k * 0.389, k * 0.427,
        vec((1 - fall) * (skier ? e * 0.09 - lean * 0.66 : 1), fall, (1 - fall) * (skier ? 1 : -0.32 * e)))
    const across = vec(1, 0, 0).applyQuaternion(pelvis)
    limb(id, ankle, knee, 0.37, across)
    limb(id + 1, knee, socket, 0.42, across)
    const shoulder = place(hip, torso, e * 0.195 * girth * k, 0.352 * k, 0.002)
    // Pole reaches alternate as the skier unweights. A snowboarder uses
    // both arms for counterbalance and draws them in on the way up.
    const beat = sin(phase * 1.6 + turn) * (1 - idle)
    const reach = e * (beat * 0.056 + turn * 0.105)
    const wrist = skier
      ? vec(e * (0.35 + 0.081 * pressured), high + (0.109 + reach + 0.034 * sin(phase)) * k, 0.46 + reach - 0.121 * idle)
      : vec(0.26 + 0.077 * beat, high + (0.181 + reach + e * lean * 0.29 - idle * 0.165) * k, -e * (0.62 - 0.117 * airborne + 0.057 * stance))
    wrist.x -= 0.56 * lean
    if (medic) wrist.set(e * 0.165, 0.42 + 0.04 * sin(phase + e), 0.59)
    if (patient || fall) wrist.lerp(vec(0.338 * e, 0.073, 0.07), fall)
    const reachVec = wrist.sub(shoulder)
    reachVec.clampLength(0.17, 0.589 * k)
    wrist.add(shoulder)
    const elbow = joint(shoulder, wrist, 0.292 * k, 0.309 * k,
      vec(e * 0.53, -0.5, -0.84).applyQuaternion(torso))
    limb(id + 2, shoulder, elbow, 0.29, side)
    limb(id + 3, elbow, wrist, 0.299, side)
    if (skier && !medic && !patient) {
      const swing = e * cos(phase * 1.6) * (1 - idle)
      const spread = 0.18 + swing * 0.115
      const rise = clamp(wrist.y - (0.19 + 0.181 * swing) * (1 - idle), 0.04, 1.02)
      const tip = wrist.clone().add(vec(e * spread, -rise, -sqrt(1.065 ** 2 - rise ** 2 - spread ** 2)))
      limb(id + 4, wrist, tip, 1.064, side)
    } else hide(id + 4)
    if (medic || patient) frame(id + 5, ankle, rotation(patient ? -1.28 : e < 0 ? 1.52 : 0, 0, 0))
    else hide(id + 5)
  }
}

const suitGLSL = `
  uniform highp sampler2D visitorPoses;
  attribute float visitor;
  void flex(inout vec3 v, inout vec3 n, inout vec3 tint, vec3 at) {
    int y=int(visitor);
    ivec2 j=ivec2(int(tint.x)*4,y);
    mat3 m=mat3(texelFetch(visitorPoses,j,0).xyz,
                texelFetch(visitorPoses,j+ivec2(1,0),0).xyz,
                texelFetch(visitorPoses,j+ivec2(2,0),0).xyz);
    vec4 cloth=texelFetch(visitorPoses,ivec2(${4 * BONES}+int(tint.y),y),0);
    v=at+cloth.w*(m*position+texelFetch(visitorPoses,j+ivec2(3,0),0).xyz);
    n=m*normal;
    if(tint.y==6.) {
      // The top arc of the curved lens catches the bright sky.
      tint.z*=.45+1.5*smoothstep(-.012,.024,position.y);
    }
    tint=cloth.rgb*tint.z;
  }`

export function visitors(skins, people) {
  const data = new Float32Array(people.length * STRIDE * 4)
  const texture = new T.DataTexture(data, STRIDE, people.length, T.RGBAFormat, T.FloatType)
  const motion = skins.flex(suitGLSL, { visitorPoses: { value: texture } })
  const rows = [false, true].map(detail => {
    const batch = skins.fleet(tailor(detail), people.length, { motion })
    const index = new T.InstancedBufferAttribute(new Float32Array(people.length), 1)
    batch.mesh.geometry.setAttribute('visitor', index.setUsage(T.DynamicDrawUsage))
    batch.mesh.name = detail ? 'Skiers · close' : 'Skiers · distant'
    return { ...batch, index }
  })
  people.forEach((p, i) => {
    p.slot = i
    p.suit = outfit(p)
  })
  return {
    rows,
    begin() {
      for (const row of rows) row.mesh.geometry.instanceCount = 0
    },
    add(p, s, edge, time, far) {
      const f = rows[far < 53 ? 1 : 0]
      const i = f.mesh.geometry.instanceCount++
      pose(data, p.slot, p, s, edge, time)
      f.spot.setXYZW(i, s.x, s.y, s.z, 0)
      f.index.setX(i, p.slot)
    },
    flush() {
      for (const f of rows) f.spot.needsUpdate = f.index.needsUpdate = true
      texture.needsUpdate = true
    },
  }
}
