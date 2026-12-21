import * as T from 'three'
import { rng, clamp, mix } from './world.js'
import { talus, landIndices } from './talus.js'
import fresnel from './fresnel.glsl?raw'

// A periodic weathered stone texture with broad seams in R, grain in G,
// small-scale fractures in B, and uncorrelated soft noise in A.
function granite() {
  const w = 512,
    data = new Uint8Array(w * w * 4),
    rnd = rng(444)
  const source = Float32Array.from({ length: 65536 }, rnd)
  function tex(x, y, n) {
    x *= n
    y *= n
    const i = Math.floor(x),
      j = Math.floor(y)
    const a = i & (n - 1),
      b = (i + 1) & (n - 1),
      c = (j & (n - 1)) * 256,
      d = ((j + 1) & (n - 1)) * 256
    x -= i
    y -= j
    x = x * x * (3 - 2 * x)
    y = y * y * (3 - 2 * y)
    return mix(mix(source[a + c], source[b + c], x), mix(source[a + d], source[b + d], x), y)
  }
  for (let i = 0; i < w * w; i++) {
    const x = (i % w) / w,
      y = Math.floor(i / w) / w
    let a = 0,
      b = 0,
      s = 0,
      weight = 1
    for (let n = 4; n <= 256; n *= 2) {
      a += weight * (tex(x, y, n) - 0.5)
      b += weight * (tex(y + 0.211, x + 0.345, n) - 0.5)
      s += weight * Math.abs(tex(x + 0.4, y + 0.12, n) - 0.5)
      weight *= 0.64
    }
    const u = x + 0.04 * a,
      v = y + 0.035 * b
    const l = Math.abs(tex(u + v, v, 16) - 0.5)
    const crack = Math.max(0, 1 - l * 30)
    const vein = Math.max(0, 1 - 18 * Math.abs(tex(v, u, 8) - 0.5))
    data[i * 4] = clamp(0.44 + a * 0.51 + b * 0.26 + s * 0.22) * 255
    data[i * 4 + 1] = clamp(0.5 + 0.48 * (rnd() - 0.5) + 0.4 * (tex(u, v, 128) - 0.5)) * 255
    data[i * 4 + 2] =
      clamp(
        0.58 +
          (tex(u, v, 32) - 0.5) * 0.51 -
          0.29 * crack +
          0.23 * vein +
          0.19 * b +
          (rnd() - 0.5) * 0.22,
      ) * 255
    data[i * 4 + 3] = clamp(0.5 + b * 0.64) * 255
  }
  const map = new T.DataTexture(data, w, w)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.needsUpdate = true
  return map
}

