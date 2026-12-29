import * as T from 'three'
import { clamp, rng } from './world.js'

// Small grass clippings and stone chips dislodged by a glancing contact.
// Compute positions from event time, so backward scrubbing is deterministic.
export function createDebris(scene, world) {
  const count = world.low ? 100 : 180
  const random = rng(544)
  const motion = Array.from({ length: count }, () => ({
    outward: random() * 2 - 1,
    scatter: random() * 2 - 1,
    lift: random(),
    tint: random(),
    drift: random(),
  }))
  const pos = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const style = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', pos)
  geo.setAttribute('style', style)
  const shader = new T.ShaderMaterial({
    vertexShader: `
      attribute vec3 style;
      varying vec3 tint;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp((7.+style.y*12.)/max(.25,-p.z),1.,10.);
        tint=style;
      }`,
    fragmentShader: `
      varying vec3 tint;
      void main(){
        vec2 p=gl_PointCoord-.5;
        if (dot(p,p)>.18)discard;
        vec3 color=mix(vec3(.41,.36,.29),vec3(.4,.49,.21),tint.z);
        gl_FragColor=vec4(color*(.64+.8*tint.y),tint.x);
      }`,
    transparent: true,
    depthWrite: false,
  })
  const mesh = new T.Points(geo, shader)
  mesh.visible = false
  mesh.frustumCulled = false
  scene.add(mesh)
  const frame = {}, prev = {}
  let previousTime, previousCount, generation
  draw.mesh = mesh
  return draw
  function draw(tape, time) {
    const hits = tape.hits
    if (time === previousTime && hits.length === previousCount && generation === tape.generation) return
    previousTime = time
    previousCount = hits.length
    generation = tape.generation
    mesh.visible = false
    if (tape.contact === null || time < tape.contact || time > tape.duration + 1) return
    let j = 0
    for (let k = 3 * Math.floor(hits.floor(time) / 3); k >= 0 && j < count; k -= 3) {
      hits.read(k, frame)
      const t = time - frame.t
      if (t > 1) break
      const v = frame.speed
      if (v < 4 || frame.y < 0.1) continue
      const h = world.surface(frame.x, frame.z, frame.y)
      if (h <= 0 || Math.abs(frame.y - h) > 0.68) continue
      const grass = h < 600 ? 1 : 0
      const strength = clamp(v / 40, 0.2, 1)
      hits.read(Math.max(0, k - 1), prev)
      const dx = (frame.x - prev.x) * 60,
        dz = (frame.z - prev.z) * 60
      for (let i = 0; i < Math.ceil(strength * 13) && j < count; i++) {
        const m = motion[(k * 7 + i) % count],
          fade = 1 - t / (0.48 + m.drift * 0.45)
        if (fade <= 0) continue
        const x = frame.x + m.outward * (0.24 + strength * t * 2.9) + t * dx * m.drift * 0.23
        const z = frame.z + m.scatter * (0.24 + strength * t * 2.9) + t * dz * m.drift * 0.23
        const y = h + 0.045 + t * ((1.1 + 3.35 * m.lift) * strength - 4.9 * t)
        if (y < world.surface(x, z, frame.y)) continue
        pos.setXYZ(j, x, y, z)
        style.setXYZ(j, fade * 0.93, m.tint, grass)
        j++
      }
    }
    if (!j) return
    geo.setDrawRange(0, j)
    for (const a of [pos, style]) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, 3 * j)
      a.needsUpdate = true
    }
    mesh.visible = true
  }
}
