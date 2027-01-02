// Rigid parts of a moving figure share one draw per level of detail.
// Each texture row holds joint matrices relative to the instance position
// followed by up to sixteen colour swatches. Swatch 6 is the mirrored lens.
import * as T from 'three'

export const stride = bones => bones * 4 + 16
const V = T.Vector3
export const vec = (x, y, z) => new V(x, y, z)
export const rotation = (pitch, yaw, bank) => new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, bank, 'YXZ'))
const orientation = new T.Quaternion(),
  direction = new V(),
  mat = new T.Matrix4(),
  size = new V(),
  shift = new V()
const axisX = new V(),
  axisZ = new V(),
  unit = new T.Quaternion()
export const place = (origin, q, x, y, z) => vec(x, y, z).applyQuaternion(q).add(origin)

// The knee lies at the intersection of two spheres. Keep the soles at the
// edges of the bindings when the hips cross over them during an edge change.
export function joint(a, b, length, reach, forward) {
  const axis = b.clone().sub(a),
    d = Math.max(0.01, axis.length())
  axis.divideScalar(d)
  const along = (length * length - reach * reach + d * d) / (2 * d)
  forward.addScaledVector(axis, -forward.dot(axis)).normalize()
  return forward
    .multiplyScalar(Math.sqrt(Math.max(0.0004, length * length - along * along)))
    .addScaledVector(axis, along)
    .add(a)
}

export function joints(buffer, base, ground, k, girth) {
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
  return { frame, limb, hide }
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
    vec4 cloth=texelFetch(visitorPoses,ivec2(textureSize(visitorPoses,0).x-16+int(tint.y),y),0);
    v=at+cloth.w*(m*position+texelFetch(visitorPoses,j+ivec2(3,0),0).xyz);
    n=m*normal;
    if(tint.y==6.) {
      // The top arc of the curved lens catches the bright sky.
      tint.z*=.45+1.5*smoothstep(-.012,.024,position.y);
    }
    tint=cloth.rgb*tint.z;
  }`

export function figures(skins, count, bones) {
  const width = stride(bones)
  const data = new Float32Array(count * width * 4)
  const texture = new T.DataTexture(data, width, count, T.RGBAFormat, T.FloatType)
  const motion = skins.flex(suitGLSL, { visitorPoses: { value: texture } })
  const rows = []
  function batch(builder, size, name) {
    const fleet = skins.fleet(builder, size, { motion })
    const index = new T.InstancedBufferAttribute(new Float32Array(size), 1)
    fleet.mesh.geometry.setAttribute('visitor', index.setUsage(T.DynamicDrawUsage))
    fleet.mesh.name = name
    rows.push({ ...fleet, index })
  }
  return {
    data,
    rows,
    batch,
    begin() {
      for (const row of rows) row.mesh.geometry.instanceCount = 0
    },
    flush() {
      let visible = false
      for (const f of rows) {
        const n = f.mesh.geometry.instanceCount
        if (!n) continue
        visible = true
        for (const attribute of [f.spot, f.index]) {
          attribute.clearUpdateRanges()
          attribute.addUpdateRange(0, n * attribute.itemSize)
          attribute.needsUpdate = true
        }
      }
      if (visible) texture.needsUpdate = true
    },
  }
}
