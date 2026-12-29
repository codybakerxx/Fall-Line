import { chartGLSL, survey } from './corner.js'
export { CornerMap } from './corner.js'
import * as T from 'three'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { DEEP, FAR_CELLS, ROWS, SPAN, X0, Z0, clamp } from './world.js'
import { surveyGLSL } from './ground.js'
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
