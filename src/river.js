import * as T from 'three'
import { MIRRORED } from './mirror.js'
import { release } from './thrift.js'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { addSpray, stripLevel } from './stream.js'
import { wakeGLSL } from './wake.js'

// The rivers of the Fourteeners: full from bank to bank, in steps. A pool, a
// lip, a fall into the next pool, white water below it that dies away.
// tools/mountain/highland.py cuts the bed and says how high the water stands:
// each point is [x, z, half width, level].
// From 0 to 1, slowly this way and that.
const ragged = (a, b) => 0.5 + 0.25 * (Math.sin(a * 0.83 + b * 1.9) + Math.sin(a * 0.37 - b * 2.7 + 1.3))
const ACROSS = [-1, -0.82, -0.56, -0.28, 0, 0.28, 0.56, 0.82, 1]
export function planRiver(points, world, rocks = []) {
  const p = [],
    skin = [],
    lie = [],
    index = [],
    run = [],
    falls = [],
    n = points.length,
    at = (i) => points[Math.max(0, Math.min(n - 1, i))]
  const row = ACROSS.length,
    high = new Float32Array(n * row),
    wake = new Float32Array(n * row),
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
      // No lip lies square across a river: each thread of it breaks a little later or sooner.
      const late = i > 1 && i < n - 2 && half > 1.4 ? half * 0.55 * ragged(i * 0.9 + k * 1.7, k * 0.61 + points[0][0]) : 0
      spot[c * 2] = x - fz * u
      spot[c * 2 + 1] = z + fx * u
      const at_ = k === 0 || k === row - 1 ? 0.82 * u : u,
        here = world.height(x - fz * at_, z + fx * at_),
        bed = (late ? Math.max(here, Math.min(here + 0.7, world.height(x - fz * at_ - fx * late, z + fx * at_ - fz * late))) : here) + 0.42 + 0.09 * half,
        h = Math.min(most, Math.max(least, bed, y - 3))
      high[c] = i ? Math.min(h, high[c - row]) : h
    }
  }
  // Where a hump of ground stands in its way it backs up until it runs over.
  for (let i = n - 2; i >= 0; i--)
    for (let k = 0; k < row; k++) {
      const c = i * row + k
      if (k > 1 && k < row - 2) high[c] += Math.min(4.6, Math.max(0, world.height(spot[c * 2], spot[c * 2 + 1]) + 0.14 - high[c]))
      high[c] = Math.max(high[c], high[c + row])
    }
  // Both ends dip under: into the ground at the spring, below the water it runs into.
  for (let k = 0; k < row; k++)
    [1.3, 0.55, 0.15].forEach((d, i) => {
      high[(n - 1 - i) * row + k] -= d
      if (i < 2) high[i * row + k] -= d
    })
  // Every rock that stands in the current drags white water behind it.
  for (const o of rocks) {
    let best = 1e9,
      i = 0
    for (let k = 0; k < n; k++) {
      const d = Math.hypot(points[k][0] - o.x, points[k][1] - o.z)
      if (d < best) [best, i] = [d, k]
    }
    if (best > points[i][2] + 2) continue
    const [a, b] = [at(i - 1), at(i + 1)],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      u = (-(o.x - points[i][0]) * (b[1] - a[1]) + (o.z - points[i][1]) * (b[0] - a[0])) / L,
      quick = Math.min(1, 0.35 + ((a[3] - b[3]) / L) * 3)
    for (let j = i, s = 0; j < n && s < o.r * 5; j++) {
      if (j > i) s += Math.hypot(points[j][0] - points[j - 1][0], points[j][1] - points[j - 1][1])
      for (let k = 0; k < row; k++) {
        const off = Math.abs(ACROSS[k] * points[j][2] - u) / (o.r * 0.8 + 0.9 + s * 0.12)
        wake[j * row + k] = Math.max(wake[j * row + k], quick * Math.max(0, 1 - off * off * 0.7) * (1 - s / (o.r * 5)))
      }
    }
  }
  const boils = new Float32Array(row)
  let time = 0,
    far = 0,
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
    if (i) far += step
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
      boils[k] = Math.max(boils[k] * Math.exp(-step / (5 + 0.75 * half)), Math.min(1, above * 1.3))
      // It runs in under the bank, and shows no edge.
      p.push(spot[c * 2] + fx * 0.5 * hang, edge ? Math.min(h - 0.1, Math.max(world.height(spot[c * 2], spot[c * 2 + 1]) - 0.3, h - 1.2)) : h + 0.2 * hang, spot[c * 2 + 1] + fz * 0.5 * hang)
      // Even a still pool says which way it runs.
      const tip = Math.max(drop, 0.05)
      lie.push((fx * tip) / len, 1 / len, (fz * tip) / len, Math.max(boils[k], wake[c]))
      skin.push(ACROSS[k], time, Math.min(3, drop), half)
      run.push(far)
    }
    if (i)
      for (let k = 0; k < row - 1; k++) {
        const c = i * row + k,
          d = c - row
        index.push(d, c, d + 1, d + 1, c, c + 1)
      }
  }
  if (open && open.top - open.to > 4) falls.push(open)
  return { p, skin, lie, run, index, falls, row }
}

