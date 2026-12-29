import { cabinSite } from './park-grade.js'
import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { Builder } from './build.js'
import { LAMPS, PANES, meshOf } from './skins.js'
import { release } from './thrift.js'
import { UP, doorLeaf, planHouse, shell } from './house.js'
import { furnish } from './rooms.js'
import { furnishLodge, lodgeShell, planLodge } from './lodge.js'

// The village at home: every house with its doors, the few near him furnished
// and lit, fires burning, smoke over the roofs.
const { abs, cos, sin, hypot, min, max, floor } = Math

export function* homeSteps(places, land, built, halls, chunks) {
  const own = chunks.length,
    homes = [],
    doors = [],
    near = new Map(),
    fresh = (range) => {
      const b = new Builder()
      if (range) b.range = range
      chunks.push(b)
      return b
    }
  const list = places.buildings.filter((b) => b[0] === 'house').map(([, x, z, yaw, seed]) => [x, z, yaw, seed])
  // The mountain hut is one of them, on its own up the hill.
  if (places.hut) list.push([...places.hut, 0.35, 77])
  // So are the cabins in the snow.
  for (const [k, [x, z, yaw]] of (places.cabins ?? []).entries())
    list.push([...cabinSite(x, z), yaw, 901 + k * 37])
  let main
  for (const [i, [x, z, yaw, seed]] of list.entries()) {
    if (i % 9 === 0 || i === list.length - 1) {
      main?.seal()
      main = fresh()
    }
    // Neighbours share a batch of small things.
    const key = floor(x / 90) + ',' + floor(z / 90)
    if (!near.has(key)) near.set(key, fresh(150))
    const H = planHouse(i, x, z, yaw, seed, land, places.roads)
    shell(main, near.get(key), H, built, land, doors)
    H.glow = (y) => {
      const [u, v] = y > H.top + UP ? H.site.world(0, 0.4) : H.site.world(0, -H.B + 1.4)
      return [u, y > H.top + UP ? H.top + UP + 2 : H.top + 1.3, v]
    }
    halls.push({ x, z, w: H.hw + 0.1, d: H.hd + 0.1, cos: H.cos, sin: H.sin })
    homes.push(H)
    main.flush()
    near.get(key).flush()
    yield .2 + .6 * (i + 1) / list.length
  }
  if (places.lodge) {
    const [x, z] = places.lodge,
      runs = [...places.pistes.map((p) => ({ colour: p.colour, points: p.points.filter((_, k) => k % 4 === 0) })), ...places.lifts.map((points) => ({ lift: true, points }))],
      H = planLodge(homes.length, places.lodge, land, runs)
    lodgeShell(fresh(), fresh(170), H, built, land, doors)
    H.glow = (y) => {
      const high = y > H.top + H.up,
        [u, v] = H.site.world(0, high ? -7 : 2.5)
      return [u, H.top + (high ? H.up + 2.2 : 2.4), v]
    }
    halls.push({ x, z, w: H.hw + 0.1, d: H.hd + 0.1, cos: H.cos, sin: H.sin })
    homes.push(H)
  }
  for (const b of chunks.slice(own)) b.seal()
  return { homes, doors }
}
const fit = (plan) => (plan.grand ? furnishLodge(plan) : furnish(plan))

const vec4s = (n) => Array.from({ length: n }, () => new T.Vector4()),
  vec3s = (n) => Array.from({ length: n }, () => new T.Vector3())

