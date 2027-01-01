import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { ankle, STAND } from './gait.js'
import { smooth, rng } from './world.js'

// Six footfalls span a second and a half even at a sprint. All water sheets
// read the same pool. One wave holds its centre in XZ, age and slope.
const COUNT = 6, LIFE = 1.5
export const wakeGLSL = /* glsl */ `
  uniform vec4 wakeBounds, footWaves[${COUNT}], bootJets[${COUNT}];
  vec2 wakeSlope(vec3 p){
    if(wakeBounds.w==0.)return vec2(0.);
    // Fade away at grazing angles before the crests alias.
    vec2 pixel=fwidth(p.xz),d=p.xz-wakeBounds.xy;
    if(dot(d,d)>wakeBounds.w)return vec2(0.);
    vec2 slope=vec2(0.);
    for(int i=0;i<${COUNT};i++){
      vec4 wave=footWaves[i];
      if(wave.w<=0.)continue;
      vec2 v=p.xz-wave.xy;
      float r2=dot(v,v),t=wave.z,front=.08+.88*t;
      if(r2>(front+.19)*(front+.19))continue;
      float r=sqrt(r2);
      vec4 jet=bootJets[i];
      float level=1.-smoothstep(.08,.4,abs(p.y-jet.z));
      // A stronger leading crest ahead of the shin, with shorter ripples
      // behind it. Widen the train as it spreads out over the shallows.
      vec2 n=v/max(.05,r);
      float ahead=dot(n,jet.xy);
      float broken=sin(5.*n.x+8.*n.y+2.*r)*sin(3.*n.y-6.*n.x);
      float x=(r-front-.025*ahead+.015*broken)/(.092+.053*t);
      float crest=sin(x*3.6)*exp(-x*x*(x>0.?3.:.65));
      slope-=n*wave.w*crest*level*(.74+.21*ahead+.28*broken);
    }
    return slope*(1.-smoothstep(.025,.105,max(pixel.x,pixel.y)));
  }
`

