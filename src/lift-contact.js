import { Quaternion, Vector3, Euler } from 'three'
import { bodyPitch, bodyRoll, launch, MAX_BANK } from './flight.js'
import { axle, radius } from './bikes.js'
import { poise } from './kit.js'
import { clamp, mix, smooth } from './world.js'

// Keep old and new poses, not just the centre of the pilot. Rolling an arm
// across a rope or inflating the sail into it can happen at zero ground speed.
const q = new Quaternion(), wing = new Quaternion(), root = new Vector3(), a = new Euler()
const labels = {
  cable: 'Caught the gondola cable', cabin: 'Hit a gondola cabin', hanger: 'Hit the cabin hanger',
  grip: 'Hit a cable grip', station: 'Hit the lift station', tower: 'Hit a lift tower',
}
export function pose(points, r, mode, time, sail) {
  const air = mode === 'air', f = air ? r.f : null, board = mode === 'board'
  const prone = f?.flight ?? (mode === 'flop' ? 1 : 0)
  const wide = f?.spread || 0
  let n = 0
  if (board) poise(r, q, root)
  else {
    const d = r.nudge || 0
    root.set(r.x + d * Math.sin(r.yaw), (r.contactY ?? r.y) + (r.lift || 0), r.z - d * Math.cos(r.yaw))
    q.setFromEuler(a.set(f ? bodyPitch(f) : r.leap?.loop ?? r.tumble?.loop ?? 0,
      -r.yaw, f ? -bodyRoll(f) : -(r.leap?.roll || 0), 'YXZ'))
  }
  function add(x, h, z, radius, fabric = false) {
    const p = points[n] ??= new Vector3()
    p.set(x, h, z)
    if (fabric) p.applyQuaternion(wing)
    p.applyQuaternion(q).add(root)
    p.radius = radius
    p.fabric = fabric
    p.link = -1
    n++
  }
  if (mode === 'bike') {
    const b = r.bike
    // Rotate the two wheels, bars and rider around the same centre of
    // mass as the bike rig. An inverted landing can catch a cable by tyre.
    q.setFromEuler(a.set(b.pitch, b.yaw, b.lean, 'YXZ'))
    root.set(0, .87, 0).applyQuaternion(q).add(b)
    q.setFromEuler(a.set(b.pitch + b.flip, b.yaw + b.spin, b.lean, 'YXZ'))
    add(0, .57 - .1 * b.crouch, .21, .19)
    add(0, .32, -.03, .25)
    add(0, .05, -.24, .23)
    add(0, -.4, -.13, .19)
    for (const sign of [-1, 1]) {
      add(.34 * sign, .13, .32, .105)
      add(0, radius - .87, axle * sign, radius * .83)
    }
    return n
  }
  const bent = board ? .19 : mode === 'tumble' || mode === 'flop' ? .49 : 0
  const side = .23 + .045 * wide
  add(0, -bent, 0, side)
  add(0, .32 * (1 - prone) - bent, -.32 * prone, side)
  add(0, .62 * (1 - prone) - bent, -.62 * prone, .193)
  add(0, -.36 * (1 - prone) - bent * .45, .36 * prone, .204)
  add(0, -.715 * (1 - prone) - bent * .2, .76 * prone, .168)
  if (air) for (const sign of [-1, 1]) {
    for (const s of [.38, .61, .81]) add(sign * s * wide, .2 * (1 - prone), -.34 * prone, .139)
    add(.225 * sign * wide, 0, .68 * prone, .132)
  }
  if (board) {
    // Sweep the entire base including the noses. Skis have two tracks.
    const ski = r.gear === 'ski', l = ski ? .9 : .77
    for (const x of (ski ? [-.16, .16] : [0])) {
      add(x, -.88, -l, ski ? .082 : .13)
      add(x, -.88, l, ski ? .082 : .13)
      points[n - 1].link = n - 2
    }
  }
  if (sail && f) {
    // Same line stretch, span and chord as canopy.js, including the gathered
    // phase. Span stations overlap along the swept arch and both hems.
    const taut = smooth(0, .56, f.chute), open = smooth(.24, 1, f.chute)
    const xScale = .028 + .972 * open, yScale = .15 + .85 * taut, zScale = .095 + .905 * open ** .67
    const acro = clamp(f.stuntRate * .18, -1, 1) * smooth(.94, 1, f.chute)
    const flip = smooth(0, .00005, 1 - Math.cos(f.loop))
    const steer = clamp(f.bank / MAX_BANK / .78 + acro * (1 - flip), -1, 1)
    const trim = clamp(f.trim + acro * flip, -1, 1)
    wing.setFromEuler(a.set(-.028 + .015 * Math.sin(time * 2.1) + open * (.105 * Math.max(0, trim) + .127 * Math.min(0, trim)),
      open * steer * .095, open * (-steer * .093 + .013 * Math.sin(time * 1.74)), 'YXZ'))
    const fabric = n
    for (let i = -8; i <= 8; i++) {
      const u = i / 8, w = u * u, x = u * (3.99 - .34 * w) * xScale
      for (let j = 0; j <= 6; j++) {
        const t = j / 6
        const h = 5.66 - 1.06 * w - .29 * w ** 3 + .18 * Math.sin(t * Math.PI) ** .58 + .09 * t
        const z = ((t - .55) * (2.95 - .83 * w) + .21 * w) * zScale + (1 - taut) * .67
        add(x, h * yScale, z, .135 + .219 * open, true)
      }
    }
    // From each shoulder to the front/rear attachment groups. Each line
    // is one continuously swept segment, even if both ends miss the rope.
    for (const sign of [-1, 1]) for (const row of [1, 4]) {
      const riser = n
      add(sign * .104, .46, row === 1 ? .008 : .05, .035)
      for (const rib of [1, 3, 4, 6, 8]) {
        const pin = points[fabric + (8 + rib * sign) * 7 + row]
        const end = points[n++] ??= new Vector3()
        end.copy(pin)
        end.radius = .013
        end.link = riser
        end.fabric = true
      }
    }
  }
  return n
}

