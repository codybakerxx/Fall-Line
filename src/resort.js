import { buildNow, buildInSlices } from './build-steps.js'
import * as T from 'three'
import { rng } from './world.js'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { makeSkins, meshOf } from './skins.js'
import { closedGable, Solids } from './solids.js'
import { planRiders } from './bikes.js'
import { bikeContact } from './bike-contact.js'
import { pose as pilotPose } from './lift-contact.js'
import { bikeFleet } from './bike-kit.js'
import { trailSurface } from './trail.js'
import { mountainPark } from './mtb-park.js'
import { release } from './thrift.js'
import { carTurn, leafOffset, ROPE_RADIUS } from './ropeway.js'
import { contactShade } from './contact-shade.js'
import { guestMotion, passengers, seatShadows } from './guests.js'
import { GAUGE, Lift, bullwheel, cabinParts, mirrored, station, tower } from './gondola.js'
import { Builder, BOARDS, LOGS, SLATE, RUBBLE, DIRT, PLAIN, GLASS, STEEL, hex, wood, painted, dark, stoneTone, slate, dirt, white } from './build.js'
import { addHomes, homeSteps } from './homes.js'
import { nameRuns } from './piste.js'
import { addYards, bigBarn, boathouse, car, COATS, sheep } from './village.js'

export { planRiders }

// Timber village, mountain hut, gondola lift and bike trails. Everything is
// modelled here and wears scanned boards, slate and rubble.
function barn(b, x, y, z, yaw, seed, land, solids) {
  const r = rng(seed * 31 + 7),
    w = 5 + r() * 1.8,
    d = 6 + r() * 2.5,
    h = 2.6 + r(),
    rise = w * 0.27,
    hw = w / 2,
    hd = d / 2,
    tone = [hex(0x59483a), hex(0x4a3a2e), hex(0x6e5a48)][Math.floor(r() * 3)]
  const low = Math.min(...[-1, 1].flatMap((u) => [-1, 1].map((v) => land(x + u * hw, z + v * hd)))),
    top = y + 0.25
  b.frame(x, top, z, yaw)
  b.box(0, low - top - 1, 0, w - 0.2, top - low + 1.35, d - 0.2, stoneTone, RUBBLE, 2.2)
  b.box(0, 0.35, 0, w, h, d, tone, LOGS, 1.9)
  const e = h + 0.35
  b.face([[-hw, e, hd], [hw, e, hd], [0, e + rise, hd]], tone, BOARDS, 2)
  b.face([[hw, e, -hd], [-hw, e, -hd], [0, e + rise, -hd]], tone, BOARDS, 2)
  for (const s of [-1, 1]) {
    const q = [[s * (hw + 0.7), e - (0.7 * rise) / hw + 0.16, hd + 0.8], [s * (hw + 0.7), e - (0.7 * rise) / hw + 0.16, -hd - 0.8], [0, e + rise + 0.16, -hd - 0.8], [0, e + rise + 0.16, hd + 0.8]]
    b.face(s > 0 ? q : [q[1], q[0], q[3], q[2]], hex(0x6b6660), SLATE, 2.6)
    const u = q.map(([a, c, f]) => [a, c - 0.15, f])
    b.face(s > 0 ? [u[1], u[0], u[3], u[2]] : u, tone, BOARDS, 2)
  }
  b.box(0, 0.35, hd + 0.03, 1.9, 2.1, 0.08, hex(0x3a2e25), BOARDS, 1.4)
  closedGable(solids, x, low - 1, z, yaw, hw, hd, top + e, rise, 0.7, 0.8, 0.16)
}
function church(b, x, y, z, yaw, solids) {
  b.frame(x, y, z, yaw)
  b.box(0, -8, 0, 8.4, 14, 15, white, PLAIN, 3)
  const g = (zz, f) => (f > 0 ? [[-4.2, 6, zz], [4.2, 6, zz], [0, 11, zz]] : [[4.2, 6, zz], [-4.2, 6, zz], [0, 11, zz]])
  b.face(g(7.5, 1), white, PLAIN)
  b.face(g(-7.5, -1), white, PLAIN)
  for (const s of [-1, 1]) {
    const q = [[s * 4.9, 5.4, 8], [s * 4.9, 5.4, -8], [0, 11.25, -8], [0, 11.25, 8]]
    b.face(s > 0 ? q : [q[1], q[0], q[3], q[2]], slate, SLATE, 3)
    b.face(s > 0 ? [q[1], q[0], q[3], q[2]] : q, wood[1], BOARDS, 2)
    for (let i = -2; i <= 2; i++) b.face([[s * 4.22, 1.6, i * 2.6 - 0.45 * s], [s * 4.22, 1.6, i * 2.6 + 0.45 * s], [s * 4.22, 4.4, i * 2.6 + 0.45 * s], [s * 4.22, 4.4, i * 2.6 - 0.45 * s]].reverse(), dark, GLASS)
  }
  b.box(0, -9, 9.4, 4.2, 24, 4.2, white, PLAIN, 3)
  const a = 2.45,
    t = 24.5
  for (const [u, v] of [[[-a, 15, 9.4 + a], [a, 15, 9.4 + a]], [[a, 15, 9.4 + a], [a, 15, 9.4 - a]], [[a, 15, 9.4 - a], [-a, 15, 9.4 - a]], [[-a, 15, 9.4 - a], [-a, 15, 9.4 + a]]])
    b.face([u, v, [0, t, 9.4]], hex(0x4c5a55), SLATE, 2.4)
  for (const f of [1, -1]) b.face([[-0.55 * f, 11.2, 9.4 + 2.12 * f], [0.55 * f, 11.2, 9.4 + 2.12 * f], [0.55 * f, 13.4, 9.4 + 2.12 * f], [-0.55 * f, 13.4, 9.4 + 2.12 * f]], dark, GLASS)
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const rise = 5.85 * 4.2 / 4.9
  closedGable(solids, x, y - 8, z, yaw, 4.2, 7.5, y + 6, rise, 0.7, 0.5, 5.25 - rise)
  const tower = { x: x + 9.4 * s, z: z + 9.4 * c, cos: c, sin: s }
  solids.push(
    { ...tower, y: y - 9, top: y + 15, w: 2.1, d: 2.1, margin: 0.2 },
    { ...tower, y: y + 15, top: y + t, w: a, d: a, pyramid: true },
  )
}

