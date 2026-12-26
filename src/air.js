import * as T from 'three'
import { DEEP, SPAN, X0, Z0, SUN, rng } from './world.js'

// One sun, one sky and one haze for everything in the scene. Distant ridges
// fade to the colour of the photographed horizon behind them.
export const sun = new T.Vector3(...SUN).normalize()
export const uniforms = {
  sunDir: { value: sun },
  sunColor: { value: new T.Color(3.05, 2.8, 2.42) },
  skyColor: { value: new T.Color(0.62, 0.79, 1.08) },
  bounce: { value: new T.Color(0.33, 0.31, 0.24) },
  lightMap: { value: null },
  farLight: { value: null },
  drift: { value: null },
  horizon: { value: null },
  airTime: { value: 0 },
  // How much of the thin, dry air of the Fourteeners is round the camera, 0 to 1.
  alpine: { value: 0 },
  // Other hours than the one the sky was photographed at, see daylight.js: how
  // far its colours are replaced and how much night there is, and by what.
  late: { value: new T.Vector2() },
  zenith: { value: new T.Color() },
  lowSky: { value: new T.Color() },
  glow: { value: new T.Color() },
  cloudLit: { value: new T.Color() },
  cloudDark: { value: new T.Color() },
  // A foot of new snow on the runs (1), or hard and shiny ones (-1).
  fresh: { value: 0 },
  // The lamps of the valley, and the one on his head: where, how bright, which way.
  lampMap: { value: null },
  headAt: { value: new T.Vector4() },
  headTo: { value: new T.Vector3(0, 0, -1) },
  // x, z and radius: nothing grows here for as long as somebody looks at him from near by.
  clearing: { value: new T.Vector3() },
}
// The high Rockies in the south, then the canyon country: 1 inside, 0 outside.
// See highland() and redland() in world.js.
export const redGLSL = /* glsl */ `
float highland(vec2 p){return smoothstep(-130.,130.,p.y-900.-880.*smoothstep(700.,2500.,abs(p.x))-70.*sin(p.x/430.+.6)-40.*sin(p.x/171.));}
float redland(vec2 p){
  float e=2070.+120.*sin(p.y/610.+.8)+55.*sin(p.y/233.);
  return smoothstep(-130.,130.,p.x-e)*(1.-highland(p))*smoothstep(-5000.,-4760.,p.y)*(1.-smoothstep(2500.,3600.,p.y+.25*(p.x-5000.)))*(1.-smoothstep(8200.,9800.,p.x+300.*sin(p.y/900.)));
}
`
// The same for the winter country. See frostland() in world.js.
export const frostGLSL = /* glsl */ `
float frostland(vec2 p){
  float e=2440.+110.*sin(p.y/540.+.3)+45.*sin(p.y/210.);
  return smoothstep(-130.,130.,-p.x-e)*(1.-highland(p))*smoothstep(-5000.,-4760.,p.y)*(1.-smoothstep(2500.,3600.,p.y-.25*(p.x+5000.)))*(1.-smoothstep(8200.,9800.,-p.x+300.*sin(p.y/900.)));
}
`
const lateGLSL = /* glsl */ `
uniform vec2 late;uniform vec3 zenith,lowSky,glow;
`
export const glsl = /* glsl */ `
uniform vec3 sunDir,sunColor,skyColor,bounce;
uniform sampler2D lightMap,farLight,drift,horizon;
uniform float airTime,alpine;${lateGLSL}uniform float fresh;uniform vec3 cloudLit,cloudDark,headTo;uniform vec4 headAt;uniform sampler2D lampMap;
const vec2 NEAR0=vec2(${X0}.,${Z0}.); const float SPAN=${SPAN}.; const vec2 NEAR=vec2(${SPAN}.,${DEEP}.);
// Where a point lies on the detailed maps, and on the outer ones.
vec2 nearAt(vec2 p){return (p-NEAR0)/NEAR;}
vec2 farAt(vec2 p){return (p-NEAR0)/(5.*SPAN)+.4;}
${redGLSL}${frostGLSL}
// How wintry it is here, with a frayed edge.
float frostAt(vec2 p){float f=frostland(p);return f<=.01?0.:f>=.99?1.:smoothstep(.30,.62,f+(texture2D(drift,p/520.).g-.5)*.6+(texture2D(drift,p/71.).a-.5)*.36);}
bool isNear(vec2 p){vec2 q=nearAt(p);return min(q.x,q.y)>0.&&max(q.x,q.y)<1.;}
// x direct sun past the ridges and the canopy, y open sky, z woodland
vec3 siteLight(vec2 p){
  if(isNear(p))return texture2D(lightMap,nearAt(p)).xyz;
  return texture2D(farLight,farAt(p)).xyz;
}
float cloudShade(vec3 p){
  vec2 q=p.xz+sunDir.xz/max(sunDir.y,.18)*(3400.-p.y);
  float n=texture2D(drift,q/7600.+airTime*vec2(.00062,.00021)).r*.68+texture2D(drift,q/2300.-airTime*vec2(.0004,-.0009)).g*.32;
  return 1.-.60*smoothstep(.505,.60,n);
}
// The photograph was never taken straight up: its clouds there are squeezed
// round the pole. They thin out overhead into clear blue with a little high
// cirrus, laid on a flat layer. "c" is a colour as the picture stores it.
vec3 skyLate(vec3 r){
  float up=clamp(r.y,0.,1.),toward=max(dot(normalize(r+vec3(0.,1e-4,0.)),sunDir),0.),side=max(dot(normalize(r.xz+1e-5),normalize(sunDir.xz)),0.);
  vec3 c=mix(lowSky,zenith,1.-exp(-3.6*pow(up,.72)));
  float low=exp(-up*(5.5-2.*late.y));
  return c+glow*(low*(.16+.84*side*side*side)*.62+.55*pow(toward,9.)*(1.-.6*late.y)+.25*pow(toward,60.));
}
// The clouds of the photograph in the light of another hour.
vec3 relight(vec3 c,vec3 r){
  vec3 o=c*c*4.;float lum=dot(o,vec3(.25,.65,.10)),k=o.b/max(o.r,.004),cloud=1.-smoothstep(1.18,1.9,k);
  float up=clamp(r.y,0.,1.),toward=max(dot(r,sunDir),0.);
  vec3 body=mix(cloudDark,cloudLit,smoothstep(.35,1.7,lum)*(.55+.45*pow(toward,2.))+.25*pow(toward,8.));
  body=mix(body,skyLate(r),.34*exp(-up*9.));
  vec3 n=mix(skyLate(r)*(.9+.12*smoothstep(.2,1.,lum)),body,cloud*(.88-.25*late.y));
  return sqrt(max(mix(o,n,late.x),0.)*.25);
}
vec3 overhead(vec3 c,vec3 r,float e){
  if(e<34.)return c;
  vec2 q=r.xz/(r.y+.12);float n=texture2D(drift,q*.33+.2).r*.65+texture2D(drift,q*1.1).g*.35;
  float t=smoothstep(.30,.70,(e-36.)/30.+(n-.5)*1.3);
  float wisp=texture2D(drift,vec2(q.x*.22+q.y*.10,q.y*.9-q.x*.4)+n*.12).a*texture2D(drift,q*.17+.6).g;
  wisp*=.72+.56*texture2D(drift,vec2(q.x*.9+q.y*.5,q.y*4.6-q.x*2.4)+n*.3).b;
  return mix(c,mix(vec3(.168,.226,.345),vec3(.45,.48,.54),smoothstep(.24,.66,wisp)*.55),t);
}
vec3 skyTop(vec3 c,vec3 r,float e){c=overhead(c,r,e);return late.x>.002?relight(c,r):c;}
// Lamps along the lifts and round the houses, and the one on his helmet.
vec3 lampLight(vec3 p,vec3 n){
  vec3 sum=vec3(0.);
  if(late.y>.02&&isNear(p.xz)){vec2 k=texture2D(lampMap,nearAt(p.xz)).rg;sum+=(k.r*vec3(1.25,.72,.33)+k.g*vec3(.86,.96,1.08))*late.y*(.45+.55*max(n.y,0.));}
  if(headAt.w>.01){vec3 d=p-headAt.xyz;float L=length(d);d/=max(L,.01);float c=dot(d,headTo);sum+=vec3(1.,.95,.86)*headAt.w*(smoothstep(.76,.985,c)+.10*smoothstep(.2,.8,c))*(.25+.75*max(dot(n,-d),0.))/(1.+L*L*.0065);}
  return sum;
}
// How much of the light of a clear day there is: from the sky, from the sun. For
// colours that were chosen by eye in daylight.
float skyDim(){return mix(1.,dot(skyColor,vec3(.3,.5,.2))/.80,late.x);}
float sunDim(){return mix(1.,dot(sunColor,vec3(.3,.5,.2))/2.80,late.x);}
vec3 horizonColor(vec3 d){
  vec3 h=texture2D(horizon,vec2(atan(d.z,d.x)/6.2831853+.5,.5)).rgb;
  float s=max(dot(d,sunDir),0.);
  h=mix(vec3(dot(h,vec3(.33))),h,.8)*vec3(1.02,1.08,1.16);
  h=mix(h,vec3(.50,.70,.94)*(.64+.95*dot(h,vec3(.33))),alpine*.80);
  h+=vec3(.42,.33,.21)*pow(s,5.);
  if(late.x<=.002)return h;
  float side=max(dot(normalize(d.xz+1e-5),normalize(sunDir.xz)),0.);
  return mix(h,lowSky+glow*(.10+.52*side*side*side),late.x);
}
// The row of the photographed sky for a height in degrees. Textures.py packs
// the rows towards the horizon. Overhead they are drawn together, or the clouds
// there would hang down in long threads.
float skyRow(float e){
  float v=pow(clamp((e+3.)/93.,0.,1.),.625),t=clamp((e-46.)/44.,0.,1.);
  return t>0.?.6700+.3300*(1.-pow(1.-t,1.8)):v;
}
vec3 haze(vec3 c,vec3 p,vec3 eye){
  vec3 d=p-eye;float L=length(d);d/=max(L,.001);
  // Mean density of a layer that thins with altitude.
  float a=exp(-max(eye.y,0.)/1050.),b=exp(-max(p.y,0.)/1050.);
  float dust=(abs(p.y-eye.y)<1.)?a:(a-b)/((p.y-eye.y)/1050.);
  // High up the air is dry: no milk in it, but every ridge behind another is a shade bluer.
  vec3 depth=L*(vec3(7.5e-6,14.e-6,26.e-6)*(1.+1.5*alpine)+vec3(4.8e-5,4.8e-5,4.9e-5)*dust*(1.-.25*alpine));
  vec3 keep=exp(-depth);
  return c*keep+horizonColor(d)*(1.-keep);
}
`
export function driftMap(size = 256) {
  const random = rng(90210),
    data = new Uint8Array(size * size * 4)
  const layer = (cells) => {
    const g = Float32Array.from({ length: cells * cells }, random)
    return (x, y) => {
      x = (x / size) * cells
      y = (y / size) * cells
      const i = Math.floor(x),
        j = Math.floor(y)
      let u = x - i,
        v = y - j
      u *= u * (3 - 2 * u)
      v *= v * (3 - 2 * v)
      const at = (a, b) => g[(a % cells) + (b % cells) * cells]
      return (
        (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) +
        (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
      )
    }
  }
  const sets = [0, 1, 2, 3].map(() => [4, 8, 16, 32, 64, 128].map(layer))
  for (let y = 0, k = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (const fs of sets) {
        let s = 0,
          a = 0.5
        for (const f of fs) {
          s += f(x, y) * a
          a *= 0.52
        }
        data[k++] = Math.min(255, s * 262)
      }
  const t = new T.DataTexture(data, size, size)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = t.needsUpdate = true
  return t
}
// Built-in materials (pilot, huts, cabins) breathe the same air.
export function airOnMaterials() {
  const lib = T.ShaderLib
  for (const k of ['standard', 'physical', 'lambert', 'basic', 'phong', 'points'])
    Object.assign(lib[k].uniforms, { sunDir: uniforms.sunDir, horizon: uniforms.horizon, alpine: uniforms.alpine, late: uniforms.late, zenith: uniforms.zenith, lowSky: uniforms.lowSky, glow: uniforms.glow })
  T.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 airPoint;\n#endif'
  T.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  {vec4 q=vec4(transformed,1.);
  #ifdef USE_INSTANCING
  q=instanceMatrix*q;
  #endif
  airPoint=(modelMatrix*q).xyz;}
  #endif`
  const body = glsl.slice(glsl.indexOf('vec3 horizonColor'))
  T.ShaderChunk.fog_pars_fragment =
    '#ifdef USE_FOG\n varying vec3 airPoint; uniform vec3 sunDir; uniform sampler2D horizon; uniform float alpine;\n' + lateGLSL + body + '\n#endif'
  T.ShaderChunk.fog_fragment =
    '#ifdef USE_FOG\n gl_FragColor.rgb=haze(gl_FragColor.rgb,airPoint,cameraPosition);\n#endif'
}
