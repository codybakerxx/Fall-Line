import * as T from 'three'
import { uniforms as air } from './air.js'
import { ankle, STAND } from './gait.js'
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
    uniforms: air,
    vertexShader: `
      attribute vec3 style;
      varying vec3 tint;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp((7.+style.y*12.)/max(.25,-p.z),1.,10.);
        if(style.z<0.)gl_PointSize=clamp(-style.z/max(.25,-p.z),1.,112.);
        tint=style;
      }`,
    fragmentShader: `
      uniform sampler2D drift;
      uniform vec3 sunColor,skyColor;
      varying vec3 tint;
      void main(){
        vec2 p=gl_PointCoord-.5;
        if(tint.z<0.){
          float r=dot(p,p);
          float speck=texture2D(drift,gl_PointCoord*.027+vec2(tint.y)).r;
          float fade=1.-smoothstep(.008,.23,r*(1.52-speck));
          vec3 dust=vec3(.44,.33,.21)*(.64+.53*speck)*(.42*skyColor+.17*sunColor);
          gl_FragColor=vec4(dust,fade*tint.x);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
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
  const steps = Array.from({ length: 12 }, () => ({ time: -Infinity }))
  const ground = {}, foot = []
  let j, next = 0, plant, last = -Infinity, lastClock
  draw.clear = () => {
    for (const s of steps) s.time = -Infinity
    last = -Infinity
    plant = lastClock = generation = undefined
    mesh.visible = false
  }
  function exposed(x, z, y) {
    if (!world.soil || y < .1 || Math.abs(y - world.height(x, z)) > .14) return 0
    world.soil(x, z, y, ground)
    if (ground.bare < .12 || ground.road || y <= Math.max(world.water?.(x, z) ?? 0, world.wadeLevel?.(x, z) ?? 0) + .01) return 0
    return ground.bare * (.29 + .71 * ground.dry)
  }
  draw.step = (run, time, before) => {
    const board = run.mode === 'board' && !run.b.air && !run.b.rail
    const landing = before !== run.mode && (run.mode === 'walk' || run.mode === 'landed')
    if (!landing && (!board && run.mode !== 'walk' || run.speed < .7)) return
    const cycle = Math.floor(run.cycle * 2)
    if (!landing && (time - last < (board ? .087 : .155) || (!board && cycle === plant))) return
    plant = cycle
    last = time
    if (run.wetDepth > .005) return
    const s = Math.sin(run.yaw), c = Math.cos(run.yaw)
    let side = 0, reach = board ? -.61 : 0
    if (!board && !landing) {
      ankle(foot, run.cycle - cycle * .5, run.pace ?? run.speed)
      reach = -foot[0] * (run.walk ?? 1)
      side = cycle % 2 ? .09 : -.09
    }
    const x = run.x + s * reach + c * side, z = run.z - c * reach + s * side
    const h = world.height(x, z)
    if (Math.abs(run.y - STAND - h) > .36) return
    const strength = exposed(x, z, h) * (landing ? .96 : clamp(run.speed / (board ? 14 : 6), .25, 1))
    if (strength < .04) return
    Object.assign(steps[next], { x, z, h, time, strength, s, c })
    next = (next + 1) % steps.length
  }
  draw.mesh = mesh
  return draw
  function dust(x, h, z, t, strength, seed, sx, sz) {
    for (let i = 0; i < 4 && j < count; i++) {
      const m = motion[(seed * 7 + i) % count], fade = 1 - t / (.36 + m.drift * .57)
      if (fade <= 0) continue
      const dx = m.outward * (.06 + .32 * t) + t * (.22 - sx * .23)
      const dz = m.scatter * (.06 + .39 * t) + t * (.13 + sz * .23)
      pos.setXYZ(j, x + dx, h + .022 + t * (.1 + m.lift * .39) * strength, z + dz)
      style.setXYZ(j++, .29 * fade ** 1.5 * strength, m.tint, -(19 + 135 * t) * (.6 + .93 * strength))
    }
  }
  function draw(tape, time, clock = time) {
    const hits = tape.hits
    if (clock === lastClock && time === previousTime && hits.length === previousCount && generation === tape.generation) return
    lastClock = clock
    previousTime = time
    previousCount = hits.length
    generation = tape.generation
    mesh.visible = false
    j = 0
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i], age = clock - s.time
      if (age >= 0 && age < .94) dust(s.x, s.h, s.z, age, s.strength, i, s.s, s.c)
    }
    const crash = tape.contact !== null && time >= tape.contact && time <= tape.duration + 1
    for (let k = crash ? 3 * Math.floor(hits.floor(time) / 3) : -1; k >= 0 && j < count; k -= 3) {
      hits.read(k, frame)
      const t = time - frame.t
      if (t > 1) break
      const v = frame.speed
      if (v < 4 || frame.y < 0.1) continue
      const h = world.surface(frame.x, frame.z, frame.y)
      if (h <= 0 || Math.abs(frame.y - h) > 0.68) continue
      const dirt = exposed(frame.x, frame.z, h)
      const grass = !dirt && h < 600 ? 1 : 0
      const strength = clamp(v / 40, 0.2, 1)
      if (dirt) dust(frame.x, h, frame.z, t, dirt * strength, k, 0, 0)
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