const skyFunctions = `
void writeDaylight(vec3 c){
  gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
uniform float time;
uniform sampler2D grain;
// Match the direction used by terrain shadow baking and the pilot light.
const vec3 sun=normalize(vec3(-.78,.49,-.38));
const vec3 haze=vec3(1.014,.831,.665);
float sunward(vec3 rd){return max(0.,dot(rd,sun));}
vec3 atmosphere(vec3 rd){
  float mu=sunward(rd);
  float y=max(0.,rd.y);
  vec3 c=mix(haze, vec3(.125,.354,.602), 1.-exp(-3.85*y));
  c+=vec3(.22,.12,.033)*pow(mu,5.0)+vec3(.45,.315,.16)*pow(mu,38.0);
  return c;
}
vec3 aerial(vec3 col,vec3 rd,float d,float y){
  float sunray=pow(sunward(rd),6.);
  float amber=pow(max(0.,dot(rd,normalize(vec3(-.62,.18,-.89)))),8.);
  // Midpoint density preserves a clear, cool skyline above the valley haze.
  float altitude=.5*(max(0.,cameraPosition.y)+max(0.,y));
  float valley=exp(-altitude*.0013);
  float density=(.000113+.000104*valley)*(1.+.33*sunray);
  float volume=max(.0,d-17.)*density;
  float mid=1.-exp(-volume*1.32);
  vec3 air=mix(vec3(.387,.531,.673),haze,smoothstep(.06,2.3,volume));
  air+=sunray*vec3(.36,.18,.078)+amber*vec3(.397,.154,.027);
  return mix(col,air,mid)+vec3(.052,.028,.011)*sunray;
}
`
const skyFrag =
  skyFunctions +
  `
varying vec3 direction;
void main(){
  vec3 rd=normalize(direction);
  vec3 color=atmosphere(rd);
  float mu=sunward(rd);
  vec2 uv=rd.xz/(max(.015,rd.y)+.055)*.095+vec2(.33+time*.00049,.794);
  vec4 a=texture2D(grain,uv*.52);
  vec4 b=texture2D(grain,uv*1.12+vec2(.024*a.a,.034*a.r));
  vec4 c=texture2D(grain,uv*3.43);
  float billow=.56*a.a+.30*b.r+.14*c.a;
  float density=smoothstep(.46,.714,billow);
  float back=texture2D(grain,uv*.52+sun.xz*.023).a;
  float thickness=smoothstep(.39,.83,.59*back+.26*b.r+.15*c.r);
  vec3 cloud=mix(vec3(1.,.972,.917),vec3(.51,.588,.687),thickness);
  float edge=clamp((a.a-back)*1.4,-.14,.22);
  cloud+=vec3(1.,.858,.686)*(edge+.36*pow(mu,5.)*(1.-density*.72));
  float veil=smoothstep(.55,.82,texture2D(grain,uv*vec2(.92,3.8)-time*.00029).a);
  color=mix(color,vec3(.938,.952,.98),veil*.21*smoothstep(.03,.32,rd.y));
  #if RIDGE_QUALITY >= 2
  // Five slices over a 625 m cloud deck. The camera moves underneath it,
  // so near banks drift across distant ones naturally when the pilot dives.
  if (rd.y>.015) {
    float path=max(.09,rd.y);
    float lower=max(10.,2410.-cameraPosition.y);
    float transmission=1.;
    vec3 sum=vec3(0.);
    vec2 drift=time*vec2(.0006,-.00027);
    for(int j=0;j<5;j++){
      float layer=(float(j)+.5)*.2;
      vec2 q=(cameraPosition.xz+rd.xz*(lower+625.*layer)/path)*.000088+drift;
      vec4 base=texture2D(grain,q);
      vec4 puff=texture2D(grain,q*2.83+base.ra*.12+layer*.021);
      vec4 detail=texture2D(grain,q*9.27+puff.ar*.076+layer*.047);
      float shape=.54*base.a+.29*puff.r+.17*detail.a;
      float boundary=abs(layer-.48);
      float opacity=smoothstep(.431,.673,shape-.31*boundary);
      float lightSample=texture2D(grain,q+sun.xz*.033).a;
      float direct=smoothstep(.05,.55,layer*.64+.54*(base.a-lightSample)+.16*(detail.a-.5));
      vec3 shade=mix(vec3(.382,.453,.594),vec3(1.134,.978,.865),direct);
      shade+=vec3(1.,.84,.66)*(.194+.49*pow(mu,5.))*(1.-opacity);
      sum+=shade*transmission*opacity;
      transmission*=1.-opacity;
    }
    density=1.-transmission;
    color=mix(color,color*transmission+sum,smoothstep(.04,.18,rd.y));
  }
  #else
  color=mix(color,cloud,density*smoothstep(.014,.185,rd.y));
  #endif
  // Scattered warm light in the lower haze layer above the mountain skyline.
  color+=vec3(.313,.12,.035)*pow(max(0.,dot(rd,normalize(vec3(-.62,.18,-.89)))),10.);
  float disk=smoothstep(.99991,.99998,mu)*(1.-density*.9);
  color+=vec3(1.,.83,.56)*(disk+.31*pow(mu,320.)+.48*pow(mu,3500.));
  writeDaylight(color);
}
`
const landFrag =
  skyFunctions +
  `
varying vec3 p;
varying vec3 nrm;
varying vec2 shade;
uniform vec3 pilot;
uniform sampler2D silhouette;
uniform mat4 sunMatrix;
uniform float shadowStrength;
uniform sampler2D rockSurface;
uniform sampler2D chips;
#if RIDGE_QUALITY >= 2
uniform sampler2D cliffColor;
uniform sampler2D cliffArm;
uniform sampler2D cliffNormal;
uniform sampler2D rockDiffuse;
uniform sampler2D rockNormal;
uniform sampler2D rockARM;
uniform float scanWeight;
#endif
// The sun, local direct shadows and baked horizon occlusion share a direction.
__SUNLIGHT__
// Follow the worn crest at each launch and the meadow paths on lower ground.
float footTrail(vec2 point, float slope,float grit) {
  float t=point.y;
  float dx=point.x-1350.*clamp(floor(point.x/1350.+.5),-1.,1.);
  float centre=.31*sin(t*.39)+.71*sin(t*.13);
  float top=(1.-smoothstep(.27,.91,abs(dx-centre)-grit*.28))*
    smoothstep(.14,1.57,t)*(1.-smoothstep(25.,46.,t));
  float z=t+(point.x<0.?1775.:2280.);
  float valley=(1.-smoothstep(.39,1.47,abs(dx-12.-.19*z-3.*sin(z*.075))-grit*.42))*
    (1.-smoothstep(84.,171.,abs(z)))*smoothstep(32.,56.,abs(z))*step(675.,abs(point.x));
  return max(top,valley)*smoothstep(.54,.9,slope);
}
float sunSheen(vec3 n,vec3 view,float roughness){
  vec3 H=normalize(sun+view);
  float nh=max(.0,dot(n,H)),vh=max(.0,dot(view,H));
  float alpha=max(.02,roughness*roughness);
  float a2=alpha*alpha;
  float term=nh*nh*(a2-1.)+1.;
  float ndf=a2/(3.14159*term*term);
  float F=.04+.96*pow(1.-vh,5.);
  float k=(roughness+1.)*(roughness+1.)*.125;
  float gv=max(.0,dot(n,view))*(1.-k)+k;
  float gl=max(.0,dot(n,sun))*(1.-k)+k;
  return min(.62,F*ndf/(4.*gv*gl));
}

// Sample the granite on three independent planes. Blending the coordinates
// instead of the samples would cause texture streaks where the slope changes.
float outcrop(vec3 point,vec3 wt){
  vec2 side=vec2(point.z+.12*point.y,point.y-.16*point.z);
  vec2 end=vec2(point.x-.21*point.y,point.y+.11*point.x);
  return dot(wt,vec3(texture2D(rockSurface,side).r,
                     texture2D(rockSurface,point.xz).r,
                     texture2D(rockSurface,end).r));
}
void main(){
  vec3 rd=normalize(p-cameraPosition);
  float d=length(p-cameraPosition);
  vec3 N=normalize(nrm);
  vec3 geo=normalize(cross(dFdx(p),dFdy(p)));
  N=normalize(mix(N,geo,.15));
  vec3 w=N*N; w*=w; w/=max(.001,dot(w,vec3(1.)));
  vec2 rockUV=vec2(p.x-.77*p.z,p.y+.263*p.z+.33*p.x);
  vec4 m=texture2D(grain,rockUV*vec2(.000673,.00039));
  vec4 b=texture2D(grain,mat2(.0046,.0021,-.0032,.0049)*rockUV+.141*m.ra);
  vec4 f=texture2D(grain,rockUV*.035+.17*b.ra);
  vec4 g=texture2D(grain,mat2(.561,-.391,.519,.77)*rockUV+.18*f.ar);
  float r=m.r*.47+b.r*.32+f.r*.21;
  float grainH=g.g*.5+f.g*.3+b.g*.2;
  float seams=b.a*.32+f.b*.4+g.b*.28;
  float veins=m.a*.53+f.a*.26+b.a*.21;
  float noiseR=(r-.5)*.68+(veins-.5)*.45+(seams-.5)*.94+(grainH-.5)*.59;
  // Fine grains stop contributing albedo contrast once they are subpixel.
  // Keep the large outcrops visible at kilometre distances.
  noiseR*=mix(1.,.22,smoothstep(40.,240.,d));
  // Irregular folds at two scales keep the cliff texture anchored during dives.
  vec3 strataUV=p*vec3(.00105,.000633,.00113)+.083*m.rar;
  float strata=outcrop(strataUV,w);
  vec3 cut=strataUV*vec3(2.51,3.4,2.87)+vec3(.18,.37,.26)+.036*b.ara;
  cut.y+=.18*cut.x-.34*cut.z;
  float slabs=outcrop(cut,w);
  float grit=texture2D(rockSurface,rockUV*.015+.028*b.ra).r;
  float scars=.43*(strata-.53)+.39*(slabs-.51)+.22*(grit-.54);
  float streaks=texture2D(grain,vec2((p.x+p.z)*.0048+p.y*.00034,p.y*.0007)+.092*m.ar).r;
  float wet=smoothstep(.25,.77,streaks-.44*scars+.21*noiseR);
  vec3 stone=mix(vec3(.304,.319,.349),vec3(.578,.519,.449),smoothstep(.22,.92,veins+.26*r));
  stone+=noiseR*.31+.89*scars-vec3(.099,.088,.075)*wet;
  float angle=N.y+.52*noiseR+scars*.79;
  // North-facing gullies collect deeper, bluer drifts. Small sunward
  // remnants become discontinuous flecks along the edge of the snow line.
  float lee=clamp(.5-dot(N.xz,sun.xz),0.,1.);
  float altitude=p.y+218.*noiseR+156.*(veins-.45)+115.*lee;
  float snow=smoothstep(1160.,1430.,altitude)*smoothstep(.27,.72,angle);
  float terrain=texture2D(grain,p.xz*.00093).a;
  float meadow=smoothstep(.50,.88,angle-.14*terrain-.31*smoothstep(690.,1050.,p.y)+.08);
  float tree=(1.-smoothstep(515.,795.,p.y))*smoothstep(.27,.58,terrain+noiseR*.37);
  float turf=(1.-smoothstep(100.,350.,length((p.xz-vec2(0.,-2310.))*vec2(.68,1.))));
  tree*=1.-turf;
  vec3 grass=mix(vec3(.222,.327,.168),vec3(.569,.528,.265),smoothstep(.2,.95,veins+.13*r));
  grass=mix(grass,vec3(.13,.219,.135),tree*.95);
  grass=mix(grass,vec3(.37,.512,.234),turf*.78);
  float lichen=smoothstep(.36,.74,f.a+.43*(slabs-.54));
  grass+=noiseR*.29+scars*.23+vec3(.078,.059,.028)*(lichen-.46);
  meadow=clamp(meadow+(lichen-.5)*meadow*(1.-meadow)*1.8,0.,1.);
  vec3 col=mix(stone,grass,meadow);
  float path=footTrail(p.xz,N.y,noiseR+.69*(g.r-.49));
  float apron=smoothstep(.42,.68,N.y)*(1.-smoothstep(.72,.956,N.y));
  float scree=apron*smoothstep(.28,.71,b.a+.24*terrain-.21*noiseR);
  vec3 gravel=mix(vec3(.305,.286,.253),vec3(.641,.563,.452),g.b);
  col=mix(col,gravel+noiseR*.17,scree*.74);
  col=mix(col,vec3(.49,.407,.30)+.23*noiseR+.22*(g.g-.5),path);
  snow*=1.-.96*path;
  float roughness=.86-.37*wet*(1.-meadow), ao=1.;
  float metal=0.;
  vec3 normal=N;
  #if RIDGE_QUALITY >= 2
  // Fifty metre sections of mossy wall. Blend the longitudinal and transverse
  // planes where the face curves. Domain warping breaks up repeated cracks.
  float cliff=(1.-smoothstep(.4,.84,N.y))*(1.-smoothstep(1900.,4300.,d));
  if(cliff>.002){
    float weight=w.x/max(.0001,w.x+w.z);
    vec2 wallX=vec2(p.z-.09*p.y,p.y+.23*p.z)/50.+.43*m.ar+.121*b.ra;
    vec2 wallZ=vec2(p.x+.041*p.y,p.y-.161*p.x)/50.+.34*m.ra+.093*b.ar;
    vec3 patina=mix(texture2D(cliffColor,wallZ).rgb,texture2D(cliffColor,wallX).rgb,weight);
    float tint=dot(patina,vec3(.36,.45,.19));
    vec3 response=mix(texture2D(cliffArm,wallZ).rgb,texture2D(cliffArm,wallX).rgb,weight);
    vec3 cuts=mix(texture2D(cliffNormal,wallZ).rgb*2.-1.,texture2D(cliffNormal,wallX).bgr*2.-1.,weight);
    vec3 dent=vec3(cuts.x*(1.-weight),cuts.y,cuts.z*weight);
    normal=normalize(N+(dent-dot(N,dent)*N)*cliff*.63);
    col+=cliff*(.82*(tint-.318)+.31*(patina-tint)*(1.-smoothstep(600.,1500.,p.y)));
    roughness=mix(roughness,response.g,cliff*.52);
    ao*=mix(1.,response.r,.48*cliff);
    metal=response.b*cliff;
  }
  #endif
  if(d<90.) {
    float localWeight=1.-smoothstep(26.,90.,d);
    float nearStone=outcrop(p*.085,w)-.55;
    float rock=smoothstep(705.,890.,p.y)*smoothstep(.45,.78,N.y);
    // On phones derive the lichen patches and dark joints from the shared
    // granite, avoiding three extra scan textures at the compact presets.
    float moss=smoothstep(.36,.64,g.a+.92*nearStone+.17*(g.b-.5));
    vec3 shelf=mix(vec3(.347,.35,.335),vec3(.424,.418,.344),moss);
    shelf+=.095*noiseR+nearStone*.31+.19*(g.b-.55);
    col=mix(col,shelf,localWeight*rock*(1.-path));
    col+=localWeight*(.14*nearStone+.136*(g.r-.5));
    #if RIDGE_QUALITY >= 2
    // The three-metre Mossy Rock scan runs along the dominant face. A broad
    // warp and a changing mask interrupt the repeat without sliding in flight.
    vec3 face=abs(N);
    vec3 U=face.x>max(face.y,face.z)?vec3(0.,0.,-1.):vec3(1.,0.,0.);
    vec3 V=face.y>max(face.z,face.x)?vec3(0.,0.,-1.):vec3(0.,1.,0.);
    vec2 tile=vec2(dot(U,p),dot(V,p))/3.+.32*b.ar+.19*f.ra;
    float scan=localWeight*scanWeight*(1.-path)*(.86-.64*meadow*(1.-rock))*(1.-scree*.68);
    vec3 mineral=texture2D(rockDiffuse,tile).rgb;
    vec3 arm=texture2D(rockARM,tile).rgb;
    vec2 relief=texture2D(rockNormal,tile).rg*2.-1.;
    col=mix(col,mineral+nearStone*.25+.11*noiseR,scan);
    vec3 delta=U*relief.x+V*relief.y;
    normal=normalize(normal+scan*1.4*(delta-N*dot(delta,N)));
    ao=mix(ao,arm.r,scan);
    roughness=mix(roughness,arm.g,scan);
    metal=arm.b*scan;
    #endif
    vec4 pebbles=texture2D(chips,p.xz*.5);
    vec4 rubble=texture2D(chips,p.zx*.075+vec2(.183,-.365));
    vec4 pile=mix(pebbles,rubble,scree);
    float cover=localWeight*clamp(.13+path*.91+scree+.22*meadow,0.,1.);
    col+=cover*.53*(pile.a-.46);
    normal=normalize(normal+cover*vec3(pile.r-.5,0.,pile.g-.5)*1.65);
    ao*=mix(1.,pile.b,cover);
  }
  vec3 ice=mix(vec3(.76,.837,.902),vec3(.99,.99,.955),.61*veins+.39*g.a);
  col=mix(col,ice+noiseR*.11,snow);
  roughness=mix(roughness,.71,snow);
  normal=normalize(mix(normal,N,.83*snow));
  float nl=dot(normal,sun);
  float windbreak=texture2D(grain,p.xz*.00032+vec2(.63,.03)*time*.00069).a;
  float cloudShadow=.61+.39*smoothstep(.18,.66,windbreak);
  float visibility=shade.x*cloudShadow*sunlight(p,N);
  float illum=visibility*max(0.,nl+.24*(seams-.52)+.18*(grainH-.5)+.37*scars);
  vec3 skyLight=vec3(.445,.504,.586)+normal.y*.096;
  vec3 sunlightColor=vec3(1.31,1.06,.738);
  col*=skyLight+illum*sunlightColor*(1.-metal);
  col*=shade.y*(.92+.09*shade.x)*ao;
  col+=vec3(.024,.032,.051)*(1.-illum);
  col+=sunlightColor*illum*sunSheen(normal,-rd,roughness);
  vec2 boot=p.xz-pilot.xz;
  float shadow=exp(-dot(boot,boot)*10.)*(1.-smoothstep(.98,1.6,abs(pilot.y-p.y)));
  col*=1.-.32*shadow;
  // The same projected silhouette follows the walk, flight and ragdoll.
  if (shadowStrength>.001 && d<60. && p.y<pilot.y+1.) {
    vec2 uv=(sunMatrix*vec4(p,1.)).xy*.5+.5;
    float edge=max(abs(uv.x-.5),abs(uv.y-.5));
    float height=clamp(pilot.y-p.y,0.,18.);
    if(edge<.5){
      float penumbra=textureLod(silhouette,uv,1.+.32*height).r;
      float shadowLight=shade.x*cloudShadow*(1.-smoothstep(.44,.5,edge));
      col*=1.-vec3(.55,.47,.36)*penumbra*shadowStrength*shadowLight*(1.-smoothstep(5.,18.,height));
    }
  }
  col=mix(col,col*.62,1.-smoothstep(0.,4.,p.y));
  writeDaylight(aerial(col,rd,d,p.y));
}
`

