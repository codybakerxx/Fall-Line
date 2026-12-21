import * as T from 'three'
import { uvFor } from './surfaces.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const { sin, cos, PI, max, min, abs } = Math
const mix = (a, b, k) => a + (b - a) * k
const vec = (x, y, z) => new T.Vector3(x, y, z)

// Sewn graphics stay attached to the panels through every change of shape.
function nylon(tail, detail) {
  const w = detail ? 768 : 192,
    h = detail ? 1024 : 256
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w,
        v = (y + 0.5) / h
      const edge = tail ? 2 * min(u, 1 - u) : 1 - u
      const fade = 0.52 + 0.48 * sin(PI * (0.8 * v + 0.17))
      let color = [19, 125 + 35 * edge, 244]
      if (edge < 0.11 || v > 0.955) color = [19, 55, 126]
      if (edge < 0.032 || v > 0.983) color = [13, 30, 56]
      if (v > 0.931 && v < 0.945) color = [68, 191, 255]
      if (edge > 0.129 && edge < 0.16) color = [48, 192, 255]
      const cut = edge - 0.19 - 0.42 * v
      if (cut > 0 && cut < 0.077 * (1 - v)) color = [232, 247, 255]
      if (tail) {
        // Small summit stitched into the centre of the leg wing.
        const d = abs(u - 0.5)
        const a = v - 0.387 - d * 1.2
        if (a > 0 && a < 0.04 && d < 0.134) color = [240, 253, 255]
        if (a > 0.069 && a < 0.098 && d < 0.072) color = [119, 217, 255]
      }
      const channel = abs(sin(PI * (tail ? 12 : 8) * u))
      const thread = channel < 0.038 && y % 9 < 5
      if (detail && thread) color = [146, 205, 245]
      const reinforcement = x % 37 < 2 || y % 35 < 2 ? 0.953 : 1
      const crease = sin(94 * v + sin(u * 33) * 2.5 + 12 * u) * (0.026 + 0.031 * edge)
      const weave = (0.962 + 0.022 * cos(x * PI) * cos(y * PI) + crease) * reinforcement
      const offset = 4 * (y * w + x)
      const l = fade * weave
      data[offset] = color[0] * l
      data[offset + 1] = color[1] * l
      data[offset + 2] = color[2] * l
      data[offset + 3] = 255
    }
  }
  const tex = new T.DataTexture(new Uint8Array(data.buffer), w, h)
  tex.colorSpace = T.SRGBColorSpace
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return new T.MeshStandardMaterial({
    name: 'Ram-air ripstop',
    map: tex,
    vertexColors: true,
    roughness: 0.47,
    metalness: 0.025,
  })
}

