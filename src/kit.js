import * as T from 'three'
import { Builder, PAINT, PLAIN, SIGN, STEEL, hex } from './build.js'
import { cells, plaque } from './signs.js'
import { clamp, mix, smooth } from './world.js'
import { Track } from './tracks.js'

// His snowboard, his skis and poles: how they look, how it lies on the snow or turns in the air with
// him on it, the track it cuts and the snow it throws.
const { abs, cos, hypot, max, min, random, sign, sin, PI } = Math
plaque('baker deck', 'BAKER', '#101318', '#5f86ea')
plaque('baker base', 'BAKER', '#1c3fae', '#e8eefb')
const COBALT = 0x1c3fae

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
    ice = hex(COBALT),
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

// A twin-tipped ski, 1.76 m long and narrow in the middle, with the binding and
// the hard boot that stays in it.
const LONG = 0.88
const waist = (z) => {
  const u = z / LONG,
    e = abs(u),
    w = 0.0455 + (u < 0 ? 0.0165 : 0.0125) * min(1, e / 0.8) ** 2
  return e > 0.8 ? w * Math.sqrt(max(0, 1 - ((e - 0.8) / 0.204) ** 2.2)) : w
}
const curve = (z) => 0.008 + (z < 0 ? 0.125 : 0.07) * max(0, (abs(z) / LONG - 0.74) / 0.26) ** 1.9
function ski(side) {
  const b = new Builder(),
    black = hex(0x101318),
    blue = hex(COBALT),
    steel = hex(0xaeb6bd),
    n = 34,
    at = (i) => -LONG + (2 * LONG * i) / n
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i), at(i + 1)],
      [w, v] = [waist(p), waist(q)],
      [y, h] = [curve(p), curve(q)],
      t = 0.012,
      top = abs((p + q) / 2) > 0.5 ? blue : black
    b.face([[-w, y + t, p], [-v, h + t, q], [v, h + t, q], [w, y + t, p]], top, PAINT)
    b.face([[w, y, p], [v, h, q], [-v, h, q], [-w, y, p]], blue, PAINT)
    b.face([[w, y, p], [w, y + t, p], [v, h + t, q], [v, h, q]], steel, STEEL)
    b.face([[-v, h, q], [-v, h + t, q], [-w, y + t, p], [-w, y, p]], steel, STEEL)
    // One light line along the outside.
    const a = side * w * 0.66,
      c = side * v * 0.66,
      d = 0.0032
    if (abs(p) < 0.7) b.face([[a - d, y + t + 0.0014, p], [c - d, h + t + 0.0014, q], [c + d, h + t + 0.0014, q], [a + d, y + t + 0.0014, p]], hex(0x7f9ff0), PAINT)
  }
  const dark = hex(0x1b1f25),
    grey = hex(0x3a4048)
  b.box(0, 0.045, -0.225, 0.062, 0.05, 0.085, dark, PLAIN)
  b.box(0, 0.052, 0.175, 0.06, 0.062, 0.1, dark, PLAIN)
  b.box(0, 0.036, -0.02, 0.058, 0.03, 0.34, grey, PLAIN)
  // The boot: a shell round the foot, a cuff round the shin that leans ahead.
  const shell = [[-0.212, 0.03, 0.06, 0.0], [-0.2, 0.05, 0.095, 0], [-0.15, 0.058, 0.125, 0], [-0.08, 0.057, 0.16, 0], [-0.02, 0.056, 0.2, 0], [0.05, 0.055, 0.21, 0], [0.11, 0.05, 0.2, 0], [0.135, 0.032, 0.16, 0]]
  const round = [[-1, 0], [-1, 0.45], [-0.82, 0.8], [-0.4, 1], [0.4, 1], [0.82, 0.8], [1, 0.45], [1, 0]]
  b.loft(shell.map(([z, w, h]) => round.map(([x, y]) => [x * w, 0.055 + y * (h - 0.055), z])), (r) => [r % 2 ? dark : hex(0x14171c), PAINT], { crease: 0.4 })
  for (const [z, y] of [[-0.11, 0.135], [-0.05, 0.17]]) b.box(side * 0.03, y, z, 0.062, 0.014, 0.02, steel, STEEL)
  const cuff = [[0.17, 0.056, 0.074, 0.03], [0.24, 0.06, 0.08, 0.012], [0.31, 0.062, 0.084, -0.008]]
  b.loft(cuff.map(([y, w, d, z]) => Array.from({ length: 10 }, (_, i) => [w * cos((i / 10) * 2 * PI), y, z - d * sin((i / 10) * 2 * PI)])), () => [dark, PAINT], { closed: true, crease: 0.4 })
  return b
}
// From the grip down to the tip.
const POLE = 1.14
function pole() {
  const b = new Builder(),
    blue = hex(COBALT),
    dark = hex(0x14171c)
  b.lathe(0, 0, 0, [[0.012, 0.1], [0.018, 0.09], [0.0165, 0.02], [0.018, -0.03], [0.012, -0.04]].reverse(), dark, PLAIN, 8)
  b.lathe(0, 0, 0, [[0.0035, -POLE], [0.005, -POLE + 0.05], [0.0085, -0.5], [0.009, -0.035]], hex(0x7d868f), PAINT, 7)
  b.lathe(0, 0, 0, [[0.0092, -0.42], [0.0096, -0.2]], blue, PAINT, 7)
  b.lathe(0, 0, 0, [[0.012, -POLE + 0.05], [0.046, -POLE + 0.062], [0.046, -POLE + 0.068], [0.012, -POLE + 0.085]], dark, PLAIN, 10)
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
    // What he stands on is tipped a little further than he is himself.
    lean = b.rail ? 0 : b.lean * 1.08 + 0.12 * b.wobble * sin(b.time * 15)
  lie(q, sole.yaw, b.nx, b.ny, b.nz)
  q.multiply(turn.setFromAxisAngle(Z, -lean))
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
    v = hypot(b.vx, b.vz),
    back = v > 1 && b.vx * sin(run.yaw) - b.vz * cos(run.yaw) < 0,
    air = smooth(0, 0.25, b.air)
  let rel = v > 1 && !b.air ? Math.atan2(b.vx, -b.vz) - run.yaw - (back ? PI : 0) : 0
  rel -= 2 * PI * Math.round(rel / (2 * PI))
  return {
    gear: b.gear,
    crouch: b.crouch,
    give: b.air ? 0 : (b.ripple ?? 0),
    edge: b.rail ? 0 : b.edge * (back ? -1 : 1),
    lean: b.rail || b.air ? 0 : b.lean,
    rel,
    air,
    airtime: b.air || 9,
    rise: b.air ? min(1, 0.35 + (b.jumped ?? 0)) * (b.popped ? 1 : 0) : 0,
    reach: b.reach,
    load: b.air ? 0 : b.load,
    stroke: b.stroke ? { u: min(1, b.stroke.t / (b.gear === 'ski' ? 0.74 : 0.86)), side: b.stroke.side } : null,
    plant: b.plant,
    grab: b.grab,
    tweak: b.tweak,
    held: b.air ? b.held : 0,
    wind: b.air ? 0 : b.wind * b.load,
    spin: b.air ? b.spinning : 0,
    brake: b.brake,
    slide: b.rail ? smooth(0.5, 1.3, abs(b.turn)) : 0,
    wobble: b.wobble,
    tuck: b.tuck,
    time: b.time,
    speed: v,
    back,
  }
}

