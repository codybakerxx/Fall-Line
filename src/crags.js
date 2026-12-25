import * as T from 'three'
import { SPAN, X0, Z0, gunzip, rng } from './world.js'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { surfaceGLSL, surveyGLSL } from './ground.js'
import { readPlants } from './forest.js'
import { iceGLSL } from './ice.js'
import { holes } from './holes.js'
import { release } from './thrift.js'

// Arches, spires, scanned cliff pieces and boulders. Each stands as an
// instance of a baked shape, wears the mountain's own stone, and can be
// touched: the formations through a distance volume, the scans through a
// relief of their outer face.
const bounce = new T.Vector3()
function toLocal(o, x, y, z, out = bounce) {
  const dx = x - o.x,
    dy = y - o.y,
    dz = z - o.z
  let u = (o.cos * dx - o.sin * dz) / o.scale,
    w = (o.sin * dx + o.cos * dz) / o.scale,
    v = dy / o.scale
  if (o.lean) {
    const c = Math.cos(o.lean),
      s = Math.sin(o.lean),
      a = c * v + s * w
    w = -s * v + c * w
    v = a
  }
  return out.set(u * (o.flip ?? 1), v, w)
}
export function readStone(bytes, table) {
  const shapes = new Map(table.shapes.map((s) => [s.name, s]))
  // What contact needs of the file, so that the rest of it can go: the
  // distance field of a shape, and one plain mesh for the rigid bodies.
  for (const s of shapes.values()) {
    if (s.volume) s.volume.field = bytes.slice(s.volume.at, s.volume.at + s.volume.size.reduce((a, b) => a * b))
    const l = s.lods[s.volume ? 1 : Math.min(1, s.lods.length - 1)]
    s.hull = { nv: l.nv, v: bytes.slice(l.v, l.v + l.nv * 12), i: bytes.slice(l.i, l.i + l.ni * 2) }
  }
  const make = ([name, x, y, z, yaw, scale, lean = 0, flip = 1]) => {
    const shape = shapes.get(name),
      r = Math.hypot(...shape.half) * scale
    return { shape, x, y, z, yaw, scale, lean, flip, cos: Math.cos(yaw), sin: Math.sin(yaw), r }
  }
  const all = [...table.formations, ...table.crags].map(make)
  // Hash by 64 m so a probe meets only what is beside it.
  const grid = new Map(),
    G = 64
  const put = (o) => {
    for (let i = Math.floor((o.x - o.r) / G); i <= Math.floor((o.x + o.r) / G); i++)
      for (let j = Math.floor((o.z - o.r) / G); j <= Math.floor((o.z + o.r) / G); j++) {
        const k = i * 4096 + j
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k).push(o)
      }
  }
  all.forEach(put)
  function inside(o, x, y, z) {
    const p = toLocal(o, x, y, z),
      s = o.shape
    if (Math.abs(p.x) > s.half[0] || Math.abs(p.y) > s.half[1] || Math.abs(p.z) > s.half[2]) return false
    if (s.volume) {
      const { field, size, origin, step } = s.volume
      const i = Math.round((p.x - origin[0]) / step),
        j = Math.round((p.y - origin[1]) / step),
        k = Math.round((p.z - origin[2]) / step)
      if (i < 0 || j < 0 || k < 0 || i >= size[0] || j >= size[1] || k >= size[2]) return false
      const v = field[(i * size[1] + j) * size[2] + k]
      return (v > 127 ? v - 256 : v) < 4
    }
    const a = s.front ? p.x : p.x,
      b = s.front ? p.y : p.z,
      c = s.front ? p.z : p.y
    const i = Math.floor(((a - s.low[0]) / s.span[0]) * 28),
      j = Math.floor(((b - s.low[1]) / s.span[1]) * 28)
    if (i < 0 || j < 0 || i > 27 || j > 27 || c < 0) return false
    return c < (s.relief[j * 28 + i] / 100) * s.deep
  }
  const near = (x, z) => grid.get(Math.floor(x / G) * 4096 + Math.floor(z / G))
  function solid(x, y, z) {
    const list = near(x, z)
    if (!list) return false
    for (const o of list)
      if ((x - o.x) ** 2 + (y - o.y) ** 2 + (z - o.z) ** 2 < o.r * o.r && inside(o, x, y, z)) return true
    return false
  }
  // Formations with a way through. A pilot threads one by crossing its
  // middle plane with rock overhead and rock on both sides.
  const arches = all.filter((o) => holes[o.shape.name]).map((o) => ((o.label = holes[o.shape.name][0]), o))
  const a = new T.Vector3(),
    b = new T.Vector3()
  function thread([x, y, z], to) {
    for (const o of near(x, z) ?? []) {
      if (!o.label) continue
      toLocal(o, x, y, z, a)
      toLocal(o, to.x, to.y, to.z, b)
      if (a.z > 0 === b.z > 0 || Math.abs(b.x) > o.shape.half[0] || Math.abs(b.y) > o.shape.half[1]) continue
      const reach = 2 * o.shape.half[1] * o.scale
      for (let h = 1.5; h < reach; h += 1) if (inside(o, to.x, to.y + h, to.z)) return o
    }
    return null
  }
  return {
    shapes,
    all,
    put,
    arches,
    thread,
    solid,
    collide: solid,
    // Highest ledge under a point, for the clearance readout and landing.
    floor(x, y, z) {
      if (!near(x, z)) return -1
      for (let d = 0.96; d < 60; d += d < 8 ? 0.6 : 2) if (solid(x, y - d, z)) return y - d
      return -1
    },
    getColliders(x, y, z, radius = 40) {
      const out = [],
        seen = new Set()
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++)
          for (const o of near(x + i * G, z + j * G) ?? []) {
            if (seen.has(o) || Math.hypot(o.x - x, o.y - y, o.z - z) > o.r + radius) continue
            seen.add(o)
            const l = o.shape.hull
            const v = new Int16Array(l.v.buffer),
              verts = new Float32Array(l.nv * 3)
            const cl = Math.cos(o.lean),
              sl = Math.sin(o.lean)
            for (let k = 0; k < l.nv; k++) {
              let a = (v[k * 6] / 32767) * o.shape.half[0] * o.flip,
                b = (v[k * 6 + 1] / 32767) * o.shape.half[1],
                c = (v[k * 6 + 2] / 32767) * o.shape.half[2]
              const t = cl * b - sl * c
              c = sl * b + cl * c
              b = t
              verts[k * 3] = o.x - x + (o.cos * a + o.sin * c) * o.scale
              verts[k * 3 + 1] = o.y - y + b * o.scale
              verts[k * 3 + 2] = o.z - z + (-o.sin * a + o.cos * c) * o.scale
            }
            out.push({
              shape: 'trimesh',
              vertices: verts,
              indices: Uint32Array.from(new Uint16Array(l.i.buffer)),
            })
          }
      return out
    },
  }
}
export function addBoulders(stone, plants, world) {
  const p = readPlants(plants),
    random = rng(613),
    names = ['b0', 'b1', 'b2', 'b3', 'b4', 'b5'],
    out = []
  for (let i = 0; i < p.n; i++) {
    const shape = stone.shapes.get(names[p.kind[i] % 6]),
      x = X0 + p.x[i] / 6,
      z = Z0 + p.z[i] / 6
    const scale = p.s[i] / 256 / (2 * shape.half[0]),
      yaw = random() * 6.283
    const h = shape.half[1] * scale
    const o = { shape, x, z, y: world.height(x, z) - h * (0.18 + 0.25 * random()), yaw, scale: scale * 1.3, lean: 0, flip: 1, cos: Math.cos(yaw), sin: Math.sin(yaw) }
    o.r = Math.hypot(...shape.half) * o.scale
    out.push(o)
    if (o.r > 0.9) stone.put(o)
  }
  stone.all.push(...out)
  return out
}

