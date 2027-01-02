import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { clamp, smooth } from './world.js'
import { stepFlight } from './flight.js'
import { crashGear } from './crash-gear.js'
import { LiftBodies, liftImpulse } from './lift-bodies.js'

const V = T.Vector3,
  Q = T.Quaternion
const zero = new V(),
  axis = new V(1, 0, 0)
const dt = 1 / 180
export async function preparePhysics() {
  await R.init()
}

// The staging grid is reused only after Rapier has copied it into WASM.
// A generation protects against two impacts or practice runs interleaving.
const n = 140, rows = n + 1
let points, indices, generation = 0
function patchStorage() {
  if (points) return
  points = new Float32Array(rows * rows * 3)
  indices = new Uint32Array(n * n * 6)
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * rows + i, b = a + rows
      indices[k++] = a
      indices[k++] = b
      indices[k++] = a + 1
      indices[k++] = a + 1
      indices[k++] = b
      indices[k++] = b + 1
    }
}

function sampleRows(height, o, cell, dx, dz, start, end) {
  for (let j = start, k = start * rows * 3; j < end; j++)
    for (let i = 0; i <= n; i++) {
      const x = dx + (i - n / 2) * cell,
        z = dz + (j - n / 2) * cell
      points[k++] = x
      points[k++] = height(o.x + x, o.z + z) - o.y
      points[k++] = z
    }
}

function samePatch(p, o, y) {
  return p && p.generation === generation && p.x === o.x && p.y === o.y && p.z === o.z && p.surfaceY === y
}

// The piste and the ramps are two different meshes. Sample their upper
// envelope, keeping the lower floor inside ice caves. Bridges and roofs
// remain separate obstacles, never a vertical extrusion down to the bed.
function impactLand(run, at) {
  const { world } = run, survey = world.surface ?? world.height, park = run.ride?.park
  const near = park?.pieces?.some(p => Math.abs(at.x - p.x) < p.r + 26 && Math.abs(at.z - p.z) < p.r + 26)
    ?? !!park?.over?.(at.x, at.z)
  const layer = at.y
  return {
    water: world.water,
    cell: near || run.trail?.near?.(at.x, at.z, 26) ? 0.36 : 1.6,
    height(x, z) {
      const bed = survey(x, z, layer)
      const h = run.trail ? Math.max(bed, run.trail(x, z)) : bed
      if (!park) return h
      const sheet = park.drawn?.(x, z)
      if (Number.isFinite(sheet)) return Math.max(h, sheet)
      return park.over(x, z) > 0 ? Math.max(h, park.top(x, z)) : h
    },
  }
}

// Only straight, uninflated flights with an imminent surface strike. Repeat
// the integrator with the last controls, without touching any live trick.
function preparePatch(run) {
  const { f, flightInput } = run
  if (!f || !flightInput || run.flightGap > 18 || f.opening || f.rollTurn || f.loopTurn || flightInput.stunt || run.speed < 12) return
  if (run.flightGap > 3 + 0.15 * Math.max(run.closing, -f.vy)) return
  const predicted = { ...f }, step = 1 / 120
  let { x, y, z } = run
  for (let i = 0; i < 16; i++) {
    stepFlight(predicted, step, flightInput)
    x += Math.sin(predicted.yaw) * predicted.speed * step
    z -= Math.cos(predicted.yaw) * predicted.speed * step
    y += predicted.vy * step
    const surfaceY = run.under(x, z, y - 0.25) + (0.96 - 0.58 * predicted.flight)
    if (y > surfaceY) continue
    patchStorage()
    let p = run.impactPatch
    if (!samePatch(p, { x, y, z }, surfaceY)) p = run.impactPatch = { x, y, z, surfaceY, generation: ++generation, ready: 0 }
    // A short slice once per presented frame. Finish any remaining rows
    // synchronously on contact, or discard them after a change of course.
    const land = p.land ??= impactLand(run, { x, y: surfaceY, z })
    const until = performance.now() + 0.65, end = Math.min(rows, p.ready + 18)
    while (p.ready < end) {
      const next = Math.min(end, p.ready + 3)
      sampleRows(land.height, p, land.cell, 0, 0, p.ready, next)
      p.ready = next
      if (performance.now() >= until) break
    }
    return
  }
}

