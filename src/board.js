import { clamp, frostland, mix, smooth } from './world.js'

// Snowboarding. There are no trick buttons: the stick leans him, the jump
// button bends his knees, and what comes of it is up to speed, timing and the
// shape of the snow. Everything here is in metres and seconds, and none of it
// draws anything.
const { abs, atan2, cos, exp, hypot, max, min, sign, sin, sqrt, PI } = Math
const TAU = PI * 2,
  G = 9.81
const wrap = (a) => a - TAU * Math.round(a / TAU)
// The angle between two lines, when it does not matter which end is which.
const across = (a) => a - PI * Math.round(a / PI)

// How loose the snow is, 0 on a run and in the park, 1 where nobody has been
// with a groomer. Off the winter side there is none.
export function snowOf(places, world) {
  const cell = 24,
    grid = new Map()
  const near = (points, half) => {
    for (const [x, z] of points)
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++) {
          const k = Math.floor(x / cell + i) * 65536 + Math.floor(z / cell + j)
          if (!grid.has(k)) grid.set(k, [])
          grid.get(k).push([x, z, half])
        }
  }
  for (const p of places.pistes) near(p.points, p.half)
  near(places.park.points, places.park.half)
  return (x, z) => {
    let on = 0
    for (const [a, b, half] of grid.get(Math.floor(x / cell) * 65536 + Math.floor(z / cell)) ?? []) on = max(on, 1 - smooth(half - 1.5, half + 1.5, hypot(x - a, z - b)))
    const cold = frostland(x, z)
    if (!cold || on > 0.99) return 0
    return cold * (1 - on) * (world.onIce?.(x, z) ? 0.25 : 1)
  }
}
export const fresh = (yaw = 0) => ({
  vx: 0, vy: 0, vz: 0,
  // How far he leans (-1 left to 1 right), how low he crouches, how much of a
  // jump is wound up in his legs and in his shoulders.
  edge: 0, crouch: 0, load: 0, wind: 0, tuck: 0, brake: 0,
  // The board against the way it moves, how hard it scrapes, how deep it is in.
  slip: 0, scrape: 0, deep: 0, sink: 0,
  // A direction he was already holding when he left the snow. It turns him only
  // once he has let go of it.
  stale: null,
  // Travel the camera follows, turning rate, and the ground under the board.
  way: yaw, rate: 0, nx: 0, ny: 1, nz: 0,
  // In the air: time, turned so far, somersault so far, their speeds.
  air: 0, whole: 0, spin: 0, flip: 0, spinning: 0, flipping: 0, grab: '', held: 0, tall: 0, from: 0,
  // On a bar: which one, how far along, angle of the board to it.
  rail: null, s: 0, turn: 0, aim: 0, slid: 0, missed: 0,
  // Knees giving after a landing, a wobble after a bad one.
  squash: 0, wobble: 0, time: 0, stood: 0,
  // What the last trick was made of, until main.js has read it.
  parts: [], done: null,
})

const POP = 2.7, // metres a second off a standing start, and as much again wound up
  SPIN = 7.6,
  FLIP = 6.6

