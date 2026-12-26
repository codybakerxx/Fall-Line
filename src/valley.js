import * as T from 'three'
import { glsl as airGLSL, uniforms as air } from './air.js'
import { BOARDS, PAINT, PLAIN, STEEL, Builder, hex } from './build.js'
import { meshOf } from './skins.js'
import { release } from './thrift.js'
import { rng } from './world.js'

// The wide valley south of the trailhead, past the end of the detailed map.
// Nobody gets closer to it than a few hundred metres, but everybody who starts
// from the high peaks looks straight at it: hay fields with hedges between
// them, cottonwoods along the river, a gravel road and three ranches.
const { floor, sin, cos, PI, min, abs } = Math

// The middle of the river, read off the far picture.
const RIVER = [[294, 8386], [360, 8600], [440, 8850], [562, 9232], [575, 9482], [623, 9732], [680, 9982], [860, 10250], [988, 10482], [1076, 10732], [1251, 10982], [1330, 11232], [1384, 11732], [1487, 11982], [1560, 12232], [1775, 12482], [1875, 12732], [1912, 13232], [2088, 13482], [2200, 13982], [2220, 14982], [2312, 15732], [2474, 16232], [2725, 16982]]
export function riverAt(z) {
  let i = 0
  while (i < RIVER.length - 2 && z > RIVER[i + 1][1]) i++
  const [a, b] = [RIVER[i], RIVER[i + 1]],
    k = min(1, Math.max(0, (z - a[1]) / (b[1] - a[1])))
  return a[0] + (b[0] - a[0]) * k
}
// Fields of 240 by 340 metres, row beside row, and none of them quite straight.
// The same sums on the graphics card and here, so that the hedges stand where
// the picture has them.
const W = 240,
  H = 340