function groundMesh(w, land, o, cell, dx = 0, dz = 0, start = 0) {
  patchStorage()
  generation++
  sampleRows(land.height, o, cell, dx, dz, start, rows)
  const shape = R.ColliderDesc.trimesh(points, indices, R.TriMeshFlags.FIX_INTERNAL_EDGES)
  const collider = w.createCollider(shape.setFriction(0.8).setRestitution(0.045))
  collider.clearShapeCache()
  return collider
}

// The stretched cloth returns some of the normal speed, while a basket
// absorbs most of the blow. Preserve the direction along the surface and
// give an off-centre hit a tumble before handing each limb to the solver.
function balloonHit(hit, velocity, spin, yaw) {
  const n = new V(hit.nx, hit.ny, hit.nz).normalize()
  const fabric = hit.kind === 'fabric'
  const inward = velocity.dot(n)
  const speed = velocity.length()
  spin.addScaledVector(new V().crossVectors(n, velocity), fabric ? 0.064 : 0.12)
  spin.addScaledVector(new V(Math.cos(yaw), 0, Math.sin(yaw)), Math.min(3.6, speed * 0.09))
  velocity.addScaledVector(n, -inward).multiplyScalar(fabric ? 0.8 : 0.38)
  const rebound = Math.max(0, -inward) * (fabric ? 0.52 : 0.1)
  velocity.addScaledVector(n, Math.max(rebound, inward))
  // A nearly vertical strike still has to slide off the crown or rim.
  if (n.y > 0.7 && Math.hypot(velocity.x, velocity.z) < 4) {
    velocity.x = Math.sin(yaw) * 4
    velocity.z = -Math.cos(yaw) * 4
  }
  velocity.clampLength(0, speed)
  return n.multiplyScalar(1.12)
}

// The flight contact probe is at the pelvis. At grazing incidence even a
// metre of rewind along the flight path can leave the far arm behind a cliff.
// Sweep the actual limb shapes from the clear side of the face, then shift
// every joint together by the least distance needed to clear the rock.
function placeOnSurface(ground, land, origin, parts) {
  const { x, z } = origin
  const h = land.height
  const normal = new V(
    h(x - 0.02, z) - h(x + 0.02, z),
    0.04,
    h(x, z - 0.02) - h(x, z + 0.02),
  ).normalize()
  sweepPose([ground], parts, normal, 2)
}

// On a grazing hit, backing up along the flight path leaves the outside
// arm on the wrong side of a thin wall. Find the struck face from the last
// stretch of the approach. A near miss by the pelvis (e.g. a helmet hit)
// can still fit against the obstacle along the incoming direction.
function approachNormal(nearby, velocity) {
  const direction = velocity.clone().normalize()
  const ray = new R.Ray(direction.clone().multiplyScalar(-1.8), direction)
  let distance = 2.25, normal
  for (const c of nearby) {
    const hit = c.castRayAndGetNormal(ray, distance, true)
    if (hit && hit.timeOfImpact > 0 && direction.dot(hit.normal) < -.0001) {
      distance = hit.timeOfImpact
      normal = hit.normal
    }
  }
  return normal ? new V().copy(normal).normalize() : null
}

// Start on the approach side, then bring the whole pose up to the first
// contact. A preset backwards jump can miss the face or put the trailing
// limbs through a different object. Use only obstacles within reach.
function sweepPose(colliders, parts, normal, margin) {
  const shift = normal.clone().multiplyScalar(margin)
  const inward = normal.clone().negate()
  const from = new V()
  let distance = margin
  for (const { body } of parts) {
    const c = body.collider(0)
    from.copy(c.translation()).add(shift)
    const rot = c.rotation()
    for (const surface of colliders) {
      const hit = surface.castShape(zero, c.shape, from, rot, inward, 0.008, distance, true)
      if (hit) distance = Math.min(distance, hit.time_of_impact)
    }
  }
  if (distance < margin) {
    shift.multiplyScalar(1 - distance / margin)
    for (const { body } of parts) body.setTranslation(from.copy(body.translation()).add(shift), true)
    return true
  }
  return false
}

