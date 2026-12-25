import * as T from 'three'
import { MIRRORED } from './mirror.js'
import { release } from './thrift.js'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { addSpray } from './stream.js'

// The rivers of the Fourteeners: full from bank to bank, in steps. A pool, a
// lip, a fall into the next pool, white water below it that dies away.
// tools/mountain/highland.py cuts the bed and says how high the water stands:
// each point is [x, z, half width, level].
const ACROSS = [-1, -0.82, -0.56, -0.28, 0, 0.28, 0.56, 0.82, 1]
export function planRiver(points, world) {
  const p = [],
    skin = [],
    lie = [],
    index = [],
    falls = [],
    n = points.length,
    at = (i) => points[Math.max(0, Math.min(n - 1, i))]
  const row = ACROSS.length,
    high = new Float32Array(n * row),
    spot = new Float32Array(n * row * 2)
  // The bed says where the water lies: it runs on in crooked steps. It never climbs on its
  // way down.
  for (let i = 0; i < n; i++) {
    const [x, z, half, y] = points[i],
      a = at(i - 1),
      b = at(i + 1),
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      fx = (b[0] - a[0]) / L,
      fz = (b[1] - a[1]) / L,
      most = at(i - 2)[3] + 0.05,
      least = at(i + 2)[3] - 0.05
    for (let k = 0; k < row; k++) {
      const c = i * row + k,
        u = ACROSS[k] * half
      spot[c * 2] = x - fz * u
      spot[c * 2 + 1] = z + fx * u
      const at_ = k === 0 || k === row - 1 ? 0.82 * u : u,
        bed = world.height(x - fz * at_, z + fx * at_) + 0.42 + 0.09 * half,
        h = Math.min(most, Math.max(least, bed, y - 3))
      high[c] = i ? Math.min(h, high[c - row]) : h
    }
  }
  const boils = new Float32Array(row)
  let time = 0,
    open = null
  for (let i = 0; i < n; i++) {
    const [x, z, half, y] = points[i],
      a = at(i - 1),
      b = at(i + 1),
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      fx = (b[0] - a[0]) / L,
      fz = (b[1] - a[1]) / L,
      step = Math.hypot(x - a[0], z - a[1]) || 1,
      on = Math.hypot(b[0] - x, b[1] - z) || 1,
      fall = Math.max(0, (a[3] - y) / step)
    if (i) time += Math.hypot(step, a[3] - y) / (1.5 + 8.5 * Math.min(1.25, Math.sqrt(fall)))
    if (fall > 0.8) {
      open ??= { x: a[0], z: a[1], top: a[3], half }
      open.foot = [x, y, z]
      open.to = y
    } else if (open) {
      if (open.top - open.to > 4) falls.push(open)
      open = null
    }
    for (let k = 0; k < row; k++) {
      const c = i * row + k,
        h = high[c],
        above = i ? Math.max(0, (high[c - row] - h) / step) : 0,
        below = i < n - 1 ? Math.max(0, (h - high[c + row]) / on) : 0,
        // Down to here, and on from here: a lip and the foot of a fall are sharp.
        drop = Math.max(above, below),
        len = Math.hypot(1, drop),
        hang = Math.min(1, Math.max(0, (above - 1.1) / 1.2)),
        edge = k === 0 || k === row - 1
      // White water below a fall, less and less of it.
      boils[k] = Math.max(boils[k] * Math.exp(-step / (8 + 1.3 * half)), Math.min(1, above * 1.3))
      // It runs in under the bank, and shows no edge.
      p.push(spot[c * 2] + fx * 0.5 * hang, edge ? Math.min(h - 0.1, Math.max(world.height(spot[c * 2], spot[c * 2 + 1]) - 0.3, h - 1.2)) : h + 0.2 * hang, spot[c * 2 + 1] + fz * 0.5 * hang)
      lie.push((fx * drop) / len, 1 / len, (fz * drop) / len, boils[k])
      skin.push(ACROSS[k], time, Math.min(3, drop), half)
    }
    if (i)
      for (let k = 0; k < row - 1; k++) {
        const c = i * row + k,
          d = c - row
        index.push(d, c, d + 1, d + 1, c, c + 1)
      }
  }
  if (open && open.top - open.to > 4) falls.push(open)
  return { p, skin, lie, index, falls }
}