const vertexShader = `attribute vec4 skin,lie;attribute float run;varying vec4 S,D;varying vec3 P;varying float R;uniform sampler2D drift;uniform float airTime;
  void main(){S=skin;D=lie;R=run;P=position;
    // It heaves where it is quick.
    float wild=min(1.,skin.z*2.5+lie.w)*(1.-abs(skin.x));P.y+=wild*(texture2D(drift,vec2(skin.x*skin.w/9.,(skin.y-airTime)*.21)).b-.42)*min(1.1,.16*skin.w);
    // Falling water stands off the rock behind it, or the two would fight.
    vec3 to=cameraPosition-P;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);vec4 near_=projectionMatrix*viewMatrix*vec4(P+to*min(.35,(.25+1.7*smoothstep(.5,1.4,skin.z))/max(length(to),.1)),1.);gl_Position.z=near_.z/near_.w*gl_Position.w;}`
const fragmentShader = (wake) => `varying vec4 S,D;varying vec3 P;varying float R;${airGLSL}
  ${wake ? wakeGLSL : ''}
  // Crests: thin bright lines where a slow noise crosses its middle.
  float crest(float v){return 1.-smoothstep(.0,.075,abs(v-.5));}
  void main(){
    float t=S.y-airTime,u=S.x*S.w,steep=min(S.z,1.),fall=smoothstep(.85,1.5,S.z),dist=distance(P,cameraPosition),boil=D.w;
    // Where the current draws these out, their finest grain would be a comb.
    float near_=1.-smoothstep(40.,170.,dist),soft=3.*near_;
    float a=texture2D(drift,vec2(u/6.3,t*.23),soft).a,b=texture2D(drift,vec2(u/2.4+.3,t*.61),soft).b,c=texture2D(drift,vec2(u/15.+.6,t*.08)).g,k=texture2D(drift,vec2(u/.95,t*1.5),soft).a;
    // White comes and goes in tongues, and never breaks along one straight line.
    float tongue=texture2D(drift,P.xz/13.).g*.55+texture2D(drift,P.xz/4.1+vec2(airTime*.01)).b*.45;
    float wild=clamp(max(smoothstep(.10,.75,steep+(tongue-.5)*1.1),smoothstep(.02,.85,boil+(tongue-.5)*.75*(1.-boil*.5))*.95),0.,1.);
    // Waves stand across the current and break backwards. These stay where the rocks below them are.
    vec2 way=normalize(D.xz+vec2(1e-4,0.)),q=vec2(u/5.2,R/2.5);
    float w0=texture2D(drift,q*.31+vec2(0.,airTime*.012)).b,w1=texture2D(drift,q*.83+vec2(.4,-airTime*.030)).a,line=max(crest(w0),.75*crest(w1))*wild;
    // Lumps of foam ride on the current. Two copies take turns, so none is ever drawn out into a streak.
    float quick=1.4+4.2*min(1.12,sqrt(max(S.z,0.))),f0=fract(airTime*.55+c*.35),f1=fract(f0+.5),mixed=abs(f0*2.-1.);
    // They are drawn out along the current, the more the quicker it is.
    vec2 o0=vec2(u,R-quick*(f0-.5)*1.5),o1=vec2(u+3.7,R-quick*(f1-.5)*1.5+5.1);
    float g0=texture2D(drift,o0/vec2(2.9,9.5)).b*.55+texture2D(drift,o0/vec2(.95,2.9)).a*.45,g1=texture2D(drift,o1/vec2(2.9,9.5)).b*.55+texture2D(drift,o1/vec2(.95,2.9)).a*.45,lump=mix(g0,g1,mixed);
    lump=.5+(lump-.5)*1.25;
    float shore=smoothstep(.62,.88,abs(S.x))*(.35+.65*wild);
    float froth=.10*shore+mix(a*.44+b*.34+k*.27,a*.30+b*.22+lump*.53,near_*(1.-fall))+.16*line+.10*(c-.5),low=mix(.90,.33,wild);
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
    ${wake ? 'n.xz-=wakeSlope(P)*(1.-fall);' : ''}
    vec3 m=normalize(n+vec3((w0-.5)*way.x*2.2+(a-.5)*.8+(lump-.5)*1.1*near_,0.,(w0-.5)*way.y*2.2+(b-.5)*.8+(w1-.5)*.6)*ripple*(1.-.5*fall));
    vec3 r=reflect(-v,m);r.y=abs(r.y);float F=.02+.98*pow(1.-max(dot(m,v),0.),5.);
    vec3 light=sunColor*sunny*(.26+.58*max(dot(m,sunDir),0.)+.16*fall)+skyColor*(.42+.55*site.y);
    // Stones on the bed show through where it is shallow, green over the deep middle.
    float deep=1.-smoothstep(.25,.95,abs(S.x)),stones=texture2D(drift,P.xz/1.7).a*.6+texture2D(drift,P.xz/4.9).b*.5;
    vec3 body=mix(mix(vec3(.105,.092,.058)*(.55+stones),vec3(.022,.082,.074),.35+.55*deep),vec3(.120,.260,.245),milk*.85)*light;
    vec3 mirror=mix(vec3(.030,.052,.034)*light,mix(horizonColor(r)*.55,skyColor*vec3(.55,.80,1.05),smoothstep(.1,.6,r.y)),smoothstep(.10,.42,r.y+(a-.5)*.4));
    // Foam has light and shade of its own, or it would be paint.
    vec3 white=vec3(.93,.94,.91)*light*mix(.50+.68*smoothstep(.34,.66,mix(b*.55+k*.45,lump,near_)),.60+.52*smoothstep(.34,.66,strand*.6+spit*.4),fall);
    vec3 col=mix(body+mirror*min(F,.55)*mix(.45,1.,site.y)*(1.-.5*milk),white,foam);
    col+=sunColor*sunny*pow(max(dot(m,normalize(v+sunDir)),0.),140.)*1.5*(1.-foam)*(1.-fall);
    float al=edge*mix(mix(mix(.62,.95,deep),.985,max(foam,milk)),mix(.34,.97,foam),fall);
    gl_FragColor=vec4(haze(col,P,cameraPosition),al);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

// Twice as many points, on a curve through the ones there are.
export function finer(points) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))]
  return points.flatMap((p, i) => (i === points.length - 1 ? [p] : [p, [0, 1, 2, 3].map((k) => (k < 2 ? (9 * (p[k] + at(i + 1)[k]) - at(i - 1)[k] - at(i + 2)[k]) / 16 : (p[k] + at(i + 1)[k]) / 2))]))
}
// A ragdoll falling down the valley can land in a pool metres above the bed.
// Keep the position buffer and bin consecutive pairs of rows, never joining
// the last row of one river to the first of the next one.
function riverSurface(p, index, skin) {
  const tiles = new Map(), row = ACROSS.length * 3
  const tile = (x) => Math.floor(x / 16)
  const bounds = new T.Box3(), a = new T.Vector3()
  // One bit per quad. The lip breaks at a different place in each thread.
  // Keep the falls for the camera and crash surface, skip them on foot.
  const calm = new Uint8Array(p.length / row)
  for (let i = 0; i < index.length; i += (ACROSS.length - 1) * 6) {
    const start = 3 * index[i]
    let previous = false
    for (let j = index[i]; j < index[i] + ACROSS.length; j++) {
      const k = j + ACROSS.length
      const quiet = skin[j * 4 + 2] < 0.85 && skin[k * 4 + 2] < 0.85
      if (previous && quiet) calm[start / row] |= 1 << (j - index[i] - 1)
      previous = quiet
    }
    bounds.makeEmpty()
    for (let j = start; j < start + 2 * row; j += 3) bounds.expandByPoint(a.fromArray(p, j))
    for (let x = tile(bounds.min.x); x <= tile(bounds.max.x); x++)
      for (let z = tile(bounds.min.z); z <= tile(bounds.max.z); z++) {
        const key = x * 4096 + z
        if (!tiles.has(key)) tiles.set(key, [])
        tiles.get(key).push(start)
      }
  }
  return (x, z, wading = false) => {
    const strips = tiles.get(tile(x) * 4096 + tile(z))
    if (!strips) return 0
    let level = 0
    for (const start of strips) level = Math.max(level, stripLevel(p, start, row, x, z, wading ? calm[start / row] : -1))
    return level
  }
}
export function addRivers(scene, world, courses, stones = [], wake) {
  const plan = { p: [], skin: [], lie: [], run: [], index: [], falls: [], row: ACROSS.length, middles: [], ends: [] }
  for (const course of courses) {
    const points = course.some((q) => q[2] > 4) ? finer(course) : course
    const box = [1e9, 1e9, -1e9, -1e9]
    for (const [x, z, half] of points) {
      box[0] = Math.min(box[0], x - half)
      box[1] = Math.min(box[1], z - half)
      box[2] = Math.max(box[2], x + half)
      box[3] = Math.max(box[3], z + half)
    }
    const near = stones.filter((o) => o.r > 0.6 && o.r < 9 && o.x > box[0] && o.x < box[2] && o.z > box[1] && o.z < box[3]),
      one = planRiver(points, world, near),
      first = plan.p.length / 3
    for (const k of ['p', 'skin', 'lie', 'run', 'falls']) for (const v of one[k]) plan[k].push(v)
    plan.ends.push(plan.p.length / (3 * plan.row))
    for (const i of one.index) plan.index.push(i + first)
    // The surface midstream, for whatever floats on it.
    plan.middles.push(points.map((_, i) => [0, 2, 1].map((j) => one.p[(i * ACROSS.length + (ACROSS.length - 1) / 2) * 3 + j])))
  }
  const shared = {
      position: new T.Float32BufferAttribute(plan.p, 3),
      skin: new T.Float32BufferAttribute(plan.skin, 4),
      lie: new T.Float32BufferAttribute(plan.lie, 4),
      run: new T.Float32BufferAttribute(plan.run, 1),
    },
    material = new T.ShaderMaterial({ uniforms: { ...air, ...wake?.uniforms }, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, vertexShader, fragmentShader: fragmentShader(wake) })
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
    water.userData.reach = 1300 + 300 * wide
    scene.add(water)
    parts.push(water)
  }
  plan.surface = riverSurface(shared.position.array, plan.index, plan.skin)
  plan.update = (camera) => {
    for (const m of parts) m.visible = m.geometry.boundingSphere.distanceToPoint(camera.position) < m.userData.reach
  }
  addSpray(scene, plan.falls, 26)
  return plan
}
