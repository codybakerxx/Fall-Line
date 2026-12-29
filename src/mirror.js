import * as T from 'three'
import { smooth } from './world.js'

// What a lake shows upside down: the land, the woods, the sky and whoever
// stands on the shore, drawn once more from below the water, small. Only for
// the lake he can see best, and only while he looks across it: from high above
// there is nothing in it but sky, and water.js finds that by itself.
export const MIRRORED = 3
const up = new T.Vector3(0, 1, 0),
  { hypot, max, min } = Math

// Only reject water when a whole ridge clears the sight line to the far
// shore. Check the entire width at that distance, leaving room for the coarser
// drawn terrain and an approaching crest. A single gap keeps the reflection.
function hidden(eye, shore, radius, height) {
  const dx = shore.x - eye.x, dz = shore.z - eye.z, d = hypot(dx, dz)
  if (!height || d < 2 * radius + 90) return false
  for (let i = 1; i <= 3; i++) {
    const t = (i / 4) * (1 - radius / d),
      x = eye.x + dx * t, z = eye.z + dz * t,
      y = eye.y + (shore.y - eye.y) * t * d / (d + radius) + 24
    if (height(x, z) < y) continue
    const width = (radius * t * d) / (d - radius) + 8,
      n = Math.ceil(width / 8)
    let blocked = true
    for (let j = 1; j <= n; j++) {
      const offset = (j * width) / (d * n)
      if (height(x + dz * offset, z - dx * offset) < y || height(x - dz * offset, z + dx * offset) < y) {
        blocked = false
        break
      }
    }
    if (blocked) return true
  }
  return false
}

// How much of the picture in a lake counts from a place, 0 to 1.
export function sharpness([, x, z, level, rx, rz], eye) {
  const h = eye.y - level
  if (h < 0.12) return 0
  const off = max(0, hypot(eye.x - x, eye.z - z) - max(rx, rz))
  return (1 - smooth(700, 1250, off)) * (1 - smooth(0.5, 0.75, h / hypot(h, off + 0.35 * max(rx, rz))))
}
// The camera on the other side of the water: same picture, upside down, and
// nothing drawn that lies under the surface.
const at = new T.Vector3(), to = new T.Vector3(), head = new T.Vector3(),
  plane = new T.Plane(), point = new T.Vector3(), c = new T.Vector4(), q = new T.Vector4()
export function below(camera, level, eye, read = new T.Matrix4()) {
  camera.updateMatrixWorld()
  at.setFromMatrixPosition(camera.matrixWorld)
  const h = at.y - level
  to.set(0, 0, -1).transformDirection(camera.matrixWorld)
  head.set(0, 1, 0).transformDirection(camera.matrixWorld)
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
  read.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse)
  // The near plane lies in the water: Lengyel's oblique projection.
  plane.setFromNormalAndCoplanarPoint(up, point.set(at.x, level + 0.02, at.z)).applyMatrix4(eye.matrixWorldInverse)
  c.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
  q.set((Math.sign(c.x) + p[8]) / p[0], (Math.sign(c.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14])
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
    position = new T.Vector3(),
    rotation = new T.Quaternion(),
    projection = new T.Matrix4(),
    ball = new T.Sphere(),
    frustum = new T.Frustum(),
    m = new T.Matrix4()
  let lakes = [], height,
    target = null,
    skipped = 0,
    absent = 0,
    previous = null
  eye.layers.set(MIRRORED)
  return {
    uniforms,
    invalidate() { previous = null },
    set lakes(list) {
      lakes = list
    },
    set height(sample) {
      height = sample
    },
    draw(camera, still = false, economy = false) {
      let best = null,
        on = 0
      frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      renderer.getDrawingBufferSize(size)
      const focal = camera.projectionMatrix.elements[5] * size.y * 0.5
      for (const l of lakes) {
        ball.center.set(l[1], l[3], l[2])
        ball.radius = 1.42 * max(l[4], l[5])
        let s = sharpness(l, camera.position)
        if (s <= on || !frustum.intersectsSphere(ball)) continue
        // A horizontal disc can be entirely out of sight even when its
        // enclosing sphere is not. Fade to the survey for a few pixels of lake.
        for (const p of frustum.planes) {
          if (p.distanceToPoint(ball.center) < -ball.radius * hypot(p.normal.x, p.normal.z)) { s = 0; break }
        }
        const d = max(1, camera.position.distanceTo(ball.center) - ball.radius),
          pixels = Math.PI * (focal * ball.radius / d) ** 2 * min(1, (camera.position.y - l[3]) / d)
        s *= smooth(24, 128, pixels)
        if (s > on && !hidden(camera.position, ball.center, ball.radius, height)) {
          best = l
          on = s
        }
      }
      uniforms.mirrorOn.value = min(1, on * 1.4)
      if (!best) {
        previous = null
        // Keep the target across a brief glance away, not an entire run.
        if (target && ++absent >= 180) {
          uniforms.mirror.value = null
          target.dispose()
          target = null
        }
        return false
      }
      absent = 0
      const w = max(64, Math.round(size.x * share)),
        h = max(64, Math.round(size.y * share))
      // Reproject only a recent view. A jump in viewpoint, lens, resolution
      // or time of day would otherwise stretch the old shore across the lake.
      if (!still && best === previous && skipped < (economy ? 2 : quality < 1 ? 1 : 0)
          && target.width === w && target.height === h
          && position.distanceToSquared(camera.position) < 4
          && Math.abs(rotation.dot(camera.quaternion)) > 0.999
          && projection.elements[8] === camera.projectionMatrix.elements[8]
          && projection.elements[9] === camera.projectionMatrix.elements[9]
          && Math.abs(projection.elements[5] - camera.projectionMatrix.elements[5]) < .025
          && Math.abs(projection.elements[0] - camera.projectionMatrix.elements[0]) < .025) {
        skipped++
        return false
      }
      uniforms.mirrorLake.value.set(best[1], best[2], 1.45 * max(best[4], best[5]), best[3])
      target ??= new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, magFilter: T.LinearFilter, minFilter: T.LinearFilter })
      if (target.width !== w || target.height !== h) target.setSize(w, h)
      below(camera, best[3], eye, uniforms.mirrorAt.value)
      uniforms.mirror.value = null
      const before = renderer.getRenderTarget()
      try {
        tell(eye, true)
        renderer.setRenderTarget(target)
        if (!renderer.autoClear) renderer.clear()
        renderer.render(scene, eye)
      } finally {
        renderer.setRenderTarget(before)
        uniforms.mirror.value = target.texture
        tell(camera, false)
      }
      skipped = 0
      previous = best
      position.copy(camera.position)
      rotation.copy(camera.quaternion)
      projection.copy(camera.projectionMatrix)
      return true
    },
  }
}
