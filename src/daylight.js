import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { uniforms as air, frostGLSL, redGLSL, sun } from './air.js'
import { surveyGLSL } from './ground.js'
import { DEEP, SPAN, X0, Z0, clamp, mix, smooth } from './world.js'

// The time of day. The mountain was painted with its light at half past ten: the
// shadows of its ridges and woods are part of the maps, and the sky is a
// photograph. For any other hour the sun is moved, the shadows of the ridges are
// worked out again on the graphics card by walking from every point towards the
// sun, and the photograph is used only for the shapes of its clouds.
const { cos, sin, PI, abs } = Math
const RAD = PI / 180

// It is summer in the far north: the sun goes down over the fjord, ahead of
// whoever flies or rides down that side.
// hour, where the light comes from (degrees round from east by way of south,
// degrees up), then the colours: sun, open sky, light off the ground, sky
// overhead, sky low down, glow round the sun, clouds in the light, clouds in the
// shade. Then how far the eye opens, how little of the photograph's own colour
// is left, and how much of the night is there.
const HOURS = [
  [4.6, -40, 42, [0.34, 0.45, 0.7], [0.075, 0.125, 0.25], [0.03, 0.045, 0.065], [0.0035, 0.008, 0.03], [0.022, 0.04, 0.09], [0.03, 0.045, 0.08], [0.1, 0.13, 0.2], [0.013, 0.02, 0.042], 1.22, 1, 1],
  [5.5, -64, -5, [0, 0, 0], [0.17, 0.22, 0.42], [0.06, 0.06, 0.09], [0.02, 0.045, 0.15], [0.3, 0.25, 0.36], [0.8, 0.36, 0.26], [0.42, 0.24, 0.28], [0.07, 0.08, 0.15], 1.12, 1, 0.3],
  [6.2, -58, 3, [1.7, 0.78, 0.36], [0.33, 0.38, 0.62], [0.13, 0.11, 0.12], [0.06, 0.13, 0.36], [0.66, 0.48, 0.46], [1.7, 0.72, 0.38], [1.3, 0.68, 0.52], [0.24, 0.24, 0.36], 0.96, 1, 0],
  [7.6, -46, 15, [3.0, 2.15, 1.38], [0.5, 0.64, 0.95], [0.26, 0.23, 0.2], [0.1, 0.25, 0.6], [0.72, 0.76, 0.86], [1.15, 0.78, 0.46], [1.3, 1.04, 0.84], [0.42, 0.48, 0.6], 0.72, 0.85, 0],
  [10.5, -29.5, 41.26, [3.05, 2.8, 2.42], [0.62, 0.79, 1.08], [0.33, 0.31, 0.24], [0.12, 0.3, 0.7], [0.7, 0.82, 0.96], [0.4, 0.32, 0.2], [1.5, 1.4, 1.3], [0.55, 0.6, 0.7], 0.66, 0, 0],
  [13.5, 75, 50, [3.1, 2.9, 2.55], [0.62, 0.79, 1.08], [0.33, 0.31, 0.25], [0.12, 0.3, 0.7], [0.72, 0.84, 0.97], [0.4, 0.32, 0.2], [1.5, 1.4, 1.3], [0.55, 0.6, 0.7], 0.64, 0, 0],
  [16.6, 185, 29, [3.1, 2.5, 1.8], [0.55, 0.69, 0.98], [0.29, 0.26, 0.21], [0.11, 0.27, 0.62], [0.76, 0.76, 0.82], [1.0, 0.68, 0.38], [1.45, 1.2, 0.98], [0.48, 0.51, 0.61], 0.68, 0.65, 0],
  [18.4, 281, 11, [3.05, 1.72, 0.82], [0.42, 0.5, 0.8], [0.23, 0.18, 0.15], [0.085, 0.18, 0.44], [0.72, 0.6, 0.56], [1.95, 0.92, 0.36], [1.6, 0.96, 0.6], [0.36, 0.35, 0.47], 0.8, 1, 0],
  [19.4, 289, 2.6, [1.7, 0.66, 0.26], [0.31, 0.33, 0.57], [0.13, 0.1, 0.11], [0.05, 0.095, 0.28], [0.64, 0.38, 0.37], [2.0, 0.66, 0.28], [1.45, 0.58, 0.4], [0.23, 0.2, 0.32], 0.98, 1, 0],
  [20.1, 294, -5, [0, 0, 0], [0.17, 0.21, 0.41], [0.06, 0.055, 0.085], [0.02, 0.04, 0.14], [0.3, 0.22, 0.34], [0.95, 0.32, 0.24], [0.44, 0.2, 0.26], [0.07, 0.075, 0.14], 1.12, 1, 0.35],
  [21.2, -40, 42, [0.34, 0.45, 0.7], [0.075, 0.125, 0.25], [0.03, 0.045, 0.065], [0.0035, 0.008, 0.03], [0.022, 0.04, 0.09], [0.03, 0.045, 0.08], [0.1, 0.13, 0.2], [0.013, 0.02, 0.042], 1.22, 1, 1],
  [28.6, -40, 42, [0.34, 0.45, 0.7], [0.075, 0.125, 0.25], [0.03, 0.045, 0.065], [0.0035, 0.008, 0.03], [0.022, 0.04, 0.09], [0.03, 0.045, 0.08], [0.1, 0.13, 0.2], [0.013, 0.02, 0.042], 1.22, 1, 1],
]
export const times = [
  ['day', 'Day', 10.5],
  ['morning', 'Morning', 7.6],
  ['golden', 'Golden hour', 18.4],
  ['dusk', 'Dusk', 19.95],
  ['night', 'Night', 22.5],
  ['cycle', 'Day into night', null],
]
// What the light is like at an hour. The sun sets and the moon takes over while
// neither of them reaches the ground.
export function lightAt(hour) {
  hour = ((((hour - 4.6) % 24) + 24) % 24) + 4.6
  let i = 0
  while (i < HOURS.length - 2 && hour > HOURS[i + 1][0]) i++
  const a = HOURS[i],
    b = HOURS[i + 1],
    k = clamp((hour - a[0]) / (b[0] - a[0])),
    blend = (n) => (Array.isArray(a[n]) ? a[n].map((v, j) => mix(v, b[n][j], k)) : mix(a[n], b[n], k))
  let turn = blend(1),
    high = blend(2)
  // One light goes down behind the ridge, the other is already up.
  const change = abs(a[1] - b[1]) > 20 && abs(a[2] - b[2]) > 30 && (a[2] < 0 || b[2] < 0)
  let direct = blend(3)
  if (change) {
    const night = a[2] < 0 ? b : a,
      share = a[2] < 0 ? k : 1 - k
    ;[turn, high] = [night[1], night[2]]
    direct = night[3].map((v) => v * smooth(0.35, 1, share))
  }
  high = Math.max(high, 1.2)
  return {
    hour, turn, high, direct,
    dir: [cos(turn * RAD) * cos(high * RAD), sin(high * RAD), sin(turn * RAD) * cos(high * RAD)],
    sky: blend(4), bounce: blend(5), zenith: blend(6), low: blend(7), glow: blend(8), lit: blend(9), shade: blend(10),
    eye: blend(11), late: blend(12), night: blend(13),
  }
}

