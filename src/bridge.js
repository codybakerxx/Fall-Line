// Double-rib steel viaduct at the mouth of the birch gorge.
// The moving trains share the same buffers. Riveted plates, flanges, sleepers
// and rolling stock details are additional draws only on the approach.
import * as T from 'three'

const TRACK = 3.3,
  Z = -1200 + TRACK,
  DECK = 415,
  WEST = -1520,
  EAST = -1060,
  CENTRE = -1295,
  HALF = 165
const grey = 0x757e80,
  dark = 0x394750,
  edge = 0xa7afae,
  stone = 0x8a8982
const red = 0xce3026,
  white = 0xe8e6dc,
  glass = 0x1a303b

function steel(scene, name, material, z = Z) {
  const pos = [],
    idx = [],
    rgb = [],
    col = new T.Color()
  function panel(c, ...corners) {
    const i = pos.length / 3
    col.set(c)
    for (const p of corners) {
      pos.push(...p)
      rgb.push(col.r, col.g, col.b)
    }
    idx.push(i, i + 1, i + 2, i + 2, i + 3, i)
  }
  function beam(c, a, b, w, d = w) {
    const v = new T.Vector3().subVectors(new T.Vector3(...b), new T.Vector3(...a)).normalize()
    const u = new T.Vector3(0, 0, 1)
    if (Math.abs(v.z) > 0.92) u.set(1, 0, 0)
    u.cross(v).normalize()
    const s = new T.Vector3().crossVectors(v, u).multiplyScalar(0.5 * d)
    u.multiplyScalar(0.5 * w)
    const corners = (p) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([k, t]) => new T.Vector3(...p).addScaledVector(u, k).addScaledVector(s, t))
    const A = corners(a),
      B = corners(b)
    panel(c, ...A.reverse())
    A.reverse()
    panel(c, ...B)
    for (let i = 0; i < 4; i++) {
      let j = (i + 1) % 4
      panel(c, A[i], A[j], B[j], B[i])
    }
  }
  const box = (c, x, y, z, w, h, d) => beam(c, [x - w * 0.5, y, z], [x + w * 0.5, y, z], h, d)
  function flush() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    const mesh = new T.Mesh(g, material)
    mesh.position.z = z
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }
  return { beam, box, panel, flush }
}

