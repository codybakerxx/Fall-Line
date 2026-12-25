import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { Builder, hex } from './build.js'
import { surfaceGLSL } from './ground.js'

// Whatever walks about on the Fourteeners: hikers, elk, mountain goats and
// marmots. Each is one mesh whose legs, arms and head swing in the vertex
// shader, so a herd is one draw call and nobody slides over the grass.
//
// limb: the joint as height and place along the body, how far it swings, and
//       when: 0 to 1 of a stride. A head has 9 there and nods by itself.
// knee: the lower joint, and 1 below it.
const { cos, sin, PI, hypot } = Math

export class Body extends Builder {
  constructor() {
    super()
    this.limb = []
    this.knee = []
    this.joint(null)
  }
  joint(limb, knee = null) {
    this.fill()
    this.now = [limb ?? [0, 0, 0, 0], knee ?? [0, 0, 0]]
    return this
  }
  // What was built since the last joint hangs on that one.
  fill() {
    while (this.limb && this.limb.length / 4 < this.p.length / 3) {
      this.limb.push(...this.now[0])
      this.knee.push(...this.now[1])
    }
  }
}
export function herd(scene, world, maps, shadows, build, count, reach) {
  const b = new Body()
  build(b)
  b.fill()
  const g = new T.InstancedBufferGeometry(),
    put = (name, data, n) => g.setAttribute(name, new T.BufferAttribute(new Float32Array(data), n)),
    spot = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(T.DynamicDrawUsage),
    gait = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(T.DynamicDrawUsage)
  put('position', b.p, 3)
  put('normal', b.n, 3)
  put('paint', b.c, 3)
  put('limb', b.limb, 4)
  put('knee', b.knee, 3)
  g.setIndex(b.i)
  g.setAttribute('spot', spot)
  g.setAttribute('gait', gait)
  g.instanceCount = 0
  const uniforms = { ...air, ...shadows.uniforms, detail: { value: maps.detail }, relief: { value: maps.relief }, slopes: { value: null } },
    vertexShader = `attribute vec3 paint,knee;attribute vec4 limb,spot,gait;varying vec3 P,N,C;varying float up;
    // gait: where in its stride, how wide it steps, how low the head hangs, pitch of the ground.
    vec2 turned(vec2 v,float a){float c=cos(a),s=sin(a);return vec2(c*v.x-s*v.y,s*v.x+c*v.y);}
    void main(){
      vec3 v=position,n=normal;
      if(limb.w>5.){float a=gait.z*limb.z;v.yz=turned(v.yz-limb.xy,-a)+limb.xy;n.yz=turned(n.yz,-a);}
      else if(limb.z!=0.){
        float w=6.2831853*(gait.x+limb.w),a=limb.z*gait.y*sin(w);
        // The foot lifts and the knee folds while the leg comes forward.
        float k=knee.z*gait.y*max(0.,cos(w))*1.15;v.yz=turned(v.yz-knee.xy,k*sign(limb.z))+knee.xy;n.yz=turned(n.yz,k*sign(limb.z));
        v.yz=turned(v.yz-limb.xy,-a)+limb.xy;n.yz=turned(n.yz,-a);
      }
      v.y+=.018*gait.y*cos(12.566371*gait.x);
      v.yz=turned(v.yz,gait.w);n.yz=turned(n.yz,gait.w);
      float c=cos(spot.w),s=sin(spot.w);v=vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z);N=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);
      P=v+spot.xyz;C=paint;up=position.y;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
    mesh = new T.Mesh(
      g,
      new T.ShaderMaterial({
        uniforms,
        defines: { LEVEL: world.quality },
        vertexShader,
        fragmentShader: `varying vec3 P,N,C;varying float up;${airGLSL}${surfaceGLSL}${shadows.glsl}
        void main(){vec3 n=normalize(N);float dist=distance(P,cameraPosition);vec3 site=siteLight(P.xz);
        vec3 c=C*(.84+.32*texture2D(drift,(P.xy+P.zx)*.9).a);
        c=lit(c,n,P,site,ridgeShade(P,n,dist),.72+.28*smoothstep(-.6,.4,n.y),cameraPosition,.85);
        gl_FragColor=vec4(haze(c,P,cameraPosition),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
      }),
    )
  mesh.frustumCulled = false
  mesh.visible = false
  scene.add(mesh)
  shadows.add(mesh, new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader: 'void main(){gl_FragColor=vec4(1.);}' }), 1)
  // `list`: { x, y, z, yaw, stride, step, head, pitch }. Only those near enough are drawn.
  return (list, eye) => {
    let k = 0
    for (const o of list) {
      if (k >= count || hypot(o.x - eye.x, o.y - eye.y, o.z - eye.z) > reach) continue
      spot.setXYZW(k, o.x, o.y, o.z, o.yaw)
      gait.setXYZW(k++, o.stride ?? 0, o.step ?? 0, o.head ?? 0, o.pitch ?? 0)
    }
    g.instanceCount = k
    mesh.visible = k > 0
    if (k) spot.needsUpdate = gait.needsUpdate = true
  }
}

