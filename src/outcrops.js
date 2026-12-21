import * as T from 'three'
import { clamp, mix, noise, rng, starts } from './world.js'

// Cross sections in metres, bottom to top. Each station specifies altitude,
// offset to the right of the exit, lateral and longitudinal radii, then
// optional downstream displacement. Negative offsets are to the pilot's left.
// The low rock shelves under the windows turn each opening into a two-level
// decision. None of the shoulders should intrude on the neutral flight line.
const formations = [
  {
    name: 'Kestrel wall',
    site: 0,
    distance: 881,
    ribs: [
      [
        [-98, 361, 255, 155, 65],
        [157, 311, 191, 143, 61],
        [366, 272, 159, 117, 35],
        [469, 226, 121, 88, 8],
        [519, 202, 85, 67],
        [577, 223, 67, 54, -7],
        [618, 254, 34, 38, -9],
      ],
      [
        [-74, 195, 147, 127],
        [181, 157, 104, 101],
        [335, 139, 72, 73],
        [406, 101, 61, 49],
        [448, 116, 36, 35],
        [480, 145, 24, 27],
      ],
      [
        [-84, 354, 189, 107, 151],
        [102, 395, 167, 102, 166],
        [316, 467, 125, 99, 151],
        [464, 505, 90, 60, 161],
      ],
    ],
  },
  {
    name: 'Split skerry',
    site: 0,
    distance: 1250,
    ribs: [
      [
        [-85, -252, 210, 227],
        [80, -235, 161, 169],
        [246, -199, 94, 91],
        [368, -189, 59, 70],
        [419, -177, 42, 57],
        [460, -195, 30, 32],
        [482, -188, 12, 19],
      ],
      [
        [-68, -277, 135, 142, 92],
        [135, -279, 92, 121, 92],
        [305, -258, 58, 87, 86],
        [339, -266, 41, 72, 72],
        [361, -269, 21, 48, 68],
      ],
      [
        [-80, -104, 78, 133],
        [126, -98, 64, 90],
        [241, -86, 50, 72],
        [278, -96, 37, 39],
        [307, -98, 15, 23],
      ],
      [
        [-84, -67, 44, 86, 43],
        [102, -68, 37, 63, 39],
        [283, -59, 29, 42, 18],
        [367, -56, 20, 31, 5],
        [422, -45, 17, 19, -3],
        [435, -50, 7, 12, -1],
      ],
    ],
  },
  {
    name: 'Sunken horn',
    site: 0,
    distance: 1630,
    ribs: [
      [
        [-80, 198, 168, 132],
        [80, 176, 128, 118],
        [172, 143, 81, 90],
        [259, 123, 56, 68],
        [298, 144, 49, 56],
        [337, 168, 33, 37],
        [356, 165, 14, 23],
      ],
      [
        [-64, 72, 53, 84, 85],
        [71, 84, 60, 74, 82],
        [164, 67, 41, 58, 54],
        [208, 61, 24, 39, 45],
        [230, 73, 12, 19, 22],
      ],
      [
        [-60, 244, 156, 157, 139],
        [123, 245, 95, 109, 103],
        [246, 265, 74, 76, 122],
        [318, 291, 38, 68, 151],
      ],
    ],
  },
  {
    name: 'Birch prow',
    site: 1,
    distance: 463,
    ribs: [
      [
        [224, 234, 197, 146],
        [413, 172, 131, 111],
        [528, 140, 86, 87],
        [579, 106, 74, 68],
        [628, 142, 49, 60],
        [647, 151, 22, 43],
      ],
      [
        [214, 123, 94, 127, 67],
        [358, 130, 96, 91, 68],
        [461, 106, 49, 61, 51],
        [508, 117, 23, 48, 52],
      ],
      [
        [312, 292, 136, 201, -59],
        [548, 223, 93, 108, -45],
        [702, 238, 78, 58, -12],
        [767, 255, 52, 38, 12],
      ],
    ],
  },
  {
    name: 'The keyhole',
    site: 1,
    distance: 786,
    ribs: [
      [
        [189, -211, 195, 127],
        [328, -209, 180, 107],
        [365, -159, 117, 69],
        [389, -164, 94, 41],
      ],
      [
        [207, -196, 102, 154],
        [420, -202, 86, 94],
        [498, -191, 67, 57],
        [539, -154, 67, 47],
        [591, -140, 64, 41],
        [651, -171, 47, 37],
        [685, -181, 28, 26],
      ],
      [
        [201, -66, 45, 106, 28],
        [358, -62, 36, 74, 16],
        [414, -45, 21, 47, 3],
        [480, -42, 20, 38, 1],
        [525, -48, 18, 39],
        [567, -60, 33, 30],
        [599, -82, 25, 18],
      ],
      [
        [530, -93, 21, 22],
        [548, -92, 57, 32],
        [571, -87, 66, 33],
        [603, -109, 49, 25],
        [619, -125, 22, 14],
      ],
      [
        [242, -256, 124, 103, 114],
        [406, -235, 93, 82, 101],
        [553, -198, 67, 52, 93],
        [617, -206, 31, 36, 82],
      ],
    ],
  },
  {
    name: 'Railway cut',
    site: 1,
    distance: 951,
    ribs: [
      [
        [116, 165, 150, 93],
        [238, 138, 112, 71],
        [325, 95, 65, 56],
        [386, 118, 64, 40],
        [468, 174, 32, 27],
        [484, 188, 16, 16],
      ],
      [
        [132, 220, 142, 72, 13],
        [372, 234, 69, 53, 11],
        [491, 263, 56, 34, 25],
      ],
    ],
  },
  {
    name: 'Hanging slab',
    site: 2,
    distance: 408,
    ribs: [
      [
        [405, -183, 147, 127],
        [702, -137, 93, 92],
        [817, -119, 78, 76],
        [935, -82, 51, 60],
        [982, -96, 50, 43],
        [1019, -128, 27, 27],
      ],
      [
        [414, -194, 116, 97, -88],
        [764, -162, 76, 64, -82],
        [843, -150, 49, 45, -74],
        [876, -167, 37, 22, -71],
      ],
    ],
  },
  {
    name: 'The narrows',
    site: 2,
    distance: 667,
    ribs: [
      [
        [367, 149, 132, 124],
        [647, 125, 89, 107],
        [782, 101, 73, 66],
        [893, 105, 62, 63],
        [944, 128, 57, 46],
        [994, 163, 23, 34],
      ],
      [
        [447, 209, 154, 155, -73],
        [768, 161, 74, 111, -36],
        [895, 169, 46, 55, -6],
        [936, 152, 42, 26, 18],
      ],
      [
        [398, -118, 89, 102, 143],
        [698, -93, 67, 79, 141],
        [815, -85, 55, 59, 157],
        [916, -111, 53, 47, 144],
        [962, -136, 22, 33, 112],
      ],
    ],
  },
  {
    name: 'High portal',
    site: 2,
    distance: 1270,
    ribs: [
      [
        [135, -137, 121, 136],
        [329, -121, 94, 98],
        [445, -153, 112, 75],
        [486, -155, 95, 56],
        [516, -125, 63, 43],
        [530, -116, 31, 28],
      ],
      [
        [118, -196, 103, 196],
        [334, -218, 89, 159],
        [523, -193, 65, 101],
        [662, -218, 67, 63],
        [768, -212, 77, 50],
        [884, -241, 41, 43],
        [925, -265, 16, 31],
      ],
      [
        [257, -73, 58, 113],
        [505, -49, 34, 67],
        [621, -47, 23, 48],
        [681, -61, 34, 40],
        [725, -109, 73, 39],
        [769, -154, 68, 37],
        [807, -175, 47, 29],
        [847, -183, 23, 22],
      ],
      [
        [207, -267, 97, 189, -78],
        [534, -286, 89, 121, -72],
        [719, -249, 59, 70, -59],
        [832, -254, 40, 45, -41],
      ],
    ],
  },
  {
    name: 'Forked spur',
    site: 2,
    distance: 1804,
    ribs: [
      [
        [114, -185, 152, 121],
        [263, -175, 139, 117],
        [378, -143, 99, 77],
        [417, -93, 60, 56],
        [478, -111, 34, 40],
        [497, -136, 15, 32],
      ],
      [
        [203, -248, 88, 115, -73],
        [375, -223, 56, 83, -60],
        [512, -201, 46, 53, -45],
        [577, -221, 24, 38, -25],
      ],
    ],
  },
]

