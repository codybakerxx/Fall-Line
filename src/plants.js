import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { Builder } from './build.js'
import { surfaceGLSL } from './ground.js'
import { meshOf } from './skins.js'
import { release } from './thrift.js'
import { rng, smooth } from './world.js'

// Small plants by the thousand: the cactus country (desert.js) and the meadows
// of the Fourteeners (alpine.js). Every plant has its place from a hash of its
// square, so nothing is stored and it is always the same plant he walked past
// before.
const { PI, floor, hypot, max, min } = Math
const CHUNK = 16

// Four numbers for a square, the same every time.
export function hash(i, j, k) {
  let h = Math.imul(i * 374761393 + j * 668265263 + k * 1274126177, 1103515245)
  h ^= h >>> 15
  const r = rng(h | 0)
  r()
  return r
}
// The same with better mixed bits: seen from above, the meadows must not show
// rows. (The cactus country keeps its hash, and with it every cactus its place.)
export function scatter(i, j, k) {
  let h = (Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca77) ^ Math.imul(k, 0xc2b2ae3d)) | 0
  return () => {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    t = Math.imul(t ^ (t >>> 16), 0x85ebca6b)
    t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35)
    return ((t ^ (t >>> 16)) >>> 0) / 4294967296
  }
}
export const noise = (x, z, w, draw = hash) => {
  const i = floor(x / w),
    j = floor(z / w),
    u = smooth(0, 1, x / w - i),
    v = smooth(0, 1, z / w - j),
    at = (a, b) => draw(i + a, j + b, 77)()
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v
}
// Distance to the nearest of many points, up to `cell` metres: running water, or
// a path. With `half` each point brings its half width, and the distance counts
// from there.
export function riverside(points, cell = 60, half = false) {
  const map = new Map()
  for (const [x, z, w] of points)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const k = (floor(x / cell) + i) * 65536 + floor(z / cell) + j
        if (!map.has(k)) map.set(k, [])
        map.get(k).push(x, z, half ? w : 0)
      }
  return {
    near(x, z) {
      let d = cell
      const l = map.get(floor(x / cell) * 65536 + floor(z / cell))
      if (l) for (let i = 0; i < l.length; i += 3) {
        const dx = l[i] - x, dz = l[i + 1] - z, w = l[i + 2], d2 = dx * dx + dz * dz
        if (d + w > 0 && d2 < (d + w) ** 2) d = Math.sqrt(d2) - w
      }
      return d
    },
  }
}
// kinds: what grows, each with
//   step    metres between squares; share: how many squares hold one
//   reach   how far out they are drawn, by graphics level
//   builds  its shapes, as (builder, fine) => void
//   far     from how many metres on a plainer copy will do, and least: the
//           plainest. They are built with fine = false and null.
//   solid   he can run into it; tall: how high each shape is
//   flat    casts no shadow
// planted(kind, k, i, j): the plant in a square, or null.
// away(x, z): nothing of all this is near.
// soft: thin petals and blades, seen from both sides, that move in the wind.
export function sow(scene, world, maps, shadows, { kinds, planted, away, soft = false }) {
  const level = world.quality,
    // Where he looks from (in a shadow pass cameraPosition is the sun's), and how
    // many metres a pixel covers one metre off.
    viewer = { value: new T.Vector3() },
    pixel = { value: 0.002 },
    clearance = { value: 0 },
    uniforms = { ...air, ...shadows.uniforms, detail: { value: maps.detail }, relief: { value: maps.relief }, slopes: { value: null }, viewer, pixel, clearance },
    vertexShader = `attribute vec3 paint;attribute vec4 spot,more;varying vec3 P,N,C;varying float up;uniform float clearance;uniform vec3 viewer,clearing;uniform float pixel;${soft ? 'attribute vec3 puff;uniform sampler2D drift;uniform float airTime;' : ''}
      // The turn of a plant also carries how far its kind is drawn. Towards that
      // edge it shrinks into the ground, so none ever pops up.
      void main(){float R=floor(spot.w/8.),yaw=spot.w-8.*R,away=distance(spot.xz,viewer.xz),c=cos(yaw),s=sin(yaw);
      // The camera can dive through a whole meadow's altitude band in a
      // second. Fade each plant before unloading its batch, also in shadows.
      float fade=(1.-smoothstep(R*.70,R*.96,max(away,clearance*.85)))*step(clearing.z,distance(spot.xz,clearing.xy));
      if(fade<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
      vec3 v=position*more.x;C=paint*more.y;
      ${soft ? `float leaf=length(puff)*more.x;
      if(leaf>0.){
        // Far flower heads expand to a pixel. The extra area should
        // reflect meadow light instead of another full-strength petal.
        float scale=clamp(${level ? '1.15' : '1.0'}*pixel*distance(spot.xyz,viewer)/leaf,1.,3.);
        v+=puff*more.x*(scale-1.);
        float area=(.18+.82/scale)*(.18+.82*fade);
        #if LEVEL<2
        area*=1.-.65*smoothstep(.45*R,.91*R,away);
        #endif
        C=mix(vec3(.13,.16,.06)*more.y,C,area);
      }` : ''}
      v=vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z);N=vec3(c*normal.x+s*normal.z,normal.y,-s*normal.x+c*normal.z);
      up=position.y;
      ${
        soft
          ? // It follows the slope it stands on, and bends with the gusts that cross the meadow.
            `v.y+=dot(more.zw,v.xz);float gust=texture2D(drift,spot.xz/46.+airTime*vec2(.05,.032)).r-.35,h=up*more.x;
      // What stands stiff has short normals.
      v.xz+=vec2(.8,.6)*step(.5,dot(normal,normal))*h*h/(h+.35)*(gust*.55+.05*sin(airTime*4.3+spot.x*3.+spot.z*2.+position.x*5.));`
          : ''
      }
      // Shrink the entire silhouette, including expanded petals and sway.
      P=v*fade+spot.xyz;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
    material = new T.ShaderMaterial({
      uniforms,
      defines: { LEVEL: level },
      side: soft ? T.DoubleSide : T.FrontSide,
      vertexShader,
      fragmentShader: `varying vec3 P,N,C;varying float up;${airGLSL}${surfaceGLSL}${shadows.glsl}
        void main(){float dist=distance(P,cameraPosition);if(dist<.42)discard;vec3 n=normalize(N),v=(cameraPosition-P)/dist;if(dot(n,v)<0.)n=-n;
        vec3 site=siteLight(P.xz);float shadow=ridgeShade(P,n,dist);
        vec3 c=C*(.86+.28*texture2D(drift,P.xz*.7+P.y*.31).a);
        ${
          soft
            ? // A blade is lit much like the meadow it stands in, and glows when the sun is behind it.
              `bool stiff=dot(N,N)<.5;if(!stiff)n=normalize(n*.6+vec3(0.,.8,0.));else{
          // Stone and dead wood have a grain of their own.
          vec3 plane=cross(dFdx(P),dFdy(P));plane*=sign(dot(plane,v))/max(length(plane),1e-9);n=normalize(mix(n,plane,.75));vec3 w=pow(abs(n),vec3(5.));w/=w.x+w.y+w.z;float q;vec3 e=wrapStone(1.,P/1.35+C.r*7.,w,n,.7,q);c*=clamp(e,vec3(.5),vec3(1.7))*(.68+.62*q)*(.75+.5*texture2D(drift,P.xz*.9+P.y*vec2(.7,-.6)).a);}
        c=lit(c,n,P,site,shadow,.35+.75*smoothstep(0.,.30,up),cameraPosition,.9);
        if(!stiff)c+=C*sunColor*site.x*shadow*cloudShade(P)*(.10+.75*pow(max(dot(-v,sunDir),0.),2.))*smoothstep(.02,.3,up);`
            : `c=lit(c,normalize(n+vec3(0.,.25,0.)),P,site,shadow,.45+.55*smoothstep(0.,.35,up),cameraPosition,.9);
        // Thin leaves let some light through.
        c+=C*sunColor*site.x*shadow*.16*max(dot(-v,sunDir),0.);`
        }
        gl_FragColor=vec4(haze(c,P,cameraPosition),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }),
    depth = new T.ShaderMaterial({ uniforms, defines: material.defines, vertexShader, side: material.side, fragmentShader: 'void main(){gl_FragColor=vec4(1.);}' })
  const crowd = (name, build, most, cast, reach) => {
    const b = new Builder()
    build(b)
    if (b.puff) b.puff = new Float32Array(b.puff)
    const g = meshOf(b, new T.InstancedBufferGeometry())
    g.deleteAttribute('skin')
    if (b.puff) g.setAttribute('puff', new T.BufferAttribute(b.puff, 3))
    // Only the shape is immutable. Placement buffers are added on first use.
    release(g)
    g.instanceCount = 0
    const mesh = new T.Mesh(g, material)
    mesh.name = 'Plant ' + name
    mesh.frustumCulled = false
    mesh.visible = false
    scene.add(mesh)
    if (cast) shadows.add(mesh, depth, reach)
    return { mesh, spot: null, more: null, most, n: 0 }
  }
  const sets = kinds.map((kind, k) => {
    const base = kind.reach[level],
      // Keep the original buffers. Larger plants carry farther, with the
      // cheapest copies filling the space saved behind the viewer.
      reach = kind.size && kind.size[1] > kind.size[0] ? Math.round(base * (kind.flat ? 1.42 : 1.23)) : base,
      // On a phone the plainest copy has to do a bit sooner.
      least = kind.least && Math.round(kind.least * (level < 1 ? 0.62 : 1)),
      room = (r, share) => Math.ceil(((PI * r * r) / kind.step ** 2) * min(1, share)) + 8,
      most = room(base, kind.share * 1.5),
      versions = [[true, 0, kind.solid ? 60 : kind.far ? min(most, room(kind.far, kind.share * 1.7)) : most]]
    if (kind.far) versions.push([false, kind.far, least ? min(most, room(least, kind.share * 1.5)) : most])
    if (least) versions.push([null, least, most])
    return {
      kind,
      k,
      base,
      reach,
      facing: new T.Vector3(),
      wide: kind.step * CHUNK,
      chunks: new Map(),
      // From the finest copy to the plainest, and from how far each will do.
      versions: versions.map(([fine, from, n]) => ({ from, crowds: kind.builds.map((f) => crowd(kind.name + (fine ? '' : fine === null ? ' far' : ' plain'), (b) => f(b, fine), n, !kind.flat && fine !== null, kind.solid ? 2 : 1)) })),
      at: [1e9, 1e9],
    }
  })
  // The plants of a square of 16 by 16.
  const chunk = (s, a, b) => {
    const key = a * 65536 + b
    let list = s.chunks.get(key)
    if (!list) {
      list = []
      for (let i = a * CHUNK; i < (a + 1) * CHUNK; i++)
        for (let j = b * CHUNK; j < (b + 1) * CHUNK; j++) {
          const p = planted(s.kind, s.k, i, j)
          if (p) list.push(p)
        }
      // Keep neighbouring squares warm across a long flight. A full flush
      // forces even the foreground to wait for the generation budget again.
      if (s.chunks.size >= 900) s.chunks.delete(s.chunks.keys().next().value)
      s.chunks.set(key, list)
    }
    return list
  }
  const put = (c, p, reach) => {
    if (c.n >= c.most) return false
    if (!c.spot) {
      // The two biomes share the world, but most views need neither.
      const slots = () => new T.InstancedBufferAttribute(new Float32Array(c.most * 4), 4).setUsage(T.DynamicDrawUsage)
      c.spot = slots()
      c.more = slots()
      c.mesh.geometry.setAttribute('spot', c.spot)
      c.mesh.geometry.setAttribute('more', c.more)
    }
    c.spot.setXYZW(c.n, p.x, p.y, p.z, p.yaw + 8 * Math.round(reach))
    c.more.setXYZW(c.n++, p.size, p.tone, p.sx ?? 0, p.sz ?? 0)
    return true
  }
  let first = true, pending = false,
    turn = 0
  const seen = [1e9, 1e9], facing = new T.Vector3()
  function update(camera) {
    pending = false
    const { x, y, z } = camera.position,
      none = away(x, z)
    viewer.value.copy(camera.position)
    pixel.value = 2 / (camera.projectionMatrix.elements[5] * (scene.userData.size?.y ?? 720))
    if (none) {
      for (const s of sets) {
        if (s.near) for (const v of s.versions) for (const c of v.crowds) c.mesh.visible = false
        s.near = false
        s.at[0] = s.at[1] = 1e9
      }
      first = true
      return
    }
    // Somewhere else all at once: a new start, a drop from the map. All of it now.
    if (hypot(seen[0] - x, seen[1] - z) > 60) first = true
    seen[0] = x
    seen[1] = z
    // From high up the small things cannot be seen at all.
    const up = y - world.height(x, z),
      begun = performance.now()
    clearance.value = up
    camera.getWorldDirection(facing)
    // Even on a busy frame, advance by one set and one missing chunk so
    // the map can always finish a stationary view and go back to sleep.
    let processed = false, generated = false
    // At speed new ground comes up faster than it can be planted. Then every
    // frame does a bit, a different kind each time.
    turn++
    for (let q = 0; q < sets.length; q++) {
      const s = sets[(q + turn) % sets.length],
        { kind, base, reach, wide, versions } = s
      // Start work high above the fade and keep a guard behind the view for
      // turns, nearby shadows and time between species updates.
      const near = up < reach * 1.35, visible = up < reach * 1.15
      if (s.near && visible !== s.visible)
        for (const v of versions) for (const c of v.crowds) c.mesh.visible = visible && c.n > 0
      s.visible = visible
      if (near === s.near && (!near || (s.facing.dot(facing) > 0.986 && hypot(s.at[0] - x, s.at[1] - z) < min(kind.step * 1.5, base * 0.05)))) continue
      if (!first && processed && performance.now() - begun > 2.5) {
        pending = true
        break
      }
      processed = true
      s.near = near
      s.facing.copy(facing)
      s.at[0] = x
      s.at[1] = z
      const guard = kind.flat || !level ? 4 : kind.solid ? 60 : 22
      for (const v of versions) for (const c of v.crowds) c.n = 0
      if (near) {
        // On descent start directly below the viewer, even if the rest of
        // the disc takes several frames. Never spend the last slice of a
        // frame on a distant corner while the foreground is still missing.
        const hereX = floor(x / wide), hereZ = floor(z / wide)
        if (!first && !s.chunks.has(hereX * 65536 + hereZ)) {
          chunk(s, hereX, hereZ)
          generated = true
        }
        for (let a = floor((x - reach) / wide); a <= floor((x + reach) / wide); a++)
          for (let b = floor((z - reach) / wide); b <= floor((z + reach) / wide); b++) {
            // A chunk none of whose corners is within reach.
            if (hypot(max(a * wide - x, 0, x - (a + 1) * wide), max(b * wide - z, 0, z - (b + 1) * wide)) > reach) continue
            if (!first && !s.chunks.has(a * 65536 + b)) {
              if (generated && performance.now() - begun > 3.5) {
                s.at[0] = 1e9
                pending = true
                continue
              }
              generated = true
            }
            for (const p of chunk(s, a, b)) {
              const dx = p.x - x, dz = p.z - z, dy = p.y - y,
                d2 = dx * dx + dz * dz,
                radius = base === reach ? base : Math.round(base + (reach - base) * (p.size - kind.size[0]) / (kind.size[1] - kind.size[0]))
              if (d2 > radius * radius) continue
              const d = Math.sqrt(d2)
              if (dx * facing.x + dy * facing.y + dz * facing.z < -guard - 0.22 * d) continue
              let v = 0
              while (v < versions.length - 1 && d > versions[v + 1].from) v++
              while (v < versions.length && !put(versions[v].crowds[p.pick], p, radius)) v++
            }
          }
      }
      for (const v of versions)
        for (const c of v.crowds) {
          c.mesh.geometry.instanceCount = c.n
          c.mesh.visible = visible && c.n > 0
          if (!c.n) continue
          for (const a of [c.spot, c.more]) {
            a.clearUpdateRanges()
            a.addUpdateRange(0, c.n * a.itemSize)
            a.needsUpdate = true
          }
        }
    }
    first = false
  }
  // Those he can run into, near a point: [plant, height, radius].
  const solids = sets.filter((s) => s.kind.solid)
  function around(x, z, reach) {
    const out = []
    for (const s of solids) {
      const { kind, wide } = s
      for (let a = floor((x - reach) / wide); a <= floor((x + reach) / wide); a++)
        for (let b = floor((z - reach) / wide); b <= floor((z + reach) / wide); b++)
          for (const p of chunk(s, a, b)) if (hypot(p.x - x, p.z - z) < reach + kind.solid * 2) out.push([p, kind.tall[p.pick] * p.size, kind.solid * p.size])
    }
    return out
  }
  return { update, around, kinds, needsMapDraw: () => pending }
}
