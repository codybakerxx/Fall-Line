import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { DEEP, FAR_CELLS, ROWS, SPAN, X0, Z0, clamp } from './world.js'
import { surveyGLSL } from './ground.js'
import { redGLSL, frostGLSL, uniforms as air } from './air.js'

// A map of the mountain, drawn from the survey itself: ground colour, relief
// lit from the north-west as maps are, contour lines, water. North (-z) is up.
// Drag to move, pinch, wheel or double tap to zoom, tap to put down a pin.
const num = (v) => v.toFixed(4)
export class MountainMap {
  // Metres across the shorter side of the screen, near and far.
  closest = 260
  constructor(renderer, maps, ground, el, { onPick }) {
    this.renderer = renderer
    this.el = el
    this.onPick = onPick
    this.x = 0
    this.z = Z0 + DEEP / 2
    this.span = SPAN
    this.fingers = new Map()
    this.goal = null
    this.marks = []
    this.quad = new FullScreenQuad(
      new T.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          ...maps.survey,
          drift: air.drift,
          ground: { value: maps.ground },
          farGround: { value: maps.farGround },
          cover: { value: maps.cover },
          slopes: { value: ground.slopes },
          view: { value: new T.Vector4() },
          size: { value: new T.Vector2(1, 1) },
          pin: { value: new T.Vector4() },
        },
        vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: `${surveyGLSL}${redGLSL}${frostGLSL}
          uniform sampler2D ground,farGround,cover;uniform highp sampler2DArray slopes;uniform vec4 view,pin;uniform vec2 size;
          float line(float h,float every,float wide){float v=h/every,w=fwidth(v);return (1.-smoothstep(wide*.5*w,(wide*.5+1.)*w,abs(fract(v-.5)-.5)))*(1.-smoothstep(.22,.5,w));}
          void main(){
            vec2 p=view.xy+(gl_FragCoord.xy-.5*size)*vec2(1.,-1.)*view.z;
            vec2 st=(p-vec2(${num(X0)},${num(Z0)}))/vec2(${num(SPAN)},${num(DEEP)}),sf=(p-vec2(${num(X0)},${num(Z0)}))/${num(5 * SPAN)}+.4;bool here=surveyed(p);
            float h=groundAt(p,view.z<3.);
            vec2 s=texture(slopes,here?vec3(st,0.):vec3(sf*vec2(1.,${num(FAR_CELLS / ROWS)}),1.)).xy;
            if(view.z<3.){float e=max(view.z,2.);s=mix(vec2(groundAt(p+vec2(e,0.),true)-groundAt(p-vec2(e,0.),true),groundAt(p+vec2(0.,e),true)-groundAt(p-vec2(0.,e),true))/(2.*e),s,.35);}
            vec3 c=here?texture2D(ground,st).rgb:texture2D(farGround,sf).rgb;
            float wood=here?texture2D(cover,st).b:0.;
            // Towards the light, brighter. From far off the relief is drawn
            // taller than it is, or a mountain would look like a lawn.
            float steep=length(s);s*=mix(1.,2.4,smoothstep(1.5,16.,view.z));
            vec3 n=normalize(vec3(-s.x,1.,-s.y));
            float sun=dot(n,normalize(vec3(-.66,.72,-.66)));
            float l=dot(c,vec3(.3,.6,.1));
            float red=redland(p),white=frostland(p);c=mix(vec3(l),c,mix(1.35,1.15,red))*mix(mix(1.9,1.35,red),1.02,white);
            c=mix(c,vec3(.13,.26,.10)*(.8+1.4*l),wood*mix(.55,.42,white));
            c=mix(c,mix(vec3(.52,.49,.45),vec3(.50,.20,.10),red),smoothstep(.75,1.9,steep)*mix(.6,.35,white));
            c=mix(c,vec3(.80,.82,.84),smoothstep(1300.,3000.,h)*.32*(1.-red)*(1.-white));
            c*=.20+1.05*smoothstep(-.35,1.,sun)+.22*smoothstep(.75,1.,sun);
            if(view.z>2.){
              // The big shapes, from further apart, so that ridges read as ridges.
              float e=clamp(view.z*13.,40.,260.);vec2 b=vec2(groundAt(p+vec2(e,0.),false)-groundAt(p-vec2(e,0.),false),groundAt(p+vec2(0.,e),false)-groundAt(p-vec2(0.,e),false))/(2.*e)*2.2;
              float big=dot(normalize(vec3(-b.x,1.,-b.y)),normalize(vec3(-.66,.72,-.66)));
              c*=mix(1.,.34+1.25*smoothstep(-.35,1.,big),smoothstep(2.,8.,view.z));
            }
            float every=view.z>7.?100.:view.z>1.6?50.:view.z>.55?20.:10.;
            if(h>.6){
              float k=line(h,every,1.1)*.42,m=line(h,every*5.,1.9)*.62;
              c=mix(c,vec3(.16,.10,.05),max(k,m)*(1.-.55*smoothstep(4.,14.,view.z)));
            }else{
              float deep=clamp(-h/60.,0.,1.);
              c=mix(vec3(.20,.42,.50),vec3(.05,.17,.27),sqrt(deep));
              c+=.10*line(h,10.,1.)+.35*(1.-smoothstep(0.,3.,abs(h-.3)/max(fwidth(h),1e-3)));
            }
            // Outside the part that can be walked it fades to paper.
            vec2 rim=abs(p-vec2(${num(X0 + SPAN / 2)},${num(Z0 + DEEP / 2)}))-vec2(${num(SPAN / 2)},${num(DEEP / 2)});float out_=max(rim.x,rim.y);
            c=mix(c,vec3(dot(c,vec3(.33)))*vec3(.62,.66,.72),smoothstep(-20.,60.,out_)*.75);
            c=mix(c,vec3(1.),.7*(1.-smoothstep(.8,1.8,abs(out_)/view.z))*step(.5,fract((gl_FragCoord.x+gl_FragCoord.y)/14.)));
            gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);
          }`,
      }),
    )
    this.listen()
  }
  // Metres for one CSS pixel.
  get scale() {
    return this.span / Math.min(this.el.clientWidth || 1, this.el.clientHeight || 1)
  }
  screenOf(x, z) {
    const s = this.scale
    return [this.el.clientWidth / 2 + (x - this.x) / s, this.el.clientHeight / 2 + (z - this.z) / s]
  }
  worldOf(px, py) {
    const s = this.scale
    return [this.x + (px - this.el.clientWidth / 2) * s, this.z + (py - this.el.clientHeight / 2) * s]
  }
  hold() {
    const w = this.el.clientWidth || 1,
      h = this.el.clientHeight || 1,
      short = Math.min(w, h)
    // All of it in view, at most.
    this.span = clamp(this.span, this.closest, 1.08 * Math.max((SPAN * short) / w, (DEEP * short) / h))
    this.x = clamp(this.x, X0, X0 + SPAN)
    this.z = clamp(this.z, Z0, Z0 + DEEP)
  }
  // Zoom so that the ground under (px, py) stays under it.
  zoom(k, px = this.el.clientWidth / 2, py = this.el.clientHeight / 2) {
    const [x, z] = this.worldOf(px, py)
    this.span *= k
    this.hold()
    const [u, v] = this.worldOf(px, py)
    this.x += x - u
    this.z += z - v
    this.hold()
  }
  // Glide there. "up" leaves room for a card at the foot: a share of the height.
  go(x, z, span = this.span, up = 0) {
    span = clamp(span, this.closest, DEEP * 1.12)
    this.goal = { x, z: z + (up * this.el.clientHeight * span) / Math.min(this.el.clientWidth, this.el.clientHeight), span }
  }
  look(x, z, span) {
    Object.assign(this, { x, z, span, goal: null })
    this.hold()
  }
  listen() {
    const { el, fingers } = this
    const at = (e) => {
      const b = el.getBoundingClientRect()
      return [e.clientX - b.left, e.clientY - b.top]
    }
    let still = true,
      since = 0,
      tapped = -9999,
      last = [0, 0]
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button,.card')) return
      el.setPointerCapture?.(e.pointerId)
      fingers.set(e.pointerId, at(e))
      this.goal = null
      if (fingers.size === 1) {
        still = true
        since = e.timeStamp
        last = at(e)
      } else still = false
    })
    el.addEventListener('pointermove', (e) => {
      const was = fingers.get(e.pointerId)
      if (!was) return
      const now = at(e),
        s = this.scale
      if (still && Math.hypot(now[0] - last[0], now[1] - last[1]) < 7) return
      still = false
      if (fingers.size === 1) {
        this.x -= (now[0] - was[0]) * s
        this.z -= (now[1] - was[1]) * s
      } else {
        const other = [...fingers.entries()].find(([id]) => id !== e.pointerId)[1],
          a = Math.hypot(was[0] - other[0], was[1] - other[1]),
          b = Math.hypot(now[0] - other[0], now[1] - other[1]),
          mid = [(now[0] + other[0]) / 2, (now[1] + other[1]) / 2],
          old = [(was[0] + other[0]) / 2, (was[1] + other[1]) / 2]
        this.x -= (mid[0] - old[0]) * s
        this.z -= (mid[1] - old[1]) * s
        if (a > 12 && b > 12) this.zoom(a / b, ...mid)
      }
      this.hold()
      fingers.set(e.pointerId, now)
    })
    const up = (e) => {
      if (!fingers.delete(e.pointerId) || fingers.size || !still || e.type === 'pointercancel') return
      if (e.timeStamp - since > 500) return
      const p = at(e)
      if (e.timeStamp - tapped < 300) {
        // Twice in the same place: closer.
        const [x, z] = this.worldOf(...p)
        this.go(x, z, this.span * 0.4)
        tapped = -9999
        return
      }
      tapped = e.timeStamp
      this.onPick(...this.worldOf(...p))
    }
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.goal = null
        this.zoom(Math.exp(clamp(e.deltaY, -160, 160) * 0.0022), ...at(e))
      },
      { passive: false },
    )
  }
  // Marks are elements that keep to a place. `from` hides one until the map is
  // at least that close, in metres across the screen.
  mark(node, x, z, from = Infinity) {
    this.marks.push({ node, x, z, from, text: node.querySelector('b') ?? (/name|area/.test(node.className) ? node.firstElementChild : null) })
    return node
  }
  // Names that would lie on top of each other or on a button wait until he
  // zooms in. The chosen one comes first, then in the order they were added.
  tidy() {
    const taken = this.marks
      .filter((m) => !m.node.hidden && /start|goal/.test(m.node.className))
      .map((m) => ({ m, l: m.px - 17, r: m.px + 17, t: m.py - 17, b: m.py + 17 }))
    const rank = (m) => (m.node.classList.contains('chosen') ? 0 : /start/.test(m.node.className) ? 1 : 2)
    for (const m of this.marks.filter((m) => m.text && !m.node.hidden).sort((a, b) => rank(a) - rank(b))) {
      m.w ??= m.text.offsetWidth / 2 || null
      if (!m.w) continue
      const under = m.text.tagName === 'B' ? 18 : -8,
        box = { m, l: m.px - m.w - 2, r: m.px + m.w + 2, t: m.py + under, b: m.py + under + 17 },
        free = taken.every((o) => o.m === m || box.r < o.l || box.l > o.r || box.b < o.t || box.t > o.b)
      m.text.style.visibility = free ? '' : 'hidden'
      if (free) taken.push(box)
    }
  }
  draw(dt = 0) {
    if (this.goal) {
      const { x, z, span } = this.goal,
        k = 1 - Math.exp(-dt * 7)
      this.x += (x - this.x) * k
      this.z += (z - this.z) * k
      this.span *= Math.pow(span / this.span, k)
      this.hold()
      if (Math.abs(this.span / span - 1) < 0.004 && Math.hypot(this.x - x, this.z - z) < this.scale) this.goal = null
    }
    for (const m of this.marks) {
      const [px, py] = this.screenOf(m.x, m.z),
        seen = this.span <= m.from && px > -60 && py > -60 && px < this.el.clientWidth + 60 && py < this.el.clientHeight + 60
      m.node.hidden = !seen
      m.px = px
      m.py = py
      if (seen) m.node.style.transform = 'translate(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px)'
    }
    this.tidy()
    // The lines and the ruler follow in the same frame.
    const w = this.el.clientWidth,
      h = this.el.clientHeight,
      [x0, z0] = this.worldOf(0, 0)
    this.lines ??= this.el.querySelector('#lines')
    this.ruler ??= this.el.querySelector('#ruler')
    this.lines.setAttribute('viewBox', [x0, z0, w * this.scale, h * this.scale].map((v) => v.toFixed(1)).join(' '))
    this.el.classList.toggle('close', this.span < 2600)
    this.el.classList.toggle('wide', this.span > 7400)
    const long = [50, 100, 200, 500, 1000, 2000].find((m) => m / this.scale > 56) ?? 2000
    this.ruler.firstElementChild.style.width = long / this.scale + 'px'
    this.ruler.lastElementChild.textContent = long < 1000 ? long + ' m' : long / 1000 + ' km'
    const { renderer } = this,
      u = this.quad.material.uniforms
    renderer.getDrawingBufferSize(u.size.value)
    u.view.value.set(this.x, this.z, (this.scale * w) / u.size.value.x, 0)
    renderer.setRenderTarget(null)
    this.quad.render(renderer)
  }
}