const seaFrag =
  skyFunctions +
  fresnel +
  `
varying vec3 p;
varying float depth;
uniform sampler2D bath;
vec2 floorAt(vec2 xz){return texture2D(bath,(xz+vec2(5120.,6656.))/10240.).rg;}
void main(){
  vec3 rd=normalize(p-cameraPosition);
  float d=length(cameraPosition-p);
  vec2 uv=p.xz*vec2(.001,.0023);
  vec4 a=texture2D(grain,uv+time*.00083);
  vec4 b=texture2D(grain,mat2(4.13,1.35,-1.27,3.83)*uv-time*.0016+.21*a.ra);
  vec4 c=texture2D(grain,mat2(16.75,5.6,-2.95,21.74)*uv+time*.012+.53*b.ar);
  vec4 cap=texture2D(grain,mat2(.064,-.041,.028,.176)*p.xz+time*vec2(-.031,.067)+.38*c.ra);
  vec2 slope=(a.ra-.5)*.051+(b.ar-.5)*.118+(c.ra-.5)*.232+(cap.ar-.5)*.169;
  // Crossing swells with finer short-crested wavelets. Filter the surface
  // when projected wave spacing falls below one pixel.
  vec2 phase=vec2(dot(p.xz,vec2(.304,.948)),dot(p.xz,vec2(1.26,-.57)))+time*vec2(-2.17,3.27)+9.*b.ar;
  vec2 ripples=sin(phase)*(1.-smoothstep(vec2(.35),vec2(2.4),fwidth(phase)));
  slope+=.034*vec2(.304,.948)*ripples.x+.026*vec2(.91,-.41)*ripples.y;
  vec3 normal=normalize(vec3(slope.x,1.,slope.y));
  vec3 ref=reflect(rd,normal);
  float fr=reflection(max(0.,dot(-rd,normal)));
  float light=floorAt(p.xz).g;
  // Trace the ridge profile in the existing height atlas. Store the first
  // visible reflection so distant faces are hazier than close trees.
  float occlusion=0.;
  vec3 reflected=vec3(0.);
  float t=42.;
  #if RIDGE_QUALITY == 0
    const int steps=8;
    const float stride=1.89;
  #elif RIDGE_QUALITY == 3
    const int steps=19;
    const float stride=1.32;
  #else
    const int steps=13;
    const float stride=1.51;
  #endif
  for(int i=0;i<steps;i++){
    vec2 face=floorAt(p.xz+t*ref.xz);
    float mountain=face.r*2400.-150.;
    float hit=smoothstep(-.07,.07,mountain/t-ref.y);
    float contribution=max(0.,hit-occlusion);
    float wall=smoothstep(10.,560.,mountain);
    reflected+=contribution*(mix(vec3(.108,.181,.175),vec3(.265,.314,.376),wall)+face.g*vec3(.126,.114,.09)+min(t*.000065,.23));
    occlusion=max(occlusion,hit);
    t=t*stride;
  }
  vec3 reflectionColor=(1.-occlusion)*atmosphere(ref)+reflected;
  float shoal=1.-smoothstep(0.,31.,depth+9.*(a.a-.5));
  vec3 water=mix(vec3(.042,.235,.309),vec3(.156,.434,.407),shoal);
  water+=.062*(a.rrr-.5)+.027*(c.rrr-.5);
  vec3 col=mix(water,reflectionColor,.098+.89*fr);
  col+=.041*(b.r-.5)+.045*(c.a-.5);
  col*=.721+.279*light;
  float glint=sunward(ref);
  col+=vec3(1.,.829,.575)*(1.-occlusion)*(pow(glint,350.)*.28+pow(glint,2450.)*1.4);
  // A thin, broken wind-driven wash hugs the actual shore triangles.
  float edge=.44+.55*c.a+.14*sin(time*1.8+12.*b.a);
  float crest=max(0.,cos(depth*5.+time*2.1+3.*cap.a));
  col=mix(col,vec3(.69,.86,.82),crest*crest*.39*smoothstep(.38,.77,c.r)*(1.-smoothstep(1.,4.,depth)));
  float width=clamp(fwidth(depth),.09,2.8);
  float wash=(1.-smoothstep(edge-width,edge+width,depth))
      *smoothstep(.27,.79,cap.r*.53+c.a*.47)*.73;
  col=mix(col,vec3(.85,.938,.921)*(.77+.23*light),wash);
  writeDaylight(aerial(col,rd,d,0.));
}
`

