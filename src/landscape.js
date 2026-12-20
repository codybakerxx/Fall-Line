import * as T from 'three'
import { rng, clamp, mix } from './world.js'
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
uniform float time;
uniform sampler2D grain;
const vec3 sun=normalize(vec3(-.638,.24,-.81));
const vec3 haze=vec3(.98,.859,.725);
float sunward(vec3 rd){return max(0.,dot(rd,sun));}
vec3 atmosphere(vec3 rd){
  float mu=sunward(rd);
  float y=max(0.,rd.y);
  vec3 c=mix(haze, vec3(.125,.354,.602), 1.-exp(-3.85*y));
  c+=vec3(.22,.12,.033)*pow(mu,5.0)+vec3(.45,.315,.16)*pow(mu,38.0);
  return c;
}
vec3 aerial(vec3 col,vec3 rd,float d,float y){
  float sunray=pow(sunward(rd),8.);
  float density=.000164+.000044*sunray;
  float volume=max(.0,d-45.)*density*(1.07-.00017*max(0.,y));
  float mid=1.-exp(-volume*1.28);
  vec3 air=mix(vec3(.442,.571,.679),haze,smoothstep(.04,2.55,volume));
  air+=sunray*vec3(.355,.157,.037);
  return mix(col,air,mid)+vec3(.136,.081,.031)*sunray;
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
  float billow=.56*a.a+.3*b.r+.14*c.a;
  float density=smoothstep(.43,.73,billow);
  float shade=smoothstep(.35,.87,texture2D(grain,uv*.52+vec2(-.016,-.009)).a*.61+.31*b.r+.08*c.r);
  vec3 cloud=mix(vec3(1.,.98,.937),vec3(.535,.61,.708),shade*.93);
  cloud+=vec3(.26,.166,.079)*pow(mu,5.);
  color=mix(color,cloud,density*smoothstep(.014,.185,rd.y));
  float disk=smoothstep(.99975,.99995,mu);
  color+=vec3(1.,.83,.56)*(disk+.31*pow(mu,320.)+.48*pow(mu,3500.));
  gl_FragColor=vec4(color,1.);
}
`
const landFrag =
  skyFunctions +
  `
