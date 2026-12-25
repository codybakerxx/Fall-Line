import * as T from 'three'
import { Builder, PAINT, PLAIN, SIGN, STEEL, hex } from './build.js'
import { cells, plaque } from './signs.js'
import { clamp, mix, smooth } from './world.js'
import { Track } from './tracks.js'

// His snowboard: how it looks, how it lies on the snow or turns in the air with
// him on it, the track it cuts and the snow it throws.
const { abs, cos, hypot, max, min, random, sign, sin, PI } = Math
plaque('baker deck', 'BAKER', '#14181d', '#7cc4ee')
plaque('baker base', 'BAKER', '#7cc4ee', '#101418')

const HALF = 0.79, // from the middle to the nose
  HIPS = 0.96
// Along the board: how wide, how high the bend is.
const width = (z) => {
  const u = abs(z) / HALF
  return u > 0.78 ? 0.148 * Math.sqrt(max(0, 1 - ((u - 0.78) / 0.225) ** 2)) : 0.122 + 0.026 * (u / 0.78) ** 2
}
const rise = (z) => 0.012 + 0.115 * max(0, (abs(z) / HALF - 0.72) / 0.28) ** 1.8
function deck() {
  const b = new Builder(),
    black = hex(0x14181d),
    ice = hex(0x7cc4ee),
    n = 30,
    at = (i) => -HALF + (2 * HALF * i) / n
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i), at(i + 1)],
      [w, v] = [width(p), width(q)],
      [y, h] = [rise(p), rise(q)],
      t = 0.013
    b.face([[-w, y + t, p], [-v, h + t, q], [v, h + t, q], [w, y + t, p]], black, PAINT)
    b.face([[w, y, p], [v, h, q], [-v, h, q], [-w, y, p]], ice, PAINT)
    // Steel along both edges.
    b.face([[w, y, p], [w, y + t, p], [v, h + t, q], [v, h, q]], hex(0xb8c0c6), STEEL)
    b.face([[-v, h, q], [-v, h + t, q], [-w, y + t, p], [-w, y, p]], hex(0xb8c0c6), STEEL)
    // Contour lines, like the ones on his suit.
    for (const k of [0.35, 0.62, 0.86])
      for (const e of [-1, 1]) {
        const a = e * w * (k + 0.05 * sin(p * 9 + k * 7)),
          c = e * v * (k + 0.05 * sin(q * 9 + k * 7)),
          d = 0.0035
        b.face([[a - d, y + t + 0.0015, p], [c - d, h + t + 0.0015, q], [c + d, h + t + 0.0015, q], [a + d, y + t + 0.0015, p]], ice, PAINT)
      }
  }
  const word = (name, z, tall, up, turn) => {
    const c = cells[name],
      l = c.wide * tall,
      y = up ? rise(z) + 0.0165 : rise(z) - 0.002
    const p = (u, v) => [v * turn, y + (up ? 1 : -1) * 0.0005, z + u * turn]
    const q = [p(-l / 2, tall / 2), p(l / 2, tall / 2), p(l / 2, -tall / 2), p(-l / 2, -tall / 2)]
    b.decal(up ? q : [p(-l / 2, -tall / 2), p(l / 2, -tall / 2), p(l / 2, tall / 2), p(-l / 2, tall / 2)], c.at, [1, 1, 1], SIGN)
  }
  word('baker deck', 0, 0.12, true, 1)
  word('baker base', 0, 0.21, false, 1)
  // Bindings: base plate, highback, two straps.
  for (const e of [-1, 1]) {
    const z = e * 0.255
    b.box(0.005, 0.025, z, 0.27, 0.018, 0.13, hex(0x23282d), PLAIN)
    b.face([[-0.12, 0.04, z - 0.055], [-0.12, 0.04, z + 0.055], [-0.155, 0.23, z + 0.04], [-0.155, 0.23, z - 0.04]], hex(0x23282d), PLAIN)
    b.face([[-0.12, 0.04, z + 0.055], [-0.12, 0.04, z - 0.055], [-0.155, 0.23, z - 0.04], [-0.155, 0.23, z + 0.04]], hex(0x23282d), PLAIN)
    for (const x of [-0.03, 0.085]) {
      const top = x < 0 ? 0.155 : 0.125
      for (let k = 0; k < 6; k++) {
        const s = (a) => [x, 0.035 + (top - 0.035) * sin((a / 6) * PI), z + 0.075 * cos((a / 6) * PI)]
        const [p, q] = [s(k), s(k + 1)]
        b.face([[p[0] - 0.02, p[1], p[2]], [p[0] + 0.02, p[1], p[2]], [q[0] + 0.02, q[1], q[2]], [q[0] - 0.02, q[1], q[2]]].reverse(), ice, PLAIN)
      }
    }
  }
  return b
}