function fieldAt(x, z) {
  let u = 0.974 * x + 0.225 * z,
    v = -0.225 * x + 0.974 * z
  u += 26 * sin(v / 610) + 11 * sin(v / 230 + 1)
  const row = floor(v / H)
  u += 137 * ((row * 0.3819) % 1)
  const col = floor(u / W),
    a = (u / W - col - 0.5) * W,
    b = (v / H - row - 0.5) * H
  return { col, row, a, b, edge: min(W / 2 - abs(a), H / 2 - abs(b)), side: W / 2 - abs(a) < H / 2 - abs(b) }
}
const REEL = Array.from({ length: 36 }, (_, i) => riverAt(8386 + 250 * i).toFixed(1))
export const valleyGLSL = /* glsl */ `
const float REEL[36]=float[36](${REEL});
// Metres to the side of the middle of the river.
float beside(vec2 p){float k=clamp((p.y-8386.)/250.,0.,34.99);int i=int(k);
  return p.x-mix(REEL[i],REEL[i+1],fract(k))-min(1.,(p.y-8386.)/420.)*(17.*sin(p.y/97.)+8.*sin(p.y/41.+1.));}
vec2 fieldAt(vec2 p,out vec2 id,out float edge){
  vec2 q=vec2(.974*p.x+.225*p.y,-.225*p.x+.974*p.y);q.x+=26.*sin(q.y/610.)+11.*sin(q.y/230.+1.);
  id.y=floor(q.y/${H}.);q.x+=137.*fract(id.y*.3819);id.x=floor(q.x/${W}.);
  vec2 l=(fract(q/vec2(${W}.,${H}.))-.5)*vec2(${W}.,${H}.);edge=min(${W / 2}.-abs(l.x),${H / 2}.-abs(l.y));return l;}
// Crowns seen from the air, each lit from its own side. x: how light, y: how much of it is tree.
vec2 crowns(vec2 p,float size,float px){
  vec2 c=p/size,i=floor(c);vec3 r=fract(sin(vec3(dot(i,vec2(127.1,311.7)),dot(i,vec2(269.5,183.3)),dot(i,vec2(419.2,371.9))))*43758.5453);
  vec2 d=fract(c)-.5-(r.xy-.5)*.34;float rad=.30+.20*r.z,k=length(d)/rad,e=.12+px/size/rad;
  float far_=smoothstep(.30,.75,px/size);
  k+=step(r.y*.6+r.z*.4,.30)*3.*(1.-far_);
  return vec2(mix(.62+.5*dot(d/rad,normalize(sunDir.xz))*(1.-.4*k)+.24*(r.x-.5),.58,far_),mix(1.-smoothstep(1.-e,1.+e,k),.60,far_));}
void valley(vec2 p,float px,float slope,inout vec3 base,inout vec3 n){
  // The far picture has a river as wide as a lake. This one is as wide as the
  // stream that runs into it, in a bed of gravel with loops and dead arms.
  float side=beside(p),wash=1.-smoothstep(95.,150.,abs(side));
  base=mix(base,vec3(.150,.195,.062),wash);
  // Not the foot of the hills.
  float grass=smoothstep(.80,.55,base.b/max(base.r,.01))*smoothstep(.22,.12,slope)*smoothstep(8380.,8470.,p.y);
  if(grass<.01)return;
  vec2 id;float edge;vec2 l=fieldAt(p,id,edge);
  float h=fract(sin(dot(id,vec2(127.1,311.7)))*43758.5453),h2=fract(h*91.73),big=texture2D(drift,p/2300.).a,mid=texture2D(drift,p/610.).g,small=texture2D(drift,p/97.).b;
  vec3 was=base;
  float tilled=step(.36,h)*step(62.,abs(side)),row_=sin(l.x*6.2832/(h2>.5?9.:15.))*(1.-smoothstep(.12,.40,px/(h2>.5?9.:15.)));
  vec3 crop=h<.56?vec3(.135,.215,.040):h<.74?vec3(.345,.290,.115):h<.88?vec3(.205,.265,.070):h<.95?vec3(.150,.110,.068):vec3(.165,.170,.235);
  crop*=.86+.30*h2+.16*(mid-.5)+.10*(small-.5);
  crop*=1.+(h<.56?.05:h<.88?.10:.14)*row_;
  // Sagebrush, damp hollows and old channels, where nobody mows.
  vec3 wild=mix(mix(vec3(.165,.185,.075),vec3(.255,.225,.115),smoothstep(.40,.62,big)),vec3(.095,.150,.045),smoothstep(.56,.68,mid));
  vec2 sage=crowns(p,5.5,px);wild=mix(wild,vec3(.120,.135,.085),sage.y*.42*(1.-smoothstep(.5,.62,mid)));
  wild*=.85+.30*small;
  base=mix(wild,crop,tilled*smoothstep(4.,4.+3.*px+2.,edge));
  // Hedges of willow with gaps in them, groves in the wild parts, trees by the water.
  float gap=smoothstep(.44,.52,texture2D(drift,p/170.).r),hedge=smoothstep(11.,6.,edge+4.*(small-.5))*gap;
  float grove=smoothstep(.60,.68,texture2D(drift,p/1370.+.31).b*.7+mid*.3+.12*(1.-tilled)-.06);
  grove=max(grove,smoothstep(78.,48.,abs(side))*smoothstep(.40,.50,texture2D(drift,p/230.).a));
  // Shade lies beside them, away from the sun.
  float mask=clamp(max(hedge,grove*(1.-.8*tilled)),0.,1.);
  vec2 t=crowns(p,11.5,px),sh=crowns(p+normalize(sunDir.xz)*min(9.,6./max(sunDir.y,.25)),11.5,px);
  base*=1.-.55*mask*sh.y;
  base=mix(base,mix(vec3(.026,.046,.014),vec3(.120,.175,.045),t.x),mask*t.y);
  // A gravel road along every third row of fields.
  float road=smoothstep(3.4+px*.7,2.4-px*.2,abs(${W / 2}.-abs(l.x)-9.))*step(mod(id.x+(l.x>0.?1.:0.),4.),.5);
  base=mix(base,vec3(.42,.385,.33),road*(1.-hedge)*.85*min(1.,5./max(px,1.)));
  float bar=30.+26.*(texture2D(drift,vec2(p.y/530.,.3)).r-.5)+10.*(small-.5),aa=2.+px;
  base=mix(base,mix(vec3(.33,.32,.29),vec3(.45,.43,.38),small)*(.9+.2*mid),smoothstep(bar+aa,bar-aa,abs(side))*min(1.,40./(px*6.+1.)));
  float arm=side-24.*sin(p.y/150.),water=max(smoothstep(8.+aa,8.-aa,abs(side)),smoothstep(3.4+aa,3.4-aa,abs(arm))*smoothstep(.42,.52,mid+.1));
  base=mix(base,mix(vec3(.060,.125,.130),vec3(.30,.36,.37),smoothstep(.62,.80,texture2D(drift,vec2(side/19.,p.y/70.-airTime*.02)).g)),water);
  n=normalize(n+vec3(mid-.5,0.,big-.5)*.10*(1.-water));
  base=mix(was,base,grass*(1.-smoothstep(9000.,15000.,px*620.)));
}
`

