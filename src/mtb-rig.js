import * as T from 'three'
import { axle, radius } from './bikes.js'
import { clamp, smooth } from './world.js'
import { contactShade } from './contact-shade.js'
import { figures, joint, joints, place, rotation, vec } from './figures.js'
import { downhillModel, colors, hip, bones, crank, bar } from './mtb-model.js'
import { releaseBike } from './mtb-fall.js'

const { abs, sin, PI, atan2 } = Math
const x = vec(1, 0, 0), y = vec(0, 1, 0)
const turn = (axis, angle) => new T.Quaternion().setFromAxisAngle(axis, angle)
const sides = [1, -1]

// Positive pitch points down the slope. Rotate flips about the combined
// centre of mass, otherwise the wheels stay put while the rider orbits them.
export function bikePose(data, b, time = 0, rearSpin = b.wheel) {
  const {
    lean = 0, pitch = 0, yaw = 0, steer = 0, crank: cadence = 0, wheel = 0, speed = 0,
    brake = 0, wheelie = 0, stoppie = 0, spin = 0, flip = 0, trick, trickPhase = 0,
    rear = 0, front = 0, landTime = Infinity,
  } = b
  const impact = 1 - smooth(0.02, 0.44, landTime)
  const shake = b.landing === 'Sketchy' && impact ? impact * sin(landTime * 21) : 0
  const base = rotation(pitch, yaw, lean + 0.13 * shake)
  const attitude = rotation(pitch + flip, yaw + spin, lean + 0.13 * shake)
  const origin = vec(b.x, b.y, b.z).add(place(vec(), base, 0, 0.87, 0)).sub(place(vec(), attitude, 0, 0.87, 0))
  const { frame, limb } = joints(data, 0, attitude, 1, 1)
  const p = clamp(trickPhase)
  const gesture = smooth(0, 0.36, p) * smooth(1, 0.64, p)
  const pose = name => trick === name ? gesture : 0
  const table = pose('Tabletop'), cross = pose('X-up'), fly = pose('Superman')
  const free = pose('No-hander'), can = pose('Can-can'), whip = pose('Tailwhip')
  const barspin = trick === 'Barspin', tailwhip = trick === 'Tailwhip'
  const release = smooth(0, 0.19, p) * smooth(1, 0.81, p)
  const tuck = pose('Tuck') + 0.65 * (pose('Frontflip') + pose('Backflip'))
  const turnBike = rotation(-0.15 * table, -0.37 * table, 1.16 * table)
  const pivot = vec(0, 0.878, 0)
  const lift = v => v.sub(pivot).applyQuaternion(turnBike).add(pivot)
  const chassis = turnBike.clone().multiply(turn(x, 0.114 * (front - rear)))
  const bbHeight = 0.35 - 0.134 * (0.64 * rear + 0.36 * front)
  const stay = Math.sqrt(0.447 ** 2 + 0.015 ** 2 - (radius - bbHeight) ** 2)
  const bracket = lift(vec(0, bbHeight, stay - axle))
  const stem = place(bracket, chassis, 0, 0.64, 0.484)
  const axleBack = lift(vec(0, radius, -axle))
  const axleFront = lift(vec(0, radius, axle))
  const axis = stem.clone().sub(axleFront).normalize()
  // The frame revolves under the rider while the hands keep the fork.
  // A barspin instead turns the fork, releasing then catching each grip.
  const kick = turn(y.clone().applyQuaternion(turnBike), tailwhip ? 2 * PI * smooth(0.09, 0.91, p) : 0)
  const whipPoint = v => v.sub(stem).applyQuaternion(kick).add(stem)
  const main = kick.clone().multiply(chassis)
  whipPoint(bracket)
  whipPoint(axleBack)
  // Roll the shoulders with the bike and leave room for the inside
  // elbow as the high grip travels past the helmet.
  const handle = steer + 0.135 * shake + 0.12 * table + PI * cross +
    (barspin ? 2 * PI * smooth(0.09, 0.91, p) : 0) + 0.22 * whip
  const steering = turn(axis, handle).multiply(chassis)
  const forkAxis = axis.clone().applyQuaternion(turnBike.clone().invert())
  const fork = turnBike.clone().multiply(turn(x, atan2(forkAxis.z, forkAxis.y)))
  fork.premultiply(turn(axis, handle))
  const swing = kick.clone().multiply(turnBike).multiply(turn(x, atan2(radius - bbHeight, stay) - atan2(0.015, 0.447)))
  const pedal = main.clone().multiply(turn(x, cadence))
  frame(0, place(bracket, main, 0, -0.35, 0.168), main)
  frame(1, axleBack, kick.clone().multiply(turnBike).multiply(turn(x, rearSpin ?? wheel)))
  frame(2, axleFront, steering.clone().multiply(turn(x, wheel)))
  frame(3, axleBack, swing)
  frame(4, stem, steering)
  frame(5, axleFront, fork)
  frame(6, stem, fork)
  const rocker = place(axleBack, swing, 0, 0.258, 0.35)
  const lateral = x.clone().applyQuaternion(main)
  limb(7, rocker, place(bracket, main, 0, 0.398, 0.229), 0.27, lateral)
  frame(8, bracket, pedal)
  limb(11, rocker, place(bracket, main, 0, 0.176, -0.036), 0.13, lateral)
  const moving = smooth(1, 15, speed)
  const pedalLoad = abs(sin(cadence))
  const breath = sin(time * 2.23) * 0.006
  const bounce = !b.air ? moving * (0.005 * sin(time * 36) + 0.003 * sin(time * 53)) : 0
  const crouch = clamp((b.crouch || 0) + 0.29 * impact + 0.55 * tuck + 0.17 * moving, 0, 1.15)
  const grade = clamp(pitch + 0.57 * wheelie - 0.62 * stoppie, -0.4, 0.8)
  const look = clamp(3.5 * steer - 0.65 * lean + 0.28 * shake, -1, 1)
  const saddle = vec(
    0.18 * lean + 0.077 * shake + 0.018 * sin(cadence) - 0.068 * table,
    1.104 - 0.113 * crouch - 0.086 * pedalLoad - 0.11 * rear + bounce + breath - 0.04 * wheelie,
    -0.227 - 0.105 * grade - 0.045 * crouch - 0.074 * brake - 0.112 * wheelie + 0.131 * stoppie,
  )
  saddle.lerp(vec(0, 1.205, -0.642), fly)
  saddle.y += 0.13 * whip + 0.11 * can + 0.052 * free - 0.114 * table - 0.095 * cross
  saddle.z += 0.12 * cross
  const pelvis = rotation(0.37 + 0.89 * fly + 0.19 * crouch + 0.15 * wheelie - 0.21 * stoppie,
    0.075 * look + 0.3 * can, -0.28 * lean + 0.55 * table)
  const spine = rotation(0.845 + 0.24 * crouch - 0.28 * grade + 0.27 * wheelie - 0.31 * stoppie +
    0.13 * moving + 0.37 * fly - 0.58 * free + 0.21 * tuck - 0.2 * cross + 0.088 * shake,
    0.15 * look + 0.16 * can, -0.46 * lean + 0.84 * table - 0.15 * shake)
  const eyes = rotation(0.138 - 0.64 * grade + 0.48 * wheelie - 0.52 * stoppie + 0.13 * tuck + 0.25 * fly,
    0.49 * look + 0.46 * gesture * Math.sign(spin), -0.77 * lean - 0.14 * shake)
  const waist = place(saddle, pelvis, 0, 0.081, 0)
  // Follow the far grip through a tight turn or under heavy front braking.
  // Shift the rider's weight before solving the limbs to keep elbows soft.
  if (!trick) for (const e of sides) {
    const wrist = place(stem, steering, e * bar, 0.073, -0.056)
    const reach = wrist.sub(place(waist, spine, e * 0.176, 0.365, 0))
    if (reach.length() > 0.561) {
      reach.setLength(reach.length() - 0.561)
      saddle.add(reach)
      waist.add(reach)
    }
  }
  const neck = place(waist, spine, 0, 0.5, 0.013)
  const head = place(neck, eyes, 0, 0.121, 0.025)
  frame(hip, saddle, pelvis)
  frame(hip + 1, waist, spine)
  frame(hip + 2, head, eyes)

  // A shared hinge axis on both sides of each elbow and knee also gives
  // the physical ragdoll a consistent orientation on the contact tick.
  function pair(id, a, d, upper, lower, aim, sign) {
    const hinge = joint(a, d, upper, lower, aim)
    const u = hinge.clone().sub(a), v = d.clone().sub(hinge)
    const side = new T.Vector3().crossVectors(u, v).normalize().multiplyScalar(sign)
    const section = (index, start, vector, length) => {
      const scale = vector.length() / length
      const up = vector.negate().normalize()
      const q = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(side, up, new T.Vector3().crossVectors(side, up)))
      frame(index, start, q, scale)
    }
    section(id, a, u, upper)
    section(id + 1, hinge, v, lower)
  }

  for (const e of sides) {
    const left = e > 0, n = hip + (left ? 3 : 9)
    const pedalAt = place(bracket, pedal, 0.141 * e, 0, crank * e)
    const sole = main.clone().multiply(rotation(-0.075 - 0.16 * grade + 0.18 * e * sin(cadence), 0.04 * e, 0))
    frame(left ? 10 : 9, pedalAt, sole)
    frame(left ? 13 : 12, place(stem, steering, e * 0.259, 0.059, 0.023), steering.clone().multiply(turn(y, e * 0.37 * brake)))
    const foot = pedalAt.clone(), boot = sole.clone()
    if (tailwhip) {
      foot.lerp(vec(e * 0.295, 0.754 + e * 0.081, -0.483 + e * 0.163), release)
      boot.slerp(rotation(0.63, 0.31 * e, 0), release)
    }
    if (fly) {
      foot.lerp(vec(e * 0.198, 1.157 + e * 0.037, -1.516), fly)
      boot.slerp(rotation(1.27, 0.11 * e, 0), fly)
    }
    if (can && !left) {
      const over = smooth(0.14, 0.41, p) * smooth(0.86, 0.59, p)
      foot.lerp(vec(-0.114, 1.012, -0.222), release)
      foot.lerp(vec(0.553, 0.731, 0.023), over)
      boot.slerp(rotation(0.31, 0.58, 0.5), release)
    }
    const socket = place(saddle, pelvis, e * 0.088, -0.026, 0)
    const ankle = place(foot, boot, 0, 0.087, -0.062)
    const knee = vec(e * (0.22 + 0.23 * crouch) + 0.13 * look + 0.55 * table + 0.48 * can, -fly, 1)
    pair(n + 3, socket, ankle, 0.42, 0.406, knee, 1)
    frame(n + 5, foot, boot)
    const shoulder = place(waist, spine, e * (0.176 - 0.05 * cross), 0.365, 0)
    const grip = place(stem, steering, e * bar, 0.061, 0.01)
    const glove = steering.clone()
    if (barspin) {
      const send = left ? smooth(0.09, 0.28, p) * smooth(0.9, 0.66, p) : smooth(0.03, 0.19, p) * smooth(0.95, 0.78, p)
      grip.lerp(vec(e * 0.402, 1.342, 0.26), send)
      glove.slerp(rotation(-0.18, 0.31 * e, -0.23 * e), send)
    }
    if (free) {
      grip.lerp(place(shoulder, spine, e * 0.611, 0.023, -0.094), free)
      glove.slerp(rotation(0, PI * 0.5 * e, 0.04 * e), free)
    }
    const wrist = place(grip, glove, 0, 0.012, -0.066)
    // Stagger the elbows and bring them forward as the grips cross.
    // The upper body straightens to leave the handlebar room to turn.
    const elbow = vec(e * (1.02 - 0.46 * tuck - 1.17 * cross), -0.48 + (left ? 0.18 : 0.34) * cross,
      -0.76 + (left ? 0.9 : 1.47) * smooth(0.17, 1, cross))
    pair(n, shoulder, wrist, 0.302, 0.267, elbow, -1)
    frame(n + 2, grip, glove)
  }
  return { origin, head: head.applyQuaternion(attitude).add(origin) }
}