const vertexShader = `attribute vec4 skin,lie;varying vec4 S,D;varying vec3 P;uniform sampler2D drift;uniform float airTime;
  void main(){S=skin;D=lie;P=position;
    // It heaves where it is quick.
    float wild=min(1.,skin.z*2.5+lie.w)*(1.-abs(skin.x));P.y+=wild*(texture2D(drift,vec2(skin.x*skin.w/9.,(skin.y-airTime)*.21)).b-.42)*min(1.1,.16*skin.w);
    gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`
const fragmentShader = `varying vec4 S,D;varying vec3 P;${airGLSL}
  // Crests: thin bright lines where a slow noise crosses its middle.
  float crest(float v){return 1.-smoothstep(.0,.075,abs(v-.5));}
  void main(){
    float t=S.y-airTime,u=S.x*S.w,steep=min(S.z,1.),fall=smoothstep(.85,1.5,S.z),dist=distance(P,cameraPosition),boil=D.w;
    float wild=clamp(max(smoothstep(.02,.20,steep),boil),0.,1.);
    float a=texture2D(drift,vec2(u/6.3,t*.23)).a,b=texture2D(drift,vec2(u/2.4+.3,t*.61)).b,c=texture2D(drift,vec2(u/15.+.6,t*.08)).g,k=texture2D(drift,vec2(u/.95,t*1.5)).a;
    // Waves stand across the current and break backwards. These stay where the rocks below them are.
    vec2 way=normalize(D.xz+vec2(1e-4,0.)),side=vec2(-way.y,way.x),q=vec2(dot(P.xz,side)/5.2,dot(P.xz,way)/2.5);
    float w0=texture2D(drift,q*.31+vec2(0.,airTime*.012)).b,w1=texture2D(drift,q*.83+vec2(.4,-airTime*.030)).a,line=max(crest(w0),.75*crest(w1))*wild;
    // Lumps of foam ride on the current. Two copies take turns, so none is ever drawn out into a streak.
    float quick=1.5+8.5*min(1.12,sqrt(max(S.z,0.))),f0=fract(airTime*.55+c*.35),f1=fract(f0+.5),mixed=abs(f0*2.-1.);
    vec2 o0=P.xz-way*quick*(f0-.5)*1.6,o1=P.xz-way*quick*(f1-.5)*1.6+3.7;
    float g0=texture2D(drift,o0/2.7).b*.5+texture2D(drift,o0/.95).a*.5,g1=texture2D(drift,o1/2.7).b*.5+texture2D(drift,o1/.95).a*.5,lump=mix(g0,g1,mixed),near_=1.-smoothstep(40.,170.,dist);
    lump=.5+(lump-.5)*1.25;
    float froth=mix(a*.44+b*.34+k*.27,a*.30+b*.22+lump*.53,near_*(1.-fall))+.16*line+.10*(c-.5),low=mix(.90,.33,wild);
    float foam=smoothstep(low,low+mix(.34,.24,near_),froth);
    // Water full of air is milky green long before it is white.
    float milk=clamp(wild*(.35+.9*smoothstep(.35,.62,a*.6+c*.4))+foam*.4,0.,1.);
    // Falling: ropes that stretch, tear into clumps and drift apart.
    float clump=texture2D(drift,vec2(u*.13+.6,t*.55)).g,sway=u+1.5*(clump-.5)+.9*(texture2D(drift,vec2(u*.31,t*.9+.3)).r-.5);
    float rope=texture2D(drift,vec2(sway*.16+.17,t*.20)).a,strand=texture2D(drift,vec2(sway*.52,t*.46+.4)).b,spit=texture2D(drift,vec2(sway*1.9,t*1.9)).a;
    float veil=rope*.40+strand*.30+clump*.34+spit*.24;
    foam=mix(foam,smoothstep(.40,.74,veil),fall);
    float ragged=abs(S.x)+(b-.5)*.16+(k-.5)*.10;
    float edge=mix(1.-smoothstep(.80,.97,ragged),1.-smoothstep(.62,1.02,abs(S.x)+(rope-.5)*.55+(clump-.5)*.4),fall);
    vec3 v=(cameraPosition-P)/dist,n=normalize(D.xyz);
    vec3 site=siteLight(P.xz);float sunny=site.x*cloudShade(P);
    float ripple=mix(.35,1.25,wild)*(1.-.6*smoothstep(80.,420.,dist));
    vec3 m=normalize(n+vec3((w0-.5)*way.x*2.2+(a-.5)*.8+(lump-.5)*1.1*near_,0.,(w0-.5)*way.y*2.2+(b-.5)*.8+(w1-.5)*.6)*ripple*(1.-.5*fall));
    vec3 r=reflect(-v,m);r.y=abs(r.y);float F=.02+.98*pow(1.-max(dot(m,v),0.),5.);
    vec3 light=sunColor*sunny*(.26+.58*max(dot(m,sunDir),0.)+.16*fall)+skyColor*(.42+.55*site.y);
    // Stones on the bed show through where it is shallow, green over the deep middle.
    float deep=1.-smoothstep(.25,.95,abs(S.x)),stones=texture2D(drift,P.xz/1.7).a*.6+texture2D(drift,P.xz/4.9).b*.5;
    vec3 body=mix(mix(vec3(.105,.092,.058)*(.55+stones),vec3(.022,.082,.074),.35+.55*deep),vec3(.120,.260,.245),milk*.85)*light;
    vec3 mirror=mix(vec3(.030,.052,.034)*light,mix(horizonColor(r)*.55,skyColor*vec3(.55,.80,1.05),smoothstep(.1,.6,r.y)),smoothstep(.10,.42,r.y+(a-.5)*.4));
    // Foam has light and shade of its own, or it would be paint.
    vec3 white=vec3(.80,.86,.88)*light*mix(.50+.68*smoothstep(.34,.66,mix(b*.55+k*.45,lump,near_)),.60+.52*smoothstep(.34,.66,strand*.6+spit*.4),fall);
    vec3 col=mix(body+mirror*min(F,.55)*mix(.45,1.,site.y)*(1.-.5*milk),white,foam);
    col+=sunColor*sunny*pow(max(dot(m,normalize(v+sunDir)),0.),140.)*1.5*(1.-foam)*(1.-fall);
    float al=edge*mix(mix(mix(.52,.90,deep),.96,max(foam,milk)),.16+.80*foam,fall);
    gl_FragColor=vec4(haze(col,P,cameraPosition),al);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export function addRivers(scene, world, courses) {
  const plan = { p: [], skin: [], lie: [], index: [], falls: [], row: ACROSS.length }
  for (const points of courses) {
    const one = planRiver(points, world),
      first = plan.p.length / 3
    for (const k of ['p', 'skin', 'lie', 'falls']) for (const v of one[k]) plan[k].push(v)
    for (const i of one.index) plan.index.push(i + first)
  }
  const shared = {
      position: new T.Float32BufferAttribute(plan.p, 3),
      skin: new T.Float32BufferAttribute(plan.skin, 4),
      lie: new T.Float32BufferAttribute(plan.lie, 4),
    },
    material = new T.ShaderMaterial({ uniforms: { ...air }, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, vertexShader, fragmentShader })
  // In stretches, so that only what he can see is drawn. The wider, the further.
  const LONG = 110 * (ACROSS.length - 1) * 6,
    parts = []
  for (let from = 0; from < plan.index.length; from += LONG) {
    const own = plan.index.slice(from, from + LONG),
      part = new T.BufferGeometry(),
      ball = new T.Box3(),
      v = new T.Vector3()
    let wide = 0
    for (const k in shared) part.setAttribute(k, shared[k])
    part.setIndex(own)
    for (let i = 0; i < own.length; i += 3) {
      ball.expandByPoint(v.fromArray(plan.p, own[i] * 3))
      wide = Math.max(wide, plan.skin[own[i] * 4 + 3])
    }
    part.boundingSphere = ball.getBoundingSphere(new T.Sphere())
    part.boundingSphere.radius += 6
    const water = new T.Mesh(release(part), material)
    water.name = 'River'
    water.renderOrder = 4
    water.matrixAutoUpdate = false
    water.layers.enable(MIRRORED)
    water.userData.reach = 1400 + 700 * wide
    scene.add(water)
    parts.push(water)
  }
  plan.update = (camera) => {
    for (const m of parts) m.visible = m.geometry.boundingSphere.distanceToPoint(camera.position) < m.userData.reach
  }
  addSpray(scene, plan.falls)
  return plan
}
