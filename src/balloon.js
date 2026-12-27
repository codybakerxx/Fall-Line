import * as T from 'three'
import { clamp } from './world.js'

// Keep one compact copy of the envelope and one of each basket, regardless of
// colour or crew. The detailed render arrays are released on phones.
export function shell(b, first = 0) {
  const base = b.i[first]
  return {
    vertices: new Float32Array(b.p.slice(3 * base)),
    indices: new Uint16Array(b.i.slice(first).map(i => i - base)),
  }
}

// Sweep a flight step through the same triangles the player sees, including
// the mouth, burner supports and open doorway. Work in balloon coordinates.
const ray = new T.Ray(), end = new T.Vector3(), point = new T.Vector3(),
  a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3()
function sweep({ vertices, indices }, limit) {
  let hit = null
  for (let i = 0; i < indices.length; i += 3) {
    a.fromArray(vertices, 3 * indices[i])
    b.fromArray(vertices, 3 * indices[i + 1])
    c.fromArray(vertices, 3 * indices[i + 2])
    if (!ray.intersectTriangle(a, b, c, false, point)) continue
    const d = ray.origin.distanceTo(point)
    if (d > limit) continue
    const normal = T.Triangle.getNormal(a, b, c, new T.Vector3())
    if (normal.dot(ray.direction) > 0) normal.negate()
    hit = { normal, at: point.clone(), d }
    limit = d
  }
  return hit
}

const angles = new T.Euler(), inverse = new T.Quaternion()
function attitude(o) {
  // Same roll, pitch and yaw order as the instanced material.
  return inverse.setFromEuler(angles.set(o.sway, o.yaw, o.sway * 0.7, 'YXZ'))
}

export function contact(o, fabric, basket, from, run, time) {
  const pose = attitude(o).invert()
  ray.origin.fromArray(from).sub(o).applyQuaternion(pose)
  end.copy(run).sub(o).applyQuaternion(pose)
  ray.direction.subVectors(end, ray.origin)
  const length = ray.direction.length()
  if (length < 1e-7) return null
  ray.direction.divideScalar(length)
  // The leading edge of his torso is a little ahead of the pelvis probe.
  const radius = 0.26, limit = length + radius,
    top = Math.max(ray.origin.y, end.y) + radius,
    bottom = Math.min(ray.origin.y, end.y) - radius
  let hit = top >= 3.75 && bottom < 24.0 && sweep(fabric, limit)
  if (hit) hit.kind = 'fabric'
  if (bottom < 4.71 && top > -0.23) {
    const wood = sweep(basket, hit ? hit.d : limit)
    if (wood) hit = { ...wood, kind: 'basket' }
  }
  if (!hit) return null
  const { kind, normal, at, d } = hit
  const speed = -normal.dot(ray.direction) * run.speed
  const dir = ray.direction.clone()
  pose.invert()
  const p = ray.at(Math.max(0, d - radius), point).applyQuaternion(pose).add(o),
    n = normal.clone().applyQuaternion(pose)
  return { kind, time, speed, at, dir, normal, x: p.x, y: p.y, z: p.z, nx: n.x, ny: n.y, nz: n.z }
}

export const balloonGLSL = `
  uniform vec4 basketPivot, clothDent;
  uniform vec3 strikeAxis;
  vec3 pendulum(vec3 p, float c, float s) {
    return c*p + s*cross(strikeAxis,p) + (1.-c)*dot(strikeAxis,p)*strikeAxis;
  }
  void flex(inout vec3 v, inout vec3 n, inout vec3 tint, vec3 base) {
    if (basketPivot.w==0. && clothDent.w==0.) return;
    if (distance(base,basketPivot.xyz)>.1) return;
    if (clothDent.w!=0. && v.y-base.y>3.65) {
      // The cloth dimples most under his body and pulls the next few gores
      // along with it. Use the slope of the dimple for its lighting.
      vec3 d=v-clothDent.xyz;
      float weight=exp(-.128*dot(d,d)),depth=clothDent.w*weight;
      v-=strikeAxis*depth;
      n=normalize(n-d*(.256*depth*dot(n,strikeAxis)));
      // The centre loses skylight as it folds inward. A narrow surrounding
      // lip catches light, and the contrast reverses on the first rebound.
      float lip=4.*weight*(1.-weight);
      tint*=1.+clamp(clothDent.w*(.13*lip-.49*weight*weight),-.56,.16);
    } else if (basketPivot.w!=0. && v.y-base.y<4.65) {
      // The wires stay pinned to the envelope while the riders, frame and
      // basket swing together beneath it.
      float c=cos(basketPivot.w),s=sin(basketPivot.w);
      vec3 pin=base+vec3(0.,4.7,0.);
      v=pin+pendulum(v-pin,c,s);
      n=pendulum(n,c,s);
    }
  }
`

export function balloonMotion() {
  const pivot = new T.Vector4(0, 0, 0, 0), dent = new T.Vector4(0, 0, 0, 0), axis = new T.Vector3()
  return {
    uniforms: { basketPivot: { value: pivot }, clothDent: { value: dent }, strikeAxis: { value: axis } },
    // Pure functions of world time, including seeking back through a replay.
    update(o, hit, time) {
      dent.w = pivot.w = 0
      if (!hit) return
      const t = time - hit.time
      if (t < 0 || t > 7) return
      pivot.set(o.x, o.y, o.z, 0)
      const power = clamp(hit.speed / 55)
      if (hit.kind === 'fabric') {
        const pose = attitude(o)
        axis.copy(hit.normal).applyQuaternion(pose)
        point.copy(hit.at).applyQuaternion(pose).add(o)
        const depth = (0.62 + power * 1.85) * Math.sin(10 * t) * Math.exp(-3.8 * t)
        dent.set(point.x, point.y, point.z, depth)
      } else {
        // An off-centre vertical strike still rocks the basket.
        axis.set(-hit.dir.z + hit.at.z * hit.dir.y * 0.25, 0, hit.dir.x - hit.at.x * hit.dir.y * 0.25)
        if (axis.lengthSq() < 0.001) axis.set(1, 0, 0)
        axis.normalize().applyQuaternion(attitude(o))
        pivot.w = (0.038 + 0.104 * power) * Math.sin(2.12 * t) * Math.exp(-0.71 * t)
      }
    },
  }
}