// Share the exact shoreline with the ground mesh. Only wet cells need water
// vertices, and the interpolated seabed gives sub-metre depth at the coast.
function waterMesh({ nx, nz, h, xs, zs }) {
  const ids = new Int32Array(h.length).fill(-1)
  const positions = [],
    indices = []
  function vertex(i) {
    if (ids[i] < 0) {
      ids[i] = positions.length / 3
      positions.push(xs[i % nx], h[i], zs[Math.floor(i / nx)])
    }
    return ids[i]
  }
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const q = j * nx + i
      if (Math.min(h[q], h[q + 1], h[q + nx], h[q + nx + 1]) >= 0) continue
      const l = vertex(q),
        r = vertex(q + 1),
        a = vertex(q + nx),
        b = vertex(q + nx + 1)
      indices.push(l, a, r, r, a, b)
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  return geo
}
export function addLandscape(scene, world, shadow) {
  const { nx, nz, h, xs, zs, height, shade, light, quality } = world
  const defines = { RIDGE_QUALITY: quality }
  const grain = granite()
  const tile = [128, 256, 512, 1024][quality]
  const chips = new T.DataTexture(talus(tile), tile, tile)
  chips.wrapS = chips.wrapT = T.RepeatWrapping
  chips.generateMipmaps = true
  chips.magFilter = T.LinearFilter
  chips.minFilter = T.LinearMipmapLinearFilter
  chips.needsUpdate = true
  const rockSurface = new T.TextureLoader().load('./granite.jpg')
  rockSurface.wrapS = rockSurface.wrapT = T.RepeatWrapping
  chips.anisotropy = rockSurface.anisotropy = [1, 2, 4, 8][quality]
  const uniforms = {
    ...shadow.uniforms,
    chips: { value: chips },
    rockSurface: { value: rockSurface },
    time: { value: 0 },
    grain: { value: grain },
    pilot: { value: new T.Vector3() },
    bath: { value: null },
  }
  const dome = new T.Mesh(
    new T.SphereGeometry(14900, 40, 22),
    new T.ShaderMaterial({
      defines,
      side: T.BackSide,
      uniforms,
      depthWrite: false,
      vertexShader:
        'varying vec3 direction; void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: skyFrag,
    }),
  )
  dome.renderOrder = 4
  dome.frustumCulled = false
  scene.add(dome)
  const mat = new T.ShaderMaterial({
    defines,
    uniforms,
    vertexShader: `
    varying vec3 p; varying vec3 nrm; attribute vec2 lighting; varying vec2 shade;
    void main(){
      p=position;nrm=normal;shade=lighting;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: landFrag.replace(
      '__SUNLIGHT__',
      shadow.glsl || 'float sunlight(vec3 p,vec3 n){return 1.;}',
    ),
  })
  // Tile culling with central differences shared at seams.
  const land = new T.Group()
  land.name = 'Mountain'
  const patches = []
  const templates = new Map()
  scene.add(land)
  const size = 64,
    nn = new T.Vector3()
  for (let z = 0; z < nz - 1; z += size)
    for (let x = 0; x < nx - 1; x += size) {
      const width = Math.min(size + 1, nx - x),
        depth = Math.min(size + 1, nz - z)
      const geo = new T.BufferGeometry()
      const pos = new Float32Array(width * depth * 3),
        norms = new Float32Array(pos.length)
      const lights = new Float32Array(width * depth * 2)
      let top = -Infinity,
        bottom = Infinity
      for (let j = z; j < z + depth; j++)
        for (let i = x; i < x + width; i++) {
          const u = (j - z) * width + (i - x),
            q = i + j * nx
          const l = i ? i - 1 : i,
            r = i < nx - 1 ? i + 1 : i,
            a = j ? j - 1 : j,
            b = j < nz - 1 ? j + 1 : j
          const hl = h[j * nx + l],
            hr = h[j * nx + r],
            ha = h[a * nx + i],
            hb = h[b * nx + i]
          top = Math.max(top, h[q])
          bottom = Math.min(bottom, h[q])
          pos[3 * u] = xs[i]
          pos[3 * u + 1] = h[q]
          pos[3 * u + 2] = zs[j]
          nn.set((hl - hr) / (xs[r] - xs[l]), 1, (ha - hb) / (zs[b] - zs[a]))
            .normalize()
            .toArray(norms, u * 3)
          lights[2 * u] = light[q]
          lights[2 * u + 1] = clamp(
            1.02 + (h[q] - (hl + hr + ha + hb) * 0.25) * 0.057 * nn.y,
            0.57,
            1.08,
          )
        }
      if (top < -0.1) continue
      geo.setAttribute('position', new T.BufferAttribute(pos, 3))
      geo.setAttribute('normal', new T.BufferAttribute(norms, 3))
      geo.setAttribute('lighting', new T.BufferAttribute(lights, 2))
      // Share one immutable index buffer across tiles of equal topology.
      const key = width + '/' + depth + '/' + (bottom <= 0)
      if (!templates.has(key)) {
        const { index, count } = landIndices(width, depth, pos)
        templates.set(key, { index: new T.BufferAttribute(index, 1), count })
      }
      const { index, count } = templates.get(key)
      geo.setIndex(index)
      geo.setDrawRange(0, count)
      if (index.count > count) {
        geo.computeBoundingBox()
        patches.push({ geo, count, coarse: index.count - count })
      }
      const mesh = new T.Mesh(geo, mat)
      mesh.renderOrder = 1
      land.add(mesh)
    }
  const w = [384, 512, 768, 1024][quality],
    pixels = new Uint8Array(w * w * 4)
  for (let i = 0; i < w * w; i++) {
    let x = (((i % w) + 0.5) * 10240) / w - 5120,
      z = ((Math.floor(i / w) + 0.5) * 10240) / w - 6656
    pixels[4 * i] = clamp((height(x, z) + 150) / 2400) * 255
    pixels[4 * i + 1] = shade(x, z) * 255
    pixels[4 * i + 3] = 255
  }
  const bath = (uniforms.bath.value = new T.DataTexture(pixels, w, w))
  bath.minFilter = bath.magFilter = T.LinearFilter
  bath.needsUpdate = true
  const sea = new T.Mesh(
    waterMesh(world),
    new T.ShaderMaterial({
      defines,
      uniforms,
      vertexShader:
        'varying vec3 p; varying float depth; void main(){depth=-position.y;p=vec3(position.x,0.,position.z);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
      fragmentShader: seaFrag,
    }),
  )
  sea.renderOrder = 2
  scene.add(sea)
  const lodRange = [790, 1020, 1540, 2250][quality]
  return (camera, time, position) => {
    uniforms.time.value = time
    uniforms.pilot.value.copy(position)
    dome.position.copy(camera.position)
    for (const { geo, count, coarse } of patches) {
      // 120 m hysteresis avoids toggling while flying along a threshold.
      const range = lodRange + (geo.drawRange.start ? 0 : 120)
      const far = geo.boundingBox.distanceToPoint(camera.position) > range
      geo.setDrawRange(far ? count : 0, far ? coarse : count)
    }
  }
}
