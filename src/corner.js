import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { DEEP, SPAN, X0, Z0, clamp } from './world.js'
import { surveyGLSL, slopeGLSL } from './ground.js'
import { redGLSL, frostGLSL, uniforms as air } from './air.js'
const { sin, cos, hypot, max, min, PI } = Math
const num = v => v.toFixed(4)
// The colour of the point p, `res` metres to the pixel.
export const chartGLSL = `${surveyGLSL}${redGLSL}${frostGLSL}${slopeGLSL}
  uniform sampler2D ground,farGround,cover;uniform float paper;uniform vec3 lamp;
  float line(float h,float every,float wide){float v=h/every,w=fwidth(v);return (1.-smoothstep(wide*.5*w,(wide*.5+1.)*w,abs(fract(v-.5)-.5)))*(1.-smoothstep(.22,.5,w));}
  vec3 chart(vec2 p,float res,vec2 frag){
    vec2 st=(p-vec2(${num(X0)},${num(Z0)}))/vec2(${num(SPAN)},${num(DEEP)}),sf=(p-vec2(${num(X0)},${num(Z0)}))/${num(5 * SPAN)}+.4;bool here=surveyed(p);
    // The lie of the land without its hummocks, or the lines would tremble.
    float h=groundAt(p,false);
    vec2 s=here?nearSlope(st):farSlope(sf);
    if(res<3.){float e=max(res,2.);s=mix(vec2(groundAt(p+vec2(e,0.),true)-groundAt(p-vec2(e,0.),true),groundAt(p+vec2(0.,e),true)-groundAt(p-vec2(0.,e),true))/(2.*e),s,.35);}
    vec3 c=here?texture2D(ground,st).rgb:texture2D(farGround,sf).rgb;
    float wood=here?texture2D(cover,st).b:0.;
    // Towards the light, brighter. From far off the relief is drawn
    // taller than it is, or a mountain would look like a lawn.
    float steep=length(s);s*=mix(1.,2.4,smoothstep(1.5,16.,res));
    vec3 n=normalize(vec3(-s.x,1.,-s.y));
    float sun=dot(n,lamp);
    float l=dot(c,vec3(.3,.6,.1)),red=redland(p),white=frostland(p),high=highland(p),big=1.;
    if(res>2.){
      // The big shapes, from further apart, so that ridges read as ridges.
      float e=clamp(res*13.,40.,260.);vec2 b=vec2(groundAt(p+vec2(e,0.),false)-groundAt(p-vec2(e,0.),false),groundAt(p+vec2(0.,e),false)-groundAt(p-vec2(0.,e),false))/(2.*e)*2.;
      big=dot(normalize(vec3(-b.x,1.,-b.y)),lamp);
      big=mix(1.,.34+1.25*smoothstep(-.35,1.,big),smoothstep(2.,8.,res));
    }
    vec2 rim=abs(p-vec2(${num(X0 + SPAN / 2)},${num(Z0 + DEEP / 2)}))-vec2(${num(SPAN / 2)},${num(DEEP / 2)});float out_=max(rim.x,rim.y);
    float every=res>7.?100.:res>1.6?50.:res>.55?20.:10.,wet=1.-smoothstep(.3,.9,h);
    vec3 a=vec3(0.),b=vec3(0.);
    if(paper<.999){
      a=mix(vec3(l),c,mix(1.35,1.15,red))*mix(mix(1.9,1.35,red),1.02,white);
      a=mix(a,vec3(.13,.26,.10)*(.8+1.4*l),wood*mix(.55,.42,white));
      a=mix(a,mix(vec3(.52,.49,.45),vec3(.50,.20,.10),red),smoothstep(.75,1.9,steep)*mix(.6,.35,white));
      a=mix(a,vec3(.80,.82,.84),smoothstep(1300.,3000.,h)*.32*(1.-red)*(1.-white));
      // Snow is white here too.
      a=mix(a,vec3(max(l,.66))*vec3(.96,1.,1.05)*1.15,white*(1.-.75*smoothstep(.12,.6,wood))*(1.-smoothstep(.75,1.7,steep))*.8);
      a*=.16+1.10*smoothstep(-.30,1.,sun)+.24*smoothstep(.72,1.,sun);a*=big;
      if(h>.6)a=mix(a,vec3(.16,.10,.05),max(line(h,every,1.1)*.42,line(h,every*5.,1.9)*.62)*(1.-.55*smoothstep(4.,14.,res)));
      else{float deep=clamp(-h/60.,0.,1.);a=mix(vec3(.20,.42,.50),vec3(.05,.17,.27),sqrt(deep));a+=.10*line(h,10.,1.)+.35*(1.-smoothstep(0.,3.,abs(h-.3)/max(fwidth(h),1e-3)));}
      // Outside the part that can be walked it fades to paper.
      a=mix(a,vec3(dot(a,vec3(.33)))*vec3(.62,.66,.72),smoothstep(-20.,60.,out_)*.75);
      a=pow(clamp(a,0.,1.),vec3(1./2.2));
    }
    if(paper>.001){
      // Inks of a printed sheet: snow, meadow, sand, bare rock, woods, water.
      b=mix(mix(vec3(.85,.915,.865),vec3(.945,.845,.745),red),vec3(.945,.962,.975),white);
      b=mix(b,vec3(.915,.91,.895),high*smoothstep(2150.,2500.,h));
      b=mix(b,vec3(.95,.965,.98),smoothstep(.55,.8,l)*(1.-red));
      b=mix(b,mix(vec3(.70,.815,.665),vec3(.52,.72,.68),white),smoothstep(.12,.6,wood)*.92);
      b=mix(b,mix(vec3(.765,.765,.77),vec3(.80,.62,.52),red),smoothstep(.85,1.7,steep)*.75);
      // Level ground keeps its ink. What turns away from the lamp goes blue and dark.
      float turned=(sun-lamp.y)*1.25;b*=turned<0.?mix(vec3(1.),vec3(.49,.57,.69),min(-turned,1.)):vec3(1.+.10*turned);b*=mix(1.,big,.29);b=mix(b,min(b,vec3(.895,.935,.968)),.83);
      vec3 brown=mix(mix(vec3(.62,.47,.33),vec3(.63,.34,.22),red),vec3(.42,.55,.66),white);
      if(h>.6)b=mix(b,brown,max(line(h,every,.45)*.22,line(h,every*5.,1.2)*.46)*(1.-.5*smoothstep(6.,16.,res)));
      else b=mix(mix(vec3(.66,.83,.92),vec3(.49,.71,.85),clamp(-h/90.,0.,1.)),vec3(.30,.52,.68),.35*line(h,20.,1.)+.8*(1.-smoothstep(0.,2.,abs(h-.3)/max(fwidth(h),1e-3))));
      b=mix(b,vec3(.90,.905,.91),smoothstep(-20.,60.,out_)*.72);
    }
    c=mix(a,b,paper);
    return mix(c,mix(vec3(1.),vec3(.45,.5,.56),paper),.7*(1.-smoothstep(.8,1.8,abs(out_)/res))*step(.5,fract((frag.x+frag.y)/14.)));
  }`