export async function addCrags(scene, world, maps, shadows, read) {
  const quality = world.quality
  let [bytes, table, plants] = await Promise.all([
    read('stone.bin').then(gunzip),
    read('stone.json').then((b) => JSON.parse(new TextDecoder().decode(b))),
    read('rocks.bin').then(gunzip),
  ])
  const stone = readStone(bytes, table)
  addBoulders(stone, plants, world)
  const uniforms = {
    ...air,
    ...shadows.uniforms,
    ...maps.survey,
    detail: { value: maps.detail },
    relief: { value: maps.relief },
    ground: { value: maps.ground },
    slopes: { value: null },
  }
  const vertex = `
    attribute vec4 place,pose;attribute vec3 facing;attribute float cavityAt;
    varying vec3 P,N;varying float cave,foot,rise;
    ${surveyGLSL}
    vec3 swing(vec3 v){float c=cos(pose.y),s=sin(pose.y);v=vec3(v.x,c*v.y-s*v.z,s*v.y+c*v.z);c=cos(pose.x);s=sin(pose.x);return vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z);}
    uniform vec3 halfSize;
    void main(){
      vec3 side=vec3(pose.z,1.,1.),v=position*halfSize*side;P=place.xyz+swing(v)*place.w;N=swing(facing*side);rise=P.y-groundAt(P.xz,false);cave=cavityAt;foot=v.y*place.w;
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`
  const fragment = `
    varying vec3 P,N;varying float cave,foot,rise;uniform sampler2D ground;
    #ifdef WALL
    varying vec3 S;
    #endif
    ${airGLSL}${surfaceGLSL}${iceGLSL}${shadows.glsl}
    void main(){
      vec3 n=normalize(N),flatN=n;float dist=distance(P,cameraPosition),cavity=.5;
      #ifdef ICY
      vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;float dimple;vec3 m=n;wrapStone(7.,P/vec3(11.,8.,11.),w,m,.8,dimple);
      if(dist<150.){vec3 k=m;float q;wrapStone(7.,P/2.9+.4,w,k,.5,q);m=normalize(mix(m,k,1.-smoothstep(60.,150.,dist)));}
      n=m;cavity=dimple;vec3 grain=vec3(1.),base=iceAt(P*1.7,dimple)*1.15;
      #elif defined(WALL)
      vec3 grain=cliffStone(P,normalize(S),n,dist,cavity),base=strata(P,normalize(S));
      #else
      vec3 grain=stone(P,n,dist,cavity),base=strata(P,n);
      #endif
      vec3 albedo=base*grain;
      // Turf and moss settle where soil can lie.
      vec2 st=(P.xz-NEAR0)/SPAN;vec3 soil=textureLod(ground,st,2.5).rgb;
      float speck=texture2D(drift,P.xz/7.).g-.5+(texture2D(drift,P.xz/1.7).a-.5)*.7;
      float k=smoothstep(.55,.95,mix(flatN.y,n.y,.6)+(cavity-.5)*.45+speck*.65);
      float red=redAt(P.xz),green=step(soil.r,soil.g)*k*(1.-smoothstep(1700.,2100.,P.y))*(1.-red)*(1.-step(.3,frostland(P.xz)));
      albedo=mix(albedo,mix(soil,vec3(.085,.098,.040),.5)*tone(2.,P.xz/3.1),green*.8);
      // Soil, turf and rubble bank up against the foot of the rock.
      float bank=1.-smoothstep(.2,2.6,rise+speck*2.6);albedo=mix(albedo,soil*mix(vec3(1.),tone(4.,P.xz/6.),.6),bank*.85);n=normalize(mix(n,normalize(n+vec3(0.,.8,0.)),bank*.6));
      albedo=mix(albedo,vec3(.8,.83,.88),k*(1.-red)*smoothstep(2080.,2260.,P.y+90.*(texture2D(drift,P.xz/70.).r-.5)));
      float white=frostAt(P.xz);
      if(white>.01){
        // Snow on every ledge, rime on the faces that look into the wind.
        float lie=smoothstep(.38,.62,mix(flatN.y,n.y,.55)+(cavity-.5)*.30+speck*.40),rime=0.;
        #ifdef ICY
        lie=smoothstep(.50,.72,flatN.y+speck*.35);
        #else
        rime=smoothstep(.55,.95,dot(n,normalize(vec3(-.7,.25,.6)))+(texture2D(drift,P.xz/9.+P.y/7.).a-.5)*1.1)*.5;
        #endif
        albedo=mix(albedo,vec3(.62,.67,.74),white*max(max(lie,rime),bank));n=normalize(mix(n,normalize(flatN+vec3(0.,.6,0.)),white*lie*.6));
      }
      vec3 site=siteLight(P.xz);
      // Tall stone stands clear of the canopy that shades the survey.
      site.x=max(site.x,smoothstep(6.,16.,foot)*step(.5,texture2D(lightMap,st+sunDir.xz*.0012).x+smoothstep(14.,26.,foot)));
      float shadow=ridgeShade(P,flatN,dist);
      float ao=mix(.32,1.,cave)*(.66+.62*cavity)*(.66+.34*smoothstep(-1.,5.,foot));
      float rough=.74;
      #ifdef ICY
      rough=.12;ao=mix(ao,1.,.35);
      #endif
      vec3 c=lit(albedo,n,P,site,shadow*smoothstep(-.02,.14,dot(flatN,sunDir)),clamp(ao,.2,1.15),cameraPosition,rough);
      #ifdef ICY
      // Sun on the far side comes through, and the hollows glow blue.
      vec3 v=normalize(cameraPosition-P);float bare=1.-smoothstep(.35,.65,flatN.y);
      c+=bare*iceAt(P*1.7,dimple)*vec3(.35,.85,1.1)*(site.x*(.55*max(-dot(flatN,sunDir),0.)+.22)+.22*site.y)*(1.3-.6*cave);
      c+=bare*skyColor*site.y*.45*pow(1.-max(dot(n,v),0.),4.);
      #endif
      gl_FragColor=vec4(haze(c,P,cameraPosition),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  const depth = `void main(){gl_FragColor=vec4(1.);}`
  const groups = [],
    icy = new Set(['serac', 'seracs', 'icearch', 'icering', 'curtain', 'cathedral', 'wave', 'lattice', 'sail', 'spikes'])
  for (const shape of stone.shapes.values()) {
    const items = stone.all.filter((o) => o.shape === shape)
    const own = { ...uniforms, halfSize: { value: new T.Vector3(...shape.half) } }
    const material = new T.ShaderMaterial({ uniforms: own, defines: { LEVEL: quality, ...(icy.has(shape.name) ? { ICY: 1 } : {}) }, vertexShader: vertex, fragmentShader: fragment, side: T.DoubleSide })
    const shadowMaterial = new T.ShaderMaterial({ uniforms: own, vertexShader: vertex, fragmentShader: depth, side: T.DoubleSide })
    const levels = shape.lods.map((l) => {
      const g = new T.InstancedBufferGeometry(),
        raw = bytes.slice(l.v, l.v + l.nv * 12).buffer
      const i16 = new T.InterleavedBuffer(new Int16Array(raw), 6),
        i8 = new T.InterleavedBuffer(new Int8Array(raw), 12)
      g.setAttribute('position', new T.InterleavedBufferAttribute(i16, 3, 0, true))
      g.setAttribute('facing', new T.InterleavedBufferAttribute(i8, 3, 8, true))
      g.setAttribute('cavityAt', new T.InterleavedBufferAttribute(i8, 1, 11, true))
      g.setIndex(new T.BufferAttribute(new Uint16Array(bytes.slice(l.i, l.i + l.ni * 2).buffer), 1))
      const list = new T.InstancedInterleavedBuffer(new Float32Array(Math.min(items.length, 700) * 8), 8)
      list.setUsage(T.DynamicDrawUsage)
      g.setAttribute('place', new T.InterleavedBufferAttribute(list, 4, 0))
      g.setAttribute('pose', new T.InterleavedBufferAttribute(list, 4, 4))
      release(g, ['place', 'pose'])
      const mesh = new T.Mesh(g, material)
      mesh.frustumCulled = false
      mesh.renderOrder = 0
      scene.add(mesh)
      shadows.add(mesh, shadowMaterial, 2)
      return { mesh, g, list, n: 0, cap: list.count }
    })
    groups.push({ shape, items, levels })
  }
  // Thirty megabytes that are on the graphics card or in `field` and `hull`.
  bytes = plants = null
  const frustum = new T.Frustum(),
    m = new T.Matrix4(),
    ball = new T.Sphere()
  const sharp = [22, 36, 56, 95][quality],
    dressing = new Set(['crag', 'ledge', 'face'])
  return {
    ...stone,
    uniforms,
    fragment,
    update(camera) {
      m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(m)
      const eye = camera.position
      for (const { shape, items, levels } of groups) {
        // Dressing on a cliff is the colour of the cliff and goes first.
        const least = dressing.has(shape.name) ? 0.005 : 0.0016
        for (const l of levels) l.n = 0
        for (const o of items) {
          const d = Math.hypot(o.x - eye.x, o.y - eye.y, o.z - eye.z)
          // Drop anything smaller than about a pixel and a half.
          if (o.r / d < least) continue
          ball.center.set(o.x, o.y + o.shape.half[1] * o.scale * 0.5, o.z)
          ball.radius = o.r
          if (d > 90 + o.r && !frustum.intersectsSphere(ball)) continue
          const q = (d - o.r * 0.6) / (o.r + 1.5)
          const level = q < sharp / 12 ? 0 : q < sharp / 2.4 ? 1 : 2
          const l = levels[Math.min(levels.length - 1, level)]
          if (l.n >= l.cap) continue
          l.list.array.set([o.x, o.y, o.z, o.scale, o.yaw, o.lean, o.flip, 0], l.n++ * 8)
        }
        for (const l of levels) {
          l.g.instanceCount = l.n
          l.mesh.visible = l.n > 0
          l.list.clearUpdateRanges()
          l.list.addUpdateRange(0, l.n * 8)
          l.list.needsUpdate = true
        }
      }
    },
  }
}
