import * as T from 'three'
import { MIRRORED } from './mirror.js'
import { release } from './thrift.js'
import { uniforms as air, glsl as airGLSL } from './air.js'

// The mountain stream: a ribbon that hugs its bed, foams where it steepens
// and hangs as a veil where the ground drops away. The pattern rides on
// travel time, not distance, so fast and slow water never shear apart.
export function planStream(points, world) {
  const p = [],
    skin = [],
    lie = [],
    index = [],
    falls = []
  // Finer and smoother than the plan, so the surface bends instead of folding.
  const path = []
  for (let i = 0; i < points.length - 1; i++) {
    const q = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]]
    for (const t of [0, 0.5])
      path.push([0, 1, 2].map((k) => (t ? (-q[0][k] + 9 * q[1][k] + 9 * q[2][k] - q[3][k]) / 16 : q[1][k])))
  }
  path.push(points.at(-1))
  const n = path.length
  let level = Infinity
  const bed = path.map(([x, z]) => (level = Math.min(level - 0.005, world.height(x, z) + 0.35)))
  const heights = bed.map((h, i) => {
    let s = 0,
      w = 0
    for (let k = -3; k <= 3; k++) {
      const j = Math.max(0, Math.min(n - 1, i + k)),
        f = 4 - Math.abs(k)
      s += bed[j] * f
      w += f
    }
    return Math.max(s / w, h - 0.12)
  })
  for (let i = 1; i < n; i++) heights[i] = Math.min(heights[i], heights[i - 1] - 0.004)
  const drops = path.map((_, i) => {
    const a = Math.max(0, i - 2),
      b = Math.min(n - 1, i + 2)
    return (heights[a] - heights[b]) / (Math.hypot(path[b][0] - path[a][0], path[b][1] - path[a][1]) || 1)
  })
  const across = [-1, -0.72, -0.36, 0, 0.36, 0.72, 1],
    row = across.length
  let open = null,
    time = 0
  for (let i = 0; i < n; i++) {
    const [x, z, half] = path[i],
      a = path[Math.max(0, i - 2)],
      b = path[Math.min(n - 1, i + 2)]
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      fx = (b[0] - a[0]) / L,
      fz = (b[1] - a[1]) / L,
      drop = drops[i]
    if (i) time += Math.hypot(x - path[i - 1][0], z - path[i - 1][1], heights[i] - heights[i - 1]) / (1.6 + 9 * Math.min(1.3, Math.sqrt(Math.max(0, drop))))
    if (drop > 1.5) {
      open ??= { x, z, top: heights[i], half }
      open.foot = [x, heights[i], z]
      open.to = heights[i]
    } else if (open) {
      if (open.top - open.to > 14) falls.push(open)
      open = null
    }
    // Where it leaves the rock it fans out and hangs clear of the wall.
    const hang = Math.min(1, Math.max(0, (drop - 0.9) / 1.4)),
      fallen = open ? open.top - heights[i] : 0,
      wide = half * (1 + hang * (0.7 + Math.min(1.5, fallen * 0.022))),
      out = hang * Math.min(3.2, 0.5 + 0.3 * Math.sqrt(Math.max(0, fallen)))
    const len = Math.hypot(1, drop)
    for (const u of across) {
      const vx = x - fz * u * wide + fx * out,
        vz = z + fx * u * wide + fz * out,
        ground = world.height(vx, vz)
      // Near the edges the water meets the bank; it never floats beside it.
      const rest = Math.abs(u) > 0.9 ? Math.min(ground - 0.25, heights[i] + 0.5) : Math.min(Math.max(heights[i], ground + 0.06), heights[i] + 0.5) + (u ? 0.05 : 0.1)
      p.push(vx, rest + (heights[i] - rest) * hang, vz)
      lie.push((fx * drop) / len, 1 / len, (fz * drop) / len)
      skin.push(u, time, Math.min(1.6, Math.max(0, drop)), wide)
    }
    if (i)
      for (let k = 0; k < row - 1; k++) {
        const c = i * row + k
        index.push(c - row, c, c - row + 1, c - row + 1, c, c + 1)
      }
  }
  return { p, skin, lie, index, falls }
}
// `tint` is the colour of deep water: the red country's is full of lime.
// `courses` is one path, or a list of them that share a mesh. `brook`: small,
// clear and quick, tumbling from stone to stone.
export function addStream(scene, world, courses, tint = [0.012, 0.044, 0.042], brook = false) {
  const plan = { p: [], skin: [], lie: [], index: [], falls: [] },
    g = new T.BufferGeometry()
  for (const points of courses[0]?.[0]?.length ? courses : [courses]) {
    const one = planStream(points, world),
      first = plan.p.length / 3
    for (const k of ['p', 'skin', 'lie', 'falls']) for (const v of one[k]) plan[k].push(v)
    for (const i of one.index) plan.index.push(i + first)
  }
  g.setAttribute('position', new T.Float32BufferAttribute(plan.p, 3))
  g.setAttribute('skin', new T.Float32BufferAttribute(plan.skin, 4))
  g.setAttribute('lie', new T.Float32BufferAttribute(plan.lie, 3))
  const material = new T.ShaderMaterial({
      uniforms: { ...air },
      defines: brook ? { BROOK: 1 } : {},
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      vertexShader:
        'attribute vec4 skin;attribute vec3 lie;varying vec4 S;varying vec3 P,N;void main(){S=skin;P=position;N=lie;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}',
      fragmentShader: `varying vec4 S;varying vec3 P,N;${airGLSL}
      void main(){
        float t=S.y-airTime,u=S.x*S.w,steep=min(S.z,1.),fall=smoothstep(.8,1.5,S.z);
        // Riffles: slow pools with a dark, clear skin, and white where it breaks.
        float a=texture2D(drift,vec2(u/4.3,t*.17)).a,b=texture2D(drift,vec2(u/1.7+.3,t*.43)).b,c=texture2D(drift,vec2(u/13.,t*.06)).g,k=texture2D(drift,vec2(u/.8,t*.9)).a;
        float rough=smoothstep(.05,.40,steep+(c-.5)*.45);
        float foam=smoothstep(.92-.50*rough,1.10-.34*rough,a*.55+b*.40+k*.30)*smoothstep(.02,.4,rough);
        #ifdef BROOK
        // It tumbles from stone to stone: dark glides, and froth in tatters where it breaks.
        float lace=texture2D(drift,vec2(u/2.3,t*1.5)).a*.45+texture2D(drift,vec2(u/.83+.2,t*3.7)).b*.32+texture2D(drift,vec2(u*2.1,t*7.3)).a*.27,sill=texture2D(drift,vec2(S.y/19.+u/31.,.37)).g;
        float quick=smoothstep(.02,.36,steep)*smoothstep(.30,.62,sill+.25*steep);
        // Down a slope it goes in steps: it plunges white over a sill, spreads in a dark pool and
        // slips over the next one. The sills lie where the ground falls by about a metre.
        float q0=texture2D(drift,P.xz/7.3).b,q1=texture2D(drift,P.xz/2.6+.4).a,stair=P.y/1.45+q0*3.4+(q1-.5)*1.2,step_=fract(stair),plunge=smoothstep(.28,.80,step_)*(1.-smoothstep(.93,1.,step_)),
          on=smoothstep(.05,.22,steep);
        float low=mix(.70-.23*quick,.86-.52*plunge-.10*smoothstep(.6,1.,steep),on);
        foam=smoothstep(low-.05,low+.34,lace+(texture2D(drift,P.xz/.37+P.y*.6).a-.5)*.16)*smoothstep(.01,.08,steep);
        #endif
        // Falling water: ropes that stretch, tear into clumps and drift apart.
        float rope=texture2D(drift,vec2(u*.42+.17,t*.10)).a,strand=texture2D(drift,vec2(u*1.35,t*.21+.4)).b,clump=texture2D(drift,vec2(u*.25+.6,t*.62)).g,spit=texture2D(drift,vec2(u*2.9,t*1.3)).a;
        float veil=rope*.42+strand*.34+clump*.34+spit*.16;
        foam=mix(foam,smoothstep(.42,.86,veil),fall);
        float ragged=abs(S.x)+(b-.5)*.55+(c-.5)*.5;
        float edge=mix(1.-smoothstep(.55,.90,ragged),(1.-smoothstep(.25,1.,abs(S.x)+(rope-.5)*.7+(clump-.5)*.5)),fall);
        vec3 v=normalize(cameraPosition-P),n=normalize(normalize(N)+vec3(a-.5,0.,b-.5)*mix(.45,.9,rough)+vec3(k-.5,0.,a-.5)*.25);
        vec3 site=siteLight(P.xz);float sunny=site.x*cloudShade(P);
        float F=.02+.98*pow(1.-max(dot(n,v),0.),5.);
        vec3 light=sunColor*sunny*(.30+.45*max(dot(n,sunDir),0.)+.30*fall)+skyColor*(.40+.55*site.y);
        // Small standing waves cross the current and break up the sky in it.
        float w0=texture2D(drift,P.xz/2.1-normalize(N.xz+1e-4)*airTime*.10).b-.5,w1=texture2D(drift,P.zx/.9+normalize(N.zx+1e-4)*airTime*.16).a-.5;
        vec3 m=normalize(n+vec3(w0,0.,w1)*(1.-fall)*.9),r=reflect(-v,m);r.y=abs(r.y);
        F=.02+.98*pow(1.-max(dot(m,v),0.),5.);
        vec3 body=vec3(${tint.map((v) => v.toFixed(3)).join(',')})*light,white=vec3(.70,.75,.77)*light*mix(.34+.30*a,.42+.42*veil,fall);
        // Banks and trees shade a low reflection; only the steep part sees blue.
        vec3 mirror=mix(vec3(.030,.052,.034)*light,mix(horizonColor(r)*.55,skyColor*vec3(.55,.80,1.05),smoothstep(.1,.6,r.y)),smoothstep(.10,.42,r.y+(w0+w1)*.45));
        vec3 col=mix(body+mirror*min(F,.55)*mix(.45,1.,site.y),white,foam);
        col+=sunColor*sunny*pow(max(dot(m,normalize(v+sunDir)),0.),160.)*1.6*(1.-foam)*(1.-fall);
        // Clear and shallow at the sides, deeper down the middle.
        float clear=mix(.38,.80,1.-smoothstep(.2,.85,abs(S.x)));
        #ifdef BROOK
        // Stones on its bed show through, and the banks darken what it mirrors.
        float bed_=texture2D(drift,P.xz/1.3).a*.6+texture2D(drift,P.xz/3.9).b*.5,spark=texture2D(drift,vec2(u*3.7+.6,t*11.)).a,streak=texture2D(drift,vec2(u/1.35+.1,t*.37)).a*.6+texture2D(drift,vec2(u/3.9+.5,t*.9)).b*.4;
        // In white water there are ropes and shadows between them.
        white*=(.30+1.35*smoothstep(.28,.72,streak))*(.7+.6*spark);foam*=mix(1.,.55+.55*smoothstep(.35,.6,streak),smoothstep(.3,.8,steep));
        // From far off the threads run together: a pale ribbon where it falls, a dark one where it does not.
        float far_=smoothstep(70.,320.,distance(P,cameraPosition));foam=mix(foam,(.16+.42*smoothstep(.10,.6,steep))*(.75+.5*streak),far_*(1.-fall));
        col=mix(body*(.5+1.2*bed_)+mirror*min(F,.42)*.55*mix(.4,1.,site.y),white,foam);clear=mix(.30,.62,1.-smoothstep(.1,.8,abs(S.x)))*mix(1.,.75,bed_);
        col+=sunColor*sunny*pow(max(dot(m,normalize(v+sunDir)),0.),160.)*1.6*(1.-foam)*(1.-fall);
        #endif
        float al=edge*mix(mix(clear,.94,foam),.06+.88*foam,fall);
        gl_FragColor=vec4(haze(col,P,cameraPosition),al);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  // In stretches, so that only what he can see is drawn.
  const LONG = 180 * 36,
    parts = []
  for (let from = 0; from < plan.index.length; from += LONG) {
    const own = plan.index.slice(from, from + LONG),
      part = new T.BufferGeometry(),
      ball = new T.Box3(),
      v = new T.Vector3()
    for (const k in g.attributes) part.setAttribute(k, g.attributes[k])
    part.setIndex(own)
    for (let i = 0; i < own.length; i += 3) ball.expandByPoint(v.fromArray(plan.p, own[i] * 3))
    part.boundingSphere = ball.getBoundingSphere(new T.Sphere())
    part.boundingSphere.radius += 6
    const water = new T.Mesh(release(part), material)
    water.name = 'Stream'
    water.renderOrder = 4
    water.matrixAutoUpdate = false
    water.layers.enable(MIRRORED)
    scene.add(water)
    parts.push(water)
  }
  // A brook is a hair's breadth from far away, and the land is painted dark there.
  const reach = brook ? 2600 : 6500
  plan.update = (camera) => {
    for (const m of parts) m.visible = m.geometry.boundingSphere.distanceToPoint(camera.position) < reach
  }
  addSpray(scene, plan.falls)
  return plan
}
// Spray drifting off the foot of each fall.
export function addSpray(scene, falls, tall = 110) {
  const puffs = []
  for (const f of falls)
    for (let i = 0; i < 20; i++) puffs.push(f.foot[0], f.foot[1], f.foot[2], Math.min(30, 5 + (f.top - f.to) * 0.24 + (tall < 110 ? f.half * 0.7 : 0)), i / 20, i * 2.4, f.half * 2, 0.1 + 0.32 * Math.min(1, (f.top - f.to) / tall) * Math.min(1, f.half / 3))
  if (puffs.length) {
    const q = new T.InstancedBufferGeometry(),
      plane = new T.PlaneGeometry(2, 2)
    q.index = plane.index
    q.setAttribute('position', plane.attributes.position)
    const data = new T.InstancedInterleavedBuffer(new Float32Array(puffs), 8)
    q.setAttribute('foot', new T.InterleavedBufferAttribute(data, 4, 0))
    q.setAttribute('seed', new T.InterleavedBufferAttribute(data, 4, 4))
    q.instanceCount = puffs.length / 8
    const spray = new T.Mesh(
      q,
      new T.ShaderMaterial({
        uniforms: { ...air },
        transparent: true,
        depthWrite: false,
        vertexShader: `attribute vec4 foot,seed;uniform float airTime;varying vec2 st;varying float a,thick;varying vec3 P,Q;
        void main(){thick=seed.w;float t=fract(airTime*.11+seed.x);st=position.xy;a=smoothstep(0.,.18,t)*(1.-t)*(1.-t);
          vec3 c=foot.xyz+vec3(cos(seed.y)*seed.z*.8+t*foot.w*.5,foot.w*(.15+.75*t),sin(seed.y)*seed.z*.8+t*foot.w*.7);
          float r=foot.w*(.35+.75*t);vec4 v=viewMatrix*vec4(c,1.);v.xy+=position.xy*r;P=c;Q=c+(vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0])*position.x+vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1])*position.y)*r;gl_Position=projectionMatrix*v;}`,
        fragmentShader: `varying vec2 st;varying float a,thick;varying vec3 P,Q;${airGLSL}
        void main(){float r=length(st);float n=texture2D(drift,st*.21+a*.3).g;float k=(1.-smoothstep(.15,1.,r))*smoothstep(.2,.8,n+.25*(1.-r));
          vec3 s=siteLight(P.xz);vec3 c=vec3(.75,.79,.82)*(sunColor*.34*s.x*cloudShade(P)+skyColor*.7);
          // Sun in the spray: the bow stands 42 degrees round the shadow of whoever looks.
          vec3 way=normalize(Q-cameraPosition);float bow=degrees(acos(clamp(dot(way,-sunDir),-1.,1.))),h=(42.6-bow)/2.7;
          vec3 hue=vec3(smoothstep(-.05,.12,h)*(1.-smoothstep(.28,.52,h))+.45*smoothstep(.80,.92,h)*(1.-smoothstep(.95,1.12,h)),smoothstep(.16,.38,h)*(1.-smoothstep(.55,.78,h)),smoothstep(.48,.70,h)*(1.-smoothstep(.95,1.15,h)));
          float wet=a*k*thick,glow=(.55+.45*s.x)*cloudShade(P);
          c=mix(c,c*.55,min(1.,dot(hue,vec3(1.)))*glow);c+=sunColor*glow*hue*.62;c+=sunColor*glow*.05*smoothstep(0.,1.,h);
          gl_FragColor=vec4(haze(c,P,cameraPosition),min(.75,wet*(1.+3.2*dot(hue,vec3(.34))*glow)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      }),
    )
    spray.frustumCulled = false
    spray.renderOrder = 7
    scene.add(spray)
  }
}
// How loud the water is at a point: the roar of falls and the rush of the
// streams, 0 to 1 each. Looked up by 80 m squares.
export function waterside(plans) {
  const G = 80,
    squares = new Map(),
    put = (x, z, reach, item) => {
      for (let i = Math.floor((x - reach) / G); i <= Math.floor((x + reach) / G); i++)
        for (let j = Math.floor((z - reach) / G); j <= Math.floor((z + reach) / G); j++) {
          const k = i * 4096 + j
          if (!squares.has(k)) squares.set(k, [])
          squares.get(k).push(item)
        }
    }
  for (const { p, skin, falls, row = 7 } of plans) {
    // Midstream, every third row.
    for (let i = (row - 1) / 2; i < p.length / 3; i += 3 * row) put(p[i * 3], p[i * 3 + 2], 45, [p[i * 3], p[i * 3 + 1], p[i * 3 + 1], p[i * 3 + 2], 0.35 + 0.12 * Math.min(5, skin[i * 4 + 3]), 11, 1])
    for (const f of falls) put(f.x, f.z, 160, [f.x, f.to, f.top, f.z, Math.min(1, (0.35 + (f.top - f.to) / 110) * (0.6 + f.half / 9)), 46, 0])
  }
  return (x, y, z) => {
    let roar = 0,
      brook = 0
    for (const [a, low, high, b, loud, fade, small] of squares.get(Math.floor(x / G) * 4096 + Math.floor(z / G)) ?? []) {
      const v = loud * Math.exp(-Math.hypot(x - a, Math.max(low - y, y - high, 0), z - b) / fade)
      if (small) brook = Math.max(brook, v)
      else roar = Math.hypot(roar, v)
    }
    return { roar: Math.min(1, roar), brook: Math.min(1, brook) }
  }
}