export class LiftContact {
  constructor(lift) {
    this.lift = lift
    this.old = []
    this.next = []
    this.clear()
  }
  clear() {
    this.lift.react(null)
    this.last = -Infinity
    this.crash = null
    this.active = false
  }
  begin(run, time, dt) {
    const { mode, x, y, z } = run
    this.active = mode !== 'ride' && mode !== 'chair' && mode !== 'crashed' &&
      this.lift.nearLine(x, y, z, 8 + (run.speed + 12) * dt)
    this.crash = null
    if (!this.active) return
    this.mode = mode
    this.x = x
    this.y = run.contactY ?? y
    this.z = z
    this.sail = mode === 'air' && run.f.chute > .008
    this.parts = this.lift.near(x, y, z, (this.sail ? 8 : mode === 'board' || mode === 'bike' ? 2.2 : 1.65) + (run.speed + 12) * dt, time)
    if (!this.parts.length) {
      this.active = false
      return
    }
    this.count = pose(this.old, run, mode, time - dt, this.sail)
  }
  end(r, time, dt) {
    if (!this.active) return
    const mode = this.mode
    const air = mode === 'air', board = mode === 'board'
    const bike = mode === 'bike' && r.bike
    if ((air && !r.f) || (board && !r.b) || (mode === 'bike' && !bike)) return
    const count = Math.min(this.count, pose(this.next, r, mode, time, this.sail))
    let best
    for (let i = 0; i < count; i++) {
      const p = this.next[i], prev = this.old[i]
      if (prev.fabric !== p.fabric) continue
      const h = p.link < 0 ? this.lift.strike(prev, p, time, p.radius, dt, this.parts)
        : this.lift.strike(this.old[p.link], this.next[p.link], time, p.radius, dt, this.parts, prev, p)
      if (!h || h.speed <= .001 || (best && h.t >= best.t)) continue
      // The existing floor solver carries boots across ramps and thresholds.
      if (mode === 'walk' && h.py < r.y - .46 && h.kind === 'station' &&
        (h.part === 'pit' || h.part === 'platform' || h.part === 'ramp')) continue
      if (!air && h.ny > .72 && h.py < r.y - .49 && !r.b?.air && !bike?.air && mode !== 'hop') continue
      if (mode === 'walk') {
        // Stair snapping changes height discontinuously at walking speed.
        // Only real approach speed can knock someone off their feet.
        h.speed = Math.min(h.speed, Math.hypot(r.x - this.x, r.z - this.z) / dt + Math.hypot(h.vx, h.vy, h.vz))
      }
      best = h
      h.fabric = p.fabric
      h.line = p.fabric && p.link >= 0
    }
    if (!best) return
    const h = best
    const bodyY = r.contactY ?? r.y
    const vx = (r.x - this.x) / dt - h.vx, vy = (bodyY - this.y) / dt - h.vy, vz = (r.z - this.z) / dt - h.vz
    const speed = Math.hypot(vx, vy, vz)
    const fatal = r.mode === 'crashed' || h.fabric || (bike ? !bike.safe && h.speed > 6.5 : air || board ?
      h.speed > 4.4 && (h.speed > .17 * speed || h.speed > 10) : h.speed > 8)
    const tap = time - this.last > .16 && h.speed > .65
    if (tap || fatal) {
      this.lift.react(h)
      this.last = time
    }
    if (fatal) {
      // Locate the hips at the same fraction as the first body or sail probe.
      r.x = mix(this.x, r.x, h.t)
      r.y = mix(this.y, bodyY, h.t)
      r.z = mix(this.z, r.z, h.t)
      r.contactY = null
      this.crash = h
      const reason = labels[h.kind] ?? 'Hit the gondola'
      if (bike) {
        Object.assign(bike, { x: r.x, y: r.y - .96, z: r.z, crash: reason })
        r.bikeCrash(reason)
      } else if (board) {
        Object.assign(r.sole, { x: r.x, y: r.y - .96, z: r.z })
        r.wipeOut(reason)
      } else {
        if (air) r.f.time = Math.max(0, r.f.time - dt * (1 - h.t))
        else r.f = Object.assign(launch(r.speed), { yaw: r.yaw, vy: r.leap?.vy ?? 0 })
        r.touch = null
        r.crash(reason)
      }
      return h
    }
    // Lose only the inward component and a small amount of tangential
    // speed. Include the remaining travel of an approaching cabin.
    const skin = h.speed * dt * (1 - h.t) + .002
    r.x += h.nx * skin
    r.z += h.nz * skin
    if (air || board || bike || mode === 'hop') r.y += h.ny * skin
    if (air || board || bike) {
      const u = bike || (board ? r.b : r.f)
      const x = board || bike ? u.vx : Math.sin(u.yaw) * u.speed
      const z = board || bike ? u.vz : -Math.cos(u.yaw) * u.speed
      const impulse = Math.max(0, (h.vx - x) * h.nx + (h.vy - u.vy) * h.ny + (h.vz - z) * h.nz)
      const keep = 1 - Math.min(.12, impulse * .014)
      const ax = h.vx + (x - h.vx + impulse * h.nx) * keep
      const az = h.vz + (z - h.vz + impulse * h.nz) * keep
      u.vy = h.vy + (u.vy - h.vy + impulse * h.ny) * keep
      if (board || bike) {
        u.vx = ax
        u.vz = az
        Object.assign(bike || r.sole, { x: r.x, y: r.y - .96, z: r.z })
      } else {
        u.speed = Math.hypot(ax, az)
        if (u.speed > .1) r.yaw = u.yaw = Math.atan2(ax, -az)
      }
      r.speed = Math.hypot(ax, u.vy, az)
      if (bike) bike.speed = r.speed
    } else {
      r.speed = Math.max(0, r.speed - h.speed * Math.min(1, h.speed / Math.max(.1, speed)))
      if (r.leap && r.leap.vy * h.ny < 0) r.leap.vy = 0
    }
    if (tap) return h
  }
}
