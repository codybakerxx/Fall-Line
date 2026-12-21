import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { rng } from './world.js'

export async function skyAndStone(tier, scene) {
  const load = new T.TextureLoader()
  const [hdr, rockDiffuse, rockNormal, rockARM, wall, relief, weather] = await Promise.all([
    tier > 0 ? new HDRLoader().loadAsync('./kloppenheim.hdr') : null,
    ...['rock', 'wall'].flatMap((name) =>
      ['diff', 'nor_gl', 'arm'].map((m) =>
        tier > 1 ? load.loadAsync('./' + name + '-' + m + '.webp') : null,
      ),
    ),
  ])
  if (hdr) {
    hdr.mapping = T.EquirectangularReflectionMapping
    scene.environment = hdr
    scene.environmentRotation.y = 2.68
    scene.environmentIntensity = 0.75
  }
  for (const tex of [rockDiffuse, rockNormal, rockARM, wall, relief, weather]) {
    if (!tex) continue
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.anisotropy = tier === 3 ? 8 : 4
  }
  return {
    cliffColor: { value: wall },
    cliffNormal: { value: relief },
    cliffArm: { value: weather },
    rockDiffuse: { value: rockDiffuse },
    rockNormal: { value: rockNormal },
    rockARM: { value: rockARM },
    scanWeight: { value: rockDiffuse ? 1 : 0 },
  }
}

