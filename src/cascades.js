import * as T from 'three'
import { sun } from './air.js'

// Reserve the ground fragment shader's five surface maps, five sky and
// lighting maps, detail and relief, one slope array and the pilot mask.
export const GROUND_SAMPLERS = 14

// Nested shadow volumes around the pilot. The survey already carries the
// shadows of ridges and woods, so these only hold things near the camera:
// the pilot, trees, rocks, huts and lift towers. Each caster brings its own
// depth material, which lets instanced and cut-out foliage cast real shapes.
export function cascades(renderer, scene, tier, pilotUniforms) {
  // On a 16-slot GPU the shared slope array alone cannot free enough
  // units for three depth maps. Retain both near cascades and hand off
  // distant tree shadows to the survey earlier on those devices.
  const slots = (renderer.capabilities?.maxTextures ?? 32) - GROUND_SAMPLERS
  const sizes = [[], [46], [15, 62, 230], [15, 62, 250]][tier].slice(0, Math.max(0, slots))
  const resolution = [0, 1024, 1536, 2048][tier]
  const uniforms = { ...pilotUniforms }
  const casters = []
  let glsl = `uniform sampler2D silhouette;uniform mat4 sunMatrix;uniform float shadowStrength;
  // Local sky occlusion remains visible under the trees and in blue ice.
  // Squared 3D distance to each boot lets a lifted foot lose its own shade.
  uniform vec3 bootLeft,bootRight;
  uniform vec4 deckPlane;
  float bootShade(vec3 p){
    if(shadowStrength<=0.)return 1.;
    vec3 a=p-bootLeft,b=p-bootRight;
    vec2 cover=clamp(1.-vec2(dot(a,a),dot(b,b))*3.1,0.,1.);
    return 1.-.33*shadowStrength*dot(cover,cover);
  }
  float pilotShade(vec3 p){
    if(shadowStrength<=0.)return 1.;
    vec3 q=(sunMatrix*vec4(p,1.)).xyz*.5+.5;
    // The ground may lie well behind the picture: from a canopy it is far down
    // to the end of a low sun's shadow.
    if(q.z<.02||q.z>4.||min(q.x,q.y)<0.||max(q.x,q.y)>1.)return 1.;
    float receiver=smoothstep(-.6,-.14,dot(vec4(p,1.),deckPlane));
    return 1.-shadowStrength*.9*receiver*texture2D(silhouette,q.xy).r;
  }\n`
  const splits = sizes.map((size, i) => {
    const target = new T.WebGLRenderTarget(resolution, resolution, {
      format: T.RedFormat, // Only the depth attachment is sampled.
      depthTexture: new T.DepthTexture(resolution, resolution, T.UnsignedIntType),
    })
    target.depthTexture.compareFunction = T.LessEqualCompare
    target.depthTexture.minFilter = target.depthTexture.magFilter = T.LinearFilter
    const extent = size * 2 + 130
    const light = new T.OrthographicCamera(-size, size, size, -size, 0.1, extent * 2)
    light.position.copy(sun)
    light.lookAt(0, 0, 0)
    const turn = light.quaternion.clone().invert(),
      proj = new T.Matrix4(),
      last = new T.Vector3(0, 1e8, 0)
    uniforms['shadowMap' + i] = { value: target.depthTexture }
    uniforms['shadowProj' + i] = { value: proj }
    glsl += `uniform highp sampler2DShadow shadowMap${i};uniform mat4 shadowProj${i};\n`
    return { target, extent, light, turn, proj, last, size, frame: -Infinity, updated: -Infinity }
  })
  glsl += 'float ridgeShade(vec3 p,vec3 n,float dist){float lum=0.,left=1.,w;vec3 q;'
  splits.forEach(({ size, extent }, i) => {
    const texel = (size * 2) / resolution,
      // Four bilinear comparisons overlap in a tent at the most distant
      // split. Keep the full footprint around the rider and nearby rails.
      taps = i === 2 ? 4 : 9,
      offset = i === 2 ? 'vec2(float(k%2)-.5,float(k/2)-.5)*1.5' : 'vec2(float(k%3)-1.,float(k/3)-1.)'
    glsl += `
    if(left>.001){
      q=(shadowProj${i}*vec4(p+n*${(texel * 1.4).toFixed(5)},1.)).xyz*.5+.5;
      w=left*(1.-smoothstep(.40,.49,max(abs(q.x-.5),abs(q.y-.5))));
      if(w>0.&&q.z>0.&&q.z<1.){
        float z=q.z-${((texel * 1.3) / (2 * extent)).toFixed(7)},s=0.;
        for(int k=0;k<${taps};k++){vec2 o=${offset}*${(1.15 / resolution).toFixed(7)};s+=texture(shadowMap${i},vec3(q.xy+o,z));}
        lum+=w*s/${taps}.;left-=w;
      }
    }`
  })
  glsl += 'return (lum+left)*pilotShade(p);}\n'
  const p = new T.Vector3(),
    swapped = []
  let frame = 0
  return {
    uniforms,
    glsl,
    sizes,
    // reach: the coarsest volume that should contain this caster.
    add(mesh, depth, reach = 2) {
      if (!splits.length) return
      mesh.userData.reach = reach
      mesh.userData.depth = depth
      casters.push(mesh)
    },
    draw(center, now = performance.now(), economy = false) {
      if (!splits.length) return
      const target = renderer.getRenderTarget()
      splits.forEach((s, i) => {
        const moved = s.last.distanceToSquared(center)
        // Keep nearby moving shadows live. A stationary distant split can
        // coast briefly, with a time limit for lifts even on a slow device.
        const still = moved < (s.size * 0.001) ** 2
        const cadence = economy ? (i === 1 ? 3 : 10) : i === 1 ? 2 : still ? 8 : 5
        if (i && moved < (s.size * 0.04) ** 2 && frame - s.frame < cadence && Math.abs(now - s.updated) < (economy ? 175 : 125)) return
        s.frame = frame
        s.updated = now
        s.last.copy(center)
        const step = (2 * s.size) / resolution
        p.copy(center).applyQuaternion(s.turn).divideScalar(step).round().multiplyScalar(step)
        p.applyQuaternion(s.light.quaternion)
        s.light.position.copy(p).addScaledVector(sun, s.extent)
        s.light.updateMatrixWorld()
        s.proj.multiplyMatrices(s.light.projectionMatrix, s.light.matrixWorldInverse)
        for (const m of casters) {
          if (m.userData.reach < i || !m.visible) continue
          m.layers.enable(4)
          swapped.push(m, m.material)
          m.material = m.userData.depth
        }
        s.light.layers.set(4)
        renderer.setRenderTarget(s.target)
        try {
          if (!renderer.autoClear) renderer.clear()
          renderer.render(scene, s.light)
        } finally {
          for (let j = 0; j < swapped.length; j += 2) {
            const m = swapped[j]
            m.material = swapped[j + 1]
            m.layers.disable(4)
          }
          swapped.length = 0
        }
      })
      frame++
      renderer.setRenderTarget(target)
    },
    // The sun has moved.
    aim() {
      for (const s of splits) {
        s.light.position.copy(sun)
        s.light.up.set(0, 1, 0)
        s.light.lookAt(0, 0, 0)
        s.turn.copy(s.light.quaternion).invert()
        s.last.set(0, 1e8, 0)
      }
      frame = 0
    },
    invalidate() {
      frame = 0
      for (const s of splits) s.last.set(0, 1e8, 0)
    },
  }
}
// Give a built-in lit material the same shadows, shade and clouds as the land.
export function shade(material, shadows, airUniforms, airGLSL) {
  if (material.userData.shaded) return material
  material.userData.shaded = true
  const before = material.onBeforeCompile,
    key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '+land'
  material.onBeforeCompile = function (shader, ...rest) {
    before.call(this, shader, ...rest)
    Object.assign(shader.uniforms, shadows.uniforms, airUniforms)
    // haze() already comes with the fog chunk; keep only what is missing.
    const site = airGLSL.slice(0, airGLSL.indexOf('vec3 horizonColor')).replace('uniform vec3 sunDir,sunColor', 'uniform vec3 sunColor').replace(',horizon;', ';').replace(',alpine;', ';').replace(/uniform vec2 late;uniform vec3 zenith,lowSky,glow;/, '')
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', site + shadows.glsl + 'void main() {')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {vec3 st=siteLight(airPoint.xz);float s=st.x*cloudShade(airPoint)*ridgeShade(airPoint,inverseTransformDirection(normal,viewMatrix),1.);
        reflectedLight.directDiffuse*=s;reflectedLight.directSpecular*=s;
        reflectedLight.indirectDiffuse*=mix(.55,1.,st.y);if(late.y>.02)reflectedLight.indirectDiffuse+=diffuseColor.rgb*lampLight(airPoint,inverseTransformDirection(normal,viewMatrix));}`,
      )
  }
  return material
}
