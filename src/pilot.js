import { winterFile, riderPath } from './advance.js'
import { makeCanopy } from './canopy.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { absorb, blank, blend, curled, flopped, gleeful, onFoot, packing, springing } from './gait.js'
import { loosen, neckwear } from './outerwear.js'
import { riding, seated, skiing } from './stance.js'

const { sin, cos, PI, max, min, abs } = Math
const mix = (a, b, k) => a + (b - a) * k
const vec = (x, y, z) => new T.Vector3(x, y, z)

function makeWing(parent, sign, material, detail) {
  const near = wingGrid(sign, detail)
  const far = detail ? wingGrid(sign, false) : near
  const mesh = new T.Mesh(near.geo, material)
  mesh.name = sign === 0 ? 'Leg wing' : 'Arm wing'
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return (close, state) => {
    const grid = close ? near : far
    mesh.geometry = grid.geo
    // The arm panels unzip when the pilot grabs the toggles.
    mesh.visible = sign === 0 || state.chute < 0.5
    if (mesh.visible) grid.deform(state)
  }
}

// Two skins meet at the binding. Their width follows the limbs, so a bank
// or a bent knee twists the inflated ribs.
function wingGrid(sign, detail) {
  const tail = sign === 0
  const ribs = tail ? 12 : 8
  const steps = detail ? 9 : 4
  const cols = ribs * steps,
    rows = detail ? 36 : 19
  const count = (cols + 1) * (rows + 1)
  const geo = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(6 * count), 3)
  positions.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position', positions)
  const normal = new T.BufferAttribute(new Float32Array(count * 6), 3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('normal', normal)
  // A regular two-sided grid needs a single finite difference at each
  // vertex. Avoid walking every triangle six times per vertex per frame.
  const span = 3 * (cols + 1)
  function clothNormals() {
    const p = positions.array,
      arr = normal.array
    for (let face = 0; face < 2; face++) {
      const winding = (face === 0) === sign >= 0 ? 1 : -1
      let k = face * 3 * count
      for (let j = 0; j <= rows; j++) {
        const a = j > 0 ? -span : 0,
          b = j < rows ? span : 0
        for (let i = 0; i <= cols; i++, k += 3) {
          const left = i > 0 ? k - 3 : k,
            right = i < cols ? k + 3 : k
          const ux = p[right] - p[left],
            uy = p[right + 1] - p[left + 1],
            uz = p[right + 2] - p[left + 2]
          const vx = p[k + b] - p[k + a],
            vy = p[k + b + 1] - p[k + a + 1],
            vz = p[k + b + 2] - p[k + a + 2]
          const x = vy * uz - vz * uy,
            y = vz * ux - vx * uz,
            z = vx * uy - vy * ux
          const d = x * x + y * y + z * z
          if (d > 1e-22) {
            const mul = winding / Math.sqrt(d)
            arr[k] = x * mul
            arr[k + 1] = y * mul
            arr[k + 2] = z * mul
          } else {
            arr[k] = arr[k + 1] = 0
            arr[k + 2] = face === 0 ? 1 : -1
          }
        }
      }
    }
    normal.needsUpdate = true
  }
  // The wind carries two waves aft. Cache the spatial basis so their
  // phase stays continuous when the airspeed changes or a replay seeks.
  const pleat = new Float32Array(count),
    crinkle = new Float32Array(count)
  const sinU = new Float32Array(cols + 1),
    cosU = new Float32Array(cols + 1),
    sinEdge = new Float32Array(cols + 1),
    cosEdge = new Float32Array(cols + 1)
  const indices = [],
    color = [],
    uv = [],
    art = []
  const bulge = [],
    seam = []
  for (let i = 0; i <= cols; i++) {
    const u = i / cols
    sinU[i] = sin(11 * u)
    cosU[i] = cos(11 * u)
    sinEdge[i] = sin(24 * u)
    cosEdge[i] = cos(24 * u)
    bulge[i] = Math.pow(abs(sin((i / steps) * PI)), 0.68)
    seam[i] = min(1, u * 8, (1 - u) * 8)
    for (let j = 0; j <= rows; j++) {
      const v = j / rows,
        idx = j * (cols + 1) + i
      pleat[idx] = sin(u * ribs * PI + 2.2 * sin(v * 5) + v * 1.8)
      crinkle[idx] = sin(36 * u - 8 * v + 2 * sin(16 * v + 3 * u)) * sin(5 * u + v)
    }
  }
  for (let face = 0; face < 2; face++) {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const a = face * count + j * (cols + 1) + i
        const b = a + cols + 1
        const value = (0.82 + 0.18 * bulge[i]) * (face === 1 ? 0.75 : 1)
        color.push(value, value, value)
        uv.push(i / cols, j / rows)
        // The artwork: left, right and leg wing side by side, the back of the
        // suit in the upper row and the belly side below.
        const pad = 0.004,
          cell = sign < 0 ? 0 : sign > 0 ? 1 : 2
        art.push((cell + pad + (1 - 2 * pad) * (i / cols)) / 3, (face + pad + (1 - 2 * pad) * (j / rows)) / 2)
        if (i < cols && j < rows) {
          if ((face === 0) === sign >= 0) indices.push(a, b, b + 1, a, b + 1, a + 1)
          else indices.push(a, b + 1, b, a, a + 1, b + 1)
        }
      }
    }
  }
  geo.setIndex(indices)
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('uv1', new T.Float32BufferAttribute(art, 2))
  const inner = vec(),
    outer = vec(),
    hem = vec(),
    waist = vec(),
    elbow = vec()

  function legEdge(p, side, t) {
    if (t < 0.52) p.lerpVectors(side.hip, side.knee, t / 0.52)
    else p.lerpVectors(side.knee, side.ankle, (t - 0.52) / 0.48)
    if (tail) p.x -= side.sign * 0.023
  }

  function deform({ time, spread, chute, sides, collapse, gravity, pressureRatio, airflow, tuck, onFoot }) {
    const side = sides[sign === 1 ? 1 : 0]
    const full = spread * spread * (3 - 2 * spread)
    const deploy = max(0, 1 - chute * 2)
    // As the suit loses pressure, gather the hem up the thigh. If an arm
    // swings overhead, take up more cloth before it can stretch taut.
    const stowed = (1 - full) * (1 - collapse)
    const bundled = stowed * onFoot
    let gather = 0
    if (!tail) {
      // On foot the arm wing is taken up to the hip, out of the way.
      gather = 0.9 * stowed
      if (collapse > 0) {
        const reach = side.cuff.distanceTo(side.knee)
        gather = max(gather, collapse * min(0.92, 0.5 + max(0, reach - 1.05)))
      }
      legEdge(hem, side, 1 - gather)
      hem.x += sign * 0.015
      elbow.lerpVectors(side.shoulder, side.cuff, 0.485)
      elbow.subVectors(side.elbow, elbow)
      waist.subVectors(side.hip, side.shoulder)
    }
    const open = full * (1 - tuck)
    const inflation = open * (0.19 + 0.81 * pressureRatio)
    const slack = (1 - full) * (1 - collapse)
    const wind = (full + (tail ? chute * 0.8 : 0)) * airflow * (1 - 0.51 * tuck)
    const beat = sin(4.1 * time + sign * 1.3)
    const gust = wind * (0.9 + 0.23 * beat)
    for (let j = 0; j <= rows; j++) {
      const v = j / rows
      const round = sin(PI * v)
      if (tail) {
        const hem = v * (0.24 + 0.76 * full - 0.133 * bundled)
        legEdge(inner, sides[0], hem)
        legEdge(outer, sides[1], hem)
      } else {
        // Ease through the hip junction. A sharp corner here produces a
        // visible kink in every seam, even far away from the hip.
        const leg = v < 0.5 ? max(0, v - 0.3) ** 2 / 0.4 : v - 0.4
        legEdge(inner, side, leg * (0.92 / 0.6) * (1 - gather))
        inner.addScaledVector(waist, (v - 0.4 - leg) / 0.4)
        inner.x += sign * (0.022 * round + 0.025 * leg)
        outer.lerpVectors(side.cuff, hem, v)
        const cut = open * 0.135 * round * (1.38 - 0.81 * v)
        outer.x += sign * (v * 0.028 * (1 - collapse) - cut)
        outer.y += 0.035 * v * (1 - collapse)
        // In a running stride the loose arm panel is zipped along the
        // sleeve. Keep the leading seam anchored at shoulder, elbow and
        // cuff while pulling the free edge against the side of the suit.
        outer.lerp(inner, 1 - deploy + deploy * bundled * 0.82 * min(1, v * 4.3))
      }
      const bend = tail ? 0 : (1 - v) ** 4 * deploy
      const span = inner.distanceTo(outer)
      const sag = collapse * round * min(0.058, 0.14 * span)
      const tension = min(1, 3 * span)
      const camber = inflation * tension * round * (1.45 - v)
      const binding = min(1, v * 10, (1 - v) * 9)
      const a = v * 23 - time * 22 + sign * 2.1
      const b = v * 35 - time * 41 + sign * 0.85 + beat
      const sinA = sin(a),
        cosA = cos(a),
        sinB = sin(b),
        cosB = cos(b)
      for (let i = 0; i <= cols; i++) {
        const u = i / cols
        const n = j * (cols + 1) + i
        const mid = 4 * u * (1 - u)
        // Pin the leading edge to the elbow even with the arms swept
        // back. Only the cuff-to-boot and boot-to-boot hems are free.
        const pin = bend * min(u / 0.485, (1 - u) / 0.515)
        let x = mix(inner.x, outer.x, u) + elbow.x * pin
        // Between the boots, the hem hangs under the harness and lifts
        // into a shallow arc once the leg wing catches air.
        const bow = tail
          ? v * (0.025 * open - slack * (0.047 + 0.011 * pleat[n]) * (1 - 0.89 * bundled))
          : -0.021 * (1 - full)
        let y = mix(inner.y, outer.y, u) + elbow.y * pin + mid * bow
        const edge = tail ? v * v * v * mid : u * u * u * round
        const wave = sinU[i] * cosA + cosU[i] * sinA
        const flutter = sinEdge[i] * cosB + cosEdge[i] * sinB
        // A quarter-cycle lag across the bias rolls the free hem.
        const twist = gust * edge * 0.005 * (cosU[i] * cosA - sinU[i] * sinA)
        if (tail) y += twist
        else x += sign * twist
        const ripple = gust * (0.012 * wave + 0.007 * flutter)
        const gathered = (1 - open) * (1 - 0.7 * bundled) * (0.014 * pleat[n] + 0.0045 * crinkle[n])
        let z =
          mix(inner.z, outer.z, u) +
          elbow.z * pin +
          mid * (0.027 * camber + round * (gathered + 0.0016 * crinkle[n])) +
          ripple * (edge + 0.14 * mid * round)
        if (collapse > 0) {
          // Slack hangs down in world space even when the pilot tumbles.
          const drape = mid * sag
          x += gravity.x * drape
          y += gravity.y * drape
          z += gravity.z * drape
        }
        // Millimetre-thin binding. The two skins share a curved centre
        // line, so wind can lift the whole panel without ballooning it.
        const thick = binding * seam[i] * (0.0009 + camber * (0.0085 + 0.003 * bulge[i]))
        positions.setXYZ(n, x, y, z + thick)
        positions.setXYZ(n + count, x, y, z - thick * 0.78)
      }
    }
    positions.needsUpdate = true
    clothNormals()
  }
  return { geo, deform }
}

