import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const safeColor = `
  vec3 seen(vec2 p){
    vec3 c=texture2D(screenColor,p).rgb;
    return any(isnan(c))||any(isinf(c))?vec3(0.):min(c,vec3(400.));
  }`
const vertexShader = 'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}'
const bloomSample = `
  vec3 l=seen(st+dir*(1.5+f*f*17.));
  halo+=l*smoothstep(.73,2.3,dot(l,vec3(.22,.69,.09)));`

// Linear HDR through the atmosphere and all lens effects. The last pass
// is the only one to apply ACES and the display transfer function.
export function optics(renderer, scene, camera, tier) {
  if (tier < 2 || !renderer.extensions.has('EXT_color_buffer_float'))
    return {
      resize() {},
      render() {
        renderer.render(scene, camera)
      },
    }
  // Compare each change independently in the play harness. Production keeps
  // full-resolution bloom and four samples for thin cables and silhouettes.
  const trial = import.meta.env?.MODE === 'harness' ? new URLSearchParams(location.search) : null
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    // Needles and ropes are finer than a pixel. Coverage keeps them calm.
    samples: trial?.get('msaa') === '2' ? 2 : 4,
  })
  const uniforms = {
    screenColor: { value: target.texture },
    depthMap: { value: target.depthTexture },
    pixel: { value: new T.Vector2() },
    clipPlane: { value: new T.Vector2(camera.near, camera.far) },
    motion: { value: 0 },
    focal: { value: 1 },
  }
  const samples = tier === 3 ? 12 : 8
  let bloom, half
  if (trial?.get('halfBloom') === '1') {
    half = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
    uniforms.glowMap = { value: half.texture }
    bloom = new FullScreenQuad(new T.ShaderMaterial({
      uniforms: { screenColor: uniforms.screenColor, pixel: uniforms.pixel },
      defines: { SAMPLES: samples },
      depthTest: false,
      depthWrite: false,
      vertexShader,
      fragmentShader: `
        varying vec2 st;
        uniform sampler2D screenColor;
        uniform vec2 pixel;
        ${safeColor}
        void main(){
          vec3 halo=vec3(0.);
          for(int i=0;i<SAMPLES;i++){
            float f=(float(i)+.5)/float(SAMPLES);
            float a=2.399963*float(i);
            vec2 dir=vec2(cos(a),sin(a))*pixel;
            ${bloomSample}
          }
          gl_FragColor=vec4(halo,1.);
        }`,
    }))
  }
  const pass = new FullScreenQuad(
    new T.ShaderMaterial({
      uniforms,
      defines: { SAMPLES: samples, SHUTTER: tier === 3 ? 8 : 5 },
      depthTest: false,
      depthWrite: false,
      vertexShader,
      fragmentShader: `
      varying vec2 st;
      uniform sampler2D screenColor,depthMap;
      ${half ? 'uniform sampler2D glowMap;' : ''}
      uniform vec2 clipPlane,pixel;
      uniform float motion,focal;
      float distanceAt(vec2 p){
        float b=texture2D(depthMap,p).r;
        return clipPlane.x/(1.-b*(1.-clipPlane.x/clipPlane.y));
      }
      // One broken pixel must not smear across the gather below.
      ${safeColor}
      void main(){
        vec3 rgb=seen(st);
        float z=distanceAt(st);
        vec2 axis=st-vec2(.5,.53);
        float radial=length(axis);
        // A depth gate holds the suit and rig sharp when the shutter opens.
        float rush=motion*smoothstep(.09,.54,radial)*smoothstep(4.5,13.,z);
        vec2 travel=axis*.008*rush;
        vec3 moving=rgb;
        if(rush>.02){
          for(int i=1;i<=SHUTTER;i++){
             moving+=seen(st-travel*(float(i)/float(SHUTTER)));
          }
          rgb=mix(rgb,moving/float(SHUTTER+1),.7);
        }
        vec3 halo=${half ? 'texture2D(glowMap,st).rgb' : 'vec3(0.)'},soft=vec3(0.);
        float coc=.16*smoothstep(95.,1600.,z)+.27*(1.-smoothstep(.32,1.35,z));
        float occ=0.;
        float radius=clamp(.37*focal/z,2.,16.);
        float radiusWorld=clamp(18.*z/focal,.27,2.);
        // Paired depth taps reject a planar gradient. Only a nearby
        // occluder that breaks the expected slope can shade a pixel.
        for(int i=0;i<SAMPLES;i++){
          float f=(float(i)+.5)/float(SAMPLES);
          float a=2.399963*float(i);
          vec2 dir=vec2(cos(a),sin(a))*pixel;
          if(z<140.){
            vec2 off=dir*radius*sqrt(f);
            float dz=z-distanceAt(st+off);
            float opp=z-distanceAt(st-off);
            float front=max(0.,max(dz,opp));
            float amount=min(front,max(0.,dz+opp));
            occ+=smoothstep(.003*z,.003*z+.22*radiusWorld,amount)*(1.-smoothstep(.32*radiusWorld,radiusWorld,front));
          }
          ${half ? '' : bloomSample}
          if(coc>0.)soft+=seen(st+dir*(.55+1.04*f));
        }
        rgb=mix(rgb,soft/float(SAMPLES),coc);
        rgb*=1.-.47*occ/float(SAMPLES);
        rgb+=.047*halo/float(SAMPLES);
        // Preserve the cool shadows while warming sunlit highlights.
        float light=dot(rgb,vec3(.2126,.7152,.0722));
        rgb=mix(vec3(light),rgb,1.045);
        rgb*=mix(vec3(.988,1.,1.028),vec3(1.024,1.006,.986),smoothstep(.14,1.,light));
        gl_FragColor=vec4(max(rgb,vec3(0.)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  const dimensions = new T.Vector2()
  function resize() {
    renderer.getDrawingBufferSize(dimensions)
    target.setSize(dimensions.x, dimensions.y)
    half?.setSize(Math.ceil(dimensions.x / 2), Math.ceil(dimensions.y / 2))
    uniforms.pixel.value.set(1 / dimensions.x, 1 / dimensions.y)
  }
  resize()
  return {
    resize,
    render(rush) {
      uniforms.focal.value = dimensions.y * 0.5 * camera.projectionMatrix.elements[5]
      uniforms.motion.value = rush
      uniforms.clipPlane.value.set(camera.near, camera.far)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      if (half) {
        renderer.setRenderTarget(half)
        bloom.render(renderer)
      }
      renderer.setRenderTarget(null)
      pass.render(renderer)
    },
  }
}