export function planResort(places, world) {
  return buildNow(resortSteps(places, world))
}

function* resortSteps(places, world) {
  // Walls to bump into and floors to stand on, inside and out.
  const built = new Solids(),
    clear = [new Builder()],
    // Where no grass may grow.
    halls = []
  const land = (x, z) => world.height(x, z),
    solids = [],
    b = [new Builder()],
    chunks = [b[0]]
  const fresh = () => (chunks.push(new Builder()), chunks.at(-1))
  let k = fresh(),
    n = 0
  for (const [kind, x, z, yaw, seed] of places.buildings) {
    if (kind === 'house') continue
    if (++n % 9 === 0) {
      yield .1 * n / places.buildings.length
      k = fresh()
    }
    const y = land(x, z)
    if (kind === 'church') church(k, x, y, z, yaw, solids)
    else ({ barn, lave: bigBarn, naust: boathouse })[kind](k, x, y, z, yaw, seed, land, solids)
  }
  yield .1
  const parked = addYards(fresh, places, world, solids)
  yield .2
  const village = yield* homeSteps(places, land, built, halls, chunks)
  yield .85
  nameRuns(places)
  // A terrace and a flagpole for the mountain hut.
  k = fresh()
  const [hx, hz] = places.hut,
    hy = land(hx, hz)
  k.frame(hx, hy, hz, 0.35)
  k.box(0, -1.2, 10.5, 13, 1.5, 7, wood[2], BOARDS, 1.8)
  for (let i = -2; i <= 2; i++) {
    k.box(i * 2.6, 0.75, 11.2, 1.8, 0.07, 0.8, wood[4], BOARDS, 1)
    for (const s of [-0.75, 0.75]) k.box(i * 2.6, 0.55, 11.2 + s, 1.8, 0.05, 0.32, wood[4], BOARDS, 1)
    k.box(i * 2.6, 0.3, 11.2, 0.1, 0.45, 1.5, wood[1], BOARDS, 1)
  }
  k.tube([8.4, 0, 9], [8.4, 9, 9], 0.06, 0.04, white, STEEL, 8)
  // The flag, cross and all, on both sides.
  const cloth = (u0, u1, v0, v1, color, lift) => {
    const at = (u, v) => [8.45 + u * 2.7, 7.0 + v * 1.95 - 0.25 * u, 9 + 0.22 * Math.sin(u * 5)]
    for (let i = 0; i < 6; i++) {
      const a = u0 + ((u1 - u0) * i) / 6,
        c = u0 + ((u1 - u0) * (i + 1)) / 6
      for (const s of [1, -1]) {
        const f = [at(a, v0), at(c, v0), at(c, v1), at(a, v1)].map(([x, y, z]) => [x, y, z + s * (0.01 + lift)])
        k.face(s > 0 ? f : f.reverse(), color, PLAIN, 1)
      }
    }
  }
  const red = hex(0xc4212c),
    navy = hex(0x1c2b57)
  cloth(0, 1, 0, 1, red, 0)
  cloth(0.27, 0.45, 0, 1, white, 0.006)
  cloth(0, 1, 0.375, 0.625, white, 0.006)
  cloth(0.315, 0.405, 0, 1, navy, 0.012)
  cloth(0, 1, 0.4375, 0.5625, navy, 0.012)
  // The gondola: towers, and three stations with a hall each.
  const lift = new Lift(places.lift),
    towers = []
  let mast = 0
  lift.up.forEach((t) => {
    if (t.lip) return
    if (t.station) {
      k = fresh()
      k.range = 900
      station(k, clear[0], built, lift, t, lift.stations.indexOf(t), land, halls)
      return
    }
    if (mast % 4 === 0) k = fresh()
    tower(k, t, ++mast, lift, towers)
  })
  // Trail features: packed-dirt jumps and leaning berms.
  const trail = trailSurface()
  for (const route of places.trails) {
    yield .9
    k = fresh()
    const p = route.points
    let made = 0
    for (const [kind, i, v] of route.features) {
      if (++made % 12 === 0) k = fresh()
      const [x, z] = p[i],
        a = p[Math.min(p.length - 1, i + 2)],
        c = p[Math.max(0, i - 2)],
        yaw = Math.atan2(a[0] - c[0], a[1] - c[1])
      const s = Math.sin(yaw),
        q = Math.cos(yaw)
      const h = (u, w) => land(x + q * u + s * w, z - s * u + q * w)
      k.frame(x, 0, z, yaw)
      const first = k.i.length
      if (kind === 'jump') {
        // Work downhill to uphill to keep the same diagonals under the tyres.
        // Let the toe of the loose fill wander, with both ends buried even
        // where the hillside falls away across the trail.
        const H = v,
          wash = rng(Math.round(x * 251 + z * 719)),
          rows = []
        for (let t = 16; t >= 0; t--) {
          const w = -5.5 + (t / 16) * 15,
            rise = w < 0 ? H * Math.pow(Math.max(0, 1 + w / 5.5), 1.8) : w < 4.2 ? H * (1 - w * 0.03) : H * 0.87 * Math.max(0, 1 - (w - 4.2) / 5.3)
          const half = 1.35 + rise * 0.1,
            left = -half - .96 - .58 * wash(),
            right = half + .96 + .58 * wash(),
            y = t === 0 || t === 16 ? Math.min(h(0, w), h(-half, w), h(half, w)) - .25 : h(0, w) + rise
          rows.push([[left, h(left, w) - .38, w], [-half, y, w], [half, y, w], [right, h(right, w) - .38, w]])
        }
        // Share the lighting normals across the rounded shoulders. The exact
        // tread, both banks and their runouts still form one contact surface.
        k.loft(rows, () => [dirt, DIRT], { closed: false, crease: -1 })
      } else {
        // A berm follows the outside of the bend.
        k.frame(0, 0, 0, 0)
        const rows = []
        for (let t = -6; t <= 6; t++) {
          const j = Math.max(1, Math.min(p.length - 2, i + t)),
            dx = p[j + 1][0] - p[j - 1][0],
            dz = p[j + 1][1] - p[j - 1][1],
            L = Math.hypot(dx, dz) || 1
          const nx = (-dz / L) * v,
            nz = (dx / L) * v,
            e = 1 - Math.pow(Math.abs(t) / 6.2, 2)
          const pt = (o) => [p[j][0] + nx * o, p[j][1] + nz * o]
          const [a0, a1, a2] = [pt(0.5), pt(2.0), pt(3.6)]
          rows.push([[a0[0], land(...a0) - 0.1, a0[1]], [a1[0], land(...a1) - 0.1 + 1.25 * e, a1[1]], [a2[0], land(...a2) - 0.6, a2[1]]])
        }
        for (let t = 0; t < rows.length - 1; t++)
          for (let m = 0; m < 2; m++) {
            const f = [rows[t][m], rows[t][m + 1], rows[t + 1][m + 1], rows[t + 1][m]]
            const [p0, p1, p2] = f,
              up = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2])
            k.face(up < 0 ? f.reverse() : f, m ? hex(0x5b5632) : dirt, DIRT, 2.2)
          }
      }
      trail.add(k, first)
    }
    // Marker posts every hundred metres.
    for (let i = 20; i < p.length - 5; i += 34) {
      const [x, z] = p[i],
        dx = p[i + 1][0] - x,
        dz = p[i + 1][1] - z,
        L = Math.hypot(dx, dz) || 1,
        px = x - (dz / L) * 2.6,
        pz = z + (dx / L) * 2.6
      k.frame(px, land(px, pz), pz, Math.atan2(dx, dz))
      k.box(0, -0.4, 0, 0.09, 1.75, 0.09, wood[4], BOARDS, 1)
      // Reflective bands face the rider coming down the trail.
      const blaze = hex([0x23cbb0, 0x369ade, 0xfa6740][places.trails.indexOf(route)])
      k.box(0, 1, -0.06, 0.34, 0.25, 0.03, blaze, PLAIN, 1)
      k.box(0, 1.09, -0.079, 0.25, 0.07, 0.01, white, PLAIN, 1)
    }
  }
  for (const [course, route] of places.trails.entries())
    yield* mountainPark({ route, course, trail, fresh, land, solids, low: world.low })
  // Jetty, and rings on the landing field.
  k = fresh()
  const shore = (x) => {
    let z = -4700
    while (land(x, z) > 0.4 && z > -5100) z -= 2
    return z
  }
  for (const x of [60, 175, 392]) {
    const z = shore(x)
    k.frame(x, 0.95, z + 5, Math.PI)
    k.box(0, 0, 14, 2.4, 0.16, 30, hex(0x857865), BOARDS, 2)
    for (let q = 0; q < 8; q++) for (const s of [-1.1, 1.1]) k.tube([s, -4, q * 4], [s, 0.75, q * 4], 0.13, 0.12, wood[1], BOARDS, 8)
  }
  k = fresh()
  const deck = hex(0x9b7c56),
    hull = (x, z, yaw, L, W, color, cabin) => {
      k.frame(x, 0, z, yaw)
      const rib = [[-0.5, 0.86, 0.72], [-0.2, 1, 0.7], [0.12, 0.96, 0.74], [0.34, 0.66, 0.84], [0.5, 0.04, 1]]
      for (let i = 0; i < rib.length - 1; i++) {
        const [a, w, h] = rib[i],
          [c, v, g] = rib[i + 1]
        const at = (t, q, r, s) => [[(s * W * q) / 2, r * W * 0.42, t * L], [(s * W * q * 0.62) / 2, -W * 0.16, t * L * 0.96]]
        for (const s of [-1, 1]) {
          const [t0, b0] = at(a, w, h, s),
            [t1, b1] = at(c, v, g, s)
          const f = [b0, b1, t1, t0]
          k.face(s > 0 ? [...f].reverse() : f, color, PLAIN, 2)
          k.face(s > 0 ? f : [...f].reverse(), deck, BOARDS, 1.4)
        }
        k.face([[(-W * w * 0.8) / 2, W * 0.12, a * L], [(-W * v * 0.8) / 2, W * 0.12, c * L], [(W * v * 0.8) / 2, W * 0.12, c * L], [(W * w * 0.8) / 2, W * 0.12, a * L]], deck, BOARDS, 1.4)
      }
      k.face([[(-W * 0.86) / 2, W * 0.3, -L / 2], [(W * 0.86) / 2, W * 0.3, -L / 2], [(W * 0.53) / 2, -W * 0.16, -L * 0.48], [(-W * 0.53) / 2, -W * 0.16, -L * 0.48]], color, PLAIN, 2)
      if (cabin) {
        k.box(0, W * 0.12, -L * 0.12, W * 0.6, W * 0.62, L * 0.26, white, PLAIN, 1)
        k.box(0, W * 0.74, -L * 0.12, W * 0.68, 0.08, L * 0.3, color, PLAIN, 1)
        for (const s of [-1, 1]) k.face([[(-W * 0.26) * s, W * 0.4, -L * 0.12 + (L * 0.131) * s], [W * 0.26 * s, W * 0.4, -L * 0.12 + (L * 0.131) * s], [W * 0.26 * s, W * 0.68, -L * 0.12 + (L * 0.131) * s], [-W * 0.26 * s, W * 0.68, -L * 0.12 + (L * 0.131) * s]], dark, GLASS)
      }
    }
  const paint = [hex(0xb8302a), hex(0xf0ece2), hex(0x2b5578), hex(0x3c6b4c)]
  ;[[60, 5, 0], [175, 7.5, 1], [392, 6, 1]].forEach(([x, L, cabin], i) => {
    const z = shore(x)
    hull(x + 2.6, z - 14, 0.06, L, L * 0.34, paint[i], cabin)
    hull(x - 2.9, z - 8, 3.2, 4.6, 1.6, paint[(i + 2) % 4], 0)
    hull(x + 34 + i * 9, z - 62 - i * 22, 1 + i * 1.7, 6.5, 2.3, paint[(i + 1) % 4], 1)
  })
  for (const o of solids) built.add(o)
  return { chunks, halls, clear, solids, built, towers, lift, trail, parked, village }
}

