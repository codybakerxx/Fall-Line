import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'

// Water thrown up by a landing: a torn sheet that rises and collapses, strings
// of droplets that stretch along their path, and a spreading ring of foam.
// Everything follows from its age, so replays match.
const LIGHT = `vec3 wet(float white){vec3 s=siteLight(P.xz);return mix(vec3(.10,.17,.18),vec3(.74,.79,.81),white)*(sunColor*.26*s.x*cloudShade(P)+skyColor*(.4+.6*s.y));}`
const END = `gl_FragColor=vec4(haze(c,P,cameraPosition),a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`
export function createSplash(low) {
  const age = { value: 0 },
    uniforms = { ...air, age },
    root = new T.Group()
  const add = (geometry, order, vertexShader, fragmentShader) => {
    const m = new T.Mesh(geometry, new T.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader, fragmentShader }))
    m.frustumCulled = false
    m.renderOrder = order
    root.add(m)
    return m
  }
  // Foam lies on the surface and thins into lace.
  const ring = add(
    new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    3,
    'varying vec2 q;varying vec3 P;void main(){q=position.xz;vec4 w=modelMatrix*vec4(position,1.);P=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    `varying vec2 q;varying vec3 P;uniform float age;${airGLSL}${LIGHT}
    void main(){float r=length(q),n=texture2D(drift,P.xz*.21).a,m=texture2D(drift,P.xz*.83+.3).b,k=texture2D(drift,P.zx*2.3).a;
      float l=texture2D(drift,P.xz*4.1).b,web=1.-abs(n*.5+m*.5-.5)*(9.+6.*age)-(k-.5)*1.5-(l-.5)*1.2;
      float body=(1.-smoothstep(.30,.92,r+(m-.5)*.5))*smoothstep(.15,.95,web)*(1.-.5*r);
      float crest=(exp(-pow((r-.86+(n-.5)*.10+(k-.5)*.03)/.018,2.))+.5*exp(-pow((r-.62+(m-.5)*.12)/.016,2.)))*smoothstep(.42,.62,m*.6+k*.4);
      float a=clamp(body*.8+crest*.42*(1.-smoothstep(.3,1.6,age)),0.,.88)*(1.-smoothstep(1.2,4.2,age))*smoothstep(0.,.08,age);if(a<.004)discard;
      vec3 c=wet(.75);${END}}`,
  )
  const crown = add(
    new T.PlaneGeometry(1, 1, low ? 90 : 160, low ? 5 : 8),
    5,
    `varying vec3 P;varying vec2 q;uniform float age;uniform sampler2D drift;
    void main(){float u=uv.x*6.2831853,h=uv.y,t=age;q=vec2(uv.x,h);
      float jag=.50+.55*texture2D(drift,vec2(cos(u),sin(u))*.31+.5).a+.10*sin(u*5.+1.)+.12*sin(u*13.+2.)+.14*sin(u*29.)+.10*sin(u*47.+.6);
      float top=max(0.,(5.6*t-5.6*t*t))*jag,r=.35+1.9*sqrt(t)+h*(.25+1.2*t)*jag;
      vec3 v=vec3(cos(u)*r,h*top-.04,sin(u)*r);vec4 w=modelMatrix*vec4(v,1.);P=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    `varying vec3 P;varying vec2 q;uniform float age;${airGLSL}${LIGHT}
    void main(){float n=texture2D(drift,vec2(q.x*3.,q.y*.32-age*.55)).a,m=texture2D(drift,vec2(q.x*9.,q.y*.9-age*.9)).b;
      float k=texture2D(drift,vec2(q.x*31.,q.y*1.1-age*1.6)).a,tear=n*.45+m*.45+k*.35-.24-q.y*.50-age*.40;
      float a=smoothstep(.02,.26,tear)*(.10+.62*k)*smoothstep(0.,.2,q.y)*(1.-smoothstep(.55,1.,age))*smoothstep(.4,1.4,distance(P,cameraPosition));if(a<.004)discard;
      vec3 c=wet(.18+.62*smoothstep(.35,.85,k*.7+q.y*.45))*.8;${END}}`,
  )
  // Each droplet is a sliver drawn out along its own velocity.
  const count = low ? 420 : 1100,
    drop = new T.InstancedBufferGeometry(),
    seed = new Float32Array(count * 4)
  drop.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  drop.setIndex([0, 1, 2, 0, 2, 3])
  const f = (i, k) => (((i * k) % 997) + 0.5) / 997
  for (let i = 0; i < count; i++) {
    const jet = i % 5 === 0
    seed[i * 4] = i * 2.39996 + 0.35 * Math.sin(i * 1.7)
    seed[i * 4 + 1] = jet ? 0.1 + 0.9 * f(i, 37) : 1.1 + 3.1 * f(i, 53)
    seed[i * 4 + 2] = jet ? 4.5 + 4.5 * f(i, 29) : 1.8 + 4.4 * f(i, 41) ** 1.5
    seed[i * 4 + 3] = f(i, 61)
  }
  drop.setAttribute('seed', new T.InstancedBufferAttribute(seed, 4))
  drop.instanceCount = count
  const spray = add(
    drop,
    6,
    `attribute vec4 seed;uniform float age;varying vec3 P;varying vec2 q;varying float fade;
    void main(){float t=max(0.,age-.10*seed.w),drag=1./(1.+.55*t);
      vec3 out_=vec3(cos(seed.x),0.,sin(seed.x));
      vec3 p=out_*(.3+seed.y*t*drag)+vec3(0.,seed.z*t*drag-4.9*t*t,0.),v=out_*seed.y*drag+vec3(0.,seed.z*drag-9.8*t,0.);
      vec4 w=modelMatrix*vec4(p,1.);vec3 to=cameraPosition-w.xyz;float d=length(to);
      float size=mix(.006,.030,seed.w*seed.w*seed.w)*(1.+.35*t),wide=max(size,d*.0011);
      vec3 along=normalize(v+1e-4),side=normalize(cross(along,to));
      w.xyz+=side*position.x*wide+along*position.y*(wide+length(v)*.011);
      fade=step(0.,p.y)*(1.-smoothstep(1.1,2.1,t))*(.5+.5*seed.w)*size/wide*smoothstep(.5,1.6,d);
      P=w.xyz;q=position.xy;gl_Position=projectionMatrix*viewMatrix*w;if(fade<.01)gl_Position=vec4(2.,2.,2.,1.);}`,
    `varying vec3 P;varying vec2 q;varying float fade;${airGLSL}${LIGHT}
    void main(){float a=fade*(1.-smoothstep(.25,1.,length(q)));if(a<.01)discard;vec3 c=wet(.95);${END}}`,
  )
  root.visible = false
  root.userData.animate = (t) => {
    root.visible = t <= 4.2
    if (!root.visible) return
    age.value = Math.max(0, t)
    ring.scale.setScalar(0.8 + 3.4 * Math.sqrt(age.value))
    crown.visible = age.value < 1
    spray.visible = age.value < 2.3
  }
  return root
}