varying vec3 p;
varying vec3 nrm;
varying vec2 shade;
uniform vec3 pilot;
uniform sampler2D rockSurface;
vec4 rock(vec2 q){
  vec4 m=texture2D(grain,q*.0011);
  vec4 b=texture2D(grain,vec2(q.x*.0046,q.y*.0039)+.045*m.ra);
  vec4 f=texture2D(grain,q*.035+.035*b.ra);
  vec4 g=texture2D(grain,q*.89);
  return vec4(m.r*.47+b.r*.32+f.r*.21, b.a*.32+f.b*.4+g.b*.28, g.g*.5+f.g*.3+b.g*.2, m.a*.53+f.a*.26+b.a*.21);
}
void main(){
  vec3 rd=normalize(p-cameraPosition);
  float d=length(p-cameraPosition);
  vec3 N=normalize(nrm);
  vec3 geo=normalize(cross(dFdx(p),dFdy(p)));
  N=normalize(mix(N,geo,.21));
  vec3 w=pow(abs(N),vec3(3.)); w/=max(.001,dot(w,vec3(1.)));
  vec2 projection=vec2(p.x-.77*p.z,p.y+.263*p.z+.33*p.x);
  vec4 sm=rock(projection);
  if (w.y>.02) sm=mix(sm,rock(p.xz),w.y);
  float r=sm.r, e=sm.g, grainH=sm.b;
  float noiseR=(r-.5)*.68+(sm.a-.5)*.45+(e-.5)*.94+(grainH-.5)*.59;
  vec2 cliff=vec2((p.x*.86-p.z)*.00137+.14*p.y*.001,p.y*.00081+.00015*p.z);
  cliff+=.055*sm.ra;
  vec2 slopeUV=mix(cliff,p.xz*.0017,w.y);
  float strata=texture2D(rockSurface,cliff).r;
  float slabs=texture2D(rockSurface,vec2(cliff.x*2.51,cliff.y*3.4)).r;
  float grit=texture2D(rockSurface,slopeUV*9.).r;
  float scars=.46*(strata-.53)+.38*(slabs-.51)+.32*(grit-.54);
  float streaks=texture2D(grain,vec2((p.x+p.z)*.007+p.y*.00034,p.y*.0007)).r;
  
  float wet=smoothstep(.24,.78,streaks+.66*scars+.21*noiseR);
  vec3 stone=mix(vec3(.303,.315,.332),vec3(.59,.527,.46),smoothstep(.2,.91,sm.a+.26*r));
  stone+=noiseR*.35+.98*scars-.13*wet;
  float angle=N.y+.62*noiseR+scars*.92;
  float snow=smoothstep(1120.,1410.,p.y+230.*noiseR+100.*(sm.a-.4))*smoothstep(.31,.76,angle);
  float terrain=texture2D(grain,p.xz*.00093).a;
  float meadow=smoothstep(.46,.88,angle-.12*terrain-.28*smoothstep(670.,1060.,p.y)+.09);
  float tree=(1.-smoothstep(515.,795.,p.y))*smoothstep(.27,.58,terrain+noiseR*.37);
  float turf=(1.-smoothstep(100.,350.,length((p.xz-vec2(0.,-2310.))*vec2(.68,1.))));
  tree*=1.-turf;
  vec3 grass=mix(vec3(.265,.345,.177),vec3(.64,.591,.315),smoothstep(.05,.95,sm.a+.13*r));
  grass=mix(grass,vec3(.13,.219,.135),tree*.95);
  grass=mix(grass,vec3(.37,.512,.234),turf*.78);
  grass+=noiseR*.33+scars*.37;
  vec3 col=mix(stone,grass,meadow);
  col=mix(col,vec3(.915,.932,.944)+noiseR*.13,snow);
  float nl=dot(N,normalize(vec3(-.78,.49,-.38)));
  
  float windbreak=texture2D(grain,p.xz*.00032+vec2(.63,.03)*time*.00069).a;
  float cloudShadow=.61+.39*smoothstep(.18,.66,windbreak);
  float illum=shade.x*max(0.,nl+.24*(sm.g-.52)+.18*(grainH-.5)+.37*scars);
  vec3 skyLight=vec3(.445,.504,.586)+N.y*.096;
  col*=skyLight+illum*cloudShadow*vec3(1.31,1.06,.738);
  col*=shade.y*(.92+.09*shade.x);
  col+=vec3(.024,.032,.051)*(1.-illum);
  vec2 q=p.xz-pilot.xz-vec2(.56,.235);
  vec2 body=p.xz-pilot.xz;
  vec2 down=vec2(.90,.436);
  float along=dot(down,body);
  float across=dot(body,vec2(-down.y,down.x));
  float shadowShape=(1.-smoothstep(.24,.42,abs(across)))*smoothstep(-.18,.19,along)*(1.-smoothstep(2.62,3.12,along));
  shadowShape*=.43*shade.x*(1.-smoothstep(1.7,3.,abs(pilot.y-p.y)));
  float shadow=exp(-dot(q,q)*2.17)*(1.-smoothstep(.7,3.,abs(pilot.y-p.y)));
  vec2 boot=p.xz-pilot.xz;
  shadow+=.84*exp(-dot(boot,boot)*15.)*(1.-smoothstep(1.,1.25,abs(pilot.y-p.y)));
  col*=1.-.5*shadow;
  if (d<25.){
    vec4 chips=texture2D(grain,p.xz*.19);
    float mottled=chips.g+chips.b-.96;
    float part=1.-smoothstep(6.,25.,d);
    float nearStone=texture2D(rockSurface,p.xz*.085).r-.55;
    float nearGrain=texture2D(rockSurface,p.xz*.48).r-.55;
    float gravel=smoothstep(.33,.65,chips.a+nearStone*.44+noiseR*.32);
    vec3 soil=mix(vec3(.48,.444,.369),vec3(.335,.32,.25),gravel);
    soil+=.72*nearStone+.4*nearGrain+noiseR*.38+.086*mottled;
    soil*=skyLight+illum*vec3(1.35,1.062,.8);
    col=mix(col,soil,part*smoothstep(800.,920.,p.y));
    col+=part*(nearStone*.19+nearGrain*.18);
    col+=part*vec3(.051,.032,.028);
    col*=1.-part*.54*shadow;
  }
  col*=1.-shadowShape;
  col=mix(col,col*.62,1.-smoothstep(0.,4.,p.y));
  gl_FragColor=vec4(aerial(col,rd,d,p.y),1.);
}
`

const seaFrag =
  skyFunctions +
  fresnel +
  `
