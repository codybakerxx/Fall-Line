// Nearby trees use the very same root, height and colour records as the
// distant forest. Each species occupies a single draw, including its bark.
import * as T from 'three'
import { rng } from './world.js'

const tau = Math.PI * 2
const vec = (x, y, z) => new T.Vector3(x, y, z)
export const groveRadius = [0, 34, 51, 65]

// Complementary screen-door fades let the volumetric crown and its impostor
// exchange pixels with normal depth writes. The blend is camera-relative so
// it is stable on paused frames and also when scrubbing a flight recording.
export function crownFade(level, near) {
  const edge = groveRadius[level]
  const from = near ? 'instanceMatrix[3].xyz' : 'root.xyz'
  const h = near ? 'length(instanceMatrix[1].xyz)' : 'root.w'
  return {
    vertex: `vec3 treeCentre=${from}+vec3(0.,.53*${h},0.);
      distant=smoothstep(${edge - 12}.,${edge}.,distance(cameraPosition,treeCentre));`,
    fragment: `float stipple=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      if (stipple${near ? '<' : '>='}distant) discard;`,
  }
}

// The lower pair of tiles contains a spruce bough and a silver birch spray.
// The upper tiles hold flaked bark. UV guards leave space for mipmaps.
function branchAtlas(level) {
  const random = rng(99323)
  const canvas = document.createElement('canvas')
  const size = [0, 512, 1024, 2048][level]
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.scale(size / 1024, size / 1024)
  ctx.lineCap = 'round'
  function line(x, y, u, v, width, color) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(u, v)
    ctx.stroke()
  }
  for (const birch of [false, true]) {
    ctx.save()
    ctx.translate(birch ? 512 : 0, 0)
    ctx.fillStyle = birch ? '#cfc7ad' : '#675847'
    ctx.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 3800; i++) {
      const x = random() * 512,
        y = random() * 512
      const s = random() ** 3
      const color = birch
        ? random() < 0.28
          ? '#3d3730'
          : '#faeedc'
        : random() < 0.54
          ? '#231d18'
          : '#be9e79'
      ctx.globalAlpha = 0.1 + random() * (birch ? 0.63 : 0.32)
      line(x, y, x + (birch ? s * 37 : 3), Math.min(508, y + (birch ? 2 : s * 39)), 1 + s * 5, color)
    }
    ctx.globalAlpha = 1
    ctx.translate(256, 512)
    ctx.beginPath()
    ctx.rect(-246, 10, 492, 492)
    ctx.clip()
    const bark = birch ? '#978973' : '#554532'
    line(0, 504, 5, 332, 11, bark)
    line(5, 332, -3, 24, 6, bark)
    for (let i = 0; i < (birch ? 24 : 58); i++) {
      const t = (i + 0.5) / (birch ? 24 : 58),
        side = i % 2 ? 1 : -1
      const y = 480 - t * 430
      const width = birch ? Math.sin(Math.PI * (t * 0.9 + 0.1)) : 1 - t * 0.79
      const dx = side * width * (110 + random() * 116)
      const dy = -(20 + random() * 105) * (1 - t * 0.71)
      line(0, y, dx, y + dy, 2 + random() * 3, birch ? bark : '#344125')
      const count = Math.ceil((0.48 + width) * (birch ? 16 : 30))
      for (let j = 0; j < count; j++) {
        const s = j / count,
          dir = j % 2 ? 1 : -1
        const a = s * dx,
          b = y + s * dy
        const x = a + side * (8 + random() * 24),
          z = b + dir * (9 + random() * 43)
        const light = s * 0.36 + t * 0.2 + random() * 0.44
        const palette = birch
          ? ['#324327', '#4e662b', '#718636', '#82943c', '#a3ab56', '#c2c464']
          : ['#152a22', '#253e2b', '#304b32', '#466039', '#647744', '#89974e']
        const tint = palette[Math.floor(light * palette.length)]
        if (birch) {
          line(a, b, x, z, 1.3, bark)
          const w = 6 + random() * 9
          ctx.fillStyle = tint
          ctx.beginPath()
          ctx.moveTo(x - side * w, z)
          ctx.quadraticCurveTo(x, z - w * 1.6, x + side * w * 1.5, z - w * 0.6)
          ctx.quadraticCurveTo(x, z + w * 1.5, x - side * w, z)
          ctx.fill()
          line(x - side * w, z, x + side * w, z - w * 0.38, 1.4, '#b1b971')
        } else {
          line(a, b, x, z, 4.7, tint)
          for (let k = 1; k < 6; k++) {
            const p = a + ((x - a) * k) / 6,
              q = b + ((z - b) * k) / 6
            line(
              p,
              q,
              p + side * (2 + random() * 13),
              q + dir * (5 + random() * 8),
              1.2 + random(),
              tint,
            )
          }
        }
      }
    }
    ctx.restore()
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 2
  return map
}