const vertexShader = 'void main(){gl_Position=vec4(position.xy,0.,1.);}'
const walk = (steps, near) => `
  ${surveyGLSL}${redGLSL}${frostGLSL}
  uniform sampler2D was;uniform vec3 to;uniform vec2 size;
  void main(){
    vec2 st=gl_FragCoord.xy/size,p=${near ? `vec2(${X0}.,${Z0}.)+st*vec2(${SPAN}.,${DEEP}.)` : `vec2(${X0}.,${Z0}.)+(st-.4)*${5 * SPAN}.`};
    vec4 o=texture(was,st);
    float flat_=length(to.xz),rise=to.y/flat_,h=groundAt(p,false)+${near ? '1.6' : '9.'},open=1.,t=${near ? '8.' : '40.'};vec2 way=to.xz/flat_;
    for(int i=0;i<${steps};i++){
      t*=${near ? '1.142' : '1.16'};vec2 q=p+way*t;float y=h+t*rise;
      if(y>3900.)break;
      open=min(open,.5+(y-groundAt(q,false))/(t*.022+2.4));
      if(open<=0.)break;
    }
    open=smoothstep(0.,1.,open);
    // Woods hold back more of a low sun than of a high one.
    open*=mix(1.,mix(.22,.5,smoothstep(.1,.7,to.y)),smoothstep(.25,.8,o.z));
    gl_FragColor=vec4(open,o.yzw);
  }`

