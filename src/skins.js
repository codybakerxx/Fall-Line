import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { earthGLSL, surfaceGLSL } from './ground.js'
import { DIRT, GLASS, PARK_NET, PARK_SNOW, PLAIN } from './build.js'
import { PANE } from './house.js'
import { DIGIT, paintSigns } from './signs.js'
import { release } from './thrift.js'

// A builder's faces, or the arrays a worker made of them, on the GPU. The
// builder is empty after that, so that nothing is kept twice.
export function meshOf(b, g = new T.BufferGeometry()) {
  const { index, ...rest } = b.arrays?.() ?? b
  for (const k in rest) {
    const short = rest[k] instanceof Int16Array
    g.setAttribute(k, new T.BufferAttribute(rest[k], short ? 4 : 3, short))
  }
  g.setIndex(new T.BufferAttribute(index, 1))
  g.computeBoundingSphere()
  if (b.arrays) for (const k of ['p', 'n', 'c', 's', 'i']) b[k] = []
  return g
}
// What everything built wears: scanned boards, logs, slate and rubble, paint,
// steel, glass, cloth, lamps and lettering. One shader in a few versions.
//   moving  many copies of one thing, each with its own place and tilt
//   indoor  lit by lamps, the fire and the windows instead of the open sky
//   clear   see-through glass
export const LAMPS = 7,
  PANES = 8