const up = new T.Vector3(),
  ahead = new T.Vector3(),
  side = new T.Vector3(),
  frame = new T.Matrix4(),
  turn = new T.Quaternion(),
  Y = new T.Vector3(0, 1, 0),
  X = new T.Vector3(1, 0, 0),
  Z = new T.Vector3(0, 0, 1)
// A frame with -z along `yaw` and y as near to (nx, ny, nz) as can be.
function lie(q, yaw, nx, ny, nz) {
  up.set(nx, ny, nz).normalize()
  ahead.set(sin(yaw), 0, -cos(yaw)).addScaledVector(up, -(sin(yaw) * up.x - cos(yaw) * up.z)).normalize()
  side.crossVectors(ahead, up)
  return q.setFromRotationMatrix(frame.makeBasis(side, up, ahead.negate()))
}
// Where the root of the pilot is and how it is turned: hips over the board.
export function poise(run, q, at) {
  const { b, sole } = run
  if (b.air) {
    // Off the slope he left, slowly level, and onto the one he comes down to.
    const k = smooth(0, 0.55, b.air),
      g = run.ride,
      left = clamp(run.height / 6),
      x = sole.x + b.vx * 0.3,
      z = sole.z + b.vz * 0.3,
      o = b.meet ?? (b.meet = { nx: 0, ny: 1, nz: 0 })
    g.normal(o, x, z, 0.8)
    const w = (1 - left) * k,
      nx = b.tilt[0] * (1 - k) + o.nx * w,
      ny = b.tilt[1] * (1 - k) + mix(k, o.ny, w),
      nz = b.tilt[2] * (1 - k) + o.nz * w
    const way = Math.atan2(b.vx, -b.vz)
    lie(q, way, nx, ny, nz)
    up.set(0, 1, 0).applyQuaternion(q)
    const pivot = 0.85 * smooth(0, 0.18, b.air)
    at.set(sole.x, sole.y, sole.z).addScaledVector(up, pivot)
    q.multiply(turn.setFromAxisAngle(X, b.flip)).multiply(turn.setFromAxisAngle(Y, -(sole.yaw - way)))
    up.set(0, HIPS - pivot, 0).applyQuaternion(q)
    return at.add(up)
  }
  const v = hypot(b.vx, b.vz),
    lean = b.rail ? 0 : b.edge * mix(0.25, 0.78, smooth(2, 13, v)) + 0.12 * b.wobble * sin(b.time * 15)
  lie(q, sole.yaw, b.nx, b.ny, b.nz)
  // Scraping to a stop he sits back against the hill.
  const heel = b.rail ? 0 : -b.brake * 0.42 * smooth(0.5, 3, v)
  q.multiply(turn.setFromAxisAngle(Z, -(lean + heel)))
  // In loose snow he sits back and the tip of the board comes up out of it,
  // whichever end that is.
  const first = v > 1 && b.vx * sin(sole.yaw) - b.vz * cos(sole.yaw) < 0 ? -1 : 1
  b.tip = mix(b.tip ?? first, first, 0.2)
  if (!b.rail) q.multiply(turn.setFromAxisAngle(X, b.tip * b.deep * mix(0.05, 0.12, smooth(2, 11, v))))
  up.set(0, 1, 0).applyQuaternion(q)
  at.set(sole.x, sole.y, sole.z).addScaledVector(up, HIPS)
  at.y += (b.ripple ?? 0) - b.sink + 0.05 * b.deep
  return at
}
// What stance.js needs to bend him.
export function posture(run) {
  const { b } = run,
    v = hypot(b.vx, b.vz)
  return {
    crouch: b.crouch,
    give: b.air ? 0 : (b.ripple ?? 0),
    edge: b.rail ? 0 : b.edge,
    air: smooth(0, 0.25, b.air),
    grab: b.grab,
    held: b.air ? b.held : 0,
    wind: b.air ? 0 : b.wind * b.load,
    spin: b.air ? b.spinning : 0,
    brake: b.brake,
    slide: b.rail ? smooth(0.5, 1.3, abs(b.turn)) : 0,
    wobble: b.wobble,
    tuck: b.tuck,
    time: b.time,
    speed: v,
    back: v > 1 && b.vx * sin(run.yaw) - b.vz * cos(run.yaw) < 0,
  }
}

