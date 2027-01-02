// Rapier stays in the lazy impact bundle. Only the pieces within reach of
// the current tumble get colliders. A moving car can arrive after the crash.
import R from '@dimforge/rapier3d-compat'
import { Vector3, Quaternion } from 'three'

const pos = new Vector3(), rot = new Quaternion()
function transform(o, origin) {
  pos.subVectors(o, origin)
  rot.set(o.qx, o.qy, o.qz, o.qw)
}

export class LiftBodies {
  constructor(world, lift, origin, clock) {
    this.world = world
    this.origin = origin
    this.lift = lift
    this.clock = clock
    this.members = new Map()
    this.last = new Vector3()
    this.refreshAt = -Infinity
    this.refresh(0, this.last)
  }
  refresh(t, p) {
    const { members, origin, world, lift } = this
    // At 8 m/s a new cabin can move 1.6 m between refreshes. Refresh
    // independently of the far larger terrain mesh and scenery window.
    if (t < this.refreshAt && p.distanceToSquared(this.last) < 9) return
    this.last.copy(p)
    this.refreshAt = t + .2
    const time = t + this.clock
    const x = p.x + origin.x, y = p.y + origin.y, z = p.z + origin.z
    if (lift.nearLine(x, y, z, 9)) for (const o of lift.near(x, y, z, 8, time)) {
      const current = members.get(o.id)
      if (current && !!current.body === !!o.dynamic) {
        current.seen = time
        continue
      }
      if (current) this.remove(current)
      transform(o, origin)
      const shape = o.shape === 'capsule' ? R.ColliderDesc.capsule(o.half, o.r) : R.ColliderDesc.cuboid(o.hx, o.hy, o.hz)
      const body = o.dynamic ? world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(pos.x, pos.y, pos.z).setRotation(rot)) : null
      if (!body) shape.setTranslation(pos.x, pos.y, pos.z).setRotation(rot)
      const collider = world.createCollider(shape.setFriction(o.kind === 'cable' ? .36 : .63).setRestitution(.035), body ?? undefined)
      members.set(o.id, { collider, body, o, seen: time })
    }
    for (const record of members.values()) if (record.seen !== time) this.remove(record)
  }
  remove({ collider, body, o }) {
    if (body) this.world.removeRigidBody(body)
    else this.world.removeCollider(collider, false)
    this.members.delete(o.id)
  }
  move(t) {
    for (const { body, o } of this.members.values()) if (body) {
      transform(this.lift.pose(o, this.clock + t), this.origin)
      body.setNextKinematicTranslation(pos)
      body.setNextKinematicRotation(rot)
    }
  }
}

// Resolve the primary impulse once before distributing velocities to
// limbs. Keep most of a glancing slide and very little normal rebound.
export function liftImpulse(hit, origin, velocity, spin) {
  const n = new Vector3(hit.nx, hit.ny, hit.nz)
  const frame = new Vector3(hit.vx, hit.vy, hit.vz)
  const point = new Vector3(hit.px, hit.py, hit.pz).sub(origin)
  velocity.sub(frame)
  const approach = Math.max(0, -velocity.dot(n))
  const direct = approach / Math.max(1, velocity.length())
  if (hit.fabric) {
    // A snag during opening pulls the harness without relocating the
    // pilot to the tip of the canopy.
    velocity.multiplyScalar(.65).addScaledVector(n, approach * .42)
  } else {
    velocity.addScaledVector(n, approach).multiplyScalar(.93 - .39 * direct)
    velocity.addScaledVector(n, Math.min(1.15, approach * .042))
  }
  velocity.add(frame)
  spin.addScaledVector(point.cross(n).clampLength(0, .9), Math.min(5.2, .13 * hit.speed))
  return n
}
