import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { targetGLSL } from './target.js'
import { DEEP, SPAN, X0, Z0, CELLS, ROWS, FAR_CELLS, FAR_STEP, MICRO, MICRO_CELL, NEAR_STEP, micro } from './world.js'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { ICE } from './hollows.js'
import { handOver, thrift } from './thrift.js'
import { MIRRORED } from './mirror.js'
import { valleyGLSL } from './valley.js'
import { GROOM } from './groom.js'
import { GROUND_SAMPLERS } from './cascades.js'
import { soilGLSL, tuftSpacing } from './soil.js'

// How far off the insides of the glacier are drawn.
export const ICE_REACH = 1500

// Continuous level of detail. A quadtree of one shared grid is drawn in a
// single instanced call; vertices slide onto the coarser grid before a node
// changes level, so there are no cracks and nothing pops.
const num = (x) => (Number.isInteger(x) ? x + '.' : String(x))
const near2 = `vec2(${X0}.,${Z0}.)`
export const surveyGLSL = /* glsl */ `
uniform highp usampler2D survey,ranges;uniform highp sampler2D hummocks;
vec4 cr(float t){return vec4(t*(-.5+t*(1.-.5*t)),1.+t*t*(1.5*t-2.5),t*(.5+t*(2.-1.5*t)),t*t*(.5*t-.5));}
const vec2 NEAR_CELLS=vec2(${CELLS}.,${ROWS}.),FAR_CELLS=vec2(${FAR_CELLS}.);
// Heights are whole numbers, step_ metres each, from 512 m below the sea.
float curveAt(highp usampler2D m,float step_,vec2 p,vec2 n){
  p=clamp(p,vec2(1.),n-2.001);ivec2 i=ivec2(p);vec2 f=p-vec2(i);
  vec4 a=cr(f.x),b=cr(f.y);float s=0.;
  for(int j=0;j<4;j++){int y=i.y+j-1;
    s+=b[j]*dot(a,vec4(uvec4(texelFetch(m,ivec2(i.x-1,y),0).r,texelFetch(m,ivec2(i.x,y),0).r,texelFetch(m,ivec2(i.x+1,y),0).r,texelFetch(m,ivec2(i.x+2,y),0).r)));}
  return s*step_-512.;
}
float lineAt(highp usampler2D m,float step_,vec2 p,vec2 n){
  p=clamp(p,vec2(0.),n-1.001);ivec2 i=ivec2(p);vec2 f=p-vec2(i);
  vec4 v=vec4(uvec4(texelFetch(m,i,0).r,texelFetch(m,i+ivec2(1,0),0).r,texelFetch(m,i+ivec2(0,1),0).r,texelFetch(m,i+ivec2(1,1),0).r));
  return mix(mix(v.x,v.y,f.x),mix(v.z,v.w,f.x),f.y)*step_-512.;
}
float hummock(vec2 p){
  p/=${MICRO_CELL};ivec2 i=ivec2(floor(p));vec2 f=p-vec2(i);const int m=${MICRO - 1};
  return mix(mix(texelFetch(hummocks,i&m,0).r,texelFetch(hummocks,(i+ivec2(1,0))&m,0).r,f.x),mix(texelFetch(hummocks,(i+ivec2(0,1))&m,0).r,texelFetch(hummocks,(i+ivec2(1,1))&m,0).r,f.x),f.y);
}
bool surveyed(vec2 p){vec2 q=(p-${near2})/vec2(${SPAN}.,${DEEP}.);return min(q.x,q.y)>0.&&max(q.x,q.y)<1.;}
float groundAt(vec2 p,bool fine){
  vec2 half_=vec2(${SPAN / 2}.,${DEEP / 2}.),rim=half_-abs(p-${near2}-half_);float in_=min(rim.x,rim.y),far=0.;
  // The two maps meet exactly at the rim, so no sky shows between them.
  if(in_<80.){far=curveAt(ranges,${num(FAR_STEP)},(p-${near2}+${2 * SPAN}.)/${num((5 * SPAN) / FAR_CELLS)}-.5,FAR_CELLS);if(in_<=0.)return far;}
  vec2 q=(p-${near2})/${num(SPAN / CELLS)}-.5;float h=(fine?curveAt(survey,${num(NEAR_STEP)},q,NEAR_CELLS):lineAt(survey,${num(NEAR_STEP)},q,NEAR_CELLS))+(fine?hummock(p):0.);
  return in_<80.?mix(far,h,smoothstep(0.,80.,in_)):h;
}
`
export function floatMap(data, n, rows = n) {
  const t = new T.DataTexture(data, n, rows, T.RedFormat, T.FloatType)
  t.magFilter = t.minFilter = T.NearestFilter
  t.needsUpdate = true
  return t
}
function heightMap(data, n, rows = n) {
  const t = new T.DataTexture(data, n, rows, T.RedIntegerFormat, T.UnsignedShortType)
  t.magFilter = t.minFilter = T.NearestFilter
  t.needsUpdate = true
  return t
}
export function surveyMaps(world) {
  return {
    survey: { value: heightMap(world.near, CELLS, ROWS) },
    ranges: { value: heightMap(world.far, FAR_CELLS) },
    hummocks: { value: floatMap(micro, MICRO) },
  }
}
// The single-array path needs 14 fragment samplers plus the shadow
// cascades. When there is room for one more, give the distant map its
// native square target. The precision experiment never changes heights.
export function slopeLayout(maxTextures, cascades, quality, experiment) {
  const split = maxTextures > GROUND_SAMPLERS + cascades && experiment !== 'array'
  const scale = quality === 0 && experiment === 'rg8' ? 25 : 0
  return { split, scale }
}

export function slopeMaps(renderer, { survey, ranges }, { split, scale }) {
  const options = {
    type: scale ? T.UnsignedByteType : T.HalfFloatType,
    format: T.RGFormat,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
    anisotropy: 4,
  }
  const near = new T.WebGLArrayRenderTarget(CELLS, ROWS, split ? 1 : 2, options)
  const far = split ? new T.WebGLArrayRenderTarget(FAR_CELLS, FAR_CELLS, 1, options) : near
  const uniforms = { h: { value: null }, wide: { value: 1 } }
  const pass = new FullScreenQuad(
    new T.ShaderMaterial({
      uniforms,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `uniform highp usampler2D h;uniform float wide;
        float at(int x,int y){return float(texelFetch(h,ivec2(x,y),0).r);}
        void main(){
          ivec2 p=min(ivec2(gl_FragCoord.xy),textureSize(h,0)-1),a=max(p-1,0),b=min(p+1,textureSize(h,0)-1);
          vec2 s=vec2(at(b.x,p.y)-at(a.x,p.y),at(p.x,b.y)-at(p.x,a.y))/wide;
          ${scale ? `s=(clamp(s*${num(scale)},-127.,127.)+128.)/255.;` : ''}
          gl_FragColor=vec4(s,0.,1.);
        }`,
      depthTest: false,
    }),
  )
  const previous = renderer.getRenderTarget()
  try {
    for (const [target, layer, map, cell] of [
      [near, 0, survey, SPAN / CELLS / NEAR_STEP],
      [far, split ? 0 : 1, ranges, (5 * SPAN) / FAR_CELLS / FAR_STEP],
    ]) {
      uniforms.h.value = map.value
      uniforms.wide.value = 2 * cell
      // For the shared array, generate mips only after filling both layers.
      target.texture.generateMipmaps = split || layer === 1
      renderer.setRenderTarget(target, layer)
      pass.render(renderer)
    }
  } finally {
    renderer.setRenderTarget(previous)
    pass.dispose()
  }
  return {
    slopes: { value: near.texture },
    farSlopes: { value: far.texture },
    separateSlopes: { value: split },
    slopeScale: { value: scale },
  }
}

// Ground and both charts read the exact same layers. The single-array
// variant compiles out the extra sampler on devices already at the limit.
export const slopeGLSL = /* glsl */ `
uniform highp sampler2DArray slopes;
uniform float slopeScale;
#ifndef SHARED_SLOPES
uniform highp sampler2DArray farSlopes;
uniform bool separateSlopes;
#endif
vec2 unpackSlope(vec2 s){return slopeScale>0.?(s*255.-128.)/slopeScale:s;}
vec2 nearSlope(vec2 st){return unpackSlope(texture(slopes,vec3(st,0.)).xy);}
vec2 nearSlopeLod(vec2 st,float l){return unpackSlope(textureLod(slopes,vec3(st,0.),l).xy);}
vec2 farSlope(vec2 st){
  #ifndef SHARED_SLOPES
  if(separateSlopes)return unpackSlope(texture(farSlopes,vec3(st,0.)).xy);
  #endif
  return unpackSlope(texture(slopes,vec3(st*vec2(1.,${num(FAR_CELLS / ROWS)}),1.)).xy);
}
vec2 farSlopeLod(vec2 st,float l){
  #ifndef SHARED_SLOPES
  if(separateSlopes)return unpackSlope(textureLod(farSlopes,vec3(st,0.),l).xy);
  #endif
  return unpackSlope(textureLod(slopes,vec3(st*vec2(1.,${num(FAR_CELLS / ROWS)}),1.),l).xy);
}
`