const L = 0
// Somebody with a pack on, on the way up. Feet at the origin, facing +z.
export function hiker(b, { coat, legs, pack, hat, hair = hex(0x4a3423), tone, poles = true, shorts = false }) {
  const tube = (p, q, r0, r1, c) => b.tube(p, q, r0, r1, c, L, 8),
    ball = (p, r, c) => b.ball(...p, ...(Array.isArray(r) ? r : [r, r, r]), c, L, 8)
  for (const e of [-1, 1]) {
    const x = e * 0.095,
      phase = e > 0 ? 0.5 : 0
    b.joint([0.92, 0, 0.52, phase], [0.49, 0.01, 0])
    tube([x, 0.93, 0], [x * 1.05, 0.49, 0.01], 0.094, 0.066, legs)
    b.joint([0.92, 0, 0.52, phase], [0.49, 0.01, 1])
    tube([x * 1.05, 0.5, 0.01], [x * 1.1, 0.12, -0.02], 0.062, 0.046, shorts ? tone : legs)
    ball([x * 1.1, 0.06, 0.05], [0.05, 0.06, 0.135], hex(0x3a2b20))
    tube([x * 1.1, 0.1, -0.02], [x * 1.1, 0.17, -0.02], 0.054, 0.058, hex(0x8a8274))
  }
  for (const e of [-1, 1]) {
    // Arms go against the legs. A pole in each hand comes along.
    b.joint([1.4, 0.03, 0.42, e > 0 ? 0 : 0.5])
    const hand = [e * 0.25, 1.02, 0.27]
    ball([e * 0.172, 1.385, 0.035], [0.056, 0.062, 0.06], coat)
    tube([e * 0.176, 1.39, 0.035], [e * 0.235, 1.13, 0.03], 0.056, 0.046, coat)
    ball([e * 0.235, 1.13, 0.03], 0.046, coat)
    tube([e * 0.235, 1.13, 0.03], hand, 0.045, 0.034, coat)
    ball(hand, [0.032, 0.042, 0.042], tone)
    if (poles) tube([hand[0], hand[1] + 0.12, hand[2] + 0.02], [hand[0] + e * 0.05, 0.03, hand[2] - 0.16], 0.011, 0.008, hex(0x3d4348))
  }
  b.joint(null)
  ball([0, 0.95, 0], [0.165, 0.12, 0.12], legs)
  // A jacket: loose at the hem, broader at the shoulders, a collar.
  const low = coat.map((v) => v * 0.72)
  b.loft([[0.87, 0.168, 0.125, 0], [0.9, 0.165, 0.122, 0], [1.04, 0.142, 0.108, 0.012], [1.2, 0.158, 0.116, 0.035], [1.33, 0.18, 0.118, 0.045], [1.41, 0.165, 0.1, 0.048], [1.46, 0.105, 0.078, 0.052], [1.5, 0.068, 0.064, 0.058], [1.545, 0.066, 0.062, 0.062]].map(([y, w, d, z]) => Array.from({ length: 14 }, (_, i) => [w * cos((i / 14) * 2 * PI), y, z + d * sin((i / 14) * 2 * PI)])), (r) => [r === 0 || r === 7 ? low : coat, L], { crease: 0.2 })
  // The pack: a tall bag, its lid, a rolled mat under it, straps in front.
  if (pack) {
    const rings = [[0.92, 0.12], [0.98, 0.165], [1.2, 0.18], [1.45, 0.165], [1.52, 0.12]].map(([y, w]) => Array.from({ length: 10 }, (_, i) => [w * cos((i / 10) * 2 * PI), y, -0.23 + 0.115 * sin((i / 10) * 2 * PI)]))
    b.loft(rings, () => [pack, L], { crease: 0.4 })
    ball([0, 1.55, -0.22], [0.165, 0.065, 0.12], pack.map((v) => v * 0.6))
    tube([-0.2, 0.9, -0.24], [0.2, 0.9, -0.24], 0.065, 0.065, hex(0x6d7f8a))
    for (const e of [-1, 1]) tube([e * 0.1, 1.45, 0.13], [e * 0.13, 1.08, 0.15], 0.02, 0.02, pack.map((v) => v * 0.5))
  }
  tube([0, 1.48, 0.05], [0, 1.565, 0.07], 0.06, 0.056, tone)
  ball([0, 1.635, 0.075], [0.082, 0.112, 0.098], tone)
  ball([0, 1.665, 0.055], [0.09, 0.1, 0.1], hair)
  // Nose and sunglasses, for whoever comes that close.
  ball([0, 1.62, 0.172], [0.014, 0.022, 0.018], tone)
  for (const e of [-1, 1]) ball([e * 0.033, 1.65, 0.158], [0.03, 0.02, 0.014], hex(0x15171a))
  if (hat) {
    // A brim all round.
    ball([0, 1.7, 0.06], [0.096, 0.075, 0.106], hat)
    b.tube([0, 1.68, 0.065], [0, 1.695, 0.065], 0.175, 0.17, hat, L, 12)
    b.face(Array.from({ length: 12 }, (_, i) => [0.172 * cos((-i / 12) * 2 * PI), 1.695, 0.065 + 0.172 * sin((-i / 12) * 2 * PI)]), hat, L)
    b.face(Array.from({ length: 12 }, (_, i) => [0.172 * cos((i / 12) * 2 * PI), 1.68, 0.065 + 0.172 * sin((i / 12) * 2 * PI)]), hat, L)
  }
}
// A body from ribs along z: [z, height of the middle, half width, half height].
function trunk(b, ribs, paint) {
  b.loft(ribs.map(([z, y, w, h]) => Array.from({ length: 12 }, (_, i) => [w * cos((i / 12) * 2 * PI), y + h * sin((i / 12) * 2 * PI), z])), (r, i) => [paint(r, i), L], { crease: 0.3 })
}
// Four legs that walk one after the other. hip: [z front, z back, half width, height, knee].
function legs(b, { front, back, wide, hip, knee, thick, upper, lower, hoof }) {
  for (const [z, e, phase, hind] of [[front, -1, 0.25, 0], [front, 1, 0.75, 0], [back, -1, 0, 1], [back, 1, 0.5, 1]]) {
    const x = e * wide,
      kz = z + (hind ? -0.07 : 0.01) * hip
    b.joint([hip, z, 0.42, phase], [knee, kz, 0])
    b.tube([x, hip + 0.06 * hip, z], [x * 0.92, knee, kz], thick * (hind ? 1.75 : 1.4), thick * 0.75, upper, L, 8)
    b.joint([hip, z, 0.42, phase], [knee, kz, 1])
    b.tube([x * 0.92, knee + 0.01, kz], [x * 0.92, 0.07 * hip, z], thick * 0.72, thick * 0.5, lower, L, 7)
    b.tube([x * 0.92, 0.075 * hip, z], [x * 0.92, -0.01, z + 0.02], thick * 0.6, thick * 0.75, hoof, L, 7)
  }
  b.joint(null)
}
export function elk(b, bull) {
  const tan = hex(0xa98558),
    pale = hex(0xd3b98c),
    dark = hex(0x4b3322),
    s = bull ? 1.12 : 1
  legs(b, { front: 0.46 * s, back: -0.58 * s, wide: 0.17 * s, hip: 0.92 * s, knee: 0.47 * s, thick: 0.062 * s, upper: tan, lower: dark, hoof: hex(0x201812) })
  // Haunches and shoulders stand out from the barrel.
  for (const e of [-1, 1]) {
    b.ball(e * 0.13 * s, 1.06 * s, -0.56 * s, 0.13 * s, 0.27 * s, 0.22 * s, tan, L, 10)
    b.ball(e * 0.14 * s, 1.02 * s, 0.44 * s, 0.1 * s, 0.27 * s, 0.17 * s, tan, L, 10)
  }
  trunk(b, [[-0.84, 1.2, 0.03, 0.05], [-0.8, 1.19, 0.13, 0.15], [-0.62, 1.17, 0.2, 0.22], [-0.3, 1.15, 0.22, 0.21], [0.05, 1.12, 0.24, 0.25], [0.34, 1.12, 0.23, 0.29], [0.56, 1.18, 0.18, 0.26], [0.72, 1.28, 0.11, 0.18], [0.8, 1.32, 0.02, 0.03]].map((r) => r.map((v) => v * s)), (r) => (r < 1 ? pale : r > 5 ? [tan, dark].reduce((a, c) => a.map((v, i) => (v + c[i]) / 2)) : tan))
  b.ball(0, 1.17 * s, -0.87 * s, 0.07, 0.1, 0.05, pale, L, 7)
  const top = [1.24 * s, 0.6 * s]
  b.joint([...top, 1, 9])
  // Neck and head are flat from side to side.
  b.loft([[0.5, 1.16, 0.13, 0.25], [0.66, 1.33, 0.115, 0.2], [0.8, 1.5, 0.09, 0.14], [0.88, 1.62, 0.075, 0.1]].map(([z, y, w, h]) => Array.from({ length: 10 }, (_, i) => [w * s * cos((i / 10) * 2 * PI), (y + h * 0.75 * sin((i / 10) * 2 * PI)) * s, (z - h * 0.65 * sin((i / 10) * 2 * PI)) * s])), () => [dark, L], { crease: 0.3 })
  trunk(b, [[0.8, 1.64, 0.03, 0.04], [0.84, 1.64, 0.085, 0.1], [0.95, 1.63, 0.085, 0.1], [1.08, 1.59, 0.06, 0.075], [1.24, 1.55, 0.045, 0.052], [1.3, 1.545, 0.03, 0.035]].map((r) => r.map((v) => v * s)), () => hex(0x6b4a30))
  b.ball(0, 1.55 * s, 1.3 * s, 0.035 * s, 0.035 * s, 0.025 * s, hex(0x1e1814), L, 7)
  for (const e of [-1, 1]) {
    b.tube([e * 0.07, 1.66 * s, 0.86 * s], [e * 0.24, 1.72 * s, 0.82 * s], 0.05, 0.012, tan, L, 5)
    if (!bull) continue
    // One beam that sweeps back, with tines that point forward and up.
    const bone = hex(0x9c8461)
    let p = [e * 0.06, 1.7 * s, 0.88 * s]
    for (let i = 0; i < 6; i++) {
      const t = i / 6,
        q = [p[0] + e * (0.14 - 0.05 * t), p[1] + 0.17 + 0.03 * t, p[2] - 0.12 - 0.06 * t]
      b.tube(p, q, 0.028 * (1.1 - t * 0.7), 0.028 * (0.95 - t * 0.7), bone, L, 6)
      const long = i === 3 ? 0.42 : 0.28
      b.tube(p, [p[0] + e * 0.06, p[1] + long * (0.35 + 0.6 * t), p[2] + long * (1 - 0.75 * t)], 0.02 * (1.1 - t * 0.5), 0.004, bone, L, 5)
      p = q
    }
  }
  b.joint(null)
}
export function goat(b, young) {
  const s = young ? 0.6 : 1,
    white = hex(0xf0ebdd),
    cream = hex(0xddd2ba),
    black = hex(0x1d1a19)
  legs(b, { front: 0.32 * s, back: -0.36 * s, wide: 0.13 * s, hip: 0.56 * s, knee: 0.3 * s, thick: 0.058 * s, upper: white, lower: cream, hoof: black })
  trunk(b, [[-0.6, 0.72, 0.04, 0.05], [-0.54, 0.7, 0.16, 0.2], [-0.3, 0.68, 0.23, 0.27], [0, 0.69, 0.24, 0.28], [0.24, 0.76, 0.22, 0.31], [0.4, 0.78, 0.17, 0.26], [0.5, 0.78, 0.06, 0.1]].map((r) => r.map((v) => v * s)), (r, i) => (i > 6 ? cream : white))
  // A shaggy skirt on chest and thighs.
  for (const [z, w] of [[0.32, 0.17], [-0.36, 0.17]]) for (const e of [-1, 1]) b.tube([e * w * 0.8 * s, 0.6 * s, z * s], [e * w * 0.78 * s, 0.3 * s, z * s], 0.12 * s, 0.075 * s, white, L, 8)
  b.joint([0.84 * s, 0.38 * s, 1, 9])
  b.tube([0, 0.82 * s, 0.34 * s], [0, 0.98 * s, 0.6 * s], 0.15 * s, 0.09 * s, white, L, 9)
  b.tube([0, 1.0 * s, 0.56 * s], [0, 0.88 * s, 0.84 * s], 0.085 * s, 0.045 * s, white, L, 8)
  b.ball(0, 0.875 * s, 0.85 * s, 0.035 * s, 0.03 * s, 0.03 * s, black, L, 6)
  b.tube([0, 0.86 * s, 0.76 * s], [0, 0.7 * s, 0.72 * s], 0.045 * s, 0.008, white, L, 6)
  for (const e of [-1, 1]) {
    b.ball(e * 0.06 * s, 0.985 * s, 0.68 * s, 0.014 * s, 0.014 * s, 0.014 * s, black, L, 5)
    b.tube([e * 0.07 * s, 1.03 * s, 0.56 * s], [e * 0.17 * s, 1.04 * s, 0.52 * s], 0.026 * s, 0.006, cream, L, 5)
    if (!young) {
      b.tube([e * 0.035, 1.05, 0.6], [e * 0.055, 1.2, 0.56], 0.02, 0.014, black, L, 6)
      b.tube([e * 0.055, 1.2, 0.56], [e * 0.07, 1.3, 0.48], 0.014, 0.003, black, L, 6)
    }
  }
  b.joint(null)
}
// Sitting up on a rock, to see who comes.
export function marmot(b) {
  const fur = hex(0x8a6a44),
    belly = hex(0xb98a4a),
    dark = hex(0x4a3a2c)
  b.loft([[0, 0.06, 0.02], [0.03, 0.13, 0.02], [0.12, 0.145, 0.02], [0.24, 0.115, 0.03], [0.34, 0.085, 0.04], [0.4, 0.05, 0.05]].map(([y, w, z]) => Array.from({ length: 9 }, (_, i) => [w * cos((i / 9) * 2 * PI), y, z + w * 0.95 * sin((i / 9) * 2 * PI)])).reverse(), (r, i) => [i > 1 && i < 4 ? belly : fur, L], { crease: 0.3 })
  b.tube([0, 0.05, -0.1], [0, 0.04, -0.34], 0.05, 0.025, dark, L, 6)
  for (const e of [-1, 1]) {
    b.tube([e * 0.07, 0.27, 0.1], [e * 0.04, 0.2, 0.17], 0.024, 0.015, fur, L, 5)
    b.ball(e * 0.08, 0.02, 0.12, 0.035, 0.025, 0.06, dark, L, 5)
  }
  b.joint([0.38, 0.05, 1, 9])
  b.ball(0, 0.44, 0.07, 0.062, 0.058, 0.08, fur, L, 8)
  b.ball(0, 0.425, 0.145, 0.032, 0.028, 0.032, hex(0xd9cbb0), L, 6)
  b.ball(0, 0.435, 0.175, 0.012, 0.01, 0.01, hex(0x1a1512), L, 4)
  for (const e of [-1, 1]) {
    b.ball(e * 0.045, 0.49, 0.045, 0.016, 0.016, 0.01, dark, L, 5)
    b.ball(e * 0.04, 0.455, 0.125, 0.009, 0.009, 0.009, hex(0x14100d), L, 4)
  }
  b.joint(null)
}
// An eagle that hardly ever beats its wings.
export function eagle(b) {
  const brown = hex(0x3a281b),
    gold = hex(0x7d5a30),
    light = hex(0x6b5138)
  trunk(b, [[-0.42, 0, 0.03, 0.03], [-0.3, 0, 0.07, 0.06], [0, 0, 0.1, 0.09], [0.2, 0.01, 0.07, 0.07], [0.34, 0.02, 0.05, 0.05], [0.42, 0.015, 0.015, 0.015]], (r) => (r > 2 ? gold : brown))
  const both = (f, c) => {
    b.face(f, c, L)
    b.face([...f].reverse(), c, L)
  }
  both([[-0.05, 0, -0.3], [0.05, 0, -0.3], [0.17, 0, -0.62], [0, 0, -0.68], [-0.17, 0, -0.62]], brown)
  for (const e of [-1, 1]) {
    b.joint([0, 0, 0, 0])
    both([[e * 0.08, 0.02, 0.17], [e * 0.6, 0.08, 0.25], [e * 0.6, 0.06, -0.14], [e * 0.08, 0.01, -0.2]], brown)
    both([[e * 0.6, 0.08, 0.25], [e * 0.92, 0.11, 0.14], [e * 0.86, 0.09, -0.12], [e * 0.6, 0.06, -0.14]], light)
    // Fingers at the tip.
    for (let i = 0; i < 5; i++) both([[e * 0.89, 0.105, 0.13 - i * 0.05], [e * (1.17 - i * 0.035), 0.17 - i * 0.012, 0.1 - i * 0.085], [e * 0.87, 0.1, 0.08 - i * 0.05]], brown)
  }
}
