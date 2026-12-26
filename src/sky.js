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
    // Stars, a moon with its seas, and northern lights hanging in folds.
    float star(vec3 r,float n,float few){vec3 p=r*n,i=floor(p),f=fract(p)-.5;float h=fract(sin(dot(i,vec3(127.1,311.7,74.7)))*43758.5453);vec3 o=(fract(h*vec3(57.31,113.7,197.3))-.5)*.62;return step(few,h)*smoothstep(.17,.03,length(f-o))*(.25+1.6*pow(fract(h*911.7),4.))*(.75+.25*sin(airTime*(2.+5.*fract(h*37.))+h*80.));}
    vec3 aurora(vec3 r,float e){
      float a=atan(r.x,r.z),t=airTime;vec3 sum=vec3(0.);
      for(int i=0;i<2;i++){
        float k=float(i),fold=.32*sin(a*2.3+t*.045+k*2.1)+.16*sin(a*5.1-t*.07+k)+.07*sin(a*11.+t*.12),u=a+fold*.35;
        float foot=9.+k*8.+7.*sin(u*1.7+k*1.4+t*.021)+4.*texture2D(drift,vec2(u*.31,t*.0021+k*.3)).r;
        float y=e-foot,rays=.35+1.35*pow(texture2D(drift,vec2(u*1.9+k*.37,t*.004)).g,1.6)*(.5+texture2D(drift,vec2(u*7.,t*.011+k)).b);
        float body=smoothstep(-1.2,2.2,y)*exp(-max(y,0.)/(10.+6.*k)),far=smoothstep(2.5,.9,abs(a+.25*sin(t*.013)))*(.45+.75*texture2D(drift,vec2(u*.17+t*.0011,k*.5+.2)).r);
        sum+=mix(vec3(.10,1.,.42),vec3(.42,.22,.95),smoothstep(6.,26.,y))*body*rays*far*(k>.5?.45:1.);
      }
      return sum;
    }
    vec3 nightSky(vec3 r,float e,float m){
      float clear_=smoothstep(1.25,2.,texture2D(sky,vec2(atan(r.z,r.x)/6.2831853+.5,skyRow(e))).b/max(texture2D(sky,vec2(atan(r.z,r.x)/6.2831853+.5,skyRow(e))).r,.02)*1.18),up=smoothstep(0.,14.,e);
      if(e>50.)clear_=mix(clear_,.9,smoothstep(50.,62.,e));
      float band=exp(-pow(dot(r,normalize(vec3(.62,.35,-.70)))*3.4,2.))*texture2D(drift,r.xz*.9+r.y).r;
      vec3 c=clear_*up*(vec3(.80,.88,1.)*(star(r,95.,.962)*.85+star(r,170.,.955)*.32)+vec3(.012,.014,.024)*band*1.6);
      float disc=smoothstep(.99968,.99974,m);
      vec3 x=normalize(cross(sunDir,vec3(0.,1.,0.))),y=cross(x,sunDir);vec2 q=vec2(dot(r,x),dot(r,y))/.0245;
      float seas=texture2D(drift,q*.16+.37).r*.7+texture2D(drift,q*.42+.1).g*.3;
      c+=vec3(1.,.97,.90)*(disc*(1.35-1.1*smoothstep(.42,.60,seas))*1.5+pow(max(m,0.),700.)*.20+pow(max(m,0.),40.)*.035);
      return c+aurora(r,e)*.15*(.35+.65*clear_);
    }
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
      float lum=dot(c,vec3(.25,.65,.10));{vec3 was=c;c=mix(vec3(lum),c,mix(.80,1.,smoothstep(.35,1.1,lum)))*mix(1.42,1.,smoothstep(.12,.9,lum));
      c*=mix(vec3(1.),vec3(.74,1.10,1.20),smoothstep(1.12,1.7,c.b/max(c.r,.01)));
      // Thin air: a deeper blue overhead.
      c*=mix(vec3(1.),vec3(.80,.93,1.10),alpine*smoothstep(1.25,1.9,c.b/max(c.r,.01)));c=mix(c,was,late.x);}
      c=mix(horizonColor(r),c,smoothstep(-.6,7.5,e));
      float m=dot(r,sunDir);
      if(late.y<.5)c+=mix(vec3(1.,.93,.82),sunColor*.33,late.x)*(smoothstep(.99994,.99998,m)*60.+pow(max(m,0.),900.)*2.2+pow(max(m,0.),60.)*.22)*(1.-late.y*2.);
      if(late.y>.02)c+=nightSky(r,e,m)*late.y;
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