// A round tree of a few faces, narrower at its foot, that shows its light side
// and its dark side.
function tree() {
  const across = 7,
    up = [[0, 0.1], [0.62, 0.22], [1, 0.45], [0.86, 0.72], [0.42, 0.93], [0, 1]],
    at = [],
    index = [],
    r = rng(17)
  for (const [w, y] of up)
    for (let i = 0; i < across; i++) {
      const a = ((i + (y > 0.4 ? 0.5 : 0)) / across) * 2 * PI,
        k = w * (0.84 + 0.32 * r())
      at.push(sin(a) * k, y + 0.05 * (r() - 0.5), cos(a) * k)
    }
  for (let j = 0; j < up.length - 1; j++)
    for (let i = 0; i < across; i++) {
      const a = j * across + i,
        b = j * across + ((i + 1) % across)
      index.push(a, b, a + across, b, b + across, a + across)
    }
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3))
  g.setIndex(index)
  return g
}
function plant(world, low) {
  const r = rng(4417),
    out = [],
    level = (x, z) => {
      const h = world.height(x, z)
      return h > 5 && h < 1540 && abs(world.height(x + 30, z) - h) < 3 && abs(world.height(x, z + 30) - h) < 3 ? h : null
    },
    add = (x, z, size) => {
      const y = level(x, z)
      if (y !== null) out.push([x, y - 0.4, z, size])
    }
  // Both banks of the river, thick and thin by turns.
  for (let z = 8500; z < 15500; z += low ? 11 : 6) {
    const x = riverAt(z),
      thick = 0.5 + 0.5 * sin(z / 210 + sin(z / 77))
    for (const s of [-1, 1]) if (r() < 0.25 + 0.7 * thick) add(x + s * (38 + 24 * r() + 70 * r() * r() * thick) + 24 * (r() - 0.5), z + 9 * (r() - 0.5), 13 + 13 * r())
  }
  // Along the hedges, tall ones among the willows.
  for (let k = 0, n = low ? 26000 : 60000; k < n; k++) {
    const z = 8500 + 5200 * r() * r(),
      x = riverAt(z) - 1500 + 3600 * r(),
      f = fieldAt(x, z)
    if (f.edge < 5 && sin(x / 83) + sin(z / 97 + 2) > 0.1) add(x, z, 7 + 9 * r())
    // And a few alone in the middle of a pasture, for the shade.
    else if (r() < 0.004) add(x, z, 12 + 9 * r())
  }
  return out
}
// A house, a red barn with its silo, and what stands round them.
function ranch(k, x, y, z, yaw, seed) {
  const r = rng(seed),
    red = [0.33, 0.045, 0.032],
    tin = [0.42, 0.43, 0.44],
    white = [0.72, 0.71, 0.68],
    house = (u, v, w, h, d, rise, wall, roof, turn = 0) => {
      k.frame(x + cos(yaw) * u + sin(yaw) * v, y, z - sin(yaw) * u + cos(yaw) * v, yaw + turn)
      k.box(0, -2, 0, w, h + 2, d, wall, BOARDS, 2)
      const hw = w / 2 + 0.6,
        hd = d / 2 + 0.7
      for (const s of [-1, 1]) {
        const f = [[s * hw, h - 0.3, s * hd], [s * hw, h - 0.3, -s * hd], [0, h + rise, -s * hd], [0, h + rise, s * hd]]
        k.face(f, roof, STEEL, 2)
        k.face([[(-s * w) / 2, h, (s * d) / 2], [(s * w) / 2, h, (s * d) / 2], [0, h + rise - 0.2, (s * d) / 2]], wall, BOARDS, 2)
      }
    }
  house(0, 0, 13, 6, 24, 6.5, red, tin)
  house(-15, 5, 7, 3.4, 18, 2.4, red.map((c) => c * 0.8), tin)
  house(38, 20, 9, 4.6, 12, 3.6, white, hex(0x3a4247), 1.2)
  house(20, -26, 10, 4, 22, 2.6, [0.36, 0.34, 0.3], hex(0x7a3b28), PI / 2)
  k.frame(x, y, z, yaw)
  k.lathe(11, 0, 9, [[2.7, -1], [2.7, 13], [2.2, 14.2], [0, 15]], tin, PAINT, 12)
  for (let i = 0; i < 9; i++) k.box(-6 + 4 * (i % 5) + r(), -0.5, 40 + 5 * floor(i / 5), 1.5, 1.9, 1.3, hex(0xb8974e), PLAIN)
  // A white rail round the horses.
  for (const [a, b, c, d] of [[-32, 24, -32, 78], [-32, 78, 30, 78], [30, 78, 30, 34]]) for (const h of [0.6, 1.15]) k.tube([a, h, b], [c, h, d], 0.07, 0.07, white, PAINT, 4)
}
export function addValley(scene, world, { skins }) {
  const low = world.low,
    list = plant(world, low),
    g = tree(),
    spot = new Float32Array(list.length * 4),
    box = new T.Box3()
  list.forEach((p, i) => {
    spot.set(p, i * 4)
    box.expandByPoint(new T.Vector3(...p))
  })
  g.setAttribute('spot', new T.InstancedBufferAttribute(spot, 4))
  g.instanceCount = list.length
  g.boundingSphere = box.getBoundingSphere(new T.Sphere())
  const trees = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: { ...air },
      vertexShader: `attribute vec4 spot;varying vec3 P,O;varying float kind;
        void main(){
          float r=fract(spot.x*.137+spot.z*.071),a=r*6.283,s=sin(a),c=cos(a);kind=r;
          // No two alike: bulges here and there, some slim and some broad.
          vec3 q=position;q.xz*=1.+.30*sin(q.y*9.+r*40.)*sin(atan(q.x,q.z)*2.+r*17.);q.x+=.22*sin(q.y*5.+r*23.);O=vec3(c*q.x+s*q.z,q.y,-s*q.x+c*q.z);
          P=spot.xyz+vec3(O.x*(.30+.16*r),O.y,O.z*(.30+.16*r))*spot.w;
          gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
        }`,
      fragmentShader: `varying vec3 P,O;varying float kind;${airGLSL}
        void main(){
          float d=distance(P,cameraPosition),leaf=texture2D(drift,vec2(P.x+P.z,P.y*1.3)/9.).a,clump=texture2D(drift,vec2(P.x-P.z,P.y)/23.).g;
          vec3 n=normalize(vec3(O.x,(O.y-.42)*1.5,O.z)+1.4*(vec3(clump,leaf,texture2D(drift,P.zy/19.).b)-.5));
          // Twigs instead of an edge like a ball.
          vec3 out_=normalize(vec3(O.x,(O.y-.5)*.9,O.z));if(abs(dot(out_,normalize(cameraPosition-P)))<.85*(leaf*.6+clump*.4)-.12&&d<2600.)discard;
          vec3 c=mix(vec3(.050,.085,.022),vec3(.125,.165,.040),fract(kind*7.7))*(.72+.7*leaf);
          float sun=siteLight(P.xz).x*cloudShade(P),l=max(dot(n,sunDir)*.8+.2,0.),low_=smoothstep(.05,.5,O.y);
          vec3 o=c*(sunColor*sun*l*(.35+.75*low_)+mix(bounce,skyColor*1.2,.5+.5*n.y)*(.45+.75*low_));
          if(late.y>.02)o+=c*lampLight(P,n);
          gl_FragColor=vec4(haze(o,P,cameraPosition),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  trees.matrixAutoUpdate = false
  scene.add(trees)
  const parts = [trees]
  const k = new Builder()
  for (const [z, off, yaw] of [[8990, -330, 0.4], [9560, 420, -0.5], [10450, -520, 0.2]]) {
    const x = riverAt(z) + off
    ranch(k, x, world.height(x, z), z, yaw, z)
  }
  const homes = new T.Mesh(release(meshOf(k)), skins.still)
  homes.matrixAutoUpdate = false
  scene.add(homes)
  parts.push(homes)
  return {
    trees: list,
    update(camera) {
      const seen = camera.position.z > 1500
      for (const p of parts) p.visible = seen
    },
  }
}
