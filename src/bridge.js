// Double-rib steel viaduct at the mouth of the birch gorge.
// All static members share one geometry. The articulated train is a second draw.
import * as T from 'three'

const Z = -1200,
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

function steel(scene, name, material) {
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
    mesh.position.z = Z
    mesh.name = name
    scene.add(mesh)
    return mesh
  }
  return { beam, box, panel, flush }
}

export function addBridge(scene, { height }) {
  const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  const { box, beam, panel, flush } = steel(scene, 'Birch gorge • steel arch', material)
  const width = EAST - WEST,
    mid = (EAST + WEST) * 0.5
  const arch = (x) => {
    const t = (x - CENTRE) / HALF
    return 403 - 143 * t * t - 10 * t
  }
  const towers = []
  box(stone, mid, DECK - 1, 0, width, 1.3, 9.3)
  box(dark, mid, DECK - 2, 0, width, 1.1, 8.7)
  box(0x5e544a, mid, DECK - 0.22, 0, width, 0.3, 4.4)
  for (const s of [-1, 1]) {
    box(edge, mid, DECK + 0.09, 0.8 * s, width, 0.2, 0.16)
    box(grey, mid, DECK + 1.13, 4.4 * s, width, 0.11, 0.12)
    box(dark, mid, DECK - 4.1, 4 * s, width, 0.45, 0.55)
    for (let x = WEST; x < EAST; x += 6) box(edge, x, DECK + 0.38, 4.4 * s, 0.11, 1.54, 0.11)
  }
  for (let x = WEST; x < EAST; x += 2.56) box(0x3e3b34, x, DECK - 0.04, 0, 0.28, 0.14, 3.3)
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
      panel(i % 2 ? stone : 0x9b9990, pt(i, 3.75), pt(i, 5.45), pt(i + 1, 5.45), pt(i + 1, 3.75))
      panel(stone, pt(i, 5.45), pt(i, 5.45, end), pt(i + 1, 5.45, end), pt(i + 1, 5.45))
      panel(0x181c20, pt(i, 3.75), pt(i, 3.75, end), pt(i + 1, 3.75, end), pt(i + 1, 3.75))
    }
    for (const side of [-1, 1]) box(stone, x + s * 11, DECK - 1.4, side * 4.65, 22, 9.25, 1.8)
    box(0x101317, x + s * 3.9, DECK + 3.5, 0, 0.15, 7.2, 7.5)
  }
  flush()
  const train = steel(scene, 'Fjord local', material)
  for (let i = 0; i < 4; i++) {
    const x = -i * 21
    train.box(dark, x, 0.71, 0, 19.5, 0.74, 2.71)
    train.box(red, x, 2.4, 0, 20.6, 2.9, 3.13)
    train.box(white, x, 3.91, 0, 20.4, 0.27, 2.89)
    train.box(grey, x, 4.11, 0, 12, 0.32, 2.26)
    for (const s of [-1, 1]) {
      train.box(0x20292b, x + s * 7, 0.46, 0, 3, 0.52, 2.92)
      train.box(white, x, 1.61, s * 1.57, 20.53, 0.3, 0.046)
      train.box(glass, x, 2.78, s * 1.57, 20.46, 1.33, 0.052)
      for (let j = -8; j < 10; j += 2) train.box(dark, x + j, 2.78, s * 1.603, 0.15, 1.34, 0.032)
      for (const door of [-7, 7]) {
        train.box(white, x + door, 2.38, s * 1.612, 1.38, 2.79, 0.055)
        train.box(glass, x + door, 2.78, s * 1.65, 0.96, 1.11, 0.04)
      }
    }
  }
  train.box(glass, 10.34, 2.83, 0, 0.12, 1.45, 2.93)
  for (const side of [-1, 1]) train.box(0xffedaf, 10.38, 1.5, side * 1.01, 0.15, 0.25, 0.4)
  const cars = train.flush()
  const trainSpeed = 18
  cars.position.y = DECK
  function update(time) {
    cars.position.x = -1560 + ((time * trainSpeed + 360) % 660)
  }
  update(0)
  function collide(x, y, z) {
    const d = Math.abs(z - Z)
    if (x < WEST - 1 || x > EAST + 1 || d > 8.6 || y > 424) return false
    if (y >= DECK - 4.9 && y <= DECK + 1.52 && d < 5.25) return true
    if (y > DECK) {
      if (x < -1508 || x > -1082) return d < 5.8
      return d < 2 && y < DECK + 4.7 && x > cars.position.x - 74 && x < cars.position.x + 11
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
  solid(mid, DECK - 1.21, 0, width / 2, 1.29, 4.65)
  for (const s of [-1, 1]) {
    solid(mid, DECK + 0.56, 4.4 * s, width / 2, 0.61, 0.08)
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
  for (const x of [-1514.5, -1075.5]) solid(x, DECK + 1, 0, 5.5, 7.2, 5.45)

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
    const travel = trainSpeed * 4.8
    for (let i = 0; i < 4; i++) {
      const car = {
        shape: 'box',
        x: cars.position.x - i * 21,
        vx: trainSpeed,
        y: DECK + 2.2,
        z: Z,
        hx: 10.35,
        hy: 2,
        hz: 1.63,
        yaw: 0,
        roll: 0,
      }
      if (
        car.x + car.hx + travel > WEST &&
        car.x - car.hx < EAST &&
        nearby({ ...car, x: car.x + travel / 2, hx: car.hx + travel / 2 })
      )
        out.push(car)
    }
    return out
  }
  return { update, collide, getColliders }
}
