import * as T from 'three'

const { sin, cos, PI, max, min, abs } = Math
const { smoothstep, clamp } = T.MathUtils
const vec = () => new T.Vector3()
const cells = 9
// Layer for things that only cast a shadow. src/shadow.js looks at it.
export const SHADOW_ONLY = 5

// Nine cells, with one unloaded rib between each pair of line-bearing ribs.
// The same indexed surface drives the line anchors and the rendered canopy.
function airfoil(detail) {
  const strips = detail ? 16 : 8
  const nx = cells * strips,
    nz = detail ? 40 : 20
  const base = [],
    uv = [],
    art = [],
    rgb = [],
    index = []
  const shapes = [[], [], [], [], []]
  // The print carries the colour. Vertex colours add the shade between ribs,
  // and tint the linings, which sample a white strip at the foot of the print.
  const inside = new T.Color(0x0a0d12),
    tip = new T.Color(0x5cb6ee)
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
        art.push(0.5 + 0.498 * u, face > 0 ? 0.002 + 0.476 * t : 0.482 + 0.476 * t)
        const shade = (0.72 + 0.28 * rib) * (0.97 + 0.03 * cos(46 * t + u * 3))
        rgb.push(shade, shade, shade)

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
        // Gathered up on the ground: folds that run towards the lines, with
        // humps across them. A metre high here, scaled down when it is used.
        const fold = sin(24 * u + 2.4 * sin(5 * t + 2 * u)) * 0.6 + sin(41 * u - 7 * t) * 0.25,
          hump = sin(11 * t + 4 * sin(6 * u)) * 0.35
        shapes[4].push(0.05 * sin(13 * t + 9 * u), fold * (0.55 + 0.45 * t) + hump, 0.12 * sin(17 * u + 3 * t))
        if (i < nx && j < nz) {
          if (face > 0) index.push(k, l, l + 1, k, l + 1, k + 1)
          else index.push(k, l + 1, l, k, k + 1, l + 1)
        }
      }
    }
  }

  function lining(v, c) {
    const p = 3 * v
    base.push(base[p], base[p + 1], base[p + 2])
    uv.push(4 * base[p + 2], 4 * base[p + 1])
    art.push(0.5, 0.985)
    rgb.push(c.r, c.g, c.b)
    for (const shape of shapes) shape.push(shape[p], shape[p + 1], shape[p + 2])
  }

  // Separate vertices keep the intake walls dark and the skin normals smooth.
  for (let i = 0; i <= nx; i += strips / 2) {
    for (let j = 0; j <= nz; j++) {
      const k = base.length / 3
      const tone = i === 0 || i === nx ? tip : inside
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
    lining(v, inside)
    lining(v + offset, inside)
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
  geo.setAttribute('uv1', new T.Float32BufferAttribute(art, 2))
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
      color: 0x151b24,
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
  pins.crown = Math.round(nx / 2) + Math.round(nz * 0.4) * (nx + 1)
  return { wing, pins }
}

// Transform suit anchors to pilot-local coordinates even kilometres from spawn.
function anchor(out, joint, parent) {
  while (joint !== parent) {
    out.applyQuaternion(joint.quaternion).add(joint.position)
    joint = joint.parent
  }
  return out
}

// Lines are a millimetre thick. Each is a ribbon that faces the camera, never
// thinner than a pixel, and fades instead of breaking up into dots.
function cords(count) {
  const ends = new T.InstancedInterleavedBuffer(new Float32Array(count * 6), 6, 1).setUsage(T.DynamicDrawUsage)
  const geo = new T.InstancedBufferGeometry()
  geo.instanceCount = count
  geo.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3))
  geo.setIndex([0, 1, 2, 2, 1, 3])
  geo.setAttribute('a', new T.InterleavedBufferAttribute(ends, 3, 0))
  geo.setAttribute('b', new T.InterleavedBufferAttribute(ends, 3, 3))
  const tint = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  geo.setAttribute('tint', tint)
  const uniforms = {
    screen: { value: new T.Vector2(1280, 720) },
    lit: { value: new T.Color(1, 1, 1) },
  }
  const material = new T.ShaderMaterial({
    name: 'Cord',
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `attribute vec3 a,b;attribute vec4 tint;uniform vec2 screen;varying vec4 c;varying float across,wide;
    void main(){
      vec4 A=projectionMatrix*modelViewMatrix*vec4(a,1.),B=projectionMatrix*modelViewMatrix*vec4(b,1.);
      // A cord that passes behind the eye would flip over. Cut it at the lens.
      if(A.w<.05)A=mix(B,A,(B.w-.05)/max(B.w-A.w,1e-4));
      if(B.w<.05)B=mix(A,B,(A.w-.05)/max(A.w-B.w,1e-4));
      vec4 p=mix(A,B,position.y);
      vec2 d=(B.xy/B.w-A.xy/A.w)*screen;d/=max(length(d),1e-4);
      float real=tint.a*projectionMatrix[1][1]*screen.y*.5/p.w;
      wide=max(real,1.15);
      p.xy+=vec2(-d.y,d.x)*position.x*(wide*.5+.75)*2./screen*p.w;
      across=position.x*(wide*.5+.75);
      c=vec4(tint.rgb,clamp(real/1.15,.34,1.));gl_Position=p;}`,
    fragmentShader: `varying vec4 c;varying float across,wide;uniform vec3 lit;
    void main(){
      float edge=clamp(wide*.5+.5-abs(across),0.,1.);
      // Braid catches the light along its middle.
      float round=1.-.45*pow(abs(across)/(wide*.5+.5),2.);
      gl_FragColor=vec4(c.rgb*lit*round,c.a*edge);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const mesh = new T.Mesh(geo, material)
  mesh.name = 'Cords'
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  mesh.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget()
    if (target) uniforms.screen.value.set(target.width, target.height)
    else renderer.getDrawingBufferSize(uniforms.screen.value)
  }
  return { mesh, ends, tint, uniforms }
}

// The slider: a rectangle of cloth with a grommet for each group of lines.
function makeSlider(detail) {
  const nx = detail ? 14 : 8,
    nz = detail ? 10 : 6
  const geo = new T.BufferGeometry()
  const at = new T.BufferAttribute(new Float32Array((nx + 1) * (nz + 1) * 3), 3).setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position', at)
  const rgb = [],
    index = []
  const dark = new T.Color(0x0c1016),
    ice = new T.Color(0x6cc3f5)
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const rim = min(i, nx - i, j, nz - j) === 0,
        c = rim ? ice : dark
      rgb.push(c.r, c.g, c.b)
      const k = j * (nx + 1) + i
      if (i < nx && j < nz) index.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2)
    }
  geo.setIndex(index)
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ name: 'Slider', vertexColors: true, roughness: 0.6, side: T.DoubleSide }))
  mesh.name = 'Slider'
  mesh.frustumCulled = false
  mesh.castShadow = true
  const p = vec(),
    q = vec()
  // corners: left front, left rear, right front, right rear
  function drape(corners, up, fill, time) {
    let k = 0
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const u = i / nx,
          v = j / nz
        p.lerpVectors(corners[0], corners[1], v)
        q.lerpVectors(corners[2], corners[3], v)
        p.lerp(q, u)
        const belly = 16 * u * (1 - u) * v * (1 - v)
        p.addScaledVector(up, fill * (0.075 * belly ** 0.7 + 0.008 * belly * sin(time * 31 + u * 9 + v * 7)))
        at.setXYZ(k++, p.x, p.y, p.z)
      }
    at.needsUpdate = true
    geo.computeVertexNormals()
  }
  return { mesh, drape }
}

// The little parachute that pulls the big one out. It stays on its bridle.
function makeDrogue(detail) {
  const geo = new T.SphereGeometry(0.31, detail ? 32 : 16, detail ? 10 : 6, 0, PI * 2, 0, PI * 0.47)
  const rgb = [],
    n = geo.attributes.position
  const dark = new T.Color(0x0c1016),
    ice = new T.Color(0x6cc3f5)
  for (let i = 0; i < n.count; i++) {
    const a = Math.atan2(n.getZ(i), n.getX(i)),
      gore = 1 + 0.035 * Math.abs(cos(a * 4))
    n.setXYZ(i, n.getX(i) * gore, n.getY(i) * 0.72, n.getZ(i) * gore)
    const c = n.getY(i) < 0.055 || n.getY(i) > 0.19 ? ice : dark
    rgb.push(c.r, c.g, c.b)
  }
  geo.computeVertexNormals()
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ name: 'Pilot chute', vertexColors: true, roughness: 0.6, side: T.DoubleSide }))
  mesh.name = 'Pilot chute'
  mesh.frustumCulled = false
  return mesh
}

export function makeCanopy(root, detail) {
  const rig = new T.Group()
  rig.name = 'Parachute'
  // Where the sail is, for whoever has to frame it with the pilot.
  const middle = (rig.userData.middle = vec().set(0, 4.4, 0))
  root.add(rig)
  const { wing, pins } = airfoil(detail)
  rig.add(wing)

  // Per side: front and rear riser, toggle, keeper tape, and a steel link on
  // top of each riser. All of it is one draw call.
  const each = 7
  const webbing = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ name: 'Harness nylon', roughness: 0.66 }),
    2 * each,
  )
  webbing.name = 'Risers and brake toggles'
  webbing.instanceMatrix.setUsage(T.DynamicDrawUsage)
  webbing.frustumCulled = false
  const tones = [0x15191f, 0x15191f, 0x6cc3f5, 0x9aa4ad, 0x9aa4ad, 0x6cc3f5, 0x6cc3f5].map((n) => new T.Color(n))
  for (let i = 0; i < 2 * each; i++) webbing.setColorAt(i, tones[i % each])
  rig.add(webbing)
  const part = new T.Object3D(),
    basis = new T.Matrix4(),
    side = vec(),
    face = vec(),
    direction = vec()
  function strapBetween(id, a, b, width, depth, facing) {
    direction.subVectors(b, a)
    const long = direction.length()
    direction.divideScalar(long || 1)
    // Keep the flat of the webbing towards the back instead of letting it spin.
    face.copy(facing).addScaledVector(direction, -facing.dot(direction)).normalize()
    side.crossVectors(direction, face)
    part.position.lerpVectors(a, b, 0.5)
    part.scale.set(width, long, depth)
    part.quaternion.setFromRotationMatrix(basis.makeBasis(side, direction, face))
    part.updateMatrix()
    webbing.setMatrixAt(id, part.matrix)
  }

  // At each loaded rib, two pairs of upper lines cascade into two lowers.
  // On each side, five trailing-edge lines cascade into a single brake.
  const n = (cells + 1) * (2 * 3 + 1) + 2 + 1
  const cord = cords(n)
  const buf = cord.ends
  rig.add(cord.mesh)
  // The same ends as plain segments, which only the shadow pass draws.
  const lines = new T.LineSegments(
    new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(buf.array, 3).setUsage(T.DynamicDrawUsage)),
    new T.LineBasicMaterial({ name: 'Line shadow' }),
  )
  lines.name = 'Suspension lines'
  lines.frustumCulled = false
  lines.layers.set(SHADOW_ONLY)
  rig.add(lines)
  const slider = makeSlider(detail),
    drogue = makeDrogue(detail)
  rig.add(slider.mesh, drogue)

  const pale = new T.Color(0xbfd3df),
    slate = new T.Color(0x39424c),
    blue = new T.Color(0x6cc3f5)
  let next = 0
  function connect(a, b, color, width = 0.0021) {
    const o = next * 6
    a.toArray(buf.array, o)
    b.toArray(buf.array, o + 3)
    cord.tint.setXYZW(next++, color.r, color.g, color.b, width)
  }

  const root0 = vec(),
    glove = vec(),
    a = vec(),
    b = vec(),
    fork = vec(),
    top = vec(),
    back = vec().set(0, 0, 1),
    mean = vec()
  const brake = vec(),
    brakeCenter = vec()
  const risers = [0, 1, 2, 3].map(vec),
    corners = [0, 1, 2, 3].map(vec)
  function pin(out, rib, row) {
    return wing.getVertexPosition(pins[rib][row], out).applyMatrix4(wing.matrix)
  }

  // The sail swings over his head as he stops, comes down in front of him, is
  // dragged in along the grass and goes over his shoulder into the container.
  let reachY = 0
  const heart = vec().set(0, 5.55, -0.2),
    spot = vec()
  function settleDown(fall, flat, pull, stow, time, footing) {
    const ease = smoothstep(pull, 0, 1),
      away = 4.9 + (0.62 - 4.9) * ease,
      up = smoothstep(pull, 0.8, 1)
    reachY = footing ? clamp(footing(away, 0), -1.6, 1.6) : 0
    const theta = 1.42 * fall ** 1.5
    // In the air it is an arc round the shoulders; on the ground, a place.
    spot.set(0, heart.y * cos(theta), heart.z - heart.y * sin(theta))
    a.set(0, reachY - 0.96 + 0.13 + up * (0.78 - reachY), -away + 0.22 * up)
    spot.lerp(a, flat)
    // Over the right shoulder and down behind the neck.
    const s = smoothstep(stow, 0.04, 0.72)
    if (stow > 0) {
      const w = 1 - s
      b.set(0.27, 0.86, -0.1)
      top.set(0.02, 0.4, 0.2)
      spot.multiplyScalar(w * w).addScaledVector(b, 2 * w * s).addScaledVector(top, s * s)
    }
    const small = 1 - smoothstep(stow, 0.35, 0.84) * 0.85
    wing.scale.set(
      (1 - 0.16 * flat) * (1 - 0.925 * ease ** 0.8) * small,
      (1 - 0.88 * flat) * (1 + 0.35 * ease) * small,
      (1 - 0.22 * flat) * (1 - 0.86 * ease) * small,
    )
    // Metres of fold, whatever the sail is flattened to at the moment.
    wing.morphTargetInfluences[4] =
      (flat * (0.045 + 0.62 * ease * (1 - ease) + 0.05 * ease) * small) / wing.scale.y
    const slope = footing ? Math.atan2(footing(away + 0.8, 0) - footing(away - 0.8, 0), 1.6) : 0
    wing.rotation.set(
      -0.62 * theta * (1 - flat) + flat * (slope * (1 - up) + 0.3 * ease),
      0.1 * flat * (1 - ease) + 0.05 * sin(time * 5) * ease * (1 - up),
      0.16 * ease * sin(pull * 19),
      'YXZ',
    )
    wing.updateMatrix()
    a.copy(heart).applyMatrix4(wing.matrix).sub(wing.position)
    wing.position.copy(spot).sub(a)
    middle.lerp(spot, flat)
  }

  function update(chute, bank, time, sides, trim = 0, airspeed = 0, stuntRate = 0, loop = 0, touch = null, footing = null) {
    rig.visible = chute > 0.012 && !(touch?.stow > 0.86)
    if (!rig.visible) return
    // After a landing: how far it has come down, been pulled in and packed.
    const fall = touch ? smoothstep(touch.fall, 0.05, 1) : 0,
      flat = touch ? smoothstep(touch.fall, 0.4, 1) : 0,
      pull = touch ? touch.pull : 0,
      stow = touch ? touch.stow : 0,
      lie = -0.96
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
    const grip = touch ? 0 : smoothstep(chute, 0.53, 0.96)
    const held = smoothstep(chute, 0.53, 0.96)
    const rush = smoothstep(airspeed, 8, 50)
    const load = abs(acro)
    const morph = wing.morphTargetInfluences
    const flutter = (0.35 + 0.51 * rush + 0.14 * load) * open * (1 - 0.7 * flat)
    morph[2] = flutter * cos(time * 13)
    morph[3] = flutter * sin(time * 13)
    // Lines pay out behind the pilot before the centre cell pressurises.
    wing.scale.set(0.028 + 0.972 * open, 0.15 + 0.85 * tension, 0.095 + 0.905 * open ** 0.67)
    wing.position.set(0, 0, (1 - tension) * 0.67)
    wing.rotation.set(
      -0.028 + 0.015 * sin(time * 2.1) + open * (0.105 * flare - 0.127 * dive),
      open * steer * 0.095,
      open * (-steer * 0.093 + 0.013 * sin(time * 1.74)),
      'YXZ',
    )
    morph[4] = 0
    middle.set(0, 4.4, 0)
    if (touch) settleDown(fall, flat, pull, stow, time, footing)
    wing.updateMatrix()
    next = 0
    for (let i = 0; i < 2; i++) {
      const { sign: s, upper, fore, hand } = sides[i]
      const input = clamp(0.91 * flare + 0.83 * s * steer, 0, 1)
      // A sail on the grass is never even: let its hem crumple.
      morph[i] = input * open * (1 - flat) + flat * (0.55 + 0.4 * i)
      // Blend from the normal raising motion only once the fabric is tucked.
      // Pulling a brake draws the matching elbow down and back by the torso.
      upper.rotation.z += grip * (s * (2.21 - 1.56 * input + 0.11 * dive) - upper.rotation.z)
      upper.rotation.x += grip * (0.09 - upper.rotation.x)
      fore.rotation.z += grip * (s * (1.04 + 1.22 * input) - fore.rotation.z)
      fore.rotation.x += grip * (0.39 + 0.45 * input - fore.rotation.x)
      hand.rotation.z -= s * 0.26 * input * grip
    }
    // Slammed against the sail at first, the slider rides down the lines.
    const slide = smoothstep(chute, 0.42, 0.985)
    // Risers slip off the shoulders into his hands, and into the pack at last.
    const inHand = flat * (1 - smoothstep(stow, 0.45, 0.8)),
      gone = smoothstep(stow, 0.4, 0.8)
    mean.set(0, 0, 0)
    for (let i = 0; i < 2; i++) {
      const { sign: s, upper, hand } = sides[i],
        id = i * each
      const end = i ? cells : 0
      for (let row = 0; row < 2; row++) {
        // From the shoulder strap of the harness, front and rear.
        root0.set(s * 0.098, 0.468, row ? 0.05 : 0.008)
        anchor(root0, upper.parent, root)
        pin(a, end - 2 * s, 2 * row)
        const riser = risers[2 * i + row].lerpVectors(root0, a, 0.105)
        riser.x -= s * 0.035 * open
        if (touch) {
          anchor(glove.set(0, -0.09, 0), hand, root)
          riser.lerp(glove, inHand).lerp(root0, gone)
        }
        strapBetween(id + row, root0, riser, 0.027, 0.0055, back)
        top.subVectors(riser, root0).normalize()
        b.copy(riser).addScaledVector(top, 0.03)
        strapBetween(id + 3 + row, riser, b, 0.021, 0.0075, back)
        // Light blue keepers part way up the front risers hold the toggles.
        if (!row) {
          a.lerpVectors(root0, riser, 0.74)
          b.lerpVectors(root0, riser, 0.83)
          strapBetween(id + 5, a, b, 0.0285, 0.0085, back)
        } else {
          a.lerpVectors(root0, riser, 0.93)
          strapBetween(id + 6, a, riser, 0.0285, 0.0085, back)
        }
        const corner = corners[2 * i + row].copy(riser)
        for (let j = 0; j < 5; j++) {
          pin(a, end - j * s, 2 * row)
          pin(b, end - j * s, 2 * row + 1)
          fork.lerpVectors(a, b, 0.5)
          if (j === 2) corner.lerp(fork, 0.045 + 0.9 * (1 - slide))
          fork.lerp(riser, 0.32)
          // Slack lines sag to the ground on their way in.
          if (flat) fork.y = Math.max(lie + reachY + 0.03, fork.y - flat * (1 - pull) * 0.34)
          connect(a, fork, row ? slate : pale, 0.0018)
          connect(b, fork, row ? slate : pale, 0.0018)
          connect(fork, riser, row ? slate : pale)
        }
        mean.addScaledVector(riser, 0.25)
      }
      // The toggle moves from its stowed position to the palm as the canopy
      // opens. The brake fan follows the hem, including the travelling wave.
      const rear = risers[2 * i + 1]
      anchor(glove.set(0, -0.078, 0), hand, root)
      glove.lerp(rear, 1 - held).lerp(root0, gone)
      a.copy(glove).x -= 0.062
      b.copy(glove).x += 0.062
      strapBetween(id + 2, a, b, 0.021, 0.019, back)
      pin(brakeCenter, end - 2 * s, 4)
      brake.lerpVectors(glove, brakeCenter, 0.46)
      connect(glove, brake, blue)
      for (let j = 0; j < 5; j++) {
        pin(a, end - j * s, 4)
        connect(brake, a, blue, 0.0018)
      }
    }
    // Cloth between the four groups of lines, bellied by the airflow.
    top.lerpVectors(pin(a, 4, 1), pin(b, 5, 1), 0.5).sub(mean).normalize()
    slider.mesh.visible = pull < 0.55
    if (flat) for (const c of corners) c.y = Math.max(c.y - flat * 0.1, lie + 0.05)
    slider.drape(corners, top, (0.4 + 0.6 * rush) * (1 - flat), time)
    // The bridle leaves the middle of the top skin.
    wing.getVertexPosition(pins.crown, a).applyMatrix4(wing.matrix).addScaledVector(top, 0.01)
    const trail = 0.55 + 0.45 * rush
    drogue.position
      .copy(a)
      .addScaledVector(top, 0.9 - 1.4 * trail * open)
      .add(b.set(0.05 * sin(time * 2.7), 0, 0.7 + 1.15 * trail * open))
    if (flat) {
      b.copy(a).add(fork.set(0.25, 0, 1.1 * (1 - pull)))
      b.y = lie + reachY + 0.1
      drogue.position.lerp(b, flat)
    }
    b.copy(drogue.position).sub(a).normalize()
    drogue.quaternion.setFromUnitVectors(fork.set(0, 1, 0), b)
    drogue.visible = pull < 0.5
    drogue.scale.setScalar((0.94 + 0.05 * sin(time * 17)) * (1 - 0.5 * open))
    connect(a, drogue.visible ? drogue.position : a, slate, 0.006)
    buf.needsUpdate = cord.tint.needsUpdate = true
    lines.geometry.attributes.position.needsUpdate = true
    webbing.instanceMatrix.needsUpdate = true
  }
  function wear(look) {
    wing.material = look.canopy
    webbing.material = look.webbing
    if (look.lit) cord.uniforms.lit = look.lit
  }
  return { update, wear }
}

// When the suspension catches, the pilot separates from the sail. Snapshot
// the actual morph pose and line endpoints before the ragdoll takes over.
// Share the skin, geometry and art. Only one small set of cords is retained,
// on demand, and every transform is a function of replay time.
export function snaggedWing(scene) {
  const loose = new T.Group(), pose = new T.Quaternion(), offset = vec(), contact = vec(), twist = new T.Euler()
  let fabric, suspension, mark
  loose.visible = false
  return {
    clear() {
      mark = null
      loose.visible = false
    },
    catch(root, hit) {
      const rig = root.getObjectByName('Parachute')
      if (!rig?.visible || !hit?.fabric) return
      const wing = rig.getObjectByName('Ram air canopy'), source = rig.getObjectByName('Cords')
      if (!fabric) {
        fabric = wing.clone(false)
        suspension = cords(source.geometry.instanceCount)
        suspension.uniforms.lit = source.material.uniforms.lit
        loose.add(fabric, suspension.mesh)
        scene.add(loose)
      }
      fabric.material = wing.material
      fabric.position.copy(wing.position)
      fabric.quaternion.copy(wing.quaternion)
      fabric.scale.copy(wing.scale)
      wing.morphTargetInfluences.forEach((a, i) => { fabric.morphTargetInfluences[i] = a })
      suspension.ends.array.set(source.geometry.attributes.a.data.array)
      suspension.tint.array.set(source.geometry.attributes.tint.array)
      suspension.ends.needsUpdate = suspension.tint.needsUpdate = true
      mark = hit
      contact.set(hit.px, hit.py, hit.pz)
      rig.getWorldQuaternion(pose)
      offset.copy(contact)
      rig.worldToLocal(offset)
    },
    update(time) {
      if (!mark) return
      const t = time - mark.time
      loose.visible = t >= -1e-6 && t < 2.5
      if (!loose.visible) return
      const fold = smoothstep(t, .015, .72), release = max(0, t - .34)
      // Lose pressure around the fixed snag, then tumble free. Keep the
      // harness ends for the first instant, before the lines pull loose.
      const trail = 1 - Math.exp(-2.6 * max(0, t))
      loose.quaternion.setFromEuler(twist.set(.38 * fold + .65 * release, .29 * sin(t * 4),
        -.41 * fold + .48 * release, 'YXZ')).multiply(pose)
      loose.scale.set(1 - .69 * fold, 1 - .48 * fold, 1 - .34 * fold).multiplyScalar(1 - smoothstep(t, 1.3, 2.5))
      loose.position.copy(offset).multiply(loose.scale).applyQuaternion(loose.quaternion).negate().add(contact)
      loose.position.x += .27 * mark.vx * trail + .4 * release
      loose.position.z += .27 * mark.vz * trail + .27 * release
      loose.position.y += .27 * mark.vy * trail - 3.5 * release ** 2
      fabric.morphTargetInfluences[4] = .81 * fold
      suspension.mesh.visible = t < .2
    },
  }
}
