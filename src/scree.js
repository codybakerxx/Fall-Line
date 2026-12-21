// Thin talus scatters sit inside the terrain contact tolerance. Large obstacle
// geometry stays in the world and landmark collision systems.
import * as T from 'three'
import { rng } from './world.js'

export const pathCentre = (site, z) => site.x + Math.sin(z * 0.39) * 0.31 + Math.sin(z * 0.13) * 0.71

export function chipGeometry(level) {
  const geometry = new T.IcosahedronGeometry(1, [0, 1, 1, 2][level])
  const colors = []
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    // Sawn planes, a sheared cap and an irregular fracture at the lip.
    const a = Math.min(x, 0.84 - 0.28 * z + 0.09 * y)
    const b = Math.min(y, 0.68 - 0.17 * z + 0.27 * x)
    const c = Math.max(z, -0.8 - 0.31 * y)
    const seam = Math.sin(17 * a + 9 * b + 12 * c)
    const r = 0.96 + 0.07 * seam + 0.06 * Math.sin(5 * x + 7 * z - 3 * y)
    p.setXYZ(i, a * r, b * r, c * r)
    const tint = (0.67 + 0.31 * b) * (0.93 + 0.16 * seam)
    colors.push(tint, tint * 0.985, tint * 0.956)
  }
  geometry.computeVertexNormals()
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return geometry
}

export function addScree(scene, { height, shade, noise, starts }, level) {
  const reach = [13, 20, 26, 34][level]
  const span = 8,
    n = Math.ceil(reach / span),
    density = [3, 5, 9, 12][level]
  // The maximum of three fragments per seed is independent of camera speed.
  const capacity = (n * 2 + 1) ** 2 * density * 3
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      transformed *= 1.-smoothstep(${reach * 0.63},${reach}.,distance(cameraPosition,instanceMatrix[3].xyz));
    `,
    )
  }
  const mesh = new T.InstancedMesh(chipGeometry(level), mat, capacity)
  mesh.name = 'Granite scree • near slope'
  mesh.userData.flora = 'granite'
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.setColorAt(0, new T.Color())
  mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  mesh.count = 0
  mesh.visible = mesh.frustumCulled = false
  scene.add(mesh)
  const matrix = new T.Matrix4(),
    tint = new T.Color(),
    normal = new T.Vector3()
  const across = new T.Vector3(),
    along = new T.Vector3(),
    scale = new T.Vector3()
  const palette = [0x928c83, 0x827e72, 0x898788, 0xb3ab9e, 0x807b6e, 0x696664]
  function square(i, j) {
    const random = rng(Math.imul(i, 93771721) ^ Math.imul(j, 49180837) ^ 71047)
    for (let k = 0; k < density; k++) {
      const u = (i + random()) * span,
        v = (j + random()) * span
      const h = height(u, v)
      if (h < 0.12 || h > 1480) continue
      const site = starts[u < -675 ? 1 : u > 675 ? 2 : 0]
      if (Math.hypot(site.x - u, site.lz - v) < 85 || (Math.abs(u) < 260 && v < -2100 && v > -2480))
        continue
      const ledge = v >= site.edge && v < site.edge + 26 && Math.abs(site.x - u) < 20
      const dx = height(u + 0.5, v) - height(u - 0.5, v),
        dz = height(u, v + 0.5) - height(u, v - 0.5)
      const slope = Math.hypot(dx, dz)
      if (slope > 2.8 || (!ledge && slope < 0.3 && h < 800)) continue
      const scatter = noise(u * 0.15, v * 0.15)
      if (!ledge && scatter < 0.35) continue
      const radius = (0.07 + 0.28 * random() ** 2) * (0.4 + scatter)
      const fragments = 1 + Math.floor(random() * 3)
      const angle = random() * Math.PI * 2
      normal.set(-dx, 1, -dz).normalize()
      for (let l = 0; l < fragments; l++) {
        const x = u + (l ? random() - 0.5 : 0),
          z = v + (l ? random() - 0.5 : 0)
        if (z >= site.edge && z < site.edge + 26 && Math.abs(x - pathCentre(site, z)) < 1.48) continue
        const y = height(x, z)
        if (Math.abs(y - h) > 1.2) continue
        const a = angle + random(),
          r = radius / (l + 1)
        across.set(Math.cos(a), 0, Math.sin(a)).cross(normal).normalize()
        along.crossVectors(across, normal)
        scale.set(r, Math.min(0.13, r * (0.48 + random() * 0.36)), r * (0.56 + random() * 0.28))
        matrix.makeBasis(across, normal, along).scale(scale).setPosition(x, y, z)
        tint
          .setHex(palette[Math.floor(random() * palette.length)])
          .multiplyScalar(0.61 + 0.47 * shade(x, z))
        mesh.setMatrixAt(mesh.count, matrix)
        mesh.setColorAt(mesh.count++, tint)
      }
    }
  }
  let prevX, prevZ
  return (x, y, z) => {
    if (y - height(x, z) > reach * 3) {
      mesh.visible = false
      return
    }
    const cx = Math.floor(x / span),
      cz = Math.floor(z / span)
    if (cx !== prevX || cz !== prevZ) {
      prevX = cx
      prevZ = cz
      mesh.count = 0
      for (let i = cx - n; i <= cx + n; i++)
        for (let j = cz - n; j <= cz + n; j++) {
          // Reject tiles that cannot enter the visible disc from this cell.
          const dx = Math.max(0, Math.abs(cx - i) - 1) * span
          const dz = Math.max(0, Math.abs(cz - j) - 1) * span
          if (dx * dx + dz * dz < (reach + 1) ** 2) square(i, j)
        }
      for (const a of [mesh.instanceMatrix, mesh.instanceColor]) {
        a.clearUpdateRanges()
        if (mesh.count) a.addUpdateRange(0, mesh.count * a.itemSize)
        a.needsUpdate = true
      }
    }
    mesh.visible = mesh.count > 0
  }
}