// A handful of droplets kick forward and mostly outwards from the boot.
// Give each its own flight time, stretching the highlights along the arc.
function spray(uniforms, quality) {
  const geo = new T.InstancedBufferGeometry(), perFoot = quality < 1 ? 10 : 18
  geo.setAttribute('position', new T.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3))
  geo.setIndex([0, 1, 2, 0, 2, 3])
  geo.instanceCount = perFoot * COUNT
  const random = rng(418), seed = new Float32Array(geo.instanceCount * 4)
  for (let i = 0; i < seed.length; i += 4) {
    seed[i] = -.45 + random() * 1.8
    seed[i+1] = -.26 + random() * 1.55
    seed[i+2] = .48 + random() ** 1.4 * 1.74
    seed[i+3] = .0025 + random() ** 2 * .007
  }
  geo.setAttribute('seed', new T.InstancedBufferAttribute(seed, 4))
  const mesh = new T.Mesh(geo, new T.ShaderMaterial({
    uniforms: { ...air, ...uniforms }, transparent: true, depthWrite: false,
    vertexShader: `
      uniform vec4 footWaves[${COUNT}],bootJets[${COUNT}];
      attribute vec4 seed;
      varying vec2 q; varying vec3 P; varying float fade;
      void main(){
        int i=gl_InstanceID/${perFoot};
        vec4 wave=footWaves[i],jet=bootJets[i];
        float t=wave.z-.055*fract(seed.x*11.),kick=abs(jet.w);
        float h=t*(seed.z*kick-4.9*t);
        if(wave.w<=0.||t<0.||h<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec2 outwards=vec2(-jet.y,jet.x)*sign(jet.w);
        vec2 v=(jet.xy*seed.x+outwards*seed.y)*kick;
        vec2 at=wave.xy+.055*outwards+v*t;
        P=vec3(at.x,jet.z+h,at.y);
        vec4 eye=viewMatrix*vec4(P,1.);
        vec2 motion=(mat3(viewMatrix)*vec3(v.x,seed.z*kick-9.8*t,v.y)).xy;
        vec2 along=motion/max(.001,length(motion));
        float size=seed.w*kick,wide=max(size,-eye.z*.0015);
        q=position.xy;
        eye.xy+=vec2(along.y,-along.x)*q.x*wide+along*q.y*(wide+.006*length(motion));
        fade=smoothstep(0.,.035,h)*size/wide;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec2 q; varying vec3 P; varying float fade;
      ${airGLSL}
      void main(){
        float a=fade*(1.-smoothstep(.1,1.,dot(q,q)));
        vec3 c=(sunColor*.25*siteLight(P.xz).x*cloudShade(P)+skyColor*.82);
        float edge=smoothstep(-.45,.78,q.x+.46*q.y);
        gl_FragColor=vec4(c*(.46+edge),a*(.49+.44*edge));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.renderOrder = 6
  return mesh
}

export function createWake(scene, quality) {
  const vectors = () => Array.from({ length: COUNT }, () => new T.Vector4(0, 0, 0, 0))
  const waves = vectors(), jets = vectors(), bounds = new T.Vector4(0, 0, 0, 0)
  const shins = [new T.Vector4(), new T.Vector4()]
  const knee = new T.Vector3(), boot = new T.Vector3()
  const uniforms = { wetShins: { value: shins }, footWaves: { value: waves }, bootJets: { value: jets }, wakeBounds: { value: bounds } }
  const drops = spray(uniforms, quality), foot = [0, 0, 0]
  scene.add(drops)
  const times = new Float64Array(COUNT).fill(-Infinity), strengths = new Float32Array(COUNT)
  let next = 0, previous = -1, last = -Infinity
  function clear() {
    shins[0].w = shins[1].w = 0
    times.fill(-Infinity)
    for (const wave of waves) wave.w = 0
    bounds.w = next = 0
    previous = -1
    last = -Infinity
    drops.visible = false
  }
  function step(run, time) {
    if (run.mode !== 'walk' || !(run.wetDepth > .018) || run.speed < .16) {
      previous = -1
      return
    }
    const plant = Math.floor(run.cycle * 2)
    if (plant === previous || time - last < .17) return
    previous = plant
    last = time
    const side = plant % 2 ? 1 : -1, s = Math.sin(run.yaw), c = Math.cos(run.yaw)
    // Use the same ankle motion as the pilot. With water up to the knee
    // the shin meets it closer to the body and throws less spray.
    ankle(foot, run.cycle - plant * .5, run.pace ?? run.speed)
    const deep = smooth(.12, .58, run.wetDepth)
    const reach = -foot[0] * (run.walk ?? 1) * (1 - .55 * deep)
    const x = run.x + s * reach + c * side * .085
    const z = run.z - c * reach + s * side * .085
    const power = smooth(0, .068, run.wetDepth) * (.36 + .64 * smooth(.1, 3.5, run.speed))
    times[next] = time
    strengths[next] = .29 * power
    waves[next].set(x, z, 0, 0)
    jets[next].set(s, -c, run.y - STAND + run.wetDepth, side * Math.sqrt(power) * (1 - .36 * deep))
    bounds.set(x, z, 0, 0)
    next = (next + 1) % COUNT
  }
  // Two intersections from the posed rig let the shelf shader keep the
  // first few centimetres of each leg legible without another depth pass.
  function waterline(out, ankle, shin, y) {
    ankle.getWorldPosition(boot)
    shin.getWorldPosition(knee)
    const depth = y - boot.y
    boot.lerp(knee, Math.min(1, Math.max(0, depth / Math.max(.01, knee.y - boot.y))))
    out.set(boot.x, boot.z, y, smooth(-.07, .04, depth))
  }
  function update(time, visible, run, pilot) {
    shins[0].w = shins[1].w = 0
    if (visible && run?.wetDepth > .005 && run.mode === 'walk' && pilot?.root.visible) {
      const level = run.y - STAND + run.wetDepth, { BootL, BootR, ShinL, ShinR } = pilot.joints
      waterline(shins[0], BootL, ShinL, level)
      waterline(shins[1], BootR, ShinR, level)
    }
    drops.visible = false
    if (!visible || time - last >= LIFE) {
      if (bounds.w) for (const wave of waves) wave.w = 0
      bounds.w = 0
      return
    }
    bounds.w = 0
    for (let i = 0; i < COUNT; i++) {
      const wave = waves[i], t = time - times[i]
      wave.w = 0
      if (t < 0 || t >= LIFE) continue
      wave.z = t
      wave.w = strengths[i] * smooth(0, .055, t) * (1 - smooth(.6, LIFE, t)) / (1 + t * 2)
      const distance2 = (wave.x - bounds.x) ** 2 + (wave.y - bounds.y) ** 2
      bounds.w = Math.max(bounds.w, (Math.sqrt(distance2) + 1.7) ** 2)
      if (t < .055 + .46 * Math.abs(jets[i].w)) drops.visible = true
    }
  }
  return { uniforms, step, update, clear }
}
