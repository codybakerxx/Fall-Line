import * as T from 'three'
import { rings } from './target.js'

// He has come down on the target: rings of light run out over the grass from
// where his boots touched, the ring he hit goes on glowing, and paper flies.
// How much of all that depends on what it was worth.
const REACH = 40,
  N = 40
export function festivities(scene, height, low) {
  const now = { value: 0 },
    flight = { value: 0 }
  // A sheet that lies on the field, however uneven that is.
  const sheet = new T.PlaneGeometry(2 * REACH, 2 * REACH, N, N).rotateX(-Math.PI / 2),
    lights = new T.ShaderMaterial({
      uniforms: { now, spot: { value: new T.Vector2() }, band: { value: new T.Vector2() }, much: { value: 1 } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
      vertexShader: 'varying vec2 q;void main(){q=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `
        varying vec2 q;uniform float now,much;uniform vec2 spot,band;
        void main(){
          float r=length(q),d=length(q-spot),light=0.;
          for(int i=0;i<4;i++){float t=now-.12-.38*float(i),a=17.*t;if(t>0.)light+=exp(-pow(abs(d-a)/(.35+.05*a),1.3))*exp(-1.15*t)*(1.-.17*float(i));}
          float ring=smoothstep(band.x-.25,band.x+.15,r)*smoothstep(band.y+.25,band.y-.15,r),glow=ring*(.30+.22*sin(now*7.))*smoothstep(.1,.5,now)*smoothstep(5.2,3.2,now);
          float edge=smoothstep(${REACH}.,${REACH - 9}.,r);
          // Laid over the paint, not added to it: white would burn out.
          float a=min(.78,(light*.62+glow*1.15)*much)*edge;if(a<.004)discard;
          gl_FragColor=vec4(mix(vec3(1.,.50,.10),vec3(1.,.80,.38),clamp(light*.8,0.,1.)),a);
          #include <colorspace_fragment>
        }`,
    }),
    floor = new T.Mesh(sheet, lights)
  floor.frustumCulled = false
  floor.renderOrder = 3
  // Paper: shot up all round him, then it flutters down and lies there.
  const count = low ? 420 : 1000,
    paper = new T.InstancedBufferGeometry(),
    seed = new Float32Array(count * 4),
    hue = new Float32Array(count * 2)
  paper.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  paper.setIndex([0, 1, 2, 0, 2, 3])
  let s = 17
  const random = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < count; i++) {
    seed.set([random(), random(), random(), random()], i * 4)
    hue.set([random(), random()], i * 2)
  }
  paper.setAttribute('seed', new T.InstancedBufferAttribute(seed, 4))
  paper.setAttribute('hue', new T.InstancedBufferAttribute(hue, 2))
  const flying = new T.ShaderMaterial({
      uniforms: { now: flight, from: { value: new T.Vector3() } },
      side: T.DoubleSide,
      transparent: true,
      vertexShader: `
        attribute vec4 seed;attribute vec2 hue;uniform float now;uniform vec3 from;varying vec3 tint;varying float see;
        void main(){
          // Six guns in a circle round him, one after another.
          float gun=floor(seed.x*6.),a=(gun+.5)*1.0472,wait=.10+.11*gun+.30*seed.w,t=now-wait;
          if(t<0.){gl_Position=vec4(2.,2.,2.,1.);return;}
          float turn=a+(seed.y-.5)*2.6,up=6.5+8.*seed.z,out_=-2.5+7.*fract(seed.w*7.3),drag=1.5;
          vec3 p=from+vec3(cos(a),0.,sin(a))*4.2+(vec3(seed.y,seed.x,seed.z)-.5)*vec3(1.2,.4,1.2);
          float k=(1.-exp(-drag*t))/drag;
          p+=vec3(cos(turn)*out_,up,sin(turn)*out_)*k;
          p.y-=1.75*(t-k);
          float land=smoothstep(.0,.25,p.y-from.y);
          p.xz+=vec2(sin(t*(1.6+seed.x)+seed.y*6.),cos(t*(1.3+seed.z)+seed.w*6.))*.35*min(1.,t)*land;
          p.y=max(p.y,from.y+.03+.02*seed.x);
          float b=(seed.y*6.+t*(5.+6.*seed.z))*1.,c=seed.w*6.+t*(3.+4.*seed.x);
          b=mix(1.5708,b,land);
          vec3 u=vec3(cos(c),0.,sin(c)),v=vec3(-sin(c)*cos(b),sin(b)*step(.01,land),cos(c)*cos(b)),n=cross(u,v);
          p+=(u*position.x*.034+v*position.y*.052)*(.8+.6*hue.y);
          // None right in front of the lens.
          if(distance(p,cameraPosition)<1.6)p.y-=50.;
          tint=hue.x<.34?vec3(1.,.20,.05):hue.x<.55?vec3(.95,.94,.90):hue.x<.8?vec3(.20,.56,.92):vec3(1.,.66,.10);
          tint*=.45+.6*abs(n.y)+.35*max(n.x,0.);
          see=smoothstep(9.,7.,now);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `varying vec3 tint;varying float see;void main(){gl_FragColor=vec4(tint,see);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
    shower = new T.Mesh(paper, flying)
  shower.frustumCulled = false
  shower.renderOrder = 4
  floor.visible = shower.visible = false
  scene.add(floor, shower)
  let born = -1e9,
    thrown = -1e9
  return {
    // `at` is where his boots came down, `landing` what target.js makes of it.
    start(time, at, landing, calm = false) {
      born = time
      const x = at.x - landing.x,
        z = at.z - landing.z,
        p = sheet.attributes.position
      for (let i = 0; i < p.count; i++) p.setY(i, height(x + p.getX(i), z + p.getZ(i)) + 0.05)
      p.needsUpdate = true
      floor.position.set(x, 0, z)
      const u = lights.uniforms
      u.spot.value.set(landing.x, landing.z)
      u.band.value.set(landing.ring ? rings[landing.ring - 1][0] : 0, rings[landing.ring][0])
      u.much.value = 0.7 + 0.5 * (landing.points / 100)
      thrown = -1e9
      paper.instanceCount = calm ? 0 : Math.round(count * (0.35 + 0.65 * (landing.points / 100)))
    },
    // The paper goes up where he stands when he has run off his speed.
    shower(time, at) {
      thrown = time
      flying.uniforms.from.value.set(at.x, height(at.x, at.z), at.z)
    },
    stop() {
      born = thrown = -1e9
      floor.visible = shower.visible = false
    },
    update(time) {
      if (born === -1e9) return
      floor.visible = time >= born && time < born + 6
      shower.visible = thrown !== -1e9 && paper.instanceCount > 0 && time >= thrown && time < thrown + 9
      if (floor.visible) now.value = time - born
      if (shower.visible) flight.value = time - thrown
    },
  }
}
