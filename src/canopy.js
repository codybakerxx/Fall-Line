import * as T from 'three'

const { sin, cos, PI, max, abs } = Math
const { smoothstep, clamp } = T.MathUtils
const vec = () => new T.Vector3()
const cells = 9

// Nine cells, with one unloaded rib between each pair of line-bearing ribs.
// The same indexed surface drives the line anchors and the rendered canopy.
function airfoil(detail) {
  const strips = detail ? 16 : 8
  const nx = cells * strips,
    nz = detail ? 40 : 20
  const base = [],
    uv = [],
    rgb = [],
    index = []
  const shapes = [[], [], [], []]
  const colors = [0x121d36, 0x0e62cf, 0xfaede2, 0x35ccff, 0xfa5919, 0x172947].map(
    (n) => new T.Color(n),
  )
  const offset = (nx + 1) * (nz + 1)
  const point = (rib, row) => offset + rib * strips + row * (nx + 1)

  for (const face of [1, -1]) {
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const k = base.length / 3,
          l = k + nx + 1
        const u = (2 * i) / nx - 1,
          a = abs(u)
        const rib = abs(sin((i * PI * 2) / strips)) ** 0.63
        const q = j / nz
        // Warp the chord grid to follow the sewn chevrons, so even on mobile
        // the stripe edge follows the cloth without a staircase of triangles.
        const t = q + q * (1 - q) * (0.85 * a - 0.32)
        const chord = 2.95 - 0.83 * u ** 2
        const camber = sin(t * PI) ** 0.58
        const radius = (0.094 + 0.163 * camber + 0.077 * rib) * (1 - t) ** 0.79
        const x = u * (3.99 - 0.34 * u ** 2) + face * 0.54 * u * radius
        const y = 5.66 - 1.06 * u ** 2 - 0.29 * u ** 6 + 0.18 * camber + 0.09 * t + face * radius
        const z =
          (t - 0.55) * chord +
          0.21 * u ** 2 -
          face * radius * (1 - t) ** 6 +
          rib * (0.043 * t ** 7 - 0.038 * (1 - t) ** 7)
        base.push(x, y, z)
        uv.push(4 * x, -4 * z)
        const stripe = q > 0.35 && q <= 0.5
        let tone = q < 0.3 || q > 0.925 || a >= 7 / 9 ? 0 : 1
        if (stripe) tone = a < 7 / 9 ? 2 : 4
        else if (q > 0.5 && q <= 0.575) tone = 3
        if (j === nz || (i % strips === 0 && !j)) tone = 4
        const color = colors[tone]
        const shade = (0.81 + 0.19 * rib) * (0.96 + 0.04 * cos(46 * t + u * 3))
        rgb.push(color.r * shade, color.g * shade, color.b * shade)

        // Left/right brake displacements roll the aft third down. The two
        // quadrature shapes form a travelling pressure wave on the free hem.
        const curl = max(0, (t - 0.56) / 0.44) ** 1.63
        for (let s = 0; s < 2; s++) {
          const load = smoothstep((2 * s - 1) * u, -0.2, 0.38)
          shapes[s].push(
            -load * u * (0.061 * a ** 4 + 0.085 * curl),
            -load * (0.115 * a ** 3 + (0.35 + 0.2 * rib + 0.12 * a) * curl),
            load * (0.08 * a ** 2 - 0.18 * curl),
          )
        }
        const wave = (0.009 * camber + 0.039 * t ** 6) * (0.42 + 0.58 * rib)
        const phase = 16 * u - 13 * t + 0.7 * sin(20 * u)
        shapes[2].push(0, wave * sin(phase), wave * 0.22 * cos(phase))
        shapes[3].push(0, wave * cos(phase), -wave * 0.22 * sin(phase))
        if (i < nx && j < nz) {
          if (face > 0) index.push(k, l, l + 1, k, l + 1, k + 1)
          else index.push(k, l + 1, l, k, k + 1, l + 1)
        }
      }
    }
  }

  function lining(v, tone) {
    const p = 3 * v,
      c = colors[tone]
    base.push(base[p], base[p + 1], base[p + 2])
    uv.push(4 * base[p + 2], 4 * base[p + 1])
    rgb.push(c.r, c.g, c.b)
    for (const shape of shapes) shape.push(shape[p], shape[p + 1], shape[p + 2])
  }

  // Separate vertices keep the intake walls dark and the skin normals smooth.
  for (let i = 0; i <= nx; i += strips / 2) {
    for (let j = 0; j <= nz; j++) {
      const k = base.length / 3
      const tone = i === 0 || i === nx ? (j < nz * 0.12 ? 4 : 1) : 5
      const v = i + j * (nx + 1)
      lining(v, tone)
      // The two skins share one point at the trailing edge.
      if (j === nz) break
      lining(v + offset, tone)
      if (i === 0) index.push(k, k + 1, k + 2)
      else index.push(k, k + 2, k + 1)
      if (j === nz - 1) continue
      if (i === 0) index.push(k + 2, k + 1, k + 3)
      else index.push(k + 2, k + 3, k + 1)
    }
  }

  // Recessed intake baffles prevent the sunlit chevrons showing through
  // the mouths of the cells from inside the double-sided skin.
  for (let i = 0; i <= nx; i++) {
    const k = base.length / 3
    const v = i + (nx + 1) * Math.round(nz * 0.15)
    lining(v, 0)
    lining(v + offset, 0)
    if (i < nx) index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
  }

  // Bake relative position and normal targets once. At runtime the GPU
  // deforms both skins and all ribs together, including in the shadow pass.
  const attr = (values) => new T.Float32BufferAttribute(values, 3)
  const geo = new T.BufferGeometry()
  geo.setIndex(index)
  geo.setAttribute('position', attr(base))
  geo.setAttribute('color', attr(rgb))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.computeVertexNormals()
  geo.morphTargetsRelative = true
  geo.morphAttributes.position = shapes.map(attr)
  const reference = geo.attributes.normal.array
  const displaced = new T.BufferGeometry().setIndex(geo.index)
  geo.morphAttributes.normal = shapes.map((shape) => {
    displaced.setAttribute('position', attr(shape.map((d, i) => base[i] + d)))
    displaced.computeVertexNormals()
    const normal = displaced.attributes.normal.array
    return attr(normal.map((n, i) => n - reference[i]))
  })
  displaced.dispose()
  const wing = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      vertexColors: true,
      name: 'Canopy ripstop',
      roughness: 0.59,
      side: T.DoubleSide,
    }),
  )
  wing.name = 'Ram air canopy'
  wing.castShadow = true
  // Four load rows and one steering row. Both LODs share the same pin rows.
  const pins = Array.from({ length: cells + 1 }, (_, i) =>
    [0.1, 0.35, 0.6, 0.8, 1].map((t) => point(i, Math.round(t * nz))),
  )
  return { wing, pins }
}

