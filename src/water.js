import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { surveyGLSL } from './ground.js'
import { wakeGLSL } from './wake.js'

// The fjord, and with `lakes` the lakes of the high country, each at its own
// level. Ripples are summed as slopes; whatever a pixel cannot resolve becomes
// roughness, so distant water shimmers softly instead of sparkling.
export function addWater(scene, world, maps, sky, lakes, mirror, wake) {
  const geo = lakes ? lakeMesh(lakes) : new T.CircleGeometry(1, 96).rotateX(-Math.PI / 2)
  if (mirror) mirror.height = world.top
  const low = world.quality < 1
  const material = new T.ShaderMaterial({
    // Keep writing depth for spray and mist. At the edge of the water let
    // the real lake bed, boots and submerged posts show through the shelf.
    transparent: true,
    depthWrite: true,
    uniforms: {
      ...air,
      ...maps.survey,
      ground: { value: maps.ground },
      farGround: { value: maps.farGround },
      sky: { value: sky },
      waves: { value: maps.waves ??= waveMap() },
      ...mirror?.uniforms,
      ...wake?.uniforms,
    },
    defines: { STEPS: [14, 22, 34, 46][world.quality], ...(lakes ? { LAKE: 1 } : {}) },
    vertexShader: lakes
      ? // Lifted a little towards the eye: far off, the drawn land is coarser than its shores.
        'attribute vec4 kind;varying vec3 P;varying vec4 K;void main(){K=kind;P=position;vec4 v=viewMatrix*vec4(P,1.);v.xyz*=1.-.0035*smoothstep(150.,900.,-v.z);gl_Position=projectionMatrix*v;}'
      :
      'varying vec3 P;uniform float extent;void main(){P=vec3(cameraPosition.x,0.,cameraPosition.z)+position*34000.;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}',
    fragmentShader:
      'varying vec3 P;varying vec4 K;uniform sampler2D ground,farGround,sky,waves;' +
      airGLSL +
      surveyGLSL +
      (wake ? wakeGLSL + 'uniform vec4 wetShins[2];' : '') +
      `
    vec3 skyAt(vec3 r){
      float e=degrees(asin(clamp(r.y,-1.,1.)));
      vec3 c=textureLod(sky,vec2(atan(r.z,r.x)/6.2831853+.5,skyRow(e)),2.5).rgb;c=skyTop(c,r,e);
      return mix(horizonColor(r),c*c*4.,smoothstep(-.6,7.5,e));
    }
    vec3 landColor(vec3 q){
      vec3 g=isNear(q.xz)?textureLod(ground,nearAt(q.xz),2.).rgb:textureLod(farGround,farAt(q.xz),1.).rgb;
      vec3 l=siteLight(q.xz);
      // Under the trees the survey is dark. What the water sees is their sunlit tops.
      if(isNear(q.xz))l.x=mix(l.x,texture2D(farLight,farAt(q.xz)).x*.8,smoothstep(.12,.5,l.z));
      vec2 e=vec2(14.,0.);
      vec3 n=normalize(vec3(groundAt(q.xz-e.xy,false)-groundAt(q.xz+e.xy,false),28.,groundAt(q.xz-e.yx,false)-groundAt(q.xz+e.yx,false)));
      // Woods: dark spruce, and low down the bright green of the aspens.
      float gay=highland(q.xz)*smoothstep(2150.,1750.,q.y)*smoothstep(.38,.58,texture2D(drift,q.xz/340.).g);
      g=mix(g,mix(vec3(.040,.054,.026),vec3(.115,.155,.040),gay*.85),smoothstep(.12,.5,l.z));
      return g*(sunColor*max(dot(n,sunDir),0.)*l.x*cloudShade(q)+skyColor*l.y*(.5+.5*n.y));
    }
    #ifdef LAKE
    uniform sampler2D mirror;uniform mat4 mirrorAt;uniform vec4 mirrorLake;uniform float mirrorOn;
    // The far shore, drawn from below (src/mirror.js), drawn out by the ripples.
    vec3 mirrored(vec2 s,vec3 v,float lost,float ripple){
      vec4 q=mirrorAt*vec4(P,1.);vec2 at=q.xy/q.w,tall=vec2(textureSize(mirror,0)),ahead=normalize(v.xz+1e-5);
      // A tilt towards him moves the picture up or down, one to the side hardly at all.
      vec2 k=vec2(dot(s,vec2(-ahead.y,ahead.x))*abs(v.y)*.5,dot(s,ahead)*.62);
      // Fade in pairs of samples only once the disturbed reflection
      // spans more than one texel. Calm patches keep the treeline intact.
      // Short wind rows disturb nearby hulls and posts. All the motion
      // lives in world space, so a camera pan cannot drag it over the lake.
      k.y+=ripple;
      float wide=min(.05,sqrt(lost)*mix(.46,.75,smoothstep(.15,.45,K.w))+.10*length(k));
      // At a grazing angle the far shore compresses into just a few
      // rows of the smaller reflection image. Filter across those rows.
      float grazing=1.-smoothstep(.025,.22,abs(v.y));
      wide=max(wide,grazing*.97/tall.y);
      float span=wide*tall.y;
      vec2 lo=1.5/tall,hi=1.-lo,uv=at+k;
      vec3 c=min(textureLod(mirror,clamp(uv,lo,hi),0.).rgb,vec3(5.));
      if(span>.45){
        vec2 dy=vec2(.36*grazing/tall.x,.63*wide);
        vec3 nearPair=min(textureLod(mirror,clamp(uv-dy,lo,hi),0.).rgb,vec3(5.))
                     +min(textureLod(mirror,clamp(uv+dy,lo,hi),0.).rgb,vec3(5.));
        c=mix(c,.5*nearPair,.58*smoothstep(.45,1.6,span));
        if(span>2.5){
          dy.y=wide;
          vec3 farPair=min(textureLod(mirror,clamp(uv-dy,lo,hi),0.).rgb,vec3(5.))
                      +min(textureLod(mirror,clamp(uv+dy,lo,hi),0.).rgb,vec3(5.));
          c=mix(c,.5*farPair,.26*smoothstep(2.5,4.5,span));
        }
      }
      return c;
    }
    #endif
    void main(){
      float bed=groundAt(P.xz,false)-P.y;
      vec3 v=P-cameraPosition;float L=length(v);v/=L;
      // Far off the drawn land is coarser than the survey. Let depth decide.
      #ifdef LAKE
      // The sheet of a lake is lifted in front of the land, so its shore is where the survey says.
      if(bed>.06)discard;
      #else
      if(bed>.35+L*.004)discard;
      #endif
      // Three moving octaves of measured slopes. The blue channel holds the
      // squared slope, which gives the lost detail its variance.
      float t=airTime;vec2 p=P.xz;
      vec3 a=texture2D(waves,p/61.+t*vec2(.011,.017)).rgb,b=texture2D(waves,p.yx/19.+t*vec2(-.031,.024)).rgb,c=texture2D(waves,p/5.7+t*vec2(.07,-.055)).rgb,g=texture2D(waves,p/530.+t*vec2(.0014,.002)).rgb;
      float gust=.35+1.1*smoothstep(.35,.72,texture2D(drift,p/1700.+t*.0011).r);
      #ifdef LAKE
      // Sheltered: calm, with a breath of wind here and there.
      gust=K.w*(.22+.9*smoothstep(.50,.78,texture2D(drift,p/420.+t*.0021).r));
      #endif
      vec2 s=((a.xy*2.-1.)*.085+(b.xy*2.-1.)*.075+(c.xy*2.-1.)*.055+(g.xy*2.-1.)*.03)*gust;
      float lost=(max(a.z-dot(a.xy*2.-1.,a.xy*2.-1.)*.5,0.)*.0072+max(b.z-dot(b.xy*2.-1.,b.xy*2.-1.)*.5,0.)*.0056+max(c.z-dot(c.xy*2.-1.,c.xy*2.-1.)*.5,0.)*.0030)*gust*gust;
      // Close to the surface, cat's-paws break the reflections and the sun.
      float fine=1.-smoothstep(25.,140.,L);
      if(fine>0.){vec2 w=vec2(texture2D(waves,mat2(.8,.6,-.6,.8)*p/2.3+t*vec2(.13,.09)).x,texture2D(waves,mat2(.6,-.8,.8,.6)*p/2.9+t*vec2(-.10,.12)).y)*2.-1.,k=texture2D(waves,mat2(.3,.95,-.95,.3)*p/.83+t*vec2(.21,-.17)).xy*2.-1.;
        s+=(w*.11+k*.085*(1.-smoothstep(8.,45.,L)))*fine*gust;}
      float shore=smoothstep(0.,-3.,bed);s*=.35+.65*shore;s*=mix(1.,.45,smoothstep(150.,2500.,L));
      ${wake ? 's+=wakeSlope(P);' : ''}
      vec3 n=normalize(vec3(-s.x,1.,-s.y));
      float nv=max(dot(n,-v),.02);
      float F=.02+.98*pow(1.-nv,5.);F=mix(F,F*.62+.02,clamp(lost*60.,0.,1.));
      #ifdef LAKE
      // A dark still lake is a mirror first of all.
      F=mix(min(F,.36),min(1.,F*1.35+.05),smoothstep(.45,.15,K.w));
      #endif
      vec3 r=reflect(v,n);r.y=abs(r.y)+.004;r=normalize(r);
      vec3 up=skyAt(normalize(r+vec3(0.,.05+lost*3.,0.)));float seen=0.;
      #ifdef LAKE
      seen=abs(P.y-mirrorLake.w)<.05&&distance(P.xz,mirrorLake.xy)<mirrorLake.z?mirrorOn:0.;
      #endif
      if(seen<.995){
      // March the reflected ray over the survey to mirror the real skyline.
      // Take slightly longer strides only over distant, open water. At
      // shallow shelves and whenever the ray nears land use the full search.
      float stride=smoothstep(1800.,4500.,L)*smoothstep(6.,24.,-bed);
      float d=18.;
      bool hit=false;vec3 q=P,near=P;float last=0.,gap=1e3;
      for(int i=0;i<STEPS;i++){
        q=P+r*d;
        if(q.y>P.y+2700.)break;
        float over=(q.y-groundAt(q.xz,false))/d;if(over<0.){hit=true;break;}if(over<gap){gap=over;near=q;}
        last=d;d*=${low ? '1.5' : '1.24'}+.10*stride*smoothstep(.14,.40,over);d+=14.;
        if(d>16000.)break;
      }
      if(hit){for(int i=0;i<5;i++){float m=(last+d)*.5;q=P+r*m;if(groundAt(q.xz,false)>q.y)d=m;else last=m;}
        q=P+r*d;vec3 m=haze(landColor(q),q,P);up=mix(m,up,clamp(.22+lost*9.,0.,.5));}
      // Ripples smear a shoreline or ridge: rays that just miss still carry some of it.
      else{float w=1.-smoothstep(0.,.045+lost*4.,gap);if(w>0.)up=mix(up,haze(landColor(near),near,P),w*.8);}
      }
      #ifdef LAKE
      if(seen>0.){
        float row=dot(p,vec2(.59,3.7))+t*1.18+b.g*2.6;
        float ripple=(sin(row)*(.00165+.0015*c.g)+.0011*sin(1.72*row+4.*a.g-t))*smoothstep(0.,.25,-bed)
                    *(1.-smoothstep(16.,54.,L))*(1.-smoothstep(.16,.4,K.w));
        up=mix(up,mirrored(s,v,lost,ripple),seen);
      }
      #endif
      // Green glacial water over a pale shelf.
      vec3 site=siteLight(P.xz);float depth=max(-bed,0.);
      float day=site.x*cloudShade(P);
      #ifdef LAKE
      // Rock flour in the water scatters blue-green; what lies under it is pale stone.
      vec3 body=K.rgb*(.55*skyDim()+1.35*day*sunDim());
      float stones=.82;
      if(L<190.){vec2 u=P.xz+v.xz*min(depth/nv,14.)*.55+s*depth*2.;
        float detail=texture2D(drift,u/3.1).a*.6+texture2D(drift,u/9.7).b*.7+texture2D(drift,u/1.1).a*.35;
        stones=mix(.82,detail,1.-smoothstep(40.,190.,L));}
      vec3 floorC=vec3(.235,.215,.165)*(.35+.85*stones)*(sunColor*.62*day+skyColor*.5);
      vec3 through=exp(-depth*(1.+.6/nv)*vec3(.46,.105,.085));
      #else
      vec3 body=vec3(.010,.052,.062)*(.35*skyDim()+1.15*day*sunDim());
      vec3 floorC=vec3(.17,.175,.125)*(sunColor*.55*day+skyColor*.5);
      vec3 through=exp(-depth*(1.+.6/nv)*vec3(.62,.34,.36));
      #endif
      vec3 deep=mix(body,floorC,through);
      vec3 col=mix(deep,up,F);
      // Sun glitter from the same slope variance (Cook-Torrance, Beckmann).
      vec3 h=normalize(sunDir-v);float ch=max(dot(h,vec3(0.,1.,0.)),.01);vec2 hs=h.xz/ch+s;
      float m2=max(.0012+lost*2.2,.0009);
      float D=exp(-dot(hs,hs)/m2)/(3.1416*m2*pow(ch,4.));
      col+=sunColor*day*min(D*.02/(4.*max(nv,.12)),26.)*(.25+F);
      // A thin moving line where ripples reach the stones.
      float wash=smoothstep(-.75,-.05,bed+.22*sin(t*.8+a.x*9.+p.x*.05));
      col=mix(col,vec3(.62,.66,.66)*(sunColor*.3*day+skyColor*.6),wash*.34*smoothstep(.35,.7,b.z+c.z*.6)*(1.-smoothstep(300.,1600.,L)));
      #ifdef LAKE
      // Stones at the very edge are wet and dark: a waterline, not a soft fade into the grass.
      float rim=.16+L*.0011;col*=mix(.50,1.,smoothstep(rim*.15,rim,depth+.10*rim*(b.z-.5)));
      #endif
      col=haze(col,P,cameraPosition);
      float shallow=(1.-smoothstep(9.,36.,L))*exp(-depth*.96/max(.32,nv));
      float transmission=shallow*(1.-F)*(.70+.26*(1.-smoothstep(.0,.1,depth)));
      ${wake ? `
      // The shin is closer to the surface than the gravel beneath it.
      if(L<15. && wetShins[0].w+wetShins[1].w>0.){
        float leg=0.,rimLight=0.;
        for(int i=0;i<2;i++){
          vec4 foot=wetShins[i];
          float radius=length(P.xz-foot.xy);
          float w=foot.w*(1.-smoothstep(.01,.14,abs(P.y-foot.z)));
          leg=max(leg,w*(1.-smoothstep(.06,.31,radius)));
          rimLight+=w*(1.-smoothstep(.0,.027,abs(radius-.083+.025*(c.g-.5))));
        }
        col*=1.-.42*leg;
        col+=rimLight*(.06+.6*abs(s.y))*skyColor;
        transmission=mix(transmission,max(transmission,.72*(1.-.75*F)),leg);
      }` : ''}
      gl_FragColor=vec4(col,1.-transmission);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const mesh = new T.Mesh(geo, material)
  mesh.frustumCulled = false
  mesh.renderOrder = -10
  scene.add(mesh)
}
// A round sheet for every lake, a bit wider than its shore. The shader leaves
// out what lies on land. kind: colour of the deep water, how much wind it gets.
function lakeMesh(lakes) {
  const p = [],
    kind = [],
    index = [],
    n = 40
  for (const [, x, z, level, rx, rz, , , color, wind] of lakes) {
    const first = p.length / 3,
      r = 1.42 * Math.max(rx, rz)
    p.push(x, level, z)
    kind.push(...color, wind)
    for (let i = 0; i < n; i++) {
      p.push(x + r * Math.cos((i / n) * 2 * Math.PI), level, z + r * Math.sin((i / n) * 2 * Math.PI))
      kind.push(...color, wind)
      index.push(first, first + 1 + ((i + 1) % n), first + 1 + i)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('kind', new T.Float32BufferAttribute(kind, 4))
  g.setIndex(index)
  return g
}
function waveMap(n = 256) {
  // A tiling sea from random gravity waves: slopes, and slope squared.
  const sx = new Float32Array(n * n),
    sz = new Float32Array(n * n)
  let seed = 7
  const random = () => ((seed = (seed * 16807) % 2147483647) & 0xffff) / 65536
  for (let k = 0; k < 46; k++) {
    const angle = (random() - 0.5) * 2.5,
      f = 2 + Math.floor(random() * random() * 26)
    const kx = Math.round(Math.cos(angle) * f),
      kz = Math.round(Math.sin(angle) * f),
      len = Math.hypot(kx, kz) || 1
    const amp = 1 / Math.pow(len, 0.62),
      phase = random() * 6.283
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const q = ((kx * i + kz * j) / n) * 6.28318 + phase
        const c = Math.cos(q) * amp * (1 + 0.5 * Math.sin(q))
        sx[j * n + i] += (c * kx) / len
        sz[j * n + i] += (c * kz) / len
      }
  }
  let top = 0
  for (let i = 0; i < sx.length; i++) top = Math.max(top, Math.abs(sx[i]), Math.abs(sz[i]))
  const px = new Uint8Array(n * n * 4)
  for (let i = 0; i < sx.length; i++) {
    const a = sx[i] / top,
      b = sz[i] / top
    px[4 * i] = 127.5 + 127.5 * a
    px[4 * i + 1] = 127.5 + 127.5 * b
    px[4 * i + 2] = 255 * Math.min(1, (a * a + b * b) * 0.5)
    px[4 * i + 3] = 255
  }
  const t = new T.DataTexture(px, n, n)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.anisotropy = 8
  t.generateMipmaps = t.needsUpdate = true
  return t
}