export async function makeSkins(scene, world, maps, shadows) {
  const signs = new T.CanvasTexture(await paintSigns(world.low ? 0.5 : 1))
  signs.colorSpace = T.SRGBColorSpace
  signs.flipY = false
  signs.anisotropy = 8
  maps.give?.(signs)
  const uniforms = {
    ...air,
    ...shadows.uniforms,
    detail: { value: maps.detail },
    relief: { value: maps.relief },
    ways: { value: maps.ways },
    slopes: { value: null },
    sky: { value: maps.sky },
    signs: { value: signs },
    // Houses with a furnished room behind their windows.
    live: { value: new T.Vector3(-1, -1, -1) },
  }
  const vertexShader = `
    attribute vec3 paint,skin;varying vec3 P,N,C;varying vec3 S;varying float number;
    #ifdef MOVING
    attribute vec4 spot;attribute vec3 tilt;
    #endif
    void main(){
      vec3 v=position,n=normal,tint=paint;number=0.;
      #ifdef MOVING
      number=tilt.z;
      #ifdef LOCAL_FLEX
      flex(v,n,tint,tilt);
      #endif
      float c=cos(tilt.y),s=sin(tilt.y);v.xy=vec2(c*v.x-s*v.y,s*v.x+c*v.y);n.xy=vec2(c*n.x-s*n.y,s*n.x+c*n.y);c=cos(tilt.x);s=sin(tilt.x);v.yz=vec2(c*v.y-s*v.z,s*v.y+c*v.z);n.yz=vec2(c*n.y-s*n.z,s*n.y+c*n.z);c=cos(spot.w);s=sin(spot.w);v=vec3(c*v.x+s*v.z,v.y,-s*v.x+c*v.z)+spot.xyz;n=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);
      #if defined(FLEX) && !defined(LOCAL_FLEX)
      flex(v,n,tint,spot.xyz);
      #endif
      #endif
      P=v;N=n;C=tint;S=skin;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`
  const fragmentShader = `
    varying vec3 P,N,C;varying vec3 S;varying float number;uniform sampler2D sky,signs;uniform vec3 live;
    ${airGLSL}${surfaceGLSL}${shadows.glsl}
    #if !defined(MOVING) && !defined(INDOOR) && !defined(CLEAR_GLASS)
    uniform sampler2D ways;
    ${earthGLSL}
    #endif
    #ifdef INDOOR
    uniform vec4 lampAt[${LAMPS}];uniform vec3 lampTint[${LAMPS}];uniform vec4 paneAt[${PANES}];uniform vec3 paneFace[${PANES}];uniform float flicker;
    #endif
    vec3 mirror(vec3 r){float e=degrees(asin(clamp(r.y,-1.,1.)));vec3 c=textureLod(sky,vec2(atan(r.z,r.x)/6.2831853+.5,skyRow(e)),3.).rgb;c=skyTop(c,r,e);return mix(vec3(.05,.07,.05)*3.,mix(horizonColor(r),c*c*4.,smoothstep(-.6,7.5,e)),smoothstep(-.12,.06,r.y));}
    // Light on a surface: the open air, or a room.
    vec3 shine(vec3 albedo,vec3 n,vec3 site,float shadow,float occlusion,float rough){
      #ifdef INDOOR
      vec3 v=normalize(cameraPosition-P),sum=vec3(.44,.39,.335)*(.74+.26*n.y);
      for(int i=0;i<${LAMPS};i++){
        if(lampAt[i].w<=0.)continue;
        vec3 l=lampAt[i].xyz-P;float d=length(l);l/=max(d,.01);
        float k=lampAt[i].w*(i==0?flicker:1.)/(1.+1.1*d*d);
        sum+=lampTint[i]*k*(max(dot(n,l),0.)*.85+.15);
        sum+=lampTint[i]*k*pow(max(dot(n,normalize(l+v)),0.),mix(90.,8.,rough))*(1.-rough)*1.4;
      }
      for(int i=0;i<${PANES};i++){
        if(paneAt[i].w<=0.)continue;
        vec3 l=paneAt[i].xyz-P;float d2=dot(l,l);l/=sqrt(d2);
        sum+=skyColor*paneAt[i].w*max(dot(n,l),0.)*max(dot(paneFace[i],-l),0.)/(d2+paneAt[i].w)*1.5;
      }
      #if LEVEL>0
      sum+=sunColor*.8*max(dot(n,sunDir),0.)*shadow*cloudShade(P);
      #endif
      return albedo*sum*mix(occlusion,1.,.25);
      #else
      return lit(albedo,n,P,site,shadow,occlusion,cameraPosition,rough);
      #endif
    }
    void main(){
      vec3 n=normalize(N+vec3(0.,1e-5,0.)),v=normalize(cameraPosition-P);float dist=distance(P,cameraPosition);
      #ifdef CLEAR_GLASS
      // Seen through, with the sky in it at a shallow angle.
      if(dot(n,v)<0.)n=-n;
      float f=.05+.95*pow(1.-max(dot(n,v),0.),5.);vec3 r=reflect(-v,n);
      vec3 g=mirror(r)*(cloudShade(P)*.4+.6);
      #ifdef INDOOR
      g*=.35;
      #endif
      #ifdef MOVING
      // Numbered cabins use tinted panoramic glazing. Leave a clear view
      // through the middle and build the sky reflection at grazing angles.
      if(number>.5){
        float fresnel=clamp(f+.13,.0,1.);
        vec3 pane=vec3(.019,.058,.078)+g*vec3(.66,.86,1.)*fresnel;
        gl_FragColor=vec4(haze(pane,P,cameraPosition),min(.88,.12+fresnel*.76));
      }else
      #endif
      gl_FragColor=vec4(haze(g*f+vec3(.010,.016,.015)*3.,P,cameraPosition),clamp(f+.10,0.,.95));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      return;
      #endif
      float layer=floor(S.z+.5);vec3 site=siteLight(P.xz);
      #ifdef INDOOR
      float shadow=LEVEL>0?ridgeShade(P,n,dist):0.;
      #else
      float shadow=ridgeShade(P,n,dist);
      #endif
      vec3 c;
      if(layer==44.||layer==45.){
        // Words. A number is up to three digits, centred in its square.
        vec4 ink=vec4(1.);vec3 ground=C;
        if(layer==45.){
          float value=floor(number+.5),count=value>99.?3.:value>9.?2.:1.,x=S.x*3.+(count-3.)*.5,k=floor(x);
          float on=step(0.,k)*step(k,count-.5),digit=mod(floor(value/pow(10.,count-1.-k)+.001),10.);
          vec2 q=vec2((digit+clamp(x-k,.02,.98))*${DIGIT.u.toFixed(6)},S.y*${DIGIT.v.toFixed(6)});
          // Derivatives must stay continuous across digit boundaries or
          // the atlas picks a neighbouring letter's mip at the seam.
          vec2 span=S.xy*vec2(${(3*DIGIT.u).toFixed(6)},${DIGIT.v.toFixed(6)});
          float a=textureGrad(signs,q,dFdx(span),dFdy(span)).r*on;
          if(a<.4 || abs(x-k-.5)>.475)discard;
          c=shine(C,n,site,shadow,1.,.5);
        }else c=shine(texture2D(signs,S.xy).rgb,n,site,shadow,1.,.6);
      }else if(layer==43.)c=C*mix(1.1,5.,late.y);
      else if(layer>${GLASS - 0.5}&&layer<42.5){
        if(S.y<${PANE + 0.5}&&any(lessThan(abs(live-S.x),vec3(.3))))discard;
        bool glass=layer<${GLASS + 0.5},coat=layer>41.5;
        vec3 r=reflect(-v,n);float f=glass?.13+.87*pow(1.-max(dot(n,v),0.),4.):coat?.045+.8*pow(1.-max(dot(n,v),0.),5.):.22;
        if(glass){r=normalize(r+vec3(0.,(texture2D(drift,P.xz*.11+P.y*.07).a-.5)*.05,0.));}
        vec3 room=vec3(.055,.050,.042)*(.45+.9*smoothstep(-.4,.5,-v.y+.25*sin(P.y*2.6)))*(.7+.6*step(.5,fract((P.x+P.z)*.23+v.x*1.7)));
        vec3 base=glass?room:C*(coat?1.:.86+.2*texture2D(drift,S.xy*.7).b);
        c=shine(base,n,site,shadow,1.,glass?.05:coat?.3:.35);
        #ifndef INDOOR
        // Somebody is at home behind two windows out of three.
        if(glass&&late.y>.02){float who=fract(sin(dot(floor(vec2(P.x+P.z,P.y)*vec2(.33,.36)),vec2(12.9898,78.233)))*43758.5453);
          c+=late.y*step(.32,who)*mix(vec3(1.5,.74,.28),vec3(1.35,.95,.55),fract(who*7.3))*(.55+.75*fract(who*3.7))*(.55+.6*smoothstep(-.4,.6,-v.y+.3*sin(P.y*2.6)))*(.5+.5*max(dot(n,v),0.));}
        #endif
        #ifdef INDOOR
        c+=vec3(.35,.31,.26)*f*(.4+.6*smoothstep(-.5,.8,r.y));
        #else
        c+=mirror(r)*f*(glass?.9:coat?.55:.35)*(coat?.35+.65*site.y:1.);
        #endif
      }else if(layer==${PARK_NET}.) {
        // The safety mesh is knotted nylon. A strip of woven tape stays
        // visible when the individual knots become smaller than a pixel.
        vec2 uv=S.xy*vec2(6.,7.);
        vec2 fw=fwidth(uv);
        vec2 wire=1.-smoothstep(vec2(.012),vec2(.033)+.54*fw,abs(fract(uv+.5)-.5));
        wire*=1.-smoothstep(vec2(.08),vec2(.44),fw);
        float edge=min(S.y,1.-S.y),coverage=max(wire.x,wire.y);
        if(coverage<.36&&edge>.042)discard;
        vec3 cord=edge<.042?C*.82:mix(vec3(.32,.38,.44),C,smoothstep(.35,.86,coverage));
        c=shine(cord,n,site,shadow,1.,.8);
      }else if(layer==${PARK_SNOW}.) {
        // S is in metres down and across a jump, C encodes the dye layout.
        // The course markings are in the snow itself, including on curved lips.
        vec4 granules=texture2D(drift,P.xz/3.1)-.5;
        float wall=1.-smoothstep(.62,.91,n.y),u=S.y+.012*granules.g;
        // Approximate the arc distance along the wall. The snowcat leaves
        // 6 cm ribs and a raised white line where 4.8 m passes overlap.
        // Fade each frequency separately before undersampling can flicker.
        float combAt=u;
        if(C.b>0.&&C.r==0.)combAt+=sign(u)*.03*pow(max(0.,abs(u)-6.),3.4);
        float px=max(.001,fwidth(combAt)),wave=combAt*104.72;
        float comb=(1.-smoothstep(.009,.032,px))*(.79+.4*granules.a);
        float pass=fract(combAt/4.8+.5)-.5;
        float crease=(1.-smoothstep(.003,.017+px*.15,abs(pass)))*.15/(.15+px);
        float ridge=(1.-smoothstep(.002,.01+px*.15,abs(pass+.016)))*.1/(.1+px);
        float rib=(.28+.54*cos(wave)+.18*cos(2.*wave)*comb)*comb;
        float rake=cos(combAt*26.18)*(1.-smoothstep(.027,.115,px))*.18;
        vec3 paint=vec3(.529,.609,.734)*(1.-vec3(.18,.14,.10)*(rib+crease*.73-ridge*.77+rake));
        paint*=mix(vec3(1.),vec3(.72,.81,.94),wall);
        vec3 b=bump(7.,P.xz/8.);
        n=normalize(n+vec3(b.x*.24-sin(wave)*comb*.19,0.,b.y*.24));
        // Faint scars in the corduroy where earlier boards cut across a
        // sprayed edge. Keep narrow cuts stable as the view moves past.
        float old=abs(u-.79*sin(.095*S.x+.42)-1.2+.028*granules.g);
        old=min(old,abs(u+2.5+1.03*sin(.08*S.x-.79)+.018*granules.a));
        float groove=(1.-smoothstep(.02,.068+px,old))*.12/(.12+px);
        paint*=1.-groove*vec3(.16,.14,.10)*clamp(.67+.9*granules.r,.15,1.);
        float mark=0.,blue=0.;
        float dq=max(.001,fwidth(S.x)),du=max(.001,fwidth(u));
        if(C.r>0.){
          // Hand-sprayed blue on both shoulders through the takeoff,
          // knuckle and upper landing. Let abrasion break up the edges.
          // Feather out onto the darker, already tracked piste at the
          // toes of the jumps. C.b stores the first metre of snow depth.
          if(C.g<.98){
            float depth=C.b*(1.+.23*granules.g);
            float worked=smoothstep(.02,.94,depth);
            vec3 track=vec3(.356,.469,.662)*(1.+.09*granules.b+.06*granules.a);
            paint=mix(track,paint,worked);
          }
          float halfDeck=C.r*8.,gap=C.g*32.,across=abs(u)-halfDeck;
          float d=min(abs(S.x+.16),abs(S.x-(gap-.47)));
          mark=(1.-smoothstep(.073,.149+.62*dq,d+.087*granules.a))*(1.-smoothstep(-.14,0.,across));
          mark*=.35/(.35+dq);
          float margin=abs(across+.19+.057*granules.r+.027*sin(S.x*1.3));
          float shoulder=(1.-smoothstep(.035,.105+du,margin+.06*granules.b))*.15/(.15+du);
          float faded=smoothstep(-8.,-1.2,S.x)*(1.-smoothstep(gap+13.,gap+29.,S.x));
          mark=max(mark,shoulder*faded*clamp(.81+.45*granules.a-.35*granules.g,.38,1.));
          if(C.g<.98){
            // Double stripe at the takeoff, with sight ticks below the
            // landing for depth in flat light. The launch stays clear.
            float lip=abs(S.x+.73+.054*granules.a);
            blue=(1.-smoothstep(.148,.248+.45*dq,lip))*(1.-smoothstep(-.35,-.13,across))*.36/(.36+dq);
            float tick=abs(mod(S.x-gap+2.5,5.)-2.5);
            float spot=(1.-smoothstep(.05,.16+dq,tick))*.35/(.35+dq);
            spot*=smoothstep(-1.37,-1.16,across)*(1.-smoothstep(-.15,.02,across));
            mark=max(mark,spot*smoothstep(gap+1.,gap+4.,S.x)*(1.-smoothstep(gap+39.,gap+49.,S.x)));
            float line=abs(across+.36+.03*granules.b);
            blue=max(blue,(1.-smoothstep(.04,.15+du,line))*.21/(.21+du)*smoothstep(-15.,-7.,S.x)*(1.-smoothstep(-3.,-1.,S.x)));
          }
        }else if(C.b>0.){
          // Approximate the width of the spray on the nearly vertical
          // coping. S.y is horizontal distance, not distance up the wall.
          float across=abs(u)-C.b*16.;
          float rim=abs(across+.083+.024*granules.g+.006*sin(S.x*1.3));
          float ends=smoothstep(9.,14.,S.x)*(1.-smoothstep(-16.,-10.,S.x-C.g*512.));
          blue=(1.-smoothstep(.068,.122+.5*du,rim))*.20/(.20+du)*ends;
          float seam=abs(across-.22+.026*granules.b);
          mark=(1.-smoothstep(.025,.073+du,seam))*.11/(.11+du);
          float tick=abs(mod(S.x+6.,12.)-6.);
          float cuts=(1.-smoothstep(.08,.18+dq,tick+.025*granules.g))*.27/(.27+dq);
          cuts*=smoothstep(-2.55,-2.25,across)*(1.-smoothstep(-.25,.02,across));
          float bollard=abs(mod(S.x+12.,24.)-12.);
          float lipTick=(1.-smoothstep(.14,.26+dq,bollard))*.48/(.48+dq);
          lipTick*=smoothstep(-.9,-.79,across)*(1.-smoothstep(-.28,-.17,across));
          mark=max(max(mark,.92*cuts),lipTick)*ends;
        }
        paint=mix(paint,vec3(.006,.194,.734),clamp(blue*(1.10-.27*granules.a),0.,1.));
        paint=mix(paint,vec3(.009,.088,.477),clamp(mark*(1.05-.28*granules.b),0.,1.));
        c=shine(paint*(1.+.14*granules.r),n,site,shadow,1.,.40)+vec3(.02,.05,.09)*site.y*skyDim();
      }else if(layer==48.){
        vec2 q=S.xy*2.4;float wear=texture2D(drift,q*.05).g*.5+texture2D(drift,q*.31).a*.3+texture2D(drift,q*1.9).b*.2;
        c=shine(C*(.72+.56*wear),n,site,shadow,.62+.38*smoothstep(-.9,.2,n.y),.85);
      #if !defined(MOVING) && !defined(INDOOR) && !defined(CLEAR_GLASS)
      }else if(layer==${DIRT}.){
        // Continue the surveyed tread across the ramp. Loose stone reaches
        // onto the deck in patches, with no material split at the shoulder.
        vec2 to=texture2D(ways,nearAt(P.xz)).rg*24.-12.05;
        vec4 clod=clods(P.xz);
        float dry=meadowAt(P.xz,P.y,site.z,0.).y;
        float rim=trailEdge(length(to),grainAt(P.xz),0.,0.)+.18*clod.r+.09*clod.a;
        float shoulder=smoothstep(-.60,.12,rim+.34*clod.b);
        float path=1.-.56*smoothstep(-.26,.35,rim+.26*clod.g);
        Earth bed=trailBed(P,dist,length(fwidth(P)),n,clod,dry,0.,0.,0.,path,rim,shoulder,to);
        vec3 color=bed.color;
        // On a steep flank, project crushed stone into the bank as well.
        float flank=1.-smoothstep(.35,.72,n.y);
        if(flank>0.)color*=mix(vec3(1.),bankTone(4.,P/1.24,smoothstep(.2,.8,abs(n.x))),.77*flank);
        float hollow=hollowAt(bed.relief.z);
        n=earthNormal(n,bed.relief.xy*1.04);
        c=shine(color*(1.-.17*hollow),n,site,shadow,bed.shade-.38*hollow,bed.roughness);
      #endif
      }else{
        bool cloth=layer>45.5;float skin=cloth?${PLAIN}.:layer;
        vec3 t=tone(skin,S.xy),b=bump(skin,S.xy);
        float keep=layer>${PLAIN - 0.5}&&layer<${PLAIN + 0.5}||cloth?.35:1.;
        if(cloth){
          // Two sets of threads, closed up where they are too fine to see.
          vec2 q=S.xy*150.;float fine=1.-smoothstep(.15,.6,max(fwidth(q.x),fwidth(q.y)));
          t*=mix(1.,.80+.4*abs(sin(q.x*3.1416))*abs(sin(q.y*3.1416)),fine);keep=.2;
        }
        // The bump follows the face through screen derivatives of its uv.
        vec3 dx=dFdx(P),dy=dFdy(P);vec2 ux=dFdx(S.xy),uy=dFdy(S.xy);
        vec3 tu=dx*uy.y-dy*ux.y,tv;tu=dot(tu,tu)>1e-16?normalize(tu):normalize(vec3(n.y,-n.x,1e-3));tv=cross(n,tu);tv=dot(tv,tv)>1e-10?normalize(tv):vec3(0.);
        n=normalize(n+(tu*b.x+tv*b.y)*.8*keep);
        #ifdef INDOOR
        float under=1.;
        #else
        float under=.62+.38*smoothstep(-.9,.2,n.y);
        #endif
        vec3 paint=C*(cloth?t:mix(vec3(1.),t,keep));
        #ifndef INDOOR
        #ifndef MOVING
        float white=frostAt(P.xz);if(white>.01)paint=mix(paint,vec3(.62,.67,.74),white*smoothstep(.34,.52,N.y+(texture2D(drift,P.xz/2.7).a-.5)*.22+(texture2D(drift,P.xz/.9).g-.5)*.12));
        #endif
        #endif
        c=shine(paint,n,site,shadow,under*(.6+.6*b.z),cloth?1.:.92);
      }
      gl_FragColor=vec4(haze(c,P,cameraPosition),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  // Sun comes in at the windows of the houses.
  const cast = `varying vec3 S;void main(){if(S.y<${PANE + 0.5}||(S.z>${PARK_NET - 0.5}&&S.y>.042&&S.y<.958))discard;gl_FragColor=vec4(1.);}`
  function skin({ moving = false, indoor = null, clear = false, cut = '' } = {}) {
    const defines = { LEVEL: world.quality }
    if (moving) defines.MOVING = 1
    if (indoor) defines.INDOOR = 1
    if (clear) defines.CLEAR_GLASS = 1
    const own = indoor ? { ...uniforms, ...indoor } : uniforms
    return new T.ShaderMaterial({
      uniforms: own,
      defines,
      vertexShader,
      fragmentShader: cut ? fragmentShader.replace('void main(){\n      vec3 n=', cut + '\n      vec3 n=') : fragmentShader,
      ...(clear ? { transparent: true, depthWrite: false, side: T.DoubleSide } : {}),
    })
  }
  const shade = (moving) => new T.ShaderMaterial({ uniforms, defines: { LEVEL: world.quality, ...(moving ? { MOVING: 1 } : {}) }, vertexShader, fragmentShader: cast })
  const still = skin(),
    stillShade = shade(false),
    moving = skin({ moving: true }),
    movingShade = shade(true),
    movingGlass = skin({ moving: true, clear: true })
  // Give a fleet the same vertex motion in the visible and shadow passes.
  function flex(glsl, extra) {
    const color = skin({ moving: true }), depth = shade(true)
    for (const m of [color, depth]) {
      m.defines.FLEX = 1
      m.uniforms = { ...uniforms, ...extra }
      m.vertexShader = glsl + vertexShader
    }
    return { color, depth }
  }
  // Many copies of one builder. Fill `spot` with x, y, z and heading, and
  // `tilt` with pitch, lean and the number painted on it.
  function fleet(builder, count, { clear = false, shadow = true, motion = null } = {}) {
    const g = meshOf(builder, new T.InstancedBufferGeometry()),
      spot = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4),
      tilt = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3)
    spot.setUsage(T.DynamicDrawUsage)
    tilt.setUsage(T.DynamicDrawUsage)
    g.setAttribute('spot', spot)
    g.setAttribute('tilt', tilt)
    g.instanceCount = count
    release(g, ['spot', 'tilt'])
    const mesh = new T.Mesh(g, motion?.color ?? (clear ? movingGlass : moving))
    mesh.frustumCulled = false
    if (clear) mesh.renderOrder = 8
    scene.add(mesh)
    if (!clear && shadow) shadows.add(mesh, motion?.depth ?? movingShade, 2)
    return { mesh, spot, tilt }
  }
  return { uniforms, skin, still, stillShade, fleet, flex }
}
