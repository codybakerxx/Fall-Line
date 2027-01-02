import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'

// What riders leave in the snow, and what they throw up out of it.
//
// A track is a ribbon laid over the ground that only makes it lighter or
// darker: across its width it knows how deep the groove is and how high the
// snow is piled beside it, and lights that slope with the sun. So it sits in
// whatever snow is under it, groomed or deep.
const { hypot, max } = Math
const ACROSS = [-1, 1]

function ribbonMaterial() {
  return new T.ShaderMaterial({
    uniforms: { ...air },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.CustomBlending,
    // Twice the product: a half leaves the snow as it is.
    blendSrc: T.DstColorFactor,
    blendDst: T.SrcColorFactor,
    blendEquation: T.AddEquation,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
    vertexShader: `
      attribute vec3 lie;attribute vec4 mark;varying vec3 P,N;varying vec4 m;varying float far;
      void main(){
        P=position;N=lie;m=mark;far=distance(P,cameraPosition);
        // Towards the eye by a little, so that coarser ground far off cannot hide it.
        vec3 p=P+normalize(cameraPosition-P)*min(far*.5,.05+far*.012);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    // mark: across (-1 to 1), metres along, how deep (0 to 1), how wide in metres, and 10 more for a pair of skis.
    fragmentShader: `
      varying vec3 P,N;varying vec4 m;varying float far;${airGLSL}
      // The shape across: a flat floor, a wall on either hand, and what was thrown out of it lying on top.
      float groove(float c){float a=abs(c);return -(1.-smoothstep(.36,.66,a))+.55*smoothstep(.44,.70,a)*(1.-smoothstep(.72,1.,a));}
      float pair(float c){float a=abs(abs(c)-.45)/.45;return -.8*(1.-smoothstep(.26,.62,a))+.3*smoothstep(.3,.62,a)*(1.-smoothstep(.64,1.,a));}
      float shape(float c,float k){return k>.5?pair(c):groove(c);}
      float lumps(vec2 q){return texture2D(drift,q*.21).a*.45+texture2D(drift,mat2(.8,.6,-.6,.8)*q*.83).g*.35+texture2D(drift,mat2(.6,-.8,.8,.6)*q*2.3).a*.20-.5;}
      void main(){
        float fade=1.-smoothstep(260.,520.,far);if(fade*m.z<.01)discard;
        float kind=step(5.,m.w),wide=m.w-10.*kind,powder=smoothstep(.62,1.,m.z);
        vec3 n=normalize(N);
        // Which way across is, from the ribbon itself.
        vec3 px=dFdx(P),py=dFdy(P);float cx=dFdx(m.x),cy=dFdy(m.x);vec3 a=px*cx+py*cy,side=normalize(a-n*dot(a,n)+1e-6),along=cross(n,side);
        // Metres: half the ribbon, how deep it is cut, and one step for a slope.
        float W=max(.01,wide*.5),D=mix(mix(.006,.021,smoothstep(.12,.6,m.z)),.09,powder)*mix(1.,.52,kind),e=max(.03,far*.0022);
        float near_=1.-smoothstep(18.,70.,far),q0=lumps(P.xz),qa=lumps(P.xz+side.xz*e),qb=lumps(P.xz+along.xz*e);
        float ragged=mix(.16,.60,powder)*near_*mix(1.,.58,kind),c0=m.x+q0*ragged,ca=m.x+e/W+qa*ragged,cb=m.x+qb*ragged;
        float loose=mix(.27,.61,powder)*near_;
        float h0=shape(c0,kind)+q0*loose*(1.-smoothstep(.6,1.,abs(m.x))),ha=shape(ca,kind)+qa*loose*(1.-smoothstep(.6,1.,abs(m.x))),hb=shape(cb,kind)+qb*loose*(1.-smoothstep(.6,1.,abs(m.x)));
        float soften=1./(1.+e*e*30.);
        vec3 d=normalize(n-(side*(ha-h0)+along*(hb-h0))*D/e*soften);
        vec3 s=siteLight(P.xz);
        float level=max(dot(n,sunDir),.10),now=max(dot(d,sunDir),0.);
        // The wall towards the sun keeps it off the floor.
        float lean=dot(sunDir,side)/max(dot(sunDir,n),.12),dark=0.;
        for(int i=1;i<3;i++){float t=.13*float(i)*(.35+wide);dark=max(dark,smoothstep(0.,mix(.06,.14,powder),(shape(c0+sign(lean)*t/W,kind)-shape(c0,kind))*D-t/max(abs(lean),.05)));}
        now*=1.-dark*mix(.5,.55,powder);
        float open=clamp(1.+shape(c0,kind)*mix(.087,.13,powder)+q0*.3*near_,.5,1.2)*(.80+.20*d.y);
        float sunny=.29*s.x,lit=(1.-sunny)*open+sunny*min(now/level,1.75);
        lit=mix(1.,lit,fade*(1.-smoothstep(.78,1.,abs(m.x)))*smoothstep(0.,.56,m.z));
        // Shade in the snow is blue.
        vec3 k=lit<1.?pow(vec3(max(lit,.66)),vec3(1.14,1.03,.88)):vec3(lit);
        gl_FragColor=vec4(clamp(k*.5,0.,1.),1.);
      }`,
  })
}
const CROSS = ACROSS.length

// A frame may run several simulation ticks, or skip drawing an invisible
// object. Preserve unconsumed changes until Three uploads them. Sequential
// writes to a ring make at most two spans, one on each side of the wrap.
function changed(a, start, count) {
  const spans = a.updateRanges
  let end = start + count
  for (let i = spans.length - 1; i >= 0; i--) {
    const b = spans[i]
    if (b.start > end || b.start + b.count < start) continue
    if (spans.length === 1 || b.start <= start && end <= b.start + b.count) {
      const stop = Math.max(end, b.start + b.count)
      b.start = Math.min(start, b.start)
      b.count = stop - b.start
      return
    }
    start = Math.min(start, b.start)
    end = Math.max(end, b.start + b.count)
    spans.splice(i, 1)
  }
  a.addUpdateRange(start, end - start)
}

// A growing track for whoever is alive, or a finished one laid at once.
export class Track {
  constructor(size, material, tile = false) {
    this.size = size
    this.n = 0
    this.total = 0
    this.tile = tile
    this.tipValues = new Float64Array(11)
    const g = (this.geometry = new T.BufferGeometry())
    this.at = new T.BufferAttribute(new Float32Array(size * CROSS * 3), 3)
    this.lie = new T.BufferAttribute(new Float32Array(size * CROSS * 3), 3)
    this.mark = new T.BufferAttribute(new Float32Array(size * CROSS * 4), 4)
    for (const a of [this.at, this.lie, this.mark]) a.setUsage(T.DynamicDrawUsage)
    g.setAttribute('position', this.at)
    g.setAttribute('lie', this.lie)
    g.setAttribute('mark', this.mark)
    const index = []
    // Repeat only the indices so a single open strip can cross the end of
    // the vertex buffer. Never draw from the live tip back to the oldest row.
    for (let i = 0; !tile && i < 2 * size - 2; i++) {
      const j = (i + 1) % size,
        a = (i % size) * CROSS,
        b = j * CROSS
      index.push(a, b, a + 1, a + 1, b, b + 1)
    }
    const Index = size * CROSS > 65535 ? Uint32Array : Uint16Array
    g.setIndex(new T.BufferAttribute(new Index(tile ? size * 6 : index), 1))
    g.setDrawRange(0, 0)
    this.mesh = new T.Mesh(g, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.last = null
    this.run = 0
  }
  // Another cross-section: where, which way on, how wide, how deep. A depth of
  // nothing leaves a gap.
  add(x, y, z, dx, dz, nx, ny, nz, wide, deep, kind = 0) {
    // A snow tile can contain independent ribbons. Only index adjacent
    // sections on the same line, never a bridge between two riders.
    if (this.tile && this.last) {
      const a = (this.n - 1) * CROSS, b = a + CROSS, g = this.geometry
      const k = g.drawRange.count
      g.index.setXYZ(k, a, b, a + 1)
      g.index.setXYZ(k + 3, a + 1, b, b + 1)
      changed(g.index, k, 6)
      g.drawRange.count += 6
    }
    if (this.last) this.run += hypot(x - this.last[0], z - this.last[2])
    this.last ??= [0, 0, 0]
    this.last[0] = x
    this.last[1] = y
    this.last[2] = z
    this.section(this.n, x, y, z, dx, dz, nx, ny, nz, wide, deep, kind, this.run)
    this.n = (this.n + 1) % this.size
    this.total++
    if (!this.tile && this.total >= this.size) {
      const oldest = (this.n + 1) % this.size
      for (let k = 0; k < CROSS; k++) this.mark.setZ(oldest * CROSS + k, 0)
      changed(this.mark, oldest * CROSS * 4, CROSS * 4)
    }
    this.ahead = false
    this.dirty = true
  }
  // Where the board is now. The next one to be added takes its place.
  tip(x, y, z, dx, dz, nx, ny, nz, wide, deep, kind = 0) {
    if (!this.last) return
    const a = this.tipValues
    if (this.ahead && a[0] === x && a[1] === y && a[2] === z && a[3] === dx && a[4] === dz &&
        a[5] === nx && a[6] === ny && a[7] === nz && a[8] === wide && a[9] === deep && a[10] === kind) return
    a[0] = x
    a[1] = y
    a[2] = z
    a[3] = dx
    a[4] = dz
    a[5] = nx
    a[6] = ny
    a[7] = nz
    a[8] = wide
    a[9] = deep
    a[10] = kind
    this.section(this.n, x, y, z, dx, dz, nx, ny, nz, wide, deep, kind, this.run + hypot(x - this.last[0], z - this.last[2]))
    this.dirty = this.ahead = true
  }
  section(i, x, y, z, dx, dz, nx, ny, nz, wide, deep, kind, run) {
    // Across, in the plane of the snow.
    let sx = -dz * ny,
      sy = dz * nx - dx * nz,
      sz = dx * ny
    const l = hypot(sx, sy, sz) || 1
    for (let k = 0; k < CROSS; k++) {
      const c = ACROSS[k]
      const v = i * CROSS + k,
        w = (c * wide) / 2 / l
      this.at.setXYZ(v, x + sx * w, y + sy * w + 0.012, z + sz * w)
      this.lie.setXYZ(v, nx, ny, nz)
      this.mark.setXYZW(v, c, run, deep, wide + 10 * kind)
    }
    changed(this.at, i * CROSS * 3, CROSS * 3)
    changed(this.lie, i * CROSS * 3, CROSS * 3)
    changed(this.mark, i * CROSS * 4, CROSS * 4)
  }
  flush() {
    if (!this.dirty) return
    for (const a of [this.at, this.lie, this.mark]) a.needsUpdate = true
    const rows = Math.min(this.total, this.size - 1)
    const start = (this.n + this.size - rows) % this.size
    if (this.tile) this.geometry.index.needsUpdate = true
    else this.geometry.setDrawRange(start * 6, max(0, rows - (this.ahead ? 0 : 1)) * 6)
    this.dirty = false
  }
  clear() {
    this.n = this.total = this.run = 0
    this.ahead = false
    this.last = null
    this.geometry.setDrawRange(0, 0)
    for (const a of [this.at, this.lie, this.mark, this.geometry.index]) a.clearUpdateRanges()
    this.dirty = false
  }
}

// Pool short, disconnected strips in local snow tiles. A returning camera
// can reuse a hidden tile until its slot is needed elsewhere. The closest
// unfinished tile gets one more stretch per frame.
export function remoteTracks(scene, ink, segments, rows, capacity, lay) {
  const tiles = [], recent = new Map(), slots = [], per = 4
  for (const b of segments) {
    const key = Math.floor(b.x / 260) + ',' + Math.floor(b.z / 260)
    let tile = recent.get(key)
    if (!tile || tile.bits.length === per) {
      tile = { bits: [], slot: null }
      tiles.push(tile)
      recent.set(key, tile)
    }
    tile.bits.push(b)
  }
  let frame = 0
  return (eye, range) => {
    let best = null, nearest = range * range
    frame++
    for (const tile of tiles) {
      let d = Infinity
      if (range) for (const b of tile.bits)
        d = Math.min(d, (b.x - eye.x) ** 2 + (b.y - eye.y) ** 2 + (b.z - eye.z) ** 2)
      const slot = tile.slot
      if (slot) {
        slot.track.mesh.visible = d < range * range
        if (slot.track.mesh.visible) slot.seen = frame
        if (slot.n === tile.bits.length) continue
      }
      if (d < nearest) {
        nearest = d
        best = tile
      }
    }
    if (!best) return
    let slot = best.slot
    if (!slot) {
      if (slots.length < capacity) {
        slot = { track: new Track(per * rows, ink, true) }
        slots.push(slot)
        scene.add(slot.track.mesh)
      } else {
        for (const s of slots) if (s.seen < frame && (!slot || s.seen < slot.seen)) slot = s
        if (!slot) return
        slot.owner.slot = null
        slot.track.clear()
      }
      best.slot = slot
      slot.owner = best
      slot.n = 0
      slot.seen = frame
      slot.track.mesh.visible = true
    }
    const track = slot.track
    track.last = null
    track.run = 0
    lay(best.bits[slot.n++], track)
    track.flush()
  }
}

// Powder in the air. Every grain knows when and where it was thrown and how
// fast; the rest happens on the graphics card.
export function spray(count, { soil = false } = {}) {
  const g = new T.BufferGeometry(),
    at = new T.BufferAttribute(new Float32Array(count * 4), 4),
    go = new T.BufferAttribute(new Float32Array(count * 4), 4)
  at.setUsage(T.DynamicDrawUsage)
  go.setUsage(T.DynamicDrawUsage)
  for (let i = 0; i < count; i++) at.array[i * 4 + 3] = -99
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3))
  g.setAttribute('at', at)
  g.setAttribute('go', go)
  const uniforms = { ...air, now: { value: 0 }, tall: { value: 1 } }
  const mesh = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec4 at,go;uniform float now,tall;
        varying float see,grain,old;varying vec3 run,light,ambient;varying vec2 seed;
        ${airGLSL}
        void main(){
          float t=now-at.w,big=go.w;
          seed=fract(at.xz*vec2(.317,.709)+go.zx*vec2(.47,.23));
          float life=(.48+.62*big)*(.88+.32*seed.x);
          if(t<0.||t>life){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
          // A dense jet of grains breaks into rolling sheets of spindrift.
          // The drag and eddies are tied to a parcel for its whole life.
          float u=t/life,mist=smoothstep(.28,.45,big);
          float drag=mix(.84,2.6+seed.y*1.8,mist);
          float velocity=exp(-drag*t),travel=(1.-velocity)/drag;
          // Linear drag with gravity. The finer suspended snow settles slowly.
          float gravity=mix(9.81,3.8,mist);
          vec3 p=at.xyz+go.xyz*travel;
          float curl=sin(seed.y*6.283+u*5.);
          p.y-=gravity*(t-travel)/drag;
          p+=vec3(.46+.38*curl,.24*curl,.16+.32*cos(seed.x*6.283+u*4.))*t*t*mist;
          old=u;grain=mist;
          // Every fragment of a grain shares its location and lighting.
          light=sunColor*siteLight(p.xz).x*cloudShade(p);
          ambient=skyColor;
          if(late.y>.02||headAt.w>.01)ambient+=.8*lampLight(p,vec3(0.,1.,0.));
          vec4 v=viewMatrix*vec4(p,1.);
          vec3 w=mat3(viewMatrix)*(go.xyz*velocity-vec3(0.,gravity*travel,0.));
          // Align a sheet with its initial ejection, then let it roll.
          vec2 dir=vec2(w.x,-w.y);
          dir.y-=mist*gravity*travel;
          float roll=(seed.x-.5)*(.40+1.8*u)*mist,cs=cos(roll),sn=sin(roll);
          run.xy=mat2(cs,sn,-sn,cs)*normalize(dir+vec2(1e-4));
          run.z=smoothstep(.7,6.,length(w.xy))*(1.-u);
          gl_Position=projectionMatrix*v;
          float size=mix((.014+.104*big)*(.74+.50*seed.y)*(1.+.76*run.z),
            big*(.36+1.43*sqrt(u))*(.86+.38*seed.y),mist);
          float d=max(.25,-v.z),px=size*projectionMatrix[1][1]*tall*.5/d;
          gl_PointSize=clamp(px,1.,tall*${count <= 900 ? '.105' : '.155'});
          see=smoothstep(0.,.04,u)*pow(1.-u,1.32)*min(1.,px)*smoothstep(.8,2.35,d);
          see*=mix(1.,smoothstep(.08,.60,px),smoothstep(26.,70.,d));
          if(see<.005)gl_Position=vec4(2.,2.,2.,1.);
        }`,
      fragmentShader: `varying float see,grain,old;varying vec3 run,light,ambient;varying vec2 seed;
        uniform sampler2D drift;
        void main(){
          vec2 q=gl_PointCoord*2.-1.;
          float along=dot(q,run.xy),aside=dot(q,vec2(-run.y,run.x));
          float a,n=.5;
          if(grain<.08) {
            // Coarse crystals catch the sun. Streak only as far as the
            // ejection speed warrants, keeping the tip of the ski clear.
            vec2 fleck=vec2(along,aside*(1.+2.45*run.z));
            a=see*(1.-smoothstep(.22,1.,dot(fleck,fleck)))*(.64+.36*seed.y);
          } else {
            // Break the edges of each thin, curling veil, not just its
            // brightness. Advect the two scales at slightly different rates.
            vec2 sheet=vec2(along,aside*(1.28+.76*run.z+.46*seed.x));
            if(abs(sheet.y)>1.34||dot(q,q)>=1.)discard;
            vec2 uv=sheet*vec2(.38,.61)+seed;
            vec4 eddy=texture2D(drift,uv+vec2(-.12,.06)*old)-.5;
            vec4 dust=texture2D(drift,uv.yx*2.6+eddy.gb*.22+old*.16)-.5;
            sheet.y+=.17*(along*along-.30)+.77*eddy.g+.34*dust.a;
            float veil=max(0.,1.-dot(sheet,sheet));
            n=.5+1.1*eddy.a+.93*dust.b;
            float wisps=smoothstep(.37,.77,n+.18*veil-.10*old);
            float taper=max(0.,1.-dot(q,q));
            // Fade the trailing skirt before it cuts through the slope.
            // The heavier flecks retain their sharp, fast streaks.
            float skirt=1.-smoothstep(.01,.78,q.y);
            a=see*(.045+.64*wisps)*veil*taper*skirt*(1.-.37*along);
          }
          if(a<.005)discard;
          float up=.52-.42*q.y,glint=mix(1.34+.69*seed.x,.78,grain);
          vec3 c=ambient*(.68+.54*up)+light*glint*(.08+.69*up+.32*n);
          ${soil ? `// Gravel is dark and opaque, suspended fines catch the light.
          c*=mix(vec3(.16,.088,.042),vec3(.59,.40,.24),grain);
          c*=.63+.7*seed.x;
          a*=mix(1.,.72,grain);` : ''}
          gl_FragColor=vec4(c,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = 7
  mesh.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget()
    uniforms.tall.value = target ? target.height : renderer.domElement.height
  }
  let next = 0,
    filled = 0,
    firstPuff = Infinity,
    lastPuff = -Infinity,
    dirty = false
  return {
    mesh,
    puff(time, x, y, z, vx, vy, vz, big) {
      firstPuff = Math.min(firstPuff, time)
      lastPuff = Math.max(time, lastPuff)
      at.setXYZW(next, x, y, z, time)
      go.setXYZW(next, vx, vy, vz, big)
      changed(at, next * 4, 4)
      changed(go, next * 4, 4)
      filled = Math.min(count, filled + 1)
      next = (next + 1) % count
      dirty = true
    },
    clear() {
      next = filled = 0
      firstPuff = Infinity
      lastPuff = -Infinity
      dirty = false
      at.clearUpdateRanges()
      go.clearUpdateRanges()
      mesh.visible = false
      g.setDrawRange(0, 0)
    },
    update(time) {
      // The longest-lived veil in the shader settles within 1.32 s.
      mesh.visible = time >= firstPuff && time - lastPuff < 1.35
      if (!mesh.visible) return
      uniforms.now.value = time
      if (dirty) {
        at.needsUpdate = go.needsUpdate = true
        g.setDrawRange(0, filled)
        dirty = false
      }
    },
  }
}
export { ribbonMaterial }