// One more pass over the same vertex data provides the high-resolution
// silhouette on Low as well as on devices with cascade shadow maps.
function bikeMask(mesh) {
  const { uniforms, defines, vertexShader } = mesh.material
  const silhouette = new T.Scene()
  silhouette.background = new T.Color(0)
  const mask = new T.Mesh(mesh.geometry, new T.ShaderMaterial({
    uniforms, defines, vertexShader, depthTest: false, depthWrite: false, side: T.DoubleSide,
    fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }',
  }))
  mask.frustumCulled = false
  silhouette.add(mask)
  // Keep the helmet in both shadow passes while looking through it.
  mesh.material.uniforms = { ...uniforms, helmetView: { value: false } }
  mesh.material.vertexShader = 'uniform bool helmetView;\n' + vertexShader.replace('P=v;N=n;',
    'if (helmetView && paint.x >= ' + hip + '. && paint.x <= ' + (hip + 2) + '.) v=spot.xyz; P=v;N=n;')
  return silhouette
}

export function createBikeRig(scene, skins, world) {
  const { data, rows, batch, flush } = figures(skins, 1, bones)
  batch(downhillModel(world.low), 1, 'Downhill · rider and bike')
  colors.forEach((color, i) => data.set([...color, 1], bones * 16 + 4 * i))
  const [{ mesh, spot }] = rows
  const silhouette = bikeMask(mesh)
  const shade = contactShade(2)
  scene.add(shade.mesh)
  const head = vec(), center = vec(), origin = vec(), frameCenter = vec()
  let wreck, rider, lock = 0, lastWheel = 0, zoom = 1
  const floor = world.surface ?? world.height
  function hide() {
    mesh.visible = shade.mesh.visible = false
  }
  function reset() {
    hide()
    if (rider) rider.root.visible = true
    wreck = rider = null
    lock = lastWheel = 0
    zoom = 1
  }
  reset()

  function show(firstPerson) {
    spot.setXYZW(0, origin.x, origin.y, origin.z, 0)
    mesh.material.uniforms.helmetView.value = firstPerson
    mesh.visible = true
    flush()
  }

  function update(b, dt, time, firstPerson = false) {
    const delta = (b.wheel || 0) - lastWheel
    if (dt && delta > 0 && delta < 18) lock += delta * (b.skid || 0)
    lastWheel = b.wheel || 0
    const pose = bikePose(data, b, time, lastWheel - lock)
    origin.copy(pose.origin)
    head.copy(pose.head)
    center.set(0, 0.8, 0).applyQuaternion(rotation(b.pitch, b.yaw, b.lean)).add(b)
    shade.mesh.count = 0
    if (!b.air) {
      const ground = b.floor ? (x, z) => b.floor(x, z) : (x, z) => floor(x, z, b.y)
      const wheelbase = { x: b.x, y: b.y, z: b.z, pitch: b.pitch, yaw: b.yaw, ridge: 0 }
      for (const z of [-axle, axle]) shade.wheel(wheelbase, ground, z, 0)
    }
    shade.mesh.visible = !!shade.mesh.count
    shade.flush()
    show(firstPerson)
  }
  function crash(b, ground, pilot) {
    update(b, 0, 0)
    rider = pilot
    wreck = releaseBike(data, origin, b, ground, pilot)
    shade.mesh.visible = false
  }
  function fallen(dt, pilot, impact) {
    if (!wreck) return
    wreck.advance(dt, pilot, impact)
    // Expand the shadow mask to include the loose bike during a slide.
    frameCenter.fromArray(data, 8 * 16 + 12).add(origin)
    center.copy(pilot?.root.position ?? frameCenter)
    const gap = center.distanceTo(frameCenter)
    zoom = gap < 8 ? Math.min(1, 3 / (2.6 + gap)) : 1
    if (gap < 8) center.lerp(frameCenter, 0.5)
    show(false)
  }
  function attach(impact) {
    if (!wreck) return
    wreck.attach(impact)
    // Impact.sync makes the source rig visible during construction. Apply
    // its contact correction at once, before the first crash frame.
    fallen(0, rider, impact)
  }
  return { update, hide, reset, crash, attach, fallen, head, center, silhouette, get zoom() { return zoom } }
}