// A hand can hit the hanger just as a helmet overlaps its clamp, or a
// binding can touch a platform below a wall. Correct only real contacts,
// each along its own normal, preserving every joint and binding.
function fitLift(ropes, parts) {
  const near = []
  for (const { collider } of ropes.members.values()) {
    const point = collider.projectPoint(zero, true)?.point
    if (point && v.copy(point).lengthSq() < 4) near.push(collider)
  }
  for (let pass = 0; pass < 4; pass++) {
    let deepest
    for (const { body } of parts) {
      const limb = body.collider(0)
      for (const surface of near) {
        const hit = surface.contactCollider(limb, 0)
        if (hit && hit.distance < (deepest?.distance ?? 0)) deepest = hit
      }
    }
    if (!deepest) break
    for (const { body } of parts)
      body.setTranslation(v.copy(body.translation()).addScaledVector(deepest.normal1, .008 - deepest.distance), true)
    ropes.world.propagateModifiedBodyPositionsToColliders()
  }
}

// Integrate smoothstep analytically. At the same wall time, long and short
// render frames now feed exactly the same number of fixed steps to the solver.
function simulationTime(age) {
  const t = clamp((age - 0.24) / 0.69)
  const eased = 0.69 * t * t * t * (1 - 0.5 * t) + Math.max(0, age - 0.93)
  return age * 0.39 + 0.61 * eased
}

// Each body is defined about its actual Blender pivot. The collider is offset
// to put its centre of mass in the segment. Values are metres, kg and radians.
function anatomy() {
  const list = [
    ['Pelvis', 11, [0.154, 0.093, 0.117], [0, 0, 0]],
    [
      'Torso',
      27,
      [0.174, 0.197, 0.156],
      [0, 0.213, 0.024],
      [-0.57, 0.47, -0.54, 0.54, -0.46, 0.46],
      0.31,
    ],
    ['Helmet', 5.4, [0.151], [0, 0.121, -0.025], [-0.69, 0.88, -1.05, 1.05, -0.48, 0.48], 0.047],
  ]
  for (const s of [-1, 1]) {
    const id = s < 0 ? 'L' : 'R'
    list.push(
      [
        'Upper' + id,
        2.65,
        [0.09, 0.072],
        [0, -0.154, 0],
        [-1.04, 1.7, -1.2, 1.2, s < 0 ? -2.39 : -0.17, s < 0 ? 0.17 : 2.39],
        0.029,
      ],
      ['Lower' + id, 1.6, [0.082, 0.057], [0, -0.134, 0], [-0.08, 2.32]],
      [
        'Glove' + id,
        0.63,
        [0.042, 0.052],
        [0, -0.072, -0.012],
        [-0.73, 0.73, -0.62, 0.62, -0.46, 0.46],
        0.0023,
      ],
      [
        'Thigh' + id,
        8.52,
        [0.133, 0.089],
        [0, -0.212, 0],
        [-0.57, 1.86, -0.63, 0.63, s < 0 ? -0.78 : -0.15, s < 0 ? 0.15 : 0.78],
        0.118,
      ],
      ['Shin' + id, 3.85, [0.14, 0.066], [0, -0.2, 0], [-2.38, 0.032]],
      [
        'Boot' + id,
        1.46,
        [0.061, 0.065, 0.132],
        [0, -0.037, -0.061],
        [-1.07, 0.46, -0.41, 0.41, -0.34, 0.34],
        0.008,
      ],
    )
  }
  return list
}

const qa = new Q(),
  qb = new Q(),
  qc = new Q(),
  angles = new T.Euler(),
  allowed = new T.Euler(),
  v = new V(),
  dv = new V(),
  torque = new V()
