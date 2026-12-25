import * as T from 'three'
import { clamp, fields, highland, smooth, starts } from './world.js'
import { rings } from './target.js'
import { holes } from './holes.js'

// Checkpoint runs. A gate hangs in a hole in the rock, named by its number in
// docs/routes.md, or in the open: [x, z, metres above ground, heading, radius,
// name, true if it hangs in a tunnel under the ice or 'rock' if in a gap that
// has no number]. The landing target is always the last one.
export const courses = [
  {
    name: 'Ridge line',
    par: 150,
    note: 'Seven holes in the rock and the gap under the horn, then the target',
    start: 0,
    gates: [0, 1, 3, 4, 5, 7, [-117.4, -3321.7, 8.6, 0.3, 4, 'Under the horn', 'rock'], 10],
  },
  {
    name: 'The gorge',
    par: 125,
    note: 'Down the stream, under both bridges, out over the fall',
    start: 0,
    gates: [
      0,
      1,
      [165, -1764, 42, -0.24, 11, 'Stream bend'],
      8,
      9,
      [372, -3697, 50, 0.5, 12, 'The slot'],
      [534, -4024, 122, 0.28, 14, 'Over the fall'],
    ],
  },
  {
    name: 'The Narrows',
    par: 130,
    note: 'Off Red Rim, down the main canyon, through six rocks to the beach',
    start: starts.findIndex((s) => s.name === 'Red Rim'),
    // Which landing field it ends on.
    goal: 1,
    gates: [[3133, 640, 250, 0, 18, 'Under the rim'], 13, 15, 16, 18, 19, 20],
  },
  {
    name: 'Blue Fork',
    par: 125,
    note: 'Past the Needles, through five rocks and down to the beach',
    start: starts.findIndex((s) => s.name === 'The Needles'),
    goal: 1,
    gates: [[4185, -540, 100, 0.4, 18, 'Past the towers'], 34, 36, 37, 38, 39],
  },
  {
    name: 'The blue tunnel',
    par: 140,
    note: 'Through the ice cathedral and under the glacier from end to end',
    start: starts.findIndex((s) => s.name === 'North Icefall'),
    goal: 2,
    gates: [
      86,
      [-3862, -40, 15, 0.09, 10, 'Into the ice', true],
      [-3745, -679, 12, -0.13, 9, 'The right fork', true],
      [-3865, -1167, 12, -0.4, 8.5, 'The bend', true],
      [-3950, -1540, 13, 0.08, 9, 'Blue hall', true],
      [-3862, -1850, 12, 0.41, 8.5, 'Right again', true],
      [-3880, -2450, 12, -0.09, 8.5, 'The long tail', true],
      [-3823, -2945, 13, 0.25, 9, 'Daylight', true],
      85,
    ],
  },
  {
    name: 'Icefall',
    par: 130,
    note: 'Down the top of the glacier: horns, ridges, two frozen waves, two cathedrals',
    start: starts.findIndex((s) => s.name === 'North Icefall'),
    goal: 2,
    gates: [[-3940, 800, 92, -0.3, 22, 'Between the horns'], 87, [-4045, -560, 62, 0.05, 18, 'Past the comb'], 90, [-3945, -1640, 72, 0, 20, 'The narrow lane'], 91, 92, 93],
  },
  {
    name: 'Monarch line',
    par: 120,
    note: 'From the top of the Rockies to the meadow: three lakes and five holes in the rock',
    start: starts.findIndex((s) => s.name === 'Monarch Peak'),
    goal: 3,
    gates: [[-60, 2800, 210, 2.75, 22, 'Sapphire Lake'], 125, 126, [-60, 4330, 132, 3.1, 20, 'Spruce Lake'], 127, 128, 129, [70, 6450, 108, 3.1, 18, 'Over the aspens'], [-20, 6860, 146, 2.6, 18, 'Mirror Lake']],
  },
  {
    name: 'Knife Edge',
    par: 115,
    note: 'Off the east ridge, under the rainbow and high along the east side',
    start: starts.findIndex((s) => s.name === 'Knife Edge'),
    goal: 3,
    gates: [[790, 3640, 200, 4.2, 20, 'Columbine Basin'], 134, [290, 4270, 226, 3.45, 20, 'The hanging valley'], [215, 4880, 150, 3.05, 20, 'Over the gorge'], [235, 5500, 210, 3.1, 18, 'The aspen side'], [290, 6200, 190, 3.05, 18, 'Below Osprey ledge'], [300, 6800, 278, 3.3, 18, 'Over the lake']],
  },
]
// Where a gate hangs and how wide it may be: as wide as the rock lets it.
export function hang(pick, arches, solid, height, under = height) {
  if (Array.isArray(pick)) {
    const [x, z, up, yaw, r, name, inside] = pick
    return { x, y: (inside === true ? under : height)(x, z) + up, z, nx: Math.sin(yaw), nz: -Math.cos(yaw), r, name, rock: inside === 'rock' }
  }
  const o = arches[pick],
    [, across, up] = holes[o.shape.name],
    side = across * o.flip * o.scale
  const g = {
    x: o.x + Math.cos(o.yaw) * side,
    y: o.y + up * o.scale,
    z: o.z - Math.sin(o.yaw) * side,
    // Downhill through the hole: north, or south on the Fourteeners.
    nx: Math.sin(o.yaw),
    nz: Math.cos(o.yaw),
    name: o.label,
    rock: true,
  }
  if (g.nz > 0 !== highland(o.x, o.z) > 0.5) [g.nx, g.nz] = [-g.nx, -g.nz]
  const free = (dx, dy) => {
    for (let d = 1; d < 30; d += 0.5) {
      const x = g.x - g.nz * dx * d,
        y = g.y + dy * d,
        z = g.z + g.nx * dx * d
      if (solid(x, y, z) || y < height(x, z) + 0.6) return d
    }
    return 30
  }
  // Settle in the middle of the opening before measuring it.
  for (let i = 0; i < 3; i++) {
    const shift = (free(1, 0) - free(-1, 0)) / 2,
      rise = (free(0, 1) - free(0, -1)) / 2
    g.x += -g.nz * shift
    g.z += g.nx * shift
    g.y += clamp(rise, -6, 6)
  }
  const room = () => {
    let r = 30
    for (let a = 0; a < 6.28; a += 0.39) r = Math.min(r, free(Math.cos(a), Math.sin(a)))
    return r
  }
  // Then feel round for where it is roomiest. A hole with a sloping floor is widest off its middle.
  let r = room()
  for (let step = 2; step > 0.4; )
    if (
      ![[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].some(([u, v]) => {
        const { x, y, z } = g
        g.x += -g.nz * u * step
        g.z += g.nx * u * step
        g.y += v * step
        const n = room()
        if (n > r + 0.2) return (r = n)
        Object.assign(g, { x, y, z })
      })
    )
      step /= 2
  g.r = clamp(r - 0.4, 4, 15)
  return g
}

// Seconds added in a time trial.
export const LATE = { ring: 5, target: 10 }
// Keeps count. Knows nothing about drawing.
export class Course {
  // `timed`: a race. Points do not matter then, the clock does.
  constructor(def, gates, timed = false) {
    this.def = def
    this.gates = gates
    this.timed = timed
    this.reset()
  }
  reset() {
    this.i = 0
    this.time = 0
    this.marks = this.gates.map(() => null)
    this.points = 0
    this.last = null
  }
  get next() {
    return this.gates[this.i] ?? null
  }
  get made() {
    return this.marks.filter((m) => m?.hit).length
  }
  // Through a gate: a hundred, and up to fifty more for the very middle.
  pass(g, from, to) {
    const a = (from[0] - g.x) * g.nx + (from[2] - g.z) * g.nz,
      b = (to.x - g.x) * g.nx + (to.z - g.z) * g.nz
    if (a > 0 || b <= 0) return null
    const t = a / (a - b),
      x = from[0] + (to.x - from[0]) * t - g.x,
      y = from[1] + (to.y - from[1]) * t - g.y,
      z = from[2] + (to.z - from[2]) * t - g.z
    const off = Math.hypot(x, y, z)
    // Inside the hole counts, however lopsided it is. The rock sees to the rest.
    return off < g.r * (g.rock ? 1.7 : 1.1) + 1 ? off : null
  }
  step(dt, from, to) {
    this.time += dt
    // Later gates count too. The ones before them are gone then.
    for (let k = this.i; k < this.gates.length; k++) {
      const off = this.pass(this.gates[k], from, to)
      if (off === null) continue
      while (this.i < k) this.marks[this.i++] = { hit: false, points: 0 }
      const points = 100 + 5 * Math.round(10 * (1 - smooth(0.1, 1, off / this.gates[k].r)))
      this.marks[k] = { hit: true, points, time: this.time }
      this.points += points
      this.i++
      return (this.last = this.marks[k])
    }
    // Well past it and lower than it: there is no way back up.
    const g = this.next
    if (!g) return null
    const past = (to.x - g.x) * g.nx + (to.z - g.z) * g.nz
    if (past > 45 && to.y < g.y - 12) {
      this.marks[this.i++] = { hit: false, points: 0 }
      return (this.last = this.marks[this.i - 1])
    }
    return null
  }
  get clean() {
    return this.marks.every((m) => m?.hit)
  }
  total(landing) {
    return this.points + (landing?.points ?? 0) + (this.clean ? 200 : 0)
  }
  // Seconds, with what is added for every ring he left out and for missing the
  // target. Nothing if he never came down in one piece.
  clocked(landing) {
    if (!landing) return null
    const missed = this.gates.length - this.made
    return { time: this.time + missed * LATE.ring + (landing.points ? 0 : LATE.target), missed, off: !landing.points, flown: this.time }
  }
  // What the marker points at.
  goal() {
    const field = fields[this.def.goal ?? 0]
    return this.next ?? { x: field.x, y: field.level + 6, z: field.z, r: rings.at(-1)[0], name: 'Landing target', land: true }
  }
}

// A ring of light in the hole, a curtain inside it and a beam above, so the
// next one can be found from a kilometre away.
export function gateLights(scene) {
  const flat = new T.PlaneGeometry(2, 2),
    uniforms = { time: { value: 0 } }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: `
      attribute vec4 at;attribute vec4 how;varying vec2 q;varying vec4 h;varying float far;
      void main(){
        q=position.xy;h=how;
        vec3 side=vec3(cos(how.x),0.,sin(how.x)),p=at.xyz+(side*q.x+vec3(0.,q.y,0.))*at.w*1.5;
        far=distance(p,cameraPosition);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform float time;varying vec2 q;varying vec4 h;varying float far;
      void main(){
        // h: heading, brightness, how long since it was flown through, hue.
        float r=length(q)*1.5,a=atan(q.y,q.x),e=max(.012,far*.0011);
        float burst=h.z,ring=1.+burst*1.1;
        float line=exp(-pow(abs(r-ring)/(.022+e+burst*.05),1.4)),glow=exp(-abs(r-ring)*(7.+4.*burst));
        float dash=.62+.38*smoothstep(-.2,.3,sin(a*6.-time*2.6));
        float veil=smoothstep(.2,1.,r)*step(r,1.)*(.10+.07*sin(r*18.-time*5.));
        vec3 tint=mix(vec3(1.,.47,.10),vec3(.42,.76,1.),h.w);
        float light=(line*1.5*dash+glow*.5+veil*(1.-burst))*h.y*(1.-burst)*(1.+.18*sin(time*4.4));
        vec3 c=mix(tint,vec3(1.,.93,.8),clamp(line*dash,0.,1.)*.75);
        // Nothing left of the glow where the square it is drawn on ends.
        light*=smoothstep(1.,.72,max(abs(q.x),abs(q.y)));
        gl_FragColor=vec4(c*light*1.5,clamp(light*.62,0.,.9));
        #include <colorspace_fragment>
      }`,
  })
  const beamMaterial = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec4 at;attribute vec4 how;varying vec2 q;varying float bright;
      void main(){
        q=vec2(position.x,position.y*.5+.5);vec3 to=cameraPosition-at.xyz;float d=length(to.xz);
        vec3 side=normalize(vec3(to.z,0.,-to.x));
        // At least a few pixels wide, however far off.
        float w=max(at.w*.16,d*.007);
        bright=how.y*(1.-how.z)*(1.-how.w)*smoothstep(60.,220.,d);
        gl_Position=projectionMatrix*viewMatrix*vec4(at.xyz+side*q.x*w+vec3(0.,at.w*1.05+q.y*260.,0.),1.);
      }`,
    fragmentShader: `
      uniform float time;varying vec2 q;varying float bright;
      void main(){float s=exp(-q.x*q.x*7.)*pow(1.-q.y,1.6)*(.8+.2*sin(q.y*40.-time*5.));
        gl_FragColor=vec4(vec3(1.,.55,.18)*s*bright*.75,1.);
        #include <colorspace_fragment>
      }`,
  })
  const most = 12,
    at = new T.InstancedBufferAttribute(new Float32Array(most * 4), 4),
    how = new T.InstancedBufferAttribute(new Float32Array(most * 4), 4)
  const meshes = [material, beamMaterial].map((m) => {
    const g = new T.InstancedBufferGeometry()
    g.setAttribute('position', flat.attributes.position)
    g.setAttribute('uv', flat.attributes.uv)
    g.setIndex(flat.index)
    g.setAttribute('at', at)
    g.setAttribute('how', how)
    const mesh = new T.Mesh(g, m)
    mesh.frustumCulled = false
    mesh.renderOrder = 7
    mesh.visible = false
    scene.add(mesh)
    return mesh
  })
  return (course, time) => {
    for (const m of meshes) m.visible = !!course
    if (!course) return
    uniforms.time.value = time
    course.gates.forEach((g, k) => {
      const mark = course.marks[k],
        burst = mark?.hit ? clamp((course.time - mark.time) / 0.7) : mark ? 1 : 0
      at.setXYZW(k, g.x, g.y, g.z, g.r)
      // Bright for the next one, blue and quiet for the one after.
      const near = k === course.i || burst > 0 ? 1 : k === course.i + 1 ? 0.55 : 0.28
      how.setXYZW(k, Math.atan2(g.nx, -g.nz), burst === 1 ? 0 : near, burst, near === 1 ? 0 : 1)
    })
    at.needsUpdate = how.needsUpdate = true
    for (const m of meshes) m.geometry.instanceCount = course.gates.length
  }
}