// The layers of detail.webp and relief.webp.
export const surfaceGLSL = /* glsl */ `
uniform highp sampler2DArray detail,relief;
vec3 tone(float layer,vec2 p){vec3 c=texture(detail,vec3(p,layer)).rgb;return c*c*4.;}
vec3 bump(float layer,vec2 p){vec3 c=texture(relief,vec3(p,layer)).rgb;return vec3(c.xy*2.-1.,c.z);}
// Two turned copies, swapped by a slow noise, so no tile can be counted.
vec3 looseTone(float l,vec2 p,float k){vec3 a=tone(l,p),b=tone(l,mat2(.78,.63,-.63,.78)*p*.83+.37);return mix(a,b,k);}
// On a steep bank a picture laid from above smears: there it is laid from the side.
vec3 bankTone(float l,vec3 p,float s){return mix(tone(l,p.xy),tone(l,p.zy),s);}
vec3 looseBump(float l,vec2 p,float k){return mix(bump(l,p),bump(l,p.yx*.83+.37),k);}
// Project one layer from three sides. n is nudged, the colour ratio returned.
vec3 wrapStone(float layer,vec3 p,vec3 w,inout vec3 n,float strength,inout float cavity){
  vec3 c=vec3(0.),d=vec3(0.);float h=0.;vec3 b;
  if(w.x>.02){c+=w.x*tone(layer,p.zy);b=bump(layer,p.zy);d+=w.x*vec3(0.,b.y,b.x);h+=w.x*b.z;}
  if(w.y>.02){c+=w.y*tone(layer,p.xz);b=bump(layer,p.xz);d+=w.y*vec3(b.x,0.,b.y);h+=w.y*b.z;}
  if(w.z>.02){c+=w.z*tone(layer,p.xy);b=bump(layer,p.xy);d+=w.z*vec3(b.x,b.y,0.);h+=w.z*b.z;}
  n=normalize(n+d*strength);cavity=h;return c;
}
vec3 stone(vec3 p,inout vec3 n,float dist,out float cavity){
  vec3 w=pow(abs(n),vec3(5.));w/=w.x+w.y+w.z;
  float a,b;vec3 m=n;
  // Joints and beds at three scales: a wall, a ledge, a hand.
  vec3 c=wrapStone(1.,p/47.+.37,w,m,.9,a);
  c*=mix(vec3(1.),wrapStone(0.,p/17.+.11,w,m,.85,b),.62);cavity=a*.45+b*.55;
  float g=smoothstep(110.,480.,dist);
  if(g>0.){vec3 k=m;float q;vec3 e=wrapStone(1.,p.yzx/163.+.21,w.yzx,k,1.05,q);
    c*=mix(vec3(1.),clamp(1.+1.35*(e-1.),vec3(.36),vec3(1.7)),g*.8);m=normalize(mix(m,k,g*.7));cavity=mix(cavity,q,g*.45);}
  if(dist<420.){float f=1.-smoothstep(180.,420.,dist);vec3 k=m;float q;
    vec3 e=wrapStone(1.,p/5.1,w,k,.95,q);
    c*=mix(vec3(1.),e,f*.85);m=normalize(mix(m,k,f));cavity=mix(cavity,q,f*.5);}
  // Within reach of a hand: grit and hairline cracks.
  #if LEVEL>1
  const float hand=75.;
  #else
  const float hand=30.;
  #endif
  if(dist<hand){float f=1.-smoothstep(hand*.37,hand,dist);vec3 k=m;float q;
    vec3 e=wrapStone(0.,p/1.55+.53,w,k,.8,q);
    c*=mix(vec3(1.),clamp(e,vec3(.45),vec3(1.6)),f*.7);m=normalize(mix(m,k,f*.8));cavity=mix(cavity,q,f*.3);}
  n=m;return c;
}
// Project a layer from the nearest two of eight headings, or from above. No
// face is ever more than a little off square to it, so nothing smears.
vec3 roundStone(float layer,vec3 p,vec4 way,float top,inout vec3 n,float strength,out float cavity){
  vec3 c=vec3(0.),d=vec3(0.),b,q,px=dFdx(p),py=dFdy(p);float h=0.,side=1.-top;
  for(int i=0;i<2;i++){
    float k=mod(way.x+float(i),8.),w=side*(i==0?1.-way.y:way.y);if(w<.02)continue;
    float a=k*.78539816;vec2 t=vec2(-sin(a),cos(a)),u=vec2(dot(p.xz,t)+k*.37,p.y+k*.19);
    // The heading jumps between pixels, so the footprint is given by hand.
    vec2 gx=vec2(dot(px.xz,t),px.y),gy=vec2(dot(py.xz,t),py.y);
    q=textureGrad(detail,vec3(u,layer),gx,gy).rgb;c+=w*q*q*4.;
    q=textureGrad(relief,vec3(u,layer),gx,gy).rgb;b=vec3(q.xy*2.-1.,q.z);d+=w*vec3(t.x*b.x,b.y,t.y*b.x);h+=w*b.z;
  }
  if(top>.02){c+=top*tone(layer,p.xz);b=bump(layer,p.xz);d+=top*vec3(b.x,0.,b.y);h+=top*b.z;}
  n=normalize(n+d*strength);cavity=h;return c;
}
// A cliff face: one photograph at its true size instead of many at once.
vec3 cliffStone(vec3 p,vec3 wall,inout vec3 n,float dist,out float cavity){
  float q=mod(atan(n.z,n.x)/.78539816,8.);vec4 way=vec4(floor(q),smoothstep(.32,.68,fract(q)),0.,0.);
  float top=smoothstep(.62,.80,abs(n.y));
  // Bend the projected grain with the same large folds that change the
  // exposed rock type. A fracture cannot repeat in a grid across a cliff.
  vec2 uv=vec2(dot(p.xz,vec2(.8,.6)),p.y);
  vec4 fold=texture2D(drift,uv/61.);
  float t=smoothstep(.40,.60,fold.g+.25*(texture2D(drift,uv/13.).a-.5));
  p+=(fold.rba-.5)*vec3(3.4,1.6,3.4);
  float a=.5,b=.5;vec3 m=n,k=n,c=vec3(0.);
  if(t<.99)c+=(1.-t)*roundStone(0.,p/12.6+.17,way,top,m,.62,a);
  if(t>.01)c+=t*roundStone(1.,p/9.3+.41,way,top,k,.8,b);
  m=normalize(mix(m,k,t));cavity=mix(a,b,t);
  if(dist<46.){float f=1.-smoothstep(15.,46.,dist),g;vec3 e=roundStone(1.,p/2.35+.7,way,top,m,.55*f,g);
    c*=mix(vec3(1.),clamp(e,vec3(.55),vec3(1.5)),f*.6);cavity=mix(cavity,g,f*.3);}
  c*=.80+.42*texture2D(drift,vec2(dot(p.xz,vec2(.8,-.6)),p.y)/27.).b;
  n=m;return c;
}
// Rock that stands free: broken along its joints. The same photograph at two
// sizes, blocks as wide as a car and the stones they break into, then grit.
const float BLOCKS=11.;
// small: 1 on a boulder. It is one block, and what shows on it is its grain.
vec3 brokenStone(vec3 p,inout vec3 n,float dist,float small,out float cavity){
  float q=mod(atan(n.z,n.x)/.78539816,8.);vec4 way=vec4(floor(q),smoothstep(.32,.68,fract(q)),0.,0.);
  float top=smoothstep(.62,.80,abs(n.y)),a,b=.6;vec3 m=n,c=roundStone(0.,p/BLOCKS,way,top,m,1.05-.55*small,a);c=mix(c,vec3(1.),small*.62);a=mix(a,.62,small*.6);
  // From far off only the great joints are left of it.
  float far=smoothstep(160.,620.,dist);if(far>0.){vec3 k=n;float g;vec3 e=roundStone(0.,p/37.+.3,way,top,k,1.1,g);c=mix(c,e,far*.7);m=normalize(mix(m,k,far*.7));a=mix(a,g,far*.7);}
  if(dist<300.){float f=1.-smoothstep(110.,300.,dist);vec3 k=m;vec3 e=roundStone(1.,p/4.3+.6,way,top,k,.85,b);c*=mix(vec3(1.),clamp(e,vec3(.35),vec3(1.8)),f*.75);m=normalize(mix(m,k,f*.85));b=mix(.6,b,f);}
  #if LEVEL>1
  const float hand=95.;
  #else
  const float hand=48.;
  #endif
  if(dist<hand){float f=1.-smoothstep(hand*.35,hand,dist),g;vec3 k=m;vec3 e=roundStone(small>.5?1.:0.,p/(small>.5?1.15:2.1)+.27,way,top,k,.75,g);c*=mix(vec3(1.),clamp(e,vec3(.4),vec3(1.6)),f*.6);m=normalize(mix(m,k,f*.7));b=mix(b,g,f*.4);}
  cavity=a*.62+b*.38;c*=mix(.66,1.18,smoothstep(.22,.74,cavity));n=m;return c;
}
// Noise laid on from three sides, so it has no direction in which it smears.
vec4 allRound(vec3 q,vec3 n){vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;return (w.x>.04?w.x*texture2D(drift,q.zy):vec4(.5*w.x))+(w.y>.04?w.y*texture2D(drift,q.xz):vec4(.5*w.y))+(w.z>.04?w.z*texture2D(drift,q.xy):vec4(.5*w.z));}
// The walls of the high Rockies. Frost has split them along their joints, so
// they are built of blocks, and every block has a face, a shade and a dark gap
// of its own. Reckoned and not photographed, it is as sharp as the screen.
vec3 toss(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
// Which block a point lies in, and how far it is from the next one.
vec3 blockAt(vec3 q,out float gap){
  vec3 base=floor(q-.5),own=vec3(0.);float d1=9.,d2=9.;
  for(int i=0;i<8;i++){vec3 c=base+vec3(float(i&1),float((i>>1)&1),float(i>>2)),h=toss(c+50.),r=c+.5+(h-.5)*.86-q;float d=dot(r,r);
    if(d<d1){d2=d1;d1=d;own=h;}else d2=min(d2,d);}
  gap=sqrt(d2)-sqrt(d1);return own;
}
// Cracks that run down a wall: long and thin, some close, some open. The face is
// unrolled along the two nearest of eight headings, so they never smear.
float fissures(vec3 p,vec4 way,vec2 size,float width){
  float f=0.;
  for(int i=0;i<2;i++){float w=i==0?1.-way.y:way.y;if(w<.02)continue;float a=(way.x+float(i))*.78539816;
    vec2 u=vec2(dot(p.xz,vec2(-sin(a),cos(a)))+.07*p.y,p.y)/size+way.x*.31+float(i)*.31;vec4 k=texture2D(drift,u);
    f+=w*(1.-smoothstep(.25*width,width,abs(k.r-.5)))*smoothstep(.40,.60,k.g);}
  return f;
}
// plain: granite, which splits into few and large plates.
vec3 fractured(vec3 p,inout vec3 n,float dist,float plain,out float cavity){
  // Joints lean, and no two run quite the same way.
  vec3 bent=p+9.*(allRound(p/103.,n).rgb-.5);
  bent.y+=.24*p.x-.17*p.z;bent.x+=.12*p.y;
  // Edges are chipped, and only some of the joints have opened.
  vec4 chip=allRound(p/8.3,n)-.5,wear=allRound(p/37.+.2,n);float worn=wear.g*.7+wear.r*.3;
  bent+=vec3(chip.a,.7*chip.b,chip.g)*1.8+6.5*(wear.rgb-.5);float seam=smoothstep(.44,.66,worn)*(1.-.75*smoothstep(90.,360.,dist));
  float g1,g2,g3,k,shade=1.,open_=1.;vec3 h,m=n,lean=vec3(0.);
  // One size or the other: so far from the origin a sliding scale would shear it all.
  float wide=plain>.5?1.7:1.,px=dist*.0013;
  // Buttresses, blocks, stones. A block shows by the way it is turned, hardly by its colour.
  h=blockAt(bent/(vec3(27.,58.,27.)*wide),g1);lean+=(h-.5)*vec3(1.,.55,1.)*mix(.75,.45,plain)*smoothstep(0.,.20,g1);shade*=1.+.10*(h.y-.5);
  open_*=mix(1.,smoothstep(0.,.03+px*.05,g1),.30*seam*(1.-.6*plain));
  k=1.-smoothstep(500.,1300.,dist);
  if(k>0.){h=blockAt(bent/(vec3(6.8,15.5,6.8)*wide)+17.,g2);lean+=k*(h-.5)*vec3(1.,.7,1.)*mix(1.25,.60,plain)*smoothstep(0.,.24,g2);shade*=1.+k*.13*(h.z-.5);open_*=mix(1.,smoothstep(0.,.05+px*.18,g2),.42*k*seam*(1.-.55*plain));}
  k=1.-smoothstep(130.,330.,dist);
  if(k>0.){h=blockAt(bent/(vec3(2.1,3.9,2.1)*wide)+41.,g3);lean+=k*(h-.5)*vec3(1.,.9,1.)*mix(1.05,.5,plain)*smoothstep(0.,.20,g3);shade*=1.+k*.16*(h.x-.5);open_*=mix(1.,smoothstep(0.,.06+px*.5,g3),.30*k*smoothstep(.62,.42,worn));}
  // They tilt, but no block turns its back.
  lean-=n*dot(lean,n);m=normalize(n+lean);
  float q=mod(atan(n.z,n.x)/.78539816,8.);vec4 way=vec4(floor(q),smoothstep(.32,.68,fract(q)),0.,0.);
  float top=smoothstep(.62,.80,abs(n.y)),b=.6,b2=.6;vec3 c=vec3(1.);
  // Long cracks, near and far.
  float crack=.62*fissures(p,way,vec2(61.,430.),.016+px*.006)+.5*(1.-smoothstep(260.,800.,dist))*fissures(p,way,vec2(17.,97.),.022+px*.03);
  open_*=1.-min(.8,crack)*(1.-.75*top);
  // The grain of the stone itself is a photograph, at the size that can be seen from here.
  k=smoothstep(240.,640.,dist);
  if(k>0.){vec3 u=m;vec3 e=roundStone(0.,p/71.+.2,way,top,u,1.15,b2);c*=mix(vec3(1.),clamp(1.+1.5*(e-1.),vec3(.4),vec3(1.7)),k*.8);m=normalize(mix(m,u,k*.75));b=mix(b,b2,k*.8);}
  // Where the small one would show its tiles, the large one and slow stains take over.
  c*=1.+(.55*(wear.r-.5)+.45*(wear.b-.5))*smoothstep(200.,600.,dist);
  k=smoothstep(70.,240.,dist)*(1.-.72*smoothstep(330.,700.,dist))*(1.-smoothstep(800.,1500.,dist));
  if(k>0.){vec3 u=m;vec3 e=roundStone(1.,p/21.+.31,way,top,u,1.05,b2);c*=mix(vec3(1.),clamp(1.+1.45*(e-1.),vec3(.38),vec3(1.8)),k*.85);m=normalize(mix(m,u,k*.8));b=mix(b,b2,k*.85);}
  k=1.-smoothstep(130.,330.,dist);
  if(k>0.){vec3 u=m;bool slab=plain>.5;vec3 e=roundStone(slab?0.:1.,p/(slab?13.7:4.7)+.6+.4*(h.x-.5),way,top,u,slab?.55:.8,b2);c*=mix(vec3(1.),clamp(1.+(slab?.85:1.25)*(e-1.),vec3(.35),vec3(1.9)),k*.8);m=normalize(mix(m,u,k*.85));b=mix(b,b2,k*.9);}
  #if LEVEL>1
  const float hand=80.;
  #else
  const float hand=40.;
  #endif
  k=1.-smoothstep(hand*.35,hand,dist);
  if(k>0.){vec3 u=m;vec3 e=roundStone(0.,p/1.7+.27,way,top,u,.75,b2);c*=mix(vec3(1.),clamp(e,vec3(.4),vec3(1.7)),k*.7);m=normalize(mix(m,u,k*.7));b=mix(b,b2,k*.4);}
  cavity=(.30+.70*open_)*(.40+.72*b);n=m;return c*shade*(.40+.62*open_);
}
// How red it is here, with a frayed edge.
float redAt(vec2 p){float r=redland(p);return r<=.01?0.:r>=.99?1.:smoothstep(.36,.64,r+(texture2D(drift,p/520.).g-.5)*.55+(texture2D(drift,p/71.).a-.5)*.25);}
// Sandstone in level beds: brick, orange, cream and dark shale by height, with
// desert varnish running down the walls.
vec3 sandstone(vec3 p,vec3 n){
  float y=p.y+9.*(texture2D(drift,p.xz/410.).r-.5);vec2 o=p.xz/9000.;
  float a=texture2D(drift,vec2(y/620.,.137)+o).r-.5,b=texture2D(drift,vec2(y/190.,.53)+o).g-.5,c=texture2D(drift,vec2(y/61.,.77)+o).b-.5,d=texture2D(drift,vec2(y/12.5,.29)+o*4.).a-.5;
  vec3 k=vec3(.300,.112,.052);
  k=mix(k,vec3(.385,.175,.088),smoothstep(-.05,.22,a+.4*b));
  k=mix(k,vec3(.450,.285,.170),.80*smoothstep(.10,.24,b+.35*c));
  k=mix(k,vec3(.175,.058,.034),.80*smoothstep(.06,.24,-b+.4*c));
  k*=1.+.55*c+.42*d;
  float wall=1.-smoothstep(.25,.72,n.y);
  k=mix(k,vec3(.085,.040,.030),.62*smoothstep(.52,.70,texture2D(drift,vec2((p.x-p.z)/47.,p.y/420.)).a)*(.35+.65*texture2D(drift,(p.xz+p.y*.6)/260.).g)*wall);
  return mix(k,vec3(.430,.265,.170),.35*smoothstep(.58,.72,texture2D(drift,vec2((p.x+p.z)/39.,p.y/300.+.3)).b)*wall);
}
// How alpine it is here, with a frayed edge.
float highAt(vec2 p){float h=highland(p);return h<=.01?0.:h>=.99?1.:smoothstep(.30,.66,h+(texture2D(drift,p/520.).g-.5)*.6+(texture2D(drift,p/71.).a-.5)*.3);}
// The three rocks of the Fourteeners, where tools/mountain/highland.py lays
// them: x the maroon beds round the twins, y granite, z iron stains.
vec3 rocksAt(vec2 p){
  float f=texture2D(drift,p/830.).g-.5,g=texture2D(drift,p/1290.+.3).r-.5;vec2 a=vec2(860.,2520.),d=vec2(430.,1200.);
  float t=clamp(dot(p-a,d)/dot(d,d),0.,1.);
  return vec3(1.-smoothstep(760.,1250.,length((p-vec2(-90.,2160.))*vec2(.833,1.))+330.*f),
    max(1.-smoothstep(430.,760.,length(p-vec2(-960.,3930.))+240.*f),1.-smoothstep(330.,620.,length(p-a-t*d)+240.*f)),
    clamp(smoothstep(.06,.24,g)*.8+1.1*(1.-smoothstep(260.,700.,length(p-vec2(-1330.,2860.))))+.9*(1.-smoothstep(300.,800.,length(p-vec2(1900.,3700.)))),0.,1.));
}
vec3 highRock(vec3 p,vec3 n){
  vec3 at=rocksAt(p.xz);vec2 o=p.xz/9000.;float wall=1.-smoothstep(.25,.72,n.y),bend=texture2D(drift,p.xz/610.).r-.5;
  // What is laid along one heading smears on a face that looks that way.
  vec2 face_=normalize(n.xz+1e-4);float w1=1.-smoothstep(.55,.90,abs(face_.x-face_.y)*.7071),w2=1.-smoothstep(.55,.90,abs(face_.x+face_.y)*.7071);
  float blot=allRound(p/67.,n).a-.5,spot=allRound(p/11.,n).b-.5;
  // Old lava and ash in thick tilted flows, grey-brown, burnt orange where iron comes through.
  float y=p.y+.26*p.x-.17*p.z+70.*bend;
  float a=texture2D(drift,vec2(y/900.,.21)+o).r-.5,b=texture2D(drift,vec2(y/240.,.47)+o).g-.5,c=texture2D(drift,vec2(y/47.,.71)+o*3.).b-.5;
  // Thin beds show in some places only, or they would ripple like the grain of wood.
  c*=.25+.75*smoothstep(.44,.62,texture2D(drift,p.xz/173.+p.y/690.).b);
  vec3 k=vec3(.226,.202,.178)*(1.+.8*a+.7*b+.34*c+.30*blot);
  k=mix(k,vec3(.275,.170,.098)*(1.+.6*c+.5*blot),at.z*smoothstep(-.12,.22,blot+.8*b+.3*spot));
  if(at.x>.01){
    // Level beds, one on the other: maroon mudstone, pale ledges, dark shale.
    float u=p.y+16.*bend+.03*p.x,d=texture2D(drift,vec2(u/410.,.137)+o).r-.5,e=texture2D(drift,vec2(u/118.,.53)+o).g-.5,f=texture2D(drift,vec2(u/37.,.77)+o).b-.5,g=texture2D(drift,vec2(u/9.,.29)+o*4.).a-.5;
    vec3 m=vec3(.176,.094,.072);
    m=mix(m,vec3(.222,.182,.152),smoothstep(.05,.20,e+.5*f+.35*d));
    m=mix(m,vec3(.105,.062,.056),.85*smoothstep(.08,.24,-e+.5*f));
    k=mix(k,m*(1.+.55*f+.40*g+.22*blot),at.x);
  }
  if(at.y>.01){
    // Granite: pale, speckled, yellow-green with lichen on the weather side.
    vec4 slow=allRound(p/290.,n);
    vec3 m=vec3(.290,.274,.250)*(1.+.35*blot+.30*spot);
    m=mix(m,vec3(.345,.285,.215),.6*smoothstep(-.02,.24,.9*blot+.5*(slow.r-.5)));
    m=mix(m,vec3(.245,.250,.130),.55*smoothstep(.10,.28,spot+.5*blot)*(.35+.65*smoothstep(-.2,.5,-n.x)));
    // It splits in tall plates. Each has its own shade, and dark cracks run between them.
    vec2 away=vec2(texture2D(drift,p.xz/190.+p.y/900.).b,texture2D(drift,p.xz/83.+p.y/310.).a)-.5;
    float lean=.10*p.y,s1=(p.x-p.z+lean)/210.+.09*away.x,s2=(p.x+p.z-lean)/260.+.05*away.y;
    float j1=texture2D(drift,vec2(s1,p.y/1500.+.17)).r,j2=texture2D(drift,vec2(s2,p.y/1800.+.61)).g,j3=texture2D(drift,vec2(s1*1.3+.3,p.y/210.+s2*.8)).b;
    // Cracks come and go, and here and there one opens into a chimney.
    float open_=smoothstep(.36,.62,slow.g),gap=.004+.022*open_;
    float crack=max(max(w1*(1.-smoothstep(.2*gap,gap,abs(j1-.5))),w2*(1.-smoothstep(.2*gap,.9*gap,abs(j2-.52)))),.5*w1*(1.-smoothstep(.1*gap,.6*gap,abs(j3-.5))));
    crack*=smoothstep(.30,.56,allRound(p/97.,n).b);
    m*=1.+.16*w1*(smoothstep(-.02,.02,j1-.5)-.4)-.13*w2*(smoothstep(-.02,.02,j2-.52)-.6)+.07*w1*smoothstep(-.02,.02,j3-.5);m*=1.-.46*crack*wall;
    k=mix(k,m,at.y);
  }
  // Meltwater draws dark lines down every wall.
  float line=texture2D(drift,vec2((p.x-p.z)/59.,p.y/390.)).a,fine=texture2D(drift,vec2((p.x+p.z)/23.,p.y/210.+.3)).b;
  k*=1.-(.36*w1*smoothstep(.54,.72,line)+.18*w2*smoothstep(.58,.74,fine))*wall*(.4+.6*texture2D(drift,(p.xz+p.y*.6)/260.).g);
  return k;
}
// Tilted beds of pale and dark limestone, iron stains and seepage. Ground and
// free-standing rock read the same field, so they are one mountain.
vec3 strata(vec3 p,vec3 n){
  float red=redAt(p.xz);if(red>.99)return sandstone(p,n);
  float high=highAt(p.xz);if(high>.99)return highRock(p,n);
  float cold=frostland(p.xz);
  float bed=p.y+.34*p.x+.15*p.z+26.*(texture2D(drift,p.xz/610.).r-.5);
  float band=sin(bed/13.5+4.*(texture2D(drift,p.xz/90.).g-.5))*.5+sin(bed/5.1)*.3;
  vec3 c=vec3(.205,.198,.186)*(1.+.40*band);
  c=mix(c,vec3(.262,.212,.146),.5*smoothstep(.5,.72,texture2D(drift,(p.xz+p.y*.4)/140.).b));
  float wall=1.-smoothstep(.25,.72,n.y);
  // Water draws long dark and pale streaks down a wall.
  c=mix(c,vec3(.078,.077,.075),(.18+.62*texture2D(drift,(p.xz+p.y*.8)/210.).g)*smoothstep(.52,.72,texture2D(drift,vec2((p.x-p.z)/71.,p.y/330.)).a)*wall);
  c=mix(c,vec3(.31,.29,.255),.45*smoothstep(.56,.72,texture2D(drift,vec2((p.x+p.z)/61.,p.y/340.+.3)).b)*wall);
  // The winter side is dark gneiss with pale veins.
  if(cold>.01){float g=dot(c,vec3(.33));vec3 d=vec3(.62,.64,.68)*g;d=mix(d,vec3(.23,.225,.22),.5*smoothstep(.60,.72,texture2D(drift,vec2(bed/33.,(p.x-p.z)/160.)).b));c=mix(c,d,cold);}
  if(high>.01)return mix(c,highRock(p,n),high);
  return red>.01?mix(c,sandstone(p,n),red):c;
}
// Grass or snow where a bed leaves a ledge in a wall, 0 to 1. The ground and
// the rock of src/walls.js in front of it ask the same question, so the one can
// take over from the other without a change of colour. \`lift\` is how far the
// surface itself turns upward out of the wall.
float grainAt(vec2 p){return (texture2D(drift,p/23.).b-.5)*1.25+(texture2D(drift,p/5.1).a-.5)*.9;}
// How much of what lies on the ledges is snow: all of it in winter, and high up
// on the Fourteeners, where turf takes over lower down.
float ledgeSnow(vec3 p,float white){return max(white,highAt(p.xz)*smoothstep(3180.,3520.,p.y+160.*(texture2D(drift,p.xz/410.).g-.5)));}
float shelfAt(vec3 p,float flatness,float lift,float grain,float red,float white){
  float high=highAt(p.xz);
  if(high>.5){
    // Thin broken lines of snow along the beds of a summit.
    vec2 tilt=mix(vec2(.26,-.17),vec2(.03,0.),rocksAt(p.xz).x);float up=p.y+dot(tilt,p.xz)+16.*(texture2D(drift,p.xz/610.).r-.5);
    float a=texture2D(drift,vec2(up/71.,.41)+p.xz/2600.).g-.5,b=texture2D(drift,vec2(up/21.,.83)+p.xz/1300.).b-.5,c=texture2D(drift,p.xz/83.+p.y/210.).r-.5,cold=smoothstep(3100.,4050.,p.y);
    vec3 at=rocksAt(p.xz);
    // Whole faces are blown clean, others hold it on every ledge.
    float held=smoothstep(.40,.64,texture2D(drift,p.xz/990.+p.y/2300.).b);
    return (1.-.85*at.y)*smoothstep(.62,.78,.10+.20*cold-.16*(1.-at.x)-.30*(1.-held)+1.35*a+1.05*b+1.0*c+grain*.40+flatness*.55+lift*.8);
  }
  float bed=p.y+(.34*p.x+.15*p.z)*(1.-red)+26.*(texture2D(drift,p.xz/610.).r-.5),shelf=smoothstep(.62,.95,sin(bed/6.7)*.5+.5+grain*.55)*smoothstep(.30,.55,flatness)*(1.-smoothstep(1650.,2100.,p.y)*(1.-red))*smoothstep(.40,.62,texture2D(drift,p.xz/137.).b);
  if(white<=.01)return shelf;
  // Snow lies on ledges of every size, thick and thin, never in even rows.
  float up=p.y+.22*p.x+.10*p.z,a=texture2D(drift,vec2(up/83.,.41)+p.xz/1900.).g-.5,b=texture2D(drift,vec2(up/23.,.83)+p.xz/700.).b-.5,c=texture2D(drift,p.xz/61.+p.y/97.).r-.5;
  return mix(shelf,smoothstep(.44,.74,.30+1.5*a+.9*b+1.1*c+grain*.5+flatness*.42+lift*.8),white);
}
vec3 shelfTone(float grain,float white){return mix(vec3(.084,.100,.036)*(1.+grain),vec3(.574,.637,.73)*(1.+.16*grain),white);}
float shelfCover(float red,float white){return mix(mix(.85,.62,red),.96,white);}
// How much a sheer face shows one photograph at its true size.
float faceAt(float dist){return 1.-smoothstep(190.,340.,dist);}
vec3 lit(vec3 albedo,vec3 n,vec3 p,vec3 site,float shadow,float occlusion,vec3 eye,float rough){
  float s=site.x*shadow*cloudShade(p);
  float l=max(dot(n,sunDir),0.);
  vec3 sky=(1.+.22*alpine)*mix(vec3(1.),vec3(1.60,1.46,1.28),alpine)*mix(bounce*(.5+.9*site.x),skyColor*1.12,.5+.5*n.y)*mix(site.y,1.,.38)*mix(occlusion,1.,.2);
  // Under the trees the sun comes down through the needles, warm and in spots.
  float spot=smoothstep(.50,.66,texture2D(drift,p.xz/11.+p.y*.013).r*.6+texture2D(drift,p.xz/4.3).g*.4);
  // A pattern as small as this would show its rows from the air.
  spot=mix(spot,.42,smoothstep(50.,190.,distance(eye,p)));
  vec3 dapple=sunColor*mix(vec3(.215,.23,.13),vec3(.13,.15,.17),frostland(p.xz))*site.z*(1.-site.x)*(.55+1.5*spot*max(n.y,.25))*mix(occlusion,1.,.4);
  vec3 c=albedo*(sunColor*l*s+sky+dapple+(late.y>.02?lampLight(p,n)*mix(occlusion,1.,.5):vec3(0.)));
  vec3 v=normalize(eye-p),h=normalize(v+sunDir);
  float g=mix(180.,9.,rough);
  c+=sunColor*s*l*pow(max(dot(n,h),0.),g)*(g+8.)*.0009*(1.-rough*.75);
  return c;
}
`

