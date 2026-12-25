import * as T from 'three'
import { uniforms, glsl } from './air.js'
import { MIRRORED } from './mirror.js'

// A photographed sky, re-lit so its sun sits where the mountain's shadows
// say it should. Rows are packed towards the horizon by textures.py.
export function addSky(scene, map) {
  const material = new T.ShaderMaterial({
    uniforms: { ...uniforms, sky: { value: map } },
    side: T.BackSide,
    depthWrite: false,
    vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader:
      'varying vec3 d;uniform sampler2D sky;' +
      glsl +
      `
    void main(){
      vec3 r=normalize(d);
      float e=degrees(asin(clamp(r.y,-1.,1.)));
      float v=skyRow(e);
      float a=atan(r.z,r.x)/6.2831853+.5;
      // Explicit gradients hide the seam where the angle wraps.
      vec2 gx=dFdx(r.xz),gy=dFdy(r.xz);
      float w=max(length(r.xz),.05)*6.2831853;
      vec2 st=vec2(a,v);
      vec3 c=textureGrad(sky,st,vec2(length(gx)/w,abs(dFdx(v))),vec2(length(gy)/w,abs(dFdy(v)))).rgb;
      c=skyTop(c,r,e);c=c*c*4.;
      // The photograph was polarised. Bring the blue back to a summer sky.
      float lum=dot(c,vec3(.25,.65,.10));c=mix(vec3(lum),c,mix(.80,1.,smoothstep(.35,1.1,lum)))*mix(1.42,1.,smoothstep(.12,.9,lum));
      c*=mix(vec3(1.),vec3(.74,1.10,1.20),smoothstep(1.12,1.7,c.b/max(c.r,.01)));
      // Thin air: a deeper blue overhead.
      c*=mix(vec3(1.),vec3(.80,.93,1.10),alpine*smoothstep(1.25,1.9,c.b/max(c.r,.01)));
      c=mix(horizonColor(r),c,smoothstep(-.6,7.5,e));
      float m=dot(r,sunDir);
      c+=vec3(1.,.93,.82)*(smoothstep(.99994,.99998,m)*60.+pow(max(m,0.),900.)*2.2+pow(max(m,0.),60.)*.22);
      c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)*.006*(.2+lum);
      gl_FragColor=vec4(max(c,0.),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const dome = new T.Mesh(new T.IcosahedronGeometry(9, 5), material)
  dome.frustumCulled = false
  dome.renderOrder = 5
  dome.layers.enable(MIRRORED)
  scene.add(dome)
  return (camera) => dome.position.copy(camera.position)
}
// One row of the horizon, softened, for the haze.
export function horizonRing(image) {
  const c = document.createElement('canvas'),
    w = 128,
    h = 64
  c.width = w
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(image, 0, 0, w, h)
  const px = g.getImageData(0, 0, w, h).data,
    out = new Float32Array(w * 4)
  const row = Math.round(h * (1 - Math.pow(7 / 93, 0.625)))
  for (let i = 0; i < w; i++)
    for (let k = 0; k < 3; k++) {
      let s = 0,
        n = 0
      for (let j = -9; j <= 9; j++)
        for (let y = -2; y <= 2; y++) {
          const v = px[4 * (((i + j + w) % w) + (row + y) * w) + k] / 255
          s += v * v * 4
          n++
        }
      out[i * 4 + k] = s / n
    }
  const t = new T.DataTexture(Float32Array.from(out), w, 1, T.RGBAFormat, T.FloatType)
  const half = new Uint16Array(w * 4)
  for (let i = 0; i < half.length; i++) half[i] = T.DataUtils.toHalfFloat(out[i])
  t.image.data = half
  t.type = T.HalfFloatType
  t.wrapS = T.RepeatWrapping
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}