// Transform suit attachment points in pelvis space without converting to world
// coordinates. The pilot may be kilometres from the map origin.
function anchor(out, joint, parent, y = 0) {
  out.set(0, y, 0)
  while (joint !== parent) {
    out.applyQuaternion(joint.quaternion).add(joint.position)
    joint = joint.parent
  }
}

const smoother = (x) => {
  const t = min(1, max(0, x))
  return t * t * (3 - 2 * t)
}
const blend3 = (a, b, k) => a.forEach((v, i) => v.forEach((x, j) => (v[j] = mix(x, b[i][j], k))))

// Joint matrices are normally built in world space, and five kilometres from
// the origin that rounds them to half a millimetre. Build them in the frame of
// the pilot instead, where they stay exact.
function steady(mesh) {
  const { skeleton } = mesh,
    inverse = new T.Matrix4(),
    m = new T.Matrix4()
  mesh.bindMode = T.DetachedBindMode
  mesh.bindMatrix.identity()
  mesh.bindMatrixInverse.identity()
  mesh.frustumCulled = false
  skeleton.update = () => {
    inverse.copy(mesh.matrixWorld).invert()
    skeleton.bones.forEach((bone, i) => {
      m.multiplyMatrices(inverse, bone.matrixWorld).multiply(skeleton.boneInverses[i])
      m.toArray(skeleton.boneMatrices, i * 16)
    })
    if (skeleton.boneTexture) skeleton.boneTexture.needsUpdate = true
  }
}