// Damped angular stops with equal-and-opposite impulses on both connected
// bodies. Inside the envelope, only weak passive resistance remains.
function limitJoint(p) {
  const { body, parent, limits: L, inertia } = p
  if (!inertia) return
  qa.copy(parent.rotation())
  qb.copy(qa).invert().multiply(qc.copy(body.rotation()))
  angles.setFromQuaternion(qb, 'ZXY')
  allowed.set(
    clamp(angles.x, L[0], L[1]),
    clamp(angles.y, L[2], L[3]),
    clamp(angles.z, L[4], L[5]),
    'ZXY',
  )
  qc.setFromEuler(allowed).multiply(qb.invert())
  const angle = Math.acos(Math.min(1, Math.abs(qc.w))) * 2
  torque.set(qc.x, qc.y, qc.z).applyQuaternion(qa).normalize()
  dv.copy(body.angvel()).sub(parent.angvel())
  const correctionRate = dv.dot(torque) * Math.sign(qc.w)
  const force = angle > 0.003 ? Math.sign(qc.w) * Math.max(0, angle * 1820 - correctionRate * 60) : 0
  torque
    .multiplyScalar(force)
    .addScaledVector(dv, -2.8)
    .multiplyScalar(inertia * dt)
  torque.clampLength(0, inertia * 6)
  body.applyTorqueImpulse(torque, true)
  parent.applyTorqueImpulse(torque.negate(), true)
}

