import { chase } from './view.js'
import { smooth } from './world.js'

// Keep the horizon steady across a lip. A camera operator follows the fall
// line, not the attitude of the gear, and lets the rider rise in the frame.
const ease = (rate, dt) => -Math.expm1(-rate * dt)
const clamp = (x, r) => Math.max(-r, Math.min(r, x))

export class SnowFollow {
  update(b, y, dt) {
    const speed = Math.hypot(b.vx, b.vz),
      // Looking along the pipe keeps both rims visible while the rider
      // turns almost vertically up a wall and drops back down it.
      slope = b.inPipe ? -0.30 : Math.atan2(b.vy, Math.max(2, speed)),
      reset = this.rider !== b
    if (reset) {
      this.rider = b
      this.y = y
      this.pitch = this.grade = b.air ? 0 : slope
      this.horizon = this.pitch
      this.offset = 0
      this.lift = 0
      this.pressView = this.pressTarget = 0
      this.lastFrame = null
      this.room = Infinity
      this.bank = this.lead = this.speed = this.float = this.dip = 0
    }
    // Height follows whole 120 Hz simulation steps. A 90 Hz display sees
    // alternating one- and two-step frames. Predict with that same travel
    // or the rider bobs against the horizon even on a perfectly flat grade.
    const moved = b.time && !reset ? b.time - this.time : this.y === y ? 0 : dt
    this.time = b.time
    if (!dt) return
    // Keep following the takeoff slope through a jump. Only a long drop
    // gradually pulls the camera down. A landing compresses the legs first.
    const falling = b.air && b.air > 0.6 && slope < this.pitch
    // A short upturned lip should raise the rider into view while the
    // camera still sees the landing. A sustained climb will catch up.
    const rising = slope > this.horizon
    this.horizon += (slope - this.horizon) * ease(b.air ? 0 : rising ? 0.82 : 4.6, dt)
    const approach = b.inPipe || b.air ? slope : Math.min(slope, this.horizon + .12)
    this.grade += (approach - this.grade) * ease(!b.air ? 6.8 : falling ? 1.45 : 0, dt)
    this.pitch += (this.grade - this.pitch) * ease(13, dt)
    this.float += ((b.air ? 1 : 0) - this.float) * ease(b.air ? 3 : 6, dt)
    this.speed += (Math.min(speed / 24, 1) - this.speed) * ease(4.5, dt)
    const travel = Math.tan(clamp(this.pitch, 1.12)) * speed
    // The camera's allowance must not shrink 25 cm on the single frame
    // when the edges touch down. Let the knees settle first.
    const offset = (this.y + travel * moved - y) * Math.exp(-dt * (13 - 6 * this.float))
    const goal = clamp(offset, 0.38 + 0.25 * this.float)
    this.offset += clamp(goal - this.offset, 3.4 * dt)
    this.y = y + this.offset
    // Ease from one shoulder to the other. Steering already moves the
    // velocity heading. Never chase a spin or swing round a switch landing.
    const steer = b.air || b.rail || b.inPipe ? 0 : b.edge * Math.min(1, speed / 9)
    // On a sustained nose or tail press, ease out to see the gap below
    // the raised end. Stay on one side even when the rider switches feet.
    const press = b.rail && !b.rotating ? smooth(.32, .93, Math.abs(b.press || 0)) * Math.cos(b.turn || 0) ** 2 : 0
    this.pressTarget += (press - this.pressTarget) * ease(9.6, dt)
    this.pressView += (this.pressTarget - this.pressView) * ease(9.6, dt)
    this.bank += (steer - this.bank) * ease(5, dt)
    this.lead += (this.bank - this.lead) * ease(8, dt)
    this.dip += (Math.min(1, b.squash) - this.dip) * ease(13, dt)
  }
  // Lift the end of the boom over the snow before shortening it. On a
  // steep run the 80 cm wall probe used on foot intersects the uphill
  // side even at the pivot. No amount of shortening can fix that.
  chase(camera, pivot, yaw, pitch, reach, floor, solid, dt, tilt = 0, roof = false) {
    // A photo can advance the rider without drawing each intermediate
    // frame. Settle on the new shot once, never on a redraw at rest.
    const cut = this.lastFrame === null || (!dt && this.lastFrame !== this.rider.time)
    this.lastFrame = this.rider.time
    // Keep the lens looking down the channel, a little inside the wall.
    // The rider travels to the third of the screen nearest the lip. Follow
    // the actual distance across the pipe all the way through touchdown.
    const b = this.rider,
      follow = roof ? 0 : smooth(0.6, 1, Math.cos(yaw - b.way) * Math.cos(tilt)),
      side = (b.pipeSide || 0) * follow,
      pipe = (b.pipeBlend || 0) * follow
    reach *= 1 + 0.21 * pipe
    // A steep kicker points the lens at the sky. As the rider climbs,
    // reveal the landing beneath them, then hand back to the descent.
    // Keep the flight heading independent of the spinning board.
    if (b.air && !b.pipeBlend && !roof) {
      const reveal = smooth(0, 1.28, b.air) * smooth(0.04, 0.86, b.left ?? 1) *
        smooth(0.6, 1, Math.cos(yaw - b.way) * Math.cos(tilt))
      pitch -= reveal * Math.max(0, pitch - tilt + 0.59)
    }
    // Ease inside the channel and lower the lens at the apex, keeping
    // the kicked-up tail clear of the far rim. Return before touchdown.
    const high = b.air ? pipe * smooth(0, 0.82, b.air) * smooth(0, 0.82, b.left ?? 1) : 0
    yaw += (0.095 + 0.235 * high) * side + 0.33 * this.pressView * follow
    pitch += 0.11 * pipe + 0.29 * high
    if (!roof) {
      const dx = -Math.sin(yaw), dz = Math.cos(yaw)
      pivot.y = Math.max(pivot.y, floor(pivot.x, pivot.z) + 0.35)
      // Find the highest line of sight along the whole horizontal span.
      // A crest beyond the end of the raised arm cannot push it higher.
      const count = Math.max(14, Math.ceil(reach / 0.35))
      let limit = -Infinity, buffer = -Infinity
      for (let i = 1; i <= count; i++) {
        const d = i * reach / count,
          h = floor(pivot.x + d * dx, pivot.z + d * dz) - pivot.y,
          cap = Math.acos((i - 0.5) / count)
        limit = Math.max(limit, Math.min(cap, Math.atan2(h + 0.23, d)))
        buffer = Math.max(buffer, Math.min(cap, Math.atan2(h + 0.24 + Math.min(0.34, 0.09 * d), d)))
      }
      // Approach the soft limit early. Follow a falling crest gently.
      // Orbit input can still tip through either pole on a clear jump.
      const level = pitch - tilt,
        wanted = Math.max(0, level + buffer)
      this.lift += (wanted - this.lift) * (cut ? 1 : ease(wanted > this.lift ? 13 : 3.2, dt))
      this.lift = Math.max(this.lift, level + limit)
      pitch = Math.max(-1.48, level - this.lift) + tilt
    }
    let open = chase(camera, pivot, yaw, pitch, reach, floor, solid, 0)
    // A lip of solid rock can project past the underlying height field.
    // Swing just clear of it instead of retracting the arm by metres
    // over one frame. Keep the user's orbit and enclosed spaces literal.
    if (open < reach && !roof && Math.abs(Math.sin(tilt / 2)) < 0.01) {
      const limit = Math.min(0.6, Math.PI / 2 + pitch - tilt - 0.08)
      let step = 0
      while (step < limit && open < reach) {
        step = Math.min(limit, step * 2 + 0.012)
        open = chase(camera, pivot, yaw, pitch - step, reach, floor, solid, 0)
      }
      if (open === reach) this.lift += step
      else open = chase(camera, pivot, yaw, pitch, reach, floor, solid, 0)
    }
    if (open < this.room || cut) this.room = open
    else this.room += (open - this.room) * ease(6, dt)
    if (this.room < open) camera.position.lerp(pivot, 1 - this.room / open)
    if (pipe) {
      // Reserve a little space for Grab and Grind on upright phones.
      const portrait = smooth(1, 0.59, camera.aspect)
      camera.rotateY(Math.min(0.19, camera.aspect * (0.22 - 0.025 * portrait)) * side -
        0.06 * camera.aspect * portrait * pipe)
      // On the right wall frame the outstretched hand above Grind.
      // Keep the rider on the same side as the lip throughout the air.
      camera.rotateX(-(0.095 + 0.12 * portrait * Math.max(0, side)) * high)
    }
    return this.room
  }
}

// Like the Grab button on touch, start centred. Keep A/D and the left
// stick free to spin from the first frame. Don't turn leftover arrow or
// right-stick input into a flip or pan.
const centreGrip = [0, 0]
export class GrabControl {
  constructor() {
    this.clear()
  }
  clear() {
    this.arrows = this.pad = false
  }
  read(grab, arrowsX, arrowsY, pad) {
    if (grab) {
      if (arrowsX || arrowsY) this.arrows = true
      if (pad.bumper && Math.hypot(pad.rx, pad.ry) > 0.22) this.pad = true
      if (this.arrows) return [arrowsX, arrowsY]
      if (this.pad) return [pad.rx, -pad.ry]
      return centreGrip
    } else {
      if (!arrowsX && !arrowsY) this.arrows = false
      if (!pad.rx && !pad.ry) this.pad = false
    }
    return null
  }
}