// World-space clay and gravel continue across the built jumps and berms.
// The scans live in the same two arrays as the rest of the mountain.
export const earthGLSL = /* glsl */ `
${soilGLSL}
const mat2 earthBank=mat2(.8,-.6,.6,.8),earthTurn=mat2(.28,.96,-.96,.28);
vec4 clods(vec2 p){return texture2D(drift,earthTurn*p/1.73)-.5;}
vec3 earthNormal(vec3 n,vec2 slope){
  vec3 dp=vec3(slope.x,0.,slope.y);
  return normalize(n+dp-n*dot(n,dp));
}
float hollowAt(float h){return 1.-smoothstep(.04,.72,h);}
// Normal maps were measured with +V up. In the uploaded sheets the rows
// run down. Undo that and turn the slope back into world space.
vec3 earthRelief(float layer,vec2 uv,mat2 rotation,float bias){
  vec3 b=bump(layer,uv);
  b.xy=((b.xy-bias)*vec2(1.,-1.))*rotation;
  return b;
}

struct Earth {vec3 color;vec3 relief;float shade;float roughness;};
Earth earthAt(vec2 p,float px,vec3 bank,vec4 clod,float dry,float high,float wood,
              float road,float path,float packed_,float shoulder){
  vec2 q=p+.071*clod.rg;
  float damp=clamp(1.-dry+.66*clod.a-.13*packed_,0.,1.);
  float loose=clamp(.09+.44*shoulder+.39*road+.22*high+.24*(1.-bank.y)-.20*packed_+1.18*clod.b,0.,1.);
  vec2 gravelUV=earthTurn*q/1.37+.21,clayUV=earthBank*q/2.27;
  #if LEVEL>1
    // Bounded parallax on the nearest earth. Offset all the material
    // channels together. Keep the contact plane fixed for boots and debris.
    vec3 sight=cameraPosition-P;
    float weight=(1.-smoothstep(4.,36.,dot(sight,sight)))*(1.-smoothstep(.004,.018,px));
    if(weight>0.){
      sight/=max(.001,length(sight));
      float facing=dot(sight,bank);
      vec2 ray=(sight-facing*bank).xz*(weight/max(.48,facing));
      float gritHeight=textureLod(relief,vec3(gravelUV,4.),1.).b;
      float clayHeight=textureLod(relief,vec3(clayUV,6.),1.).b;
      float height=mix(clayHeight,gritHeight,loose);
      vec2 shift=ray*clamp((height-.5)*.014,-.004,.004);
      gravelUV+=earthTurn*shift/1.37;
      clayUV+=earthBank*shift/2.27;
      p+=shift;
    }
  #endif
  vec3 rock=earthRelief(4.,gravelUV,earthTurn,.01);
  vec3 mud=earthRelief(6.,clayUV,earthBank,-.06);
  // Blend with height so a chip has a lit face and a shaded foot even
  // at the transition from clay to stone.
  float chips=smoothstep(.26,.72,loose+.88*(rock.z-mud.z));
  vec3 grit=mix(mud,rock,chips);
  float scuff=packed_*(1.-road*.8);
  float sunny=clamp(.78-.66*damp+.27*high+.31*clod.r,0.,1.);
  vec3 loam=mix(vec3(.070,.045,.026),vec3(.192,.124,.069),sunny);
  vec3 clay=mix(vec3(.138,.083,.044),vec3(.290,.203,.131),sunny);
  vec3 stone_=mix(vec3(.128,.111,.084),vec3(.266,.239,.196),sunny);
  vec3 dirt=mix(loam,clay,path*(.60+.4*packed_));
  vec3 grains=tone(6.,clayUV);
  dirt*=mix(vec3(1.),clamp(grains,vec3(.15),vec3(2.90)),.78-.35*scuff);
  dirt=mix(dirt,stone_*tone(4.,gravelUV),chips);
  dirt*=1.-.19*shoulder+.28*clod.g;
  grit.xy*=1.-.44*scuff;
  float duff=wood*(1.-path);
  if(duff>.02){
    // Fallen needles obscure mineral soil under the denser crowns.
    vec2 needles=q/2.53;
    vec3 litter=earthRelief(5.,needles,mat2(1.),.10);
    float layer=duff*smoothstep(-.28,.16,clod.r+litter.z-.47);
    dirt=mix(dirt,loam*vec3(.96,1.03,.91)*tone(5.,needles),layer);
    grit=mix(grit,litter,layer);
  }
  float shade=1.02-.12*shoulder;
  #if LEVEL>0
    // Fine grains on compact earth, and one sample uphill towards the
    // sun. Fade out before either feature shrinks below a pixel.
    float detail_=1.-smoothstep(.012,.065,px);
    if(detail_>0.){
      vec2 fineUV=p/.54+.41;
      vec3 fine=earthRelief(4.,fineUV,mat2(1.),.01);
      grit.xy+=fine.xy*(.60*detail_);
      dirt*=mix(1.,clamp(tone(4.,fineUV).g,.32,1.84),detail_*.56);
      #if LEVEL>1
        float rise=texture(relief,vec3(clayUV+earthBank*sunDir.xz*.008,6.)).b-mud.z;
        shade*=1.-.34*detail_*(1.-chips)*smoothstep(.06,.46,rise);
      #endif
    }
  #endif
  return Earth(dirt,grit,shade,.91-.23*damp-.10*scuff+.07*chips);
}
// A compact strip meanders along the bike trail. The survey locates the
// nearest metre of its centre line. Keep only the cross-trail component
// of that offset so the scuff doesn't break at each new survey point.
void bikeWear(vec2 p,vec2 to,float px,float strength,vec4 clod,inout Earth bed){
  vec2 uv=nearAt(p);
  const vec2 hx=vec2(2.5/${SPAN}.,0.),hz=vec2(0.,2.5/${DEEP}.);
  vec2 dx=textureLod(ways,uv-hx,0.).rg-textureLod(ways,uv+hx,0.).rg;
  vec2 dz=textureLod(ways,uv-hz,0.).rg-textureLod(ways,uv+hz,0.).rg;
  vec4 drift_=texture2D(drift,earthBank*(p+to)/21.37)-.5;
  vec2 across=((to+drift_.rg*1.17)*mat2(dx,dz))*(24./5.);
  float off=length(across),width=.092+.12*drift_.b;
  float line=1.-smoothstep(.13,.63+.21*drift_.a,off);
  float clear=strength*(1.-smoothstep(.035,.23,px))*smoothstep(-.24,.10,drift_.a+.57*clod.r);
  float track=(1.-smoothstep(.015,width+.32*px,off))*clear;
  float lip=(1.-smoothstep(.008,.065+.21*px,abs(off-width)))*clear;
  // Fine dust swept up on either side of the shallow groove.
  bed.color*=1.+vec3(.20,.16,.11)*line*strength+.09*lip-.34*track;
  bed.roughness-=.09*line*strength;
  bed.shade-=.13*track;
  bed.relief.xy=bed.relief.xy*(1.-.32*line*strength)+across/max(.05,off)*(.16*track-.09*lip);
}
// The raised trail and the pasture beneath it follow the same survey,
// right down to the small stones and the track in the compacted centre.
Earth trailBed(vec3 p,float dist,float px,vec3 bank,vec4 clod,float dry,float high,float wood,
               float road,float path,float rim,float shoulder,vec2 to){
  float packed_=1.-smoothstep(mix(-.88,-.34,high),-.04,rim+.33*clod.g);
  Earth bed=earthAt(p.xz,px,bank,clod,dry,high,wood,road,path,packed_,shoulder);
  float bike=(1.-max(high,road))*(1.-smoothstep(25.,85.,dist))*smoothstep(.34,.82,-rim);
  if(bike>0.)bikeWear(p.xz,to,px,bike,clod,bed);
  return bed;
}
`