export class Impact {
  static prepare = preparePatch
  constructor(pilot, run, scenery = [], strike = null, kit = null, ropeway = null) {
    this.rapier = R
    this.world = new R.World({ x: 0, y: -9.81, z: 0 })
    const w = this.world
    w.timestep = dt
    w.numSolverIterations = 10
    this.time = 0
    this.steps = 0
    this.age = 0
    this.rest = 0
    this.speed = run.speed
    this.pilot = pilot
    this.parts = []
    this.level = 0
    this.sound = 0
    this.splash = false
    this.water = false
    this.seaAt = (x, z) => Math.max(run.sea?.(x, z) ?? 0, run.world.wadeLevel?.(x, z) ?? 0,
      strike ? run.world.river?.(x, z) ?? 0 : 0)
    this.sea = this.seaAt(run.x, run.z)
    this.grounded = 0
    this.finished = false
    this.strike = strike
    const f = run.f
    // A rider leans off the board. The last posed hips, not a point 96 cm
    // above the bindings, are the pivot even midway through an inversion.
    const origin = this.origin = run.b || run.bike ? pilot.root.position.clone() : new V(run.x, run.contactY ?? run.y, run.z)
    const velocity = new V(Math.sin(f.yaw) * f.speed, f.vy, -Math.cos(f.yaw) * f.speed)
    // Resolve intrinsic yaw, pitch and bank rates about the actual flight axes.
    const spin = new V(0, 0, -(run.rollRate || 0)).applyQuaternion(pilot.root.quaternion)
    spin.add(new V(run.pitchRate || 0, 0, 0).applyAxisAngle(new V(0, 1, 0), -f.yaw))
    spin.y -= run.turnRate || 0
    const rewind = strike ? balloonHit(strike, velocity, spin, f.yaw) : new V()
    const liftHit = ropeway?.hit
    const face = liftHit && liftImpulse(liftHit, origin, velocity, spin)
    if (face && Math.abs(face.y) < .64) this.wallNormal = face
    if (ropeway) this.ropes = new LiftBodies(w, ropeway.lift, origin, ropeway.time, liftHit)
    if (strike?.kind === 'fabric') {
      // The cloth first yields beneath him. Spread the normal impulse
      // across the dimple's first compression and release, keeping the
      // sideways speed and spin. Every joint gets the same acceleration.
      const normal = new V(strike.nx, strike.ny, strike.nz).normalize()
      const rebound = Math.max(0, velocity.dot(normal))
      this.spring = normal.multiplyScalar(rebound + Math.min(23, 0.8 * rebound))
      velocity.sub(this.spring)
      rewind.multiplyScalar(0.65)
    }
    if (strike || liftHit) this.speed = velocity.length()
    const staged = !strike && !run.b && run.contactY != null && samePatch(run.impactPatch, origin, run.y)
    const land = this.land = staged ? run.impactPatch.land : impactLand(run, run)
    this.groundX = this.groundZ = 0
    // After striking a balloon the landing site can be hundreds of metres
    // away. Build contact geometry there, once he approaches the mountain.
    this.cell = strike ? 0.8 : land.cell
    this.ground = strike ? null : groundMesh(w, land, origin, this.cell, 0, 0, staged ? run.impactPatch.ready : 0)
    run.impactPatch = null
    this.scenery = scenery
    this.proxies = []
    this.local = new V()
    if (!strike) this.obstacles(0, 0, 0)
    pilot.root.updateMatrixWorld(true)
    const byName = {}
    spin.clampLength(0, 6)
    for (const [name, mass, shape, offset, limits, inertia] of anatomy()) {
      const node = pilot.joints[name]
      const pivot = node.getWorldPosition(new V()).sub(pilot.root.position).add(rewind)
      const rotation = node.getWorldQuaternion(new Q())
      const body = w.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(pivot.x, pivot.y, pivot.z)
          .setRotation(rotation)
          .setSoftCcdPrediction(0.15)
          .setAngularDamping(1.52)
          .setLinearDamping(0.19),
      )
      const desc =
        shape.length === 1
          ? R.ColliderDesc.ball(...shape)
          : shape.length === 2
            ? R.ColliderDesc.capsule(...shape)
            : R.ColliderDesc.roundCuboid(...shape, 0.012)
      w.createCollider(
        desc
          .setTranslation(...offset)
          .setMass(mass)
          .setFriction(0.68)
          .setRestitution(0.075),
        body,
      )
      const point = body.worldCom()
      body.setLinvel(new V().crossVectors(spin, new V().copy(point).sub(rewind)).add(velocity), true)
      body.setAngvel(spin, true)
      const parent = byName[node.parent.name]
      if (parent) {
        const hinge = limits.length === 2
        const desc = hinge
          ? R.JointData.revolute(node.position, zero, axis)
          : R.JointData.spherical(node.position, zero)
        const joint = w.createImpulseJoint(desc, parent, body, true)
        joint.setContactsEnabled(false)
        if (hinge) {
          joint.setLimits(...limits)
          joint.configureMotorVelocity(0, 1.6)
        }
      }
      this.parts.push({ node, body, parent, limits, inertia, mass, name })
      byName[name] = body
    }
    // The leg wing can crumple freely, but it cannot stretch beyond its
    // sewn span. Without that tension, a high-speed wall hit can fling
    // the boots more than 1.6 m apart before the hip stops catch up.
    if (!run.b && !run.bike && !run.snowy) {
      w.createImpulseJoint(R.JointData.rope(.66, zero, zero), byName.ShinL, byName.ShinR, true)
      w.createImpulseJoint(R.JointData.rope(1.0, zero, zero), byName.BootL, byName.BootR, true)
    }
    this.gear = run.b && kit ? crashGear(w, kit, pilot, run.b.gear, byName, velocity, spin) : null
    this.wind = this.gear ? {} : null
    this.bodies = this.gear ? this.parts.concat(this.gear.parts) : this.parts
    if (!strike) {
      const obstacle = run.b ? run.b.hitSolid : run.contactY == null
      if (liftHit) {
        // Do not rewind the pilot to a piece caught by the parachute.
        const struck = !liftHit.fabric && this.ropes.members.get(liftHit.id)?.collider
        if (struck && sweepPose([struck], this.bodies, face, 1.8)) w.propagateModifiedBodyPositionsToColliders()
      } else if (obstacle && velocity.lengthSq() > 0 && this.proxies.length) {
        const nearby = this.proxies.filter(c => {
          const point = c.projectPoint(zero, true)?.point
          return point && v.copy(point).lengthSq() < 12
        })
        if (nearby.length) {
          const normal = approachNormal(nearby, velocity)
          if (normal && Math.abs(normal.y) < .64) this.wallNormal = normal
          const outward = normal ?? velocity.clone().normalize().negate()
          if (sweepPose(nearby, this.bodies, outward, 1.8)) w.propagateModifiedBodyPositionsToColliders()
        }
      }
      if (land.height(origin.x, origin.z) > 0) placeOnSurface(this.ground, land, origin, this.bodies)
      w.propagateModifiedBodyPositionsToColliders()
      if (this.ropes?.members.size) fitLift(this.ropes, this.bodies)
    }
    this.pelvis = byName.Pelvis
    this.center = pilot.root.position.clone()
    this.limbs = byName
    this.sync()
  }
  obstacles(dx, dy, dz) {
    const { world: w, origin, scenery, proxies } = this
    // A fast tumble can cross multiple patches, including a long slide
    // straight down a wall. Retire the previous window in its entirety.
    for (const c of proxies) {
      const body = c.parent()
      if (body) w.removeRigidBody(body)
      else w.removeCollider(c, false)
    }
    proxies.length = 0
    this.local.set(dx, dy, dz)
    for (const source of scenery) {
      for (const proxy of source.getColliders(origin.x + dx, origin.y + dy, origin.z + dz, 20)) {
        if (proxy.shape === 'trimesh') {
          // Outcrops have holes, overhangs and ledges. The local patch uses
          // the same triangles and impact-relative coordinates as groundMesh.
          const patch = R.ColliderDesc.trimesh(
            proxy.vertices,
            proxy.indices,
            R.TriMeshFlags.FIX_INTERNAL_EDGES,
          )
          const c = w.createCollider(patch.setTranslation(dx, dy, dz).setFriction(0.75).setRestitution(0.08))
          c.clearShapeCache()
          proxies.push(c)
          continue
        }
        const { shape, x, y, z, hx, hy, hz, yaw = 0, roll = 0, r, vx = 0 } = proxy
        const cd =
          shape === 'cylinder' ? R.ColliderDesc.cylinder(hy, r) : R.ColliderDesc.cuboid(hx, hy, hz)
        const moving = vx
          ? w.createRigidBody(
              R.RigidBodyDesc.kinematicVelocityBased()
                .setTranslation(x - origin.x, y - origin.y, z - origin.z)
                .setLinvel(vx, 0, 0),
            )
          : undefined
        if (!moving) cd.setTranslation(x - origin.x, y - origin.y, z - origin.z)
        proxies.push(w.createCollider(
          cd
            .setRotation(new Q().setFromEuler(new T.Euler(0, yaw, roll, 'YXZ')))
            .setFriction(0.68)
            .setRestitution(0.12),
          moving,
        ))
      }
    }
  }
  advance(delta, onStep) {
    if (this.finished || !Number.isFinite(delta) || delta <= 0) return
    this.age += delta
    const end = Math.floor(simulationTime(this.age) / dt + 1e-8)
    this.sound = 0
    this.splash = false
    while (this.steps < end) {
      this.step()
      onStep?.(this)
      // A timeout may cut short a long slide, never a fall. Keep recording
      // the same fixed steps through the first bounce and settling.
      if ((this.time > simulationTime(1.75) && this.rest > 0.42) ||
          (this.time >= simulationTime(4.8) && this.grounded > 2.2)) {
        this.finished = true
        break
      }
    }
    this.sync()
  }
  step() {
    const w = this.world
    const p = this.pelvis.translation()
    this.ropes?.refresh(this.time, p)
    const x = this.origin.x + p.x, z = this.origin.z + p.z
    this.sea = this.seaAt(x, z)
    const height = this.origin.y + p.y - Math.max(this.sea, this.land.height(x, z))
    // The mesh ends 70 cells from its centre. Slide its window in whole cells
    // before he can leave it, keeping the same solver and replay coordinates.
    const offset = Math.max(Math.abs(p.x - this.groundX), Math.abs(p.z - this.groundZ))
    if (height < 34 && (!this.ground || offset > 60 * this.cell)) {
      if (this.ground) w.removeCollider(this.ground, true)
      this.groundX = Math.round(p.x / this.cell) * this.cell
      this.groundZ = Math.round(p.z / this.cell) * this.cell
      this.ground = groundMesh(w, this.land, this.origin, this.cell, this.groundX, this.groundZ)
    }
    if (this.ground && this.scenery.length && this.local.distanceToSquared(p) > 14 ** 2)
      this.obstacles(p.x, p.y, p.z)
    this.grounded = height < 1.25 && Math.abs(this.pelvis.linvel().y) < 5 ? this.grounded + dt : 0
    // A smooth half-cycle over 0.20 seconds, integrated on fixed steps.
    const spring = this.spring && this.time < 0.2
    const release = spring ? smooth(0, 0.2, this.time + dt) - smooth(0, 0.2, this.time) : 0
    let energy = 0, fastest = 0
    const last = v.copy(this.pelvis.linvel()).length()
    for (const part of this.bodies) {
      const { body, mass } = part
      if (spring) body.setLinvel(v.copy(body.linvel()).addScaledVector(this.spring, release), true)
      limitJoint(part)
      const com = body.worldCom()
      const immersed = clamp(0.48 - (com.y + this.origin.y - this.sea) / 0.29)
      if (immersed > 0) {
        this.splash = !this.water || this.splash
        this.water = true
        const u = v.copy(body.linvel())
        // Quadratic drag at entry, followed by buoyancy and rotational damping.
        const drag = Math.min(0.48, immersed * dt * (5.6 + 1.64 * u.length()))
        u.multiplyScalar(-drag * mass)
        u.y += mass * dt * immersed * 18.4
        body.applyImpulse(u, true)
      }
      const a = v.copy(body.angvel())
      const max = immersed > 0 ? 12 : 38
      if (a.lengthSq() > max * max) body.setAngvel(a.setLength(max), true)
      const speedSq = v.copy(body.linvel()).lengthSq()
      fastest = Math.max(fastest, speedSq)
      energy += mass * (speedSq + 0.013 * v.copy(body.angvel()).lengthSq())
    }
    // A single hard CCD sweep can stop the first hand or foot while the rest
    // of the rig travels a full frame. Advance all joints together with soft
    // predictive contacts and shorter solver steps during fast impacts.
    const byLift = this.ropes?.members.size > 0
    const substeps = byLift ? clamp(Math.ceil(((Math.sqrt(fastest) + 10) * dt) / .062), 1, 16) :
      this.ground ? clamp(Math.ceil((this.speed * dt) / 0.085), 1, 6) : 1
    // Keep contact stiffness in proportion to each short substep. The
    // standard 30 Hz compliance can bury a fast helmet in thin glazing.
    if (this.ropes) w.integrationParameters.contact_natural_frequency = byLift ? 70 * substeps : 30
    w.timestep = dt / substeps
    for (let n = 0; n < substeps; n++) {
      if (byLift) this.ropes.step(this.time + (n + 1) * dt / substeps)
      else w.step()
      // A glancing impulse into a light glove can spin the forearm more
      // than a full turn before the next joint-limit update.
      for (const { body } of this.bodies) {
        const spin = v.copy(body.angvel())
        if (spin.lengthSq() > 38 * 38) body.setAngvel(spin.setLength(38), true)
      }
    }
    this.speed = v.copy(this.pelvis.linvel()).length()
    if (!spring) this.sound = Math.max(this.sound, last - this.speed)
    this.time = ++this.steps * dt
    if (byLift && this.ropes.impacts.size) this.ropes.respond(this.time, this.bodies)
    this.rest = energy < 7 ? this.rest + dt : 0
  }
  sync() {
    const root = this.pilot.root
    root.visible = true
    root.quaternion.identity()
    root.position.copy(this.origin).add(this.pelvis.translation())
    this.parts[0].node.position.set(0, 0, 0)
    for (const { node, body, parent } of this.parts) {
      if (parent)
        node.quaternion
          .copy(parent.rotation())
          .invert()
          .multiply(qc.copy(body.rotation()))
          .normalize()
      else node.quaternion.copy(body.rotation()).normalize()
    }
    this.center.copy(root.position).lerp(v.copy(this.limbs.Torso.worldCom()).add(this.origin), 0.56)
    if (this.wind) {
      const velocity = this.pelvis.linvel()
      this.wind.vx = velocity.x
      this.wind.vy = velocity.y
      this.wind.vz = velocity.z
    }
    this.pilot.refreshCloth(this.time, smooth(0.01, 0.49, this.time), this.wind)
    this.gear?.sync(this.origin)
  }
  dispose() {
    this.ropes?.dispose()
    this.gear?.clear()
    this.world.free()
  }
}
