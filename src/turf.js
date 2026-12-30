import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { redGLSL, frostGLSL } from './air.js'
import { surveyGLSL } from './ground.js'
import { CELLS, DEEP, NEAR_STEP, SPAN, X0, Z0 } from './world.js'
import { targetGLSL } from './target.js'

// Grass and flowers around the camera. Tufts sit on a grid fixed to the
// ground, take their colour from the ground photograph and shrink into it at
// the edge of the field, so walking or skimming never shows a border.
const BLADES = 8
function tuft(blades) {
  const p = [],
    index = []
  for (let b = 0; b < blades; b++) {
    const k = p.length / 3
    // side, height along the blade, blade number
    for (const [s, h] of [[-1, 0], [1, 0], [-0.8, 0.52], [0.8, 0.52], [0, 1]]) p.push(s, h, b)
    index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k + 2, k + 3, k + 4)
  }
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setIndex(index)
  return g
}
// 64 tufts share a two-short offset. The hash still sees the original
// world cell. A one-cell guard covers float rounding at grid boundaries.
const PATCH = 8
function snow(x, z, side) {
  // Interior where all five factors of frostland are one.
  return x > -7890 && x + side < -2730 && z > -4750 && z + side < 640
}
export function barren(near, cover, x, z, side) {
  if (snow(x, z, side)) return true
  // The outer 80 metres blend to another survey.
  if (x < X0 + 80 || z < Z0 + 80 || x + side > X0 + SPAN - 80 || z + side > Z0 + DEEP - 80) return false
  const left = Math.floor((x - X0) / 5 - 0.5) - 1,
    top = Math.floor((z - Z0) / 5 - 0.5) - 1,
    right = Math.floor((x + side - X0) / 5 - 0.5) + 2,
    bottom = Math.floor((z + side - Z0) / 5 - 0.5) + 2
  let lo = 65535, hi = 0, rock = !!cover
  for (let j = top; j <= bottom; j++)
    for (let i = left; i <= right; i++) {
      const k = j * CELLS + i, h = near[k]
      if (rock && cover[4 * k + 2] < 194) rock = false
      // Even the centre sample puts this patch above the water test.
      if (!rock && h * NEAR_STEP > 513) return false
      if (h < lo) lo = h
      if (h > hi) hi = h
    }
  // At its lowest grain a blue cover value of 194/255 still saturates
  // the bare mask. Catmull-Rom overshoot is at most 0.28125 of the range
  // in two dimensions. Reserve a further metre for hummocks and rounding.
  return rock || (hi + 0.282 * (hi - lo)) * NEAR_STEP - 512 + 1 < 0.8
}

