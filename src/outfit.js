import { winterFile } from './advance.js'
import { releasePrint } from './thrift.js'
import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { surveyGLSL } from './ground.js'
import { ripple } from './outerwear.js'
import { swatch } from './surfaces.js'

// What the pilot wears. The prints and baked maps are painted by
// tools/pilot/build.py and tools/pilot/print.py.
const loader = new T.TextureLoader()
async function print(name, { color = false, flip = false, channel = 0, anisotropy = 4 } = {}) {
  const path = './pilot/' + name
  const t = await (name.startsWith('snow') ? winterFile(path, url => loader.loadAsync(url)) : loader.loadAsync(path))
  t.flipY = flip
  if (color) t.colorSpace = T.SRGBColorSpace
  t.channel = channel
  t.anisotropy = anisotropy
  t.needsUpdate = true
  return releasePrint(t)
}

// Sun through a single layer of nylon: the far side glows in its own colour.
function thin(material, amount) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.86,1.,1.24)*directionalLights[0].color*max(dot(-normal,directionalLights[0].direction),0.)*${amount.toFixed(3)};
      #endif`,
    )
  }
  material.customProgramCacheKey = () => 'thin' + amount
  return material
}

// A mirrored visor that shows the actual mountain. Each reflected ray walks
// over the same height survey the ground is drawn from, so ridges, fjord and
// the slope rushing past underneath are where they should be.
function mirror(maps, sky, tier) {
  return new T.ShaderMaterial({
    name: 'Visor',
    uniforms: {
      ...air,
      ...maps.survey,
      ground: { value: maps.ground },
      farGround: { value: maps.farGround },
      sky: { value: sky },
    },
    defines: { STEPS: [16, 26, 38, 52][tier] },
    vertexShader: `varying vec3 P,N,V;varying vec2 st;
    void main(){
      st=uv;P=(modelMatrix*vec4(position,1.)).xyz;
      // View space first: the pilot can be kilometres from the origin.
      V=transpose(mat3(viewMatrix))*(modelViewMatrix*vec4(position,1.)).xyz;
      N=transpose(mat3(viewMatrix))*(normalMatrix*normal);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:
      'varying vec3 P,N,V;varying vec2 st;uniform sampler2D ground,farGround,sky;' +
      airGLSL +
      surveyGLSL +
      `
    vec3 skyAt(vec3 r){
      float e=degrees(asin(clamp(r.y,-1.,1.)));
      vec3 c=textureLod(sky,vec2(atan(r.z,r.x)/6.2831853+.5,skyRow(e)),1.5).rgb;c=skyTop(c,r,e);
      return mix(horizonColor(r),c*c*4.,smoothstep(-.6,7.5,e));
    }
    vec3 landAt(vec3 q,float far){
      float lod=clamp(log2(far*.012+1.),0.,5.);
      vec3 g=isNear(q.xz)?textureLod(ground,nearAt(q.xz),lod).rgb:textureLod(farGround,farAt(q.xz),1.).rgb;
      vec3 l=siteLight(q.xz);
      float w=clamp(far*.02,.7,14.);vec2 e=vec2(w,0.);
      vec3 n=normalize(vec3(groundAt(q.xz-e.xy,false)-groundAt(q.xz+e.xy,false),2.*w,groundAt(q.xz-e.yx,false)-groundAt(q.xz+e.yx,false)));
      g=mix(g,vec3(.040,.054,.026),smoothstep(.3,.8,l.z)*smoothstep(6.,40.,far));
      return g*(sunColor*max(dot(n,sunDir),0.)*l.x*cloudShade(q)+skyColor*l.y*(.5+.5*n.y));
    }
    vec3 seaAt(vec3 q,vec3 r){
      float F=.02+.98*pow(1.-clamp(-r.y,0.,1.),5.);vec3 up=normalize(vec3(r.x,abs(r.y)+.03,r.z));
      return mix(vec3(.010,.050,.060)*1.1,skyAt(up),F);
    }
    void main(){
      vec3 v=normalize(V),n=normalize(N);if(dot(n,v)>0.)n=-n;
      vec3 r=reflect(v,n);
      float nv=max(dot(n,-v),0.);
      vec3 c=skyAt(r);
      if(r.y<.75){
        float d=.25,last=0.;bool hit=false;vec3 q;
        for(int i=0;i<STEPS;i++){
          q=P+r*d;
          if(q.y>2750.&&r.y>0.)break;
          if(q.y<max(groundAt(q.xz,false),0.)){hit=true;break;}
          last=d;d*=${[1.55, 1.36, 1.27, 1.2][tier]};d+=.35;
          if(d>15000.)break;
        }
        if(hit){
          for(int i=0;i<6;i++){float m=(last+d)*.5;q=P+r*m;if(q.y<max(groundAt(q.xz,false),0.))d=m;else last=m;}
          q=P+r*d;
          c=haze(groundAt(q.xz,false)<0.?seaAt(q,r):landAt(q,d),q,P);
        } else if(r.y<.02)c=horizonColor(r);
        // His own shoulders and chest, dark along the bottom.
        c*=mix(.25,1.,smoothstep(-.93,-.62,r.y));
      }
      // Blue mirror coating over smoked glass.
      float F=mix(.74,1.,pow(1.-nv,4.));
      vec3 coat=mix(vec3(.56,.80,1.),vec3(1.),pow(1.-nv,3.));
      vec3 col=c*coat*F+vec3(.004,.006,.009)*skyColor;
      float day=siteLight(P.xz).x*cloudShade(P),s=max(dot(r,sunDir),0.);
      col+=sunColor*mix(day,1.,smoothstep(40.,400.,P.y-groundAt(P.xz,false)))*(smoothstep(.99955,.99985,s)*22.+pow(s,900.)*1.6+pow(s,90.)*.10);
      // Dark line where the lens meets its gasket.
      vec2 rim=min(st,1.-st);col*=smoothstep(0.,.018,rim.y)*smoothstep(0.,.008,rim.x);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
}

export async function loadOutfit(tier) {
  const fine = tier > 0,
    a = [2, 4, 8, 16][tier]
  const [suit, suitN, suitS, wings, canopy] = await Promise.all([
    print(fine ? 'suit.webp' : 'suit-low.webp', { color: true, anisotropy: a }),
    print(fine ? 'suit-n.webp' : 'suit-n-low.webp', { anisotropy: a }),
    print(fine ? 'suit-s.webp' : 'suit-s-low.webp', { anisotropy: a }),
    print(fine ? 'wings.webp' : 'wings-low.webp', { color: true, channel: 1, anisotropy: a }),
    print(fine ? 'canopy.webp' : 'canopy-low.webp', { color: true, channel: 1, anisotropy: a }),
  ])
  return { suit, suitN, suitS, wings, canopy }
}

// The snow gear, painted by the same tools. Matt cloth, a satin helmet, and the
// same mirror in the goggles as in the visor.
export async function snowsuit(maps, sky, reflections, tier) {
  const fine = tier > 0,
    a = [2, 4, 8, 16][tier],
    [map, normalMap, rough] = await Promise.all([
      print(fine ? 'snow.webp' : 'snow-low.webp', { color: true, anisotropy: a }),
      print(fine ? 'snow-n.webp' : 'snow-n-low.webp', { anisotropy: a }),
      print(fine ? 'snow-s.webp' : 'snow-s-low.webp', { anisotropy: a }),
    ])
  const baked = { map, normalMap, roughnessMap: rough, metalnessMap: rough, aoMap: rough, roughness: 1, metalness: 1, envMap: reflections }
  // The snow below the rider fills in the shaded side of the jacket. The
  // falloff follows the fabric normal, including the baked folds, at dusk too.
  const flow = new T.Vector4()
  function winter(name, gloss, moving = false) {
    const material = new T.MeshStandardMaterial({
      name, ...baked, color: new T.Color(1.6, 1.65, 1.37).multiplyScalar(tier ? 1.4 : 1.2),
      envMapIntensity: gloss, aoMapIntensity: 0.8,
    })
    material.customProgramCacheKey = () => name
    material.onBeforeCompile = (shader) => {
      if (moving) ripple(shader, flow)
      shader.uniforms.snowSky = air.skyColor
      shader.fragmentShader = 'uniform vec3 snowSky;\n' + shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        vec3 ns = inverseTransformDirection(normal, viewMatrix);
        float rim = pow(1.0 - max(0.0, dot(normal, geometryViewDir)), 3.0);
        reflectedLight.indirectDiffuse += snowSky * (
          diffuseColor.rgb * (0.67 - 0.34 * ns.y) + vec3(0.012 + 0.065 * rim));`,
      )
    }
    return material
  }
  return {
    flow,
    scarf: new T.MeshStandardMaterial({
      name: 'Wool', vertexColors: true, side: T.DoubleSide, roughness: 0.95,
      color: new T.Color(1.4, 1.4, 1.4), envMap: reflections, envMapIntensity: 0.72,
    }),
    suit: winter('Snow suit', 0.42, true),
    shell: winter('Snow helmet', 0.58),
    visor: mirror(maps, sky, tier),
  }
}
export function tailor(prints, maps, sky, reflections, tier) {
  const fancy = tier >= 2
  const Lit = fancy ? T.MeshPhysicalMaterial : T.MeshStandardMaterial
  const baked = {
    map: prints.suit,
    normalMap: prints.suitN,
    roughnessMap: prints.suitS,
    metalnessMap: prints.suitS,
    aoMap: prints.suitS,
    roughness: 1,
    metalness: 1,
    envMap: reflections,
  }
  const sheen = fancy ? { sheen: 0.35, sheenRoughness: 0.55, sheenColor: new T.Color(0x34424f) } : {}
  const weave = fancy ? swatch('textile', 512) : null
  // The ripstop grid: ten centimetres of cloth per tile.
  const cloth = (x, y) => {
    if (!weave) return {}
    const normalMap = weave.normalMap.clone()
    normalMap.repeat.set(x, y)
    normalMap.needsUpdate = true
    return { normalMap, normalScale: new T.Vector2(0.4, 0.4) }
  }
  const suit = new Lit({ name: 'Suit', ...baked, ...sheen, envMapIntensity: 0.75 })
  const shell = new T.MeshPhysicalMaterial({
    name: 'Helmet shell',
    ...baked,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.15,
  })
  const wings = thin(
    new Lit({
      name: 'Ram-air ripstop',
      map: prints.wings,
      vertexColors: true,
      roughness: 0.52,
      envMap: reflections,
      envMapIntensity: 0.7,
      ...sheen,
      ...cloth(6, 10),
    }),
    0.08,
  )
  const canopy = thin(
    new Lit({
      name: 'Canopy ripstop',
      map: prints.canopy,
      vertexColors: true,
      // Grass and rock light it from below. Lean against that yellow.
      color: new T.Color(0.96, 0.92, 1.22),
      roughness: 0.46,
      side: T.DoubleSide,
      envMap: reflections,
      envMapIntensity: 0.7,
      ...sheen,
      ...cloth(2, 2),
    }),
    0.26,
  )
  const webbing = new Lit({ name: 'Harness nylon', roughness: 0.62, envMap: reflections, envMapIntensity: 0.6, ...cloth(1, 4) })
  return {
    suit,
    shell,
    visor: mirror(maps, sky, tier),
    wings,
    canopy,
    webbing,
    lit: { value: air.sunColor.value.clone().multiplyScalar(0.4).add(air.skyColor.value.clone().multiplyScalar(0.45)) },
  }
}
