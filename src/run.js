import { launch, stepFlight, bodyPitch, bodyRoll, carry } from './flight.js'
import { frostland, clamp, fields, mix, starts, smooth } from './world.js'
import { score } from './target.js'
import { fresh } from './board.js'
import { onCabinFloor } from './ropeway.js'
import { sweepBlocked } from './sweep.js'

const TURN = Math.PI * 2
const wrap = (a) => a - TURN * Math.round(a / TURN)
export const curve = (points) => (v) => {
  let i = 1
  while (i < points.length - 1 && v > points[i][0]) i++
  const [x0, a] = points[i - 1],
    [x1, b] = points[i]
  return mix(a, b, clamp((v - x0) / (x1 - x0)))
}
// Metres per second for a push of the stick: a stroll, a walk, a jog. The rim
// of the stick, or Shift, is a sprint.
const pushed = curve([[0, 0], [0.12, 0.7], [0.5, 1.7], [0.94, 4.2]])
export const JOG = 3.6,
  SPRINT = 7.6
// A springier jump than a person has: a metre and a half up, nearly a second.
const SPRING = 6.1,
  PULL = 13
// One full stride (two steps) covers more ground the faster you go. The legs
// are posed from the same curve, which is what keeps the feet from sliding.
export const strideLength = curve([
  [0, 0.7], [1.4, 1.42], [2.2, 1.86], [3.4, 2.5], [5, 3.2], [7.6, 4.25], [12, 5.7], [18, 7.6],
])