const pastureGLSL = /* glsl */ `
${earthGLSL}
// Four cells cover every root within half a spacing. Match the two
// 12-bit offsets in turf.js, even for negative coordinates. These small
// shadows disappear with the closest leaves, or sooner at grazing angles.
float rootShade(vec2 p,float dist,float px){
  float visible=(1.-smoothstep(3.,7.+float(LEVEL)*1.5,dist))*(1.-smoothstep(.009,.038,px));
  if(visible<=0.)return 0.;
  vec2 cell=p/TUFT_SPACING;
  ivec2 origin=ivec2(floor(cell-.5));
  float nearest=1.;
  for(int i=0;i<4;i++){
    ivec2 c=origin+ivec2(i&1,i>>1);
    uint k=uint(c.x)*0x9e3779b1u^uint(c.y)*0x85ebca77u^0x45d9f3bu;
    k=(k^(k>>16))*0x85ebca6bu;
    k=(k^(k>>13))>>8;
    vec2 d=(cell-vec2(c)-vec2(k&4095u,k>>12)/4096.)*TUFT_SPACING+.011*sunDir.xz;
    nearest=min(nearest,dot(d,d));
  }
  return visible*(1.-smoothstep(.00012,.0038,nearest));
}
// Use the same relief for colour, local slope and skylight. The turf edge
// recedes first in the hollows. Clay cakes over the smallest stones in
// the middle of a path, leaving loose angular gravel at either side.
vec3 pasture(vec3 p,float dist,float px,vec3 flatN,vec3 grass,vec3 field,float wood,
             vec2 to,float edge,float road,float high,out vec3 normal,out float shade,out float roughness,out float bare){
  vec4 clod=clods(p.xz);
  vec2 q=p.xz+.071*clod.rg;
  float width=min(.38,.045+px*.6);
  float rim=edge+.18*clod.r+.09*clod.a;
  // Mat of last year's stems and moss. The mineral ground underneath
  // uses different scales, angles and contours to break repeated shapes.
  vec2 mossUV=earthBank*q/2.86;
  vec3 moss=earthRelief(2.,mossUV,earthBank,.08);
  vec3 green=grass*meadowTint(field)*mix(vec3(1.),tone(2.,mossUV),.79);
  #if LEVEL>0
    vec2 uv=earthTurn*p.xz/7.13;
    vec3 sod=earthRelief(3.,uv,earthTurn,0.);
    green*=clamp(.41+.59*tone(3.,uv).g,.67,1.51);
    moss.xy+=sod.xy*.80;
    moss.z=mix(moss.z,sod.z,.38);
  #endif
  // A mat of roots reaches into the path here and there. Elsewhere
  // gravel spills past the verge, collecting in short, irregular fans.
  float fringe=(1.-road)*(1.-smoothstep(38.,115.,dist))*(1.-smoothstep(.35,.73,abs(rim)));
  float pocket=1.;
  if(fringe>0.){
    vec4 wash=texture2D(drift,earthBank*p.xz/8.93)-.5;
    float gravel=smoothstep(-.02,.19,wash.b+.62*clod.r-.15*field.z+.11*field.x);
    rim+=fringe*(.10-.21*gravel+.28*wash.g+.24*(moss.z-.54));
    pocket=mix(1.,.04+.93*gravel,fringe);
  }
  float path=1.-smoothstep(-width,width,rim);
  float shoulder=pocket*(1.-smoothstep(.01,.34+width,abs(rim)));
  Earth bed=trailBed(p,dist,px,flatN,clod,field.y,high,wood,road,path,rim,shoulder,to);
  float contact=.77*field.x+.08+.67*(bed.relief.z-moss.z)+.73*clod.g;
  float exposed=max(smoothstep(.05,.90,contact),.68*wood*(1.-path));
  bare=max(path,exposed*(1.-.72*smoothstep(19.,112.,dist)));
  float hollow=hollowAt(mix(moss.z,bed.relief.z,bare));
  float roots=rootShade(p.xz,dist,px)*(.72+.28*field.z)*(1.-bare)*smoothstep(.0,.21,rim);
  shade=mix(1.02,bed.shade,bare)-.38*hollow-.44*bare*(1.-bare)-.41*roots;
  green*=.87+.13*moss.z-.32*roots;
  roughness=mix(.98,bed.roughness,bare);
  normal=earthNormal(flatN,mix(moss.xy*.90,bed.relief.xy*1.04,bare));
  // Narrow occluded seam between the top of the turf and the trail.
  return mix(green,bed.color,bare)*(1.-.17*hollow-.54*bare*(1.-bare));
}
`

// Where the snow is open over a hollow in the ice, in sixteenths of a metre.
function openingsMap(data) {
  const t = new T.DataTexture(data, ICE.nx, ICE.nz, T.RedFormat)
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.unpackAlignment = 1
  t.generateMipmaps = t.needsUpdate = true
  return t
}
// Width, subdivisions and split distance of a finest terrain tile.
export const terrainGrid = [
  [80, 24, 112],
  [40, 24, 78],
  [40, 32, 104],
  [40, 64, 124],
]

