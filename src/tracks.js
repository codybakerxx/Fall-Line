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
      float groove(float c){float a=abs(c);return -smoothstep(.66,.36,a)+.55*smoothstep(.44,.70,a)*smoothstep(1.,.72,a);}
      float pair(float c){float a=abs(abs(c)-.45)/.45;return -.8*smoothstep(.62,.26,a)+.3*smoothstep(.3,.62,a)*smoothstep(1.,.64,a);}
      float shape(float c,float k){return k>.5?pair(c):groove(c);}
      float lumps(vec2 q){return texture2D(drift,q*.21).a*.45+texture2D(drift,mat2(.8,.6,-.6,.8)*q*.83).g*.35+texture2D(drift,mat2(.6,-.8,.8,.6)*q*2.3).a*.20-.5;}
      void main(){
        float fade=1.-smoothstep(260.,520.,far);if(fade*m.z<.01)discard;
        float kind=step(5.,m.w),wide=m.w-10.*kind,powder=smoothstep(.62,1.,m.z);
        vec3 n=normalize(N);
        // Which way across is, from the ribbon itself.
        vec3 px=dFdx(P),py=dFdy(P);float cx=dFdx(m.x),cy=dFdy(m.x);vec3 a=px*cx+py*cy,side=normalize(a-n*dot(a,n)+1e-6),along=cross(n,side);
        // Metres: half the ribbon, how deep it is cut, and one step for a slope.
        float W=wide*.5,D=mix(mix(.007,.028,smoothstep(.12,.6,m.z)),.21,powder)*mix(1.,.8,kind),e=max(.03,far*.0022);
        float near_=1.-smoothstep(18.,70.,far),q0=lumps(P.xz),qa=lumps(P.xz+side.xz*e),qb=lumps(P.xz+along.xz*e);
        float ragged=mix(.16,.52,powder)*near_,c0=m.x+q0*ragged,ca=m.x+e/W+qa*ragged,cb=m.x+qb*ragged;
        float loose=mix(.5,.95,powder)*near_;
        float h0=shape(c0,kind)+q0*loose*smoothstep(1.,.6,abs(m.x)),ha=shape(ca,kind)+qa*loose*smoothstep(1.,.6,abs(m.x)),hb=shape(cb,kind)+qb*loose*smoothstep(1.,.6,abs(m.x));
        float soften=1./(1.+e*e*30.);
        vec3 d=normalize(n-(side*(ha-h0)+along*(hb-h0))*D/e*soften);
        vec3 s=siteLight(P.xz);
        float level=max(dot(n,sunDir),.10),now=max(dot(d,sunDir),0.);
        // The wall towards the sun keeps it off the floor.
        float lean=dot(sunDir,side)/max(dot(sunDir,n),.12),dark=0.;
        for(int i=1;i<3;i++){float t=.13*float(i)*(.35+wide);dark=max(dark,smoothstep(0.,mix(.06,.14,powder),(shape(c0+sign(lean)*t/W,kind)-shape(c0,kind))*D-t/max(abs(lean),.05)));}
        now*=1.-dark*mix(.5,.55,powder);
        float open=clamp(1.+shape(c0,kind)*mix(.12,.17,powder)+q0*.3*near_,.5,1.2)*(.80+.20*d.y);
        float sunny=.47*s.x,lit=(1.-sunny)*open+sunny*min(now/level,1.75);
        lit=mix(1.,lit,fade*smoothstep(1.,.88,abs(m.x))*min(1.,m.z*3.2));
        // Shade in the snow is blue.
        vec3 k=lit<1.?pow(vec3(max(lit,.02)),vec3(1.14,1.03,.88)):vec3(lit);
        gl_FragColor=vec4(clamp(k*.5,0.,1.),1.);
      }`,
  })
}
const CROSS = ACROSS.length

// A growing track for whoever is alive, or a finished one laid at once.
export class Track {
  constructor(size, material) {
    this.size = size
    this.n = 0
    this.total = 0
    const g = (this.geometry = new T.BufferGeometry())
    this.at = new T.BufferAttribute(new Float32Array(size * CROSS * 3), 3)
    this.lie = new T.BufferAttribute(new Float32Array(size * CROSS * 3), 3)
    this.mark = new T.BufferAttribute(new Float32Array(size * CROSS * 4), 4)
    for (const a of [this.at, this.lie, this.mark]) a.setUsage(T.DynamicDrawUsage)
    g.setAttribute('position', this.at)
    g.setAttribute('lie', this.lie)
    g.setAttribute('mark', this.mark)
    const index = []
    for (let i = 0; i < size; i++) {
      const j = (i + 1) % size,
        a = i * CROSS,
        b = j * CROSS
      index.push(a, b, a + 1, a + 1, b, b + 1)
    }
    g.setIndex(size * CROSS > 65535 ? new T.Uint32BufferAttribute(index, 1) : new T.Uint16BufferAttribute(index, 1))
    this.mesh = new T.Mesh(g, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.last = null
    this.run = 0
  }
  // Another cross-section: where, which way on, how wide, how deep. A depth of
  // nothing leaves a gap.
  add(x, y, z, dx, dz, nx, ny, nz, wide, deep, kind = 0) {
    if (this.last) this.run += hypot(x - this.last[0], z - this.last[2])
    this.last = [x, y, z]
    this.section(this.n, x, y, z, dx, dz, nx, ny, nz, wide, deep, kind, this.run)
    this.n = (this.n + 1) % this.size
    this.total++
    this.close(x, y, z, dx, dz, nx, ny, nz, wide)
  }
  // Where the board is now. The next one to be added takes its place.
  tip(x, y, z, dx, dz, nx, ny, nz, wide, deep, kind = 0) {
    if (!this.last) return
    this.section(this.n, x, y, z, dx, dz, nx, ny, nz, wide, deep, kind, this.run + hypot(x - this.last[0], z - this.last[2]))
    this.dirty = this.ahead = true
  }
  // Nothing may join the newest piece to the oldest: a piece of no length, and
  // then one without depth.
  close(x, y, z, dx, dz, nx, ny, nz, wide) {
    this.section(this.n, x, y, z, dx, dz, nx, ny, nz, wide, 0, 0, this.run)
    const j = (this.n + 1) % this.size
    for (let k = 0; k < CROSS; k++) this.mark.setZ(j * CROSS + k, 0)
    this.ahead = false
    this.dirty = true
  }
  section(i, x, y, z, dx, dz, nx, ny, nz, wide, deep, kind, run) {
    // Across, in the plane of the snow.
    let sx = -dz * ny,
      sy = dz * nx - dx * nz,
      sz = dx * ny
    const l = hypot(sx, sy, sz) || 1
    ACROSS.forEach((c, k) => {
      const v = i * CROSS + k,
        w = (c * wide) / 2 / l
      this.at.setXYZ(v, x + sx * w, y + sy * w + 0.012, z + sz * w)
      this.lie.setXYZ(v, nx, ny, nz)
      this.mark.setXYZW(v, c, run, deep, wide + 10 * kind)
    })
  }
  flush() {
    if (!this.dirty) return
    for (const a of [this.at, this.lie, this.mark]) a.needsUpdate = true
    // Only as far as it has got.
    this.geometry.setDrawRange(0, this.total >= this.size - 2 ? this.size * 6 : max(0, this.total - (this.ahead ? 0 : 1)) * 6)
    this.dirty = false
  }
  clear() {
    this.n = this.total = this.run = 0
    this.last = null
    this.mark.array.fill(0)
    this.dirty = true
    this.flush()
  }
}

// Powder in the air. Every grain knows when and where it was thrown and how
// fast; the rest happens on the graphics card.
export function spray(count) {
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
      vertexShader: `attribute vec4 at,go;uniform float now,tall;varying float see,grain,old;varying vec3 P;varying vec3 run;
        void main(){
          float t=now-at.w,big=go.w,life=.55+1.1*big;if(t<0.||t>life){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}
          float u=t/life,drag=2.6-1.2*big;old=u;
          vec3 p=at.xyz+go.xyz*(1.-exp(-drag*t))/drag;p.y-=mix(3.4,1.1,big)*t*t;p.xz+=vec2(.8,.35)*t*t*big;
          P=p;vec4 v=viewMatrix*vec4(p,1.);
          // Which way it flies across the picture, and how fast still: a plume is drawn out along that.
          vec3 w=mat3(viewMatrix)*(go.xyz*exp(-drag*t)-vec3(0.,2.*t,0.));run=vec3(normalize(vec2(w.x,-w.y)+1e-4),smoothstep(.6,4.,length(w.xy))*big);float d=length(v.xyz);
          gl_Position=projectionMatrix*v;float size=mix(.05,1.15,big*big)*(.50+2.3*u*big);
          float px=size*projectionMatrix[1][1]*tall*.5/max(d,.3);gl_PointSize=clamp(px,1.,tall*.22);
          see=smoothstep(0.,.06,u)*pow(1.-u,1.3)*mix(.95,.92,big)*min(1.,px)*smoothstep(.4,1.6,d);grain=big;
        }`,
      fragmentShader: `varying float see,grain,old;varying vec3 P,run;${airGLSL}
        void main(){vec2 q=gl_PointCoord*2.-1.;float along=dot(q,run.xy),aside=dot(q,vec2(-run.y,run.x)),r=length(vec2(along,aside*(1.+1.9*run.z)));if(r>1.)discard;
          vec2 k=mix(q,vec2(along*.45,aside*1.6),run.z),o=vec2(fract(P.x*.37+P.z*.11),fract(P.z*.29));float n=texture2D(drift,k*.10+o).a*.45+texture2D(drift,k*.27+o.yx).b*.35+texture2D(drift,k*.62-o).g*.30-.05,soft=pow(max(1.-r*r,0.),1.5),up=.5-.5*q.y;
          float a=see*mix(1.-smoothstep(.5,1.,r),soft*mix(smoothstep(.34,.86,n+soft*.36)*1.25,.42+.5*n,smoothstep(.12,.7,old)),grain);if(a<.01)discard;
          // Lit from above, blue underneath.
          vec3 s=siteLight(P.xz),c=vec3(.95,.98,1.02)*(skyColor*mix(.46,1.15,up)+sunColor*s.x*cloudShade(P)*mix(.16,1.02,up*(.45+1.1*n)));
          if(late.y>.02||headAt.w>.01)c+=.9*lampLight(P,vec3(0.,1.,0.))*(.55+.45*up);
          gl_FragColor=vec4(haze(c,P,cameraPosition),a);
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
    dirty = false
  return {
    mesh,
    puff(time, x, y, z, vx, vy, vz, big) {
      at.setXYZW(next, x, y, z, time)
      go.setXYZW(next, vx, vy, vz, big)
      next = (next + 1) % count
      dirty = true
    },
    update(time) {
      uniforms.now.value = time
      if (dirty) at.needsUpdate = go.needsUpdate = true
      dirty = false
    },
  }
}
export { ribbonMaterial }
