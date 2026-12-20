// The harbour, timber village, landing field and mountain approach markers.
// Metres, Y up. Each batch is a single indexed mesh with baked vertex colours.
import * as T from 'three'

const TAU = Math.PI * 2
const white = 0xeee8d9,
  red = 0xe03b23,
  iron = 0x393e3d,
  zinc = 0x929993

function batch(parent, name, mat) {
  const positions = [],
    colors = [],
    indices = []
  const p = new T.Vector3()
  let cos = 1,
    sin = 0
  const tint = new T.Color()
  function frame(x = 0, y = 0, z = 0, angle = 0) {
    p.set(x, y, z)
    cos = Math.cos(angle)
    sin = Math.sin(angle)
  }
  function face(color, ...points) {
    const base = positions.length / 3
    tint.set(color)
    for (const [x, y, z] of points) {
      positions.push(p.x + x * cos + z * sin, p.y + y, p.z + z * cos - x * sin)
      colors.push(tint.r, tint.g, tint.b)
    }
    for (let i = 1; i < points.length - 1; i++) indices.push(base, base + i, base + i + 1)
  }
  function box(c, x, y, z, w, h, d) {
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2,
      f = z + d / 2,
      k = z - d / 2
    face(c, [l, b, f], [r, b, f], [r, t, f], [l, t, f])
    face(c, [r, b, k], [l, b, k], [l, t, k], [r, t, k])
    face(c, [l, t, f], [r, t, f], [r, t, k], [l, t, k])
    face(c, [l, b, k], [r, b, k], [r, b, f], [l, b, f])
    face(c, [l, b, k], [l, b, f], [l, t, f], [l, t, k])
    face(c, [r, b, f], [r, b, k], [r, t, k], [r, t, f])
  }
  function cylinder(c, x, y, z, r, h, n = 8) {
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n,
        b = ((i + 1) * TAU) / n
      const l = x + r * Math.sin(a),
        k = z + r * Math.cos(a)
      const u = x + r * Math.sin(b),
        f = z + r * Math.cos(b)
      face(c, [l, y, k], [u, y, f], [u, y + h, f], [l, y + h, k])
      face(c, [x, y + h, z], [l, y + h, k], [u, y + h, f])
    }
  }
  function flush() {
    if (!indices.length) return
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    const mesh = new T.Mesh(g, mat)
    mesh.name = name
    parent.add(mesh)
    return mesh
  }
  return { frame, face, box, cylinder, flush }
}