// Two skins meet at the binding. Their width follows the limbs, not a fixed
// animation clip, so a bank or a bent knee actually twists the inflated ribs.
function makeWing(parent, sign, material, detail) {
  const tail = sign === 0
  const ribs = detail ? (tail ? 12 : 8) : tail ? 10 : 6
  const steps = detail ? 9 : 6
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
  const folding = new Float32Array(count),
    flutterScale = new Float32Array(count)
  const sinU = new Float32Array(cols + 1),
    cosU = new Float32Array(cols + 1)
  for (let i = 0; i <= cols; i++) {
    const u = i / cols
    sinU[i] = sin(12 * u)
    cosU[i] = cos(12 * u)
    for (let j = 0; j <= rows; j++) {
      const v = j / rows,
        idx = j * (cols + 1) + i
      folding[idx] = sin(u * ribs * PI + v * 3) * 0.025
      flutterScale[idx] = sin(8 * u + 1.8 * v)
    }
  }
  const indices = [],
    color = [],
    uv = []
  const bulge = [],
    seam = []
  for (let i = 0; i <= cols; i++) {
    bulge[i] = Math.pow(abs(sin((i / steps) * PI)), 0.6)
    seam[i] = min(1, i, cols - i)
  }
  for (let face = 0; face < 2; face++) {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const a = face * count + j * (cols + 1) + i
        const b = a + cols + 1
        const value = (0.6 + 0.4 * bulge[i]) * (face === 1 ? 0.75 : 1)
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
  const mesh = new T.Mesh(geo, material)
  mesh.name = tail ? 'Leg wing' : 'Arm wing'
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  const inner = vec(),
    outer = vec(),
    hem = vec(),
    elbow = vec()

  function legEdge(p, side, t) {
    if (t < 0.52) p.lerpVectors(side.hip, side.knee, t / 0.52)
    else p.lerpVectors(side.knee, side.ankle, (t - 0.52) / 0.48)
    p.x += side.sign * 0.028
  }

  return function deform(
    time,
    spread,
    chute,
    sides,
    collapse = 0,
    gravity = null,
    pressureRatio = 1,
  ) {
    const side = sides[sign === 1 ? 1 : 0]
    const full = spread * spread * (3 - 2 * spread)
    // The arm panels unzip and fold away when the pilot grabs the toggles.
    mesh.visible = tail || chute < 0.51
    if (!mesh.visible) return
    const deploy = max(0, 1 - chute * 2)
    // As the suit loses pressure, gather the hem up the thigh. If an arm
    // swings overhead, take up more cloth before it can stretch taut.
    let gather = 0
    if (!tail && collapse > 0) {
      const reach = side.cuff.distanceTo(side.knee)
      gather = collapse * min(0.92, 0.5 + max(0, reach - 1.05))
      legEdge(hem, side, 1 - gather)
      elbow.lerpVectors(side.shoulder, side.cuff, 0.485)
      elbow.subVectors(side.elbow, elbow)
    } else hem.copy(side.ankle)
    for (let j = 0; j <= rows; j++) {
      const v = j / rows
      const round = sin(PI * v)
      if (tail) {
        legEdge(inner, sides[0], v * (0.71 + 0.29 * full))
        legEdge(outer, sides[1], v * (0.71 + 0.29 * full))
      } else {
        if (v < 0.4) inner.lerpVectors(side.shoulder, side.hip, v / 0.4)
        else legEdge(inner, side, ((v - 0.4) / 0.6) * 0.92 * (1 - gather))
        inner.x += sign * 0.021 * sin(PI * v)
        outer.lerpVectors(side.cuff, hem, Math.pow(v, 0.836))
        outer.x += sign * (v * 0.052 * (1 - collapse) - full * 0.079 * round)
        outer.y += 0.036 * v * (1 - collapse)
        outer.lerp(inner, 1 - deploy)
      }
      const bend = tail ? 0 : collapse * (1 - v) ** 4
      const sag = collapse * round * min(0.058, 0.14 * inner.distanceTo(outer))
      const pressure = (0.047 + 0.03 * round) * full * (0.64 + 0.36 * pressureRatio)
      const binding = min(1, j * 0.65, (rows - j) * 0.5)
      // Centimetre-scale folds on a loose suit, millimetre-scale ripples at speed.
      const sinV = sin(19 * v - time * 14),
        cosV = cos(19 * v - time * 14)
      const flutter = sin(33 * v - time * 19) * 0.0035 + sin(21 * v - time * 11) * 0.002
      for (let i = 0; i <= cols; i++) {
        const u = i / cols
        const n = j * (cols + 1) + i
        const mid = 4 * u * (1 - u)
        let x = mix(inner.x, outer.x, u)
        let y = mix(inner.y, outer.y, u) - (tail ? 0.03 * mid * v : 0.021 * mid * (1 - full))
        const folded = folding[n] * (1 - full)
        const ripple = (flutter * flutterScale[n] + 0.002 * (sinU[i] * cosV + cosU[i] * sinV)) * full
        let z =
          mix(inner.z, outer.z, u) +
          (tail ? 0.053 : 0.037) * (1 - 0.72 * collapse) +
          (folded + ripple * (0.7 + 0.85 * v) * (0.5 + 0.5 * pressureRatio)) * mid
        if (collapse > 0) {
          // Pin the leading edge to the bent elbow. Slack hangs down in
          // world space even when the pilot tumbles upside down.
          const pin = bend * min(u / 0.485, (1 - u) / 0.515)
          const drape = mid * sag
          x += elbow.x * pin + gravity.x * drape
          y += elbow.y * pin + gravity.y * drape
          z += elbow.z * pin + gravity.z * drape
        }
        const thick = binding * seam[i] * (0.008 + pressure * (0.76 + 0.24 * bulge[i]))
        positions.setXYZ(n, x, y, z + thick)
        positions.setXYZ(n + count, x, y, z - thick * 1.39)
      }
    }
    positions.needsUpdate = true
    clothNormals()
  }
}

// An arched, nine-cell ram-air canopy. The two skins have independent camber.
// Steering the inflated wing deflects its tips and the attached line fan.
function makeCanopy(root, detail) {
  const rig = new T.Group(),
    sail = new T.Group()
  rig.name = 'Parachute'
  root.add(rig)
  rig.add(sail)
  const cells = 9,
    strips = detail ? 16 : 8,
    nx = cells * strips,
    nz = detail ? 40 : 24
  const pos = [],
    rgb = [],
    index = []
  const white = new T.Color(0xf0f6f8),
    blue = new T.Color(0x1277ee)
  const navy = new T.Color(0x11264d),
    bright = new T.Color(0x30c6fa)
  function profile(x, t, face) {
    const rib = abs(sin(((x + 1) * cells * PI) / 2)) ** 0.57
    const camber = sin(t * PI) ** 0.52
    const h = 5.33 - 1.26 * x ** 2 + 0.32 * camber - 0.15 * t
    const thickness = (0.21 + 0.089 * rib) * (1 - t) ** 0.62 * (camber + 0.24)
    return vec(3.6 * x, h + face * thickness, (t - 0.56) * (2.99 - 0.39 * x ** 2))
  }
  for (const face of [1, -1]) {
    for (let j = 0; j <= nz; j++) {
      const t = j / nz
      for (let i = 0; i <= nx; i++) {
        const k = pos.length / 3,
          l = k + nx + 1,
          x = (i * 2) / nx - 1
        const point = profile(x, t, face)
        pos.push(point.x, point.y, point.z)
        const d = t - abs(x) * 0.52
        let c = d < 0.1 || t > 0.92 || abs(x) > 0.822 ? navy : blue
        if (d > 0.14 && d < 0.241) c = white
        else if (d >= 0.241 && d < 0.32) c = bright
        if (t > 0.89 && t <= 0.92) c = bright
        const ao = i % strips ? 0.955 + 0.045 * sin(t * 42 + x * 6) ** 2 : 0.58
        rgb.push(c.r * ao, c.g * ao, c.b * ao)
        if (i < nx && j < nz) {
          if (face === 1) index.push(k, l, l + 1, k, l + 1, k + 1)
          else index.push(k, l + 1, l, k, k + 1, l + 1)
        }
      }
    }
  }
  const offset = (nx + 1) * (nz + 1)
  for (let i = 0; i <= nx; i += strips) {
    for (let j = 0; j < nz; j++) {
      const a = i + j * (nx + 1),
        b = a + nx + 1
      index.push(a, b, b + offset, a, b + offset, a + offset)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(index)
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  const canopy = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      vertexColors: true,
      name: 'Canopy ripstop',
      roughness: 0.59,
      side: T.DoubleSide,
    }),
  )
  canopy.castShadow = true
  sail.add(canopy)
  const points = []
  for (let i = 0; i <= cells; i++) {
    const x = (i / cells) * 2 - 1,
      s = Math.sign(x)
    for (const t of [0.12, 0.61, 0.94]) {
      points.push(vec(s * 0.33, 1, -0.09), profile(x, t, -1))
    }
  }
  const toggles = points.length
  for (const s of [-1, 1]) points.push(vec(), profile(0.78 * s, 1, -1))
  for (const s of [-1, 1]) points.push(vec(0.155 * s, 0.48, -0.025), vec(0.33 * s, 1, -0.09))
  const lines = new T.LineSegments(
    new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({ color: 0x202b38, opacity: 0.78, transparent: true }),
  )
  lines.frustumCulled = false
  rig.add(lines)
  const end = vec()
  return (chute, bank, time, sides) => {
    rig.visible = chute > 0.012
    if (!rig.visible) return
    sail.scale.set(0.028 + 0.972 * chute ** 1.4, 0.14 + 0.86 * chute ** 0.58, 0.08 + 0.92 * chute)
    sail.rotation.set(-0.027 + 0.014 * sin(time * 2), bank * 0.13, -bank * 0.12 + 0.012 * sin(time))
    sail.updateMatrix()
    const buf = lines.geometry.attributes.position
    // The brake lines leave the risers as the pilot takes the toggles.
    for (let i = 0; i < 2; i++) {
      const side = sides[i]
      anchor(end, side.hand, root, -0.08)
      end.lerp(points[points.length - 3 + 2 * i], min(1, (1 - chute) * 4))
      buf.setXYZ(toggles + i * 2, end.x, end.y, end.z)
    }
    for (let i = 1; i < points.length - 4; i += 2) {
      end.copy(points[i]).applyMatrix4(sail.matrix)
      buf.setXYZ(i, end.x, end.y, end.z)
    }
    buf.needsUpdate = true
  }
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
  const orientation = new T.Quaternion()
  let phase = 0
  let ragdoll = false

  function bindCloth(time, spread, chute, collapse = 0, airspeed = 44) {
    for (const side of sides) {
      anchor(side.shoulder, side.upper, pelvis)
      anchor(side.elbow, side.fore, pelvis)
      anchor(side.cuff, side.hand, pelvis, -0.054)
      anchor(side.hip, side.thigh, pelvis)
      anchor(side.knee, side.calf, pelvis)
      anchor(side.ankle, side.boot, pelvis)
    }
    const pressureRatio = min(1.32, (airspeed / 44) ** 2)
    for (const panel of panels) panel(time, spread, chute, sides, collapse, gravity, pressureRatio)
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
    walk = 0,
    flight = 0,
    spread = 0,
    bank = 0,
    chute = 0,
    crashed = false,
    stuntRate = 0,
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
    const dive = max(0, -trim) * flight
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
      thigh.rotation.set(
        0.45 * step +
          push * (0.22 + 0.34 * s) +
          0.34 * lift +
          0.21 * fold +
          0.41 * chute +
          0.041 * feet,
        -0.058 * s,
        s * (0.052 + (0.439 - 0.1 * dive) * spread + 0.056 * chute),
        'ZXY',
      )
      calf.rotation.x =
        -0.088 * feet -
        0.73 * lift -
        0.18 * flight -
        0.31 * fold -
        push * (0.34 + 0.18 * s) -
        0.61 * chute +
        0.049 * steer * flight
      boot.rotation.set(
        -0.94 * flight + 0.217 * lift - 0.23 * step + 0.05 * feet,
        -s * (0.11 + 0.073 * spread),
        0,
      )
      upper.rotation.set(
        -0.32 * step -
          0.3 * push -
          0.16 * pull +
          0.08 * dive -
          0.11 * feet -
          0.12 * spread * steer -
          0.14 * chute,
        s * 0.077,
        s *
          (0.166 +
            0.017 * breath +
            (1.113 - 0.19 * dive + 0.072 * pull - 0.145 * abs(twist) - 0.064 * twist * s) * spread +
            0.52 * push +
            0.45 * fold +
            1.758 * chute),
        'ZXY',
      )
      fore.rotation.set(
        0.255 * feet + 0.11 * abs(step) + 0.16 * fold + 0.023 * spread,
        s * 0.063,
        s * (1.41 * chute - 0.038 * spread + 0.06 * steer * chute),
        'ZXY',
      )
      hand.rotation.set(0.063, s * 0.18, -0.159 * s * spread)
    }
    bindCloth(time, spread, chute, 0, airspeed)
    canopy(crashed ? 0 : chute, bank, time, sides)
  }
  update()
  return { root, update, joints, refreshCloth, lod }
}
