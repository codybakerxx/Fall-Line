import R from '@dimforge/rapier3d-compat'
import { Quaternion, Vector3 } from 'three'

// The equipment uses the same solver as the pilot. Start with the final IK
// pose, still relative to the rider, before the cliff and snow sweeps move
// all bodies together. The graphics reuse the existing fleets and shadows.
export function crashGear(world, kit, pilot, gear, limbs, velocity, spin) {
  const zero = new Vector3(), grip = new Vector3(0, -.075, 0), turn = new Quaternion()
  const p = new Vector3(), q = new Quaternion()
  const release = gear === 'ski' && (velocity.lengthSq() > 16 ** 2 || Math.abs(velocity.y) > 8)
  const items = kit.wipeout(pilot, gear, release)
  const relative = new Quaternion()
  const parts = items.map(({ position, rotation, type, side, draw, hull }) => {
    const pole = type === 'pole', ski = type === 'ski'
    const free = ski && release, mass = pole ? .28 : ski ? 1.75 : 3.45
    const at = position.sub(pilot.root.position)
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(at.x, at.y, at.z).setRotation(rotation)
      .setSoftCcdPrediction(.15).setAngularDamping(2.3).setLinearDamping(free ? 1.65 : .19))
    // A slightly rounded steel edge glides over seams.
    const shape = pole ? R.ColliderDesc.capsule(.55, .014).setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 })
      : R.ColliderDesc.roundConvexHull(hull, .009)
    world.createCollider(shape.setMass(mass)
      .setFriction(pole || free ? .62 : .38).setRestitution(.04), body)
    body.setLinvel(p.crossVectors(spin, body.worldCom()).add(velocity), true)
    body.setAngvel(spin, true)
    // Bind at each actual ankle pivot. The turned-out snowboard stance
    // means the two feet have different frame orientations. Ski brakes
    // take the skis on hard falls. Pole straps pivot freely at the fist.
    function attach(limb) {
      q.copy(rotation).invert()
      relative.copy(limb.rotation())
      p.copy(pole ? grip : zero).applyQuaternion(relative).add(limb.translation()).sub(at).applyQuaternion(q)
      const joint = pole ? R.JointData.spherical(p, grip)
        : R.JointData.fixed(p, q.multiply(relative), zero, turn)
      world.createImpulseJoint(joint, body, limb, true).setContactsEnabled(false)
    }
    if (pole) attach(limbs['Glove' + side])
    else if (!ski) {
      attach(limbs.BootL)
      attach(limbs.BootR)
    } else if (!free) attach(limbs['Boot' + side])
    return { body, mass, draw }
  })
  const a = new Vector3(), b = new Quaternion()
  return {
    parts,
    sync(origin) {
      for (const { body, draw } of parts) draw(p.copy(body.translation()).add(origin), q.copy(body.rotation()))
    },
    clear() { kit.show(pilot, null) },
    play(origin, poseA, poseB, ratio, i) {
      for (const { draw } of parts) {
        p.fromArray(poseA, i).lerp(a.fromArray(poseB, i), ratio).add(origin)
        q.fromArray(poseA, i + 3).slerp(b.fromArray(poseB, i + 3), ratio)
        draw(p, q)
        i += 7
      }
    },
  }
}