export function addKit(scene, skins, { park, dust, ink }, height, low) {
  const board = skins.fleet(deck(), 1),
    track = new Track(low ? 420 : 1100, ink),
    e = new T.Euler(),
    p = new T.Vector3()
  board.mesh.visible = false
  scene.add(track.mesh)
  let since = 0,
    gap = true,
    last = null,
    owed = 0
  return {
    track,
    // Under the feet of the pilot, however he is turned.
    show(root, on) {
      board.mesh.visible = on
      if (!on) return
      e.setFromQuaternion(root.quaternion, 'YXZ')
      p.set(0, -HIPS, 0).applyQuaternion(root.quaternion).add(root.position)
      board.spot.setXYZW(0, p.x, p.y, p.z, e.y)
      board.tilt.setXYZ(0, e.x, e.z, 0)
      board.spot.needsUpdate = board.tilt.needsUpdate = true
    },
    reset() {
      gap = true
      last = null
    },
    // One step of the ride: a bit more track, a bit more snow in the air.
    ride(run, time, dt) {
      const { b, sole } = run
      if (!b || b.air || b.rail) {
        if (b && last) {
          track.add(...last, 0, 0)
          last = null
        }
        gap = true
        return
      }
      const v = hypot(b.vx, b.vz),
        soft = b.deep,
        s = sin(sole.yaw),
        c = cos(sole.yaw),
        aslant = min(1, max(abs(sin(b.slip)) * smooth(1, 5, v), b.brake * smooth(0.5, 3, v)))
      since += v * dt
      if (since > (soft > 0.5 ? 0.34 : 0.5) || gap) {
        since = 0
        const dx = v > 0.5 ? b.vx / v : s,
          dz = v > 0.5 ? b.vz / v : -c
        // Deep and round in powder, a pencil line when it carves, a wide scrape when it skids.
        const wide = mix(mix(mix(0.36, 0.17, abs(b.edge)), 1.35, aslant), mix(1.05, 1.9, aslant), soft),
          deep = mix(clamp(0.16 + 0.5 * abs(b.edge) - 0.15 * aslant, 0.12, 0.62), 1, soft)
        last = [sole.x, height(sole.x, sole.z) + park.over(sole.x, sole.z), sole.z, dx, dz, b.nx, b.ny, b.nz, wide]
        if (gap) track.add(...last, 0, 0)
        gap = false
        track.add(...last, deep, 0)
      }
      // The end of it is always under the board, not somewhere behind.
      const lead = 0.45,
        dx = v > 0.5 ? b.vx / v : s,
        dz = v > 0.5 ? b.vz / v : -c,
        x = sole.x + dx * lead,
        z = sole.z + dz * lead
      track.tip(x, height(x, z) + park.over(x, z), z, dx, dz, b.nx, b.ny, b.nz, last[8] * mix(1, 0.7, soft), mix(clamp(0.16 + 0.5 * abs(b.edge), 0.12, 0.62), 0.9, soft))
      // Grains by the second: more of them the harder he scrapes and the deeper it is.
      const plume = soft * smooth(3, 11, v),
        rate = (b.scrape * (70 + 300 * soft) * smooth(2, 9, v) + 200 * plume) * (low ? 0.4 : 1)
      owed = min(12, owed + rate * dt)
      const out = -(sign(b.edge) || 1)
      while (owed >= 1) {
        owed--
        // Off the edge on a run. In deep snow most of it comes up behind the tail,
        // where it does not hide the board.
        const tail = random() < soft * 0.75,
          u = tail ? -(b.tip ?? 1) * (0.85 + 0.6 * random()) : (random() - 0.55) * 1.5,
          far = 0.12 + 0.25 * random(),
          kick = (0.8 + 2.6 * random()) * (0.5 + 0.09 * v) * (0.45 + b.scrape),
          big = clamp(mix(0.12 + 0.35 * random(), 0.45 + 0.55 * random(), soft))
        dust.puff(time, sole.x + s * u + c * out * far, sole.y + 0.06 + (b.ripple ?? 0), sole.z - c * u + s * out * far, b.vx * (0.42 - 0.14 * soft) + c * out * kick, 0.7 + kick * (0.4 + 0.5 * random()) + plume * (0.4 + 1.5 * random()) * (0.6 + abs(b.edge)), b.vz * (0.42 - 0.14 * soft) + s * out * kick, big)
      }
    },
    // Down out of the air, or over on his face.
    burst(run, time, k) {
      const { sole } = run,
        n = Math.round((low ? 10 : 30) * k)
      for (let i = 0; i < n; i++) {
        const a = random() * 2 * PI,
          v = 1 + 3 * random() * k
        dust.puff(time, sole.x + 0.4 * cos(a), sole.y + 0.05, sole.z + 0.4 * sin(a), run.b.vx * 0.3 + v * cos(a), 0.8 + 2.4 * random() * k, run.b.vz * 0.3 + v * sin(a), 0.3 + 0.6 * random())
      }
    },
    flush: () => track.flush(),
  }
}
