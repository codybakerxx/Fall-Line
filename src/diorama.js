import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { X0, Z0, SPAN, DEEP, clamp } from './world.js'
import { MapTaps } from './mapTaps.js'

// Inspect exactly the world that was paused, including animated instances
// and procedural snow. Its depth buffer is also the picking surface. This
// avoids a second CPU copy of every tree, skier and house on a phone.
function miniature(renderer, scene, camera) {
  const size = new T.Vector2()
  const hdr = renderer.extensions.has('EXT_color_buffer_float')
  const target = new T.WebGLRenderTarget(1, 1, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  })
  const sample = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const uniforms = {
    picture: { value: target.texture }, depth: { value: target.depthTexture },
    tap: { value: new T.Vector2() }, stepSize: { value: new T.Vector2() },
    moving: { value: false }, focus: { value: 1 }, clip: { value: new T.Vector2() },
  }
  const quad = (fragmentShader) => new FullScreenQuad(new T.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 st; void main(){st=uv; gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader,
  }))
  // A shallow plane of focus miniaturises a whole ridge. Pull the lens
  // back to full depth of field at close range to examine small objects.
  const finish = quad(`
    varying vec2 st;
    uniform sampler2D picture,depth;
    uniform vec2 stepSize,clip;
    uniform float focus; uniform bool moving;
    void main(){
      float z=texture2D(depth,st).r;
      float dist=clip.x/(1.-z*(1.-clip.x/clip.y));
      float blur=smoothstep(.12,.55,abs(log(max(.001,dist/focus))))*smoothstep(8.,85.,focus);
      vec3 rgb=texture2D(picture,st).rgb;
      if(blur>.03){
        vec3 sum=rgb*2.;
        for(int i=0;i<10;i++){
          if(moving && i>=5) break;
          float a=float(i)*2.39996;
          sum+=texture2D(picture,st+stepSize*vec2(cos(a),sin(a))*sqrt((float(i)+.5)*(moving?2.:1.))*blur).rgb;
        }
        rgb=sum/(moving?7.:12.);
      }
      rgb=mix(vec3(dot(rgb,vec3(.2126,.7152,.0722))),rgb,1.13);
      rgb*=1.-.12*dot(st-.5,st-.5);
      gl_FragColor=vec4(max(rgb,vec3(0.)),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`)
  // Encode 24 bits in RGBA8. Even a tall cliff behind a thin cable can be
  // selected precisely without a float readback or downloading a frame.
  const picker = quad(`
    uniform sampler2D depth; uniform vec2 tap;
    void main(){
      float z=min(16777215.,floor(texture2D(depth,tap).r*16777215.+.5));
      gl_FragColor=vec4(floor(z/65536.),mod(floor(z/256.),256.),mod(z,256.),255.)/255.;
    }`)
  const bytes = new Uint8Array(4)
  return {
    draw(focus, moving) {
      uniforms.moving.value = moving
      renderer.getDrawingBufferSize(size)
      target.setSize(size.x, size.y)
      uniforms.stepSize.value.set(1 / size.x, 1 / size.y).multiplyScalar(Math.min(1.8, renderer.getPixelRatio()))
      uniforms.focus.value = focus
      uniforms.clip.value.set(camera.near, camera.far)
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      finish.render(renderer)
    },
    hit(u, v) {
      uniforms.tap.value.set(u, v)
      renderer.setRenderTarget(sample)
      picker.render(renderer)
      renderer.readRenderTargetPixels(sample, 0, 0, 1, 1, bytes)
      renderer.setRenderTarget(null)
      const d = (bytes[0] * 65536 + bytes[1] * 256 + bytes[2]) / 16777215
      if (d >= 1) return null
      const p = new T.Vector3(u * 2 - 1, v * 2 - 1, d * 2 - 1).unproject(camera)
      return p.x > X0 && p.x < X0 + SPAN && p.z > Z0 && p.z < Z0 + DEEP ? p : null
    },
    release() {
      target.dispose()
      sample.dispose()
      for (const q of [finish, picker]) {
        q.material.dispose()
        q.dispose()
      }
    },
  }
}

