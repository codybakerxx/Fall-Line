import { makeCanopy } from './canopy.js'
import * as T from 'three'
import { uvFor } from './surfaces.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const { sin, cos, PI, max, min, abs } = Math
const mix = (a, b, k) => a + (b - a) * k
const vec = (x, y, z) => new T.Vector3(x, y, z)

// Dye, reinforcement tape and lockstitching share the rib coordinates of
// the deforming surface, including the coarser mesh used on phones.
function nylon(tail, detail) {
  const w = detail ? 768 : 192,
    h = detail ? 1024 : 256
  const data = new Uint8ClampedArray(w * h * 4)
  const cobalt = [24, 117, 232],
    marine = [16, 66, 148],
    binding = [11, 27, 47],
    piping = [76, 199, 255],
    ice = [222, 243, 255]
  const ribs = tail ? 12 : 8
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h
    const taper = 0.055 + 0.2 * v * v + 0.16 * (1 - v) ** 6
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w
      const edge = tail ? 2 * min(u, 1 - u) : 1 - u
      const seam = min(edge, 1 - v)
      const cell = abs(u * ribs - Math.round(u * ribs))
      let color = cobalt
      if (edge < taper || v > 0.951) color = marine
      if (seam < 0.026 || edge < 0.055) color = binding
      if (edge > taper + 0.012 && edge < taper + 0.027 && v < 0.946) color = piping
      if (v > 0.947 && v < 0.953) color = piping
      if (tail) {
        // Repeat the container's split-wing embroidery on the tail.
        const d = abs(u - 0.5)
        const a = v - 0.565 + 1.12 * d - 2.7 * d * d
        if (d > 0.009 && a > 0 && a < 0.036 - 0.249 * d) color = ice
        if (d > 0.021 && a > 0.052 && a < 0.077 - 0.23 * d) color = piping
      } else {
        const flash = edge - taper - 0.062 - 0.13 * v
        if (flash > 0 && flash < 0.043 * (1 - v) && v < 0.63) color = ice
      }
      const stitch =
        detail &&
        ((abs(cell - 0.038) < 0.008 && y % 7 < 4) ||
          (abs(seam - 0.016) < 0.0015 && (x + y) % 8 < 4))
      const reinforcement = x % 11 === 0 || y % 13 === 0 ? 0.933 : 1
      const crease = sin(92 * v + sin(u * 33) * 2.5 + 12 * u) * (0.019 + 0.02 * edge)
      const weave = (0.98 + 0.026 * cos(x * PI) * cos(y * PI) + crease) * reinforcement
      const offset = 4 * (y * w + x)
      const l = weave * (1 - 0.25 * max(0, 1 - 29 * cell)) * (0.8 + 0.2 * sin(PI * v))
      const thread = stitch ? 0.42 : 0
      for (let c = 0; c < 3; c++) data[offset + c] = mix(color[c] * l, ice[c], thread)
      data[offset + 3] = 255
    }
  }
  const tex = new T.DataTexture(new Uint8Array(data.buffer), w, h)
  tex.colorSpace = T.SRGBColorSpace
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = detail ? 4 : 1
  tex.needsUpdate = true
  return new T.MeshStandardMaterial({
    name: 'Ram-air ripstop',
    map: tex,
    vertexColors: true,
    roughness: 0.53,
    metalness: 0.015,
  })
}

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
    uv = []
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

  function deform({ time, spread, chute, sides, collapse, gravity, pressureRatio, airflow, tuck }) {
    const side = sides[sign === 1 ? 1 : 0]
    const full = spread * spread * (3 - 2 * spread)
    const deploy = max(0, 1 - chute * 2)
    // As the suit loses pressure, gather the hem up the thigh. If an arm
    // swings overhead, take up more cloth before it can stretch taut.
    let gather = 0
    if (!tail) {
      if (collapse > 0) {
        const reach = side.cuff.distanceTo(side.knee)
        gather = collapse * min(0.92, 0.5 + max(0, reach - 1.05))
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
        legEdge(inner, sides[0], v * (0.71 + 0.29 * full))
        legEdge(outer, sides[1], v * (0.71 + 0.29 * full))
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
        outer.lerp(inner, 1 - deploy)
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
          ? v * (0.025 * open - slack * (0.047 + 0.011 * pleat[n]))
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
        const gathered = (1 - open) * (0.014 * pleat[n] + 0.0045 * crinkle[n])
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

export async function createPilot(tier = 0) {
  const loader = new GLTFLoader()
  const detail = tier >= 2
  const [base, high] = await Promise.all([
    loader.loadAsync('./pilot.glb'),
    detail ? loader.loadAsync('./pilot-hi.glb') : null,
  ])
  const scene = (high || base).scene
  const swaps = []
  if (high)
    scene.traverse((node) => {
      if (!node.isMesh) return
      const far = base.scene.getObjectByName(node.name)
      uvFor(far.geometry, 4)
      swaps.push([node, node.geometry, far.geometry])
    })
  let close = true
  function lod(distance) {
    if (!detail || (close ? distance < 9 : distance > 7.9)) return
    close = !close
    for (const [mesh, near, far] of swaps) mesh.geometry = close ? near : far
    for (const panel of panels) panel(close, cloth)
  }
  const root = new T.Group()
  root.name = 'Pilot'
  root.add(scene)
  scene.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true
  })
  const joint = (name) => scene.getObjectByName(name)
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
  }
  const joints = Object.fromEntries(bones.map((bone) => [bone.name, bone]))
  const rest = bones.map((bone) => ({
    position: bone.position.clone(),
    rotation: bone.rotation.clone(),
    scale: bone.scale.clone(),
  }))
  const sleeve = nylon(false, detail)
  const panels = [
    makeWing(pelvis, -1, sleeve, detail),
    makeWing(pelvis, 1, sleeve, detail),
    makeWing(pelvis, 0, nylon(true, detail), detail),
  ]
  const canopy = makeCanopy(root, detail)
  const gravity = vec()
  const cloth = { sides, gravity }
  const orientation = new T.Quaternion()
  let phase = 0
  let ragdoll = false

  function bindCloth(time, spread, chute, collapse = 0, airspeed = 44, tuck = 0) {
    for (const side of sides) {
      anchor(side.shoulder, side.upper, pelvis)
      anchor(side.elbow, side.fore, pelvis)
      anchor(side.cuff, side.hand, pelvis, -0.054)
      anchor(side.hip, side.thigh, pelvis)
      anchor(side.knee, side.calf, pelvis)
      anchor(side.ankle, side.boot, pelvis)
    }
    cloth.time = time
    cloth.spread = spread
    cloth.chute = chute
    cloth.collapse = collapse
    cloth.pressureRatio = min(1.25, (airspeed / 56) ** 2)
    cloth.airflow = min(1.55, abs(airspeed) / 65)
    // Impacts record joint rotations alone. Derive pressure loss from
    // the captured arm span so a tucked crash never reopens the wings.
    const reach = sides[1].cuff.x - sides[0].cuff.x
    cloth.tuck = ragdoll ? min(1, max(0, (1.58 - reach) / 1.06)) : tuck
    for (const panel of panels) panel(close, cloth)
  }

  // Physics owns the fifteen local transforms until update() resumes.
  function refreshCloth(time = 0, collapse = 0) {
    ragdoll = true
    const t = min(1, max(0, collapse))
    pelvis.getWorldQuaternion(orientation)
    gravity.set(0, -1, 0).applyQuaternion(orientation.invert())
    bindCloth(time, 1 - t, 0, t * t * (3 - 2 * t))
    canopy(0, 0, time, sides)
  }

  function update({
    time = 0,
    dt = 0,
    cycle,
    exitTime = 0,
    trim = 0,
    tuck = max(0, -trim),
    walk = 0,
    flight = 0,
    spread = 0,
    bank = 0,
    chute = 0,
    crashed = false,
    stuntRate = 0,
    loop = 0,
    airspeed = 44,
  } = {}) {
    if (ragdoll) {
      ragdoll = false
      phase = 0
      bones.forEach((bone, i) => {
        bone.position.copy(rest[i].position)
        bone.rotation.copy(rest[i].rotation)
        bone.scale.copy(rest[i].scale)
      })
    }
    const feet = 1 - min(1, flight + chute)
    const stride = walk * feet
    const breath = sin(time * 2.1)
    phase = cycle ?? phase + dt * 10.5 * min(1, walk * 1.5)
    const push = sin(PI * min(1, exitTime / 0.68)) ** 2
    const twist = max(-1, min(1, stuntRate * 0.13)) * spread
    const dive = min(1, max(0, tuck)) * flight
    const pull = max(0, trim) * flight
    const swing = sin(phase)
    pelvis.position.y = (0.014 * cos(phase * 2) - 0.017) * stride
    pelvis.rotation.set(
      -flight * PI * 0.5 + 0.058 * chute - 0.162 * push,
      -0.113 * swing * stride,
      0.037 * cos(phase) * stride,
      'XYZ',
    )
    torso.rotation.set(
      0.106 * flight + 0.095 * pull - 0.066 * dive - 0.111 * stride - 0.038 * feet + 0.008 * breath,
      0.211 * swing * stride + 0.054 * bank * flight + 0.086 * twist,
      0.038 * bank * flight,
    )
    head.rotation.set(
      0.842 * flight + 0.2 * push + 0.115 * pull - 0.12 * dive + 0.063 * feet + 0.02 * breath,
      -0.255 * bank - 0.097 * swing * stride + feet * 0.08 * sin(0.6 * time),
      0.043 * bank,
    )
    pack.scale.z = 1 - 0.42 * chute
    for (const side of sides) {
      const { sign: s, upper, fore, hand, thigh, calf, boot } = side
      const step = swing * s * stride
      const lift = max(0, s * cos(phase)) * stride
      const steer = (bank + twist * 0.75) * s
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
      thigh.rotation.set(
        0.45 * step +
          push * (0.22 + 0.34 * s) +
          0.34 * lift +
          0.21 * fold +
          seat * chute +
          0.041 * feet,
        -0.058 * s,
        s * (0.052 + split * spread + 0.056 * chute),
        'ZXY',
      )
      calf.rotation.x =
        -0.088 * feet -
        0.73 * lift -
        (0.18 - 0.12 * dive) * flight -
        0.31 * fold -
        push * (0.34 + 0.18 * s) -
        knee * chute +
        0.049 * steer * flight
      boot.rotation.set(
        -0.94 * flight + 0.217 * lift - 0.23 * step + 0.05 * feet + 0.13 * trim * chute,
        -s * (0.11 + 0.073 * spread),
        0,
      )
      upper.rotation.set(
        -0.32 * step -
          0.3 * push -
          0.16 * pull +
          0.029 * dive -
          0.11 * feet -
          0.115 * spread * steer -
          0.14 * chute,
        s * 0.077,
        s *
          (0.166 +
            0.017 * breath +
            sweep * spread +
            0.52 * push +
            0.45 * fold +
            1.758 * chute),
        'ZXY',
      )
      fore.rotation.set(
        0.255 * feet + 0.11 * abs(step) + 0.16 * fold + (0.023 - 0.081 * dive) * spread,
        s * 0.063,
        s * (1.41 * chute - (0.038 + 0.294 * dive) * spread + 0.06 * steer * chute),
        'ZXY',
      )
      hand.rotation.set(0.063, s * 0.18, -0.159 * s * spread)
    }
    bindCloth(time, spread, chute, 0, airspeed, dive)
    canopy(crashed ? 0 : chute, bank, time, sides, trim, airspeed, stuntRate, loop)
  }
  update()
  return { root, update, joints, refreshCloth, lod }
}