export function addLandmarks(scene, { height, starts, low }) {
  const lit = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  const decal = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  })
  const shade = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -1.5,
    polygonOffsetUnits: -4,
    depthWrite: false,
    transparent: true,
    opacity: 0.38,
  })
  const obstructions = [],
    solids = [],
    socks = [],
    boats = []
  const ground = batch(scene, 'Roads and landing marks', decal)
  const shadow = batch(scene, 'Village contact shadows', shade)
  const structure = batch(scene, 'Lyse village', lit)
  let seed = 8301
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  function obstacle(x, y, z, width, height, depth, angle = 0, eave = height) {
    const hx = width / 2,
      hz = depth / 2
    if (width < 0.1) {
      solids.push({ shape: 'cylinder', x, y: y + height / 2, z, r: 0.055, hy: height / 2 })
    } else {
      // Keep the forgiving flight bounds separate from rigid-body contacts.
      const hy = (eave + 1.4) / 2
      solids.push({ shape: 'box', x, y: y + eave - hy, z, hx, hy, hz, yaw: angle })
      if (eave < height) {
        const span = hx + 0.52,
          rise = height - eave + 0.35
        for (const side of [-1, 1]) {
          const offset = side * span * 0.5
          solids.push({
            shape: 'box',
            x: x + Math.cos(angle) * offset,
            y: y + (height + eave) * 0.5 - 0.09,
            z: z - Math.sin(angle) * offset,
            hx: Math.hypot(span, rise) / 2,
            hy: 0.1,
            hz: hz + 0.45,
            yaw: angle,
            roll: -side * Math.atan2(rise, span),
          })
        }
      }
    }
    obstructions.push({
      x,
      z,
      top: y + height,
      bottom: y - 1.5,
      s: Math.sin(angle),
      c: Math.cos(angle),
      w: width / 2 + 0.32,
      d: depth / 2 + 0.32,
    })
  }

  function surface(x, z, off = 0.05) {
    return [x, height(x, z) + off, z]
  }
  function path(points, width, color, offset = 0.06) {
    for (let j = 1; j < points.length; j++) {
      const [x, z] = points[j - 1],
        [u, v] = points[j]
      const len = Math.hypot(u - x, v - z),
        n = Math.ceil(len / 5)
      const sx = ((v - z) * 0.5 * width) / len,
        sz = ((x - u) * 0.5 * width) / len
      for (let k = 0; k < n; k++) {
        const a = x + ((u - x) * k) / n,
          b = z + ((v - z) * k) / n,
          c = x + ((u - x) * (k + 1)) / n,
          d = z + ((v - z) * (k + 1)) / n
        ground.face(
          color,
          surface(a - sx, b - sz, offset),
          surface(a + sx, b + sz, offset),
          surface(c + sx, d + sz, offset),
          surface(c - sx, d - sz, offset),
        )
      }
    }
  }
  function road(points) {
    path(points, 6.1, 0x978d78)
    path(points, 5, 0x585b58, 0.085)
  }
  road([
    [-247, -2202],
    [-181, -2192],
    [-114, -2197],
    [-81, -2204],
    [86, -2204],
    [147, -2191],
    [241, -2191],
  ])
  road([
    [-122, -2196],
    [-123, -2261],
    [-133, -2315],
    [-126, -2369],
    [-94, -2419],
    [23, -2420],
    [107, -2412],
    [118, -2377],
    [121, -2289],
    [126, -2195],
  ])
  path(
    [
      [23, -2420],
      [40, -2467],
    ],
    3.4,
    0xaea18b,
  )
  path(
    [
      [-127, -2350],
      [-226, -2353],
    ],
    3.6,
    0xa0947c,
  )
  path(
    [
      [120, -2303],
      [236, -2303],
    ],
    4,
    0xa0947c,
  )
  path(
    [
      [-77, -2204],
      [-75, -2146],
      [-66, -2123],
    ],
    4,
    0xa0947c,
  )
  path(
    [
      [125, -2223],
      [73, -2152],
      [74, -2123],
    ],
    3,
    0xa0947c,
  )

  // Cloth panels on the turf. The intentional breaks give the LZ a distinct
  // outline from above without putting a floating sign in the pilot's view.
  for (const site of starts) {
    const radial = (a, r) => surface(site.x + Math.cos(a) * r, site.lz + Math.sin(a) * r, 0.09)
    for (const [r, w, n, c] of [
      [25, 1.8, 48, white],
      [12, 2.6, 32, 0xfc5127],
      [4, 0.9, 24, white],
    ]) {
      for (let i = 0; i < n; i++) {
        if (r === 25 && i % 3 === 2) continue
        const a = (i * TAU) / n,
          b = ((i + 1) * TAU) / n
        ground.face(
          c,
          radial(a, r - w / 2),
          radial(a, r + w / 2),
          radial(b, r + w / 2),
          radial(b, r - w / 2),
        )
      }
    }
  }
  function cabin(x, z, color, angle = 0, small = false) {
    const { frame, box, face } = structure
    const a = small ? 3.1 : 3.7 + random() * 1.45 // half span
    const b = small ? 4.9 : 5.3 + random() * 2.7
    const e = small ? 3.6 : random() > 0.48 ? 5.95 : 3.45
    const roof = e + a * (0.6 + random() * 0.22),
      y = height(x, z) + 0.22
    const slate = [0x3b4142, 0x3b4142, 0x474845, 0x68443a, 0x535453][Math.floor(random() * 5)]
    const trim = color === white ? 0xc9cac0 : white
    const pane = random() > 0.83 ? 0x84664b : 0x293a44
    frame(x, y, z, angle)
    box(0x736e63, 0, -0.7, 0, 2 * a + 0.09, 1.42, 2 * b + 0.08)
    box(color, 0, e * 0.5, 0, 2 * a, e, 2 * b)
    obstacle(x, y, z, 2 * a, roof, 2 * b, angle, e)

    for (const sign of [-1, 1]) {
      const g = sign * b,
        side = sign * a
      face(color, [-a, e, g], [a, e, g], [0, roof, g])
      for (const edge of [-a, a]) box(trim, edge, e * 0.5, g, 0.19, e, 0.19)
      if (!low) {
        // Fine changes of value, not thick black seams, at the cladding joints.
        const seam = new T.Color(color).multiplyScalar(0.73)
        for (let sx = -a + 0.35; sx < a - 0.25; sx += 0.38) {
          const sy = roof - Math.abs(sx / a) * (roof - e) - 0.08
          face(
            seam,
            [sx, 0, g + sign * 0.009],
            [sx + 0.045, 0, g + sign * 0.009],
            [sx + 0.045, sy, g + sign * 0.009],
            [sx, sy, g + sign * 0.009],
          )
        }
      }
      const w = side + sign * 0.52,
        top = roof + 0.18,
        lip = e - 0.17,
        h = b + 0.45
      face(slate, [0, top, -h], [w, lip, -h], [w, lip, h], [0, top, h])
      face(iron, [w, lip, -h], [w, lip - 0.16, -h], [w, lip - 0.16, h], [w, lip, h])
      for (const end of [-h, h]) {
        face(trim, [0, top, end], [w, lip, end], [w, lip - 0.21, end], [0, top - 0.21, end])
      }
      if (!low) {
        const join = new T.Color(slate).multiplyScalar(0.82)
        for (let k = -h + 0.49; k < h; k += 0.59) {
          face(
            join,
            [0, top + 0.03, k],
            [w, lip + 0.03, k],
            [w, lip + 0.03, k + 0.052],
            [0, top + 0.03, k + 0.052],
          )
        }
      }
      // Windows are planar to limit the number of distant triangles.
      const windowAt = (u, v, gable = false) => {
        const xy = (du, dv, o) =>
          gable ? [u + du, v + dv, g + sign * o] : [side + sign * o, v + dv, u + du]
        const rectangle = (tint, hw, hh, o) =>
          face(tint, xy(-hw, -hh, o), xy(hw, -hh, o), xy(hw, hh, o), xy(-hw, hh, o))
        rectangle(trim, 0.73, 0.84, 0.035)
        rectangle(pane, 0.602, 0.707, 0.057)
        if (!low) {
          rectangle(trim, 0.031, 0.72, 0.074)
          rectangle(trim, 0.61, 0.039, 0.074)
        }
      }
      if (!small) {
        windowAt(0, e + 0.65, true)
        for (let v = 1.65; v < e - 0.6; v += 2.81) {
          windowAt(-a * 0.61, v, true)
          windowAt(a * 0.61, v, true)
          if (v > 2) windowAt(0, v, true)
          for (const u of [-b * 0.66, 0, b * 0.66]) windowAt(u, v)
        }
      } else {
        windowAt(-b * 0.55, 1.85)
        windowAt(b * 0.55, 1.85)
      }
    }
    if (!small) {
      box(iron, a * 0.49, roof - 0.61, -b * 0.37, 0.75, 2.8, 0.8)
      box(0x313333, a * 0.49, roof + 0.85, -b * 0.37, 0.92, 0.13, 0.97)
      box(trim, 0, 1.21, b + 0.04, 1.56, 2.42, 0.1)
      box(0x424942, 0, 1.13, b + 0.11, 1.28, 2.26, 0.1)
      box(0x847966, 0, 0.04, b + 0.61, 2, 0.19, 1.18)
    } else {
      box(0x4a3c31, 0, 1.52, b + 0.036, 4.5, 3, 0.12)
      for (const k of [-2.22, 0, 2.22]) box(trim, k, 1.56, b + 0.11, 0.1, 3.1, 0.11)
      box(trim, 0, 3.06, b + 0.1, 4.5, 0.16, 0.11)
    }
    // The direction of sunlight stays fixed in world coordinates.
    const dx = roof * 1.12,
      dz = roof * 0.64
    const corner = (s, t, f = 0) =>
      surface(
        x + s * a * Math.cos(angle) + t * b * Math.sin(angle) + dx * f,
        z + t * b * Math.cos(angle) - s * a * Math.sin(angle) + dz * f,
        0.11,
      )
    shadow.face(0x152032, corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1))
    for (const [s, t, u, v] of [
      [-1, -1],
      [-1, 1],
      [1, 1],
      [1, -1],
    ].map(([s, t]) => [s, t, t, -s])) {
      const wx = s * Math.cos(angle) + t * Math.sin(angle),
        wz = t * Math.cos(angle) - s * Math.sin(angle)
      const ux = u * Math.cos(angle) + v * Math.sin(angle),
        uz = v * Math.cos(angle) - u * Math.sin(angle)
      if ((wx + ux) * dx + (wz + uz) * dz > 0)
        shadow.face(0x152032, corner(s, t), corner(u, v), corner(u, v, 1), corner(s, t, 1))
    }
  }
  const rust = 0x9e3427,
    ochre = 0xc59655,
    pine = 0x505c52
  for (const [x, z, tint, angle] of [
    [-214, -2173, white, 3.3],
    [-174, -2218, rust, 0],
    [-151, -2164, ochre, 3],
    [-146, -2246, white, 1.52],
    [-103, -2268, rust, -1.6],
    [-157, -2302, ochre, 1.5],
    [-205, -2330, white, 0.1],
    [-202, -2372, rust, -3.22],
    [-150, -2392, rust, 1.2],
    [-107, -2366, white, -1.7],
    [-85, -2445, pine, 0.05],
    [-28, -2440, rust, -0.03],
    [14, -2443, ochre, 0.02],
    [67, -2447, white, -0.27],
    [88, -2388, rust, 2.72],
    [144, -2400, white, -1.9],
    [134, -2351, ochre, -1.52],
    [95, -2311, white, 1.61],
    [149, -2322, rust, 0.15],
    [198, -2328, white, 0.17],
    [211, -2284, pine, 3],
    [150, -2255, rust, -1.49],
    [101, -2243, ochre, 1.7],
    [29, -2180, white, 3.17],
    [-41, -2180, rust, 3.02],
    [151, -2161, rust, 3.2],
    [180, -2172, white, 3.15],
  ])
    cabin(x, z, tint, angle)

  function boat(x, z, angle, colour) {
    const group = new T.Group()
    group.position.set(x, 0, z)
    group.rotation.y = angle
    scene.add(group)
    const { face, box, flush } = batch(group, 'Fishing launch', lit)
    const hullAt = (k, h) => [k[0] * (0.78 + 0.28 * h), h, k[1] * (0.9 + 0.12 * h)]
    const hull = [
      [-1.26, -3.1],
      [-1.33, 0.64],
      [-0.9, 2.26],
      [0, 3.82],
      [0.9, 2.26],
      [1.33, 0.64],
      [1.26, -3.1],
    ]
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i],
        b = hull[(i + 1) % hull.length]
      for (const [y, t, c] of [
        [-0.38, 0.22, colour],
        [0.22, 0.75, white],
        [0.75, 0.86, iron],
      ]) {
        face(c, hullAt(a, y), hullAt(b, y), hullAt(b, t), hullAt(a, t))
      }
      face(0xab9d85, hullAt(a, 0.84), hullAt(b, 0.84), [0, 0.84, 0])
    }
    box(white, 0, 1.09, 0.15, 1.9, 0.61, 2.7)
    box(0x2a414e, 0, 1.71, 0.15, 1.74, 0.75, 2.2)
    box(white, 0, 2.14, 0.15, 2, 0.16, 2.54)
    box(zinc, 0, 2.66, 0.33, 0.07, 1.1, 0.07)
    box(iron, 0, 0.52, -3.23, 0.59, 0.73, 0.66)
    flush()
    boats.push(group)
    obstacle(x, 0, z, 2.8, 2.3, 7, angle)
  }

  function pier(x, length) {
    // Follow the actual shoreline rather than relying on the nominal fjord bounds.
    let z = -2152
    while (height(x, z) > 0.36 && z < -2015) z++
    const base = z - 10,
      y = height(x, base) + 0.25
    const { frame, box, cylinder } = structure
    frame(x, 0, z)
    // Stepped gangway from the shore down to the floating dock.
    const n = low ? 20 : 32
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        dz = -10 + 12 * t
      const stepY = Math.max(height(x, z + dz) + 0.26, y + (0.9 - y) * t)
      box(i % 2 ? 0x877365 : 0x958170, 0, stepY, dz, 2.5, 0.4, 12 / n + 0.04)
    }
    box(0x88715d, 0, 0.75, length / 2 + 1, 3, 0.5, length)
    box(0x877766, 0, 0.75, length, 22, 0.5, 3)
    for (let i = 1; i < length; i += 5) {
      for (const side of [-1.3, 1.3]) cylinder(0x514031, side, -1, i, 0.15, 2.55)
    }
    for (const j of [-10, -5, 5, 10]) {
      cylinder(0x514031, j, -1, length + 1.3, 0.17, 2.6)
      cylinder(white, j, 1.52, length + 1.3, 0.17, 0.17)
    }
    obstacle(x, 0, z + length / 2, 3, 1.1, length)
    obstacle(x, 0, z + length, 22, 1.1, 3)
    boat(x + 3.45, z + length - 7.2, 0.035, rust)
    boat(x - 4.25, z + length - 7.3, -0.05, 0x2d5268)
    boat(x + 5.6, z + length + 3.9, 1.53, 0x3c4641)
  }
  for (const [x, tint] of [
    [-93, rust],
    [-55, rust],
    [-43, white],
    [44, ochre],
    [56, rust],
    [96, rust],
  ])
    cabin(x, -2140, tint, 0, true)
  pier(-66, 37)
  pier(74, 30)
  ground.flush()
  shadow.flush()
  structure.flush()

  // Tapered open tube, double-sided so the shaded inside of the mouth reads
  // from upwind too. The suspension ring stays rigid while the tip flutters.
  function windsock(x, z, scale = 1) {
    const y = height(x, z)
    const pole = batch(scene, 'Windsock mast', lit)
    pole.frame(x, y, z)
    const h = 3.31 * scale
    pole.cylinder(iron, 0, -0.16, 0, 0.11 * scale, 0.48 * scale, 10)
    pole.cylinder(zinc, 0, 0.24 * scale, 0, 0.031 * scale, h, 12)
    pole.cylinder(red, 0, h - 0.27 * scale, 0, 0.042 * scale, 0.52 * scale, 12)
    pole.cylinder(white, 0, h + 0.25 * scale, 0, 0.049 * scale, 0.057 * scale, 10)
    for (let k = 0; k < 4; k++) {
      const a = (k * TAU) / 4
      pole.cylinder(
        zinc,
        0.082 * scale * Math.cos(a),
        0.32 * scale,
        0.082 * scale * Math.sin(a),
        0.012 * scale,
        0.025 * scale,
        6,
      )
    }
    pole.flush()
    obstacle(x, y, z, 0.08, h + 0.32, 0.08)
    const pivot = new T.Group()
    pivot.position.set(x, y + h, z)
    pivot.scale.setScalar(scale)
    scene.add(pivot)
    const rope = batch(pivot, 'Bridle', lit)
    const point = (angle, dx = 0) => [0.41 + dx, 0.232 * Math.sin(angle), 0.232 * Math.cos(angle)]
    for (let k = 0; k < 18; k++) {
      const a = (k * TAU) / 18,
        b = ((k + 1) * TAU) / 18
      rope.face(zinc, point(a), point(b), point(b, 0.018), point(a, 0.018))
      if (k % 6 === 0) rope.face(0xfef5e1, [0, 0.004, 0], point(a), point(a + 0.036), [0, -0.004, 0])
    }
    rope.flush()
    const slices = low ? 15 : 25,
      sides = low ? 10 : 16
    const g = new T.BufferGeometry(),
      c = [],
      indices = []
    const rings = Array.from({ length: sides }, (_, k) => [
      Math.cos((k * TAU) / sides),
      Math.sin((k * TAU) / sides),
    ])
    const normal = new T.BufferAttribute(new Float32Array(slices * 2 * sides * 3), 3)
    normal.setUsage(T.DynamicDrawUsage)
    g.setAttribute('normal', normal)
    const stripe = new T.Color()
    const position = new T.BufferAttribute(new Float32Array(slices * 2 * sides * 3), 3)
    position.setUsage(T.DynamicDrawUsage)
    for (let i = 0; i < slices; i++) {
      stripe.set(Math.floor((i * 5) / slices) % 2 ? 0xfff7e8 : 0xf43813)
      for (let j = 0; j < sides; j++) {
        const idx = i * 2 * sides + j,
          next = i * 2 * sides + ((j + 1) % sides)
        indices.push(idx, idx + sides, next + sides, idx, next + sides, next)
      }
      for (let j = 0; j < 2 * sides; j++) c.push(stripe.r, stripe.g, stripe.b)
    }
    g.setAttribute('position', position)
    g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
    g.setIndex(indices)
    g.boundingSphere = new T.Sphere(new T.Vector3(1, 0.02, 0), 1.5)
    const mesh = new T.Mesh(g, lit)
    mesh.name = 'Wind sleeve'
    pivot.add(mesh)
    let previous = -1
    socks.push((time, camera) => {
      if (camera && previous >= 0) {
        const d2 = camera.position.distanceToSquared(pivot.position)
        if (d2 > 90000 || (d2 > 2500 && Math.abs(time - previous) < 0.06)) return
      }
      previous = time
      const t = time + 0.023 * x
      pivot.rotation.y = Math.PI - 0.18 + 0.17 * Math.sin(0.72 * t) + 0.045 * Math.cos(1.83 * t)
      const sag = 0.25 + 0.085 * Math.sin(t * 1.67)
      for (let i = 0; i <= slices; i++) {
        const u = i / slices,
          phase = 7.6 * u - t * 5.12
        const dy = -sag * u * u + 0.036 * u * Math.sin(phase)
        const dz = 0.047 * u * Math.cos(phase * 1.32)
        for (let j = 0; j < sides; j++) {
          const a = (j * TAU) / sides,
            [ca, sa] = rings[j]
          const r = (0.232 - 0.126 * u) * (1 + 0.05 * u * Math.sin(4 * a + 2 * phase))
          const px = 0.42 + u * 1.62 + 0.02 * u * Math.cos(a * 3 + phase)
          const py = dy + sa * r,
            pz = dz + ca * r
          const nx = 0.08 + sa * 0.25 * u + 0.13 * u * Math.cos(4 * a + phase)
          if (i > 0) normal.setXYZ((2 * i - 1) * sides + j, nx, sa, ca)
          if (i < slices) normal.setXYZ(2 * i * sides + j, nx, sa, ca)
          if (i > 0) position.setXYZ((2 * i - 1) * sides + j, px, py, pz)
          if (i < slices) position.setXYZ(2 * i * sides + j, px, py, pz)
        }
      }
      position.needsUpdate = true
      normal.needsUpdate = true
    })
  }

  function marker(start) {
    const stones = batch(scene, 'Granite trail cairns', lit)
    const rock = (x, y, z, r, h) => {
      stones.frame(x, y, z, random() * TAU)
      const rings = [[], [], [], []],
        n = low ? 6 : 9
      const granite = new T.Color([0x666358, 0x7c786d, 0x55554d, 0x89877f][Math.floor(random() * 4)])
      for (let i = 0; i < n; i++) {
        const a = ((i + random() * 0.23) * TAU) / n,
          rough = 0.78 + random() * 0.27
        for (const [k, width, elev] of [
          [0, 0.58, 0],
          [1, 1, 0.32],
          [2, 0.9, 0.78],
          [3, 0.42, 1],
        ]) {
          const s = r * rough * width
          rings[k].push([
            Math.cos(a) * s,
            h * (elev + 0.12 * (random() - 0.5)),
            0.78 * Math.sin(a) * s,
          ])
        }
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        for (let k = 0; k < 3; k++) {
          const tint = granite.clone().multiplyScalar(0.48 + 0.28 * k + random() * 0.12)
          stones.face(tint, rings[k][i], rings[k + 1][i], rings[k + 1][j], rings[k][j])
        }
        stones.face(granite, rings[3][j], rings[3][i], [0, h, 0])
      }
    }
    const cairn = (x, z) => {
      const base = height(x, z)
      let y = base - 0.05
      for (let i = 0; i < 7; i++) {
        const h = 0.188 - i * 0.015
        rock(x + 0.031 * random(), y, z + 0.033 * random(), 0.46 - 0.055 * i, h)
        y += h * 0.87
      }
      for (let i = 0; i < 13; i++) {
        const a = random() * TAU,
          r = 0.34 + random() * 0.67
        const u = x + r * Math.cos(a),
          v = z + r * Math.sin(a),
          w = 0.04 + random() * 0.11
        rock(u, height(u, v) - 0.03, v, w, w * 0.73)
      }
    }
    for (let i = 0; i < (low ? 125 : 240); i++) {
      const x = start.x + (random() - 0.5) * 15,
        z = start.edge + 0.18 + random() * 12
      const w = (0.016 + 0.12 * random() ** 5) * Math.min(2, 0.41 + Math.abs(x - start.x) * 0.41)
      rock(x, height(x, z) - w * 0.27, z, w, w * 0.84)
    }
    cairn(start.x - 3.8, start.edge + 1.85)
    cairn(start.x + 4.13, start.edge + 7.3)
    stones.flush()
    windsock(start.x + 4.8, start.edge + 2.5)
  }
  for (const start of starts) marker(start)
  for (const s of starts) windsock(s.x - 49, s.lz + 20, 1.8)

  function update(time, camera) {
    for (const animate of socks) animate(time, camera)
    for (let i = 0; i < boats.length; i++) {
      const boat = boats[i],
        t = time + 2 * i
      boat.position.y = 0.042 * Math.sin(t * 1.8)
      boat.rotation.z = 0.027 * Math.sin(2.2 * t)
      boat.rotation.x = 0.009 * Math.cos(1.67 * t)
    }
  }
  update(0)
  return {
    update,
    getColliders(x, y, z, radius = 20) {
      return solids.filter((o) => {
        if (Math.abs(y - o.y) > 100 + o.hy) return false
        const reach = radius + (o.r ?? Math.hypot(o.hx, o.hz))
        return (x - o.x) ** 2 + (z - o.z) ** 2 <= reach ** 2
      })
    },
    collide(x, y, z) {
      for (const o of obstructions) {
        if (y > o.top || y < o.bottom) continue
        const dx = x - o.x,
          dz = z - o.z
        if (Math.abs(dx * o.c - dz * o.s) < o.w && Math.abs(dx * o.s + dz * o.c) < o.d) return true
      }
      return false
    },
  }
}