export function treeGeometry(birch, level) {
  const position = [],
    color = [],
    uv = [],
    index = []
  const rnd = rng(birch ? 8423 : 2731)
  function vertex(p, light, u, v) {
    position.push(p.x, p.y, p.z)
    color.push(light, light, light)
    uv.push((birch ? 0.514 : 0.014) + u * 0.472, v)
  }
  function limb(a, b, r0, r1, n, light) {
    const d = b.clone().sub(a).normalize()
    const nx = vec(0, 0, 1).cross(d).normalize(),
      nz = d.clone().cross(nx)
    for (let i = 0; i <= n; i++) {
      const f = i / n
      const radial = nx
        .clone()
        .multiplyScalar(Math.cos(tau * f))
        .addScaledVector(nz, Math.sin(tau * f))
      const j = position.length / 3
      vertex(a.clone().addScaledVector(radial, r0), light * 0.72, f, 0.52)
      vertex(b.clone().addScaledVector(radial, r1), light, f, 0.98)
      if (i < n) index.push(j, j + 2, j + 1, j + 2, j + 3, j + 1)
    }
  }
  const sides = [0, 6, 8, 10][level]
  const spine = (t) => vec(Math.sin(6 * t) * 0.009 * t, t, Math.sin(2.5 * t) * 0.023 * t)
  let last = spine(-0.062),
    radius = 0.025
  for (const y of [0.035, 0.18, 0.37, 0.56, 0.77, 0.92, 1]) {
    const end = spine(y),
      r = 0.001 + 0.015 * (1 - y)
    limb(last, end, radius, r, sides, 0.64 + y * 0.32)
    last = end
    radius = r
  }
  // Splayed buttress roots and light-starved lower branches.
  for (let i = 0; i < 5; i++) {
    const a = i * 2.39996
    limb(spine(0.054), vec(Math.cos(a) * 0.067, -0.013, Math.sin(a) * 0.067), 0.011, 0.004, 4, 0.52)
  }
  const count = (birch ? [0, 17, 26, 34] : [0, 40, 66, 93])[level]
  for (let i = 0; i < count; i++) {
    const t = i / count
    const y = birch ? 0.25 + 0.6 * t : 0.16 + 0.805 * t
    const a = i * 2.39996 + rnd() * 0.35
    const out = vec(Math.cos(a), 0, Math.sin(a)),
      across = vec(-out.z, 0, out.x)
    const reach = (0.13 + rnd() * 0.062) * (birch ? Math.sin(0.55 + t * 2.16) : Math.pow(1 - t, 0.65))
    const origin = spine(y)
    const end = origin.clone().addScaledVector(out, reach)
    end.y += birch ? (0.09 + rnd() * 0.16) * (1 - 0.49 * t) : 0.033 - reach * (0.3 + rnd() * 0.22)
    if (birch) {
      const fork = origin.clone().lerp(end, 0.64)
      limb(origin, fork, 0.006 * (1 - 0.62 * t), 0.0018, 4, 0.68 + 0.24 * t)
      origin.lerp(fork, 0.47)
    }
    const width = birch ? 0.052 + rnd() * 0.047 : 0.029 + reach * 0.185
    // Two intersecting sprays catch both horizontal and vertical flybys.
    for (const roll of [rnd() * 0.4, 1.12 + rnd() * 0.62]) {
      const right = across.clone().multiplyScalar(Math.cos(roll) * width)
      right.y = Math.sin(roll) * width
      const j = position.length / 3
      const brightness = 0.83 + t * 0.29 + rnd() * 0.33
      vertex(origin.clone().addScaledVector(right, -1), brightness * 0.48, 0, 0.01)
      vertex(origin.clone().addScaledVector(right, 1), brightness * 0.56, 1, 0.01)
      vertex(end.clone().addScaledVector(right, -1), brightness, 0, 0.49)
      vertex(end.clone().addScaledVector(right, 1), brightness, 1, 0.49)
      index.push(j, j + 2, j + 1, j + 2, j + 3, j + 1)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('color', new T.Float32BufferAttribute(color, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

export function addGroves(
  scene,
  level,
  cells,
  stride,
  time,
  map = level ? branchAtlas(level) : null,
) {
  if (!level) return () => {}
  const fade = crownFade(level, true)
  const mat = new T.MeshStandardMaterial({
    map,
    vertexColors: true,
    roughness: 0.95,
    metalness: 0,
    side: T.DoubleSide,
    alphaTest: 0.35,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.groveTime = time
    shader.vertexShader =
      'varying float distant; uniform float groveTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        ${fade.vertex}
        float phase = dot(treeCentre.xz,vec2(.17,.28)) - groveTime*1.41;
        transformed.xz += vec2(.008,.003)*sin(phase)*position.y*position.y;
        transformed.x += .024*sin(phase*2.9+position.y*13.)*length(position.xz);
        if(distant==1.) transformed=vec3(0.);
      `,
      )
    shader.fragmentShader =
      'varying float distant;\n' +
      shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `
        #include <alphatest_fragment>
        ${fade.fragment}
      `,
      )
  }
  // The buffer is allocated once. No per-frame object or matrix allocations.
  const capacity = [0, 540, 960, 1536][level]
  const trees = ['Spruce', 'Birch'].map((name, i) => {
    const mesh = new T.InstancedMesh(treeGeometry(i === 1, level), mat, capacity)
    mesh.name = name + ' • near canopy'
    mesh.userData.flora = 'canopy'
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.setColorAt(0, new T.Color())
    mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.visible = false
    mesh.count = 0
    scene.add(mesh)
    return mesh
  })
  const matrix = new T.Matrix4(),
    scale = vec(1, 1, 1),
    tint = new T.Color()
  const radius = groveRadius[level] + 6
  let px = Infinity,
    py = Infinity,
    pz = Infinity
  return (x, y, z) => {
    if ((x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2 < 25) return
    px = x
    py = y
    pz = z
    for (const mesh of trees) mesh.count = 0
    for (const cell of cells) {
      if ((cell.x - x) ** 2 + (cell.z - z) ** 2 > (radius + 103) ** 2) continue
      const rows = cell.rows
      for (let i = 0; i < rows.length; i += stride) {
        const a = rows[i],
          b = rows[i + 1],
          c = rows[i + 2],
          h = rows[i + 3]
        if ((x - a) ** 2 + (y - b - 0.53 * h) ** 2 + (z - c) ** 2 > radius * radius) continue
        const type = rows[i + 7],
          broad = type >= 5
        const mesh = trees[broad ? 1 : 0]
        if (mesh.count === capacity) continue
        const width = h * (broad ? 1.08 + (type - 6) * 0.11 : 0.96 + (type - 2) * 0.066)
        matrix
          .makeRotationY(a * 1.7 + c * 0.8)
          .scale(scale.set(width, h, width))
          .setPosition(a, b, c)
        mesh.setMatrixAt(mesh.count, matrix)
        mesh.setColorAt(mesh.count++, tint.fromArray(rows, i + 4))
      }
    }
    for (const mesh of trees) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      for (const attrib of [mesh.instanceMatrix, mesh.instanceColor]) {
        attrib.clearUpdateRanges()
        attrib.addUpdateRange(0, mesh.count * attrib.itemSize)
        attrib.needsUpdate = true
      }
    }
  }
}