export function addGround(scene, renderer, world, maps, shadows) {
  const quality = world.quality
  const experiment = import.meta.env?.MODE === 'harness' ? new URL(location.href).searchParams.get('slopes') : null
  const layout = slopeLayout(renderer.capabilities.maxTextures, shadows.sizes.length, quality, experiment)
  const treeFade = shadows.sizes.length === 2 ? [40, 56] : [[0, 1], [30, 46], [108, 142], [155, 200]][quality]
  const [leaf, grid, reach] = terrainGrid[quality]
  const uniforms = {
    ...air,
    ...maps.survey,
    ...shadows.uniforms,
    ...slopeMaps(renderer, maps.survey, layout),
    ground: { value: maps.ground },
    farGround: { value: maps.farGround },
    cover: { value: maps.cover },
    ways: { value: maps.ways },
    parkBounds: { value: maps.ways.groom.park },
    detail: { value: maps.detail },
    relief: { value: maps.relief },
    openings: { value: handOver(renderer, openingsMap(world.hollows.openings)) },
  }
  // This image only cuts the visible snow surface. Queries use the separate
  // height and ceiling fields, so the texture needs no CPU copy on mobile.
  if (thrift.on) world.hollows.openings = null
  const geo = new T.InstancedBufferGeometry()
  const points = [],
    index = []
  for (let j = 0; j <= grid; j++) for (let i = 0; i <= grid; i++) points.push(i, j, 0)
  for (let j = 0; j < grid; j++)
    for (let i = 0; i < grid; i++) {
      const a = j * (grid + 1) + i,
        c = a + grid + 1
      // Alternate the diagonal so ridges do not saw in one direction.
      if ((i + j) & 1) index.push(a, c, a + 1, a + 1, c, c + 1)
      else index.push(a, c, c + 1, a, c + 1, a + 1)
    }
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setIndex(index)
  const capacity = 1400,
    nodes = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  nodes.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('node', nodes)
  const material = new T.ShaderMaterial({
    uniforms,
    defines: { GRID: grid, LEVEL: quality, TUFT_SPACING: tuftSpacing[quality], ...(!layout.split && { SHARED_SLOPES: 1 }) },
    vertexShader:
      `attribute vec4 node;varying vec3 P,G;${surveyGLSL}
    void main(){
      vec2 g=position.xy,q=node.xy+g*node.z/float(GRID);float d,k;
      // Slide onto the next coarser grid, and the one after. On a sheer cliff a
      // tile can border one two or three steps coarser; its vertices must land on
      // the very same points, so each step measures from where the last one ended.
      for(int i=0;i<3;i++){
        d=distance(cameraPosition,vec3(q.x,groundAt(q,false),q.y));
        k=clamp((d/(${reach}.*exp2(node.w+float(i)))-.60)/.34,0.,1.);
        if(k<=0.)break;
        g-=mod(g,exp2(float(i+1)))*k;q=node.xy+g*node.z/float(GRID);
        if(k<1.)break;
      }
      // Hummocks sink away before the coarser tiles that do not have them.
      float y=groundAt(q,false);
      G=vec3(0.);
      if(node.w<1.5){
        // The lie of the drawn surface itself, finer than the slope map.
        const vec2 e=vec2(.8,0.);G=normalize(vec3(groundAt(q-e,true)-groundAt(q+e,true),1.6,groundAt(q-e.yx,true)-groundAt(q+e.yx,true)));
        d=distance(cameraPosition,vec3(q.x,y,q.y));y=mix(groundAt(q,true),y,clamp((d/(2.*${reach}.)-.60)/.34,0.,1.));}
      if(y<-1.)y-=30.;
      P=vec3(q.x,y,q.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`,
    fragmentShader:
      'varying vec3 P,G;uniform sampler2D ground,farGround,cover,ways,openings;' +
      `
// The same signed margin and feather used by the board. Read the groomer
// coordinate separately so a join between two pistes never paints a new one.
uniform vec4 parkBounds;
const float feather=${num(GROOM.feather)};
vec2 runAt(vec2 p){
  const vec2 size_=vec2(${CELLS}.,${ROWS}.);
  const vec2 strip=vec2(${GROOM.width}.,0.)/size_;
  vec2 f=(p-vec2(${num(GROOM.x)},${num(GROOM.z)}))/${num(GROOM.step)};
  if(min(f.x,f.y)<0.||f.x>=${GROOM.width - 1}.||f.y>=${ROWS - 1}.)return vec2(0.,-6.);
  vec2 uv=(f+.5)/size_;
  float margin=textureLod(ways,uv,0.).a*51.-6.;
  if(margin<=-5.)return vec2(0.,-6.);
  float major=textureLod(ways,uv+strip,0.).a*255.-128.;
  float minor=textureLod(ways,uv+2.*strip,0.).a;
  return vec2((major+minor)*.4,margin);
}
` +
      airGLSL +
      slopeGLSL +
      surfaceGLSL +
      pastureGLSL +
      targetGLSL +
      shadows.glsl +
      valleyGLSL +
      `
    // Streaks straight down the slope, laid along the two nearest of eight headings:
    // turned with every point they would curl up like the grain of wood.
    float runnel(vec2 p,vec2 s){float a=atan(s.y,s.x+1e-5)/.78539816,k=floor(a),r=0.;
      for(int i=0;i<2;i++){float q=(k+float(i))*.78539816,w=smoothstep(.25,.75,a-k);vec2 t=vec2(cos(q),sin(q));r+=(i==0?1.-w:w)*texture2D(drift,vec2(dot(p,vec2(-t.y,t.x))/9.+q,dot(p,t)/140.)).a;}
      return r;}
    #if LEVEL>0
    float pillow(vec2 p){return texture2D(drift,p/17.).a*1.5+texture2D(drift,mat2(.8,.6,-.6,.8)*p/6.1).g*.42;}
    #else
    float pillow(vec2 p){return texture2D(drift,p/13.).a*1.5+.21;}
    #endif
    void main(){
      if(P.y<-4.)discard;
      float away=distance(P,cameraPosition),gap=9.;
      // Openings in the ice: cut out while the walls inside are drawn, painted beyond that.
      vec2 cut=(P.xz-vec2(${ICE.x}.,${ICE.z}.))/vec2(${ICE.nx}.,${ICE.nz}.);
      if(min(cut.x,cut.y)>0.&&max(cut.x,cut.y)<1.){gap=texture2D(openings,cut).r*15.94-8.;if(gap<0.&&away<${ICE_REACH - 60}.)discard;}
      vec2 st=nearAt(P.xz),sf=farAt(P.xz);bool here=isNear(P.xz);
      float dist=distance(P,cameraPosition);
      vec2 s=here?nearSlope(st):farSlope(sf);
      // On a sheer wall five metres of survey span fifty of rock. Its ribs would
      // read as bark, so let the photographed stone shape the face instead.
      float hand=here&&dot(G,G)>.3?1.-smoothstep(45.,120.,dist):0.;
      if(hand>0.)s=mix(s,-G.xz/max(G.y,.03),hand);
      // Drawn coarser than it is, a crest lies a little beside itself, and what is
      // seen of it would wear the light of the far side: a dark hem along every
      // ridge. What faces him takes its slope and its sun from his side.
      vec3 drawn=normalize(cross(dFdx(P),dFdy(P))),look=(cameraPosition-P)/dist;if(drawn.y<0.)drawn=-drawn;
      float beyond=here?smoothstep(.10,-.06,dot(normalize(vec3(-s.x,1.,-s.y)),look)):0.;
      s=mix(s,-drawn.xz/max(drawn.y,.08),beyond);
      float sheer=smoothstep(1.3,2.8,length(s));
      if(here&&sheer>0.)s=mix(s,nearSlopeLod(st,3.2)*1.08,sheer*.85*(1.-hand)*(1.-.8*highland(P.xz)));
      if(!here){
        // The outer map is coarse. Borrow gullies from the finer survey.
        vec2 q=abs(fract(P.xz/11200.+.13)*2.-1.)*.62+.30;
        vec2 e=nearSlope(q)-nearSlopeLod(q,6.);
        s+=e*(.12+.30*smoothstep(.15,.7,length(s)))*smoothstep(4.,90.,P.y);
      }
      vec3 n=normalize(vec3(-s.x,1.,-s.y)),flatN=n;
      vec3 base=here?texture2D(ground,st).rgb:texture2D(farGround,sf).rgb;
      vec3 site=siteLight(P.xz+normalize(look.xz+1e-4)*7.*beyond);float red=redAt(P.xz),white=frostAt(P.xz),high=highAt(P.xz);
      vec4 mask=here?texture2D(cover,st):vec4(smoothstep(.62,1.05,length(s)),0.,0.,smoothstep(.40,.56,texture2D(farGround,sf).g/max(texture2D(farGround,sf).r,.01)));
      if(!here){
        float crown=texture2D(drift,P.xz/173.).a-.5,tip=texture2D(drift,P.xz/61.).b-.5,woods=smoothstep(.40,.60,site.z+(texture2D(drift,P.xz/710.).a-.5)*.7+crown*.5+tip*.35);
        base=mix(base,mix(vec3(.030,.043,.021),vec3(.21,.24,.27),white)*(1.+1.5*crown+1.3*tip),woods);
        n=normalize(n+vec3(texture2D(drift,P.xz/97.).a-.5,0.,texture2D(drift,P.zx/97.).b-.5)*1.5*woods);
        if(high>.5&&P.z>8400.)valley(P.xz,length(fwidth(P.xz))*.7,length(farSlopeLod(sf,3.)),base,n);
        float crag=smoothstep(.80,1.08,length(s)),up=P.y+500.*(texture2D(drift,P.xz/5200.).g-.5);
        base=mix(base,high>.5?highRock(P,n):red>.01?mix(vec3(.115,.112,.108),sandstone(P,normalize(vec3(-s.x,1.,-s.y))),red):vec3(.115,.112,.108)*(1.+.8*(texture2D(drift,P.xz/390.).a-.5)),crag*.85*(1.-woods));
        float cold=dot(normalize(vec3(s.x,0.,s.y)+1e-4),normalize(vec3(sunDir.x,0.,sunDir.z)))*90.;
        base=mix(base,vec3(.74,.79,.87),smoothstep(mix(1420.,3060.,high),mix(1960.,3560.,high),up+cold*(1.+2.6*high))*(1.-red)*(1.-smoothstep(.72,1.02,length(s)+.35*(texture2D(drift,P.xz/470.).a-.5))));
      }
      float fine=1.-smoothstep(500.,1900.,dist);
      float cavity=.5,rough=1.,ao=1.;
      vec3 tint=vec3(1.);
      // Up close each cover breaks along the grain of the photographed ground.
      float grain=grainAt(P.xz),span_=length(fwidth(P));
      float knit=dist<240.?(tone(4.,P.xz/8.5).g-1.)*.30*(1.-smoothstep(90.,240.,dist)):0.;
      float hard=mix(.14,.05,fine);
      float rock=smoothstep(.5-hard,.5+hard,mask.r+grain*.55*fine+knit);
      float scree=smoothstep(.5-hard,.5+hard,mask.g+grain*.5*fine+knit)*(1.-rock);
      float crisp=mix(hard,.045+.05*(1.-fine),high),snow=smoothstep(.5-crisp,.5+crisp,mask.b+grain*.35*fine-knit*.6);
      // No snow holds on a wall, and there the survey would only smear it.
      if(high>.01){float hold=mix(1.,smoothstep(1.75,1.2,length(s)+grain*.25),high);rock=max(rock,snow*(1.-hold));snow*=hold;}
      // What the snow lies on does not show through it.
      if(high>.01)scree*=1.-snow*high;
      float wood=smoothstep(.2,.7,site.z)*(1.-rock)*(1.-snow*high);
      if(here&&high>.01){
        // The photograph is too coarse for the edge of a snowfield. Up close it is
        // drawn: clean snow, and round it a hem of flattened brown grass and grit.
        float near_=high*(1.-smoothstep(170.,460.,dist)),hem=smoothstep(.05,.32,mask.b)*(1.-snow)*(1.-rock);
        base=mix(base,mix(vec3(.128,.108,.066),vec3(.098,.092,.074),smoothstep(-.1,.3,grain))*(1.+.7*grain),hem*near_*.9);
        base=mix(base,vec3(.60,.635,.69),snow*high*.98);
      }
      if(here&&LEVEL>0){
        // Where stones thin out, turf comes back in islands with a clear rim.
        float rim=4.*mask.g*(1.-mask.g);
        float isle=mask.g+(texture2D(drift,P.xz/67.).g-.5)*1.5*rim+(texture2D(drift,P.xz/14.).r-.5)*1.1*rim+grain*.4*fine+knit;
        float width=clamp(fwidth(isle),.03,.2);
        scree=mix(scree,smoothstep(.5-width,.5+width,isle)*(1.-rock),smoothstep(0.,.3,rim));
        float bright=clamp(dot(base,vec3(.3,.59,.11))/.13,.6,1.5);
        base=mix(base,mix(vec3(.112,.118,.046),vec3(.172,.163,.148),scree)*mix(1.,bright,.35),smoothstep(.1,.5,rim)*.85*(1.-rock)*(1.-snow)*(1.-wood)*(1.-red)*(1.-white));
      }
      // Blue ice where the wind keeps the glacier clean, frozen water on the walls.
      float blue=here&&white>.01?white*smoothstep(.5-hard,.5+hard,mask.a+grain*.45*fine)*(1.-rock)*(1.-scree):0.;
      if(white>.01){snow=max(snow*(1.-blue),white*(1.-rock)*(1.-scree)*(1.-blue));wood*=1.-white;}
      float turf=1.-max(max(max(rock,scree),max(snow,wood)),blue),sand=turf*red*(1.-smoothstep(.32,.58,mask.a+grain*.35*fine));turf-=sand;
      base*=1.+.75*wood*(1.-smoothstep(120.,420.,dist));
      if(rock>.01){
        bool split_=here&&high>.99;
        vec3 m=n;vec3 c=split_?fractured(P,m,dist,rocksAt(P.xz).y,cavity):stone(P,m,dist,cavity);
        if(!split_){
        // Frost has smoothed the Rockies: fewer black cracks, fewest in the granite.
        if(high>.01){c=mix(c,vec3(1.),high*mix(.25,.42,rocksAt(P.xz).y));m=normalize(mix(m,n,high*.2));}
        // A sheer face reads like the rock that src/walls.js hangs on it up close.
        float face=sheer*faceAt(dist)*(here?1.:0.);
        if(face>.01){vec3 k=flatN;float q;vec3 e=cliffStone(P,flatN,k,dist,q);if(high>.01)e=mix(e,vec3(1.),high*mix(.18,.55,rocksAt(P.xz).y));c=mix(c,e,face);m=normalize(mix(m,k,face));cavity=mix(cavity,q,face);}
        }
        // Seen from above, a photograph smears down a wall. Read the beds there.
        base=mix(base,mix(textureLod(ground,st,3.).rgb*.35+strata(P,flatN)*.65,strata(P,flatN),smoothstep(.75,.5,flatN.y)),rock*smoothstep(.93,.78,flatN.y)*(here?1.:0.));
        tint=mix(tint,c,rock);n=normalize(mix(n,m,rock));
        // Grass holds on where a bed leaves a ledge, below the bare summits.
        float lies=ledgeSnow(P,white),shelf=shelfAt(P,flatN.y,split_?.0:n.y-flatN.y,grain,red,white);
        base=mix(base,shelfTone(grain,lies)*mix(1.,.93,high*lies),shelf*rock*shelfCover(red,lies));tint=mix(tint,vec3(1.),shelf*rock*lies*.8);n=normalize(mix(n,vec3(0.,1.,0.),shelf*rock*.35));ao=mix(ao,.52+.85*cavity,rock);rough=mix(rough,.72,rock);
      }
      if(blue>.01){
        // Dimples the size of a plate, and bands of clear and cloudy ice.
        float band=texture2D(drift,vec2((P.x*.3+P.z+P.y*1.7)/26.,(P.x-P.z*.2)/210.)).b-.5,near_=1.-smoothstep(60.,260.,dist);
        vec3 b=bump(7.,P.xz/5.3)+near_*bump(7.,P.zx/1.9);base*=1.+.9*band;base=mix(base,base*tone(7.,P.xz/11.),.5);
        n=normalize(n+vec3(b.x,0.,b.y)*.55*blue);rough=mix(rough,.16,blue);ao=mix(ao,.85+.3*b.z,blue);
      }
      // Replace the distant grass layers outright near the camera. At
      // their outer edge both sets blend back into the same photograph.
      float fieldRange=here?(1.-max(red,white))*(1.-smoothstep(64.,320.,dist))*smoothstep(.61,.81,flatN.y):0.;
      float pastureCover=fieldRange*(1.-max(max(rock,scree),max(snow,blue)));
      if(rock<.99&&dist<1500.&&pastureCover<1.){
        float f=1.-smoothstep(700.,1500.,dist),z=1.-smoothstep(30.,140.,dist);
        vec3 c=vec3(0.),b=vec3(0.);
        float swap=smoothstep(.40,.60,texture2D(drift,P.xz/61.).r);
        if(turf>.01){vec3 u=looseBump(3.,P.xz/23.,swap);vec3 g=looseTone(3.,P.xz/23.,swap),fine_=mix(vec3(1.),tone(2.,P.xz/3.1),z);
          float bank=smoothstep(.84,.64,flatN.y);
          if(bank>0.){float s_=smoothstep(.3,.7,flatN.x*flatN.x/(1.0001-flatN.y*flatN.y));g=mix(g,bankTone(3.,P/23.,s_),bank);if(z>0.)fine_=mix(fine_,mix(vec3(1.),bankTone(2.,P/3.1,s_),z),bank);}
          g=mix(vec3(1.),vec3(dot(g,vec3(.3,.6,.1)))*mix(vec3(1.),g/max(dot(g,vec3(.33)),.05),.25),.62);
          #if LEVEL>0
          // Tussocks: the shade between them is what the eye reads as grass from the air.
          float t=1.-smoothstep(260.,900.,dist),far=1.-smoothstep(90.,300.,dist);
          vec2 q=mat2(.61,.79,-.79,.61)*P.xz;
          t*=1.-.8*bank;far*=1.-.8*bank;
          float k=dot(tone(2.,q/11.3),vec3(.3,.6,.1)),j=dot(tone(3.,q/7.1),vec3(.3,.6,.1));
          g*=mix(1.,clamp(1.+1.35*(k-1.),.42,1.7),t*.85)*mix(1.,clamp(1.+1.2*(j-1.),.45,1.6),far*.7);
          b+=turf*(t*bump(2.,q/11.3)*.75+far*bump(3.,q/7.1)*.6);
          #endif
          c+=turf*g*fine_;b+=turf*(1.-.7*bank)*(u*.7+z*bump(2.,P.xz/3.1)*.8);}
        if(wood>.01){c+=wood*mix(vec3(1.),tone(5.,P.xz/3.7),1.-smoothstep(50.,210.,dist))*looseTone(4.,P.xz/29.,swap);b+=wood*bump(5.,P.xz/3.7);}
        if(scree>.01){vec3 g=tone(4.,P.xz/8.5),u=bump(4.,P.xz/8.5)*1.3;
          // From higher up the picture would show its tiles.
          float tile=1.-smoothstep(170.,520.,dist);g=mix(vec3(1.),g,.12+.88*tile);u*=.12+.88*tile;
          #if LEVEL>0
          vec2 q=mat2(.61,.79,-.79,.61)*P.xz;float t=1.-smoothstep(300.,1000.,dist),k=dot(tone(4.,q/27.),vec3(.33));
          g*=mix(1.,clamp(1.+1.5*(k-1.),.4,1.6),t)*mix(1.,clamp(1.+1.1*(dot(g,vec3(.33))-1.),.45,1.6),t);u+=bump(4.,q/27.)*1.2*t;
          #endif
          g*=mix(vec3(1.),tone(4.,P.zx/2.7),z);
          // The scan is of greenish stone. Up here it is granite and rust.
          if(high>.01){g=mix(g,dot(g,vec3(.33))*vec3(1.05,1.,.93),high*.8);
            // Rubble, stone by stone: each lies its own way, with a dark gap round it.
            float t=high*(1.-smoothstep(90.,300.,dist))*smoothstep(-.02,.03,base.r-base.b);
            if(t>0.){float e1,e2=1.,e3=1.,coarse=smoothstep(.42,.60,texture2D(drift,P.xz/19.).g),size=1.35;vec3 bent=texture2D(drift,P.xz/2.9).rgb-.5,o=blockAt((P+.9*bent)/size,e1),l=(o-.5)*vec3(1.,0.,1.)*mix(.45,1.,coarse);float px=dist*.0013/size,dim=1.+mix(.25,.55,coarse)*(o.y-.45);vec3 sh=vec3(dim);
              // Loose stones, each of its own shade and rounded off, with patches of small chips between them.
              float t2=1.-smoothstep(24.,75.,dist),t3=0.,chips=smoothstep(.44,.60,texture2D(drift,P.xz/5.3+.3).b);t2*=(1.-.65*chips*(1.-smoothstep(8.,24.,dist)))*(1.-smoothstep(.12,.42,span_));
              if(t2>0.){vec3 o2=blockAt((P+.30*bent)/.5+9.,e2);l+=t2*1.3*(o2-.5)*vec3(1.,0.,1.);sh*=mix(1.,.58+.80*o2.y,t2)*mix(vec3(1.),mix(vec3(1.07,1.,.90),vec3(.93,1.,1.06),o2.x),t2*.8);}
              #if LEVEL>0
              t3=(1.-smoothstep(7.,24.,dist))*(.35+.65*chips)*(1.-smoothstep(.03,.11,span_));if(t3>0.){vec3 o3=blockAt((P+.09*bent)/.15+3.,e3);l+=t3*1.1*(o3-.5)*vec3(1.,0.,1.);sh*=mix(1.,.62+.74*o3.y,t3);}
              #endif
              float dark_=mix(1.,smoothstep(.0,.10+px,e1),mix(.04,.34,coarse))*mix(1.,mix(.34,1.08,smoothstep(0.,.34+px*2.,e2)),.9*t2)*mix(1.,mix(.42,1.07,smoothstep(0.,.36+px*6.,e3)),.8*t3);
              g=mix(g,mix(vec3(1.),g,.75-.45*t2)*sh*dark_*(1.05+.16*t2+.10*t3),t*.88);n=normalize(n+l*.95*t*scree);}}
          c+=scree*g;b+=scree*(u+z*bump(4.,P.zx/2.7));}
        if(snow>.01){vec2 q=mat2(.61,.79,-.79,.61)*P.xz;float cup=texture2D(drift,q/11.).a-.5,ridge=texture2D(drift,q*vec2(1.,.28)/19.).b-.5,dust=texture2D(drift,P.xz/83.).r-.5;
          vec3 g=mix(vec3(1.),tone(7.,P.xz/9.),.8*(1.-.85*high))*(1.+(.30-.21*high)*cup+.24*(1.-.55*high)*ridge);
          g*=mix(vec3(1.),vec3(.76,.70,.62),smoothstep(-.05,.35,dust+cup*.5)*(.7-.3*high));
          float deep=1.-.9*high;b.z+=snow*high*.66;
          if(high>.01){
            // It lies in soft waves, thaws in runnels straight down, and is grey with the dust of a summer.
            vec2 e=P.xz+26.*texture2D(drift,P.xz/310.).rg;
            float t=high*(1.-smoothstep(500.,1500.,dist)),run_=runnel(P.xz,s)-.5;
            vec2 wave=vec2(.8,.6)*cos(dot(e,vec2(.8,.6))/3.1)*.05+vec2(-.45,.89)*cos(dot(e,vec2(-.45,.89))/4.7+1.)*.06+vec2(.97,-.24)*cos(dot(e,vec2(.97,-.24))/7.9+2.)*.06;
            n=normalize(n+vec3(wave.x,0.,wave.y)*t*.8);g*=1.-t*(.085*smoothstep(-.08,.22,run_)*smoothstep(.15,.45,length(s))+.03);g*=mix(vec3(1.),vec3(.80,.73,.65),t*.75*smoothstep(.52,.70,texture2D(drift,P.xz/137.+.2).b+.25*run_));
            // Sun cups: bowls a pace across with a rim between them, only seen from close by.
            float near_=high*(1.-smoothstep(14.,75.,dist));if(near_>0.){vec2 o=P.xz/1.15+2.6*(texture2D(drift,P.xz/9.).rg-.5),l=fract(o)-.5,i=floor(o),best=vec2(9.),toward=vec2(0.);
              for(int a=0;a<9;a++){vec2 c_=vec2(float(a%3)-1.,float(a/3)-1.),r_=c_+.7*(texture2D(drift,(i+c_)*.137).ga-.5)-l;float d_=dot(r_,r_);if(d_<best.x){best=vec2(d_,best.x);toward=r_;}else if(d_<best.y)best.y=d_;}
              float bowl=smoothstep(.0,.55,best.x);n=normalize(n-vec3(toward.x,0.,toward.y)*.30*near_*(.4+bowl));g*=1.-near_*(.10*(1.-bowl)-.03);g*=mix(vec3(1.),vec3(.88,.84,.79),near_*.5*(1.-smoothstep(.0,.16,best.x)));}}
          if(white>.01){
            // A long windward face and a broken blue lee. Use the same drift
            // at every detail setting so that photographs and replays agree.
            vec2 wind=mat2(.94,.34,-.34,.94)*P.xz;
            vec4 face=texture2D(drift,wind*vec2(1.,.23)/53.)-.5;
            vec2 blown=wind+face.rg*2.5;
            vec4 furl=texture2D(drift,blown*vec2(1.,.19)/5.4)-.5;
            float roll=face.a+.52*ridge+.34*cup,lip=smoothstep(.04,.23,furl.b+.40*face.g);
            vec3 glaze=mix(vec3(.71,.81,.95),vec3(1.02,1.04,1.09),smoothstep(-.37,.18,roll));
            g=mix(g,glaze*(1.+.13*cup+.14*furl.r+.045*lip),white);
            deep=mix(deep,.48,white);
            vec2 lane=here?runAt(P.xz):vec2(0.,-6.);
            float off=lane.x,crumb=(texture2D(drift,P.xz/3.1).a-.5)*1.1;
            float rim=-lane.y+.52*crumb;
            float parkQ=clamp(parkBounds.z-P.z,0.,2928.);
            vec2 terminal=vec2(parkBounds.x-270.*smoothstep(1630.,2665.,parkQ),parkBounds.z-parkQ);
            float span=parkBounds.w-22.*smoothstep(1450.,1610.,parkQ)+2.*smoothstep(2640.,2710.,parkQ);
            float blanket=max(fresh,0.)*smoothstep(span-6.,span,length(P.xz-terminal));
            float on=white*min(smoothstep(-feather,feather,lane.y),1.-.62*blanket);
            // Follow the cut without sampling the run atlas sixteen more times.
            // The footprint in world metres also filters subpixel corduroy.
            vec2 dx=dFdx(P.xz),dy=dFdy(P.xz),d=vec2(dFdx(off),dFdy(off));
            vec2 across=d.x*dy-d.y*dx;
            float area=dx.x*dy.y-dx.y*dy.x;
            vec2 way=sign(area)*vec2(across.y,-across.x)/max(length(across),1e-10);
            // A groomer crosses the other passes at a junction. Keep the
            // packed surface but feather out the markings where axes change.
            float turn=length(across)/max(abs(area),1e-10);
            float steady=smoothstep(.36,.81,turn)*(1.-smoothstep(1.18,1.90,turn));
            const float SEEN=LEVEL>0?260.:140.;
            if(here&&on<.99&&dist<SEEN){
              // Low pillows, feathered across the prevailing wind. Keep the
              // noise finer than a palm out of the normal of the whole slope.
              float t=white*(1.-on)*(1.-smoothstep(SEEN*.27,SEEN,dist));
              float h0=pillow(P.xz);
              vec2 lean=vec2(pillow(P.xz+vec2(.35,0.))-h0,pillow(P.xz+vec2(0.,.35))-h0);
              // Sastrugi across soft fields, with finer grains scoured
              // into the far side of each crest. Mip-filter before distance fade.
              vec4 scour=texture2D(drift,blown*vec2(.85,.21)+furl.rg*.09)-.5;
              float bristle=(1.-smoothstep(7.,42.,dist))*(.55+.45*lip);
              lean=lean*2.05+vec2(.94,-.34)*(.30*furl.g+.14*(lip-.5)+.43*scour.a*bristle);
              g*=1.+bristle*t*(.22*scour.r-.105*scour.a);
              n=normalize(n-vec3(lean.x,0.,lean.y)*t);
              g*=mix(vec3(1.),mix(vec3(.83,.89,.96),vec3(1.07),smoothstep(.53,1.36,h0)),t);
            }
            if(abs(rim)<3.6&&dist<420.){
              // Groomer berm. A cool trough, then the lip and a longer back.
              float t=white*(1.-.76*blanket)*(1.-smoothstep(160.,420.,dist));
              float bank=smoothstep(-.6,.1,rim)*(1.-smoothstep(.5,1.6,rim)),back=smoothstep(.8,1.6,rim)*(1.-smoothstep(1.8,3.2,rim));
              n=normalize(n+vec3(way.x,0.,way.y)*sign(off)*(-.63*bank+.32*back)*t*steady);
              g*=1.-vec3(.20,.14,.09)*smoothstep(-1.1,-.3,rim)*(1.-smoothstep(-.2,.3,rim))*t;
            }
            if(on>.01){
              // 4.8 m passes, 6 cm teeth. Soften the comb in worn patches.
              float track=off+.045*face.b+.012*crumb,px=length(d);
              float comb=steady*(1.-smoothstep(.010,.033,px));
              float seam=fract(track/4.8+.5)-.5,join_=(1.-smoothstep(.004,.022+px*.27,abs(seam)))*.12/(.12+px)*steady;
              float wear=smoothstep(-.22,.25,face.b+.55*furl.r+.33*cup);
              float pass=sin(floor(track/4.8+.5)*1.71+1.3)*steady;
              float fluff=1.-smoothstep(4.,36.,dist);
              float teeth=comb*(1.1-.59*wear)*(1.-.46*max(-fresh,0.)),u=track*104.72;
              vec3 pack=vec3(.968,.991,1.02)*(1.+.12*furl.r+.101*face.b+.08*cup+.021*pass);
              float pin=(1.-smoothstep(.002,.011+px*.2,abs(seam+.018)))*.12/(.12+px)*steady;
              pack*=1.-vec3(.154,.123,.099)*(teeth*(.29+.55*cos(u)+.16*cos(2.*u)*comb)+join_*.86-pin*.67+.26*wear);
              // Old, partly filled cuts cross the grain. Vary both turn radii
              // and spacing, with a slight mound on the outside of each turn.
              float cut=0.,pile=0.,shave=0.;
              for(int i=0;i<3;i++){
                float k=float(i),q_=P.z/(9.7-1.6*k)+2.3*k;
                float arc=sin(q_+.61*sin(q_*.41+k)),path=6.6*(k-1.)+2.6*sin(P.z/55.+k*1.9)+(2.8+.79*k)*arc;
                float mark=off-path+.018*crumb;
                if(i!=1)mark=abs(mark)-(.16+.033*arc);
                float width=i==1?.105+.09*abs(arc):.057+.022*abs(arc);
                float lee=(1.-smoothstep(.025,.17+px,abs(mark-sign(arc)*width*1.65)));
                shave=max(shave,lee*abs(arc));
                cut=max(cut,1.-smoothstep(.012,width+px,abs(mark)));
                pile=max(pile,1.-smoothstep(.01,.07+px,abs(abs(mark)-width-.018)));
              }
              float trace=steady*(.54+.58*wear)*(.091/(.091+px))*(1.-smoothstep(65.,260.,dist));
              pack*=1.+trace*(.13*pile-vec3(.30,.245,.18)*cut+shave*(.08+.27*crumb));
              g=mix(g,pack,on);
              deep*=1.-.64*on;
              float edge=sign(seam)*join_*.13-sin(u)*teeth*.24*(1.-cut)+shave*trace*fluff*crumb*.40;
              n=normalize(n+vec3(way.x,0.,way.y)*edge*on);
            }
            // Suppressing the bump on packed snow must not suppress sky light.
            b.z+=snow*white*(.16+.29*on);
          }
          c+=snow*g;b+=snow*deep*(bump(7.,P.xz/9.)*.8+bump(7.,q/31.)*1.1);}
        if(sand>.01){
          // Wind ripples in the drifts, a crust of grit and pebbles between them.
          vec2 q=mat2(.61,.79,-.79,.61)*P.xz;float drifted=smoothstep(.42,.62,texture2D(drift,P.xz/83.).g+.3*(texture2D(drift,P.xz/19.).a-.5));
          vec3 g=mix(tone(6.,P.xz/5.3)*mix(vec3(1.),tone(4.,q/19.),.55),mix(vec3(1.),tone(7.,q/6.),.6),drifted);g=mix(vec3(1.),mix(vec3(dot(g,vec3(.3,.59,.11))),g,.28)*vec3(1.05,.99,.95),.62);
          float t=1.-smoothstep(260.,900.,dist);g*=mix(1.,clamp(1.+1.1*(dot(tone(4.,q/41.),vec3(.33))-1.),.55,1.5),t*.8);
          float wave=sin(dot(q,vec2(5.3,.9))+5.*texture2D(drift,q/7.).r+3.*texture2D(drift,q/1.9).g)*drifted*(1.-smoothstep(14.,45.,dist));
          c+=sand*g*(1.+.10*wave);b+=sand*(mix(bump(6.,P.xz/5.3),bump(7.,q/6.)*.5,drifted)*.9+vec3(.16*wave,0.,0.));}
        float w=(1.-rock)*(1.-blue)*f;
        tint=mix(tint,c/max(turf+sand+wood+scree+snow,.01),w);
        n=normalize(n+vec3(b.x,0.,b.y)*w*.9);
        ao=mix(ao,.62+.70*b.z/max(turf+sand+wood+scree+snow,.01),w*.8);
      }
      if(here){
        float a=texture2D(drift,P.xz/47.).a-.5,b=texture2D(drift,P.xz/13.).b-.5,h=texture2D(drift,P.xz/260.).g-.5,open=max(turf,scree);
        vec3 dry=vec3(1.20,1.02,.80),lush=vec3(.78,.94,.78);
        base*=mix(vec3(1.),mix(lush,dry,smoothstep(-.25,.25,a+h*.8+b*.4))*(1.+.42*b+.26*a),open*(.85-.46*pastureCover)*(1.-red*(1.-turf))*(1.-white));base*=1.+red*(1.-turf)*(.20*b+.16*a);
        base=mix(base,vec3(dot(base,vec3(.3,.59,.11))),turf*.14);
        #if LEVEL==0
          // Beyond the short range of the phone's grass, carry clumps
          // and their shaded bases across the open slopes.
          float pasture=turf*(1.-max(red,white))*(1.-smoothstep(360.,1500.,dist))*(1.-pastureCover);
          float tufts=smoothstep(-.14,.18,.66*a+.72*b+.25*h+.22*grain);
          base*=mix(vec3(1.),mix(vec3(.82,.86,.84),vec3(1.03,1.12,1.08),tufts),pasture);
          ao*=1.-.11*pasture*(1.-tufts);
        #endif
        // Reuse the filtered ground samples between distant crowns.
        // Patches stay fixed to the slope and follow existing clearings.
        float grove=wood*(1.-white)*smoothstep(105.,480.,dist);
        float crowns=smoothstep(-.19,.21,a+.74*b+.42*h);
        base=mix(base,base*vec3(.88,1.03,1.12)+vec3(.009,.017,.012)*crowns,grove);
        ao*=1.+grove*(crowns-.5)*.48;
        if(high>.01&&mask.a>.54&&dist<1800.){
          // Flowers past the last real one: drifts of colour, and in them single dots for as long as they can be told apart.
          float bed=clamp((mask.a-.55)/.20,0.,1.)*turf*high*smoothstep(14.,48.,dist)*(1.-smoothstep(1000.,1800.,dist)),apart=1.-smoothstep(60.,260.,dist);
          vec4 k=texture2D(drift,P.xz/137.),j=texture2D(drift,P.zx/71.+.4);
          float gold=smoothstep(.50,.66,k.g*.6+j.b*.4),lilac=smoothstep(.52,.68,k.b*.6+j.g*.4),rose=smoothstep(.56,.70,k.a*.4+j.r*.6),pale_=smoothstep(.48,.66,j.a*.5+k.r*.5);
          // Every square foot has a flower head or none.
          vec4 many=vec4(gold,lilac,rose,pale_)*vec4(1.,.9,.85,.8);float all_=dot(many,vec4(1.));
          vec3 hue=(vec3(.80,.47,.04)*many.x+vec3(.33,.32,.66)*many.y+vec3(.62,.07,.16)*many.z+vec3(.66,.63,.55)*many.w)/max(all_,.01);
          float seen=1.-smoothstep(34.,95.,dist);
          if(seen>.01&&all_>.01){
            // They stand up, so they are not squashed by a low angle. Large heads and small
            // ones, each kind in its own patches, with the shade of their leaves under them.
            vec3 to=(cameraPosition-P)/dist;float up_=clamp(dot(n,to),.34,1.);vec2 way_=normalize(to.xz+1e-4);
            for(int k_=0;k_<2;k_++){
              float cell_=k_==0?.40:.21;vec2 q=(k_==0?P.xz:mat2(.8,.6,-.6,.8)*P.xz+7.3)/cell_,i=floor(q);
              vec4 r=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i,vec2(269.5,183.3)),dot(i,vec2(419.2,371.9)),dot(i,vec2(74.7,248.1))))*43758.5453);
              float patch_=smoothstep(.30,.72,texture2D(drift,P.xz/(k_==0?5.3:3.1)+.17*float(k_)).g*.65+texture2D(drift,P.xz/1.7).a*.35),px=dist*.0011/cell_;
              vec2 d_=fract(q)-.5-(r.xy-.5)*.42;float along=dot(d_,way_)*up_,size=.085+.10*fract(r.z*91.)*fract(r.z*37.),here_=step(r.z,min(.62,all_*.62)*patch_);
              float away_=length(vec2(dot(d_,vec2(-way_.y,way_.x)),along)),head=(1.-smoothstep(size,size+.03+px,away_))*here_;
              float under=(1.-smoothstep(size*1.3,size*2.6+px,length(vec2(dot(d_,vec2(-way_.y,way_.x)),along-size*1.1))))*here_;
              float k=r.w*all_;vec3 c=k<many.x?vec3(.80,.47,.04):k<many.x+many.y?vec3(.33,.32,.66):k<many.x+many.y+many.z?vec3(.62,.07,.16):vec3(.66,.63,.55);
              // Darker in the middle or at the rim, and no two of one shade.
              c*=(.72+.5*fract(r.w*53.))*(1.-.45*smoothstep(size*.55,size*.1,away_)*step(px,.12));
              base*=1.-.42*bed*seen*under;base=mix(base,c,bed*seen*head*(.95-.25*float(k_))*min(1.,size/(px+.02)));
            }
          }
          // Farther out they run together in clumps of every size.
          float tuft_=texture2D(drift,P.xz/61.).g*.28+texture2D(drift,mat2(.8,.6,-.6,.8)*P.xz/23.+.2).b*.36+texture2D(drift,mat2(.28,-.96,.96,.28)*P.xz/13.7).a*.36,clump=smoothstep(.52,.68,tuft_)*smoothstep(40.,90.,dist)*(1.-smoothstep(150.,420.,dist));
          base=mix(base,mix(base*1.2,hue*vec3(.66,.64,.62),.6),bed*min(all_,1.)*clump*.36);
          base=mix(base,hue*vec3(.72,.68,.66),bed*min(all_,1.)*.17*(1.-apart*.7));
        }
        base=mix(base,min(base,mix(mix(vec3(.60,.63,.68),vec3(.53,.56,.605),high),vec3(.705,.735,.785),white)),snow);
        base=mix(base,vec3(dot(base,vec3(.33)))*vec3(.98,1.,1.03),scree*white*.85);
        base=mix(base,base*vec3(.80,.90,1.),blue*.5);
        float hang=smoothstep(.34,.52,length(s))*(1.-smoothstep(.80,1.0,length(s)));
        float path=abs(fract(P.y/2.1+4.2*(texture2D(drift,P.xz/113.).r-.5)+.9*b)-.5)*2.;
        float tread=(1.-smoothstep(.10,.38,path))*hang*turf*(1.-smoothstep(120.,420.,dist))*smoothstep(.46,.64,texture2D(drift,P.xz/150.).a)*smoothstep(-.22,.12,texture2D(drift,P.xz/17.).g-.5);
        base=mix(base,base*vec3(1.12,.92,.74)*.74,tread*.42);n=normalize(n+vec3(s.x,0.,s.y)*tread*.3);
        // Fresh snow is thick at its edge. What is left of it in July is thin.
        vec2 off_=sunDir.xz*mix(.0009,.00028,high);float edge=texture2D(cover,st+off_).b-mask.b,back=texture2D(cover,st-off_).b-mask.b;
        float lip=snow*(1.-smoothstep(700.,2000.,dist))*(1.-.55*high);base*=1.-.34*lip*smoothstep(.04,.30,-back)-.22*(1.-snow)*smoothstep(.10,.4,edge)*(1.-smoothstep(700.,2000.,dist));
      }
      if(here&&dist<900.){
        // Trails and the farm road keep a hard edge at any distance.
        vec3 way=texture2D(ways,st).rgb;vec2 to=way.rg*24.-12.05;float d=length(to),e=.10+fwidth(d);
        // Halfway between two paths the offset flips sign and passes zero. A real
        // one never changes faster than the ground under it.
        float rate=(length(dFdx(to))+length(dFdy(to)))/(length(dFdx(P.xz))+length(dFdy(P.xz))+1e-5);d+=30.*smoothstep(1.5,2.4,rate);
        float edge=trailEdge(d,grain,high,step(.5,way.b));
        float r=d+grain*.5;d+=grain*1.1;float v=step(.5,way.b),wide=mix(1.45,.36,high),t=(1.-smoothstep(wide-e*mix(1.,.5,high),wide+mix(.3,.14,high)+e,mix(d,r-grain*.32,high)))*(1.-v);v*=1.-smoothstep(2.3-e,2.6+e,r);
        float m=max(t,v),f=(1.-smoothstep(500.,900.,dist))*m;
        vec3 grass=base;
        float meadow=max(pastureCover,fieldRange*f*(1.-snow));
        if(meadow<1.&&f>0.){
          vec3 c=mix(mix(vec3(.172,.122,.078),vec3(.262,.196,.142),high),vec3(.205,.194,.172),v)*(.78+.35*smoothstep(.3,1.2,abs(d)))*tone(6.,P.xz/2.6);
          // Over old snow a path is a dirty groove.
          c=mix(c,vec3(.40,.385,.37)*(.85+.3*grain),snow*high*.8);
          base=mix(base,c,f);tint=mix(tint,vec3(1.),f);
          vec3 b=bump(6.,P.xz/2.6);n=normalize(mix(n,normalize(flatN+vec3(b.x,0.,b.y)*.8),f));
        }
        snow*=1.-f;
        float bare=f;
        if(meadow>.001){
          float road=step(.5,way.b);
          vec3 field=meadowAt(P.xz,P.y,site.z,high),normal;
          float shade,roughness,worn;
          vec3 under=pasture(P,dist,span_,flatN,grass,field,wood,to,edge,road,high,normal,shade,roughness,worn);
          base=mix(base*tint,under,meadow);tint=vec3(1.);
          n=normalize(mix(n,normal,meadow));ao=mix(ao,shade,meadow);rough=mix(rough,roughness,meadow);
          bare=mix(f,worn,meadow);
        }
        turf*=1.-bare;
      }
      // The landing target is chalked onto the grass.
      if(here&&dist<3200.){float e=max(fwidth(length(toField(P.xz))),.04)+.10*abs(grain);
        vec4 mark=target(P.xz,e);float worn=mark.a*(.80+.20*smoothstep(-.25,.1,grain));
        base=mix(base,mark.rgb,worn);turf*=1.-worn;}
      vec3 albedo=base*tint;
      if(gap<6.){
        // The lip of a crevasse: packed, blue in the shade, dark where it drops.
        float lip=1.-smoothstep(.2,4.5,gap+grain*1.6);albedo=mix(albedo,vec3(.42,.58,.70),lip*.55);
        if(gap<0.){float deep=smoothstep(0.,-4.,gap);albedo=mix(vec3(.22,.44,.56),vec3(.10,.31,.45),deep);ao=.95;n=flatN;}
      }
      // Wet gravel where the ground meets the water.
      float wet=1.-smoothstep(.1,1.3,P.y);albedo*=1.-.45*wet;rough=mix(rough,.25,wet);
      vec3 v=normalize(cameraPosition-P);
      // The nets of src/walls.js hang a little proud of a crest like this. They are
      // the same rock and must not throw a shade on it.
      float shadow=ridgeShade(P+flatN*1.7*smoothstep(.62,1.05,max(length(s),length(fwidth(P.y))/max(length(fwidth(P.xz)),.001)*.8))*smoothstep(6.,20.,dist),flatN,dist);
      // Past the live shadows, single trees keep the shade baked for them.
      if(here)shadow*=mix(1.,texture2D(lightMap,st).a,LEVEL<1?1.-.65*high*smoothstep(.3,.8,site.z):smoothstep(${num(treeFade[0])},${num(treeFade[1])},dist)*(1.-smoothstep(.3,.8,site.z)));
      // Scraped and frozen overnight: a dull shine, and grey ice where many have turned.
      float slick=0.;if(fresh<-.5&&white>.01&&here){slick=smoothstep(-feather,feather,runAt(P.xz).y)*white*snow*smoothstep(.40,.62,texture2D(drift,P.xz*vec2(1.,.3)/23.).a*.6+texture2D(drift,P.xz/7.).g*.4)*(1.-smoothstep(200.,500.,dist));albedo=mix(albedo,albedo*vec3(.80,.90,.99),slick*.7);}
      vec3 c=lit(albedo,n,P,site,shadow,clamp(ao,.35,1.15),cameraPosition,mix(mix(rough,.35,snow),.06,slick));
      // Blades catch light from behind and from the side; snow glows blue.
      float lift=pow(1.-max(dot(flatN,v),0.),3.);
      c+=albedo*sunColor*site.x*shadow*cloudShade(P)*turf*(.10+.55*pow(max(dot(-v,sunDir),0.),3.))*lift*vec3(1.1,1.15,.6);
      c+=snow*vec3(.02,.05,.09)*site.y*skyDim();
      // Snow lights snow: up in the bowls the shade on it is pale, and only a little blue.
      if(high>.01){float lit_=site.x*shadow*cloudShade(P)*max(dot(n,sunDir),0.);c+=snow*high*albedo*skyColor*vec3(1.08,1.,.93)*mix(site.y,1.,.4)*(1.-smoothstep(.05,.6,lit_));}
      if(white>.01&&snow>.01){
        // Broad, blue skylight on the shoulder of a drift and sun through
        // the grains at a shallow angle. Neither is emissive after dark.
        float day=site.x*shadow*cloudShade(P),wash=snow*white;
        c*=mix(vec3(1.),vec3(.74,.849,.98),wash*(1.-.85*smoothstep(.23,.78,day*max(dot(n,sunDir),0.))));
        c+=wash*lift*(skyColor*site.y*vec3(.31,.44,.63)+sunColor*day*pow(max(dot(-v,sunDir),0.),4.)*.29);
        if(span_<.044&&dist<34.){
          // An immobile patch of facets. Integrate away a glint before its
          // footprint drops below a pixel, including at grazing angles.
          vec2 q=P.xz*18.,i=floor(q);
          float r=fract(sin(dot(i,vec2(127.1,311.7)))*43758.5);
          vec3 spark=normalize(n+vec3(fract(r*57.)-.5,.0,fract(r*113.)-.5)*1.7);
          float glint=step(.92,r)*pow(max(dot(spark,normalize(v+sunDir)),0.),38.);
          float area=(1.-smoothstep(.008,.044,span_))*(1.-smoothstep(.09,.5,length(fract(q)-.5)));
          c+=sunColor*wash*day*glint*area*1.3*(1.-smoothstep(20.,34.,dist));
        }
      }
      c+=blue*vec3(.02,.10,.15)*site.y*(.5+.5*site.x)*skyDim();
      c=haze(c*bootShade(P),P,cameraPosition);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const mesh = new T.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  mesh.name = 'Mountain'
  mesh.layers.enable(MIRRORED)
  scene.add(mesh)

  // Height bounds per 80 m block, then per parent.
  const bounds = [makeBounds(world.near, NEAR_STEP, CELLS, ROWS, 16, SPAN / CELLS), makeBounds(world.far, FAR_STEP, FAR_CELLS, FAR_CELLS, 16, (5 * SPAN) / FAR_CELLS)]
  const frustum = new T.Frustum(),
    m = new T.Matrix4(),
    box = new T.Box3(),
    heights = [0, 0]
  const top = Math.log2(SPAN / leaf)
  let count = 0, writing = nodes, reflected = null, primary = 0
  function visit(x, z, size, level, far, eye) {
    const b = bounds[far ? 1 : 0],
      ox = far ? X0 - 2 * SPAN : X0,
      oz = far ? Z0 - 2 * SPAN : Z0
    b.range((x - ox) / b.block, (z - oz) / b.block, size / b.block, heights)
    if (heights[1] < -2) return
    box.min.set(x, heights[0] - 6, z)
    box.max.set(x + size, heights[1] + 6, z + size)
    if (!frustum.intersectsBox(box)) return
    const d = box.distanceToPoint(eye)
    if (level > (far ? Math.max(0, top - 4) : 0) && d < reach * 2 ** (level - 1)) {
      const h = size / 2
      visit(x, z, h, level - 1, far, eye)
      visit(x + h, z, h, level - 1, far, eye)
      visit(x, z + h, h, level - 1, far, eye)
      visit(x + h, z + h, h, level - 1, far, eye)
      return
    }
    if (count < capacity) writing.setXYZW(count++, x, z, size, level)
  }
  return {
    uniforms,
    drawn: drawnHeight(world, leaf / grid),
    bounds: bounds[0],
    // Keep the main list intact while the reflected camera traverses.
    // The two passes share the immutable grid and its draw material.
    reflection(camera, on) {
      if (on) {
        primary = geo.instanceCount
        reflected ??= new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage)
        writing = reflected
        geo.setAttribute('node', writing)
        this.update(camera)
      } else {
        writing = nodes
        geo.setAttribute('node', nodes)
        geo.instanceCount = primary
      }
    },
    update(camera) {
      m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(m)
      count = 0
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++)
          if (i || j < 0 || j > 1) visit(X0 + i * SPAN, Z0 + j * SPAN, SPAN, top, true, camera.position)
          else if (!j) visit(X0, Z0, SPAN, top, false, camera.position)
          // The detailed map ends halfway down the next square.
          else for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) visit(X0 + (u * SPAN) / 2, Z0 + SPAN + (v * SPAN) / 2, SPAN / 2, top - 1, v > 0, camera.position)
      geo.instanceCount = count
      writing.clearUpdateRanges()
      writing.addUpdateRange(0, count * 4)
      writing.needsUpdate = true
      return count
    },
  }
}

// Beyond the second grid the vertex shader reads the survey linearly
// without hummocks. At the edge the detailed and outer surveys blend.
export function coarseSurvey(world) {
  const h = world.near
  return (x, z) => {
    if (!h || x < X0 + 80 || x > X0 + SPAN - 80 || z < Z0 + 80 || z > Z0 + DEEP - 80)
      return (world.base ?? world.height)(x, z)
    const u = (x - X0) * (CELLS / SPAN) - 0.5, v = (z - Z0) * (CELLS / SPAN) - 0.5,
      i = Math.floor(u), j = Math.floor(v), k = i + j * CELLS,
      a = h[k] + (h[k + 1] - h[k]) * (u - i),
      b = h[k + CELLS] + (h[k + CELLS + 1] - h[k + CELLS]) * (u - i)
    return (a + (b - a) * (v - j)) * NEAR_STEP - 512
  }
}

// The nearest terrain triangles, using the same alternating diagonal as
// addGround. Deck, edges and tracks all sample these corners many times per
// frame. Keep one 8 x 8 window per terrain and grid size, even on long runs.
export function drawnHeight(world, cell) {
  const xs = new Int32Array(64),
    zs = new Int32Array(64),
    heights = new Float64Array(64).fill(NaN)
  function corner(i, j) {
    const k = (i & 7) | ((j & 7) << 3)
    if (xs[k] !== i || zs[k] !== j || Number.isNaN(heights[k])) {
      heights[k] = world.height(X0 + i * cell, Z0 + j * cell)
      xs[k] = i
      zs[k] = j
    }
    return heights[k]
  }
  return function drawn(x, z) {
    const u = (x - X0) / cell,
      v = (z - Z0) / cell,
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j
    if (((i % 2) + (j % 2)) & 1) {
      // Cut from the lower left to the upper right.
      if (a + b < 1) {
        const o = corner(i, j)
        return o + (corner(i + 1, j) - o) * a + (corner(i, j + 1) - o) * b
      }
      const o = corner(i + 1, j + 1)
      return o + (corner(i, j + 1) - o) * (1 - a) + (corner(i + 1, j) - o) * (1 - b)
    }
    const o = corner(i, j),
      t = corner(i + 1, j + 1)
    if (a < b) {
      const c = corner(i, j + 1)
      return o + (c - o) * b + (t - c) * a
    }
    const c = corner(i + 1, j)
    return o + (c - o) * a + (t - c) * b
  }
}

export function makeBounds(h, metres, n, rows, step, width) {
  // A square of blocks around the map. What lies past its end is never asked for.
  const w = 2 ** Math.ceil(Math.log2(Math.max(n, rows) / step)),
    levels = []
  let lo = new Float32Array(w * w).fill(1e9),
    hi = new Float32Array(w * w).fill(-1e9)
  // Cubic sampling reaches two samples into each adjoining block. Scan the
  // expanded footprint in the graded integer grid, then convert just its ends.
  for (let z = 0; z < rows; z += step)
    for (let x = 0; x < n; x += step) {
      const left = Math.max(0, x - 2),
        right = Math.min(n, x + step + 2),
        end = Math.min(rows, z + step + 2)
      let low = 65535,
        high = 0
      for (let j = Math.max(0, z - 2); j < end; j++)
        for (let i = j * n + left; i < j * n + right; i++) {
          const v = h[i]
          if (v < low) low = v
          if (v > high) high = v
        }
      const k = (z / step) * w + x / step
      lo[k] = low * metres - 512
      hi[k] = high * metres - 512
    }
  levels.push([lo, hi, w])
  while (levels.at(-1)[2] > 1) {
    const [a, b, s] = levels.at(-1),
      t = s >> 1,
      c = new Float32Array(t * t),
      d = new Float32Array(t * t)
    for (let j = 0; j < t; j++)
      for (let i = 0; i < t; i++) {
        const k = 2 * j * s + 2 * i
        c[j * t + i] = Math.min(a[k], a[k + 1], a[k + s], a[k + s + 1])
        d[j * t + i] = Math.max(b[k], b[k + 1], b[k + s], b[k + s + 1])
      }
    levels.push([c, d, t])
  }
  const cell = width * step
  return {
    block: cell,
    range(x, z, size, out = [0, 0]) {
      const l = Math.max(0, Math.min(levels.length - 1, Math.round(Math.log2(Math.max(1, size)))))
      const [a, b, w] = levels[l],
        k = Math.min(w - 1, Math.floor(z / 2 ** l + 1e-6)) * w + Math.min(w - 1, Math.floor(x / 2 ** l + 1e-6))
      out[0] = a[k]
      out[1] = b[k]
      return out
    },
  }
}
