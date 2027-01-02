// The fallen bike keeps its last steering angle and suspension pose. Its
// contact shapes are taken directly from the same frames the GPU draws.
import { Matrix4, Quaternion } from 'three'
import { vec, rotation } from './figures.js'
import { radius } from './bikes.js'
import { hip } from './mtb-model.js'

const { PI, sin, cos, exp } = Math
const halfTurn = rotation(0, PI, 0)
const unit = vec(1, 1, 1)
const offset = [
  vec(), vec(), vec(0, 0.121, 0.025),
  ...[1, -1].flatMap(() => [vec(), vec(), vec(0, -0.012, 0.066), vec(), vec(), vec(0, -0.087, 0.062)]),
]

// Pilot faces -Z. The bike faces +Z. Reverse both the local X and Z
// axes, keeping the elbows and knees on the pilot's physical hinge axes.
function mountPilot(data, origin, pilot) {
  const mat = new Matrix4(), pos = vec(), size = vec(), q = new Quaternion()
  pilot.root.position.setFromMatrixPosition(mat.fromArray(data, hip * 16)).add(origin)
  pilot.root.quaternion.identity()
  pilot.joints.Pelvis.position.set(0, 0, 0)
  for (const [i, bone] of pilot.bones.entries()) {
    mat.fromArray(data, (hip + i) * 16).decompose(pos, q, size)
    bone.scale.copy(unit)
    bone.quaternion.copy(bone.parent.getWorldQuaternion(new Quaternion()).invert()).multiply(q).multiply(halfTurn)
  }
  pilot.root.visible = false
}

function readPilot(data, origin, pilot) {
  const mat = new Matrix4(), pos = vec(), q = new Quaternion(), size = vec()
  pilot.root.visible = false
  pilot.root.updateMatrixWorld(true)
  for (const [i, bone] of pilot.bones.entries()) {
    bone.matrixWorld.decompose(pos, q, size)
    q.multiply(halfTurn)
    pos.sub(origin).add(vec().copy(offset[i]).applyQuaternion(q))
    mat.compose(pos, q, unit).toArray(data, (hip + i) * 16)
  }
}

export function releaseBike(data, origin, b, ground, pilot) {
  if (pilot) mountPilot(data, origin, pilot)
  else data.fill(0, hip * 16, (hip + 15) * 16)
  const parts = Array.from({ length: hip }, (_, i) => new Matrix4().fromArray(data, i * 16))
  const source = origin.clone()
  const right = vec(cos(b.yaw), 0, -sin(b.yaw))
  const side = b.lean > 0 ? -1 : 1
  const velocity = vec(b.vx ?? sin(b.yaw) * b.speed, b.vy || 0, b.vz ?? cos(b.yaw) * b.speed)
    .multiplyScalar(0.78).addScaledVector(right, side * 1.45)
  velocity.y += 0.88
  const angular = vec(3.6 + Math.min(4, b.speed * 0.19), 1.48 * side, -3.5 * side)
    .applyQuaternion(rotation(0, b.yaw, 0))
  const at = vec(), q = new Quaternion(), size = vec()
  const transform = new Matrix4(), matrix = new Matrix4(), spin = new Matrix4()
  let body, start, supports, age = 0

  function attach(impact) {
    // Keep Rapier in the asynchronous impact chunk, off the launch path.
    const { world, rapier: R } = impact
    start = impact.origin.clone()
    at.subVectors(source, start)
    body = world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(at.x, at.y, at.z).setSoftCcdPrediction(0.16)
      .setAngularDamping(1.35).setLinearDamping(0.85))
    function shape(id, offset, orientation, desc, mass, bounce = 0.12) {
      parts[id].decompose(at, q, size)
      at.add(offset.applyQuaternion(q))
      world.createCollider(desc.setTranslation(at.x, at.y, at.z).setRotation(q.multiply(orientation))
        .setMass(mass).setFriction(0.85).setRestitution(bounce), body)
    }
    const across = rotation(0, 0, PI / 2), straight = new Quaternion()
    for (const i of [1, 2]) shape(i, vec(), across, R.ColliderDesc.roundCylinder(0.014, radius - 0.02, 0.018), 2.05, 0.32)
    shape(0, vec(0, 0.615, 0.084), rotation(0.76, 0, 0), R.ColliderDesc.capsule(0.345, 0.054), 5)
    shape(0, vec(0, 0.763, -0.298), straight, R.ColliderDesc.ball(0.07), 0.9)
    shape(4, vec(0, 0.061, 0.014), across, R.ColliderDesc.capsule(0.38, 0.022), 1.55)
    shape(5, vec(0, 0.279, 0), straight, R.ColliderDesc.capsule(0.232, 0.076), 2.4)
    for (const i of [9, 10]) shape(i, vec(), straight, R.ColliderDesc.cuboid(0.054, 0.012, 0.051), 0.57)
    body.setLinvel(velocity, true)
    body.setAngvel(angular, true)
    // Wait for the detached bike as well as the rider to be at rest. Keep
    // the replay's list of fifteen human joints unchanged.
    impact.bodies = [...impact.bodies, { body, mass: body.mass() }]
  }
  function advance(dt, rider, impact) {
    age = impact?.time ?? age + dt
    if (body) {
      origin.copy(body.translation()).add(start)
      q.copy(body.rotation())
    } else {
      // A preview can have no matching simulation. Check the handlebar
      // ends, pedals and tyre patches while tipping over on the slope.
      const t = 1 - exp(-age * 1.9)
      origin.copy(source).addScaledVector(velocity, t / 1.9)
      origin.y -= 4.905 * age * age
      if (!supports) {
        supports = []
        for (const e of [-1, 1]) {
          supports.push(vec(e * 0.4, 0.061, 0).applyMatrix4(parts[4]))
          supports.push(vec(e * 0.055, 0, 0).applyMatrix4(parts[e < 0 ? 9 : 10]))
          for (let i = 0; i < 12; i++) {
            const a = i * PI / 6
            supports.push(vec(0, radius * sin(a), radius * cos(a)).applyMatrix4(parts[e < 0 ? 1 : 2]))
          }
        }
      }
      const { x, z } = origin
      const normal = vec(ground(x - 0.2, z) - ground(x + 0.2, z), 0.4,
        ground(x, z - 0.2) - ground(x, z + 0.2)).normalize()
      const rest = new Quaternion().setFromUnitVectors(vec(0, 1, 0), normal)
        .multiply(rotation(0, b.yaw, -side * PI / 2))
        .multiply(new Quaternion().setFromRotationMatrix(parts[0]).invert())
      q.setFromAxisAngle(angular.clone().normalize(), 2 * PI * t).multiply(new Quaternion().slerp(rest, t))
      for (const point of supports) {
        at.copy(point).applyQuaternion(q)
        origin.y = Math.max(origin.y, ground(x + at.x, z + at.z) - at.y + 0.016)
      }
    }
    transform.makeRotationFromQuaternion(q)
    spin.makeRotationX((b.speed / radius) * (1 - exp(-1.8 * age)) / 1.8)
    parts.forEach((part, i) => {
      matrix.multiplyMatrices(transform, part)
      if (i === 1 || i === 2) matrix.multiply(spin)
      matrix.toArray(data, i * 16)
    })
    if (rider) readPilot(data, origin, rider)
  }
  return { attach, advance }
}
