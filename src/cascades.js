import * as T from 'three'

// Three nested shadow volumes centered on the pilot. Snapping the view
// origin in light space prevents stationary terrain shimmering on a turn.
export function cascades(renderer, scene, tier) {
  if (tier < 2)
    return {
      uniforms: {},
      glsl: 'float sunlight(vec3 p, vec3 n){return 1.;}',
      bind() {},
      draw() {},
      invalidate() {},
    }
  const resolution = tier === 3 ? 1536 : 1024
  const solar = new T.Vector3(-0.78, 0.49, -0.38).normalize()
  const uniforms = {}
  let glsl = `
 float softDepth(sampler2D mapTex, vec3 s, float bias){
    float dx=.67/${resolution}.;
    float z=s.z-bias;
    vec2 k=vec2(dx,-dx);
    vec4 taps=vec4(texture2D(mapTex,s.xy+k.xx).r,texture2D(mapTex,s.xy+k.xy).r,
                   texture2D(mapTex,s.xy+k.yx).r,texture2D(mapTex,s.xy+k.yy).r);
    return dot(step(vec4(z),taps),vec4(.25));
 }
 `
  const splits = [18, 148, 1100].map((size, i) => {
    const target = new T.WebGLRenderTarget(resolution, resolution, {
      depthTexture: new T.DepthTexture(resolution, resolution, T.UnsignedIntType),
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
    })
    const extent = size * 3 + 64
    const light = new T.OrthographicCamera(-size, size, size, -size, 0.1, extent * 2)
    light.layers.set(2 + i)
    light.position.copy(solar)
    light.lookAt(0, 0, 0)
    const turn = light.quaternion.clone().invert()
    const proj = new T.Matrix4()
    const last = new T.Vector3(0, 1e8, 0)
    uniforms['ridgeDepth' + i] = { value: target.depthTexture }
    uniforms['ridgeProj' + i] = { value: proj }
    glsl += 'uniform sampler2D ridgeDepth' + i + ';uniform mat4 ridgeProj' + i + ';\n'
    return { target, extent, light, turn, proj, last, size }
  })
  glsl += 'float sunlight(vec3 p, vec3 n){float lum=0.;float remaining=1.;vec3 q;float w;'
  for (let i = 0; i < 3; i++) {
    const { size, extent } = splits[i],
      dx = (size * 2) / resolution
    glsl += `
   if(remaining>.001){
     q=(ridgeProj${i}*vec4(p+n*${dx * 0.78},1.)).xyz*.5+.5;
     w=remaining*(1.-smoothstep(.395,.494,max(abs(q.x-.5),abs(q.y-.5))));
     if(w>0. && q.z>0. && q.z<1.){
       lum+=w*softDepth(ridgeDepth${i},q,${(dx * 0.83) / (2 * extent)});
       remaining-=w;
     }
   }`
  }
  glsl += 'return .2+.8*(lum+remaining);}\n'
  const depth = new T.MeshDepthMaterial({ side: T.DoubleSide, colorWrite: false })
  function bind(pilot) {
    const done = new Set(),
      player = new Set()
    pilot.root.traverse((o) => player.add(o))
    scene.traverse((o) => {
      if (!o.isMesh) return
      const m = o.material
      const land = o.parent.name === 'Mountain'
      if (!land && !m.isMeshPhysicalMaterial) return
      // Foliage cutouts cast baked ground shadows. A solid card in the
      // depth atlas would cast a rectangular shadow across the clearing.
      if (!player.has(o) && !m.alphaTest) {
        o.layers.enable(2)
        o.layers.enable(3)
        o.layers.enable(4)
      }
      if (land || done.has(m)) return
      done.add(m)
      const earlier = m.onBeforeCompile,
        key = m.customProgramCacheKey()
      m.customProgramCacheKey = () => key + '+ridgeShadows'
      m.onBeforeCompile = function (shader, ...args) {
        earlier.call(this, shader, ...args)
        Object.assign(shader.uniforms, uniforms)
        shader.vertexShader =
          'varying vec3 surveyPoint;\n' +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            `
         #include <project_vertex>
         vec4 pointAt=vec4(transformed,1.);
         #ifdef USE_INSTANCING
           pointAt=instanceMatrix*pointAt;
         #endif
         surveyPoint=(modelMatrix*pointAt).xyz;
       `,
          )
        shader.fragmentShader =
          'varying vec3 surveyPoint;\n' +
          glsl +
          shader.fragmentShader.replace(
            '#include <lights_fragment_end>',
            `
       #include <lights_fragment_end>
       float localSun=sunlight(surveyPoint,inverseTransformDirection(normal,viewMatrix));
       reflectedLight.directDiffuse*=localSun;
       reflectedLight.directSpecular*=localSun;
       `,
          )
      }
    })
  }
  const p = new T.Vector3()
  let frame = 0
  function draw(center) {
    const before = renderer.getRenderTarget()
    scene.overrideMaterial = depth
    for (let i = 0; i < 3; i++) {
      const { size, extent, light, turn, target, proj, last } = splits[i]
      const moved = last.distanceToSquared(center)
      if (
        moved < (size * 0.055) ** 2 &&
        frame % (i === 0 ? (moved < 0.0004 ? 4 : 1) : i === 1 ? 3 : 9) !== 0
      )
        continue
      last.copy(center)
      const step = (2 * size) / resolution
      p.copy(center)
        .applyQuaternion(turn)
        .divideScalar(step)
        .round()
        .multiplyScalar(step)
        .applyQuaternion(light.quaternion)
      light.position.copy(p).addScaledVector(solar, extent)
      light.updateMatrixWorld()
      proj.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse)
      renderer.setRenderTarget(target)
      renderer.render(scene, light)
    }
    frame++
    scene.overrideMaterial = null
    renderer.setRenderTarget(before)
  }
  return {
    uniforms,
    glsl,
    bind,
    draw,
    invalidate() {
      frame = 0
    },
  }
}