// Rock, cap and ledge debris are each closed, indexed surfaces. Keep both
// index ranges on the same GPU buffer. Only the full surface is used for hits.
function ridge({ name, site, distance, ribs }, world, parent, material) {
  const random = rng(distance)
  const positions = [],
    lights = [],
    solid = [],
    far = [],
    parts = []
  const offset = starts[site].x
  const lerp = (a, b, u) => Array.from({ length: 5 }, (_, i) => mix(a[i] || 0, b[i] || 0, u))
  const treeSeeds = []
  const shear = (random() - 0.5) * 0.36
  const sunward = 0.045 + random() * 0.091

  function shell(spine, segments, detail = false) {
    const start = solid.length,
      first = positions.length / 3
    const bounds = new T.Box3()
    const base = spine[0],
      crown = spine.at(-1)
    const phase = random() * 6.28
    const tilt = shear + (random() - 0.5) * 0.16
    const slope = sunward + (random() - 0.5) * 0.21
    const p = new T.Vector3()
    const vertex = (row, dx, dz, ao) => {
      const x = offset + row[1] + dx,
        z = -distance - (row[4] || 0) + dz
      const y = row[0] + tilt * (x - offset - base[1]) + slope * (z + distance + (base[4] || 0))
      positions.push(x, y, z)
      const h = world.height(x, z)
      lights.push(
        mix(world.shade(x, z), 1, clamp((y - h) / 285)),
        ao * mix(0.61, 1, clamp((y - h) / 28)),
      )
      bounds.expandByPoint(p.set(x, y, z))
    }

    // Fractures cut through multiple bedding planes. A smaller, faster
    // displacement changes with height and breaks up long vertical flutes.
    const axis = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.76)
    const edges = Array.from({ length: segments }, (_, i) => {
      const a = phase + (2 * Math.PI * (i + random() * 0.46)) / segments
      const size = 0.84 + random() * 0.24 + 0.085 * Math.sin(3 * a + phase)
      return [axis(Math.cos(a)) * size, axis(Math.sin(a)) * size]
    })
    let rows = 0
    const ring = (row) => {
      for (const [dx, dz] of edges) {
        const n = noise(dx * 6 + phase + row[0] * 0.006, dz * 7 + row[0] * 0.047)
        const strength = 0.89 + 0.21 * n + random() * 0.056
        vertex(row, dx * row[2] * strength, dz * row[3] * strength, 0.73 + 0.31 * n)
      }
      rows++
    }
    for (let i = 1; i < spine.length; i++) {
      const a = spine[i - 1],
        b = spine[i]
      const count = Math.ceil((b[0] - a[0]) / 18)
      for (let j = 0; j < count; j++) ring(lerp(a, b, j / count))
    }
    ring(crown)
    const bottom = positions.length / 3
    vertex(base, 0, 0, 0.56)
    vertex(crown, 0, 0, 1)
    const connect = (index, step) => {
      for (let j = 0; j < segments; j += step) {
        const a = first + j,
          b = first + ((j + step) % segments)
        index.push(bottom, a, b)
        let prev = 0
        while (prev < rows - 1) {
          const next = Math.min(prev + step, rows - 1)
          const r = segments * prev,
            s = segments * next
          index.push(a + r, a + s, b + r, b + r, a + s, b + s)
          prev = next
        }
        index.push(bottom + 1, b + prev * segments, a + prev * segments)
      }
    }
    connect(solid, 1)
    if (!detail) connect(far, 2)
    parts.push({ bounds, start, end: solid.length })
    return {
      x: p.x,
      y: p.y,
      z: p.z,
      dx: tilt,
      dz: slope,
      radius: Math.min(crown[2], crown[3]) * 0.67,
    }
  }

  for (const spine of ribs) {
    const summit = shell(spine, 28)
    if (summit.y < 698) treeSeeds.push(summit)
    // Secondary flakes grow from the core, all the way down to its foot.
    // Their outward edges break the contour and create small shelves.
    const count = 5
    for (let j = 0; j < count; j++) {
      const a = ((j + random() * 0.72) * Math.PI * 2) / count
      const u = Math.sin(a) * 0.82,
        v = Math.cos(a) * 0.82
      const width = 0.18 + random() * 0.22
      const n = Math.max(1, spine.length - 1 - Math.floor(random() * Math.min(3, spine.length - 1)))
      const flake = spine.slice(0, n + 1).map(([y, x, w, d, t = 0], k) => {
        const end = k === n ? 0.57 : 1
        return [y, x + u * w, w * width * end, d * width * end, t + v * d]
      })
      const tip = shell(flake, 12)
      if (tip.y < 720) treeSeeds.push(tip)
    }
  }
  // Scatter a few wind-stunted copses and chips on the tilted shelf caps.
  // Keep trunks within the inscribed disc, anchored on the plane itself.
  const trees = []
  for (const p of treeSeeds) {
    if (p.y < world.height(p.x, p.z) + 1 || p.y < 3) continue
    for (let k = 0; k < 5; k++) {
      const x = p.x - offset + random() * 4 - 2,
        d = -distance - p.z + random() * 4 - 2
      const w = 1 + random() * 2
      shell(
        [
          [p.y - 3, x, w, w * 1.4, d],
          [p.y + 0.25, x, w * 0.91, w, d],
          [p.y + w * 0.59, x - 0.5, w * 0.51, w * 0.47, d],
        ],
        8,
        true,
      )
    }
    const stand = rng(Math.round(p.x * 339 + p.y))
    const size = Math.min(14, Math.floor(p.radius * 0.65) + 1)
    for (let i = 0; i < size; i++) {
      const angle = stand() * Math.PI * 2,
        radius = p.radius * Math.sqrt(stand())
      const dx = radius * Math.cos(angle),
        dz = radius * Math.sin(angle)
      const x = p.x + dx,
        z = p.z + dz
      const y = p.y + dx * p.dx + dz * p.dz
      if (y > world.height(x, z) && trees.every((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > 8)) {
        trees.push({ x, y, z, dx: p.dx, dz: p.dz })
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('lighting', new T.Float32BufferAttribute(lights, 2))
  geometry.setIndex(solid)
  geometry.computeVertexNormals()
  geometry.setIndex(solid.concat(far))
  geometry.setDrawRange(0, solid.length)
  geometry.computeBoundingBox()
  const rock = new T.Mesh(geometry, material)
  rock.name = name
  rock.renderOrder = 1
  parent.add(rock)
  return { geometry, parts, trees, near: solid.length }
}

// A sphere over the torso covers the distance travelled between 120 Hz
// samples. Near a face use true Euclidean distance (including edges).
// For a point inside a closed rock count crossings on the +X half-line.
// Counting each rock separately preserves overlaps and the spaces under
// projecting slabs, which a terrain height lookup would fill in.
const point = new T.Vector3(),
  closest = new T.Vector3()
const ray = new T.Ray(point, new T.Vector3(1, 0, 0))
const down = new T.Ray(point, new T.Vector3(0, -1, 0))
const face = new T.Triangle()
const reach = 0.64
function below({ min, max }) {
  return (
    point.x >= min.x && point.x <= max.x && point.z >= min.z && point.z <= max.z && point.y >= min.y
  )
}

// The clearance readout should follow a ledge or the sill of an opening
// without jumping to the roof as the pilot flies underneath it.
function floor(ridges, x, y, z) {
  point.set(x, y, z)
  let top = -Infinity
  for (const { geometry, parts } of ridges) {
    if (!below(geometry.boundingBox)) continue
    const p = geometry.attributes.position
    const index = geometry.index.array
    for (const { start, end, bounds } of parts) {
      if (!below(bounds) || bounds.max.y < top) continue
      for (let k = start; k < end; k += 3) {
        face.setFromAttributeAndIndices(p, index[k], index[k + 1], index[k + 2])
        if (down.intersectTriangle(face.a, face.b, face.c, true, closest))
          top = Math.max(top, closest.y)
      }
    }
  }
  return top
}

function touched({ geometry, parts }) {
  if (geometry.boundingBox.distanceToPoint(point) > reach) return false
  const { x, y, z } = point
  const p = geometry.attributes.position
  const index = geometry.index.array
  const { a, b, c } = face
  for (const part of parts) {
    if (part.bounds.distanceToPoint(point) > reach) continue
    let inside = false
    for (let k = part.start; k < part.end; k += 3) {
      a.fromBufferAttribute(p, index[k])
      b.fromBufferAttribute(p, index[k + 1])
      c.fromBufferAttribute(p, index[k + 2])
      if (
        y < Math.min(a.y, b.y, c.y) - reach ||
        y > Math.max(a.y, b.y, c.y) + reach ||
        z < Math.min(a.z, b.z, c.z) - reach ||
        z > Math.max(a.z, b.z, c.z) + reach ||
        x > Math.max(a.x, b.x, c.x) + reach
      )
        continue
      if (
        x >= Math.min(a.x, b.x, c.x) - reach &&
        face.closestPointToPoint(point, closest).distanceToSquared(point) <= reach * reach
      )
        return true
      if (ray.intersectTriangle(a, b, c, false, closest)) inside = !inside
    }
    if (inside) return true
  }
  return false
}

// Only allocate the triangle patch on impact. Include the fall down to
// the valley floor and retain indexed adjacency for Rapier edge correction.
function impactPatch(ridges, x, y, z, radius) {
  const extent = Math.max(80, radius)
  const box = new T.Box3(
    new T.Vector3(x - extent, -150, z - extent),
    new T.Vector3(x + extent, y + extent, z + extent),
  )
  const vertices = [],
    indices = []
  for (const { geometry, parts } of ridges) {
    if (!box.intersectsBox(geometry.boundingBox)) continue
    const keys = new Map()
    const p = geometry.attributes.position,
      index = geometry.index.array
    for (const part of parts) {
      if (!part.bounds.intersectsBox(box)) continue
      for (let k = part.start; k < part.end; k += 3) {
        face.setFromAttributeAndIndices(p, index[k], index[k + 1], index[k + 2])
        if (!box.intersectsTriangle(face)) continue
        for (let j = k; j < k + 3; j++) {
          const i = index[j]
          if (!keys.has(i)) {
            keys.set(i, vertices.length / 3)
            vertices.push(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z)
          }
          indices.push(keys.get(i))
        }
      }
    }
  }
  if (!indices.length) return []
  return [
    { shape: 'trimesh', vertices: new Float32Array(vertices), indices: new Uint32Array(indices) },
  ]
}

export function addOutcrops(scene, world) {
  // Share the exact mountain shader, texture scans, haze, cascades and
  // projected pilot shadow. Headless flight tests have no landscape pass.
  const parent = scene.getObjectByName('Mountain') ?? scene
  const material =
    parent === scene ? new T.MeshStandardMaterial({ color: 0x786e67 }) : parent.children[0].material
  const ridges = formations.map((profile) => ridge(profile, world, parent, material))
  const range = [285, 390, 580, 730][world.quality]
  return {
    ledges: ridges.flatMap((r) =>
      r.trees.filter(({ x, y, z }) => {
        point.set(x, y + 3, z)
        return !touched(r)
      }),
    ),
    floor(x, y, z) {
      return floor(ridges, x, y, z)
    },
    collide(x, y, z) {
      // A sub-millimetre skew keeps the parity ray clear of station seams.
      point.set(x, y + 0.000073, z + 0.000019)
      return ridges.some(touched)
    },
    getColliders(x, y, z, radius = 33) {
      return impactPatch(ridges, x, y, z, radius)
    },
    update(camera) {
      for (const { geometry: g, near } of ridges) {
        const far =
          g.boundingBox.distanceToPoint(camera.position) > range + (g.drawRange.start ? 0 : 65)
        g.setDrawRange(far ? near : 0, far ? g.index.count - near : near)
      }
    },
  }
}
