import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { X0, Z0, SPAN, DEEP, clamp } from './world.js'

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
    focus: { value: 1 }, clip: { value: new T.Vector2() },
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
    uniform float focus;
    void main(){
      float z=texture2D(depth,st).r;
      float dist=clip.x/(1.-z*(1.-clip.x/clip.y));
      float blur=smoothstep(.12,.55,abs(log(max(.001,dist/focus))))*smoothstep(8.,85.,focus);
      vec3 rgb=texture2D(picture,st).rgb;
      if(blur>.03){
        vec3 sum=rgb*2.;
        for(int i=0;i<10;i++){
          float a=float(i)*2.39996;
          sum+=texture2D(picture,st+stepSize*vec2(cos(a),sin(a))*sqrt(float(i)+.5)*blur).rgb;
        }
        rgb=sum/12.;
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
    draw(focus) {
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
  constructor(el, renderer, scene, camera, surface, show) {
    Object.assign(this, { el, renderer, scene, camera, surface, show })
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
    this.display.release()
    this.display = null
    this.fingers.clear()
    this.el.hidden = true
    const aspect = this.camera.aspect
    this.camera.copy(this.saved)
    this.camera.aspect = aspect
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
  }
  focus(x, z, y, range) {
    this.pivot.set(x, y ?? this.surface(x,z) + 1, z)
    this.range = clamp(range, 2, 14500)
    this.dirty = 3
  }
  rotate(dx, dy) {
    this.turn -= dx * .008
    this.elevation = clamp(this.elevation + dy * .006, -1.35, Math.PI / 2 - .002)
    this.dirty = 2
  }
  pan(dx, dy) {
    const p = this.pivot, k = this.scale, clearance = Math.max(1, p.y - this.surface(p.x, p.z))
    const a = Math.cos(this.turn), b = Math.sin(this.turn)
    const side = -dx * k, fwd = dy * k / Math.max(.4, Math.sin(this.elevation))
    p.x = clamp(p.x + side * a + fwd * b, X0 + 2, X0 + SPAN - 2)
    p.z = clamp(p.z + side * b - fwd * a, Z0 + 2, Z0 + DEEP - 2)
    p.y = this.surface(p.x, p.z) + clearance
    this.dirty = 2
  }
  zoom(k, at) {
    const before = this.range
    this.range = clamp(before * k, 2, 14500)
    if (at && k < 1) this.pivot.lerp(at, 1 - this.range / before)
    this.dirty = 2
  }
  hit(x, y) {
    return this.display?.hit(x / this.el.clientWidth, 1 - y / this.el.clientHeight)
  }
  bind() {
    const { el, fingers } = this
    el.oncontextmenu = e => e.preventDefault()
    el.onpointerdown = e => {
      el.setPointerCapture(e.pointerId)
      fingers.set(e.pointerId, [e.clientX, e.clientY])
      this.travel = fingers.size === 1 ? 0 : Infinity
      if (fingers.size === 2) {
        const [a, b] = [...fingers.values()]
        this.anchor = this.hit((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
      }
    }
    el.onpointermove = e => {
      const old = fingers.get(e.pointerId)
      if (!old) return
      const x = e.clientX, y = e.clientY, dx = x - old[0], dy = y - old[1]
      this.travel += Math.hypot(dx, dy)
      if (fingers.size === 1) {
        if (e.shiftKey || e.buttons & 2) this.pan(dx,dy)
        else if (this.travel > 3) this.rotate(dx,dy)
      } else if (fingers.size === 2) {
        const [u,v] = [...fingers.entries()].find(([id]) => id !== e.pointerId)[1]
        const a = Math.hypot(old[0]-u,old[1]-v), b = Math.hypot(x-u,y-v)
        if (Math.min(a,b) > 10) {
          const change = Math.atan2(y-v,x-u) - Math.atan2(old[1]-v,old[0]-u)
          this.turn -= Math.atan2(Math.sin(change),Math.cos(change))
          this.zoom(a / b, this.anchor)
        }
        this.pan(dx * .5, dy * .5)
      }
      fingers.set(e.pointerId,[x,y])
    }
    el.onpointerup = e => {
      if (!fingers.delete(e.pointerId) || this.travel > 5) return
      const hit = this.hit(e.clientX, e.clientY)
      if (hit) {
        this.pivot.copy(hit)
        this.zoom(.74)
      }
    }
    el.onlostpointercapture = el.onpointercancel = e => fingers.delete(e.pointerId)
    el.addEventListener('wheel', e => {
      e.preventDefault()
      this.zoom(Math.exp(clamp(e.deltaY,-170,170)*.0028), this.hit(e.clientX, e.clientY))
    }, { passive: false })
    for (const event of ['pointerdown','pointermove','pointerup','pointercancel','wheel'])
      el.addEventListener(event, e => e.stopPropagation())
  }
  draw(force = false) {
    const { camera, pivot, el, range } = this
    const size = el.clientWidth + '/' + el.clientHeight
    if (!force && this.size === size && !this.dirty) return
    this.dirty = Math.max(0, this.dirty - 1)
    this.size = size
    const a = Math.cos(this.turn), b = Math.sin(this.turn)
    let angle = this.elevation
    // Raise the view over intervening terrain without pulling the pivot
    // away from the selected building, rider or balloon.
    for (let i = 1; i <= 24; i++) {
      const d = i * range / 24
      const rise = this.surface(pivot.x - b * d, pivot.z + a * d) - pivot.y + Math.min(d * .16, 1.5)
      angle = Math.max(angle, Math.min(Math.acos((i - 1) / 24), Math.atan2(rise, d)))
    }
    const back = range * Math.cos(angle)
    camera.position.set(pivot.x - b * back, pivot.y + range * Math.sin(angle), pivot.z + a * back)
    camera.position.y = Math.max(camera.position.y, this.surface(camera.position.x, camera.position.z) + .55)
    camera.up.set(0,1,0)
    camera.lookAt(pivot)
    camera.fov = 36 + 14 * clamp(1 - camera.aspect)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.scale = 2 * range * Math.tan(camera.fov * Math.PI / 360) / el.clientHeight
    this.show(pivot, () => this.display.draw(range))
    el.parentElement.style.setProperty('--north', -this.turn + 'rad')
    el.querySelector('output').textContent = Math.round(pivot.y).toLocaleString('en-US') + ' m  ·  ' + (range < 1000 ? Math.round(range) + ' m' : (range / 1000).toFixed(1) + ' km') + ' view'
  }
}