export function addTurf(scene, world, maps, shadows) {
  const quality = world.quality
  if (!quality) return { update() {} }
  // Spacing, half width of the grid, inner edge, blade size, blade count.
  // Sparse, broader tufts carry the colour across the slope. Medium trades
  // one near blade per tuft for an outer band of three-blade clumps.
  const rings = [
    [],
    [
      [0.46, 34, 0, 1.25, 7],
      [1.45, 23, 11, 2.25, 3],
    ],
    [
      [0.25, 62, 0, 1],
      [1.0, 70, 11, 2.2],
    ],
    [
      [0.25, 76, 0, 1],
      [0.96, 100, 14, 2.2],
    ],
  ][quality]
  // Nothing grows through a floor: the ten nearest buildings, as their middle
  // and half sizes, and which way they face.
  const TEN = 10,
    under = { floors: { value: Array.from({ length: TEN }, () => new T.Vector4()) }, turned: { value: Array.from({ length: TEN }, () => new T.Vector2(1, 0)) } }
  let checked = -99
  function clearFloors(camera, time) {
    if (Math.abs(time - checked) < 0.4) return
    checked = time
    const { x, z } = camera.position
    const near = (world.halls ?? [])
      .map((h) => [Math.hypot(h.x - x, h.z - z) - Math.hypot(h.w, h.d), h])
      .filter(([d]) => d < 100)
      .sort((a, b) => a[0] - b[0])
    for (let i = 0; i < TEN; i++) {
      const h = near[i]?.[1]
      under.floors.value[i].set(h?.x ?? 0, h?.z ?? 0, h?.w ?? 0, h?.d ?? 0)
      under.turned.value[i].set(h?.cos ?? 1, h?.sin ?? 0)
    }
  }
  const clearance = { value: 0 }
  const meshes = rings.map(([step, half, inner, size, blades = BLADES]) => {
    const g = tuft(blades),
      n = half * 2,
      across = Math.ceil(n / PATCH),
      offsets = new T.InstancedBufferAttribute(new Int16Array(across * across * 2), 2, false, PATCH * PATCH)
    g.setAttribute('patchAt', offsets.setUsage(T.DynamicDrawUsage))
    let lastX, lastZ
    function select(eye) {
      const x = Math.floor(eye.x / step) - half, z = Math.floor(eye.z / step) - half
      if (x === lastX && z === lastZ) return
      lastX = x
      lastZ = z
      let count = 0
      if (!snow((x - 1) * step, (z - 1) * step, (n + 2) * step)) {
        const cover = maps.cover.image?.data
        for (let j = 0; j < n; j += PATCH)
          for (let i = 0; i < n; i += PATCH) {
            // Corner patches entirely outside the ring fade.
            const dx = Math.max(0, i - half - 2, half - i - PATCH - 2),
              dz = Math.max(0, j - half - 2, half - j - PATCH - 2)
            if (dx * dx + dz * dz > half * half) continue
            if (barren(world.near, cover, (x + i - 1) * step, (z + j - 1) * step, (PATCH + 2) * step)) continue
            offsets.setXY(count++, i, j)
          }
      }
      g.instanceCount = count * PATCH * PATCH
      if (count) offsets.needsUpdate = true
    }
    const mesh = new T.Mesh(
      g,
      new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: {
          ...air,
          ...maps.survey,
          ...shadows.uniforms,
          ground: { value: maps.ground },
          cover: { value: maps.cover },
          ways: { value: maps.ways },
          clearance,
          ...under,
        },
        vertexShader: `
        attribute vec2 patchAt;uniform float clearance;
        uniform vec4 floors[${TEN}];uniform vec2 turned[${TEN}];uniform sampler2D ground,cover,ways,drift,lightMap;uniform float airTime;
        varying vec3 P,C,N;varying float tip,sun;varying vec2 site;
        ${surveyGLSL}${targetGLSL}${redGLSL}${frostGLSL}
        vec4 hash(vec2 p){uvec2 q=uvec2(ivec2(p))*uvec2(1597334673u,3812015801u);uint n=(q.x^q.y)*1597334673u;uvec4 v=n*uvec4(1597334673u,3812015801u,2798796415u,1979697793u);v^=v>>16;v*=2246822519u;v^=v>>13;return vec4(v>>8)/16777216.;}
        void main(){
          int id=gl_InstanceID%${PATCH * PATCH};
          vec2 offset=patchAt+vec2(id%${PATCH},id/${PATCH});
          if(any(greaterThanEqual(offset,vec2(${n}.)))){gl_Position=vec4(2.,2.,2.,1.);return;}
          vec2 cell=floor(cameraPosition.xz/${step.toFixed(3)})+offset-${half}.;
          vec4 r=hash(cell),e=hash(cell+vec2(7919.,-104.));
          vec2 at=(cell+r.xy)*${step.toFixed(3)};float away=distance(at,cameraPosition.xz);
          float R=${(half * step).toFixed(2)};
          // Stable variation breaks up the moving perimeter. Both the
          // altitude gate and the local hillside test finish fading first.
          float show=(1.-smoothstep(R*(.58+.17*e.y),R*.97,max(away,clearance*.85)))*smoothstep(${(inner * 0.72 - 0.01).toFixed(2)},${inner.toFixed(2)},away);
          gl_Position=vec4(2.,2.,2.,1.);
          if(show<.02)return;
          float rise=abs(cameraPosition.y-lineAt(survey,${NEAR_STEP},(at-vec2(${X0}.,${Z0}.))/5.-.5,NEAR_CELLS));
          show*=1.-smoothstep(R*.90,R*1.2,rise);
          if(show<.02)return;
          for(int i=0;i<${TEN};i++){vec4 f=floors[i];if(f.z<=0.)break;vec2 o=at-f.xy,t=turned[i];if(abs(o.x*t.x-o.y*t.y)<f.z&&abs(o.x*t.y+o.y*t.x)<f.w)return;}
          vec2 st=(at-vec2(${X0}.,${Z0}.))/vec2(${SPAN}.,${DEEP}.);
          vec4 mask=texture2D(cover,st);vec3 light=texture2D(lightMap,st).rgb;vec3 way=texture2D(ways,st).rgb;
          float grain=texture2D(drift,at/23.).b-.5+(texture2D(drift,at/5.1).a-.5)*.7;
          float bare=max(max(smoothstep(.34,.5,mask.r+grain*.55),smoothstep(.34,.5,mask.g+grain*.5)),smoothstep(.3,.45,mask.b+grain*.35));
          float path=length(way.rg*24.-12.05)+30.*step(3.2,length(texture2D(ways,st+1.5/vec2(${SPAN}.,${DEEP}.)).rg-way.rg)*24.);bare=max(bare,1.-smoothstep(way.b>.5?2.4:mix(1.3,.35,highland(at)),way.b>.5?3.2:mix(2.4,.9,highland(at)),path));
          bare=max(bare,smoothstep(.3,.75,light.b)*.75);
          // Nothing grows through snow or ice.
          float white=frostland(at);if(white>.02&&(white>.75||mask.a*white>.2||mask.b>.35))return;
          // Where the red country is dry it has a tuft here and there.
          float red=redland(at);if(red>.2&&r.w>mix(1.,.06+.94*smoothstep(.30,.58,mask.a+grain*.35),smoothstep(.2,.6,red)))return;
          float y=groundAt(at,true);if(y<.8)return;
          show*=step(bare,r.z);if(show<.02)return;
          vec4 mark=target(at,.15);
          vec3 soil=mix(texture2D(ground,st).rgb,mark.rgb*.85,mark.a*.9);
          // Rank growth in patches, cropped turf between.
          float lush=texture2D(drift,at/37.).g,up=highland(at),high=mix(smoothstep(900.,2000.,y),smoothstep(3200.,3800.,y),up);
          float tall=(.13+.38*smoothstep(.42,.72,lush)*(1.-.6*high))*(.65+.7*r.w)*${size.toFixed(2)};
          // Under the aspens it stands knee high.
          tall*=1.+1.1*up*smoothstep(.50,.515,mask.a)*(1.-smoothstep(.535,.55,mask.a));
          // The target is mown, so its paint shows from the ground too.
          tall=mix(tall,min(tall,.05),step(.01,mark.a));
          float b=position.z,a=r.x*6.28+b*2.399+e.x*3.;vec2 d=vec2(cos(a),sin(a));
          float len=tall*(.6+.55*fract(b*.618+e.y)),lean=.35+.75*fract(b*.381+e.z),h=position.y;
          bool flower=mark.a<.01&&b<.5&&e.w>.86&&${size < 1.5 ? 'true' : 'e.w>.95'};
          if(flower){len=max(tall*1.15,.13);lean*=.3;}
          float w=(.0060+.0045*e.x)*${(size * 1.15).toFixed(2)}*(1.+away*.045);
          vec3 v=vec3(d.x,0.,d.y)*(.05*${size.toFixed(2)}*fract(b*.77+e.w)+len*lean*h*h)+vec3(0.,len*h*(1.-.28*lean*h),0.);
          float gust=texture2D(drift,at/46.+airTime*vec2(.05,.032)).r-.35;
          v.xz+=vec2(.8,.6)*h*h*len*(gust*.9+.10*sin(airTime*5.+r.x*19.+b));
          vec3 side=vec3(-d.y,0.,d.x);if(flower)side=normalize(cross(vec3(0.,1.,0.),normalize(cameraPosition-vec3(at.x,y,at.y))));
          v+=side*position.x*w;
          vec3 hue=vec3(0.);
          if(flower){
            // The upper half of the first blade opens into a small head.
            // The five corners of the blade open into a small round head.
            float big=(.008+.007*e.z)*${size.toFixed(2)}*(1.+away*.035);
            vec3 to=normalize(cameraPosition-vec3(at.x,y+len,at.y)),face=normalize(to+vec3(0.,.9,0.)),u=normalize(cross(vec3(0.,1.,0.),to)),w2=cross(face,u);
            float turn=h>.9?1.571:h>.4?(position.x>0.?.314:2.827):(position.x>0.?-.942:-2.199);
            v=vec3(d.x,0.,d.y)*len*lean+vec3(0.,len,0.)+(u*cos(turn)+w2*sin(turn))*big;
            float k=fract(texture2D(drift,at/61.).a*3.+e.x*.35);hue=k<.42?vec3(.56,.55,.50):k<.74?vec3(.55,.36,.02):k<.9?vec3(.20,.09,.36):vec3(.45,.12,.24);
          }
          P=vec3(at.x,y-.02,at.y)+v*show;tip=h;sun=light.r;site=light.gb;
          C=hue.x+hue.y>0.?mix(soil,hue,show):soil*mix(vec3(.80),vec3(1.34,1.30,1.05),h)*mix(vec3(.90,1.,.94),vec3(1.12,1.05,.90),e.x*e.x);
          float f=1.5;N=normalize(vec3(groundAt(at-vec2(f,0.),false)-groundAt(at+vec2(f,0.),false),2.*f,groundAt(at-vec2(0.,f),false)-groundAt(at+vec2(0.,f),false))+vec3(d.x,0.,d.y)*.35);
          gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
        }`,
        fragmentShader: `
        varying vec3 P,C,N;varying float tip,sun;varying vec2 site;
        ${airGLSL}${shadows.glsl}
        void main(){
          vec3 v=normalize(cameraPosition-P);float s=sun*cloudShade(P)*ridgeShade(P,vec3(0.,1.,0.),distance(P,cameraPosition));
          float l=max(dot(normalize(N),sunDir),0.),back=pow(max(dot(-v,sunDir),0.),3.);
          vec3 c=C*(sunColor*s*(l+back*tip*.9)+skyColor*(.35+.65*site.x)*(.55+.45*tip)+sunColor*vec3(.21,.23,.13)*site.y*(1.-sun)*.9);
          gl_FragColor=vec4(haze(c,P,cameraPosition),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      }),
    )
    mesh.frustumCulled = false
    mesh.renderOrder = 1
    scene.add(mesh)
    return { mesh, reach: half * step, select }
  })
  return {
    update(camera, time) {
      clearFloors(camera, time)
      const high = camera.position.y - world.height(camera.position.x, camera.position.z)
      clearance.value = high
      for (const { mesh, reach, select } of meshes) {
        const near = high < reach * 1.15
        if (near) select(camera.position)
        mesh.visible = near && mesh.geometry.instanceCount > 0
      }
    },
  }
}