// Transform suit anchors to pilot-local coordinates even kilometres from spawn.
function anchor(out, joint, parent, y = 0) {
  out.set(0, y, 0)
  while (joint !== parent) {
    out.applyQuaternion(joint.quaternion).add(joint.position)
    joint = joint.parent
  }
}

export function makeCanopy(root, detail) {
  const rig = new T.Group()
  rig.name = 'Parachute'
  root.add(rig)
  const { wing, pins } = airfoil(detail)
  rig.add(wing)

  // Two risers and a toggle grip on each side, batched in one draw call.
  const webbing = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ name: 'Harness nylon', roughness: 0.72 }),
    6,
  )
  webbing.name = 'Risers and brake toggles'
  webbing.instanceMatrix.setUsage(T.DynamicDrawUsage)
  webbing.frustumCulled = false
  const strap = new T.Color(0x212634),
    handle = new T.Color(0xfa4f12)
  for (let i = 0; i < 6; i++) webbing.setColorAt(i, i % 3 === 2 ? handle : strap)
  rig.add(webbing)
  const part = new T.Object3D(),
    up = new T.Vector3(0, 1, 0),
    direction = vec()
  function strapBetween(id, a, b, width, depth) {
    direction.subVectors(b, a)
    part.position.lerpVectors(a, b, 0.5)
    part.scale.set(width, direction.length(), depth)
    part.quaternion.setFromUnitVectors(up, direction.normalize())
    part.updateMatrix()
    webbing.setMatrixAt(id, part.matrix)
  }

  // At each loaded rib, two pairs of upper lines cascade into two lowers.
  // On each side, five trailing-edge lines cascade into a single brake.
  const n = (cells + 1) * (2 * 3 + 1) + 2
  const buf = new T.BufferAttribute(new Float32Array(n * 6), 3).setUsage(T.DynamicDrawUsage)
  const lines = new T.LineSegments(
    new T.BufferGeometry().setAttribute('position', buf),
    new T.LineBasicMaterial({ color: 0x272c38, opacity: 0.66, transparent: true, depthWrite: false }),
  )
  lines.name = 'Suspension lines'
  lines.frustumCulled = false
  rig.add(lines)
  let next = 0
  function connect(a, b) {
    buf.setXYZ(next++, a.x, a.y, a.z)
    buf.setXYZ(next++, b.x, b.y, b.z)
  }

  const shoulder = vec(),
    glove = vec(),
    a = vec(),
    b = vec(),
    fork = vec(),
    riser = vec()
  const brake = vec(),
    brakeCenter = vec()
  function pin(out, rib, row) {
    wing.getVertexPosition(pins[rib][row], out).applyMatrix4(wing.matrix)
  }

  return (chute, bank, time, sides, trim = 0, airspeed = 0, stuntRate = 0, loop = 0) => {
    rig.visible = chute > 0.012
    if (!rig.visible) return
    // Steer with one toggle on a barrel roll, with both on a pitch loop.
    // Loop is an unwrapped angle, and the stunt rate eases to zero at both
    // ends. No previous-frame state is needed when seeking a replay.
    const acro = clamp(stuntRate * 0.18, -1, 1) * smoothstep(chute, 0.94, 1)
    const flip = smoothstep(1 - cos(loop), 0, 0.00005)
    const steer = clamp(bank / 0.78 + acro * (1 - flip), -1, 1)
    const pitch = clamp(trim + acro * flip, -1, 1)
    const flare = max(0, pitch),
      dive = max(0, -pitch)
    const tension = smoothstep(chute, 0, 0.56)
    const open = smoothstep(chute, 0.24, 1)
    const grip = smoothstep(chute, 0.53, 0.96)
    const rush = smoothstep(airspeed, 8, 50)
    const load = abs(acro)
    const morph = wing.morphTargetInfluences
    const flutter = (0.35 + 0.51 * rush + 0.14 * load) * open
    morph[2] = flutter * cos(time * 13)
    morph[3] = flutter * sin(time * 13)
    // Lines pay out behind the pilot before the centre cell pressurises.
    wing.scale.set(0.028 + 0.972 * open, 0.15 + 0.85 * tension, 0.095 + 0.905 * open ** 0.67)
    wing.position.z = (1 - tension) * 0.67
    wing.rotation.set(
      -0.028 + 0.015 * sin(time * 2.1) + open * (0.105 * flare - 0.127 * dive),
      open * steer * 0.095,
      open * (-steer * 0.093 + 0.013 * sin(time * 1.74)),
      'YXZ',
    )
    wing.updateMatrix()
    next = 0
    for (let i = 0; i < 2; i++) {
      const { sign: s, upper, fore, hand } = sides[i]
      const input = clamp(0.91 * flare + 0.83 * s * steer, 0, 1)
      morph[i] = input * open
      // Blend from the normal raising motion only once the fabric is tucked.
      // Pulling a brake draws the matching elbow down and back by the torso.
      upper.rotation.z += grip * (s * (2.21 - 1.56 * input + 0.11 * dive) - upper.rotation.z)
      upper.rotation.x += grip * (0.09 - upper.rotation.x)
      fore.rotation.z += grip * (s * (1.04 + 1.22 * input) - fore.rotation.z)
      fore.rotation.x += grip * (0.39 + 0.45 * input - fore.rotation.x)
      hand.rotation.z -= s * 0.26 * input * grip
    }
    for (let i = 0; i < 2; i++) {
      const { sign: s, upper, hand } = sides[i]
      anchor(shoulder, upper, root)
      shoulder.x -= s * 0.044
      anchor(glove, hand, root, -0.078)
      const end = i ? cells : 0
      for (let row = 0; row < 2; row++) {
        pin(a, end - 2 * s, 2 * row)
        riser.lerpVectors(shoulder, a, 0.104)
        strapBetween(3 * i + row, shoulder, riser, 0.031, 0.009)
        for (let j = 0; j < 5; j++) {
          pin(a, end - j * s, 2 * row)
          pin(b, end - j * s, 2 * row + 1)
          fork.lerpVectors(a, b, 0.5).lerp(riser, 0.32)
          connect(a, fork)
          connect(b, fork)
          connect(fork, riser)
        }
      }
      // The toggle moves from its stowed position to the palm as the canopy
      // opens. The brake fan follows the hem, including the travelling wave.
      glove.lerp(riser, 1 - grip)
      a.copy(glove).x -= 0.068
      b.copy(glove).x += 0.068
      strapBetween(3 * i + 2, a, b, 0.023, 0.022)
      pin(brakeCenter, end - 2 * s, 4)
      brake.lerpVectors(glove, brakeCenter, 0.46)
      connect(glove, brake)
      for (let j = 0; j < 5; j++) {
        pin(a, end - j * s, 4)
        connect(brake, a)
      }
    }
    buf.needsUpdate = true
    webbing.instanceMatrix.needsUpdate = true
  }
}