// Ropes are drawn at least a pixel wide and lose opacity instead of width, so
// they neither vanish nor crawl. `strands` is a list of short straight pieces.
export function ropeMesh(strands, size) {
  const rp = [],
    rq = [],
    re = [],
    ri = []
  for (const [a, c] of strands) {
    const k = rp.length / 3
    for (const [u, w, e] of [[a, c, -1], [a, c, 1], [c, a, 1], [c, a, -1]]) {
      rp.push(u.x, u.y, u.z)
      rq.push(w.x, w.y, w.z)
      re.push(e)
    }
    ri.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
  }
  const rg = new T.BufferGeometry()
  rg.setAttribute('position', new T.Float32BufferAttribute(rp, 3))
  rg.setAttribute('other', new T.Float32BufferAttribute(rq, 3))
  rg.setAttribute('edge', new T.Float32BufferAttribute(re, 1))
  rg.setIndex(ri)
  const ropes = new T.Mesh(
    rg,
    new T.ShaderMaterial({
      uniforms: { ...air, size },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `attribute vec3 other;attribute float edge;uniform vec2 size;varying vec3 P;varying float solid,across;
        void main(){P=position;vec4 p=viewMatrix*vec4(position,1.),q=viewMatrix*vec4(other,1.);
        // Cut off what runs past the eye, or its width goes wild.
        const float N=-.35;if(p.z>N&&q.z<N)p=mix(q,p,(N-q.z)/(p.z-q.z));else if(q.z>N&&p.z<N)q=mix(p,q,(N-p.z)/(q.z-p.z));
        vec4 a=projectionMatrix*p,b=projectionMatrix*q;
        vec2 d=normalize((b.xy/max(b.w,.01)-a.xy/max(a.w,.01))*size+1e-5);
        float px=${2 * ROPE_RADIUS}*projectionMatrix[1][1]*size.y*.5/max(a.w,.05),w=max(px,1.1);solid=min(1.,px/1.1);across=edge;
        // Keep both ropes legible against a bright hillside on approach.
        // Fade the contrast floor away before the distant spans.
        solid=max(solid,.42*(1.-smoothstep(105.,275.,a.w)));
        a.xy+=vec2(-d.y,d.x)*edge*(w+.6)/size*a.w;gl_Position=a;}`,
      fragmentShader: `varying vec3 P;varying float solid,across;${airGLSL}
        void main(){vec3 s=siteLight(P.xz);vec3 c=vec3(.075,.078,.08)*(sunColor*.42*cloudShade(P)+skyColor*.7);
        gl_FragColor=vec4(haze(c,P,cameraPosition),solid*(1.-smoothstep(.55,1.,abs(across))));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }),
  )
  ropes.frustumCulled = false
  ropes.renderOrder = 6
  return ropes
}
// Only rewrite the affected span, and only during vibration or a replay
// seek through it. Each vertex has its neighbour for the screen-space edge.
export function wireMotion(lift, geometry) {
  const { position, other } = geometry.attributes
  const a = new T.Vector3(), b = new T.Vector3()
  const moving = new Set()
  return time => {
    for (const wire of lift.waves) if (lift.waveAt(wire[0].u, time)) moving.add(wire)
    if (!moving.size) return
    for (const wire of moving) {
      for (const o of wire) {
        lift.ripple(o.u, time, a)
        lift.ripple(o.w, time, b)
        for (let j = 0; j < 4; j++) {
          const here = j < 2 ? a : b, there = j < 2 ? b : a
          position.setXYZ(4 * o.index + j, here.x, here.y, here.z)
          other.setXYZ(4 * o.index + j, there.x, there.y, there.z)
        }
      }
      // Four XYZ vertices per contiguous section. A typical strike
      // changes about 4 kB instead of both full 88 kB buffers.
      for (const attr of [position, other]) {
        if (attr.updateRanges.length >= lift.wires.length) {
          attr.clearUpdateRanges()
          attr.addUpdateRange(0, attr.array.length)
        } else attr.addUpdateRange(12 * wire[0].index, 12 * wire.length)
      }
      if (!lift.waveAt(wire[0].u, time)) moving.delete(wire)
    }
    position.needsUpdate = other.needsUpdate = true
  }
}
export async function addResort(scene, world, maps, shadows, progress) {
  const { places } = maps
  const plan = await buildInSlices(resortSteps(places, world), progress),
    { lift } = plan
  world.halls = plan.halls
  // A phone need not look into the lodge from across the terrace.
  if (world.low) for (const H of plan.village.homes) if (H.far) H.far = 60
  const skins = await makeSkins(scene, world, maps, shadows),
    { fleet } = skins
  const parts = plan.chunks
    .filter((c) => c.i.length)
    .map((c) => {
      const mesh = new T.Mesh(release(meshOf(c)), skins.still)
      mesh.matrixAutoUpdate = false
      mesh.userData.range = c.range ?? 4200
      scene.add(mesh)
      shadows.add(mesh, skins.stillShade, 2)
      return mesh
    })
  const panes = plan.clear.map((c) => {
    const mesh = new T.Mesh(release(meshOf(c)), skins.skin({ clear: true }))
    mesh.matrixAutoUpdate = false
    mesh.renderOrder = 8
    mesh.userData.range = 700
    scene.add(mesh)
    return mesh
  })
  parts.push(...panes)
  // The meshes have it all now.
  plan.chunks.length = plan.clear.length = 0
  const cabins = addCabins(scene, lift, skins),
    homes = addHomes(scene, plan.village, skins, plan.built)
  const cycling = bikeContact(planRiders(places, plan.trail, world), places.trails),
    riders = cycling.riders,
    bikes = bikeFleet(scene, skins, riders, world.low)
  // Sheep stand where the grass is good, all along the way down.
  for (const kind of [0, 1]) {
    const flock = (places.sheep ?? []).filter((_, i) => i % 4 === 0 === !!kind),
      one = new Builder()
    sheep(one, kind)
    if (!flock.length) continue
    const { spot, tilt } = fleet(one, flock.length)
    flock.forEach(([x, z, yaw], i) => {
      const s = Math.sin(yaw) * 0.5,
        c = Math.cos(yaw) * 0.5
      spot.setXYZW(i, x, world.height(x, z), z, yaw)
      tilt.setXY(i, Math.atan2(world.height(x - s, z - c) - world.height(x + s, z + c), 1), 0)
    })
    spot.needsUpdate = tilt.needsUpdate = true
  }
  COATS.forEach((coat, i) => {
    const mine = plan.parked.filter((p) => p[4] === i),
      one = new Builder()
    if (!mine.length) return
    car(one, coat)
    const { spot } = fleet(one, mine.length)
    mine.forEach(([x, z, y, yaw], k) => spot.setXYZW(k, x, y, z, yaw))
    spot.needsUpdate = true
  })
  const size = { value: new T.Vector2(1, 1) }
  const rope = ropeMesh(lift.strands, size)
  scene.add(rope)
  const vibrate = wireMotion(lift, rope.geometry)
  function move(time) {
    cabins.move(time)
    vibrate(time)
    homes.move(time)
  }
  move(0)
  // Where to board, for the marker on foot and the button.
  const stops = lift.stations.map((t, i) => ({ x: t.x, z: t.z, level: t.ground, label: ['down to the village', 'up to the ridge', 'up the mountain'][i], k: i }))
  return {
    ...touch(plan, cabins),
    places,
    cycling,
    bikers: t => riders.map(r => ({ ...r.at(t) })),
    skins,
    lift,
    cabins,
    homes,
    built: plan.built,
    size,
    // Across and along, in the frame of a station.
    sideOf(k, x, z) {
      const t = lift.stations[k],
        dx = x - t.x,
        dz = z - t.z,
        c = Math.cos(t.yaw),
        s = Math.sin(t.yaw)
      return [dx * c - dz * s, dx * s + dz * c]
    },
    nearest: (x, z) => stops.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a)),
    stop: (x, z) => stops.find((s) => Math.hypot(s.x - x, s.z - z) < 24),
    move,
    update(camera, time, point, held) {
      const c = scene.userData.size
      if (c) size.value.copy(c)
      move(time)
      bikes(time, camera.position)
      cabins.look(camera)
      homes.update(camera, time, point, held)
      for (const m of parts) m.visible = m.geometry.boundingSphere.center.distanceTo(camera.position) < m.userData.range + m.geometry.boundingSphere.radius
    },
  }
}
// The cabins on the rope: simple ones everywhere, and close to the camera the
// real thing with doors that slide, glass to look through and people inside.
function addCabins(scene, lift, { fleet, flex }) {
  const { body, glass, far, grip, leaf, leafGlass } = cabinParts(),
    near = 9,
    n = lift.count,
    all = Array.from({ length: n }, (_, i) => ({ i }))
  const shade = contactShade(near * 9)
  scene.add(shade.mesh)
  const travelTime = { value: 0 }, motion = flex(guestMotion, { travelTime })
  const crowd = [0, 1, 2].map((k) => fleet(passengers(k), near, { motion })),
    distant = fleet(far, n),
    clamps = fleet(grip, n),
    close = { body: fleet(body, near), glass: fleet(glass, near, { clear: true }) },
    // fleet consumes each builder. Mirror before uploading the originals.
    leaves = [-1, 1].map((e) => ({
      e,
      solid: fleet(e > 0 ? leaf : mirrored(leaf), near),
      pane: fleet(e > 0 ? leafGlass : mirrored(leafGlass), near, { clear: true }),
    })),
    wheels = fleet(bullwheel(), 2),
    ends = [lift.stations[0], lift.stations.at(-1)]
  let clock = 0
  const put = (f, k, c, x = c.x, y = c.y, z = c.z) => {
    f.spot.setXYZW(k, x, y, z, c.yaw)
    f.tilt.setXYZ(k, c.pitch ?? 0, c.sway ?? 0, c.i + 1)
  }
  function move(time) {
    clock = travelTime.value = time
    for (const c of all) {
      lift.cabin(c.i, time, c)
      clamps.spot.setXYZW(c.i, c.x, c.y, c.z, c.yaw)
      clamps.tilt.setXY(c.i, -Math.atan(c.grade), 0)
    }
    clamps.spot.needsUpdate = clamps.tilt.needsUpdate = true
    ends.forEach((t, k) => wheels.spot.setXYZW(k, t.x, t.y + 0.28, t.z, (k ? -1 : -1) * time * (8 / GAUGE)))
    wheels.spot.needsUpdate = true
  }
  const shift = new T.Vector3(), turn = new T.Quaternion()
  let taken = -1
  function look(camera) {
    const eye = camera.position
    for (const c of all) c.away = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z)
    const by = all.filter((c) => c.away < 130 || c.i === taken).sort((a, b) => a.away - b.away).slice(0, near)
    const detailed = new Set(by)
    let k = 0
    for (const c of all) if (!detailed.has(c)) put(distant, k++, c)
    distant.mesh.geometry.instanceCount = k
    shade.mesh.count = 0
    const seats = [0, 0, 0]
    by.forEach((c, j) => {
      put(close.body, j, c)
      put(close.glass, j, c)
      carTurn(c, turn)
      for (const { e, solid, pane } of leaves) {
        const { x, y, z } = leafOffset(c, e, shift).applyQuaternion(turn).add(c)
        put(solid, j, c, x, y, z)
        put(pane, j, c, x, y, z)
      }
      // Keep the same party aboard when the player enters or leaves.
      if (c.party >= 0) {
        put(crowd[c.party], seats[c.party]++, c)
        if (c.away < 22) seatShadows(shade, c, turn)
      }
    })
    shade.flush()
    crowd.forEach((f, i) => (f.mesh.geometry.instanceCount = seats[i]))
    for (const f of [close.body, close.glass, ...leaves.flatMap((l) => [l.solid, l.pane])]) f.mesh.geometry.instanceCount = by.length
    for (const f of [distant, close.body, close.glass, ...crowd, ...leaves.flatMap((l) => [l.solid, l.pane])]) {
      f.mesh.visible = f.mesh.geometry.instanceCount > 0
      f.spot.needsUpdate = f.tilt.needsUpdate = true
    }
  }
  // Where he is in the frame of a cabin: across, along, height over its floor.
  const local = (c, x, y, z) => {
    const dx = x - c.x,
      dz = z - c.z,
      co = Math.cos(c.yaw),
      si = Math.sin(c.yaw)
    return [dx * co - dz * si, dx * si + dz * co, y - c.floor]
  }
  return {
    all,
    move,
    look,
    local,
    take: (i) => (taken = i),
    now: () => clock,
    // Solid all round, except through an open door.
    hit(x, y, z) {
      for (const c of all) {
        if (Math.abs(c.x - x) > 3 || Math.abs(c.z - z) > 3 || y < c.floor - 0.3 || y > c.y + 0.2 || c.i === taken) continue
        if (lift.onCar(c, x, y, z)) return true
      }
      return false
    },
    // The cabin whose doorway he has just walked into.
    entered(x, y, z) {
      return all.find((c) => {
        if (c.door < 0.7 || Math.abs(c.x - x) > 2 || Math.abs(c.z - z) > 2) return false
        const [u, v, h] = local(c, x, y, z)
        return u > -1.15 && u < 0.6 && Math.abs(v) < 0.55 && h > 0 && h < 1.6
      })
    },
    // The best one to send him to at a station: doors open for a while yet.
    next(k, up) {
      const good = all.filter((c) => c.stop === k && c.door > 0.9 && c.leaves > 4 && (up === undefined || up === c.l < lift.loop / 2))
      return good.sort((a, b) => b.leaves - a.leaves)[0]
    },
  }
}
// What a pilot can hit: walls, masts, cabins and the ropes themselves.
export function touch({ built, lift, trail }, cabins = null) {
  const before = [], after = []
  // Reuse the lift's posed body, without its fabric. A gliding forearm
  // can cut a roof even when the pilot's centre never enters its bounds.
  function finishFlyby(run) {
    const count = pilotPose(after, run, 'air', 0, false)
    let first = Infinity
    for (let i = 0; i < count; i++) {
      const a = before[i], b = after[i]
      const hit = built.sweep(a.x, a.y, a.z, b.x, b.y, b.z, true, 0, 0, b.radius)
      if (hit !== null) first = Math.min(first, hit)
    }
    return first
  }
  function collide(x, y, z, eye = false) {
    if (built.hit(x, y, z, eye, true)) return true
    if (!lift.nearLine?.(x, y, z, 0)) return false
    return lift.point(x, y, z, cabins?.now()) || !!cabins?.hit(x, y, z)
  }
  return {
    collide,
    trail,
    // LiftContact owns the complete motion interval. A point test against
    // the previous render pose must not stop a sweep short of the real car.
    offLift: (x, y, z) => !!built.hit(x, y, z, false, true),
    flyby(run, dt) {
      if (run.f.flight < 0.6 || !built.nearBuilding(run.x, run.y, run.z, 1.5 + (run.speed + 12) * dt)) return
      pilotPose(before, run, 'air', 0, false)
      return finishFlyby
    },
    sweep: (x, y, z, u, h, w, below, above) => built.sweep(x, y, z, u, h, w, true, below, above),
    solid: (x, y, z) => !!built.hit(x, y, z, true),
    floor: (x, y, z) => built.under(x, y, z),
    level(x, z, feet) {
      const deck = built.level(x, z, feet)
      // Bridge the narrow gap from the platform to the open step. A foot
      // dropping to the service pit here would fake a high-speed impact.
      if (!cabins || !Number.isFinite(deck) || feet < deck || !lift.nearLine(x, deck, z, 1)) return deck
      for (const c of cabins.all) {
        if (c.door < .7 || c.floor <= deck || c.floor > feet || Math.abs(c.x - x) > 2 || Math.abs(c.z - z) > 2) continue
        const [u, v] = cabins.local(c, x, feet, z)
        if (u > -1.55 && u < .6 && Math.abs(v) < .53) return c.floor
      }
      return deck
    },
    getColliders(x, y, z, radius = 40) {
      return [
        ...built.near(x, z, radius).filter((o) => !o.open && !o.lift).flatMap((o) => {
          const yaw = Math.atan2(o.sin, o.cos)
          if (o.pyramid) {
            const points = [o.x - x, o.top - y, o.z - z]
            for (const [u, v] of [[-o.w, o.d], [o.w, o.d], [o.w, -o.d], [-o.w, -o.d]])
              points.push(o.x - x + u * o.cos + v * o.sin, o.y - y, o.z - z - u * o.sin + v * o.cos)
            return { shape: 'trimesh', vertices: new Float32Array(points),
              indices: new Uint32Array([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 1, 3, 2, 1, 4, 3]) }
          }
          if (!o.ridge) return { x: o.x, y: (o.y + o.top) / 2, z: o.z, hx: o.w, hy: (o.top - o.y) / 2, hz: o.d, yaw }
          if (o.ridge.filled) return gableMesh(o, x, y, z)
          // The mesh gives vertical thickness, the solver wants thickness
          // perpendicular to the slates.
          const { e, rise, hw, thickness = 0.5 } = o.ridge,
            lean = Math.atan(rise / hw),
            u = o.w / 2
          return [-1, 1].map((s) => ({ x: o.x + s * u * o.cos, y: e + rise * (1 - u / hw) + thickness / 2, z: o.z - s * u * o.sin, hx: u / Math.cos(lean), hy: thickness * Math.cos(lean) / 2, hz: o.d, yaw, roll: -s * lean }))
        }),
      ]
    },
  }
}

// A flat crash box would leave the triangular gable open. Only nearby
// buildings need this little solid, in the local frame of the impact.
function gableMesh(o, x, y, z) {
  const { w, d, cos, sin, ridge } = o
  const vertices = []
  for (const v of [d, -d])
    for (const [u, h] of [[-w, o.y], [w, o.y], [w, ridge.e], [0, o.top], [-w, ridge.e]])
      vertices.push(o.x - x + u * cos + v * sin, h - y, o.z - z - u * sin + v * cos)
  const indices = [0, 1, 2, 0, 2, 4, 4, 2, 3, 5, 7, 6, 5, 9, 7, 9, 8, 7]
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5
    indices.push(i, i + 5, j, j, i + 5, j + 5)
  }
  return { shape: 'trimesh', vertices: new Float32Array(vertices), indices: new Uint32Array(indices) }
}