export function addBridge(scene, { height, low, quality = low ? 0 : 2 }) {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.67,
    metalness: 0.22,
  })
  material.name = 'Galvanised steel'
  const trim = steel(scene, 'Birch gorge • viaduct hardware', material)
  const { box, beam, panel, flush } = steel(scene, 'Birch gorge • steel arch', material)
  const width = EAST - WEST,
    mid = (EAST + WEST) * 0.5
  const arch = (x) => {
    const t = (x - CENTRE) / HALF
    return 403 - 143 * t * t - 10 * t
  }
  const towers = []
  box(stone, mid, DECK - 1, 0, width, 1.3, 13.4)
  box(dark, mid, DECK - 2, 0, width, 1.1, 12.6)
  for (const s of [-1, 1]) {
    const offset = TRACK * s
    box(0x5e544a, mid, DECK - 0.22, offset, width, 0.3, 4.4)
    for (const rail of [-0.8, 0.8]) {
      box(0x66564b, mid, DECK + 0.09, offset + rail, width, 0.16, 0.13)
      box(edge, mid, DECK + 0.18, offset + rail, width, 0.04, 0.095)
    }
    box(grey, mid, DECK + 1.13, 6.42 * s, width, 0.11, 0.12)
    box(dark, mid, DECK - 4.1, 4 * s, width, 0.45, 0.55)
    for (let x = WEST; x < EAST; x += 6) box(edge, x, DECK + 0.38, 6.42 * s, 0.11, 1.54, 0.11)
    // The near track carries 72 cm sleeper spacing and a galvanised service walk.
    for (let x = WEST; x < EAST; x += quality ? 0.72 : 1.44) {
      const tint = Math.floor(x * 31) & 1 ? 0x483a30 : 0x3d352e
      trim.box(tint, x, DECK - 0.04, offset, 0.27, 0.14, 3.28)
      if (quality >= 2)
        for (const rail of [-0.8, 0.8]) {
          const z = offset + rail
          trim.panel(
            dark,
            [x - 0.1, DECK + 0.042, z - 0.15],
            [x - 0.1, DECK + 0.042, z + 0.15],
            [x + 0.1, DECK + 0.042, z + 0.15],
            [x + 0.1, DECK + 0.042, z - 0.15],
          )
        }
    }
    trim.box(grey, mid, DECK + 0.54, 6.42 * s, width, 0.064, 0.064)
    trim.box(edge, mid, DECK - 0.27, 6.6 * s, width, 0.23, 0.27)
    trim.box(dark, mid, DECK - 1.28, 6.74 * s, width, 0.16, 0.14)
    for (let x = WEST; x < EAST; x += 6) {
      trim.box(grey, x + 3, DECK + 0.38, 6.42 * s, 0.08, 1.52, 0.08)
      trim.box(dark, x, DECK - 0.8, 6.72 * s, 0.31, 1.04, 0.092)
      trim.beam(grey, [x, DECK - 3.98, 4 * s], [x, DECK - 1.4, 6.48 * s], 0.23, 0.23)
    }
  }
  const bays = 20
  for (let i = 0; i < bays; i++) {
    const x = CENTRE - HALF + (i * HALF * 2) / bays,
      u = x + (HALF * 2) / bays
    const h = arch(x),
      k = arch(u)
    for (const s of [-1, 1]) {
      const z = 5 * s
      beam(grey, [x, h, z], [u, k, z], 2.25, 1.2)
      beam(dark, [x, h - 9, z], [u, k - 9, z], 1.63, 1.15)
      beam(edge, [x, h, z], [u, k - 9, z], 0.81, 0.85)
      beam(grey, [x, h - 9, z], [u, k, z], 0.78, 0.82)
      beam(grey, [x, h - 9, z], [x, h, z], 0.82, 0.95)
      beam(grey, [x, h - 1, z], [x, DECK - 3, 4 * s], 1.12, 1.25)
      if (i < 7 || i >= 13) beam(dark, [x, h, z], [u, DECK - 3, 4 * s], 0.71, 0.78)
      box(edge, x, DECK - 3.4, 4 * s, 1.9, 1.5, 1.26)
      // Outer I-beam flanges, web seams and overlapping gusset plates.
      for (const [rise, depth] of [
        [0, 2.25],
        [-9, 1.63],
      ]) {
        const tangent = Math.atan2(k - h, u - x)
        for (const side of [-1, 1]) {
          const dx = -Math.sin(tangent) * side * depth * 0.5
          const dy = Math.cos(tangent) * side * depth * 0.5 + rise
          trim.beam(side > 0 ? edge : dark, [x + dx, h + dy, z], [u + dx, k + dy, z], 0.13, 1.55)
        }
        trim.box(grey, x, h + rise, z + s * 0.65, 2.3, depth + 0.24, 0.18)
        trim.box(0x545758, x, h + rise - depth * 0.5, z + s * 0.75, 2.25, 0.1, 0.04)
        if (quality >= 2)
          for (const col of [-0.85, 0.85])
            for (const row of [-0.55, 0, 0.55]) {
              trim.box(0x495052, x + col, h + rise + row, z + s * 0.76, 0.115, 0.115, 0.085)
            }
      }
      if (quality >= 1)
        for (let y = h + 6; y < DECK - 6; y += 7.5) {
          const dz = s * (5 - (y - h + 1) / (DECK - 2 - h))
          trim.box(dark, x, y, dz, 1.21, 0.29, 1.31)
          trim.box(edge, x, y + 0.12, dz, 1.24, 0.06, 1.35)
        }
    }
    beam(dark, [x, h, -5], [x, h, 5], 1.2)
    beam(grey, [x, h - 9, -5], [u, k - 9, 5], 0.72)
    box(grey, x, DECK - 3, 0, 1.2, 1.5, 9.7)
  }
  for (const x of [-1491, -1460, -1130, -1099]) {
    const base = Math.min(height(x, Z - 6), height(x, Z + 6)) - 12
    towers.push({ x, base })
    box(stone, x, base + 11, 0, 12, 22, 16)
    for (const s of [-1, 1]) {
      beam(grey, [x, base + 10, s * 6], [x, DECK - 3, s * 4], 2.45, 2.4)
      for (let y = base + 20; y < DECK - 18; y += 16) {
        beam(dark, [x, y, s * 5], [x, y + 16, -s * 5], 0.83)
        box(grey, x, y, s * 5, 3.3, 1.2, 3.3)
      }
    }
    box(stone, x, DECK - 4, 0, 6, 3, 12)
    trim.box(0x57544c, x, base + 20.9, 0, 12.18, 0.39, 16.24)
    trim.box(0x99978e, x, base + 21.76, 0, 12.5, 0.55, 16.45)
    for (const s of [-1, 1]) {
      trim.box(0x636764, x, base + 22.4, 5.54 * s, 4.55, 1.25, 4.2)
      trim.box(edge, x, base + 23.1, 5.54 * s, 4.83, 0.23, 4.5)
    }
  }
  // Short masonry tunnel mouths conceal the train at each terrain intersection.
  for (const [x, s] of [
    [-1509, -1],
    [-1081, 1],
  ]) {
    const end = x + s * 22
    const pt = (i, r, u = x) => [
      u,
      DECK + 3.2 + Math.sin((i * Math.PI) / 12) * r,
      Math.cos((i * Math.PI) / 12) * r,
    ]
    for (let i = 0; i < 12; i++) {
      panel(i % 2 ? stone : 0x9b9990, pt(i, 5.67), pt(i, 7.15), pt(i + 1, 7.15), pt(i + 1, 5.67))
      panel(stone, pt(i, 7.15), pt(i, 7.15, end), pt(i + 1, 7.15, end), pt(i + 1, 7.15))
      panel(0x181c20, pt(i, 5.67), pt(i, 5.67, end), pt(i + 1, 5.67, end), pt(i + 1, 5.67))
    }
    for (const side of [-1, 1]) box(stone, x + s * 11, DECK - 1.4, side * 6.41, 22, 9.25, 1.48)
    box(0x101317, x + s * 3.9, DECK + 1.5, 0, 0.15, 3.4, 11.34)
    for (let i = 0; i < 12; i++) {
      trim.panel(
        0xbbb5a6,
        pt(i, 5.56, x - 0.12 * s),
        pt(i, 5.79, x - 0.12 * s),
        pt(i + 1, 5.79, x - 0.12 * s),
        pt(i + 1, 5.56, x - 0.12 * s),
      )
      trim.panel(
        0x504d46,
        pt(i, 5.8, x - 0.04 * s),
        pt(i, 7.15, x - 0.04 * s),
        pt(i + 0.04, 7.15, x - 0.04 * s),
        pt(i + 0.04, 5.8, x - 0.04 * s),
      )
      if (i < 6) {
        const outer = pt(i, 5.67, x + 3.9 * s),
          inner = pt(i + 1, 5.67, x + 3.9 * s)
        const fill = ([x, y, z]) => [x, DECK + 3.1, z]
        for (const dir of [-1, 1]) {
          const a = [outer[0], outer[1], outer[2] * dir]
          const b = [inner[0], inner[1], inner[2] * dir]
          panel(0x101317, a, b, fill(b), fill(a))
        }
      }
    }
  }
  flush()
  const hardware = trim.flush()
  // The second service mirrors the first around the vertical axis. Its two
  // meshes share buffers with the original, including the view-dependent trim.
  const local = new T.Group()
  const train = steel(local, 'Fjord local', material, 0)
  const gear = steel(local, 'Fjord local • running gear', material, 0)
  for (let i = 0; i < 4; i++) {
    const x = -i * 21
    const nose = i === 0 ? 1 : i === 3 ? -1 : 0
    const end = x + 10.3 * nose
    train.box(dark, x, 0.76, 0, 19.5, 0.54, 2.71)
    // Brake red lower skirt, rounded aluminium bodyside and alloy roof.
    const rings = [
      [0.92, 1.31, 0x88251e],
      [1.31, 1.56, red],
      [1.59, 1.575, white],
      [1.77, 1.575, red],
      [2.06, 1.55, glass],
      [3.43, 1.55, red],
      [3.67, 1.51, red],
      [3.91, 1.3, 0xddd9c8],
      [4, 1.04, white],
    ]
    const shell = (i, s, t) => {
      const [y, z] = rings[i]
      // Raked end glazing on the cab, flat gangway on the adjoining cars.
      const taper = nose === s ? Math.max(0, y - 1.8) * 0.39 : 0
      return [x + s * (10.3 - taper), y, t * z]
    }
    for (const s of [-1, 1]) {
      for (let j = 0; j < rings.length - 1; j++) {
        train.panel(
          rings[j][2],
          shell(j, -1, s),
          shell(j, 1, s),
          shell(j + 1, 1, s),
          shell(j + 1, -1, s),
        )
        train.panel(
          s === nose ? rings[j][2] : dark,
          shell(j, s, -1),
          shell(j, s, 1),
          shell(j + 1, s, 1),
          shell(j + 1, s, -1),
        )
      }
      train.box(0x25282a, x + s * 7, 0.67, 0, 3.8, 0.48, 2.61)
      for (let j = -8; j < 10; j += 2) {
        train.box(0x2c3538, x + j, 2.75, s * 1.56, 0.18, 1.37, 0.038)
        const z = s * 1.558
        gear.panel(
          (j + i) % 3 ? 0x47616a : 0x3c515a,
          [x + j - 1.89, 2.9, z],
          [x + j - 0.11, 2.72, z],
          [x + j - 0.11, 3.35, z],
          [x + j - 1.89, 3.35, z],
        )
      }
      for (const door of [-7, 7]) {
        train.box(white, x + door, 2.38, s * 1.6, 1.38, 2.79, 0.067)
        train.box(glass, x + door, 2.78, s * 1.646, 0.96, 1.11, 0.04)
        gear.box(0x40474b, x + door, 2.32, s * 1.675, 0.045, 2.66, 0.036)
        gear.box(0xa5a595, x + door, 0.98, s * 1.61, 1.5, 0.09, 0.19)
        gear.box(0xe0af3c, x + door, 1.057, s * 1.65, 1.39, 0.026, 0.085)
        gear.box(0x384348, x + door + 0.45, 1.88, s * 1.656, 0.125, 0.16, 0.04)
        if (quality)
          for (const side of [-1, 1]) {
            const hub = x + door + side * 1.15
            for (let p = 0; p < 10; p++) {
              const wheel = (a, r, z) => [
                hub + Math.cos(a * Math.PI * 0.2) * r,
                0.579 + Math.sin(a * Math.PI * 0.2) * r,
                z * s,
              ]
              gear.panel(
                grey,
                wheel(p, 0.38, 0.72),
                wheel(p + 1, 0.38, 0.72),
                wheel(p + 1, 0.38, 0.88),
                wheel(p, 0.38, 0.88),
              )
              gear.panel(
                dark,
                wheel(p, 0.38, 0.88),
                wheel(p + 1, 0.38, 0.88),
                wheel(p + 1, 0.105, 0.92),
                wheel(p, 0.105, 0.92),
              )
            }
            gear.box(grey, hub, 0.626, s * 1.309, 0.54, 0.32, 0.11)
            gear.box(dark, hub, 0.626, s * 1.37, 0.24, 0.23, 0.13)
          }
      }
      gear.box(grey, x + s * 5.4, 4.095, 0, 3.6, 0.21, 1.82)
      gear.box(0x303536, x + s * 5.4, 4.21, 0, 3.4, 0.055, 1.47)
      for (let k = -7; k <= 7; k++)
        gear.box(0x838780, x + s * 5.4 + 0.212 * k, 4.247, 0, 0.077, 0.054, 1.49)
      gear.box(dark, x, 4.046, 0.93 * s, 17.8, 0.08, 0.05)
      gear.box(dark, x - nose * 0.109, 2.12, s * 1.57, 19.72, 0.085, 0.068)
      if (nose) {
        gear.box(dark, end - nose * 0.058, 1.452, s * 1.015, 0.21, 0.36, 0.72)
        train.box(nose === 1 ? 0xffedaf : red, end + nose * 0.08, 1.45, s * 1.01, 0.15, 0.21, 0.4)
        gear.beam(
          dark,
          [end - 0.086 * nose, 2.08, 0.24 * s],
          [end - 0.44 * nose, 2.98, 1.17 * s],
          0.036,
        )
      }
    }
    train.box(0x3a3b37, x, 0.928, 0, 20.6, 0.042, 2.62)
    train.box(0xaaa79d, x - nose * 0.423, 4.006, 0, 20.58 - Math.abs(nose) * 0.854, 0.021, 2.08)
    train.box(grey, x, 4.11, 0, 5.92, 0.32, 1.72)
    if (nose) {
      gear.beam(0x232a31, [end - 0.08 * nose, 2.03, 0], [end - 0.643 * nose, 3.45, 0], 0.11)
      gear.box(dark, end - 0.672 * nose, 3.508, 0, 0.121, 0.185, 1.08)
      gear.box(0xffb955, end - 0.601 * nose, 3.508, 0, 0.07, 0.08, 0.63)
    }
    if (i < 3) {
      train.box(dark, x - 10.5, 2.37, 0, 0.62, 2.63, 2.46)
      for (let k = -1; k <= 1; k++)
        gear.box(0x22272b, x - 10.5 + k * 0.132, 2.37, 0, 0.063, 2.76, 2.61)
    }
  }
  train.flush()
  gear.flush()
  const trains = [
    { group: local, dir: 1 },
    { group: local.clone(), dir: -1 },
  ]
  const trainSpeed = 18
  for (const { group, dir } of trains) {
    scene.add(group)
    group.position.set(0, DECK, Z - dir * TRACK)
    group.rotation.y = dir === 1 ? 0 : Math.PI
  }
  const distance = [112, 204, 330, 456][quality]
  function update(time, camera) {
    const eye = camera?.position
    if (eye) {
      const d = Math.hypot(
        Math.max(0, Math.abs(eye.x - mid) - width * 0.5),
        Math.max(0, Math.abs(eye.y - 340) - 80),
        eye.z - Z,
      )
      hardware.visible = d < distance
    }
    for (const { group, dir } of trains) {
      const travel = (time * trainSpeed + (dir === 1 ? 360 : 476)) % 660
      group.position.x = dir === 1 ? -1560 + travel : -1020 - travel
      if (eye) group.children[1].visible = eye.distanceTo(group.position) < distance + 64
    }
  }
  update(0)
  function collide(x, y, z) {
    const d = Math.abs(z - Z)
    if (x < WEST - 1 || x > EAST + 1 || d > 8.6 || y > 426) return false
    if (y >= DECK - 4.9 && y <= DECK + 1.52 && d < 7.05) return true
    if (y > DECK) {
      if (x < -1508 || x > -1082) return d < 7.5
      return (
        y < DECK + 4.7 &&
        trains.some(({ group, dir }) => {
          const dx = (x - group.position.x) * dir
          return Math.abs(z - group.position.z) < 2 && dx > -74 && dx < 11
        })
      )
    }
    for (const o of towers) {
      if (y > o.base && Math.abs(o.x - x) < (y < o.base + 22 ? 6.4 : 1.85)) return true
    }
    if (Math.abs(x - CENTRE) > HALF || d > 5.95) return false
    const h = arch(x)
    if (y < h - 11.2) return false
    return y <= h + 1.5 || d > 3.3
  }
  // Use the same arch stations as the rendered ribs. A rotated box for the
  // truss depth leaves the fly-through below it completely open.
  const solids = []
  function solid(x, y, z, hx, hy, hz, roll = 0) {
    solids.push({ shape: 'box', x, y, z: z + Z, hx, hy, hz, yaw: 0, roll })
  }
  solid(mid, DECK - 1.21, 0, width / 2, 1.29, 6.7)
  for (const s of [-1, 1]) {
    solid(mid, DECK + 0.56, 6.42 * s, width / 2, 0.61, 0.08)
    solid(mid, DECK - 3.25, 4 * s, width / 2, 1.1, 0.28)
  }
  for (const { x, base } of towers) {
    solid(x, base + 11, 0, 6, 11, 8)
    solid(x, (base + 22 + DECK - 3) / 2, 0, 1.25, (DECK - 3 - base - 22) / 2, 6)
    solid(x, DECK - 4, 0, 3, 1.5, 6)
  }
  for (let i = 0; i < bays; i++) {
    const span = (2 * HALF) / bays
    const x = CENTRE - HALF + span * i
    const h = arch(x),
      k = arch(x + span)
    const roll = Math.atan2(k - h, span)
    const length = Math.hypot(span, k - h)
    solid(
      x + span / 2,
      (h + k) / 2 - 4.5,
      0,
      length / 2 + 0.1,
      4.5 * Math.cos(roll) + 0.9,
      5.58,
      roll,
    )
    for (const side of [-1, 1]) {
      solid(x, (h + DECK - 3) / 2, side * 4.5, 0.57, (DECK - 3 - h) / 2, 0.74)
      if (i < 7 || i >= 13) {
        const rise = DECK - 3 - h
        solid(
          x + span / 2,
          h + rise / 2,
          side * 4.5,
          Math.hypot(span, rise) / 2,
          0.39,
          0.52,
          Math.atan2(rise, span),
        )
      }
    }
  }
  for (const x of [-1514.5, -1075.5]) solid(x, DECK + 1, 0, 5.5, 9.35, 7.15)

  function getColliders(x, y, z, radius = 20) {
    if (Math.abs(z - Z) > radius + 8 || y > DECK + 110) return []
    const nearby = (o) => {
      const sin = Math.abs(Math.sin(o.roll)),
        cos = Math.abs(Math.cos(o.roll))
      if (Math.abs(y - o.y) > 100 + sin * o.hx + cos * o.hy) return false
      const dx = Math.max(0, Math.abs(x - o.x) - cos * o.hx - sin * o.hy)
      const dz = Math.max(0, Math.abs(z - o.z) - o.hz)
      return dx * dx + dz * dz <= radius * radius
    }
    const out = solids.filter(nearby)
    // Include carriages approaching the contact patch during the tumble.
    for (const { group, dir } of trains) {
      const vx = dir * trainSpeed,
        travel = vx * 4.8
      for (let i = 0; i < 4; i++) {
        const car = {
          shape: 'box',
          x: group.position.x - dir * i * 21,
          vx,
          y: DECK + 2.2,
          z: group.position.z,
          hx: 10.35,
          hy: 2,
          hz: 1.63,
          yaw: 0,
          roll: 0,
        }
        if (
          car.x + car.hx + Math.max(0, travel) > WEST &&
          car.x - car.hx + Math.min(0, travel) < EAST &&
          nearby({ ...car, x: car.x + travel / 2, hx: car.hx + Math.abs(travel) / 2 })
        )
          out.push(car)
      }
    }
    return out
  }
  return { update, collide, getColliders }
}