export const survey = (maps, ground) => ({
  ...maps.survey,
  drift: air.drift,
  ground: { value: maps.ground },
  farGround: { value: maps.farGround },
  cover: { value: maps.cover },
  slopes: ground.slopes,
  farSlopes: ground.farSlopes,
  separateSlopes: ground.separateSlopes,
  slopeScale: ground.slopeScale,
  paper: { value: 0 },
  // Always over his left shoulder, or valleys would look like ridges.
  lamp: { value: new T.Vector3(-0.66, 0.72, -0.66).normalize() },
})



// The small one in the corner. The graphics card draws a sheet of paper some way
// round him, now and then, and the rest is a few lines on a canvas.
export class CornerMap {
  static initialSize(saved) {
    // Old builds wrote '1' even if the player never touched the map.
    // Only an explicit selection now saves 'full'.
    if (saved === '0' || saved === 'hidden') return 'hidden'
    return saved === 'full' ? 'full' : 'small'
  }
  constructor(renderer, maps, ground, canvas) {
    this.renderer = renderer
    this.canvas = canvas
    this.g = canvas.getContext('2d')
    this.n = 384
    this.sheet = document.createElement('canvas')
    this.sheet.width = this.sheet.height = this.n
    this.target = new T.WebGLRenderTarget(this.n, this.n, { depthBuffer: false })
    this.uniforms = { ...survey(maps, ground), view: { value: new T.Vector3() } }
    this.uniforms.paper.value = 1
    this.quad = new FullScreenQuad(
      new T.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: this.uniforms,
        vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: `uniform vec3 view;${chartGLSL}void main(){gl_FragColor=vec4(chart(view.xy+(gl_FragCoord.xy-${num(this.n / 2)})*view.z,view.z,gl_FragCoord.xy),1.);}`,
      }),
    )
    this.lines = []
    this.dots = []
    this.at = null
    this.wide = 1500
  }
  // Points as [x, z, ...], or [x, y, z] with `solid`.
  line(way, color, width, dash = null, solid = false) {
    const points = way.map((p) => [p[0], p[solid ? 2 : 1]]),
      xs = points.map((p) => p[0]),
      zs = points.map((p) => p[1])
    this.lines.push({ points, color, width, dash, box: [min(...xs), min(...zs), max(...xs), max(...zs)] })
    return this.lines.at(-1)
  }
  dot(x, z, color, kind = 'house') {
    this.dots.push({ x, z, color, kind })
    return this.dots.at(-1)
  }
  // Only one readback at a time. If the rider moves across the mountain
  // while it is pending, skip the obsolete sheet and print the latest view.
  prepare(x, z, width) {
    this.reset()
    this.wide = width
    if (!this.at || hypot(x - this.at.x, z - this.at.z) > width * .45)
      this.print(x, z, width * 2.1)
  }
  reset() {
    this.queued = this.redraw = null
    if (this.busy) this.busy.stale = true
  }
  async print(x, z, span) {
    if (this.busy) {
      const a = this.busy
      if (!a.stale && hypot(x - a.x, z - a.z) < a.span * .25 && span <= a.span * 1.4) return
      a.stale = true
      this.queued = { x, z, span }
      return
    }
    const { renderer, n } = this
    const current = this.busy = { x, z, span }
    const data = this.pixels ??= new Uint8Array(n * n * 4)
    const before = renderer.getRenderTarget()
    try {
      this.uniforms.view.value.set(x, z, span / n)
      renderer.setRenderTarget(this.target)
      try { this.quad.render(renderer) }
      finally { renderer.setRenderTarget(before) }
      await renderer.readRenderTargetPixelsAsync(this.target, 0, 0, n, n, data)
      if (!current.stale) {
        this.sheet.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.buffer), n, n), 0, 0)
        this.at = current
      }
    } catch {
      // Keep the last usable contours and try again on a later HUD update.
    }
    this.busy = null
    const next = this.queued
    this.queued = null
    if (next) return this.print(next.x, next.z, next.span)
    const view = this.redraw
    this.redraw = null
    if (this.at === current && view) this.draw(...view, true)
  }
  // `wide` is how many metres fit across it.
  draw(x, z, yaw, wide, goal = null, width, height, repaint = false) {
    const { canvas, g } = this,
      ratio = min(3, devicePixelRatio || 1),
      w = width ?? canvas.clientWidth,
      h = height ?? canvas.clientHeight
    if (!w) return
    const requested = wide, previous = this.wide
    if (!repaint) this.wide += (wide - this.wide) * 0.12
    if (Math.abs(this.wide / wide - 1) < 0.01) this.wide = wide
    wide = this.wide
    // Prefetch the flight scale on takeoff. Keep the old contours under
    // every corner until the asynchronous readback finishes.
    const span = max(wide, requested) * 2.1,
      a = this.at,
      coverage = a ? min(a.span - 2 * Math.abs(a.x - x), (a.span - 2 * Math.abs(a.z - z)) * w / h) : 0
    if (!repaint && (!a || coverage < wide * 1.05 || hypot(a.x - x, a.z - z) > wide * 0.42 || a.span > span * 1.5 || a.span < span * 0.72)) this.print(x + sin(yaw) * wide * 0.2, z - cos(yaw) * wide * 0.2, span)
    if (wide > previous && coverage >= previous) this.wide = wide = min(wide, coverage)
    // After a long teleport, keep the lines and marker at the intended scale.
    const paper = coverage >= wide * 0.8
    // Complete the same frame even if the game is still or paused. A
    // repaint never advances zoom, issues another read or reads layout.
    this.redraw = this.busy ? [x, z, yaw, requested, goal, w, h] : null
    if (paper) wide = min(wide, coverage)
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
    }
    const k = w / wide,
      X = (u) => (u - x) * k + w / 2,
      Y = (v) => (v - z) * k + h / 2
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    g.fillStyle = '#dfe6e4'
    g.fillRect(0, 0, w, h)
    if (paper) {
      const s = this.at.span * k
      g.imageSmoothingQuality = 'high'
      g.drawImage(this.sheet, X(this.at.x) - s / 2, Y(this.at.z) - s / 2, s, s)
    }
    if (this.activeTrail) {
      g.fillStyle = '#1a354b33'
      g.fillRect(0, 0, w, h)
    }
    // Retain native paths at the settled zoom. Translation changes with
    // the rider, while line thickness, dashes and dash phase stay fixed.
    g.save()
    g.translate(w / 2 - x * k, h / 2 - z * k)
    g.lineJoin = g.lineCap = 'round'
    for (const l of this.lines) {
      const [x0, z0, x1, z1] = l.box
      if (X(x1) < -4 || X(x0) > w + 4 || Y(z1) < -4 || Y(z0) > h + 4) continue
      if (l.scale !== k) {
        l.scale = k
        l.path = new Path2D()
        let lastX = 0, lastZ = 0
        for (let i = 0; i < l.points.length; i++) {
          const u = l.points[i][0] * k, v = l.points[i][1] * k
          if (i && i < l.points.length - 1 && (u-lastX)**2 + (v-lastZ)**2 < 2.56) continue
          lastX = u
          lastZ = v
          if (i) l.path.lineTo(u, v)
          else l.path.moveTo(u, v)
        }
      }
      if (l === this.activeTrail) continue
      g.setLineDash(l.dash ?? [])
      if (l.width > 1.5) {
        g.strokeStyle = '#ffffffcc'
        g.lineWidth = l.width + 1.6
        g.stroke(l.path)
      }
      g.strokeStyle = l.color
      g.lineWidth = l.width
      g.stroke(l.path)
    }
    if (this.activeTrail?.scale === k) {
      g.setLineDash([])
      g.strokeStyle = '#112535'
      g.lineWidth = 4.8
      g.stroke(this.activeTrail.path)
      g.strokeStyle = '#6ce0ff'
      g.lineWidth = 2.4
      g.stroke(this.activeTrail.path)
    }
    g.restore()
    g.setLineDash([])
    // Quiet the village markers as the view widens. Keep the target and
    // heading arrow prominent even over a group of buildings.
    const size = 2.4 - 1.08 * clamp((wide - 1200) / 2000)
    for (const d of goal ? [...this.dots, { ...goal, kind: 'goal' }] : this.dots) {
      let u = X(d.x),
        v = Y(d.z)
      if (d.kind === 'goal') {
        // It waits at the rim until it comes into view.
        const m = 7,
          far = max(1, Math.abs(u - w / 2) / (w / 2 - m), Math.abs(v - h / 2) / (h / 2 - m))
        u = w / 2 + (u - w / 2) / far
        v = h / 2 + (v - h / 2) / far
        g.beginPath()
        g.arc(u, v, 4.6, 0, 2 * PI)
        g.fillStyle = '#fff'
        g.fill()
        g.lineWidth = 2
        g.strokeStyle = d.color ?? '#d3271c'
        g.stroke()
        continue
      }
      if (u < -5 || v < -5 || u > w + 5 || v > h + 5) continue
      g.fillStyle = '#fff'
      g.fillRect(u - size - 1, v - size - 1, 2 * size + 2, 2 * size + 2)
      g.fillStyle = d.color
      g.fillRect(u - size, v - size, 2 * size, 2 * size)
    }
    // Him.
    g.save()
    g.translate(w / 2, h / 2)
    g.rotate(yaw)
    g.beginPath()
    g.moveTo(0, -8)
    g.lineTo(5.6, 6)
    g.lineTo(0, 3)
    g.lineTo(-5.6, 6)
    g.closePath()
    g.lineWidth = 2.6
    g.strokeStyle = '#fff'
    g.stroke()
    g.fillStyle = '#12222e'
    g.fill()
    g.restore()
    // And a ruler.
    if (h < 70) return
    const long = [50, 100, 200, 500, 1000, 2000].find((m) => m * k > 24) ?? 2000
    g.fillStyle = '#12222e'
    g.font = '600 8.5px Manrope Variable, sans-serif'
    g.fillRect(6, h - 7, long * k, 1.4)
    g.fillText(long < 1000 ? long + ' m' : long / 1000 + ' km', 6, h - 10)
  }
}
