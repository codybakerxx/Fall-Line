import * as T from 'three'
import { smooth } from './world.js'

// What a lake shows upside down: the land, the woods, the sky and whoever
// stands on the shore, drawn once more from below the water, small. Only for
// the lake he can see best, and only while he looks across it: from high above
// there is nothing in it but sky, and water.js finds that by itself.
export const MIRRORED = 3
const up = new T.Vector3(0, 1, 0),
  { hypot, max, min } = Math

// How much of the picture in a lake counts from a place, 0 to 1.
export function sharpness([, x, z, level, rx, rz], eye) {
  const h = eye.y - level
  if (h < 0.12) return 0
  const off = max(0, hypot(eye.x - x, eye.z - z) - max(rx, rz))
  return (1 - smooth(700, 1250, off)) * (1 - smooth(0.5, 0.75, h / hypot(h, off + 0.35 * max(rx, rz))))
}
// The camera on the other side of the water: same picture, upside down, and
// nothing drawn that lies under the surface.
export function below(camera, level, eye) {
  camera.updateMatrixWorld()
  const at = new T.Vector3().setFromMatrixPosition(camera.matrixWorld),
    h = at.y - level,
    to = new T.Vector3(0, 0, -1).transformDirection(camera.matrixWorld),
    head = new T.Vector3(0, 1, 0).transformDirection(camera.matrixWorld)
  eye.position.set(at.x, level - h, at.z)
  // A turn and no reflection, so faces keep their winding. The picture comes out
  // the wrong way round and is read back with the same view.
  eye.up.set(head.x, -head.y, head.z)
  eye.lookAt(at.x + to.x * 100, level - h - to.y * 100, at.z + to.z * 100)
  eye.updateMatrixWorld()
  const p = eye.projectionMatrix.copy(camera.projectionMatrix).elements,
    near = max(camera.near, h * 0.4),
    far = camera.far
  p[10] = -(far + near) / (far - near)
  p[14] = (-2 * far * near) / (far - near)
  const read = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse)
  // The near plane lies in the water: Lengyel's oblique projection.
  const plane = new T.Plane().setFromNormalAndCoplanarPoint(up, new T.Vector3(at.x, level + 0.02, at.z)).applyMatrix4(eye.matrixWorldInverse),
    c = new T.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant),
    q = new T.Vector4((Math.sign(c.x) + p[8]) / p[0], (Math.sign(c.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14])
  c.multiplyScalar(2 / c.dot(q))
  p[2] = c.x
  p[6] = c.y
  p[10] = c.z + 1
  p[14] = c.w
  eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
  return read
}
// tell(eye, on): ground and forest get ready for the other view, and back.
export function addMirror(renderer, scene, quality, tell) {
  const uniforms = {
      mirror: { value: null },
      mirrorAt: { value: new T.Matrix4() },
      // Middle and half width of the lake it belongs to, its level, how much it counts.
      mirrorLake: { value: new T.Vector4() },
      mirrorOn: { value: 0 },
    },
    share = [0.36, 0.42, 0.5, 0.6][quality],
    eye = new T.PerspectiveCamera(),
    size = new T.Vector2(),
    ball = new T.Sphere(),
    frustum = new T.Frustum(),
    m = new T.Matrix4()
  let lakes = [],
    target = null,
    skip = 0
  eye.layers.set(MIRRORED)
  return {
    uniforms,
    set lakes(list) {
      lakes = list
    },
    draw(camera, still = false) {
      let best = null,
        on = 0
      frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      for (const l of lakes) {
        ball.center.set(l[1], l[3], l[2])
        ball.radius = 1.05 * max(l[4], l[5])
        const s = sharpness(l, camera.position)
        if (s > on && frustum.intersectsSphere(ball)) {
          best = l
          on = s
        }
      }
      uniforms.mirrorOn.value = min(1, on * 1.4)
      if (!best) {
        skip = 0
        return false
      }
      // On a phone every other frame has to do. The picture is read with the
      // view it was taken from, so it stays where it belongs.
      const v = uniforms.mirrorLake.value,
        same = v.x === best[1] && v.y === best[2]
      if (quality < 1 && !still && same && skip++ % 2) return false
      v.set(best[1], best[2], 1.45 * max(best[4], best[5]), best[3])
      renderer.getDrawingBufferSize(size)
      const w = max(64, Math.round(size.x * share)),
        h = max(64, Math.round(size.y * share))
      target ??= new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, magFilter: T.LinearFilter, minFilter: T.LinearFilter })
      if (target.width !== w || target.height !== h) target.setSize(w, h)
      uniforms.mirrorAt.value.copy(below(camera, best[3], eye))
      uniforms.mirror.value = null
      tell(eye, true)
      const before = renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, eye)
      renderer.setRenderTarget(before)
      uniforms.mirror.value = target.texture
      tell(camera, false)
      return true
    },
  }
}
