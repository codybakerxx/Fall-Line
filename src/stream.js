import * as T from 'three'
import { MIRRORED } from './mirror.js'
import { release } from './thrift.js'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { wakeGLSL } from './wake.js'

const ACROSS = [-1, -0.72, -0.36, 0, 0.36, 0.72, 1], STRIDE = ACROSS.length * 3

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
  const row = ACROSS.length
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
    for (const u of ACROSS) {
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
// `courses` is one path, or a list of them that share a mesh.
export function addStream(scene, world, courses, tint = [0.012, 0.044, 0.042], wake) {
  const plan = { p: [], skin: [], lie: [], index: [], falls: [], ends: [] },
    g = new T.BufferGeometry()
  for (const points of courses[0]?.[0]?.length ? courses : [courses]) {
    const one = planStream(points, world),
      first = plan.p.length / 3
    for (const k of ['p', 'skin', 'lie', 'falls']) for (const v of one[k]) plan[k].push(v)
    plan.ends.push(plan.p.length / STRIDE)
    for (const i of one.index) plan.index.push(i + first)
  }
  g.setAttribute('position', new T.Float32BufferAttribute(plan.p, 3))
  plan.positions = g.getAttribute('position').array
  g.setAttribute('skin', new T.Float32BufferAttribute(plan.skin, 4))
  g.setAttribute('lie', new T.Float32BufferAttribute(plan.lie, 3))
  const material = new T.ShaderMaterial({
      uniforms: { ...air, ...wake?.uniforms },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      vertexShader:
        'attribute vec4 skin;attribute vec3 lie;varying vec4 S;varying vec3 P,N;void main(){S=skin;P=position;N=lie;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}',
      fragmentShader: `varying vec4 S;varying vec3 P,N;${airGLSL}
      ${wake ? wakeGLSL : ''}
      void main(){
        float t=S.y-airTime,u=S.x*S.w,steep=min(S.z,1.),fall=smoothstep(.8,1.5,S.z);
        // Riffles: slow pools with a dark, clear skin, and white where it breaks.
        float a=texture2D(drift,vec2(u/4.3,t*.17)).a,b=texture2D(drift,vec2(u/1.7+.3,t*.43)).b,c=texture2D(drift,vec2(u/13.,t*.06)).g,k=texture2D(drift,vec2(u/.8,t*.9)).a;
        float rough=smoothstep(.05,.40,steep+(c-.5)*.45);
        float foam=smoothstep(.92-.50*rough,1.10-.34*rough,a*.55+b*.40+k*.30)*smoothstep(.02,.4,rough);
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
        ${wake ? 'n.xz-=wakeSlope(P)*(1.-fall);' : ''}
        vec3 m=normalize(n+vec3(w0,0.,w1)*(1.-fall)*.9),r=reflect(-v,m);r.y=abs(r.y);
        F=.02+.98*pow(1.-max(dot(m,v),0.),5.);
        vec3 body=vec3(${tint.map((v) => v.toFixed(3)).join(',')})*light,white=vec3(.70,.75,.77)*light*mix(.34+.30*a,.42+.42*veil,fall);
        // Banks and trees shade a low reflection; only the steep part sees blue.
        vec3 mirror=mix(vec3(.030,.052,.034)*light,mix(horizonColor(r)*.55,skyColor*vec3(.55,.80,1.05),smoothstep(.1,.6,r.y)),smoothstep(.10,.42,r.y+(w0+w1)*.45));
        vec3 col=mix(body+mirror*min(F,.55)*mix(.45,1.,site.y),white,foam);
        col+=sunColor*sunny*pow(max(dot(m,normalize(v+sunDir)),0.),160.)*1.6*(1.-foam)*(1.-fall);
        // Clear and shallow at the sides, deeper down the middle.
        float clear=mix(.38,.80,1.-smoothstep(.2,.85,abs(S.x)));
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
  plan.update = (camera) => {
    for (const m of parts) m.visible = m.geometry.boundingSphere.distanceToPoint(camera.position) < 6500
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
          c=mix(c,c*.8,min(1.,dot(hue,vec3(1.)))*glow);c+=sunColor*glow*hue*.34;c+=sunColor*glow*.05*smoothstep(0.,1.,h);
          gl_FragColor=vec4(haze(c,P,cameraPosition),min(.75,wet*(1.+1.5*dot(hue,vec3(.34))*glow)));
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
// The same two triangles per quad in both kinds of channel. A strip is two
// adjacent rows, with the start and stride in floats. Reuse all ray scratch.
const down = new T.Ray(new T.Vector3(), new T.Vector3(0, -1, 0))
const v0 = new T.Vector3(), v1 = new T.Vector3(), v2 = new T.Vector3(), hit = new T.Vector3()
function height(p, i, j, k) {
  return down.intersectTriangle(v0.fromArray(p, i), v1.fromArray(p, j), v2.fromArray(p, k), false, hit)?.y ?? 0
}
export function stripLevel(p, start, stride, x, z, mask = -1) {
  down.origin.set(x, 5000, z)
  let level = 0
  for (let i = start; i < start + stride - 3 && mask; i += 3, mask >>= 1) {
    if (!(mask & 1)) continue
    const j = i + stride
    level = Math.max(level, height(p, i, j, i + 3), height(p, i + 3, j, j + 3))
  }
  return level
}

// Listen along short stretches of channel so the rush doesn't pulse as
// we move between samples. A wide river carries right up to its banks.
export function waterside(plans) {
  const G = 80, squares = new Map()
  function put(x, y, z, endX, endY, endZ, half, fall = false) {
    const dx = endX - x, dz = endZ - z, dy = endY - y
    const fade = fall ? 46 : 10 + Math.min(10, half)
    const loud = fall ? Math.min(1, (0.35 - dy / 110) * (0.6 + half / 9)) : 0.35 + 0.12 * Math.min(5, half)
    const reach = 4 * fade + half
    const item = { x, y, z, dx, dy, dz, inv: 1 / (dx * dx + dz * dz || 1), half, fall, fade, loud, mask: 0 }
    for (let i = Math.floor((Math.min(x, endX) - reach) / G); i <= Math.floor((Math.max(x, endX) + reach) / G); i++)
      for (let j = Math.floor((Math.min(z, endZ) - reach) / G); j <= Math.floor((Math.max(z, endZ) + reach) / G); j++) {
        const key = i * 4096 + j
        if (!squares.has(key)) squares.set(key, [])
        squares.get(key).push(item)
      }
    return item
  }
  for (const { p, skin, falls, row = ACROSS.length, ends = [p.length / (3 * row)], positions } of plans) {
    // The nine-wide high rivers already have their own surface index. For
    // brooks keep just the uploaded positions, sharing the sound grid.
    const vertices = row === ACROSS.length ? positions ?? new Float32Array(p) : null
    // Each combined mesh holds disconnected courses. Never connect the
    // last point on one to the spring of the next.
    let start = 0
    for (const end of ends) {
      for (let i = start; i < end - 1; i += 3) {
        const a = i * row + (row - 1) / 2, b = a + row * Math.min(3, end - 1 - i)
        const half = (skin[a * 4 + 3] + skin[b * 4 + 3]) / 2
        const s = put(p[a * 3], p[a * 3 + 1], p[a * 3 + 2], p[b * 3], p[b * 3 + 1], p[b * 3 + 2], half)
        if (!vertices) continue
        // One bit per strip. Exclude the hanging veil of a waterfall.
        for (let j = a, bit = 1; j < b; j += row, bit <<= 1)
          if (skin[j * 4 + 2] < 0.8 && skin[(j + row) * 4 + 2] < 0.8) s.mask |= bit
        if (!s.mask) continue
        s.vertices = vertices
        s.start = i * row * 3
        // The banks bound every point across a row, including on bends.
        s.radius2 = 0
        for (let j = s.start; j <= b * 3; j += STRIDE)
          for (let k = j; k < j + STRIDE; k += STRIDE - 3)
            s.radius2 = Math.max(s.radius2, (vertices[k] - s.x) ** 2 + (vertices[k + 2] - s.z) ** 2)
      }
      start = end
    }
    for (const f of falls) put(f.x, f.top, f.z, ...f.foot, f.half, true)
  }
  function hear(x, y, z, yaw) {
    let roar = 0, brook = 0, roarPan = 0, brookPan = 0, wash = 0, wet = false
    const rightX = Math.cos(yaw ?? 0), rightZ = Math.sin(yaw ?? 0)
    for (const s of squares.get(Math.floor(x / G) * 4096 + Math.floor(z / G)) ?? []) {
      const t = Math.min(1, Math.max(0, ((x - s.x) * s.dx + (z - s.z) * s.dz) * s.inv))
      const dx = s.x + t * s.dx - x, dz = s.z + t * s.dz - z, dy = s.y + t * s.dy - y
      const lateral = Math.sqrt(dx * dx + dz * dz)
      // Spray and reflected sound fill the drop from lip to foot.
      const vertical = s.fall ? Math.max(s.y + s.dy - y, y - s.y, 0) : dy
      const d = Math.sqrt(Math.max(0, lateral - s.half) ** 2 + vertical * vertical) / s.fade
      if (d >= 4) continue
      const v = s.loud * Math.exp(-d) * Math.min(1, 4 - d)
      const pan = (dx * rightX + dz * rightZ) / Math.max(3, s.half, lateral)
      // Weight direction by power. A stream that wraps around us can
      // be heard on both sides without snapping left and right.
      if (s.fall) {
        roar += v * v
        roarPan += pan * v * v
      } else {
        brook = Math.max(brook, v)
        wash += v * v
        brookPan += pan * v * v
        if (lateral < s.half * 0.8 && dy + 0.96 >= -0.05 && dy + 0.96 <= 0.75) wet = true
      }
    }
    const levels = { roar: Math.min(1, Math.sqrt(roar)), brook }
    if (yaw === undefined) return levels
    return { ...levels, roarPan: roar ? roarPan / roar : 0, brookPan: wash ? brookPan / wash : 0, wet }
  }
  hear.surface = (x, z) => {
    const near = squares.get(Math.floor(x / G) * 4096 + Math.floor(z / G))
    if (!near) return 0
    let level = 0
    for (const s of near) {
      if (!s.mask || (x - s.x) ** 2 + (z - s.z) ** 2 > s.radius2) continue
      for (let mask = s.mask, start = s.start; mask; mask >>= 1, start += STRIDE)
        if (mask & 1) level = Math.max(level, stripLevel(s.vertices, start, STRIDE, x, z))
    }
    return level
  }
  return hear
}