export class Run {
  constructor(world, blocked = () => false, thread = () => null) {
    this.world = world
    this.flightInput = {}
    this.rideInput = {}
    this.ground = world.surface ?? world.height
    this.blocked = blocked
    this.thread = thread
    // Floors, stairs and platforms: the highest one under (x, z) that is not
    // above `y`. Set by main.js.
    this.deck = () => -Infinity
    // How a snowboard rides, a Ride from board.js. Also set by main.js.
    this.ride = null
    // What he rides: 'board' or 'ski'.
    this.gear = 'board'
    this.reset(0)
  }
  // `start` is one of `starts`, its number, or any other place like them.
  reset(start = this.start, preview = false, lateral = 0, dropIn = 0) {
    this.flightGap = Infinity
    this.closing = 0
    this.impactPatch = null
    if (typeof start === 'number') start = starts[start]
    this.start = start
    this.index = starts.indexOf(start)
    const { x, z, yaw, foot = false, air = 0 } = start,
      // The title picture has him nearer the edge.
      ahead = preview && !foot && !air && !start.deck ? 9.6 : dropIn
    // Over a target the title shows him at the edge of the rings.
    const to = preview && air && start.goal !== undefined ? fields[start.goal] : null
    Object.assign(this, {
      x: to ? to.x - 44 * Math.sin(yaw) : x + ahead * Math.sin(yaw) + lateral * Math.cos(yaw),
      z: to ? to.z + 44 * Math.cos(yaw) : z - ahead * Math.cos(yaw) + lateral * Math.sin(yaw),
      yaw,
      speed: 0,
      walk: 0,
      pace: 0,
      wetDepth: 0,
      cycle: 0,
      exitStride: 0,
      exitPace: 0,
      // The camera rests behind `rig`. The body turns first, the rig follows.
      rig: yaw,
      yawRate: 0,
      idle: 0,
      push: 0,
      sprinting: false,
      flop: null,
      touch: null,
      landing: null,
      leap: null,
      tumble: null,
      car: null,
      seat: null,
      // The snowboard under his feet, and the chair he sits in.
      b: null,
      bike: null,
      bikeStop: null,
      perch: null,
      // Extra height and reach of the body over the walking position, how far
      // he is curled up, how much of the jump is in his limbs, bent knees.
      lift: 0,
      nudge: 0,
      curl: 0,
      spring: 0,
      preload: 0,
      squash: null,
      roaming: foot,
      // In the snow gear, not in the wingsuit. A walk in the winter country starts in it.
      snowy: !!start.board || (foot && !start.car && frostland(start.x, start.z) > 0.5),
      mode: 'walk',
      f: null,
      distance: 0,
      max: 0,
      climb: 0,
      bestClimb: 0,
      reason: '',
      ready: false,
      exploring: foot,
      threaded: [],
      contactY: null,
      turnRate: 0,
      pitchRate: 0,
      rollRate: 0,
    })
    this.y = this.under(this.x, this.z, start.inside ? -Infinity : Infinity) + 0.96
    this.probe()
    if (air && !preview) this.fallIn(air)
    // Already on the move, or he would stand there until he is pushed.
    if (start.board && this.strapIn()) {
      const { b } = this
      this.ride.normal(b, this.x, this.z)
      b.vx = Math.sin(this.yaw) * 4.5
      b.vz = -Math.cos(this.yaw) * 4.5
      b.vy = -(b.vx * b.nx + b.vz * b.nz) / b.ny
    }
  }
  cycleOn(machine, route = -1) {
    if (this.mode !== 'walk' || this.leap || this.car) return false
    this.bike = machine.mount(this.x, this.y - .96, this.z, this.yaw, route)
    const b = this.bike, stop = this.bikeStop
    b.time = 0
    b.startY = b.y
    b.continuous = route >= 0
    b.usedAuto = false
    // A short hike, or getting up after a fall, keeps this run's score.
    // The separate continuous-run record requires a full ride from the gate.
    if (route === -1 && stop && Math.hypot(stop.x - b.x, stop.z - b.z) < 80) {
      b.score = stop.score
      b.jumps = stop.jumps
      b.time = stop.time
      b.startY = stop.startY
      if (stop.route >= 0 && b.segment?.route === stop.route) b.route = stop.route
    }
    this.bikeStop = null
    this.mode = 'bike'
    this.ready = this.snowy = false
    this.exploring = this.roaming = true
    this.y = this.bike.y + .96
    this.speed = this.walk = this.pace = this.lift = this.nudge = this.yawRate = 0
    this.f = this.squash = null
    this.rig = this.yaw
    return true
  }
  cycleOff() {
    if (this.mode !== 'bike' || this.bike.air || this.speed > 2.5) return false
    this.standUp(this)
    return true
  }
  pedal(dt, input) {
    const b = this.bike
    const racing = !b.finished
    b.step(dt, input)
    if (racing && (b.started || b.time > 0)) b.time += dt
    if (b.auto) b.usedAuto = true
    if (b.relocated || b.safe) b.continuous = false
    this.x = b.x
    this.y = b.y + .96
    this.z = b.z
    this.speed = b.speed
    const previous = this.yaw
    this.yaw += wrap(Math.PI - b.yaw - this.yaw)
    this.yawRate = (this.yaw - previous) / dt
    // Keep the chase camera aligned with travel through a rear wheel slide.
    this.rig += wrap(Math.PI - b.heading - this.rig) * (1 - Math.exp(-dt * 9))
    if (b.crash) this.bikeCrash(b.crash)
  }
  bikeCrash(reason) {
    const b = this.bike
    const speed = Math.hypot(b.vx, b.vz)
    this.f = Object.assign(launch(speed), { yaw: speed ? Math.atan2(b.vx, -b.vz) : this.yaw, vy: b.vy, time: 5, flight: 0, spread: 0 })
    this.turnRate = this.yawRate
    this.pitchRate = b.flip ? Math.sign(b.flip) * 5 : 0
    this.rollRate = 0
    this.contactY = null
    this.crash(reason)
  }
  // Straight into the sky: he has just left a plane.
  fallIn(height) {
    this.y += height
    this.mode = 'air'
    this.ready = this.exploring = this.hop = false
    this.roaming = true
    this.f = Object.assign(launch(26), { yaw: this.yaw, vy: -4 })
  }
  // Step out somewhere else on foot, such as the next lift station.
  moveTo({ x, z, yaw }) {
    Object.assign(this, { x, z, yaw, rig: yaw, yawRate: 0, speed: 0, walk: 0, pace: 0, mode: 'walk', leap: null, tumble: null })
    this.y = this.under(x, z, Infinity) + 0.96
    this.probe()
  }
  explore() {
    if (this.mode !== 'landed') return false
    // Let him finish with the parachute first.
    this.touch.wait = false
    this.exploring = this.roaming = true
    return true
  }
  // Up again after a crash, a little shaken, where there is room to stand.
  standUp({ x, z, y = Infinity }) {
    if (this.bike && !this.bike.finished) {
      const { route, x, z, score, jumps, time, startY } = this.bike
      this.bikeStop = { route, x, z, score, jumps, time, startY }
    }
    this.yaw = this.rig = this.b?.way ?? this.yaw
    Object.assign(this, { x, z, b: null, bike: null, sole: null, reason: '', flop: null, lift: 0, nudge: 0, curl: 0, spring: 0 })
    this.y = this.under(x, z, y) + 0.96
    this.mode = 'landed'
    this.afoot()
  }
  afoot() {
    this.mode = 'walk'
    this.touch = this.leap = this.tumble = null
    this.speed = this.walk = this.pace = this.max = this.distance = 0
    this.threaded = []
    this.f = null
    this.rig = this.yaw
    this.yawRate = 0
    this.exploring = this.roaming = true
    this.idle = 0
    this.reason = ''
    this.probe()
  }
  // The ground as he meets it: in a tunnel its floor, over one the snow.
  floor(x, z, y = this.y) {
    return Math.max(this.sea(x, z), this.ground(x, z, y), this.trail?.(x, z) ?? -Infinity)
  }
  // The level of the fjord, or of the lake he is over.
  sea(x, z) {
    return this.world.water?.(x, z) ?? 0
  }
  // Measure from the boots, not the bed. A dock above deep water stays
  // dry. Keep this separate from sea() so a creek cannot catch a flight.
  waterline(x, z) {
    return Math.max(this.sea(x, z), this.world.wadeLevel?.(x, z) ?? 0)
  }
  immersion() {
    return Math.max(0, this.waterline(this.x, this.z) - (this.y - 0.96))
  }
  // Water he cannot stand in. Up to his knees he wades.
  deep(x, z) {
    const sea = this.waterline(x, z)
    return this.ground(x, z, this.y) < sea - 0.6 ? sea : -Infinity
  }
  // What he would stand on there, if his boots are no higher than `feet`.
  under(x, z, feet) {
    const sea = this.onFoot ? this.waterline(x, z) : this.sea(x, z), h = this.ground(x, z, this.y)
    const solid = feet === this.y || this.ground.layered?.(x, z) === false ? h : this.ground(x, z, feet)
    // Sculpted snow is continuous ground. Calling it a deck lets the
    // walker take a 43 cm stair up its rear face every physics tick.
    const snow = this.ride?.park?.over?.(x, z) ?? 0
    return Math.max(h < sea - 0.6 ? sea : -Infinity, solid + snow, this.trail?.(x, z) ?? -Infinity, this.deck(x, z, feet))
  }
  // Walking, or in the middle of a jump or a roll.
  get onFoot() {
    return this.mode === 'walk' || this.mode === 'hop' || this.mode === 'tumble'
  }
  get clearance() {
    return Math.max(0, this.y - this.floor(this.x, this.z) - 0.96)
  }
  probe() {
    const dx = Math.sin(this.yaw),
      dz = -Math.cos(this.yaw)
    this.ready = false
    // Any edge will do in free roam, as long as there is air to fly in.
    const ahead = (d) => this.y - 0.96 - this.floor(this.x + d * dx, this.z + d * dz)
    if (ahead(22) < 16 || ahead(60) < 30) return
    for (let j = 0.35; j < 4.6; j += 0.4) {
      if (this.floor(this.x + j * dx, this.z + j * dz) < this.y - 5) {
        this.ready = true
        break
      }
    }
  }
  // Arms out and dive. With air ahead it is a launch. On level ground the
  // same leap runs out of sky, and step() below turns it into a belly flop.
  action() {
    if (this.mode === 'hop') return this.takeWing()
    if (this.mode === 'ride') return this.bail()
    if (this.mode === 'walk' || (this.mode === 'tumble' && this.tumble.age > 0.4)) {
      const pace = Math.max(0, this.speed)
      this.roaming = this.exploring
      this.mode = 'air'
      this.exploring = false
      this.tumble = null
      this.f = launch(this.ready ? 8 + pace * 0.45 : 3.1 + pace * 0.9)
      this.f.yaw = this.yaw
      this.hop = !this.ready
      // Carry the last footfall across the takeoff impulse. Its influence
      // decays as the legs extend and the torso pitches into flight.
      this.exitStride = this.walk
      this.exitPace = this.pace
      return true
    }
    if (this.mode === 'air' && !this.f.opening && this.f.time > 0.75) {
      this.f.opening = 0.001
      return true
    }
    return false
  }
  // Into a gondola cabin. `car` is alive: its place, heading and doors are
  // kept up to date by whoever moves it.
  board(car) {
    const dx = this.x - car.x,
      dz = this.z - car.z,
      c = Math.cos(car.yaw),
      s = Math.sin(car.yaw)
    const near = Math.hypot(dx, dz) < 2
    this.mode = 'ride'
    this.car = car
    this.seat = {
      u: near ? clamp(dx * c - dz * s, -0.5, 0.5) : 0,
      v: near ? clamp(dx * s + dz * c, -0.36, 0.36) : 0,
      yaw: car.yaw,
      fresh: 0.6,
    }
    this.leap = this.tumble = this.squash = null
    this.lift = this.nudge = this.curl = this.spring = this.yawRate = 0
    this.exploring = this.roaming = true
    this.carried(0, 0, 0)
  }
  // Stand in the cabin, or shuffle about to look out of another window.
  // Walking out through an open door leaves it.
  carried(dt, x, y) {
    const { car, seat } = this,
      by = wrap(car.yaw - seat.yaw)
    seat.yaw = car.yaw
    this.yaw -= by
    this.rig -= by
    seat.fresh = Math.max(0, seat.fresh - dt)
    const c = Math.cos(car.yaw),
      s = Math.sin(car.yaw),
      push = Math.min(1, Math.hypot(x, y))
    this.push = push
    if (push > 0.05) {
      const a = this.rig + Math.atan2(x, y),
        mx = Math.sin(a) * push,
        mz = -Math.cos(a) * push
      const du = mx * c - mz * s,
        dv = mx * s + mz * c
      if (car.door > 0.75 && seat.u < -0.44 && du < -0.35 && Math.abs(seat.v) < 0.45 && !seat.fresh) return this.alightFrom(-1.62)
      seat.u = clamp(seat.u + du * 1.3 * dt, -0.5, 0.51)
      seat.v = clamp(seat.v + dv * 1.3 * dt, -0.4, 0.4)
      this.yaw += wrap(a - this.yaw) * (1 - Math.exp(-dt * 6))
    }
    this.walk += (push * 0.5 - this.walk) * (1 - Math.exp(-dt * 8))
    this.pace = this.walk * 1.1
    this.stride(dt)
    // Preserve an aisle between seated riders' boots, even on boarding.
    if (car.party >= 0) seat.v = clamp(seat.v, car.party === 0 ? -0.4 : -0.105, 0.105)
    onCabinFloor(car, seat.u, seat.v, this)
    this.speed = car.speed
    this.ready = false
  }
  // Out through the door, onto the platform.
  alightFrom(u = -1.62) {
    const { car } = this,
      c = Math.cos(car.yaw),
      s = Math.sin(car.yaw),
      heading = Math.atan2(-c, -s)
    this.x = car.x + u * c
    this.z = car.z - u * s
    this.y = this.under(this.x, this.z, car.floor + 0.4) + 0.96
    this.mode = 'walk'
    this.car = this.seat = null
    this.yaw += wrap(heading - this.yaw)
    this.speed = this.walk = this.pace = this.idle = 0
    this.probe()
    return true
  }
  // Out through the door a long way up.
  bail() {
    const { car } = this
    if (car.stop >= 0) return false
    this.alightFrom(-2.1)
    this.y = car.floor + 0.99
    this.mode = 'air'
    this.roaming = true
    this.exploring = false
    this.hop = false
    this.f = Object.assign(launch(5.5), { yaw: this.yaw, vy: 1.8 })
    this.exitStride = this.exitPace = 0
    return true
  }
  // Boots into the bindings, with whatever speed he had on foot.
  strapIn() {
    if (this.mode !== 'walk' || !this.ride) return false
    this.mode = 'board'
    this.snowy = true
    this.b = fresh(this.yaw, this.gear)
    this.b.vx = Math.sin(this.yaw) * this.speed * 0.8
    this.b.vz = -Math.cos(this.yaw) * this.speed * 0.8
    this.sole = { x: this.x, y: this.ride.ground(this.x, this.z), z: this.z, yaw: this.yaw, b: this.b }
    this.leap = this.tumble = this.squash = null
    this.lift = this.nudge = this.curl = this.spring = this.yawRate = this.walk = this.pace = 0
    this.exploring = this.roaming = true
    this.ready = false
    this.told = ''
    return true
  }
  stepOff() {
    const { b } = this
    if (this.mode !== 'board' || b.air || b.rail || this.speed > 4) return false
    this.b = null
    this.mode = 'walk'
    this.yaw = this.rig = b.way
    this.idle = 0
    this.speed = Math.min(this.speed, 2)
    this.y = this.under(this.x, this.z, this.y) + 0.96
    this.probe()
    return true
  }
  // How far the snow is below his board.
  get height() {
    return this.b ? this.sole.y - this.ride.ground(this.x, this.z) : 0
  }
  glide(dt, x, y, jump, grab, reach) {
    const { sole, b } = this
    const x0 = this.x, z0 = this.z, input = this.rideInput
    input.x = x
    input.y = y
    input.jump = jump
    input.grab = grab
    input.reach = reach
    const what = this.ride.step(sole, dt, input)
    this.x = sole.x
    this.z = sole.z
    this.yaw = sole.yaw
    this.y = sole.y + 0.96
    this.rig = b.way
    this.speed = Math.hypot(b.vx, b.vy, b.vz)
    this.max = Math.max(this.max, this.speed * 3.6)
    this.distance += Math.hypot(this.x - x0, this.z - z0)
    this.told = what
    // The drawn snow has little waves in it. The board follows them, he does not.
    b.ripple = (b.ripple ?? 0) + ((b.air || b.rail || !this.ripple ? 0 : this.ripple(this.x, this.z)) - (b.ripple ?? 0)) * (1 - Math.exp(-dt * 38))
    if (what && !['air', 'land', 'rail', 'off'].includes(what)) this.wipeOut(what)
    else if (this.y - 0.96 < this.sea(this.x, this.z) + 0.2 && this.world.height(this.x, this.z) < this.sea(this.x, this.z) + 0.3) this.wipeOut('Into the water')
  }
  // Hand him over to the rigid bodies, moving and turning as he was.
  wipeOut(reason) {
    const { b } = this
    const speed = Math.hypot(b.vx, b.vz)
    // The chase camera eases into a turn. The impact must follow the
    // actual velocity, even while skidding sideways or riding switch.
    this.f = Object.assign(launch(speed), { yaw: speed > 0 ? Math.atan2(b.vx, -b.vz) : b.way, vy: b.vy, time: 5, flight: 0, spread: 0 })
    this.turnRate = b.spinning
    this.pitchRate = b.flipping
    this.rollRate = 0
    this.contactY = null
    this.crash(reason)
  }
  // Back on his feet where he came to rest, board and all. The way he was going
  // still counts, but he never faces the slope he fell down.
  getUp(x, z, down = this.b.way) {
    Object.assign(this, { x, z, mode: 'walk', f: null, speed: 0, walk: 0, pace: 0, reason: '', leap: null, tumble: null })
    this.yaw = this.rig = down + clamp(wrap(this.b.way - down), -1, 1)
    this.y = this.under(x, z, Infinity) + 0.96
    this.probe()
    return this.strapIn()
  }
  // Off the board and into the wings, if there is sky enough below.
  spreadWings() {
    const { b } = this
    if (this.mode !== 'board' || !b.air || this.height < 14) return false
    this.mode = 'air'
    this.b = null
    this.hop = false
    this.exploring = false
    this.f = Object.assign(launch(Math.hypot(b.vx, b.vz)), { vy: b.vy, yaw: b.way })
    this.yaw = b.way
    this.exitStride = this.exitPace = 0
    return true
  }
  // Onto the chair that comes round behind him.
  sitDown(lift, k) {
    this.perch = { lift, k, kit: this.mode === 'board' }
    this.mode = 'chair'
    this.b = null
    this.leap = this.tumble = this.squash = null
    this.lift = this.nudge = this.curl = this.spring = this.yawRate = this.walk = this.pace = 0
    this.exploring = this.roaming = true
    this.ready = false
  }
  // Where the chair is at this moment. Returns true at the top.
  carriedUp(time) {
    const { perch } = this,
      c = perch.lift.chair(perch.k, time, perch.at ?? (perch.at = {})),
      turned = wrap(c.yaw - (perch.yaw ?? c.yaw))
    perch.yaw = c.yaw
    this.x = c.x
    this.z = c.z
    this.y = c.y - 2.31
    this.yaw = Math.PI - c.yaw
    this.rig = wrap(this.rig - turned)
    this.speed = perch.lift.pace
    return !c.up || c.s > perch.lift.L - 3
  }
  // Up and off, down the ramp at the top, or out of the seat halfway.
  jumpDown() {
    const { perch } = this,
      top = perch.at.s > perch.lift.L - 12
    this.mode = 'walk'
    this.perch = null
    this.rig = this.yaw
    this.speed = 3
    if (top) {
      // Past the wheel, out of the way of the next chair.
      this.x += Math.sin(this.yaw) * 3 + Math.cos(this.yaw) * 5
      this.z += -Math.cos(this.yaw) * 3 + Math.sin(this.yaw) * 5
    }
    const ground = this.under(this.x, this.z, Infinity) + 0.96,
      high = this.y - ground
    this.y = top ? ground : this.y
    this.probe()
    if (perch.kit) {
      this.y = ground
      this.strapIn()
      if (!top) {
        this.sole.y = this.y - 0.96 + high
        this.ride.normal(this.b, this.x, this.z)
        this.ride.leave(this.sole, 0, false)
        this.y = this.sole.y + 0.96
      }
    } else if (!top) this.airborne(0.5)
    return true
  }
  // Up and forward with whatever speed he has. Off an edge he pushes harder.
  jump(power = 0) {
    if (this.mode !== 'walk' && !(this.mode === 'tumble' && this.tumble.age > 0.5)) return false
    if (this.ready) this.speed = 8 + this.speed * 0.45
    // A full preload adds about 70 cm at the apex without changing
    // forward speed or the trajectory of a tap.
    this.airborne(SPRING + 1.35 * clamp(power))
    return true
  }
  airborne(vy) {
    this.mode = 'hop'
    this.tumble = this.squash = null
    this.leap = { age: 0, vy, top: this.y, loop: 0, roll: 0, spin: null, flips: 0, stride: this.walk, side: this.cycle % 1 < 0.5 ? 0 : 1 }
  }
  // How long until his boots are down again.
  hangtime() {
    const { vy } = this.leap,
      h = Math.max(0, this.y - 0.96 - this.under(this.x, this.z, this.y - 0.5))
    return (vy + Math.sqrt(vy * vy + 2 * PULL * h)) / PULL
  }
  // Over he goes, the way the stick points: forwards unless told otherwise.
  flip(x = 0, y = 0) {
    const l = this.leap
    if (this.mode !== 'hop' || l.spin) return false
    const left = this.hangtime()
    if (left < 0.34) return false
    const a = Math.hypot(x, y) > 0.25 ? this.rig + Math.atan2(x, y) - this.yaw : 0,
      side = Math.sin(a)
    const axis = Math.abs(side) > 0.72 ? 'roll' : 'loop',
      dir = axis === 'roll' ? Math.sign(side) : Math.cos(a) < -0.2 ? 1 : -1
    l[axis] = 0
    l.spin = { axis, dir, age: 0, time: clamp(left * 0.86, 0.44, 0.78) }
    l.flips++
    return true
  }
  // Head down, over the shoulder and straight back into the run.
  roll() {
    if (this.mode === 'hop') {
      // Asked for in the air: he rolls out of the landing.
      this.leap.roll_ = true
      return true
    }
    if (this.mode !== 'walk') return false
    this.duck()
    return true
  }
  duck() {
    this.mode = 'tumble'
    this.leap = this.squash = null
    this.speed = clamp(this.speed, 4.2, SPRINT)
    this.tumble = { age: 0, time: 1.02 - 0.028 * this.speed, loop: 0 }
  }
  // Out of a jump and into the wings, still turning if he was.
  takeWing() {
    const l = this.leap
    this.roaming = this.exploring
    this.exploring = false
    this.mode = 'air'
    this.hop = !this.ready && this.y - 0.96 - this.under(this.x, this.z, this.y - 0.5) < 5
    const f = (this.f = launch(this.speed))
    Object.assign(f, { vy: l.vy, yaw: this.yaw, curl: this.curl, spring: this.spring })
    if (l.spin) {
      const { axis, dir, age, time } = l.spin,
        u = age / time
      carry(f, axis, l[axis], (dir * TURN * 6 * u * (1 - u)) / time, dir * TURN, (time - age) * 1.1)
    }
    this.leap = null
    this.exitStride = this.exitPace = 0
    return true
  }
  step(dt, { turn = 0, forward = 0, run = false, brake = false, stunt = false, reach = null, analog = false, load = false, tilt = 0, preload = 0 } = {}) {
    if (this.mode !== 'walk') this.wetDepth = 0
    // Let the legs extend through takeoff or relax after a cancelled hold.
    this.preload = Math.max(this.mode === 'walk' ? preload : 0, this.preload - dt * 10)
    if (this.mode === 'board') {
      this.b.analog = analog
      // The extra curve is for the edges. Applying it to spins as well
      // makes the middle of the stick disappear after the pad dead zone.
      const free = this.b.air || this.b.rail || this.b.launch || (!load && this.b.load > 0)
      this.glide(dt, free ? turn : turn * (0.5 + 0.5 * Math.abs(turn)), forward, load, stunt, reach)
    } else if (this.mode === 'chair') {
      this.push = 0
    } else if (this.mode === 'walk') {
      this.stroll(dt, turn, forward, run, analog)
    } else if (this.mode === 'hop') {
      this.soar(dt, turn, forward)
    } else if (this.mode === 'tumble') {
      this.rollOn(dt, turn, forward)
    } else if (this.mode === 'ride') {
      this.carried(dt, turn, forward)
    } else if (this.mode === 'flop') {
      this.slide(dt)
    } else if (this.mode === 'landed') {
      this.pack(dt, Math.min(1, Math.hypot(turn, forward)))
    } else if (this.mode === 'air') {
      const f = this.f
      const flyby = this.blocked.flyby?.(this, dt)
      const yaw = f.yaw,
        pitch = bodyPitch(f),
        roll = bodyRoll(f)
      const input = this.flightInput
      input.turn = turn
      input.pitch = brake ? 1 : -forward
      input.stunt = stunt
      input.tilt = tilt
      stepFlight(f, dt, input)
      const kept = 1 - smooth(0, 0.44, f.time)
      this.walk = this.exitStride * kept
      this.pace = this.exitPace * kept
      this.stride(dt)
      this.turnRate = (f.yaw - yaw) / dt
      this.pitchRate = (bodyPitch(f) - pitch) / dt
      this.rollRate = (bodyRoll(f) - roll) / dt
      // Whatever angle the camera had left at takeoff closes in flight.
      this.rig = f.yaw - wrap(yaw - this.rig) * Math.exp(-dt * 2.6)
      this.yaw = f.yaw
      const from = [this.x, this.y, this.z]
      this.x += Math.sin(f.yaw) * f.speed * dt
      this.z -= Math.cos(f.yaw) * f.speed * dt
      this.y += f.vy * dt
      // A fast glide can cross a narrow trunk or a wall in one 120 Hz
      // tick. Hand the impact solver the first contact along this path.
      const feet = 0.96 - 0.58 * f.flight
      const dirt = this.trail?.sweep?.(from[0], from[1] - feet, from[2], this.x, this.y - feet, this.z) ?? Infinity
      const wall = sweepBlocked(this.blocked, from[0], from[1], from[2], this.x, this.y, this.z) ?? Infinity
      const obstacleTime = flyby ? Math.min(wall, flyby(this)) : wall
      const obstacle = obstacleTime <= 1 && obstacleTime <= dirt
      const first = Math.min(obstacleTime, dirt)
      if (first < 1) {
        this.x = mix(from[0], this.x, first)
        this.y = mix(from[1], this.y, first)
        this.z = mix(from[2], this.z, first)
      }
      const arch = this.thread(from, this)
      if (arch && !this.threaded.includes(arch)) this.threaded.push(arch)
      // Only credit a continuous climb after the initial leap.
      this.climb = f.time > 1 && f.vy > 0 ? this.climb + f.vy * dt : 0
      this.bestClimb = Math.max(this.bestClimb, this.climb)
      this.speed = Math.hypot(f.vy, f.speed)
      this.distance += f.speed * dt
      this.max = Math.max(this.max, this.speed * 3.6)
      // Curled up for a flip, and the last of a jump leaving his legs.
      this.curl = f.curl
      this.spring = f.spring *= Math.exp(-dt * 3.4)
      this.lift *= Math.exp(-dt * 8)
      this.nudge *= Math.exp(-dt * 8)
      const surface = this.under(this.x, this.z, this.y - 0.25)
      const gap = this.y - surface
      this.closing = Number.isFinite(this.flightGap) && dt > 0 ? (this.flightGap - gap) / dt : 0
      this.flightGap = gap
      if (obstacle) {
        // Out of a wall of ice, or there would be nothing to fall on.
        if (this.world.buried?.(this.x, this.y, this.z)) [this.x, this.y, this.z] = from
        // A jump into a wall just drops you at the foot of it.
        if (this.gentle(0)) {
          this.x = from[0]
          this.z = from[2]
          f.speed = 0.01
          f.vy = Math.min(f.vy, 0)
          if (this.blocked(this.x, this.y, this.z)) this.belly()
        } else this.crash('Clipped an obstacle')
      } else if (f.chute > 0.6 && this.canopyStrike()) {
        this.crash('Clipped the canopy')
      } else if (this.y <= surface + feet || dirt <= 1) {
        // A roof sits above the terrain mesh. Its own pitched slabs need
        // the same whole-pose impact sweep as the walls beneath them.
        const built = this.deck(this.x, this.z, this.y - 0.25) >= surface - 1e-6
        this.contactY = built ? null : this.y
        this.y = surface + feet
        // The lean of the ground he is on, not of a drop that starts beside it.
        const grade = (x, z) => built ? this.under(x, z, surface + 1.1) : this.floor(x, z)
        const lean = (dx, dz) => {
          const a = grade(this.x + dx, this.z + dz) - surface,
            b = surface - grade(this.x - dx, this.z - dz)
          return (Math.abs(a) < Math.abs(b) ? a : b) / 0.9
        }
        const px = lean(0.9, 0),
          pz = lean(0, 0.9),
          slope = Math.hypot(px, pz)
        // How hard he meets the ground, whatever way it leans. Legs can take a
        // full glide without a flare. A dive or a steep turn is too much, and
        // so is more speed than he can run off.
        const sink =
          (px * Math.sin(f.yaw) * f.speed - pz * Math.cos(f.yaw) * f.speed - f.vy) /
          Math.hypot(1, slope)
        const dry = surface > this.sea(this.x, this.z)
        const safe =
          f.chute > 0.95 &&
          !f.stunt &&
          Math.abs(f.bank) < 0.72 &&
          sink < 6.9 &&
          f.speed < 18 &&
          dry &&
          slope < 0.86
        if (!safe && dry && this.gentle(slope)) return this.belly()
        if (safe) return this.touchdown(Math.max(0, sink))
        this.crash(
          !dry
            ? 'Water landing'
            : slope >= 0.86
              ? 'Hit the mountainside'
              : f.chute > 0.95 && f.speed >= 18
                ? 'Too fast'
                : 'Hard landing',
        )
      }
    }
  }
  // Boots down. The first footfall is what counts on the target.
  touchdown(sink) {
    const f = this.f,
      soft = sink < 3.4 && f.speed < 12
    this.mode = 'landed'
    this.landing = { ...score(this.x, this.z), sink, speed: f.speed, soft }
    const { points, ring } = this.landing
    this.reason = ring === 0 ? 'Bullseye' : points ? 'On target' : soft ? 'Smooth landing' : 'Safe landing'
    this.touch = {
      age: 0,
      sink,
      trim: f.trim,
      pitch: bodyPitch(f),
      roll: bodyRoll(f),
      fall: 0,
      // Arms up, if there is something to be glad about. Then he packs.
      glee: points > 0 ? 0 : 1,
      pull: 0,
      stow: 0,
      // On the target the flight is over: the points come once he has packed.
      wait: points > 0,
    }
    this.speed = f.speed
    this.y = this.under(this.x, this.z, this.y) + 0.96
    this.contactY = null
    this.curl = this.spring = this.lift = this.nudge = 0
    this.cycle = Math.ceil(this.cycle)
    this.walk = 1
    this.pace = f.speed
    this.yawRate = 0
  }
  // Run off the speed, let the canopy fall, haul in the lines hand over hand
  // and stuff everything back in the container. Pushing the stick hurries him.
  pack(dt, push) {
    const t = this.touch,
      brisk = dt * (1 + 1.6 * push)
    t.age += dt
    this.speed = Math.max(0, this.speed - (this.speed > 7 ? 9 : 4.8) * dt)
    if (this.speed > 0) this.advance(dt)
    this.walk += (clamp(this.speed / 1.3) - this.walk) * (1 - Math.exp(-dt * 9))
    this.pace += (this.speed - this.pace) * (1 - Math.exp(-dt * 14))
    this.stride(dt)
    this.rig += wrap(this.yaw - this.rig) * (1 - Math.exp(-dt * 2.5))
    if (this.speed < 5) t.fall = Math.min(1, t.fall + dt / 1.6)
    if (t.glee < 1 && this.speed < 2.5) {
      t.glee = Math.min(1, t.glee + (dt * (1 + 1.2 * push)) / 2.6)
      const hop = clamp((t.glee - 0.16) / 0.6) * 3
      this.lift = hop > 0 && hop < 3 ? 0.24 * Math.sin((hop % 1) * Math.PI) : 0
    }
    if (t.fall < 1 || t.glee < 1 || this.speed > 0) return
    if (t.pull < 1) t.pull = Math.min(1, t.pull + brisk / 4.4)
    else if (t.stow < 1) t.stow = Math.min(1, t.stow + brisk / 1.7)
    else if (!t.wait) this.afoot()
  }
  // Everything is back on his shoulders, and nothing more to come.
  get over() {
    return this.mode === 'landed' && this.touch.wait && this.touch.stow === 1
  }
  // The stick points where to go, measured from the camera: up is where it
  // looks. main.js hands over any free look the moment he starts to move.
  stroll(dt, x, y, run, analog) {
    const push = Math.min(1, Math.hypot(x, y))
    this.push = push
    // A thumb wobbles at the rim, so leaving a sprint takes a clear easing off.
    this.sprinting = push > 0.05 && (run || (analog && push > (this.sprinting ? 0.86 : 0.95)))
    let pace = 0
    if (push > 0.02) {
      const want = this.rig + Math.atan2(x, y)
      const error = wrap(want - this.yaw)
      // A critically damped turn, quick on the spot and wider at speed.
      const snap = 13 - 5.5 * smooth(2, SPRINT, this.speed)
      this.yawRate += (snap * snap * error - 2 * snap * this.yawRate) * dt
      this.yawRate = clamp(this.yawRate, -11, 11)
      pace = this.sprinting ? SPRINT : analog ? pushed(push) : JOG * push
      // Plant and push off again instead of drifting round a sharp turn.
      pace *= 1 - 0.8 * smooth(0.9, 2.4, Math.abs(error))
      this.idle = 0
    } else {
      this.yawRate *= Math.exp(-dt * 14)
      this.idle += dt
    }
    this.yaw += this.yawRate * dt
    this.swing(dt, x, y, push)
    // More shin in the current means more frontal area. A quadratic
    // resistance term catches a sprint much harder than a careful step.
    // Integrate drag analytically to keep motion stable at the waterline.
    const wet = smooth(0.015, 0.58, this.immersion())
    pace *= 1 - .46 * wet
    const gap = pace - this.speed
    this.speed += clamp(gap * 7, -15, 8.5 - (this.sprinting ? 1 : 4) * wet) * dt
    this.speed /= 1 + dt * wet * 4.6 * this.speed
    if (pace === 0 && this.speed < 0.06) this.speed = 0
    const fromX = this.x, fromZ = this.z
    if (this.speed > 0) this.advance(dt)
    this.wetDepth = this.mode === 'walk' ? this.immersion() : 0
    // Smooth the size of the stride, but advance it only by the ground
    // actually covered. A blocked step settles without running in place.
    const distance = Math.hypot(this.x - fromX, this.z - fromZ)
    const moving = distance > 0 ? this.speed : 0
    this.walk += (clamp(moving / 1.3) - this.walk) * (1 - Math.exp(-dt * 11))
    this.pace += (moving - this.pace) * (1 - Math.exp(-dt * 12))
    this.cycle += distance / strideLength(this.pace)
    this.settle(dt)
    this.probe()
  }
  // The camera swings round behind you while you steer to a side, and after a
  // moment once you stand still. Straight ahead it is behind you already, and
  // running towards it must not spin it.
  swing(dt, x, y, push) {
    const lag = wrap(this.yaw - this.rig)
    const aside = push > 0.02 ? Math.abs(x) / Math.hypot(x, y) : 0
    const swing =
      push > 0.02
        ? 1.15 * aside * (1 - smooth(1.9, 2.8, Math.abs(lag)))
        : 1.7 * smooth(0.7, 1.9, this.idle)
    this.rig += lag * (1 - Math.exp(-dt * swing))
  }
  // What a jump, a roll or a step up leaves behind fades out of his body.
  settle(dt) {
    this.curl *= Math.exp(-dt * 13)
    this.spring *= Math.exp(-dt * 15)
    this.lift *= Math.exp(-dt * 13)
    this.nudge *= Math.exp(-dt * 13)
    if (this.squash && (this.squash.age += dt) > 0.6) this.squash = null
  }
  // A little say over where a jump goes.
  drift(dt, x, y, grip) {
    const push = Math.min(1, Math.hypot(x, y))
    this.push = push
    if (push > 0.1) {
      this.yawRate += (clamp(wrap(this.rig + Math.atan2(x, y) - this.yaw) * 5, -grip, grip) - this.yawRate) * (1 - Math.exp(-dt * 7))
      this.idle = 0
    } else {
      this.yawRate *= Math.exp(-dt * 6)
      this.idle += dt
    }
    this.yaw += this.yawRate * dt
    this.swing(dt, x, y, push)
    return push
  }
  // A jump can carry his belt past an eave with his boots still below it.
  // Sweep the upright body through built surfaces, including the head
  // while descending. A few cm at the soles let him take a sloping step.
  bodyBlocked(x, y, z) {
    return this.blocked.sweep?.(this.x, this.y, this.z, x, y, z, 0.88, 0.84) != null || this.blocked(x, y, z)
  }
  soar(dt, x, y) {
    const l = this.leap
    l.age += dt
    // Holding on to a flip in mid-air must not turn him round, so the way he
    // faces only follows a stick that points roughly ahead.
    const ahead = Math.hypot(x, y) > 0.1 && Math.cos(this.rig + Math.atan2(x, y) - this.yaw) > 0.25
    const push = this.drift(dt, ahead ? x : 0, ahead ? y : 0, 1.5)
    this.speed += clamp((ahead ? Math.max(this.speed, 3.2 * push) : this.speed * (push > 0.3 ? 0.4 : 1)) - this.speed, -4 * dt, 5 * dt)
    l.vy -= PULL * dt
    const dx = Math.sin(this.yaw), dz = -Math.cos(this.yaw),
      nx = this.x + dx * this.speed * dt,
      nz = this.z + dz * this.speed * dt
    // Before jumping onto a steep bank, check for room to plant the
    // next step. Otherwise repeated hops can staircase up a wall.
    const bank = this.steepBank(nx, nz) && this.under(nx + dx * 0.8, nz + dz * 0.8, this.y - 0.5) > this.y - 0.96
    const up = Math.max(0, l.vy * dt)
    if (bank || this.bodyBlocked(nx, this.y + up, nz) || this.under(nx, nz, this.y - 0.5) > this.y - 0.96 + 0.4) this.speed = 0
    else {
      this.x = nx
      this.z = nz
    }
    const head = this.y + 0.84
    if (up > 0 && (this.blocked.sweep?.(this.x, head, this.z, this.x, head + up, this.z) != null ||
      this.blocked(this.x, head + up, this.z))) l.vy = 0
    const feet = this.y - 0.96
    this.y += l.vy * dt
    let tight = 0
    if (l.spin) {
      const s = l.spin
      s.age = Math.min(s.time, s.age + dt)
      const u = s.age / s.time
      l[s.axis] = s.dir * TURN * smooth(0, 1, u)
      tight = u < 0.74 ? 1 : 0
      if (u >= 1) {
        l[s.axis] = 0
        l.spin = null
      }
    }
    this.curl += (tight - this.curl) * (1 - Math.exp(-dt * (tight ? 15 : 12)))
    this.spring += (1 - this.spring) * (1 - Math.exp(-dt * 16))
    this.walk *= Math.exp(-dt * 10)
    this.pace = this.speed
    this.carryBody(l.loop)
    this.probe()
    const ground = this.under(this.x, this.z, Math.max(feet, this.y - 0.5))
    if (this.y - 0.96 <= ground && l.vy <= 0) this.alight(ground)
    // Nothing under his boots any more: the jump is a flight.
    else if (l.vy < -3 && l.top - this.y > 1.4 && this.y - 0.96 - ground > 8) this.takeWing()
  }
  // A curled body turns about its middle, which is above the hips.
  carryBody(angle) {
    this.lift = 0.17 * this.curl * (1 - Math.cos(angle))
    this.nudge = 0.17 * this.curl * Math.sin(angle)
  }
  alight(ground) {
    const l = this.leap,
      sink = -l.vy,
      s = l.spin,
      left = s ? TURN * (1 - smooth(0, 1, s.age / s.time)) : 0
    this.y = ground + 0.96
    this.leap = null
    if (ground <= this.deep(this.x, this.z)) {
      // Off the landing stage and in with a splash.
      this.f = Object.assign(launch(this.speed), { vy: -sink, yaw: this.yaw, time: 1, flight: 0, spread: 0 })
      this.curl = this.spring = this.lift = this.nudge = 0
      return this.crash('Water landing')
    }
    if (left > 1.05 || sink > 14.5) {
      // Not all the way round. That is going to sting.
      this.f = Object.assign(launch(this.speed), { vy: -sink, pitch: s?.axis === 'loop' ? -s.dir * left : 0, curl: 0 })
      this.curl = this.spring = 0
      this.belly()
      return
    }
    if (l.roll_ || sink > 10.5) {
      this.duck()
      return
    }
    this.mode = 'walk'
    this.squash = { age: 0, sink }
    this.cycle = Math.ceil(this.cycle * 2) / 2
    this.pace = this.speed
    this.walk = clamp(this.speed / 1.3)
    this.idle = 0
    this.landedFlips = l.flips
  }
  rollOn(dt, x, y) {
    const t = this.tumble
    t.age += dt
    const u = Math.min(1, t.age / t.time)
    this.drift(dt, x, y, 1.6)
    const before = this.y
    this.advance(dt)
    t.loop = -TURN * smooth(0.05, 0.95, u)
    this.curl = smooth(0, 0.17, u) * (1 - smooth(0.8, 1, u))
    this.spring = 0
    const down = smooth(0, 0.16, u) * (1 - smooth(0.82, 1, u))
    this.lift = down * (0.45 - 0.16 * Math.cos(t.loop) - 0.96)
    this.nudge = down * 0.16 * Math.sin(t.loop)
    this.walk = smooth(0.8, 1, u) * clamp(this.speed / 1.3)
    this.pace = this.speed
    this.stride(dt)
    this.probe()
    if (this.y < before - 0.9) {
      // Rolled off something.
      const loop = t.loop
      this.y = before
      this.airborne(-0.5)
      this.leap.loop = loop
      this.leap.spin = { axis: 'loop', dir: -1, age: 0.55 * u, time: 0.55 }
      return
    }
    if (u < 1) return
    this.mode = 'walk'
    this.tumble = null
    this.idle = 0
  }
  // A side-step can make the rise along the step look tiny even when
  // both boots would be planted on a wall. Check across the boot span.
  steepBank(x, z) {
    const trail = this.trail?.(x, z)
    if (Number.isFinite(trail) && trail > this.ground(x, z, this.y)) {
      return Math.hypot(
        this.floor(x + 0.2, z) - this.floor(x - 0.2, z),
        this.floor(x, z + 0.2) - this.floor(x, z - 0.2),
      ) > 0.4 * 1.35
    }
    const bank = this.ride?.park?.over
    return bank?.(x, z) > 0 && Math.hypot(
      bank(x + 0.2, z) - bank(x - 0.2, z),
      bank(x, z + 0.2) - bank(x, z - 0.2),
    ) > 0.4 * 1.35
  }
  // Take the step, or slide along whatever is in the way.
  advance(dt) {
    const steep = this.steepBank(this.x, this.z)
    for (const [bend, keep] of [[0, 1], [0.45, 0.86], [-0.45, 0.86], [0.95, 0.55], [-0.95, 0.55], [1.35, 0.25], [-1.35, 0.25]]) {
      const d = this.speed * keep * dt
      const x = this.x + Math.sin(this.yaw + bend) * d,
        z = this.z - Math.cos(this.yaw + bend) * d
      const h = this.under(x, z, this.y - 0.96 + 0.42),
        y = h + 0.96,
        built = this.deck(x, z, h + 0.01) >= h - 1e-6 || this.deck(this.x, this.z, this.y - 0.95) >= this.y - 0.961
      // Ground may slope, a floor may be a step up or down.
      const reach = built ? 0.43 : 0.0005 + d * 1.1
      if (y - this.y > reach || (!built && steep && y > this.y) || h <= this.deep(x, z)) continue
      if (this.y - y > reach) {
        if ((!built && !steep) || this.y - y > 4 || this.bodyBlocked(x, this.y, z)) continue
        // Off the end of a platform or back down a snow face.
        this.x = x
        this.z = z
        this.airborne(-0.2)
        return
      }
      if (this.bodyBlocked(x, y, z)) continue
      if (built && Math.abs(this.y - y) > 0.0005 + d * 1.1) this.lift += this.y - y
      this.x = x
      this.z = z
      this.y = y
      if (bend) this.speed *= Math.exp(-dt * (1 - keep) * 9)
      return
    }
    this.speed *= Math.exp(-dt * 16)
  }
  stride(dt) {
    this.cycle += (dt * this.pace) / strideLength(this.pace)
  }
  // Low, slow and nobody under canopy: that hurts, but only your pride.
  gentle(slope) {
    const f = this.f
    return !f.opening && f.time < 2.4 && f.vy > -10.5 && f.speed < 13 && slope < 1.15
  }
  belly() {
    const f = this.f
    this.mode = 'flop'
    this.flop = { age: 0, time: f.time, still: 0, rise: 0, flight: f.flight, spread: f.spread, hit: Math.hypot(f.vy, f.speed * 0.4), pitch: f.pitch, bank: f.bank, drop: this.y - this.under(this.x, this.z, this.y) }
    this.speed = f.speed * 0.82
    this.walk = this.pace = this.lift = this.nudge = this.curl = this.spring = 0
    this.y = this.under(this.x, this.z, this.y) + 0.96
    this.contactY = null
    this.f = null
  }
  // Slide to a stop on your chest, lie there for a beat, get up.
  slide(dt) {
    const p = this.flop
    p.age += dt
    const dx = Math.sin(this.yaw),
      dz = -Math.cos(this.yaw)
    const boots = this.y - 0.96 + 0.3
    const at = this.under(this.x, this.z, boots)
    const fall = (at - this.under(this.x + dx * 0.7, this.z + dz * 0.7, boots)) / 0.7
    const downhill = clamp(fall, -1.4, 1.4) / Math.hypot(1, fall)
    if (!p.rise) {
      this.speed = Math.max(0, Math.min(11, this.speed + 9.81 * (downhill - 0.62) * dt))
      const x = this.x + dx * this.speed * dt,
        z = this.z + dz * this.speed * dt,
        h = this.under(x, z, boots)
      if (h <= this.deep(x, z) || this.blocked(x, h + 0.5, z)) this.speed = 0
      else {
        this.x = x
        this.z = z
        // Off the lip of something: the slide becomes a real flight.
        if (this.speed > 1.5 && this.y - 0.96 - h > 0.55) {
          this.f = launch(Math.max(5, this.speed))
          Object.assign(this.f, { yaw: this.yaw, vy: -0.6, time: 0.9 })
          this.exitStride = this.exitPace = 0
          this.mode = 'air'
          this.hop = false
          this.flop = null
          return
        }
        this.y = Math.max(h + 0.96, this.y - dt * (2 + this.speed))
      }
      p.still = this.speed < 0.25 ? p.still + dt : 0
      if (p.still > 0.42 && p.age > 0.85) p.rise = 1e-4
      return
    }
    this.speed = 0
    this.y += (at + 0.96 - this.y) * (1 - Math.exp(-dt * 12))
    p.rise = Math.min(1, p.rise + dt / 1.45)
    if (p.rise < 1) return
    this.mode = 'walk'
    this.flop = this.f = null
    this.exploring = this.roaming
    this.rig = this.yaw
    this.yawRate = this.idle = 0
    this.distance = this.max = this.climb = this.bestClimb = 0
    this.threaded = []
    this.probe()
  }
  // Sample the arch in the same YXZ attitude used for the rendered rig.
  // In a loop the fabric can be below the pilot and hit first.
  canopyStrike() {
    const f = this.f
    const bank = bodyRoll(f),
      pitch = bodyPitch(f)
    const ca = Math.cos(bank),
      sa = Math.sin(bank)
    const cp = Math.cos(pitch),
      sp = Math.sin(pitch)
    const cy = Math.cos(f.yaw),
      sy = Math.sin(f.yaw)
    for (let i = -3; i <= 3; i++) {
      const width = i * 1.15 * f.chute
      const height = 5.8 - 0.105 * i * i
      const side = width * ca + height * sa
      const rise = height * ca - width * sa
      const x = this.x + side * cy - rise * sp * sy
      const y = this.y + rise * cp
      const z = this.z + side * sy + rise * sp * cy
      if (y < this.floor(x, z) + 0.22 || this.blocked(x, y, z)) return true
    }
    return false
  }
  crash(reason) {
    this.mode = 'crashed'
    this.reason = reason
  }
}
