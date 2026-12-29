import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { DEEP, FAR_CELLS, ROWS, SPAN, X0, Z0, clamp } from './world.js'
import { surveyGLSL } from './ground.js'
import { redGLSL, frostGLSL, uniforms as air } from './air.js'
import { MapTaps } from './mapTaps.js'

// A map of the mountain, drawn from the survey itself: ground colour or paper,
// relief lit from the north-west as maps are, contour lines, water. Seen from
// straight above, or from the side at a slant like the trail map at the foot of
// a ski lift, and turned any way he likes.
// Drag to move, pinch, wheel or tap twice (in) or three times (out) to zoom,
// twist or drag the compass to turn, tap once to put down a pin.
const { sin, cos, tan, hypot, exp, max, min, PI } = Math
const num = (v) => v.toFixed(4)
// How far it leans over: enough to see a mountain, not so far that it hides
// what is behind it.
const LEAN = 1.02
// Heights are drawn a little taller than they are, or a mountain looks tame.
const TALL = 1.35
const turnTo = (a, b, k) => a + (((((b - a + PI) % (2 * PI)) + 2 * PI) % (2 * PI)) - PI) * k

// The colour of the point p, `res` metres to the pixel.
const chartGLSL = `${surveyGLSL}${redGLSL}${frostGLSL}
  uniform sampler2D ground,farGround,cover;uniform highp sampler2DArray slopes;uniform float paper;uniform vec3 lamp;
  float line(float h,float every,float wide){float v=h/every,w=fwidth(v);return (1.-smoothstep(wide*.5*w,(wide*.5+1.)*w,abs(fract(v-.5)-.5)))*(1.-smoothstep(.22,.5,w));}
  vec3 chart(vec2 p,float res,vec2 frag){
    vec2 st=(p-vec2(${num(X0)},${num(Z0)}))/vec2(${num(SPAN)},${num(DEEP)}),sf=(p-vec2(${num(X0)},${num(Z0)}))/${num(5 * SPAN)}+.4;bool here=surveyed(p);
    // The lie of the land without its hummocks, or the lines would tremble.
    float h=groundAt(p,false);
    vec2 s=texture(slopes,here?vec3(st,0.):vec3(sf*vec2(1.,${num(FAR_CELLS / ROWS)}),1.)).xy;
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
const survey = (maps, ground) => ({
  ...maps.survey,
  drift: air.drift,
  ground: { value: maps.ground },
  farGround: { value: maps.farGround },
  cover: { value: maps.cover },
  slopes: { value: ground.slopes },
  paper: { value: 0 },
  // Always over his left shoulder, or valleys would look like ridges.
  lamp: { value: new T.Vector3(-0.66, 0.72, -0.66).normalize() },
})

export class MountainMap {
  // Metres across the shorter side of the screen, near and far.
  closest = 260
  constructor(renderer, maps, ground, el, height, { onPick }) {
    this.renderer = renderer
    this.el = el
    this.height = (x, z) => max(0, height(x, z))
    this.onPick = onPick
    // The middle of the picture, on a sheet at the height of the sea.
    this.x = 0
    this.z = Z0 + DEEP / 2
    this.span = SPAN
    this.turn = 0
    this.tilt = 0
    this.fingers = new Map()
    this.goal = null
    this.marks = []
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 10, 90000)
    this.scene = new T.Scene()
    this.uniforms = { ...survey(maps, ground), res: { value: 1 }, mid: { value: new T.Vector2() }, side: { value: new T.Vector2(1, 0) }, up: { value: new T.Vector2(0, -1) }, sheet: { value: new T.Vector3() } }
    // A net over whatever is in view. It is as fine on the screen from afar as
    // from close by.
    const [nx, nz] = [150, 300],
      at = [],
      index = []
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) at.push(i / nx - 0.5, j / nz, 0)
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i,
          c = a + nx + 1
        index.push(a, a + 1, c, a + 1, c + 1, c)
      }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(at, 3))
    g.setIndex(index)
    const net = new T.Mesh(
      g,
      new T.ShaderMaterial({
        uniforms: this.uniforms,
        side: T.DoubleSide,
        vertexShader: `varying vec2 P;uniform vec2 mid,side,up;uniform vec3 sheet;${surveyGLSL}
          void main(){P=mid+side*position.x*sheet.x+up*mix(sheet.y,sheet.z,position.y);
          gl_Position=projectionMatrix*viewMatrix*vec4(P.x,max(groundAt(P,false),0.)*${num(TALL)},P.y,1.);}`,
        fragmentShader: `varying vec2 P;uniform float res;${chartGLSL}
          void main(){gl_FragColor=vec4(chart(P,res,gl_FragCoord.xy),1.);}`,
      }),
    )
    net.frustumCulled = false
    this.scene.add(net)
    // What is drawn on it lies a little nearer to the eye than the ground.
    this.lines = new T.Group()
    this.scene.add(this.lines)
    this.listen()
  }
  // Lines that keep their width: `ways` are lists of points [x, z, ...], or
  // [x, y, z] if they are `solid`. `paint` may give a colour for every point.
  line(ways, { solid = false, color = '#fff', width = 2, dash = 0, edge = null, over = 0, from = Infinity, paint = null }) {
    const at = [],
      tint = []
    for (const way of ways) {
      const p = way.map((q) => (solid ? q : [q[0], this.height(q[0], q[1]), q[1]]))
      for (let i = 1; i < p.length; i++) {
        for (const q of [p[i - 1], p[i]]) at.push(q[0], q[1] * TALL, q[2])
        if (paint) tint.push(...paint(way, i - 1), ...paint(way, i))
      }
    }
    const geometry = new LineSegmentsGeometry().setPositions(at)
    if (paint) geometry.setColors(tint)
    const lay = (c, w, order, tinted) => {
      const material = new LineMaterial({ color: tinted ? 0xffffff : new T.Color(c), linewidth: w, vertexColors: tinted, dashed: dash > 0, transparent: true, depthWrite: false })
      material.toneMapped = false
      const mesh = new LineSegments2(geometry, material)
      if (dash) mesh.computeLineDistances()
      mesh.renderOrder = order
      mesh.frustumCulled = false
      Object.assign(mesh.userData, { from, dash })
      this.lines.add(mesh)
      return mesh
    }
    const all = []
    if (edge) all.push(lay(edge, width + 2.6, 1 + over, false))
    all.push(lay(color, width, 2 + over, !!paint))
    this.stale = true
    return all
  }
  // Metres for one CSS pixel.
  get scale() {
    return this.span / min(this.el.clientWidth || 1, this.el.clientHeight || 1)
  }
  // To the right on the screen, and up it, as directions on the ground.
  get axes() {
    const { turn } = this
    return { rx: cos(turn), rz: sin(turn), ux: sin(turn), uz: -cos(turn), c: cos(this.tilt), s: sin(this.tilt) }
  }
  screenOf(x, z, y = this.height(x, z)) {
    const { rx, rz, ux, uz, c, s } = this.axes,
      dx = x - this.x,
      dz = z - this.z
    return [this.el.clientWidth / 2 + (dx * rx + dz * rz) / this.scale, this.el.clientHeight / 2 - ((dx * ux + dz * uz) * c + y * TALL * s) / this.scale]
  }
  // The ground under a point of the screen: the first that is met on the way in.
  worldOf(px, py) {
    const { rx, rz, ux, uz, c, s } = this.axes,
      a = (px - this.el.clientWidth / 2) * this.scale,
      b = (this.el.clientHeight / 2 - py) * this.scale,
      at = (v) => [this.x + rx * a + ux * v, this.z + rz * a + uz * v],
      over = (v) => v * c + this.height(...at(v)) * TALL * s - b
    if (s < 0.01) return at(b / c)
    let v = (b - 4650 * TALL * s) / c,
      step = max(12, this.span / 150)
    const end = b / c + step
    while (v < end && over(v) < 0) v += step
    for (let i = 0; i < 12; i++) {
      step /= 2
      v += over(v) < 0 ? step : -step
    }
    return at(v)
  }
  // Put the ground point (x, z) at a place on the screen, in the middle if none is given.
  aim(x, z, px = this.el.clientWidth / 2, py = this.el.clientHeight / 2) {
    const [u, v] = this.screenOf(x, z),
      { rx, rz, ux, uz, c } = this.axes,
      a = (u - px) * this.scale,
      b = ((py - v) * this.scale) / c
    this.x += rx * a + ux * b
    this.z += rz * a + uz * b
  }
  hold() {
    const w = this.el.clientWidth || 1,
      h = this.el.clientHeight || 1,
      short = min(w, h),
      far = 3200 * TALL * tan(this.tilt)
    // All of it in view, at most.
    this.span = clamp(this.span, this.closest, 1.08 * max((SPAN * short) / w, (DEEP * short) / h))
    const { ux, uz } = this.axes
    this.x = clamp(this.x, X0 + min(0, ux * far), X0 + SPAN + max(0, ux * far))
    this.z = clamp(this.z, Z0 + min(0, uz * far), Z0 + DEEP + max(0, uz * far))
  }
  // Change something, and keep the ground under (px, py) where it is.
  pivot(change, px = this.el.clientWidth / 2, py = this.el.clientHeight / 2) {
    const p = this.worldOf(px, py)
    change()
    this.span = clamp(this.span, this.closest, SPAN * 4)
    this.aim(...p, px, py)
    this.hold()
  }
  zoom(k, px, py) {
    this.pivot(() => (this.span *= k), px, py)
  }
  // Glide there. "up" leaves room for a card at the foot: a share of the height.
  go(x, z, span = this.span, up = 0, { turn = this.turn, tilt = this.tilt } = {}) {
    const from = this.worldOf(this.el.clientWidth / 2, this.el.clientHeight / 2)
    this.goal = { from, x, z, span: clamp(span, this.closest, DEEP * 1.12), up, turn, tilt, k: 0, was: { span: this.span, turn: this.turn, tilt: this.tilt }, rest: this.screenOf(...from) }
  }
  look(x, z, span, turn = this.turn, tilt = this.tilt) {
    Object.assign(this, { span, turn, tilt, goal: null })
    this.hold()
    this.aim(x, z)
    this.hold()
  }
  resetInput() {
    this.taps.cancel()
    this.fingers.clear()
  }
  listen() {
    const { el, fingers } = this
    this.taps = new MapTaps((count, x, y, mark) => {
      if (count > 1) return this.zoom(count === 2 ? .5 : 2, x, y)
      if (el.dataset.hud === 'hidden') return
      if (mark) mark.click()
      else this.onPick(...this.worldOf(x, y))
    })
    // Route signs are also part of the touch surface. Defer only pointer
    // clicks on them, preserving direct keyboard and assistive activation.
    el.addEventListener('click', e => {
      if (e.detail && e.target.closest('button.mark')) e.stopPropagation()
    }, true)
    const at = (e) => {
      const b = el.getBoundingClientRect()
      return [e.clientX - b.left, e.clientY - b.top]
    }
    let still = true,
      since = 0,
      mark,
      last = [0, 0],
      twist = 0
    const slide = (dx, dy) => {
      const { rx, rz, ux, uz, c } = this.axes,
        a = dx * this.scale,
        b = (dy * this.scale) / c
      this.x -= rx * a - ux * b
      this.z -= rz * a - uz * b
    }
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button:not(.mark),.card,input')) return this.taps.cancel()
      el.setPointerCapture?.(e.pointerId)
      fingers.set(e.pointerId, at(e))
      this.goal = null
      if (fingers.size === 1) {
        still = true
        since = e.timeStamp
        last = at(e)
        mark = e.target.closest('button.mark')
        this.taps.begin(...last)
      } else {
        still = false
        this.taps.cancel()
        twist = 0
      }
    })
    el.addEventListener('pointermove', (e) => {
      const was = fingers.get(e.pointerId)
      if (!was) return
      const now = at(e)
      if (still && hypot(now[0] - last[0], now[1] - last[1]) < 7) return
      still = false
      if (fingers.size === 1) {
        // The right button, or Shift, turns it instead.
        if (e.buttons & 2 || e.shiftKey) this.spin(now[0] - was[0], now[1] - was[1])
        else slide(now[0] - was[0], now[1] - was[1])
      } else {
        const other = [...fingers.entries()].find(([id]) => id !== e.pointerId)[1],
          a = [was[0] - other[0], was[1] - other[1]],
          b = [now[0] - other[0], now[1] - other[1]],
          mid = [(now[0] + other[0]) / 2, (now[1] + other[1]) / 2]
        slide((now[0] - was[0]) / 2, (now[1] - was[1]) / 2)
        if (hypot(...a) > 12 && hypot(...b) > 12) {
          // A twist counts once it is meant.
          let t = Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0])
          t -= 2 * PI * Math.round(t / (2 * PI))
          twist += t
          const turn = Math.abs(twist) > 0.14 ? t : 0
          this.pivot(() => {
            this.span *= hypot(...a) / hypot(...b)
            this.turn -= turn
          }, ...mid)
        }
      }
      this.hold()
      fingers.set(e.pointerId, now)
    })
    const up = (e) => {
      if (!fingers.delete(e.pointerId)) return
      const p = at(e)
      if (fingers.size || !still || e.type !== 'pointerup' || e.button > 0 ||
        e.timeStamp - since > 500 || hypot(p[0] - last[0], p[1] - last[1]) >= 7)
        return this.taps.cancel()
      this.taps.end(mark)
    }
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('lostpointercapture', up)
    el.addEventListener(
      'wheel',
      (e) => {
        if (e.target.closest('.card')) return
        e.preventDefault()
        this.taps.cancel()
        this.goal = null
        this.zoom(exp(clamp(e.deltaY, -160, 160) * 0.0022), ...at(e))
      },
      { passive: false },
    )
  }
  // Turn it and lean it, by so many pixels.
  spin(dx, dy) {
    this.goal = null
    this.pivot(() => {
      this.turn -= dx * 0.008
      this.tilt = clamp(this.tilt + dy * -0.006, 0, 1.12)
    })
  }
  // Marks are elements that keep to a place. `from` hides one until the map is
  // at least that close, in metres across the screen.
  mark(node, x, z, from = Infinity, y = null) {
    this.marks.push({ node, x, z, y: y ?? this.height(x, z), from, text: node.querySelector('b') ?? (/name|area/.test(node.className) ? node.firstElementChild : null) })
    this.stale = true
    return this.marks.at(-1)
  }
  // Somewhere else with it.
  move(m, x, z) {
    Object.assign(m, { x, z, y: Math.abs(x) < 1e6 ? this.height(x, z) : 0 })
    this.stale = true
  }
  // Names that would lie on top of each other or on a button wait until he
  // zooms in. The chosen one comes first, then in the order they were added.
  tidy() {
    const w = this.el.clientWidth, h = this.el.clientHeight
    if (this.el.dataset.hud === 'hidden') return
    // The toolbar changes shape with aspect ratio and HUD size. Keep
    // labels out of the actual controls instead of reserving empty space.
    const taken = []
    for (const node of this.el.querySelectorAll('#mapModes, .mapHead h2, #mapHint, .mapTools button, .card, #ruler')) {
      const { left, top, right, bottom, width } = node.getBoundingClientRect()
      if (width) taken.push({ l: left - 6, r: right + 6, t: top - 6, b: bottom + 6 })
    }
    const box = (m,x,y,r,v) => ({ m,l:x-r,r:x+r,t:y-v,b:y+v })
    const free = a => a.l > 0 && a.r < w && a.t > 0 && a.b < h &&
      taken.every(o => o.m === a.m || a.r < o.l || a.l > o.r || a.b < o.t || a.t > o.b)
    const rank = m => {
      const c = m.node.classList
      return c.contains('chosen') ? 0 : c.contains('park') || c.contains('flight') ? 1 :
        c.contains('start') || c.contains('goal') ? 2 : c.contains('run') ? 3 : 4
    }
    const marks = this.marks.filter(m => !m.node.hidden)
    for (const m of marks) if (/you|pin/.test(m.node.className)) taken.push(box(m,m.px,m.py,17,17))
    // Cull crowded symbols until the next zoom level. Avoid printing a
    // trail name twice when the launch and its piste share the same name.
    const named = new Set(marks.filter(m => m.node.classList.contains('run')).map(m => m.node.textContent.toLowerCase()))
    for (const m of marks.filter(m => /start|goal/.test(m.node.className)).sort((a,b) => rank(a)-rank(b))) {
      const area = box(m,m.px,m.py,17,17)
      if (!free(area) && rank(m)) m.node.hidden = true
      else taken.push(area)
    }
    for (const m of marks.filter(m => m.text && !m.node.hidden).sort((a,b) => rank(a)-rank(b))) {
      m.w ??= m.text.offsetWidth / 2 || null
      if (!m.w) continue
      const tag = m.node.classList.contains('run')
      if (!tag) {
        const duplicate = named.has(m.text.textContent.toLowerCase())
        if ((duplicate && rank(m)) || (m.node.classList.contains('area') && this.span < 4000)) {
          m.text.style.visibility = 'hidden'
          continue
        }
        const area = box(m,m.px,m.py + (m.text.tagName === 'B' ? 28 : 0),m.w+4,11)
        const show = free(area)
        m.text.style.visibility = show ? '' : 'hidden'
        if (show) taken.push(area)
        continue
      }
      // Set a name alongside its run like a piste sign. Leave the coloured
      // line visible through the centre of the corridor, even on a phone.
      const side = m.px < w/2 ? -1 : 1
      let shown = false
      for (const length of [37*side,-37*side,16*side,-16*side,0]) {
        const x = m.px + length + Math.sign(length)*m.w
        const area = box(m,x,m.py,m.w+4,15)
        if (!free(area)) continue
        m.text.style.left = (x-m.px)+'px'
        m.text.style.setProperty('--stem', Math.abs(length)+'px')
        m.text.classList.toggle('left', length<0)
        taken.push(area)
        shown = true
        break
      }
      m.text.style.visibility = shown ? '' : 'hidden'
    }
  }
  draw(dt = 0) {
    const g = this.goal
    if (g) {
      // Soon there, gently to a stop. All of it moves together.
      g.k = min(1, g.k + (1.0005 - g.k) * (1 - exp(-dt * 6)) + dt * 0.03)
      const k = g.k > 0.998 ? 1 : g.k,
        w = this.el.clientWidth / 2,
        h = this.el.clientHeight
      this.span = g.was.span * Math.pow(g.span / g.was.span, k)
      this.turn = turnTo(g.was.turn, g.turn, k)
      this.tilt = g.was.tilt + (g.tilt - g.was.tilt) * k
      this.span = clamp(this.span, this.closest, SPAN * 4)
      // Along the ground, from where he looked to where he wants to look.
      this.aim(g.from[0] + (g.x - g.from[0]) * k, g.from[1] + (g.z - g.from[1]) * k, w, h * (0.5 - g.up * k))
      if (k === 1) {
        this.goal = null
        this.hold()
      }
    }
    const { renderer } = this,
      u = this.uniforms,
      w = this.el.clientWidth,
      h = this.el.clientHeight,
      paper = this.topo ? 1 : 0,
      size = renderer.getDrawingBufferSize(new T.Vector2()),
      key = [this.x, this.z, this.span, this.turn, this.tilt, w, h, size.x, paper].join()
    // It only costs something while it moves.
    if (key === this.key && !this.stale) return
    this.key = key
    this.stale = false
    for (const m of this.marks) {
      const [px, py] = this.screenOf(m.x, m.z, m.y),
        seen = this.span <= m.from && !m.off && px > -60 && py > -60 && px < w + 60 && py < h + 60
      m.node.hidden = !seen
      m.px = px
      m.py = py
      if (seen) m.node.style.transform = 'translate(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px)'
    }
    this.tidy()
    this.ruler ??= this.el.querySelector('#ruler')
    this.el.style.setProperty('--north', -this.turn + 'rad')
    this.el.classList.toggle('wide', this.span > 7400)
    this.el.classList.toggle('topo', !!paper)
    const flat = this.tilt < 0.2 ? '3D' : '2D'
    if (this.leaner !== flat) this.el.querySelector('#lean').textContent = this.leaner = flat
    const long = [50, 100, 200, 500, 1000, 2000].find((m) => m / this.scale > 56) ?? 2000
    this.ruler.firstElementChild.style.width = long / this.scale + 'px'
    this.ruler.lastElementChild.textContent = long < 1000 ? long + ' m' : long / 1000 + ' km'
    const { rx, rz, ux, uz, c, s } = this.axes,
      half = [(w / 2) * this.scale, (h / 2) * this.scale]
    u.paper.value = paper
    u.res.value = (this.scale * w) / size.x
    u.mid.value.set(this.x, this.z)
    u.side.value.set(rx, rz)
    u.up.value.set(ux, uz)
    u.lamp.value.set(ux * 0.66 - rx * 0.66, 0.72, uz * 0.66 - rz * 0.66).normalize()
    // From below the foot of the picture, where a summit may still look in.
    u.sheet.value.set(half[0] * 2.04, (-half[1] - 4650 * TALL * s) / c, (half[1] / c) * 1.02)
    const back = 42000,
      cam = this.camera
    cam.position.set(this.x - ux * s * back, c * back, this.z - uz * s * back)
    cam.up.set(ux * c, s, uz * c)
    cam.lookAt(this.x, 0, this.z)
    Object.assign(cam, { left: -half[0], right: half[0], top: half[1], bottom: -half[1] })
    cam.updateProjectionMatrix()
    this.lines.position.set(-ux * s, c, -uz * s).multiplyScalar(26 + this.span * 0.004)
    for (const l of this.lines.children) {
      l.visible = this.span <= l.userData.from && !l.userData.off
      if (l.userData.dash) {
        l.material.dashSize = l.userData.dash * this.scale
        l.material.gapSize = l.userData.dash * this.scale * 0.8
      }
    }
    const auto = renderer.autoClear
    renderer.autoClear = true
    renderer.setRenderTarget(null)
    renderer.render(this.scene, cam)
    renderer.autoClear = auto
  }
  // On its side or flat, north up again: the buttons.
  lean(on = this.tilt < 0.2, up = 0) {
    const [x, z] = this.worldOf(this.el.clientWidth / 2, this.el.clientHeight / 2)
    this.go(x, z, this.span, up, { tilt: on ? LEAN : 0 })
  }
  north() {
    const [x, z] = this.worldOf(this.el.clientWidth / 2, this.el.clientHeight / 2)
    this.go(x, z, this.span, 0, { turn: 0 })
  }
}
export { LEAN }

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
  }
  dot(x, z, color, kind = 'house') {
    this.dots.push({ x, z, color, kind })
    return this.dots.at(-1)
  }
  // Paper for three times the width of what he sees.
  async print(x, z, span) {
    this.busy = true
    const { renderer, n } = this,
      before = renderer.getRenderTarget(),
      data = new Uint8Array(n * n * 4)
    this.uniforms.view.value.set(x, z, span / n)
    renderer.setRenderTarget(this.target)
    this.quad.render(renderer)
    renderer.setRenderTarget(before)
    try {
      await renderer.readRenderTargetPixelsAsync(this.target, 0, 0, n, n, data)
      this.sheet.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.buffer), n, n), 0, 0)
      this.at = { x, z, span }
    } catch {}
    this.busy = false
  }
  // `wide` is how many metres fit across it.
  draw(x, z, yaw, wide, goal = null, width, height) {
    const { canvas, g } = this,
      ratio = min(3, devicePixelRatio || 1),
      w = width ?? canvas.clientWidth,
      h = height ?? canvas.clientHeight
    if (!w) return
    const requested = wide, previous = this.wide
    this.wide += (wide - this.wide) * 0.12
    if (Math.abs(this.wide / wide - 1) < 0.01) this.wide = wide
    wide = this.wide
    // Prefetch the flight scale on takeoff. Keep the old contours under
    // every corner until the asynchronous readback finishes.
    const span = max(wide, requested) * 2.1,
      a = this.at,
      coverage = a ? min(a.span - 2 * Math.abs(a.x - x), (a.span - 2 * Math.abs(a.z - z)) * w / h) : 0
    if (!this.busy && (!a || coverage < wide * 1.05 || hypot(a.x - x, a.z - z) > wide * 0.42 || a.span > span * 1.5 || a.span < span * 0.72)) this.print(x + sin(yaw) * wide * 0.2, z - cos(yaw) * wide * 0.2, span)
    if (wide > previous && coverage >= previous) this.wide = wide = min(wide, coverage)
    // After a long teleport, keep the lines and marker at the intended scale.
    const paper = coverage >= wide * 0.8
    if (paper) wide = min(wide, coverage)
    if (canvas.width !== Math.round(w * ratio)) {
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