export function addHomes(scene, { homes, doors }, skins, built) {
  const SLOTS = 3,
    REACH = 42
  // --- Door leaves, one batch for each colour, and the balcony doors.
  const tones = new Map()
  for (const d of doors) {
    const k = d.kind ? 'balcony' : String(d.tone)
    if (!tones.has(k)) tones.set(k, [])
    tones.get(k).push(d)
  }
  const leaves = [...tones.values()].flatMap((mine) => {
    const { leaf, glass } = doorLeaf(mine[0].tone, mine[0].kind === 1),
      out = [{ mine, ...skins.fleet(leaf, mine.length) }]
    if (mine[0].kind) out.push({ mine, ...skins.fleet(glass, mine.length, { clear: true }) })
    return out
  })
  const hang = () => {
    for (const { mine, spot } of leaves) {
      mine.forEach((d, i) => spot.setXYZW(i, d.x, d.y, d.z, d.yaw + d.open * 1.75))
      spot.needsUpdate = true
    }
  }
  hang()

  // --- Rooms, for the houses he is close to.
  const rooms = Array.from({ length: SLOTS }, (_, k) => {
    const indoor = {
      lampAt: { value: vec4s(LAMPS) },
      lampTint: { value: vec3s(LAMPS) },
      paneAt: { value: vec4s(PANES) },
      paneFace: { value: vec3s(PANES) },
      flicker: { value: 1 },
    }
    const solid = new T.Mesh(new T.BufferGeometry(), skins.skin({ indoor })),
      glass = new T.Mesh(new T.BufferGeometry(), skins.skin({ indoor, clear: true })),
      fire = flames()
    glass.renderOrder = 8
    fire.renderOrder = 7
    for (const m of [solid, glass, fire]) {
      m.visible = false
      m.matrixAutoUpdate = false
      scene.add(m)
    }
    return { k, i: -1, indoor, solid, glass, fire }
  })
  let pending = null, worker = null, disabled = false, opening = null
  function settle(slot, i, room) {
    const H = homes[i],
      { indoor } = slot
    slot.i = i
    for (const [mesh, part] of [[slot.solid, room.solid], [slot.glass, room.clear]]) {
      mesh.geometry.dispose()
      mesh.geometry = release(meshOf(part))
    }
    indoor.lampAt.value.forEach((v, k) => {
      const l = room.lamps[k]
      if (l) v.set(...l.at, l.w), indoor.lampTint.value[k].set(...l.tint)
      else v.set(0, 0, 0, 0)
    })
    indoor.paneAt.value.forEach((v, k) => {
      const p = room.panes[k]
      if (p) v.set(...p.at, p.area), indoor.paneFace.value[k].set(...p.face)
      else v.set(0, 0, 0, 0)
    })
    slot.fire.position.set(room.fire[0], H.top + (room.hearth ?? 0.14), room.fire[1])
    slot.fire.material.uniforms.blaze.value = room.blaze ?? 1
    slot.fire.material.uniforms.turn.value.set(H.cos, H.sin)
    slot.fire.updateMatrix()
    // Furniture stays solid once it has been seen.
    if (!H.furnished) for (const o of room.blocks) built.add({ ...o, soft: true })
    H.furnished = true
    skins.uniforms.live.value.setComponent(slot.k, i)
    village.onReady?.(i)
  }
  function retire() {
    clearTimeout(pending.timer)
    pending = null
    worker?.terminate()
    worker = null
  }
  function furnishSoon(slot, i, held) {
    const { site, glow, ...plan } = homes[i]
    if (held || disabled || typeof Worker === 'undefined') return settle(slot, i, fit(plan))
    const job = pending = { i, slot }
    function fallback(event) {
      event?.preventDefault?.()
      if (pending !== job) return
      disabled = true
      retire()
      settle(job.slot, i, fit(plan))
    }
    try {
      worker ??= new Worker(new URL('./rooms.worker.js', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => {
        if (pending !== job || data?.i !== i) return
        if (!data.room) return fallback()
        clearTimeout(job.timer)
        pending = null
        settle(job.slot, i, data.room)
      }
      worker.onerror = worker.onmessageerror = fallback
      // A suspended worker can otherwise leave a door waiting forever.
      job.timer = setTimeout(fallback, 3000)
      worker.postMessage(plan)
    } catch {
      fallback()
    }
  }
  const ready = (i) => rooms.some((r) => r.i === i)

  const smoke = plume(homes)
  scene.add(smoke)

  const last = new T.Vector3(0, 1e6, 0)
  const view = new T.Frustum(), vp = new T.Matrix4(), roomBall = new T.Sphere()
  function interiorVisible(H, eye) {
    const height = H.e + H.rise
    if (!Number.isFinite(height)) return true
    const radius = H.reach ?? Math.hypot(H.hw, H.hd)
    roomBall.center.set(H.x, H.top + height / 2, H.z)
    roomBall.radius = Math.hypot(radius, height / 2) + 3
    if (!view.intersectsSphere(roomBall)) return false
    // From directly above the eaves every ray to the furniture must
    // cross the solid roof. Keep all oblique/window views and the lodge.
    if (!H.far && eye.y > H.top + height + 1) {
      const [u, v] = H.site.local(eye.x, eye.z)
      if (abs(u) < H.hw - .5 && abs(v) < H.hd - .5) return false
    }
    return true
  }
  let then = 0
  function update(camera, time, point, held = false) {
    const dt = min(0.1, max(0, time - then)),
      speed = dt ? last.distanceTo(point) / dt : 0
    if (time !== then) {
      last.copy(point)
      then = time
    }
    // Nobody looks in through a window at two hundred kilometres an hour.
    view.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    // Start furnishing earlier during a quick approach. On a teleport,
    // ignore the apparent speed so the new room has first priority.
    const approach = !held && speed < 80 ? speed : 0
    if (opening && (!opening.want || opening.open === 1 || abs(opening.y - point.y) > 5 ||
      hypot(opening.at[0] - point.x, opening.at[1] - point.z) > 12)) opening = null
    const scan = held || speed < 16 || speed > 150
    if (pending || scan || opening) {
      // A door in use wins over a view through a neighbouring window.
      const from = (H) => H === opening?.house ? -Infinity :
        min(hypot(H.x - point.x, H.z - point.z), hypot(H.x - camera.position.x, H.z - camera.position.z)) - (H.far ? H.far - REACH : 0)
      let slot, far = -Infinity
      for (const r of rooms) {
        const q = r.i < 0 ? Infinity : from(homes[r.i])
        if (q > far) slot = r, far = q
        if (q === Infinity) break
      }
      // A flight, map jump or replay seek can change both the requested
      // house and the best slot while the worker is building the room.
      const waiting = opening && !ready(opening.house.i)
      if (pending) {
        const H = homes[pending.i]
        if ((waiting && H !== opening.house) || abs(H.top - point.y) >= 30 || from(H) >= min(far, REACH + 16)) retire()
        else pending.slot = slot
      }
      if (!pending && (scan || waiting)) {
        let best = null, away = min(far, REACH + min(16, approach * 1.2))
        for (const H of homes) {
          const q = from(H)
          if (q < away && abs(H.top - point.y) < 30 && !ready(H.i)) (best = H), (away = q)
        }
        if (best) furnishSoon(slot, best.i, held)
      }
    }
    const eye = camera.position
    for (const { mesh, mine } of leaves) mesh.visible = mine.some((d) => abs(d.x - eye.x) < 700 && abs(d.z - eye.z) < 700)
    for (const r of rooms) {
      const H = homes[r.i],
        seen = !!H && hypot(H.x - eye.x, H.z - eye.z) < (H.far ? H.far + 30 : 75) && abs(H.top - eye.y) < 60 && interiorVisible(H, eye)
      r.solid.visible = r.glass.visible = r.fire.visible = seen
      skins.uniforms.live.value.setComponent(r.k, seen ? r.i : -1)
      if (seen) r.indoor.flicker.value = 1 + 0.16 * sin(time * 9.1 + r.i) + 0.1 * sin(time * 23.7) + 0.08 * sin(time * 14.3 + 2)
    }
  }
  let clock = null
  function move(time) {
    const dt = clock === null ? 0 : min(0.1, max(0, time - clock))
    clock = time
    let moved = false
    for (const d of doors) {
      if (d.open === d.want) continue
      if (d.want && !ready(d.house.i)) continue
      const step = dt * 1.9
      d.open = d.want > d.open ? min(d.want, d.open + step) : max(d.want, d.open - step)
      d.solid.open = d.open > 0.3
      moved = true
    }
    if (moved) hang()
  }
  // Whose house is this point in, if anybody's?
  function inside(x, y, z) {
    for (const H of homes) {
      if (abs(H.x - x) > (H.reach ?? 9) || abs(H.z - z) > (H.reach ?? 9) || y < H.top - 0.3) continue
      const [u, v] = H.site.local(x, z)
      if (abs(u) < H.hw - 0.05 && abs(v) < H.hd - 0.05 && y < H.top + H.e + H.rise * (1 - abs(u) / H.hw) + 0.1) return H
    }
    return null
  }
  // The door he could reach out to.
  function door(x, y, z, reach = 1.9) {
    let best = null
    for (const d of doors) {
      const q = hypot(d.at[0] - x, d.at[1] - z)
      if (q < reach && abs(y - 0.96 - d.y) < 1.3) (best = d), (reach = q)
    }
    return best
  }
  // Which door a finger on the picture means: `px`, `py` run from -1 to 1.
  const corner = new T.Vector3()
  function tapped(px, py, camera, x, y, z) {
    let best = null,
      depth = Infinity
    for (const d of doors) {
      if (hypot(d.at[0] - x, d.at[1] - z) > 9 || abs(y - 0.96 - d.y) > 3) continue
      let l = Infinity,
        r = -Infinity,
        b = Infinity,
        t = -Infinity,
        behind = false
      const a = d.yaw + d.open * 1.75
      for (const turn of [d.yaw, a])
        for (const [u, v] of [[0, 0], [d.w, 0], [d.w, d.h], [0, d.h]]) {
          corner.set(d.x + u * cos(turn), d.y + v, d.z - u * sin(turn)).project(camera)
          if (corner.z > 1) behind = true
          l = min(l, corner.x)
          r = max(r, corner.x)
          b = min(b, corner.y)
          t = max(t, corner.y)
        }
      if (behind || px < l - 0.03 || px > r + 0.03 || py < b - 0.02 || py > t + 0.02) continue
      const eye = camera.position,
        q = hypot(d.at[0] - eye.x, d.at[1] - eye.z, d.y + 1 - eye.y)
      if (q > depth) continue
      // Not through a wall.
      let clear = true
      for (let s = 0.5; s < q - 0.9 && clear; s += 0.3) {
        const k = s / q
        clear = !built.hit(eye.x + (d.at[0] - eye.x) * k, eye.y + (d.y + 1.3 - eye.y) * k, eye.z + (d.at[1] - eye.z) * k, true)
      }
      if (clear) (best = d), (depth = q)
    }
    return best
  }
  const village = {
    homes,
    doors,
    onReady: null,
    update,
    move,
    inside,
    door,
    tapped,
    ready,
    // Swing it. Returns 1 for opening, -1 for closing, 0 if he stands in it.
    use(d, x, z) {
      if (d.want && hypot(d.at[0] - x, d.at[1] - z) < 0.62) return 0
      d.want = d.want ? 0 : 1
      if (d.want) opening = d
      return d.want ? 1 : -1
    },
    // Project the actual flame position into the listener's stereo field.
    // A floor between the listener and the hearth absorbs high frequencies.
    hearthAt(x, y, z, yaw) {
      const H = inside(x, y, z)
      if (!H) return null
      const flame = rooms.find(r => r.i === H.i)?.fire.position
      if (!flame) return null
      const dx = flame.x - x, dz = flame.z - z, up = y - flame.y - 0.8
      const d = hypot(dx, dz, up)
      return {
        warmth: (0.09 + 0.91 / (1 + (d / 3.7) ** 2)) * (up > 2.4 ? 0.45 : 1),
        firePan: (dx * cos(yaw) + dz * sin(yaw)) / max(1.4, d),
      }
    },
  }
  return village
}

// Fire in a hearth: three sheets of flame that turn to face the camera.
function flames() {
  const g = new T.BufferGeometry(),
    p = [],
    q = [],
    idx = []
  ;[[-0.17, 0.05, 0.5, 0.46], [0.15, 0.02, 0.52, 0.5], [0, -0.05, 0.62, 0.66]].forEach(([x, z, w, h], i) => {
    for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      p.push(x, v * h, z)
      q.push((u * w) / 2, v, i, u)
    }
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3)
  })
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('sheet', new T.Float32BufferAttribute(q, 4))
  g.setIndex(idx)
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: { ...air, turn: { value: new T.Vector2(1, 0) }, blaze: { value: 1 } },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      vertexShader: `attribute vec4 sheet;uniform vec2 turn;uniform float blaze;varying vec3 q;
        void main(){vec3 o=modelMatrix[3].xyz,c=o+vec3(turn.x*position.x+turn.y*position.z,position.y*.5*(1./blaze+1.),-turn.y*position.x+turn.x*position.z)*blaze;
        vec2 d=normalize(cameraPosition.xz-c.xz);c.xz+=vec2(d.y,-d.x)*sheet.x*blaze;q=vec3(sheet.w,sheet.y,sheet.z);
        gl_Position=projectionMatrix*viewMatrix*vec4(c,1.);}`,
      fragmentShader: `varying vec3 q;uniform sampler2D drift;uniform float airTime;
        void main(){float t=airTime*1.15+q.z*3.7;vec2 p=q.xy;
        float a=texture2D(drift,vec2(p.x*.11+q.z*.37,p.y*.13-t*.34)).a-.5,b=texture2D(drift,vec2(p.x*.27-q.z*.2,p.y*.24-t*.62)).b-.5;
        p.x+=(a*1.5+b*.8)*p.y;
        float w=(1.-p.y)*(.30+.70*smoothstep(0.,.22,p.y+.12)),f=1.-abs(p.x)/max(w,.02);
        f=clamp(f*1.6+(a+b)*1.7*(.35+p.y)-p.y*.55,0.,1.);f*=smoothstep(0.,.07,p.y);
        vec3 c=mix(vec3(1.,.16,.015),vec3(1.,.56,.12),smoothstep(.12,.65,f));c=mix(c,vec3(1.,.88,.52),smoothstep(.65,1.,f));
        gl_FragColor=vec4(c*f*1.9,f);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}

// Wood smoke: puffs that rise from every chimney, lean on the wind and thin out.
function plume(homes) {
  const N = 20,
    g = new T.InstancedBufferGeometry(),
    at = [],
    n = homes.length * N
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  homes.forEach((H, i) => {
    // Some fires have just been fed and some are nearly out.
    const puff = 0.45 + 0.55 * abs(sin(i * 12.9))
    for (let k = 0; k < N; k++) at.push(...H.chimney, ((k / N + i * 0.37) % 1) * 0.999 + floor(puff * 64) * 2)
  })
  g.setAttribute('from', new T.InstancedBufferAttribute(new Float32Array(at), 4))
  g.instanceCount = n
  const mesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: { ...air },
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec4 from;uniform float airTime;varying vec3 P;varying vec4 q;
        void main(){float strong=floor(from.w*.5)/64.,phase=from.w-floor(from.w*.5)*2.,turn=phase+airTime*.052,age=fract(turn),seed=floor(turn)*.37+phase*7.1;
        float up=13.*pow(age,.9),lean=9.*age*age;
        vec3 c=from.xyz+vec3(lean+.7*sin(seed*9.+age*5.)*age,up,-.45*lean+.7*cos(seed*7.+age*4.)*age);
        float far=distance(c,cameraPosition),size=(.22+2.5*pow(age,.8))*(1.+.12*sin(seed*31.));
        float a=seed*17.+age*1.2;vec2 e=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*size;
        P=c;q=vec4(position.xy,seed,strong*smoothstep(0.,.025,age)*pow(1.-age,1.2)*(1.-smoothstep(1800.,2600.,far))*smoothstep(.6,3.,far));
        vec4 v=viewMatrix*vec4(c,1.);v.xy+=e;gl_Position=q.w<.004?vec4(2.,2.,2.,1.):projectionMatrix*v;}`,
      fragmentShader: `varying vec3 P;varying vec4 q;${airGLSL}
        void main(){float r=length(q.xy);if(r>1.)discard;
        float n=texture2D(drift,q.xy*.09+q.z*.71).a*.65+texture2D(drift,q.xy*.21-q.z*.43).b*.45;
        float a=q.w*min(.82,(1.-smoothstep(.0,1.,r+(n-.5)*.7))*1.5);vec3 c=vec3(.86,.87,.90)*(skyColor*.72+sunColor*.34*cloudShade(P));
        gl_FragColor=vec4(haze(c,P,cameraPosition),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  return mesh
}