// `ground(x, z)` is the snow without its ripples, `powder(x, z)` how loose it
// is, 0 to 1. `park` may be null.
export class Ride {
  constructor({ ground, powder, park, blocked }) {
    Object.assign(this, { ground, powder, park, blocked })
  }
  normal(b, x, z, e = 0.55) {
    const { ground: h } = this,
      nx = (h(x - e, z) - h(x + e, z)) / (2 * e),
      nz = (h(x, z - e) - h(x, z + e)) / (2 * e),
      l = hypot(nx, 1, nz)
    b.nx = nx / l
    b.ny = 1 / l
    b.nz = nz / l
  }
  // `r` has x, y, z (the snow under his boots), yaw and b. Returns what became
  // of it: '', 'air', 'land', 'rail', 'off', or a reason he fell.
  step(r, dt, { x = 0, y = 0, jump = false, grab = false } = {}) {
    const b = r.b
    b.time += dt
    b.squash *= exp(-dt * 5.5)
    b.wobble *= exp(-dt * 1.7)
    b.missed = max(0, b.missed - dt)
    const was = b.load
    if (jump) {
      b.load = min(1, b.load + dt / 0.42)
      b.wind += (x - b.wind) * (1 - exp(-dt * 7))
    }
    let out
    if (b.rail) out = this.slide(r, dt, x, jump, was)
    else if (b.air > 0) {
      // Let go a moment after the lip, and it still counts.
      if (!jump && was > 0.04 && !b.popped && b.air < 0.17) {
        b.vy += POP * (0.55 + 0.75 * was)
        b.spinning += was * smooth(0.1, 0.5, abs(b.wind)) * sign(b.wind) * mix(0.5, 1, abs(b.wind)) * SPIN
        b.popped = true
      }
      out = this.fly(r, dt, x, y, grab)
    }
    else out = this.carve(r, dt, x, y, jump, was)
    if (!jump) {
      b.load = 0
      b.wind *= exp(-dt * 9)
    }
    const low = b.rail ? 0.35 : b.air ? 0.3 : 0.16 + 0.3 * b.tuck + 0.24 * abs(b.edge) + 0.2 * b.brake
    b.crouch += (min(1, max(low, 0.85 * b.load) + b.squash) - b.crouch) * (1 - exp(-dt * 14))
    return out
  }
  carve(r, dt, x, y, jump, was) {
    const b = r.b,
      { ground } = this
    this.normal(b, r.x, r.z)
    const loose = this.powder(r.x, r.z)
    let speed = hypot(b.vx, b.vy, b.vz)
    b.deep += (loose - b.deep) * (1 - exp(-dt * 5))
    // Up on top of the snow at speed. Standing, the tail goes in, never the deck.
    b.sink += (b.deep * mix(0.06, 0, smooth(1, 6, speed)) - b.sink) * (1 - exp(-dt * 4))
    // Lean first. The board follows.
    const slow = 1 - smooth(1.2, 4, speed)
    b.edge += (x * (1 - 0.35 * b.brake) - b.edge) * (1 - exp(-dt * 9))
    b.tuck += (clamp((y - 0.25) / 0.6) - b.tuck) * (1 - exp(-dt * 6))
    b.brake += (clamp((-y - 0.25) / 0.6) - b.brake) * (1 - exp(-dt * 9))
    const heading = speed > 0.4 ? atan2(b.vx, -b.vz) : r.yaw
    // Which end goes first.
    const back = speed > 0.8 && cos(heading - r.yaw) < 0 ? -1 : 1
    const hold = mix(1.5, 1.25, b.deep) * G
    // As far as the stick says and no further: the board turns as fast as the
    // edge can take him along. A nose that is ahead of the turn waits for him.
    // Let go, and it swings back in line with the way he goes, so the turn ends
    // when his thumb does.
    const early = b.slip * (sign(b.edge) || 1),
      fast = smooth(1, 4, speed),
      held = min(1, abs(x) * 3)
    let pull = b.edge * (0.25 + min(speed / 4.5, hold / max(1, speed)) + 1.5 * slow) * (1 - fast * smooth(0.16, 0.42, early))
    pull -= clamp(b.slip, -0.8, 0.8) * 7 * fast * (1 - held) * (1 - b.brake)
    b.rate += (pull - b.rate) * (1 - exp(-dt * 16))
    r.yaw += b.rate * dt
    // Gravity along the slope.
    const nx = b.nx, ny = b.ny, nz = b.nz
    b.vx += G * ny * nx * dt
    b.vy += G * (ny * ny - 1) * dt
    b.vz += G * ny * nz * dt
    speed = hypot(b.vx, b.vy, b.vz)
    const nose = r.yaw + (back < 0 ? PI : 0)
    if (speed > 0.05) {
      // The edge turns the way he goes towards the way the board points, as
      // hard as the snow can hold it. What it cannot hold is scraped away.
      const flat = hypot(b.vx, b.vz) || 1e-6,
        go = atan2(b.vx, -b.vz),
        slip = wrap(nose - go)
      b.slip = slip
      const most = (hold * (0.6 + 0.4 * abs(b.edge)) * dt) / max(0.8, speed),
        turn = clamp(slip * (1 - exp(-dt * 14)), -most, most)
      const vx = b.vx,
        vz = b.vz
      b.vx = vx * cos(turn) - vz * sin(turn)
      b.vz = vz * cos(turn) + vx * sin(turn)
      const side = max(abs(sin(slip)) * (1 - 0.35 * b.deep), 0.92 * b.brake)
      const drag =
        G * ny * mix(0.035, 0.062, b.deep) +
        G * ny * 0.72 * side * smooth(0.02, 0.3, side) +
        speed * speed * (mix(0.0092, 0.0056, b.tuck) + 0.0052 * b.deep + 0.0022 * abs(b.edge))
      // On the level, or uphill, he pushes along with the back foot.
      const push = y > 0.3 && speed < 3.2 && b.brake < 0.1 ? 2.6 * smooth(3.2, 1.6, speed) : 0
      const kept = max(0, speed - drag * dt)
      b.scrape = clamp(side * smooth(1, 7, speed) + 0.5 * abs(b.edge) * smooth(4, 14, speed))
      const k = kept / max(1e-6, speed)
      b.vx *= k
      b.vy *= k
      b.vz *= k
      if (push) {
        b.vx += sin(r.yaw) * push * dt
        b.vz -= cos(r.yaw) * push * dt
      }
      // Standing across the slope holds, even on a steep one.
      if (kept < 0.7 && (b.brake > 0.4 || (abs(y) < 0.3 && abs(x) < 0.3 && b.stood > 0.1))) {
        b.vx = b.vy = b.vz = 0
        // Turn the board across the fall line, the short way round.
        const fall = atan2(nx, -nz)
        if (ny < 0.995) r.yaw += clamp(across(fall + PI / 2 - r.yaw), -2.4 * dt, 2.4 * dt)
      }
    }
    speed = hypot(b.vx, b.vy, b.vz)
    b.stood = speed < 0.75 ? b.stood + dt : 0
    // Let go: up he goes, out of the snow and not just upwards.
    if (!jump && was > 0.04) {
      const lift = POP * (0.55 + 0.75 * was)
      b.vx += nx * lift * 0.5
      b.vy += lift
      b.vz += nz * lift * 0.5
      return this.leave(r, was * smooth(0.1, 0.5, abs(b.wind)) * sign(b.wind) * mix(0.5, 1, abs(b.wind)), true)
    }
    const x1 = r.x + b.vx * dt,
      z1 = r.z + b.vz * dt
    if (this.blocked(x1, r.y + 0.75, z1) || this.blocked(x1, r.y + 1.4, z1)) {
      if (speed > 6.5) return this.fall(r, 'Hit something solid')
      b.vx *= -0.25
      b.vz *= -0.25
      b.vy = 0
      return ''
    }
    const y1 = r.y + b.vy * dt - 0.5 * G * dt * dt,
      g1 = ground(x1, z1)
    // Would the snow have to fall away faster than his legs can follow?
    const o = { nx, ny, nz }
    this.normal(o, x1, z1)
    const away = b.vx * o.nx + b.vy * o.ny + b.vz * o.nz
    r.x = x1
    r.z = z1
    if (speed > 2.5 && (away / dt > G * o.ny * 1.35 + 6 || y1 - g1 > 0.16)) {
      r.y = max(y1, g1)
      return this.leave(r, 0, false)
    }
    // Pressed into a hollow: knees bend, nothing is lost but a little speed.
    if (away < 0) b.squash = min(0.7, b.squash + min(0.05, (-away / dt) * 0.00022))
    b.vx -= away * o.nx
    b.vy -= away * o.ny
    b.vz -= away * o.nz
    r.y = g1
    this.track(b, r, dt)
    // Over a low bar without jumping: up on it if he comes along it, a stumble if not.
    return this.catch(r, false) ? 'rail' : ''
  }
  // The camera rests behind where he is going, not behind the board.
  track(b, r, dt) {
    const v = hypot(b.vx, b.vz)
    const to = v > 1.2 ? atan2(b.vx, -b.vz) : cos(b.way - r.yaw) < 0 && v > 0.3 ? r.yaw + PI : v > 0.3 ? r.yaw : b.way
    b.way += wrap(to - b.way) * (1 - exp(-dt * mix(1.6, 5.2, smooth(1, 9, v))))
  }
  leave(r, spin, popped) {
    const b = r.b
    b.air = 1e-4
    b.spin = b.flip = 0
    b.spinning = spin * SPIN
    b.flipping = 0
    b.tall = 0
    b.from = r.y
    b.popped = popped
    b.start = [r.x, r.y, r.z]
    b.held = 0
    b.grab = ''
    b.stale = null
    b.base = r.yaw
    b.scrape = 0
    // The slope he left is the one his board still lies along.
    b.tilt = [b.nx, b.ny, b.nz]
    return 'air'
  }
  // Seconds until the snow, straight on from here.
  left(r) {
    const b = r.b
    for (let t = 0.05; t < 3; t += 0.06)
      if (r.y + b.vy * t - 0.5 * G * t * t <= this.ground(r.x + b.vx * t, r.z + b.vz * t)) return t
    return 3
  }
  fly(r, dt, x, y, grab) {
    const b = r.b
    // Whatever he was steering or tucking when the snow fell away is no trick.
    // Off a pop he has wound up for, the lean goes on into the spin.
    if (!b.stale) b.stale = [b.popped && abs(b.wind) > 0.3 ? 0 : abs(x) > 0.15 ? sign(x) : 0, abs(y) > 0.3 ? sign(y) : 0]
    if (b.stale[0] && x * b.stale[0] < 0.15) b.stale[0] = 0
    if (b.stale[1] && y * b.stale[1] < 0.25) b.stale[1] = 0
    if (b.stale[0]) x = 0
    if (b.stale[1]) y = 0
    b.air += dt
    b.edge *= exp(-dt * 5)
    b.tuck *= exp(-dt * 5)
    b.brake *= exp(-dt * 8)
    b.sink *= exp(-dt * 9)
    b.vy -= G * dt
    const drag = exp(-0.0022 * hypot(b.vx, b.vy, b.vz) * dt)
    b.vx *= drag
    b.vz *= drag
    // Curled up he turns faster, as anything that pulls itself together does.
    const quick = grab ? 1.22 : 1,
      left = this.left(r)
    if (abs(x) > 0.15) b.spinning += clamp(x * SPIN - b.spinning, -8.5 * dt, 8.5 * dt)
    else b.spinning *= exp(-dt * 0.35)
    if (abs(y) > 0.3 && b.air > 0.06) b.flipping += clamp(-y * FLIP - b.flipping, -13 * dt, 13 * dt)
    else b.flipping *= exp(-dt * (abs(wrap(b.flip)) < 1 ? 5 : 0.5))
    // Hands off the stick, he spots the landing: board along the way he goes,
    // body square to the snow.
    if (left < 0.75) {
      const soon = smooth(0.75, 0.15, left)
      if (abs(x) < 0.15) {
        const off = across(atan2(b.vx, -b.vz) - (b.base + b.spin))
        b.spinning += (clamp(off / max(0.12, left), -9, 9) - b.spinning) * (1 - exp(-dt * 13 * soon))
      }
      if (abs(y) < 0.3) {
        const off = wrap(-b.flip)
        b.flipping += (clamp(off / max(0.12, left), -9, 9) - b.flipping) * (1 - exp(-dt * 13 * soon))
      }
    }
    b.spin += b.spinning * quick * dt
    b.flip += b.flipping * quick * dt
    r.yaw = b.base + b.spin
    if (grab && b.air > 0.12) {
      if (!b.grab) b.grab = abs(x) > abs(y) && abs(x) > 0.4 ? (x > 0 ? 'Mute' : 'Melon') : y > 0.4 ? 'Nose grab' : y < -0.4 ? 'Tail grab' : 'Indy'
      b.held += dt
    }
    const x1 = r.x + b.vx * dt,
      z1 = r.z + b.vz * dt
    if (this.blocked(x1, r.y + 0.9, z1)) return this.fall(r, 'Hit something solid')
    r.x = x1
    r.z = z1
    r.y += b.vy * dt
    const g = this.ground(r.x, r.z)
    b.tall = max(b.tall, r.y - g)
    this.track(b, r, dt)
    if (this.catch(r, true)) return 'rail'
    return r.y <= g ? this.touch(r, g) : ''
  }
  touch(r, g) {
    const b = r.b
    this.normal(b, r.x, r.z)
    r.y = g
    const hit = -(b.vx * b.nx + b.vy * b.ny + b.vz * b.nz),
      speed = hypot(b.vx, b.vz),
      loose = this.powder(r.x, r.z)
    // The last hand's breadth of a ramp, still under the tail: that is no landing.
    if (b.air < 0.12 && hit < 4) return ''
    const off = abs(across(atan2(b.vx, -b.vz) - r.yaw)),
      tip = abs(wrap(b.flip)),
      // Soft snow forgives.
      soft = 1 + 0.4 * loose
    const air = b.air
    b.air = 0
    b.vx += hit * b.nx
    b.vy += hit * b.ny
    b.vz += hit * b.nz
    if (hit > 13 * soft) return this.fall(r, 'Landed too hard')
    if (tip > 1.2) return this.fall(r, tip > 2.4 ? 'Landed on his head' : 'Not all the way round')
    if (off > 1.3 && speed > 6) return this.fall(r, 'Caught an edge')
    const rough = max(smooth(0.4, 1.3, off) * smooth(2, 8, speed), smooth(0.45, 1.2, tip), smooth(8, 13, hit / soft))
    b.wobble = max(b.wobble, rough)
    b.squash = min(0.75, 0.12 + hit * 0.062)
    b.whole = Math.round(b.flip / TAU)
    b.flip = b.flipping = 0
    b.scrape = min(1, 0.3 + hit * 0.08)
    // Down the wrong way round is riding switch: the board has two noses.
    this.score(r, air, rough)
    b.rate = 0
    b.stood = 0
    return 'land'
  }
  // What it was called and what it is worth.
  score(r, air, rough) {
    const b = r.b
    const half = Math.round(abs(b.spin) / PI),
      flips = abs(b.whole)
    const parts = []
    let points = 0
    if (flips) {
      parts.push((flips > 1 ? (flips > 2 ? 'Triple ' : 'Double ') : '') + (b.whole > 0 ? 'Backflip' : 'Front flip'))
      points += 320 * flips
    }
    if (half) {
      parts.push((flips ? '' : b.spin < 0 ? 'Frontside ' : 'Backside ') + half * 180)
      points += 90 * half * (1 + 0.12 * half)
    }
    if (b.held > 0.18) {
      parts.push(b.grab)
      points += 60 + 140 * min(1.2, b.held)
    }
    if (!parts.length && air > 0.7) parts.push('Straight air')
    if (air > 0.45) points += 90 * air
    if (parts.length && points) {
      b.parts.push({ name: parts.join(' '), points: Math.round((points * (1 - 0.6 * rough)) / 5) * 5 })
      b.sketchy = rough > 0.45
    }
    b.whole = 0
    // The trick is over once he rides away from it.
    b.done = { air, tall: b.tall, long: hypot(r.x - b.start[0], r.z - b.start[2]), rough }
  }
  // Onto a bar, if he comes down on one and more or less along it.
  catch(r, flying) {
    const b = r.b
    if (!this.park || b.missed) return false
    const near = this.park.rail(r.x, r.y, r.z, flying ? 0.5 : 0.3)
    if (!near || near.up > (flying ? 0.16 : 0.12) || near.up < (flying ? -0.45 : -0.2) || b.vy > 1.4) return false
    const o = this.park.on(near.r, near.s),
      v = b.vx * o.dx + b.vz * o.dz,
      flat = hypot(b.vx, b.vz)
    if (abs(v) < 1.5 || abs(v) < flat * 0.72 || (v > 0 ? near.r.long - near.s : near.s) < 0.4) return false
    b.rail = near.r
    b.s = near.s
    b.slid = 0
    b.pace = v
    if (flying) this.mount(r, b)
    b.air = 0
    const along = atan2(o.dx, -o.dz) + (v < 0 ? PI : 0)
    b.turn = across(r.yaw - along)
    b.lap = Math.round((r.yaw - along - b.turn) / PI)
    b.aim = abs(b.turn) > 0.6 ? sign(b.turn) * PI * 0.5 : 0
    b.flip = b.flipping = 0
    b.squash = min(0.6, 0.2 + max(0, -b.vy) * 0.05)
    b.edge = b.brake = b.tuck = 0
    b.swap = 0
    return true
  }
  // A spin onto the bar counts too.
  mount(r, b) {
    const half = Math.round((abs(b.spin) / PI) * 2) / 2
    if (half >= 0.5 && b.spin) b.parts.push({ name: half * 180 + ' on', points: 70 * half * 2 })
    b.spin = 0
  }
  slide(r, dt, x, jump, was) {
    const b = r.b,
      bar = b.rail,
      o = this.park.on(bar, b.s, {})
    const dir = sign(b.pace) || 1,
      slope = o.dy / hypot(1, o.dy)
    // Steel is quick, wood and snow a little less.
    b.pace += (-G * slope * dir - (bar.kind === 'log' ? 0.09 : 0.045) * G) * dt * dir
    b.s += (b.pace * dt) / hypot(1, o.dy)
    b.slid += abs(b.pace) * dt
    // The stick swings the board across the bar or back along it.
    if (abs(x) > 0.4) {
      if (!b.swap) {
        b.aim = clamp(Math.round(b.aim / (PI / 2)) + sign(x), -2, 2) * (PI / 2)
        b.swap = 1
      }
    } else if (abs(x) < 0.2) b.swap = 0
    b.turn += (b.aim - b.turn) * (1 - exp(-dt * 9))
    const along = atan2(o.dx, -o.dz) + (dir < 0 ? PI : 0)
    r.yaw = along + b.turn + b.lap * PI
    const p = this.park.on(bar, clamp(b.s, 0, bar.long), {})
    r.x = p.x
    r.y = p.y + 0.015
    r.z = p.z
    const flat = b.pace / hypot(1, p.dy)
    b.vx = p.dx * flat
    b.vz = p.dz * flat
    b.vy = p.dy * flat
    b.nx = 0
    b.ny = 1
    b.nz = 0
    b.rate = 0
    this.track(b, r, dt)
    if (!jump && was > 0.04) {
      b.vy += POP * (0.6 + 0.6 * was)
      return this.drop(r, was * smooth(0.1, 0.5, abs(b.wind)) * sign(b.wind) * mix(0.5, 1, abs(b.wind)), true)
    }
    if (b.s <= 0 || b.s >= bar.long || b.pace * dir < 0.5) return this.drop(r, 0, false)
    return ''
  }
  drop(r, spin, popped) {
    const b = r.b,
      a = abs(across(b.turn)),
      name = a > 0.7 ? (b.turn > 0 ? 'Boardslide' : 'Lipslide') : '50-50'
    b.parts.push({ name, points: 60 + 5 * Math.round(b.slid * (a > 0.7 ? 5 : 3.4)) })
    b.rail = null
    b.missed = 0.35
    this.leave(r, spin, popped)
    return 'off'
  }
  fall(r, reason) {
    const b = r.b
    b.parts = []
    b.done = null
    b.why = reason
    return reason
  }
}