export class Diorama {
  constructor(el, renderer, scene, camera, surface, show, glacier) {
    Object.assign(this, { el, renderer, scene, camera, surface, show, glacier })
    this.pivot = new T.Vector3()
    this.fingers = new Map()
    this.bind()
  }
  open(x, z, height, turn, span) {
    const { camera } = this
    this.saved = camera.clone()
    this.display = miniature(this.renderer, this.scene, camera)
    this.turn = turn
    this.elevation = 0.81
    this.el.hidden = false
    this.focus(x, z, height, span)
  }
  close() {
    if (!this.display) return
    this.taps.cancel()
    this.display.release()
    this.display = null
    this.fingers.clear()
    this.pair = null
    this.el.hidden = true
    const aspect = this.camera.aspect
    this.camera.copy(this.saved)
    this.camera.aspect = aspect
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
  }
  focus(x, z, y, range) {
    this.pivot.set(x, y ?? this.surface(x,z) + 1, z)
    if (y == null) this.toRim()
    this.range = clamp(range, 2, 14500)
    this.moving = false
    // Each live draw surveys one of three cliff levels, including when
    // the destination's terrain is already cached.
    this.dirty = 3
  }
  refresh() {
    // Detail arrived after input ended. Do exactly one more sharp draw.
    if (this.display) this.dirty = Math.max(1, this.dirty)
  }
  changed() {
    this.moving = true
    this.dirty = 3
  }
  rotate(dx, dy) {
    this.turn -= dx * .008
    this.elevation = clamp(this.elevation + dy * .006, -1.35, Math.PI / 2 - .002)
    this.changed()
  }
  underground() {
    const p = this.pivot
    return this.glacier?.within(p.x, p.y, p.z)
  }
  toRim() {
    if (!this.underground()) return
    // In an open crevasse the walkable surface is below the rim.
    const p = this.pivot
    p.y = Math.max(this.surface(p.x, p.z), this.glacier.top?.(p.x, p.z) ?? -Infinity) + 1
  }
  pan(dx, dy) {
    const p = this.pivot, inside = this.underground()
    const floor = inside ? this.glacier.surface : this.surface
    const clearance = Math.max(0, p.y - floor(p.x, p.z, p.y))
    const k = 2 * this.range * Math.tan(this.camera.fov * Math.PI / 360) / this.el.clientHeight
    const a = Math.cos(this.turn), b = Math.sin(this.turn)
    const side = -dx * k, fwd = dy * k / Math.max(.4, Math.sin(this.elevation))
    const x = clamp(p.x + side * a + fwd * b, X0 + 2, X0 + SPAN - 2)
    const z = clamp(p.z + side * b - fwd * a, Z0 + 2, Z0 + DEEP - 2)
    const y = floor(x, z, p.y) + clearance
    if (inside && (Math.abs(y - p.y) > Math.hypot(x - p.x, z - p.z) * 2 + 1 || this.glacier.cramped(x, y, z))) return
    p.set(x, y, z)
    this.changed()
  }
  zoom(k, at) {
    const before = this.range
    this.range = clamp(before * k, 2, 14500)
    if (at && k < 1) this.pivot.lerp(at, 1 - this.range / before)
    this.changed()
  }
  hit(x, y) {
    return this.display?.hit(x / this.el.clientWidth, 1 - y / this.el.clientHeight)
  }
  pairPose() {
    const [a, b] = this.fingers.values()
    const dx = b.x - a.x, dy = b.y - a.y
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.hypot(dx, dy), angle: Math.atan2(dy, dx) }
  }
  beginPair() {
    const pose = this.pairPose()
    this.pair = {
      ...pose, turn: this.turn, elevation: this.elevation, range: this.range,
      pivot: this.pivot.clone(), twist: 0,
    }
  }
  // Browsers send a separate pointermove for each finger. Sample the pair
  // together once per frame, or on release if it was a very quick gesture.
  // Derive zoom from the original span so a temporary stretch during a
  // parallel swipe cannot walk the focus across the mountain.
  applyPair() {
    const p = this.pair
    if (!p?.pending) return
    p.pending = false
    const pose = this.pairPose()
    const { x, y, span, angle } = pose
    if (p.span < 10 || span < 10) {
      this.beginPair()
      return
    }
    const delta = angle - p.angle
    p.angle = angle
    p.twist += Math.atan2(Math.sin(delta), Math.cos(delta))
    // A stationary thumb during a pinch shifts the midpoint by half the
    // change in span. Start a subsequent sweep from that new midpoint.
    // Return to the original reference if the fingers move in parallel.
    if (!p.sweep && Math.abs(span - p.span) <= 4) p.rest = null
    const base = p.rest || p
    const dx = x - base.x, dy = y - base.y
    const travel = Math.hypot(dx, dy), stretch = Math.abs(span - base.span)
    if (!p.sweep && stretch > 4 && travel <= stretch / 2 + 2) p.rest = pose
    else p.sweep ||= travel > 3
    p.twisting ||= Math.abs(p.twist) * p.span > 5
    if (!p.pinch && Math.abs(span - p.span) > 4) {
      p.pinch = true
      p.anchor = this.hit(x, y)
    }
    if (p.sweep || p.twisting) {
      this.turn = p.turn - (p.twisting ? p.twist : 0)
      this.elevation = p.elevation
      this.rotate(p.sweep ? dx : 0, p.sweep ? dy : 0)
    }
    if (p.pinch) {
      this.range = p.range
      this.pivot.copy(p.pivot)
      this.zoom(p.span / span, p.anchor)
    }
  }
  bind() {
    const { el, fingers } = this
    this.taps = new MapTaps((count, x, y) => {
      if (count === 3) return this.zoom(2)
      const hit = this.hit(x, y)
      if (count === 2) return this.zoom(.5, hit)
      if (hit) {
        this.pivot.copy(hit)
        this.zoom(.74)
      }
    })
    el.oncontextmenu = e => e.preventDefault()
    el.onpointerdown = e => {
      if (fingers.size >= 2) return
      el.setPointerCapture(e.pointerId)
      const point = { x: e.clientX, y: e.clientY, orbit: e.shiftKey || e.button === 2 }
      fingers.set(e.pointerId, point)
      this.tap = fingers.size === 1 && !point.orbit
      if (this.tap) this.taps.begin(point.x, point.y)
      else this.taps.cancel()
      if (fingers.size === 2) this.beginPair()
    }
    el.onpointermove = e => {
      const point = fingers.get(e.pointerId)
      if (!point) return
      const x = e.clientX, y = e.clientY
      if (this.pair) this.pair.pending = true
      else {
        const dx = x - point.x, dy = y - point.y
        if (!point.dragging && Math.hypot(dx, dy) <= 4) return
        point.dragging = true
        this.tap = false
        if (point.orbit) this.rotate(dx, dy)
        else this.pan(dx, dy)
      }
      point.x = x
      point.y = y
    }
    const end = (e, allowTap) => {
      const point = fingers.get(e.pointerId)
      if (!point) return
      this.applyPair()
      this.pair = null
      fingers.delete(e.pointerId)
      // Dropping a finger leaves a fresh one-finger drag, never a tap.
      for (const other of fingers.values()) other.dragging = false
      if (!allowTap || !this.tap || Math.hypot(e.clientX - point.x, e.clientY - point.y) > 4) return this.taps.cancel()
      this.taps.end()
    }
    el.onpointerup = e => end(e, true)
    el.onlostpointercapture = el.onpointercancel = e => end(e, false)
    el.addEventListener('wheel', e => {
      e.preventDefault()
      this.taps.cancel()
      this.zoom(Math.exp(clamp(e.deltaY,-170,170)*.0028), this.hit(e.clientX, e.clientY))
    }, { passive: false })
    for (const event of ['pointerdown','pointermove','pointerup','pointercancel','wheel'])
      el.addEventListener(event, e => e.stopPropagation())
  }
  draw(force = false) {
    this.applyPair()
    const { camera, pivot, el, range } = this
    const size = el.clientWidth + '/' + el.clientHeight
    if (!force && this.size === size && !this.dirty) return
    const moving = this.moving && !force
    this.moving = false
    this.dirty = Math.max(0, this.dirty - 1)
    this.size = size
    const a = Math.cos(this.turn), b = Math.sin(this.turn)
    let angle = this.elevation
    // A focus, pan or pinch can put an overview pivot inside a hollow.
    if (range > 60) this.toRim()
    // Under a glacier the overhead surface is the roof, not the floor.
    // Retract along the sight line before the first wall or ceiling.
    const inside = this.underground()
    let distance = range
    if (inside) {
      const stride = range / Math.ceil(range / .45)
      for (let d = stride; d <= range + 1e-6; d += stride) {
        const back = d * Math.cos(angle)
        const x = pivot.x - b * back, y = pivot.y + d * Math.sin(angle), z = pivot.z + a * back
        if (this.glacier.cramped(x, y, z) || y < this.glacier.surface(x, z, y) + .45) {
          distance = Math.max(.15, d - stride)
          break
        }
      }
    } else for (let i = 1; i <= 24; i++) {
      const d = i * range / 24
      const rise = this.surface(pivot.x - b * d, pivot.z + a * d) - pivot.y + Math.min(d * .16, 1.5)
      angle = Math.max(angle, Math.min(Math.acos((i - 1) / 24), Math.atan2(rise, d)))
    }
    const back = distance * Math.cos(angle)
    camera.position.set(pivot.x - b * back, pivot.y + distance * Math.sin(angle), pivot.z + a * back)
    if (!inside) camera.position.y = Math.max(camera.position.y, this.surface(camera.position.x, camera.position.z) + .55)
    camera.up.set(0,1,0)
    camera.lookAt(pivot)
    camera.fov = 36 + 14 * clamp(1 - camera.aspect)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.show(pivot, () => this.display.draw(distance, moving))
    el.parentElement.style.setProperty('--north', -this.turn + 'rad')
    el.querySelector('output').textContent = Math.round(pivot.y).toLocaleString('en-US') + ' m  ·  ' + (distance < 1000 ? Math.round(distance) + ' m' : (distance / 1000).toFixed(1) + ' km') + ' view'
  }
}
