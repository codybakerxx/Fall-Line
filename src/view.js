import { Vector3, Euler } from 'three'
import { bodyPitch, bodyRoll } from './flight.js'

const attitude = new Euler()
const hang = new Vector3()
// Frame the shared centre of pilot and canopy even when upside down.
// Chase keeps a level horizon while the helmet camera follows the pilot.
export function canopyFocus(point, f) {
  attitude.set(bodyPitch(f), -f.yaw, -bodyRoll(f), 'YXZ')
  return point.add(hang.set(0, 2.35 * f.chute, 0).applyEuler(attitude))
}

// Accumulate angles instead of reconstructing them from a lookAt vector.
// This preserves the camera's right vector across zenith and nadir.
// Let go, and after a moment the view drifts back behind the pilot.
export class Orbit {
  constructor(patience = 1.7) {
    this.patience = patience
    this.reset()
  }
  reset() {
    this.yaw = this.pitch = this.x = this.y = this.quiet = 0
    this.range = 1
  }
  // Pinch or wheel: nearer or further, within reason.
  zoom(k) {
    this.range = Math.max(0.45, Math.min(3, this.range * k))
    this.quiet = 0
  }
  drag(dx, dy) {
    this.x += dx
    this.y -= dy
    if (dx || dy) this.quiet = 0
  }
  // Hand the free look over to whoever is about to walk that way. The picture
  // does not move: what leaves here is added to the resting camera.
  release() {
    const { yaw } = this
    this.x -= yaw
    this.yaw = 0
    return yaw
  }
  center() {
    this.x = Math.round(this.yaw / (2 * Math.PI)) * 2 * Math.PI
    this.y = Math.round(this.pitch / (2 * Math.PI)) * 2 * Math.PI
  }
  update(dt, holding = false, moving = false) {
    this.quiet = holding ? 0 : this.quiet + dt
    // On the move there is no reason to keep staring at the sky.
    const back = this.quiet - (moving ? 0.35 : this.patience)
    if (back > 0) {
      // Take the short way round, starting gently.
      const ease = -Math.expm1(-3.4 * Math.min(1, back / 0.7) * dt)
      const turn = 2 * Math.PI
      this.x += (Math.round(this.x / turn) * turn - this.x) * ease
      this.y += (Math.round(this.y / turn) * turn - this.y) * ease
    }
    const alpha = -Math.expm1(-32 * dt)
    this.yaw += (this.x - this.yaw) * alpha
    this.pitch += (this.y - this.pitch) * alpha
  }
}
// Keep the glance separate from Orbit. A walker inherits the free camera's
// yaw when moving off, so turning Orbit itself would reverse the controls.
export class RearView {
  constructor() {
    this.reset()
  }
  reset() {
    this.held = false
    this.time = this.amount = 0
    this.back = null
  }
  update(dt, held) {
    this.held = held
    this.time = Math.max(0, Math.min(1, this.time + dt * (held ? 5 : -6)))
    this.amount = this.time ** 2 * (3 - 2 * this.time)
    if (!this.time) this.back = null
  }
  yaw(offset) {
    if (!this.amount) return offset
    // Pick the nearer shoulder once. A change of edge during the turn must
    // not send the camera back round the other side.
    // Starting to walk can transfer several complete turns to the rig.
    if (this.back === null || Math.abs(offset - this.back) > 1.5 * Math.PI)
      this.back = Math.PI + 2 * Math.PI * Math.floor(offset / (2 * Math.PI))
    return offset + (this.back - offset) * this.amount
  }
  tilt(pitch) {
    // Orbit can have made several full turns. Unwind only the last part.
    const turn = 2 * Math.PI
    return pitch + (Math.round(pitch / turn) * turn - pitch) * this.amount
  }
}
const ray = new Vector3()
export function chase(camera, pivot, yaw, pitch, range, floor, rockContact, radius = 0.8) {
  camera.rotation.set(pitch, -yaw, 0, 'YXZ')
  ray.set(0, 0, 1).applyQuaternion(camera.quaternion)
  // The entire boom and both lens corners must clear the survey. Keep
  // checking trees, buildings and rock formations even over open air.
  const top = floor.ceiling?.(pivot.x, pivot.z, pivot.x + range * ray.x, pivot.z + range * ray.z, radius)
  const clear = Math.min(pivot.y, pivot.y + range * ray.y) >= top + 0.19
  if (clear && !rockContact) {
    camera.position.copy(pivot).addScaledVector(ray, range)
    return range
  }
  // Pull the boom inward on contact, without changing the requested angles.
  const blocked = (d) => {
    const x = pivot.x + d * ray.x,
      y = pivot.y + d * ray.y,
      z = pivot.z + d * ray.z
    // The corners of the picture need room too, most of all beside a wall.
    if (clear) return rockContact(x, y, z)
    const g = floor(x, z)
    if (y < g + 0.19) return true
    if (radius && y < g + 6 && y < Math.max(floor(x + radius, z), floor(x - radius, z), floor(x, z + radius), floor(x, z - radius)) + 0.16) return true
    return rockContact?.(x, y, z)
  }
  let r = range
  for (let i = 1; i <= 12; i++) {
    const q = (i / 12) * range
    if (!blocked(q)) continue
    let a = q - range / 12,
      b = q
    for (let j = 0; j < 6; j++) {
      const t = (a + b) / 2
      if (blocked(t)) b = t
      else a = t
    }
    r = Math.max(0.05, a)
    break
  }
  camera.position.copy(pivot).addScaledVector(ray, r)
  return r
}

function stick(state, a, b, x, y, snow = false) {
  const d = Math.hypot(x, y)
  // Keep 30% travel playable for a slow flip, with room for hardware drift.
  // The camera and flight controls retain their fine response near center.
  const dead = snow ? 0.10 : 0.13
  const k = d > dead ? Math.min(1, (d - dead) / (1 - dead)) ** (snow ? 1 : 1.36) / d : 0
  state[a] = x * k || 0
  state[b] = y * k || 0
}
// Gamepad API button order for the standard mapping. Button edges are
// independent of the animation or physics tick rate held by the browser.
export class Pad {
  constructor() {
    this.mask = 0
    this.read(null)
  }
  read(gamepad, snow = false) {
    const axes = gamepad?.axes || []
    stick(this, 'x', 'y', axes[0] || 0, -(axes[1] || 0), snow)
    stick(this, 'rx', 'ry', axes[2] || 0, axes[3] || 0)
    // The triggers, for tilting: how far each of them is pulled.
    this.tilt = (gamepad?.buttons[7]?.value || 0) - (gamepad?.buttons[6]?.value || 0)
    let bits = 0
    gamepad?.buttons.forEach((b, i) => {
      if (b.pressed) bits |= 1 << i
    })
    this.down = bits & ~this.mask
    this.mask = bits
    this.bumper = !!(bits & 48)
    this.lookBack = !!(bits & (1 << 10))
    this.connected = !!gamepad
  }
  pressed(button) {
    return !!(this.down & (1 << button))
  }
}