export class Daylight {
  // `lamps(paint)` draws every lamp there is on a map of the mountain, see below.
  constructor(renderer, maps, { low, lamps, changed }) {
    Object.assign(this, { renderer, maps, low, lamps, changed })
    this.kind = 'day'
    this.hour = 10.5
    this.now = lightAt(this.hour)
    this.day = [maps.light, maps.farLight]
    this.quad = new FullScreenQuad()
    this.busy = null
    this.apply(this.now)
  }
  // A picture like the light map with new shadows in it. `rows` at a time.
  room(k) {
    const { image } = this.day[k],
      w = k ? (image?.width ?? 1024) / 2 : this.low ? 1024 : 2048,
      h = k ? w : this.low ? 1536 : 3072,
      target = new T.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter })
    target.scissorTest = true
    return target
  }
  material(k) {
    return ((this.made ??= [])[k] ??= new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { ...this.maps.survey, was: { value: this.day[k] }, to: { value: new T.Vector3() }, size: { value: new T.Vector2() } },
      vertexShader,
      fragmentShader: walk(k ? 34 : this.low ? 48 : 54, !k),
    }))
  }
  draw(k, target, to, from, rows) {
    const m = this.material(k),
      { renderer } = this,
      before = renderer.getRenderTarget(),
      auto = renderer.autoClear
    m.uniforms.to.value.copy(to)
    m.uniforms.size.value.set(target.width, target.height)
    target.scissor.set(0, from, target.width, rows)
    // Smaller copies of it are only worth making once it is whole.
    target.texture.generateMipmaps = !this.busy || from + rows >= target.height
    this.quad.material = m
    renderer.autoClear = false
    renderer.setRenderTarget(target)
    this.quad.render(renderer)
    renderer.setRenderTarget(before)
    renderer.autoClear = auto
  }
  // Everything at once: when somebody has picked an hour.
  shadows(to) {
    this.busy = null
    // A fixed hour can overwrite even a partially drawn first pair.
    if (!this.front) {
      this.front = this.back ?? [this.room(0), this.room(1)]
      this.back = null
    }
    this.front.forEach((t, k) => this.draw(k, t, to, 0, t.height))
    this.cast = to.clone()
    air.lightMap.value = this.front[0].texture
    air.farLight.value = this.front[1].texture
  }
  // Or a strip in every frame, into a second pair, while the sun moves.
  creep(to) {
    if (!this.busy) {
      if (this.cast && this.cast.angleTo(to) < 0.011) return
      // Prime each new pair with mipmaps enabled before drawing strips.
      // The first swap has no old front to reuse, since we began on the painted day.
      if (!this.back) {
        this.back = [this.room(0), this.room(1)]
        this.back.forEach((t, k) => this.draw(k, t, to, 0, 1))
      }
      this.busy = { k: 0, row: 0, to: to.clone() }
    }
    const b = this.busy,
      t = this.back[b.k],
      rows = Math.ceil(t.height / (b.k ? 8 : 40))
    this.draw(b.k, t, b.to, b.row, rows)
    b.row += rows
    if (b.row < t.height) return
    b.row = 0
    if (++b.k < 2) return
    ;[this.front, this.back] = [this.back, this.front]
    this.cast = b.to
    this.busy = null
    air.lightMap.value = this.front[0].texture
    air.farLight.value = this.front[1].texture
  }
  // Pools of light under every lamp: red is warm, green is cold.
  kindle() {
    if (this.lit) return
    this.lit = true
    const w = this.low ? 512 : 1024,
      c = document.createElement('canvas')
    c.width = w
    c.height = (w * DEEP) / SPAN
    const g = c.getContext('2d'),
      k = w / SPAN
    g.fillStyle = '#000'
    g.fillRect(0, 0, c.width, c.height)
    g.globalCompositeOperation = 'lighter'
    this.lamps((x, z, reach, warm, power) => {
      const u = (x - X0) * k,
        v = (z - Z0) * k,
        r = Math.max(1.6, reach * k),
        shade = g.createRadialGradient(u, v, 0, u, v, r),
        tint = (a) => (warm ? `rgba(255,0,0,${a})` : `rgba(0,255,0,${a})`)
      for (const [at, a] of [[0, 1], [0.25, 0.62], [0.55, 0.2], [1, 0]]) shade.addColorStop(at, tint(a * power))
      g.fillStyle = shade
      g.fillRect(u - r, v - r, 2 * r, 2 * r)
    })
    const t = new T.CanvasTexture(c)
    t.flipY = false
    t.generateMipmaps = false
    t.minFilter = T.LinearFilter
    air.lampMap.value = t
  }
  apply(o) {
    this.now = o
    sun.set(...o.dir).normalize()
    air.sunColor.value.setRGB(...o.direct)
    air.skyColor.value.setRGB(...o.sky)
    air.bounce.value.setRGB(...o.bounce)
    air.late.value.set(o.late, o.night)
    air.zenith.value.setRGB(...o.zenith)
    air.lowSky.value.setRGB(...o.low)
    air.glow.value.setRGB(...o.glow)
    air.cloudLit.value.setRGB(...o.lit)
    air.cloudDark.value.setRGB(...o.shade)
    if (o.night > 0.02) this.kindle()
    this.changed?.(o)
  }
  // `kind` is one of `times`, or an hour.
  set(kind) {
    if (kind === this.kind && kind !== 'cycle') return
    // A strip from the previous cycle must never overwrite a newly selected
    // hour. This also covers returning to the precomputed daytime pair.
    this.busy = null
    this.kind = kind
    const found = times.find((t) => t[0] === kind)
    if (typeof kind === 'number') this.hour = kind
    else if (found?.[2]) this.hour = found[2]
    else if (kind === 'cycle') this.hour = 10.5
    this.apply(lightAt(this.hour))
    if (this.hour === 10.5) {
      ;[air.lightMap.value, air.farLight.value] = this.day
      this.cast = null
      this.front?.forEach((t) => t.dispose())
      this.front = null
    } else this.shadows(sun)
    this.back?.forEach((t) => t.dispose())
    this.back = null
  }
  // A day and a night in eleven minutes: slowest while there is most to see.
  update(dt) {
    if (this.kind !== 'cycle' || !dt) return
    const h = ((((this.hour - 4.6) % 24) + 24) % 24) + 4.6,
      pace = h < 5.5 ? 1 / 30 : h < 7.6 ? 1 / 24 : h < 16.6 ? 1 / 17 : h < 20.4 ? 1 / 38 : h < 21.2 ? 1 / 26 : 1 / 19
    this.hour += pace * dt
    // Moon, sky, lamps and exposure are identical from nightfall to dawn.
    // Advance the clock and finish outstanding strips without walking the
    // pilot materials and rebuilding the same lighting arrays every frame.
    if (h >= 21.2 && h + pace * dt < 28.6) {
      this.now.hour = h + pace * dt
      if (!this.busy && this.cast?.equals(sun)) return
    } else this.apply(lightAt(this.hour))
    this.creep(sun)
  }
}
// How much direct light a point gets, for what is decided without the graphics
// card. `height` is the ground.
export function sunlit(height, x, y, z) {
  const flat = Math.hypot(sun.x, sun.z) || 1e-6,
    rise = sun.y / flat
  let open = 1
  for (let t = 9; t < 7000 && open > 0; t *= 1.32) open = Math.min(open, 0.5 + (y + t * rise - height(x + (sun.x / flat) * t, z + (sun.z / flat) * t)) / (t * 0.03 + 3))
  return clamp(open)
}