export function addKit(scene, skins, { park, dust, ink }, height, low) {
  const board = skins.fleet(deck(), 1),
    pair = [ski(-1), ski(1)].map((b) => skins.fleet(b, 1)),
    poles = skins.fleet(pole(), 2),
    fleets = [board, ...pair, poles],
    track = new Track(low ? 420 : 1100, ink),
    e = new T.Euler(),
    p = new T.Vector3(),
    q = new T.Quaternion(),
    r = new T.Quaternion(),
    d = new T.Vector3()
  for (const f of fleets) f.mesh.visible = false
  // Plain shapes of the same size, for the shadow that he throws himself.
  const slab = (w, l) => new T.Mesh(new T.BoxGeometry(w, 0.03, l)),
    shades = [slab(0.27, 1.5), slab(0.1, 1.72), slab(0.1, 1.72), slab(0.03, POLE), slab(0.03, POLE)]
  scene.add(track.mesh)
  let since = 0,
    gap = true,
    last = null,
    before = null,
    owed = 0,
    kind = 0
  const place = (fleet, i, at, turned) => {
    e.setFromQuaternion(turned, 'YXZ')
    fleet.spot.setXYZW(i, at.x, at.y, at.z, e.y)
    fleet.tilt.setXYZ(i, e.x, e.z, 0)
    fleet.spot.needsUpdate = fleet.tilt.needsUpdate = true
  }
  // Something fixed to a frame: `o` is where and how, as stance.js says it.
  const fix = (fleet, frame_, at, o) => {
    e.set(o.pitch, -o.yaw, -o.roll, 'YXZ')
    q.copy(frame_).multiply(r.setFromEuler(e))
    p.set(o.x, o.y, o.z).applyQuaternion(frame_).add(at)
    place(fleet, 0, p, q)
    const shade = shades[fleets.indexOf(fleet)]
    shade.position.copy(p)
    shade.quaternion.copy(q)
  }
  const down = new T.Vector3(0, -1, 0),
    hand = new T.Vector3()
  return {
    track,
    shades,
    // On his feet, or on his back when he walks. `pilot` has just been posed.
    show(pilot, how, gear) {
      const { root, joints, pose } = pilot,
        skis = gear === 'ski'
      board.mesh.visible = !!how && !skis
      pair[0].mesh.visible = pair[1].mesh.visible = !!how && skis
      poles.mesh.visible = skis && how === 'ride'
      shades.forEach((m, i) => (m.visible = fleets[min(i, 3)].mesh.visible))
      if (!how) return
      if (how === 'back') {
        joints.Torso.updateWorldMatrix(true, false)
        joints.Torso.matrixWorld.decompose(hand, turn, p)
        // Upright behind the rucksack: a board in one piece, skis as an A.
        const back = turn.clone(),
          at = hand.clone()
        if (!skis) fix(board, back.multiply(new T.Quaternion().setFromAxisAngle(X, PI / 2)), at, { x: 0, y: -0.03, z: -0.215, pitch: 0, yaw: 0.2, roll: 0 })
        else
          pair.forEach((f, i) => {
            const s = i * 2 - 1
            fix(f, i ? back : back.multiply(new T.Quaternion().setFromAxisAngle(X, PI / 2)), at, { x: s * 0.175, y: 0.05, z: -0.22, pitch: 0, yaw: -s * 0.12, roll: s * 1.35 })
          })
        return
      }
      if (!skis) return fix(board, root.quaternion, root.position, pose.deck)
      pair.forEach((f, i) => fix(f, root.quaternion, root.position, pose.skis[i]))
      // A pole runs through each fist and back along him. Its tip stays out of
      // the snow, unless he plants it.
      root.updateWorldMatrix(true, true)
      for (let i = 0; i < 2; i++) {
        const joint = joints[i ? 'GloveR' : 'GloveL']
        hand.set(0, -0.075, 0).applyMatrix4(joint.matrixWorld)
        const [x, y, z] = pose.poles[i]
        d.set(x, y, z).normalize().applyQuaternion(root.quaternion)
        const room = hand.y - (height(hand.x + d.x * POLE, hand.z + d.z * POLE) + 0.02)
        if (-d.y * POLE > room) {
          const drop = clamp(room / POLE, -0.2, 0.98),
            flat = hypot(d.x, d.z) || 1e-6,
            k = Math.sqrt(1 - drop * drop) / flat
          d.set(d.x * k, -drop, d.z * k)
        }
        place(poles, i, hand, q.setFromUnitVectors(down, d))
        shades[3 + i].position.copy(hand).addScaledVector(d, POLE / 2)
        shades[3 + i].quaternion.setFromUnitVectors(Z, d)
      }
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
        const two = b.gear === 'ski' && aslant < (kind ? 0.62 : 0.42) && soft < 0.6 ? 1 : 0,
          full = two ? 0.52 : mix(mix(mix(0.36, 0.17, abs(b.edge)), 1.35, aslant), mix(1.05, 1.9, aslant), soft),
          deep = mix(clamp(0.16 + 0.5 * abs(b.edge) + 0.3 * aslant, 0.12, 0.62), 1, soft),
          // From two lines to one broad scrape is a new track, laid from where the
          // old one ends. It gets wider or narrower over a few paces.
          other = last && two !== kind,
          wide = two || !last ? full : other ? 0.6 : last[8] + clamp(full - last[8], -0.3, 0.22)
        last = [sole.x, height(sole.x, sole.z) + park.over(sole.x, sole.z), sole.z, dx, dz, b.nx, b.ny, b.nz, wide]
        kind = two
        if (other) track.add(...before, 0, before.kind)
        if (other) track.add(...before.slice(0, 8), wide, 0, kind)
        if (gap) track.add(...last, 0, kind)
        before = last
        before.kind = kind
        gap = false
        track.add(...last, deep, kind)
      }
      // The end of it is always under the board, not somewhere behind.
      const lead = 0.45,
        dx = v > 0.5 ? b.vx / v : s,
        dz = v > 0.5 ? b.vz / v : -c,
        x = sole.x + dx * lead,
        z = sole.z + dz * lead
      track.tip(x, height(x, z) + park.over(x, z), z, dx, dz, b.nx, b.ny, b.nz, last[8] * mix(1, 0.7, soft), mix(clamp(0.16 + 0.5 * abs(b.edge) + 0.3 * aslant, 0.12, 0.62), 0.9, soft), kind)
      // Grains by the second: more of them the harder he scrapes and the deeper it is.
      const plume = soft * smooth(3, 11, v),
        // An edge that is pressed into a groomed run lifts a fan of snow off it.
        fan = (1 - soft) * clamp(b.scrape * 1.25 - 0.18) * smooth(3, 11, v),
        rate = (b.scrape * (60 + 300 * soft) * smooth(2, 9, v) + 200 * plume + 480 * fan) * (low ? 0.7 : 1)
      owed = min(16, owed + rate * dt)
      const out = -(sign(b.edge) || 1)
      while (owed >= 1) {
        owed--
        // Off the edge on a run. In deep snow most of it comes up behind the tail,
        // where it does not hide the board.
        const tail = random() < soft * 0.75,
          u = tail ? -(b.tip ?? 1) * (0.85 + 0.6 * random()) : (random() - 0.55) * 1.5,
          far = 0.12 + 0.25 * random(),
          cloud = random() < 0.45 + 0.3 * fan && fan > 0.05,
          kick = (0.8 + 2.6 * random()) * (0.5 + 0.09 * v) * (0.45 + b.scrape),
          big = cloud ? 0.5 + 0.5 * random() * fan : clamp(mix(0.12 + 0.35 * random(), 0.45 + 0.55 * random(), soft))
        dust.puff(time, sole.x + s * u + c * out * far, sole.y + 0.06 + (b.ripple ?? 0), sole.z - c * u + s * out * far, b.vx * (0.42 - 0.14 * soft + 0.14 * fan) + c * out * kick, 0.7 + min(2.7, kick * (0.4 + (0.5 + 0.35 * fan) * random())) + plume * (0.4 + 1.5 * random()) * (0.6 + abs(b.edge)), b.vz * (0.42 - 0.14 * soft + 0.14 * fan) + s * out * kick, big)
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