export async function createPilot(tier = 0) {
  const detail = tier >= 2
  // A captive hotspot can return a truncated file with a successful HTTP
  // status. Identify parse failures here so startup can use a saved rig.
  const { scene } = await new GLTFLoader().loadAsync(tier ? './pilot-hi.glb' : './pilot.glb')
    .catch(cause => { throw new Error('Could not load pilot model', { cause }) })
  const root = new T.Group()
  root.name = 'Pilot'
  root.add(scene)
  const joint = (name) => scene.getObjectByName(name)
  const suit = joint('Suit')
  steady(suit)
  scene.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true
  })
  const pelvis = joint('Pelvis'),
    torso = joint('Torso'),
    head = joint('Helmet')
  const pack = joint('Container')
  const sides = [-1, 1].map((sign) => {
    const limb = (name) => joint(name + (sign > 0 ? 'R' : 'L'))
    return {
      sign,
      upper: limb('Upper'),
      fore: limb('Lower'),
      hand: limb('Glove'),
      thigh: limb('Thigh'),
      calf: limb('Shin'),
      boot: limb('Boot'),
      shoulder: vec(),
      elbow: vec(),
      cuff: vec(),
      hip: vec(),
      knee: vec(),
      ankle: vec(),
    }
  })
  const bones = [pelvis, torso, head]
  for (const { upper, fore, hand, thigh, calf, boot } of sides) {
    bones.push(upper, fore, hand, thigh, calf, boot)
    upper.rotation.order = fore.rotation.order = thigh.rotation.order = 'ZXY'
  }
  const joints = Object.fromEntries(bones.map((bone) => [bone.name, bone]))
  const rest = bones.map((bone) => ({ position: bone.position.clone(), scale: bone.scale.clone() }))
  const ripstop = new T.MeshStandardMaterial({ name: 'Ram-air ripstop', color: 0x10141a, vertexColors: true, roughness: 0.6 })
  const panels = [-1, 1, 0].map((sign) => makeWing(pelvis, sign, ripstop, detail))
  const canopy = makeCanopy(root, detail)
  const wings = pelvis.children.filter((m) => m.name.endsWith('wing'))
  const gravity = vec(), trail = vec(), walking = { vx: 0, vy: 0, vz: 0 }
  const cloth = { sides, gravity }
  const orientation = new T.Quaternion()
  let phase = 0
  let ragdoll = false
  let close = true
  // Helmet view can hide the suit without hiding its shadow. Keep all limb
  // anchors live for suspension lines, impact and replay. A shadow pass can
  // still demand the exact current mesh, even when the root is hidden.
  function flushCloth() {
    if (!cloth.pending || cloth.off) return
    for (const panel of panels) panel(close, cloth)
    cloth.pending = false
  }
  // Only the cloth has a coarser version: its cost is on the processor.
  function lod(distance) {
    if (detail && (close ? distance >= 9 : distance <= 7.9)) {
      close = !close
      cloth.pending = !cloth.off
    }
    if (root.visible) flushCloth()
  }
  // Put on the printed materials from src/outfit.js.
  function wear(look) {
    suit.material = look.suit
    joint('Shell').material = look.shell
    joint('Visor').material = look.visor
    for (const wing of wings) wing.material = look.wings
    canopy.wear(look)
  }

  // The other outfit: the same bones under a snow jacket. It is fetched the
  // first time somebody wants it, and worn as soon as it is here.
  const flying = [suit, joint('Shell'), joint('Visor')]
  let snowing = false,
    winter = null,
    scarf = null
  function change() {
    const on = snowing && !!winter
    for (const o of flying) o.visible = !on
    for (const o of winter ?? []) o.visible = on
    cloth.off = on
    if (on) for (const w of wings) w.visible = false
  }
  // `sew` turns the loaded model into materials: see snowsuit() in outfit.js.
  async function winterize(sew, quality = tier) {
    // An online High session can lose its connection before the first
    // snow run. Acquire the complete outfit before touching the live rig.
    const load = q => Promise.all([winterFile(riderPath(q), url => new GLTFLoader().loadAsync(url)), sew(q)])
    const [{ scene: other }, look] = await (quality ? load(quality).catch(() => load(0)) : load(0))
    const find = (name) => other.getObjectByName(name),
      body = new T.SkinnedMesh(find('Suit').geometry, look.suit)
    body.name = 'Snow suit'
    loosen(body.geometry)
    body.bind(suit.skeleton, suit.bindMatrix)
    steady(body)
    suit.parent.add(body)
    scarf = neckwear(torso, look.scarf, look.flow, detail, head)
    const parts = [body, scarf.mesh]
    for (const [name, material] of [['Shell', look.shell], ['Visor', look.visor]]) {
      const from = find(name),
        o = new T.Mesh(from.geometry, material)
      o.name = 'Snow ' + name.toLowerCase()
      o.position.copy(from.position)
      head.add(o)
      parts.push(o)
    }
    for (const o of parts) {
      o.castShadow = o.receiveShadow = true
      o.layers.mask = suit.layers.mask
    }
    winter = parts
    change()
  }
  function dress(snow) {
    if (snow === snowing) return
    snowing = snow
    scarf?.reset()
    change()
  }

  function bindCloth(time, spread, chute, collapse = 0, airspeed = 44, tuck = 0, onFoot = 0) {
    for (const side of sides) {
      anchor(side.shoulder, side.upper, pelvis)
      anchor(side.elbow, side.fore, pelvis)
      anchor(side.cuff, side.hand, pelvis, -0.054)
      anchor(side.hip, side.thigh, pelvis)
      anchor(side.knee, side.calf, pelvis)
      anchor(side.ankle, side.boot, pelvis)
    }
    cloth.time = time
    cloth.onFoot = onFoot
    cloth.spread = spread
    cloth.chute = chute
    cloth.collapse = collapse
    cloth.pressureRatio = min(1.25, (airspeed / 56) ** 2)
    cloth.airflow = min(1.55, abs(airspeed) / 65)
    // Impacts record joint rotations alone. Derive pressure loss from
    // the captured arm span so a tucked crash never reopens the wings.
    const reach = sides[1].cuff.x - sides[0].cuff.x
    cloth.tuck = ragdoll ? min(1, max(0, (1.52 - reach) / 1.06)) : tuck
    cloth.pending = !cloth.off
    if (root.visible) flushCloth()
  }

  // Physics owns the fifteen local transforms until update() resumes.
  function refreshCloth(time = 0, collapse = 0, wind = null) {
    ragdoll = true
    if (cloth.off) scarf.update(time, wind, root)
    // A stretched wing dumps pressure quickly at contact. Keep the seam
    // pinned to the moving arms as the loose fabric settles more slowly.
    const t = min(1, max(0, collapse, .73 * (1 - Math.exp(-10 * time))))
    pelvis.getWorldQuaternion(orientation)
    gravity.set(0, -1, 0).applyQuaternion(orientation.invert())
    bindCloth(time, 1 - t, 0, t * t * (3 - 2 * t), 44 * (1 - t))
    canopy.update(0, 0, time, sides)
  }

  const pose = blank(),
    ground = blank()
  // The pose in the air: arch, wings, dive, and hanging under the canopy.
  function aloft(o, { time, trim, dive, flight, spread, bank, chute, twist, reach = 0, tilt = 0 }) {
    const pull = max(0, trim) * flight
    // Lying over on one side by hand: he looks where he is going, not at the
    // ground, and holds the wings a little wider to stay there.
    const lean = tilt * flight
    // Under the canopy, settle into the low side of the harness. Keep the
    // head closer to level and leave both brake toggles free for steering.
    const weight = tilt * chute
    const breath = sin(time * 2.1)
    o.drop = o.sway = 0
    o.pelvis[0] = -flight * PI * 0.5 + 0.058 * chute
    o.pelvis[1] = 0
    o.pelvis[2] = -0.2 * weight
    o.torso[0] = 0.106 * flight + 0.095 * pull - 0.066 * dive + 0.008 * breath
    o.torso[1] = 0.054 * bank * flight + 0.086 * twist - 0.07 * lean
    o.torso[2] = 0.038 * bank * flight + 0.075 * lean + 0.32 * weight
    o.head[0] = 0.842 * flight + 0.115 * pull - 0.12 * dive + 0.02 * breath
    o.head[1] = -0.255 * bank + 0.2 * lean
    o.head[2] = 0.043 * bank - 0.34 * lean + 0.46 * weight
    for (let i = 0; i < 2; i++) {
      const s = i * 2 - 1
      const steer = (bank + twist * 0.75 + 0.83 * weight) * s
      const fold = flight * (1 - spread)
      // Sweep the elbows back before bringing the gloves close to the
      // hip. Keep some asymmetric control surface when turning in a dive.
      const outside = min(1, max(0, -steer))
      const sweep = mix(
        1.113 + 0.072 * pull - 0.145 * abs(twist) - 0.075 * steer,
        0.044 + 0.13 * outside,
        dive,
      )
      const split = mix(0.413 + 0.028 * pull - 0.035 * steer, -0.041 + 0.04 * outside, dive)
      // Legs swing forward in the harness under braking. A loaded turn
      // lifts the inside knee and lets the outside boot lead slightly.
      const seat = 0.41 + 0.26 * trim + 0.065 * steer + 0.027 * sin(2.5 * time + 0.56 * s)
      const knee = 0.61 - 0.23 * trim + 0.17 * steer + 0.045 * sin(2.5 * time + 0.56 * s - 0.8)
      o.thigh[i][0] = 0.21 * fold + seat * chute
      o.thigh[i][1] = -0.058 * s
      o.thigh[i][2] = s * (0.052 + split * spread + 0.056 * chute)
      o.calf[i] = -(0.18 - 0.12 * dive) * flight - 0.31 * fold - knee * chute + 0.049 * steer * flight
      o.boot[i][0] = -1.24 * flight + 0.13 * trim * chute
      o.boot[i][1] = -s * (0.11 - 0.05 * spread)
      o.boot[i][2] = 0
      o.upper[i][0] = -0.16 * pull + 0.029 * dive - 0.115 * spread * steer - 0.14 * chute
      o.upper[i][1] = s * 0.077
      o.upper[i][2] = s * (0.166 + 1.2 * reach * (1 - spread) + 0.017 * breath + sweep * spread + 0.45 * fold + 1.758 * chute)
      o.fore[i][0] = 0.16 * fold + (0.023 - 0.081 * dive) * spread
      o.fore[i][1] = s * 0.063
      o.fore[i][2] = s * (1.41 * chute - (0.038 + 0.294 * dive) * spread + 0.06 * steer * chute)
      o.hand[i][0] = 0.063
      o.hand[i][1] = s * 0.18
      o.hand[i][2] = -0.159 * s * spread
    }
    return o
  }

  function update({
    time = 0,
    dt = 0,
    cycle,
    pace = 0,
    lean = 0,
    footing = null,
    flop = null,
    touch = null,
    near = 0,
    // Jumping, rolling and flipping: how much, and where in the jump he is.
    curl = 0,
    spring = 0,
    fall = 0,
    side = 0,
    preload = 0,
    squash = null,
    hop = false,
    exitTime = 0,
    trim = 0,
    tuck = max(0, -trim),
    walk = 0,
    flight = 0,
    spread = 0,
    bank = 0,
    tilt = 0,
    chute = 0,
    crashed = false,
    stuntRate = 0,
    loop = 0,
    airspeed = walk && !flight ? pace : 44,
    // On a snowboard, or in a chair: everything stance.js wants to know.
    snow = null,
    motion = null,
    chair = null,
  } = {}) {
    if (ragdoll) {
      ragdoll = false
      bones.forEach((bone, i) => {
        bone.position.copy(rest[i].position)
        bone.rotation.set(0, 0, 0)
        bone.scale.copy(rest[i].scale)
      })
    }
    if (snow || chair) {
      if (chair) seated(pose, chair)
      else (snow.gear === 'ski' ? skiing : riding)(pose, snow)
      pelvis.position.set(pose.sway, pose.drop, pose.slide)
      pelvis.rotation.set(...pose.pelvis, 'XYZ')
      torso.rotation.set(...pose.torso)
      head.rotation.set(...pose.head)
      pack.scale.z = 1
      sides.forEach(({ upper, fore, hand, thigh, calf, boot }, i) => {
        thigh.rotation.set(...pose.thigh[i])
        calf.rotation.set(pose.calf[i], 0, 0)
        boot.rotation.set(...pose.boot[i])
        upper.rotation.set(...pose.upper[i])
        fore.rotation.set(...pose.fore[i])
        hand.rotation.set(...pose.hand[i])
      })
      if (cloth.off) scarf.update(time, snow ? motion : null, root)
      bindCloth(time, 0, 0, 0, airspeed, 0)
      canopy.update(0, 0, time, sides)
      return
    }
    // On the ground the canopy no longer decides the pose, only what is left of
    // it on his back.
    const packed = touch ? smoother((touch.stow - 0.3) / 0.6) : 0
    if (touch) {
      chute = 1
      flight = spread = bank = stuntRate = loop = 0
      trim = touch.trim * max(0, 1 - touch.age * 1.5)
    }
    const feet = 1 - min(1, flight + chute)
    phase = cycle ?? phase + dt * pace
    const push = sin(PI * min(1, exitTime / 0.68)) ** 2
    const twist = max(-1, min(1, stuntRate * 0.13)) * spread
    const dive = min(1, max(0, tuck)) * flight
    // With no air below, the arms fly out for the landing.
    const flail = (t) => min(1, max(0, (t - 0.12) / 0.4)) * min(1, max(0, (1.7 - t) / 0.6))
    aloft(pose, { time, trim, dive, flight, spread, bank, chute, twist, tilt, reach: hop ? flail(exitTime) : 0 })
    if (touch) {
      const settle = smoother(touch.age / 0.24)
      const busy = touch.fall === 1 ? 0.045 : 0
      onFoot(ground, { cycle: phase, pace, walk, time, ground: footing, crouch: absorb(touch) + busy * (1 - packed) })
      // Arms stay on the brakes until there is nothing left to steer.
      for (const part of ['upper', 'fore', 'hand']) blend3(ground[part], pose[part], 1 - smoother((touch.fall - 0.25) / 0.5))
      packing(ground, touch, time)
      gleeful(ground, touch, time)
      blend(pose, ground, settle)
    } else if (near > 0) {
      // Legs reach for the ground on the last metres.
      for (let i = 0; i < 2; i++) {
        pose.thigh[i][0] = mix(pose.thigh[i][0], 0.3 + 0.07 * i, near * chute)
        pose.calf[i] = mix(pose.calf[i], -0.22 - 0.12 * i, near * chute)
        pose.boot[i][0] = mix(pose.boot[i][0], 0.02, near * chute)
      }
    }
    if (feet > 0 && !flop) {
      const crouch = max(squash ? absorb(squash) : 0, preload * (0.24 - 0.12 * walk))
      blend(pose, onFoot(ground, { cycle: phase, pace, speed: airspeed, walk, lean, time, loaded: cloth.off, ground: footing, crouch }), feet)
    }
    if (!flop && !touch) {
      springing(pose, spring * (1 - chute), { fall, pace, side, time })
      curled(pose, curl * (1 - chute) * (1 - 0.35 * spread))
    }
    if (flop) {
      // Carry the pose of the leap into the slap over a few frames.
      const slope = footing ? Math.atan((footing(0.45, 0) - footing(-0.45, 0)) / 0.9) : 0
      flopped(ground, flop, { time, slope, speed: airspeed })
      aloft(pose, { time, trim: 0, dive: 0, flight: flop.flight, spread: flop.spread, bank: 0, chute: 0, twist: 0, reach: flail(flop.time) })
      const settle = min(1, flop.age / 0.16)
      pose.drop = flop.drop - 0.96
      pose.pelvis[0] += flop.pitch
      blend(pose, ground, settle * settle * (3 - 2 * settle))
      spread = flop.spread * max(0, 1 - flop.age / 0.55)
    }
    // Loading the back leg and driving both arms up into the leap.
    const leap = flop ? 0 : push * (1 - spring) * (1 - curl)
    pelvis.position.set(pose.sway, pose.drop, 0)
    pelvis.rotation.set(pose.pelvis[0] - 0.162 * leap, pose.pelvis[1], pose.pelvis[2], 'XYZ')
    torso.rotation.set(...pose.torso)
    head.rotation.set(pose.head[0] + 0.2 * leap, pose.head[1], pose.head[2])
    const left = chute * (1 - packed)
    // The container fills again, with a last push to get the flap shut.
    pack.scale.z = 1 - 0.42 * left + (touch ? 0.09 * sin(PI * min(1, max(0, (touch.stow - 0.55) / 0.35))) : 0)
    for (let i = 0; i < 2; i++) {
      const { sign: s, upper, fore, hand, thigh, calf, boot } = sides[i]
      const [a, b, c] = pose.thigh[i]
      thigh.rotation.set(a + leap * (0.22 + 0.34 * s), b, c)
      calf.rotation.set(pose.calf[i] - leap * (0.34 + 0.18 * s), 0, 0)
      boot.rotation.set(...pose.boot[i])
      const [x, y, z] = pose.upper[i]
      upper.rotation.set(x - 0.3 * leap, y, z + s * 0.52 * leap)
      fore.rotation.set(...pose.fore[i])
      hand.rotation.set(...pose.hand[i])
    }
    if (cloth.off) {
      // The wool streams behind a running rider even with the board stowed.
      trail.set(0, 0, -pace * walk).applyQuaternion(root.quaternion)
      walking.vx = trail.x
      walking.vy = trail.y
      walking.vz = trail.z
      scarf.update(time, walking, root, true)
    }
    bindCloth(time, spread, left, 0, airspeed, dive, flop ? 0 : feet * walk)
    canopy.update(crashed ? 0 : chute, bank, time, sides, trim, airspeed, stuntRate, loop, touch, footing)
  }
  update()
  return { root, update, joints, bones, refreshCloth, flushCloth, lod, wear, dress, winterize, pose, get snowing() { return cloth.off }, get dressed() { return !!winter } }
}
