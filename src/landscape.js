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
// Match the direction used by terrain shadow baking and the pilot light.
const vec3 sun=normalize(vec3(-.78,.49,-.38));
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
  float sunray=pow(sunward(rd),6.);
  float amber=pow(max(0.,dot(rd,normalize(vec3(-.62,.18,-.89)))),8.);
  // Midpoint density preserves a clear, cool skyline above the valley haze.
  float altitude=.5*(max(0.,cameraPosition.y)+max(0.,y));
  float valley=exp(-altitude*.0013);
  float density=(.000113+.000104*valley)*(1.+.33*sunray);
  float volume=max(.0,d-17.)*density;
  float mid=1.-exp(-volume*1.32);
  vec3 air=mix(vec3(.387,.531,.673),haze,smoothstep(.06,2.3,volume));
  air+=sunray*vec3(.36,.21,.093)+amber*vec3(.31,.132,.041);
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
  color=mix(color,cloud,density*smoothstep(.014,.185,rd.y));
  // Scattered warm light in the lower haze layer above the mountain skyline.
  color+=vec3(.235,.117,.039)*pow(max(0.,dot(rd,normalize(vec3(-.62,.18,-.89)))),10.);
  float disk=smoothstep(.99991,.99998,mu)*(1.-density*.9);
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
uniform sampler2D silhouette;
uniform mat4 sunMatrix;
uniform float shadowStrength;
uniform sampler2D rockSurface;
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
  vec4 m=texture2D(grain,rockUV*.0011);
  vec4 b=texture2D(grain,rockUV*vec2(.0046,.0039)+.045*m.ra);
  vec4 f=texture2D(grain,rockUV*.035+.035*b.ra);
  vec4 g=texture2D(grain,rockUV*.89);
  float r=m.r*.47+b.r*.32+f.r*.21;
  float grainH=g.g*.5+f.g*.3+b.g*.2;
  float seams=b.a*.32+f.b*.4+g.b*.28;
  float veins=m.a*.53+f.a*.26+b.a*.21;
  float noiseR=(r-.5)*.68+(veins-.5)*.45+(seams-.5)*.94+(grainH-.5)*.59;
  // Irregular folds at two scales keep the cliff texture anchored during dives.
  vec3 strataUV=p*vec3(.00148,.00089,.00132)+.046*m.rar;
  float strata=outcrop(strataUV,w);
  float slabs=outcrop(strataUV*vec3(2.51,3.4,2.87)+vec3(.18,.37,.26)+.032*b.ara,w);
  float grit=texture2D(rockSurface,rockUV*.015+.028*b.ra).r;
  float scars=.52*(strata-.53)+.41*(slabs-.51)+.21*(grit-.54);
  float streaks=texture2D(grain,vec2((p.x+p.z)*.007+p.y*.00034,p.y*.0007)).r;
  float wet=smoothstep(.25,.77,streaks-.44*scars+.21*noiseR);
  vec3 stone=mix(vec3(.304,.319,.349),vec3(.578,.519,.449),smoothstep(.22,.92,veins+.26*r));
  stone+=noiseR*.31+.89*scars-vec3(.128,.11,.087)*wet;
  float angle=N.y+.62*noiseR+scars*.92;
  float snow=smoothstep(1120.,1410.,p.y+230.*noiseR+100.*(veins-.4))*smoothstep(.31,.76,angle);
  float terrain=texture2D(grain,p.xz*.00093).a;
  float meadow=smoothstep(.46,.88,angle-.12*terrain-.28*smoothstep(670.,1060.,p.y)+.09);
  float tree=(1.-smoothstep(515.,795.,p.y))*smoothstep(.27,.58,terrain+noiseR*.37);
  float turf=(1.-smoothstep(100.,350.,length((p.xz-vec2(0.,-2310.))*vec2(.68,1.))));
  tree*=1.-turf;
  vec3 grass=mix(vec3(.222,.327,.168),vec3(.569,.528,.265),smoothstep(.2,.95,veins+.13*r));
  grass=mix(grass,vec3(.13,.219,.135),tree*.95);
  grass=mix(grass,vec3(.37,.512,.234),turf*.78);
  float lichen=smoothstep(.36,.74,f.a+.43*(slabs-.54));
  grass+=noiseR*.29+scars*.23+vec3(.078,.059,.028)*(lichen-.46);
  // Raised moss and heather flecks soften the boundary between rock and turf.
  meadow=clamp(meadow+(lichen-.5)*meadow*(1.-meadow)*1.8,0.,1.);
  vec3 col=mix(stone,grass,meadow);
  col=mix(col,vec3(.915,.932,.944)+noiseR*.13,snow);
  float nl=dot(N,sun);
  
  float windbreak=texture2D(grain,p.xz*.00032+vec2(.63,.03)*time*.00069).a;
  float cloudShadow=.61+.39*smoothstep(.18,.66,windbreak);
  float illum=shade.x*max(0.,nl+.24*(seams-.52)+.18*(grainH-.5)+.37*scars);
  vec3 skyLight=vec3(.445,.504,.586)+N.y*.096;
  col*=skyLight+illum*cloudShadow*vec3(1.31,1.06,.738);
  col*=shade.y*(.92+.09*shade.x);
  col+=vec3(.024,.032,.051)*(1.-illum);
  vec2 boot=p.xz-pilot.xz;
  float shadow=exp(-dot(boot,boot)*10.)*(1.-smoothstep(.98,1.6,abs(pilot.y-p.y)));
  if (d<25.){
    vec4 chips=texture2D(grain,p.xz*.19);
    float mottled=chips.g+chips.b-.96;
    float part=1.-smoothstep(6.,25.,d);
    float nearStone=outcrop(p*.085,w)-.55;
    float nearGrain=texture2D(rockSurface,p.xz*.48).r-.55;
    float gravel=smoothstep(.33,.65,chips.a+nearStone*.44+noiseR*.32);
    vec3 soil=mix(vec3(.48,.444,.369),vec3(.335,.32,.25),gravel);
    soil+=.72*nearStone+.4*nearGrain+noiseR*.38+.086*mottled;
    soil*=skyLight+illum*vec3(1.35,1.062,.8);
    col=mix(col,soil,part*smoothstep(800.,920.,p.y)*smoothstep(.42,.87,N.y));
    col+=part*(nearStone*.19+nearGrain*.18);
    col+=part*vec3(.051,.032,.028);
  }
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
  gl_FragColor=vec4(aerial(col,rd,d,p.y),1.);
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
  vec4 b=texture2D(grain,uv*4.3-time*.0016);
  vec4 c=texture2D(grain,uv*28.+time*.012);
  vec4 cap=texture2D(grain,p.xz*vec2(.099,.205)+time*vec2(-.031,.067));
  vec2 slope=(a.ra-.5)*.046+(b.ar-.5)*.096+(c.ra-.5)*.164+(cap.ar-.5)*.114;
  vec3 normal=normalize(vec3(slope.x,1.,slope.y));
  vec3 ref=reflect(rd,normal);
  float fr=reflection(max(0.,dot(-rd,normal)));
  float light=floorAt(p.xz).g;
  // Trace the ridge profile in the existing height atlas. Store the first
  // visible reflection so distant faces are hazier than close trees.
  float occlusion=0.;
  vec3 reflected=vec3(0.);
  float t=42.;
  for(int i=0;i<13;i++){
    vec2 face=floorAt(p.xz+t*ref.xz);
    float mountain=face.r*2400.-150.;
    float hit=smoothstep(-.07,.07,mountain/t-ref.y);
    float contribution=max(0.,hit-occlusion);
    reflected+=contribution*(vec3(.114,.198,.226)+face.g*vec3(.088,.078,.061)+min(t*.000062,.22));
    occlusion=max(occlusion,hit);
    t=t*1.51;
  }
  vec3 reflectionColor=(1.-occlusion)*atmosphere(ref)+reflected;
  float shoal=1.-smoothstep(0.,42.,depth+9.*(a.a-.5));
  vec3 water=mix(vec3(.029,.254,.331),vec3(.172,.546,.492),shoal);
  water+=.051*(a.rrr-.5)+.036*(c.rrr-.5);
  vec3 col=mix(water,reflectionColor,.098+.89*fr);
  col+=.036*(b.r-.5)+.063*(c.a-.5);
  col*=.721+.279*light;
  float glint=sunward(ref);
  col+=vec3(1.,.829,.575)*(1.-occlusion)*(pow(glint,350.)*.28+pow(glint,2450.)*1.4);
  // A thin, broken wind-driven wash hugs the actual shore triangles.
  float edge=.44+.55*c.a+.14*sin(time*1.8+12.*b.a);
  float width=clamp(fwidth(depth),.09,2.8);
  float wash=(1.-smoothstep(edge-width,edge+width,depth))
      *smoothstep(.27,.79,cap.r*.53+c.a*.47)*.73;
  col=mix(col,vec3(.85,.938,.921)*(.77+.23*light),wash);
  gl_FragColor=vec4(aerial(col,rd,d,0.),1.);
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
  const { nx, nz, h, xs, zs, height, shade, light, low } = world
  const grain = granite()
  const rockSurface = new T.TextureLoader().load('./granite.jpg')
  rockSurface.wrapS = rockSurface.wrapT = T.RepeatWrapping
  const uniforms = {
    ...shadow.uniforms,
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
    waterMesh(world),
    new T.ShaderMaterial({
      uniforms,
      vertexShader:
        'varying vec3 p; varying float depth; void main(){depth=-position.y;p=vec3(position.x,0.,position.z);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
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