varying vec3 p;
uniform sampler2D bath;
vec2 floorAt(vec2 xz){return texture2D(bath,(xz+vec2(5120.,6656.))/10240.).rg;}
void main(){
 vec3 rd=normalize(p-cameraPosition);
 float d=length(cameraPosition-p);
 vec2 uv=p.xz*vec2(.001,.0023);
 vec4 a=texture2D(grain,uv+time*.00083);
 vec4 b=texture2D(grain,uv*4.3-time*.0016);
 vec4 c=texture2D(grain,uv*28.+time*.012);
 vec2 slope=(a.ra-.5)*.08+(b.ar-.5)*.116+(c.ra-.5)*.127;
 vec3 normal=normalize(vec3(slope.x,1.,slope.y));
 vec3 ref=reflect(rd,normal);
 float fr=reflection(max(0.,dot(-rd,normal)));
 vec2 depth=floorAt(p.xz);
 float occlusion=0.;
 float t=42.;
 for(int i=0;i<13;i++){
   float mountain=floorAt(p.xz+t*ref.xz).r*2400.-150.;
   occlusion=max(occlusion,smoothstep(-.12,.1,mountain/t-ref.y));
   t=t*1.51;
 }
 vec3 reflectionColor=mix(atmosphere(ref),vec3(.18,.292,.36),occlusion);
 float shoal=smoothstep(-46.,2.,depth.r*2400.-150.+11.*(a.a-.5));
 vec3 water=mix(vec3(.038,.288,.336),vec3(.172,.52,.49),shoal);
 water+=.055*(a.rrr-.5)+.036*(c.rrr-.5);
 vec3 col=mix(water,reflectionColor,.136+.88*fr);
 col+=.036*(b.r-.5)+.08*(c.a-.5);
 col*=.718+.282*depth.g;
 float glint=sunward(ref);
 col+=vec3(1.,.829,.575)*(1.-occlusion)*(pow(glint,350.)*.28+pow(glint,2450.)*1.4);
 gl_FragColor=vec4(aerial(col,rd,d,0.),1.);
}
`
export function addLandscape(scene, world) {
  const { nx, nz, h, xs, zs, height, shade, light, low } = world
  const grain = granite()
  const rockSurface = new T.TextureLoader().load('./granite.jpg')
  rockSurface.wrapS = rockSurface.wrapT = T.RepeatWrapping
  const uniforms = {
    rockSurface: { value: rockSurface },
    time: { value: 0 },
    grain: { value: grain },
    pilot: { value: new T.Vector3() },
    bath: { value: null },
  }
  const dome = new T.Mesh(
    new T.SphereGeometry(14900, 40, 22),
    new T.ShaderMaterial({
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
    uniforms,
    vertexShader: `
    varying vec3 p; varying vec3 nrm; attribute vec2 lighting; varying vec2 shade;
    void main(){
      p=position;nrm=normal;shade=lighting;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: landFrag,
  })
  // Tile culling with central differences shared at seams.
  const land = new T.Group()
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
      const lights = new Float32Array(width * depth * 2),
        idx = []
      let top = -Infinity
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
          if (i < x + width - 1 && j < z + depth - 1)
            idx.push(u, u + width, u + 1, u + 1, u + width, u + width + 1)
        }
      if (top < -0.1) continue
      geo.setAttribute('position', new T.BufferAttribute(pos, 3))
      geo.setAttribute('normal', new T.BufferAttribute(norms, 3))
      geo.setAttribute('lighting', new T.BufferAttribute(lights, 2))
      geo.setIndex(idx)
      const mesh = new T.Mesh(geo, mat)
      mesh.renderOrder = 1
      land.add(mesh)
    }
  const w = low ? 384 : 640,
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
    new T.PlaneGeometry(18000, 18000).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      uniforms,
      vertexShader:
        'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: seaFrag,
    }),
  )
  sea.renderOrder = 2
  scene.add(sea)
  return (camera, time, position) => {
    uniforms.time.value = time
    uniforms.pilot.value.copy(position)
    dome.position.copy(camera.position)
  }
}