// Generate seamless microstructure in UV space. AO, perceptual roughness and
// metal response share one packed texture and one set of mipmaps.
export function swatch(kind, size = 256) {
  const { sin, cos, PI, min, max } = Math
  const random = rng(451)
  const height = new Float32Array(size * size)
  const color = new Uint8Array(height.length * 4),
    arm = new Uint8Array(color.length),
    normal = new Uint8Array(color.length)
  const fabric = kind === 'textile',
    shell = kind === 'shell',
    paint = kind === 'enamel'
  const at = (x, y) => height[((x + size) % size) + ((y + size) % size) * size]
  for (let i = 0; i < height.length; i++) {
    const x = i % size,
      y = (i - x) / size,
      u = (x / size) * PI * 2,
      v = (y / size) * PI * 2
    const grit = random() - 0.5
    const group = sin(3 * u + 2 * cos(4 * v)) * cos(7 * v + sin(u * 3))
    const thread = cos(u * 64) * cos(v * 64)
    const scar = Math.pow(max(0, sin(8 * u + v + 2 * cos(2 * v))), 80) * max(0, cos(5 * v + 4 * u))
    const nick = Math.max(0, grit + 0.1) * scar
    const rib = x % (size / 16) < 2 || y % (size / 16) < 2
    const wrinkle = cos(5 * u + 20 * v + 3 * sin(2 * u + v)) * group
    const h = (height[i] = fabric
      ? 0.23 * thread + 0.17 * grit + (rib ? 0.16 : 0) + wrinkle * 0.63
      : shell
        ? 0.025 * grit - 0.06 * nick
        : 0.12 * grit + 0.04 * group - 0.7 * nick + 0.07 * sin(13 * u + 6 * v))
    const shade = min(255, max(50, (shell ? 254 : fabric ? 239 : 242) + 24 * h + 8 * grit))
    const rough = min(
      255,
      (shell ? 240 : 231) + grit * 29 + (fabric ? 21 * thread : 17 * group) - nick * 70,
    )
    const metal = paint ? min(255, 24 + 380 * nick) : shell ? 233 : fabric ? 12 : 1
    color.set([shade, shade, shade, 255], i * 4)
    arm.set([min(255, 247 + min(h, 0) * 63), rough, metal, 255], i * 4)
  }
  for (let i = 0; i < height.length; i++) {
    const x = i % size,
      y = (i - x) / size
    const a = at(x - 1, y) - at(x + 1, y),
      b = at(x, y - 1) - at(x, y + 1),
      scale = 127 / Math.hypot(a, b, 1)
    normal.set([128 + a * scale, 128 + b * scale, 128 + scale, 255], i * 4)
  }
  function tile(data) {
    const t = new T.DataTexture(data, size, size)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.minFilter = T.LinearMipmapLinearFilter
    t.magFilter = T.LinearFilter
    t.generateMipmaps = t.needsUpdate = true
    if (data === color) t.colorSpace = T.SRGBColorSpace
    return t
  }
  return { map: tile(color), normalMap: tile(normal), arm: tile(arm) }
}
export function uvFor(g, freq) {
  if (g.attributes.uv) return
  const p = g.attributes.position,
    n = g.attributes.normal
  const uv = new Float32Array(p.count * 2)
  // The rigid batches use separate vertices across hard edges.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const ax = Math.abs(n?.getX(i) || 0),
      ay = Math.abs(n?.getY(i) || 0),
      az = Math.abs(n?.getZ(i) || 0)
    uv[i * 2] = (ax > az && ax > ay ? z : x) * freq
    uv[i * 2 + 1] = (ay >= ax && ay > az ? -z : y) * freq
  }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
}
export function dress(scene, tier, stone) {
  if (tier < 2) return
  const cache = new Map(),
    samples = new Map()
  function coat(m, mesh) {
    if (!m.isMeshStandardMaterial && !m.isMeshLambertMaterial) return m
    const name = m.name + ' ' + mesh.name
    const type =
      mesh.userData.flora === 'granite'
        ? 'granite'
        : /Visor|Shell/.test(name)
          ? 'shell'
          : /nylon|ripstop|cloth|sleeve/i.test(name)
            ? 'textile'
            : /train|fjord local|rail|steel|boat/i.test(name)
              ? 'enamel'
              : 'weathered'
    uvFor(mesh.geometry, type === 'textile' ? 4 : type === 'granite' ? 1 / 3 : 0.6)
    const key = m.uuid + type
    if (cache.has(key)) return cache.get(key)
    const mat = new T.MeshPhysicalMaterial()
    if (m.isMeshStandardMaterial) T.MeshStandardMaterial.prototype.copy.call(mat, m)
    else {
      for (const k of [
        'side',
        'name',
        'color',
        'vertexColors',
        'map',
        'opacity',
        'transparent',
        'alphaTest',
        'depthWrite',
        'fog',
        'flatShading',
        'normalMap',
      ])
        if (m[k] !== undefined) mat[k] = m[k]
    }
    mat.defines.PHYSICAL = ''
    mat.onBeforeCompile = m.onBeforeCompile
    mat.customProgramCacheKey = m.customProgramCacheKey
    if (!samples.has(type)) {
      if (type === 'granite' && stone.rockDiffuse.value) {
        const map = stone.rockDiffuse.value.clone()
        map.colorSpace = T.SRGBColorSpace
        samples.set(type, { map, normalMap: stone.rockNormal.value, arm: stone.rockARM.value })
      } else samples.set(type, swatch(type, type === 'textile' ? 512 : 256))
    }
    const { map, normalMap, arm } = samples.get(type)
    mat.map = mat.map || map
    mat.normalMap = mat.normalMap || normalMap
    mat.roughnessMap = mat.metalnessMap = mat.aoMap = arm
    mat.aoMapIntensity = 0.83
    if (type === 'shell') {
      mat.clearcoat = 0.45
      mat.clearcoatRoughness = 0.17
    } else if (type === 'enamel') {
      mat.metalness = 0.54
      mat.roughness = 0.58
    } else if (type === 'granite') {
      mat.color.multiplyScalar(3.5)
    } else if (type === 'textile') {
      mat.sheen = 0.18
      mat.sheenRoughness = 0.73
      mat.sheenColor.set(0x5276a0)
      if (m.name === 'Ram-air ripstop') {
        mat.roughness = 0.67
        mat.color.setRGB(0.75, 0.76, 0.92)
      }
    }
    mat.normalScale.setScalar(type === 'granite' ? 0.72 : type === 'shell' ? 0.12 : 0.43)
    cache.set(key, mat)
    return mat
  }
  scene.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes.position) return
    o.material = Array.isArray(o.material) ? o.material.map((m) => coat(m, o)) : coat(o.material, o)
  })
}
