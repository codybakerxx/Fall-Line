import * as T from 'three'
import { smooth } from './world.js'
import { sun } from './air.js'
import { SHADOW_ONLY } from './canopy.js'

// A tiny orthographic pass contains just the pilot, including the live suit.
// The terrain samples it along the sunlight direction even in helmet view.
export function pilotShadow(renderer, pilot, world) {
  const size = 256
  const mask = new T.WebGLRenderTarget(size, size, {
    format: T.RedFormat,
    depthBuffer: false,
    minFilter: T.LinearMipmapLinearFilter,
    generateMipmaps: true,
  })
  const light = new T.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.03, 13)
  light.layers.enable(SHADOW_ONLY)
  const dir = sun
  const projection = new T.Matrix4()
  const uniforms = {
    bootLeft: { value: new T.Vector3() },
    bootRight: { value: new T.Vector3() },
    silhouette: { value: mask.texture },
    sunMatrix: { value: projection },
    shadowStrength: { value: 0 },
    deckPlane: { value: new T.Vector4(0, 0, 0, 1) },
  }
  const shade = new T.MeshBasicMaterial({ side: T.DoubleSide, depthTest: false, depthWrite: false })
  const casters = new T.Scene()
  casters.background = new T.Color(0)
  casters.overrideMaterial = shade
  // Share the world-space rig for one extra render pass without reparenting it.
  casters.children.push(pilot.root)
  const canopy = pilot.root.getObjectByName('Parachute')
  const center = new T.Vector3()
  function draw(bike, support) {
    const root = pilot.root,
      p = bike?.center ?? root.position
    const altitude = p.y - (world.surface ?? world.height)(p.x, p.z, p.y)
    uniforms.shadowStrength.value = 1 - smooth(14, 24, altitude)
    if (!uniforms.shadowStrength.value) return
    // A mask projected along the sun can otherwise print a second
    // rider on the dirt below a raised bridge. Clip its far side to
    // the tangent at the tyres, with some room for the curved planks.
    const receiver = uniforms.deckPlane.value
    if (support?.surface === 'wood' && !support.air) {
      const { x, z, bed, heading, grade, cross } = support
      const f = Math.tan(grade), l = Math.tan(cross)
      const dx = Math.sin(heading), dz = Math.cos(heading)
      const u = f * dx - l * dz, v = f * dz + l * dx
      receiver.set(u, 1, v, -(x * u + bed + z * v))
    } else receiver.set(0, 0, 0, 1)
    if (!bike) pilot.flushCloth?.()
    // Frame the complete canopy and suspension lines when deployed.
    const wide = !bike && canopy?.visible
    light.zoom = wide ? 0.225 : bike?.zoom ?? 1
    light.updateProjectionMatrix()
    // Follow the local suspension axis through canopy rolls and loops.
    if (wide) center.copy(canopy.userData.middle).multiplyScalar(0.5).applyQuaternion(root.quaternion).add(p)
    else center.copy(p)
    light.position.copy(center).addScaledVector(dir, 6.5)
    light.lookAt(center)
    light.updateMatrixWorld()
    projection.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse)
    const visible = root.visible
    const prior = renderer.getRenderTarget()
    if (!bike) root.visible = true
    renderer.setRenderTarget(mask)
    try {
      renderer.render(bike?.silhouette ?? casters, light)
      // Read the animated ankles after the mask updated their matrices.
      // The same two joints drive both outfits, playback and falls.
      if (bike) {
        uniforms.bootLeft.value.set(0, -1e5, 0)
        uniforms.bootRight.value.set(0, -1e5, 0)
      } else if (pilot.joints) {
        uniforms.bootLeft.value.setFromMatrixPosition(pilot.joints.BootL.matrixWorld)
        uniforms.bootRight.value.setFromMatrixPosition(pilot.joints.BootR.matrixWorld)
      }
    } finally {
      renderer.setRenderTarget(prior)
      root.visible = visible
    }
  }
  // What he rides on throws a shadow with him.
  const add = (more) => casters.children.push(...more)
  return { draw, uniforms, add }
}
