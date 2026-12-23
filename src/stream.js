import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'

// The mountain stream: a ribbon that hugs its bed, foams where it steepens
// and hangs as a veil where the ground drops away. The pattern rides on
// travel time, not distance, so fast and slow water never shear apart.
export function planStream(points, world) {
  const p = [],
    skin = [],
    index = [],
    falls = []
  let time = 0,
    level = Infinity
  const heights = points.map(([x, z]) => (level = Math.min(level - 0.01, world.height(x, z) + 0.35)))
  const across = [-1, -0.6, 0, 0.6, 1]
  let open = null
  for (let i = 0; i < points.length; i++) {
    const [x, z, half] = points[i],
      a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)]
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = -(b[1] - a[1]) / L,
      nz = (b[0] - a[0]) / L
    const drop = (heights[Math.max(0, i - 1)] - heights[Math.min(points.length - 1, i + 1)]) / L
    if (i) time += Math.hypot(x - points[i - 1][0], z - points[i - 1][1], heights[i] - heights[i - 1]) / (1.6 + 9 * Math.min(1.3, Math.sqrt(Math.max(0, drop))))
    if (drop > 1.5) {
      open ??= { x, z, top: heights[i], half }
      open.foot = [x, heights[i], z]
      open.to = heights[i]
    } else if (open) {
      if (open.top - open.to > 14) falls.push(open)
      open = null
    }
    for (const u of across) {
      const vx = x + nx * u * half,
        vz = z + nz * u * half
      const ground = world.height(vx, vz)
      // Near the edges the water meets the bank; it never floats beside it.
      const y = Math.max(heights[i], ground + 0.06) * (Math.abs(u) > 0.9 ? 0 : 1) + (Math.abs(u) > 0.9 ? ground - 0.25 : 0)
      p.push(vx, Math.abs(u) > 0.9 ? Math.min(y, heights[i] + 0.9) : Math.min(y, heights[i] + 1.4) + (u ? 0.04 : 0.1), vz)
      skin.push(u, time, Math.min(1, Math.max(0, drop)), half)
    }
    if (i)
      for (let k = 0; k < 4; k++) {
        const c = i * 5 + k
        index.push(c - 5, c, c - 4, c - 4, c, c + 1)
      }
  }
  return { p, skin, index, falls }
}
export function addStream(scene, world, points) {
  const plan = planStream(points, world),
    g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(plan.p, 3))
  g.setAttribute('skin', new T.Float32BufferAttribute(plan.skin, 4))
  g.setIndex(plan.index)
  g.computeBoundingSphere()
  const water = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: { ...air },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      vertexShader:
        'attribute vec4 skin;varying vec4 S;varying vec3 P;void main(){S=skin;P=position;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}',
      fragmentShader: `varying vec4 S;varying vec3 P;${airGLSL}
      void main(){
        float t=S.y-airTime,u=S.x*S.w;
        float a=texture2D(drift,vec2(u/5.,t*.11)).a,b=texture2D(drift,vec2(u/2.1+.3,t*.19)).b,c=texture2D(drift,vec2(u/11.,t*.05)).g;
        // Falling water separates into threads that drift apart and rejoin.
        float thread=texture2D(drift,vec2(u*1.9+.17,t*.055)).a*.55+texture2D(drift,vec2(u*.83,t*.034+.4)).b*.6;
        float steep=S.z,foam=smoothstep(.80-.52*steep,.98-.32*steep,a*.5+b*.35+c*.25)*smoothstep(.10,.42,steep+(c-.5)*.5);
        foam=mix(foam,smoothstep(.40,.74,thread),smoothstep(.55,.95,steep));
        float edge=1.-smoothstep(.50,.98,abs(S.x)+(b-.5)*.45+(thread-.55)*.5*steep);
        vec3 v=normalize(cameraPosition-P);vec3 n=normalize(cross(dFdx(P),dFdy(P)));if(n.y<0.)n=-n;
        n=normalize(n+vec3(a-.5,0.,b-.5)*.8);
        vec3 site=siteLight(P.xz);float sunny=site.x*cloudShade(P);
        vec3 body=vec3(.030,.055,.048),white=vec3(.74,.79,.80);
        float F=.03+.97*pow(1.-max(dot(n,v),0.),5.);
        vec3 light=sunColor*sunny*(.35+.5*max(dot(n,sunDir),0.))+skyColor*(.45+.55*site.y);
        vec3 col=mix(body*light+horizonColor(reflect(-v,n))*F*.7,white*light*(.40+.22*a),foam);
        col+=sunColor*sunny*pow(max(dot(n,normalize(v+sunDir)),0.),90.)*1.4*(1.-foam);
        float al=edge*mix(.72,.95,foam)*mix(1.,.10+.86*foam,smoothstep(.5,.95,steep));
        gl_FragColor=vec4(haze(col,P,cameraPosition),al);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  )
  water.renderOrder = 4
  water.matrixAutoUpdate = false
  scene.add(water)
  // Spray drifting off the foot of each fall.
  const puffs = []
  for (const f of plan.falls)
    for (let i = 0; i < 12; i++) puffs.push(f.foot[0], f.foot[1], f.foot[2], Math.min(26, 7 + (f.top - f.to) * 0.22), i / 12, i * 2.4, f.half, 0)
  if (puffs.length) {
    const q = new T.InstancedBufferGeometry(),
      plane = new T.PlaneGeometry(2, 2)
    q.index = plane.index
    q.setAttribute('position', plane.attributes.position)
    const data = new T.InstancedInterleavedBuffer(new Float32Array(puffs), 8)
    q.setAttribute('foot', new T.InterleavedBufferAttribute(data, 4, 0))
    q.setAttribute('seed', new T.InterleavedBufferAttribute(data, 4, 4))
    q.instanceCount = puffs.length / 8
    const spray = new T.Mesh(
      q,
      new T.ShaderMaterial({
        uniforms: { ...air },
        transparent: true,
        depthWrite: false,
        vertexShader: `attribute vec4 foot,seed;uniform float airTime;varying vec2 st;varying float a;varying vec3 P;
        void main(){float t=fract(airTime*.11+seed.x);st=position.xy;a=smoothstep(0.,.18,t)*(1.-t)*(1.-t);
          vec3 c=foot.xyz+vec3(cos(seed.y)*seed.z*.8+t*foot.w*.5,foot.w*(.15+.75*t),sin(seed.y)*seed.z*.8+t*foot.w*.7);
          float r=foot.w*(.35+.75*t);vec4 v=viewMatrix*vec4(c,1.);v.xy+=position.xy*r;P=c;gl_Position=projectionMatrix*v;}`,
        fragmentShader: `varying vec2 st;varying float a;varying vec3 P;${airGLSL}
        void main(){float r=length(st);float n=texture2D(drift,st*.21+a*.3).g;float k=(1.-smoothstep(.15,1.,r))*smoothstep(.2,.8,n+.25*(1.-r));
          vec3 s=siteLight(P.xz);vec3 c=vec3(.75,.79,.82)*(sunColor*.34*s.x*cloudShade(P)+skyColor*.7);
          gl_FragColor=vec4(haze(c,P,cameraPosition),a*k*.34);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      }),
    )
    spray.frustumCulled = false
    spray.renderOrder = 7
    scene.add(spray)
  }
  return plan
}
