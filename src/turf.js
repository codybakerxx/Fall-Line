import * as T from 'three'
import { uniforms as air, glsl as airGLSL, redGLSL, frostGLSL } from './air.js'
import { drawnHeight, terrainGrid } from './ground.js'
import { soilGLSL, tuftSpacing } from './soil.js'
import { CELLS, DEEP, NEAR_STEP, SPAN, X0, Z0 } from './world.js'
import { targetGLSL } from './target.js'

// Each pair of rows describes a strip of one leaf. The tip is a single
// vertex. Nearby leaves get an extra joint for the droop and twist.
function tuft(blades, short, quality) {
  const p = [], index = []
  // Split the same triangle allowance between tall leaves and a thicker
  // understorey. A short blade needs only one joint above the root.
  const joints = quality > 1 ? [.28, .54, .78] : [.36, .72]
  for (let b = 0; b < blades + short; b++) {
    let k = p.length / 3
    p.push(-1, 0, b, 1, 0, b)
    for (const h of b < blades ? joints : [.53]) {
      p.push(-1, h, b, 1, h, b)
      index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
      k += 2
    }
    p.push(0, 1, b)
    index.push(k, k + 1, k + 2)
  }
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setIndex(index)
  g.instanceCount = 0
  return g
}

const PATCH = 8, COUNT = PATCH * PATCH
function snow(x, z, side) {
  // Interior where all five factors of frostland are one.
  return x > -7890 && x + side < -2730 && z > -4750 && z + side < 640
}
export function barren(near, cover, x, z, side) {
  if (snow(x, z, side)) return true
  // The outer 80 metres blend to another survey.
  if (!near || x < X0 + 80 || z < Z0 + 80 || x + side > X0 + SPAN - 80 || z + side > Z0 + DEEP - 80) return false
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

// Spacing in metres, half-width in cells, tall leaves, low leaves, width.
// A wide, sparse second sowing takes over from the individual fine leaves.
const rings = [
  [[tuftSpacing[0], 40, 5, 5, 1.12], [.54, 40, 0, 4, 2.18]],
  [[tuftSpacing[1], 52, 6, 5, 1.07], [.62, 56, 0, 5, 2.12]],
  [[tuftSpacing[2], 62, 8, 7, 1.02], [.73, 92, 0, 5, 2.08]],
  [[tuftSpacing[3], 76, 10, 7, 1], [.88, 100, 0, 7, 2.04]],
]
const radius = ([spacing, half]) => (half - PATCH / 2) * spacing

// A cache of ground contacts, one slot for each 8 by 8 patch in the moving
// window. Spend the terrain queries once per bunch when entering the patch,
// instead of sampling the height maps again for every vertex on every frame.
function contacts(world, drawn, across, spacing) {
  const slots = new Array(across * across), halls = []
  const side = spacing * PATCH
  const wrap = i => (Math.floor(i / PATCH) % across + across) % across
  return (i, j) => {
    const slot = wrap(i) + across * wrap(j)
    const tile = slots[slot] ??= { roots: new Float32Array(COUNT * 4) }
    if (tile.i === i && tile.j === j) return tile
    tile.i = i
    tile.j = j
    tile.low = Infinity
    tile.high = -Infinity
    halls.length = 0
    for (const h of world.halls ?? []) {
      const reach = h.w + h.d + side * .5
      if (Math.abs(h.x - i * spacing - side * .5) < reach && Math.abs(h.z - j * spacing - side * .5) < reach) halls.push(h)
    }
    for (let k = 0; k < COUNT; k++) {
      const a = i + k % PATCH, b = j + Math.floor(k / PATCH)
      // Two 12-bit offsets fit exactly in a float, even at the map edge.
      let seed = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77) ^ 0x45d9f3b
      seed = Math.imul(seed ^ (seed >>> 16), 0x85ebca6b)
      seed = (seed ^ (seed >>> 13)) >>> 8
      const x = (a + (seed & 4095) / 4096) * spacing,
        z = (b + (seed >>> 12) / 4096) * spacing,
        y = drawn(x, z)
      tile.roots[4 * k] = -1
      if (y < .8 || y < (world.water?.(x, z) ?? 0) + .06 || y < (world.wadeLevel?.(x, z) ?? 0) + .04) continue
      if (halls.some(h => Math.abs((x - h.x) * h.cos - (z - h.z) * h.sin) < h.w &&
        Math.abs((x - h.x) * h.sin + (z - h.z) * h.cos) < h.d)) continue
      // Plant on the actual alternating terrain triangles, including Low.
      const dx = (drawn(x + .06, z) - y) / .06, dz = (drawn(x, z + .06) - y) / .06
      if (dx * dx + dz * dz > 1.55 ** 2) continue
      tile.low = Math.min(tile.low, y)
      tile.high = Math.max(tile.high, y)
      tile.roots[4 * k] = y
      tile.roots[4 * k + 1] = dx
      tile.roots[4 * k + 2] = dz
      tile.roots[4 * k + 3] = seed
    }
    return tile
  }
}

// A section through all sight lines to a distant patch. Only drop it if
// every corner of every terrain triangle across that section stands above
// the highest ray, and the occluder is inside the uncollapsed ground grid.
function behindRidge(world, eye, box) {
  const [leaf, grid, limit] = terrainGrid[world.quality], cell = leaf / grid
  const t = .26, x = eye.x - X0, z = eye.z - Z0
  const left = Math.floor((x + (box.min.x - eye.x) * t) / cell)
  const right = Math.ceil((x + (box.max.x - eye.x) * t) / cell)
  const top = Math.floor((z + (box.min.z - eye.z) * t) / cell)
  const bottom = Math.ceil((z + (box.max.z - eye.z) * t) / cell)
  const ray = eye.y + (box.max.y - eye.y) * t + .28
  for (let j = top; j <= bottom; j++)
    for (let i = left; i <= right; i++) {
      const y = world.height(X0 + i * cell, Z0 + j * cell)
      if (y <= ray || Math.abs(y - eye.y) > limit * .4) return false
    }
  return true
}

function patchList(g, world, maps, drawn, spacing, half, origin, far) {
  const n = half * 2, across = Math.ceil(n / PATCH), side = PATCH * spacing,
    offsets = new T.InstancedBufferAttribute(new Int16Array(across * across * 2), 2, false, COUNT),
    roots = new T.InstancedBufferAttribute(new Float32Array(across * across * COUNT * 4), 4),
    patch = contacts(world, drawn, across, spacing),
    pad = far ? 1.9 : 1.25, box = new T.Box3(), view = new T.Matrix4()
  g.setAttribute('patchAt', offsets.setUsage(T.DynamicDrawUsage))
  g.setAttribute('root', roots.setUsage(T.DynamicDrawUsage))
  let lastReach, lastView
  return (eye, matrix, frustum, reach) => {
    // Keep the window still for a whole patch. The half-patch margin
    // outside the fade allows the centre to move this far in either axis.
    const i0 = Math.round(eye.x / side) * PATCH - half, j0 = Math.round(eye.z / side) * PATCH - half
    const moved = origin.x !== i0 || origin.y !== j0
    if (!moved && lastReach === reach && lastView === frustum && (!frustum || view.equals(matrix))) return
    lastView = frustum
    lastReach = reach
    view.copy(matrix)
    origin.set(i0, j0)
    const cover = maps.cover.image?.data
    let count = 0, dirty = moved
    if (!snow(i0 * spacing, j0 * spacing, across * side)) {
      for (let j = 0; j < n; j += PATCH)
        for (let i = 0; i < n; i += PATCH) {
          const x = (i0 + i) * spacing, z = (j0 + j) * spacing
          const dx = Math.max(0, i - half - PATCH / 2, half - i - 1.5 * PATCH)
          const dz = Math.max(0, j - half - PATCH / 2, half - j - 1.5 * PATCH)
          if (dx * dx + dz * dz > (reach / spacing) ** 2) continue
          // Allow for outward lean, wind, flower heads and boots. A broad
          // vertical range first, then the actual bound on visible roots.
          box.min.set(x - pad, eye.y - 1.3 * reach - 1, z - pad)
          box.max.set(x + side + pad, eye.y + 1.3 * reach + 1.5, z + side + pad)
          if (frustum && !frustum.intersectsBox(box)) continue
          if (barren(world.near, cover, x, z, side)) continue
          const tile = patch(i0 + i, j0 + j)
          if (tile.low > tile.high) continue
          box.min.y = tile.low - .3
          box.max.y = tile.high + 1.5
          if (frustum) {
            if (!frustum.intersectsBox(box)) continue
            // Tighten the window to the same sloping disc as the shader.
            const u = Math.max(x - eye.x, eye.x - x - side, 0)
            const v = Math.max(z - eye.z, eye.z - z - side, 0)
            const rise = .82 * Math.max(tile.low - eye.y, eye.y - tile.high, 0)
            if (u * u + v * v + rise * rise > reach * reach) continue
            if (far && behindRidge(world, eye, box)) continue
          }
          if (count * COUNT >= g.instanceCount || offsets.getX(count) !== i || offsets.getY(count) !== j) dirty = true
          if (dirty) {
            offsets.setXY(count, i, j)
            roots.array.set(tile.roots, count * COUNT * 4)
          }
          count++
        }
    }
    g.instanceCount = count * COUNT
    if (dirty && count) for (const attr of [offsets, roots]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, attr.itemSize * g.instanceCount / attr.meshPerAttribute)
      attr.needsUpdate = true
    }
  }
}

const vertexShader = /* glsl */ `
attribute vec2 patchAt;
attribute vec4 root;
uniform vec2 origin;
uniform vec3 bootLeft,bootRight;
uniform float shadowStrength,clearance,airTime,pixel,range;
uniform sampler2D ground,cover,ways,drift,lightMap;
varying vec3 P,C,N,site;
varying float tip;
#ifdef CLOSE
  varying vec2 petalUV;
#endif
${targetGLSL}${redGLSL}${frostGLSL}${soilGLSL}

vec4 noise4(uint seed){
  uvec4 v=seed*uvec4(1597334673u,3812015801u,2798796415u,1979697793u);
  v^=v>>16;v*=2246822519u;v^=v>>13;
  return vec4(v>>8)/16777216.;
}
void main(){
  gl_Position=vec4(2.,2.,2.,1.);
  float y=root.x;
  if(y<0.)return;
  int id=gl_InstanceID%${COUNT};
  uint seed=uint(root.w);
  vec2 cell=origin+patchAt+vec2(id%${PATCH},id/${PATCH});
  vec2 at=(cell+vec2(seed&4095u,seed>>12)/4096.)*SPACING;
  vec3 foot=vec3(at.x,y,at.y);
  vec3 delta=foot-cameraPosition;
  float dist=length(delta);
  float away=max(length(delta*vec3(1.,.82,1.)),abs(clearance)*.85);
  vec4 r=noise4(seed);
  // Overlap both sowings, staggering the ends across individual tufts.
  float show=1.-smoothstep(REACH*range*(.58+.18*r.z),REACH*range*.98,away);
  #ifndef CLOSE
    show*=smoothstep(INNER*range*(.46+.15*r.x),INNER*range*.79,away);
  #endif
  if(show<.005)return;

  vec2 st=(at-vec2(${X0}.,${Z0}.))/vec2(${SPAN}.,${DEEP}.);
  vec4 mask=texture2D(cover,st);
  float white=frostland(at);
  if(white>.75 || mask.b>.76 || (white>.02&&(mask.a*white>.2||mask.b>.35)))return;
  float grain=(texture2D(drift,at/23.).b-.5)*1.25+(texture2D(drift,at/5.1).a-.5)*.9;
  float bare=max(smoothstep(.34,.50,max(mask.r+grain*.55,mask.g+grain*.5)),smoothstep(.3,.45,mask.b+grain*.35));
  bare=max(bare,smoothstep(.86,1.52,length(root.yz)));
  if(r.w<=bare)return;
  float red=redland(at),high=highland(at);
  if(red>.2&&r.w>mix(1.,.06+.94*smoothstep(.30,.58,mask.a+grain*.35),smoothstep(.2,.6,red)))return;

  vec3 way=texture2D(ways,st).rgb;
  float path=length(way.rg*24.-12.05);
  if(path<4.){
    // Between two trails the packed offset can reverse across a texel.
    vec2 jump=texture2D(ways,st+1.5/vec2(${SPAN}.,${DEEP}.)).rg-way.rg;
    path+=30.*step(3.2,length(jump)*24.);
    float edge=trailEdge(path,grain,high,step(.5,way.b));
    bare=max(bare,1.-smoothstep(.02,.36,edge));
  }
  vec4 light=texture2D(lightMap,st);
  vec3 meadow=meadowAt(at,y,light.b,high);
  float open=1.-max(red,white);
  bare=max(bare,max(meadow.x*open,smoothstep(.3,.75,light.b)*.72));
  if(r.w<=bare)return;

  vec4 e=noise4(seed+187751u);
  vec4 mark=target(at,.15);
  vec3 soil=texture2D(ground,st).rgb*mix(vec3(1.),meadowTint(meadow),open);
  float dry=mix(.75,meadow.y,open),vigor=mix(.42,meadow.z,open);
  float alpine_=smoothstep(mix(1050.,3200.,high),mix(2200.,3900.,high),y);
  float tall=(.135+.34*vigor)*(.71+.61*r.x)*(1.-.40*alpine_)*(1.-.54*bare);
  tall*=1.+.51*high*smoothstep(.50,.515,mask.a)*(1.-smoothstep(.535,.55,mask.a));
  // Short stubble between the rings. Mow across the whole landing field.
  vec2 field=toField(at);
  if(dot(field,field)<729.)tall=min(tall,.055);
  float b=position.z,h=position.y,side=position.x;
  vec4 leaf=noise4(seed+uint(b+1.)*27761u);

  // Different heights, folds and directions within the same crown.
  float angle=6.2832*r.y+b*2.4+1.62*(leaf.x-.5);
  vec2 d=vec2(cos(angle),sin(angle));
  vec2 sideway=vec2(-d.y,d.x);
  float lean=.20+.77*leaf.y;
  float len=tall*(.56+.67*leaf.z);
  float width=(.0025+.0051*leaf.w)*WIDTH;
  float shape=.94-.32*h-.62*h*h;
  bool weed=e.y<.13*(1.-.65*dry)&&leaf.x>.34;
  if(weed){
    // Low rosettes of broad lanceolate leaves between the fine grasses.
    width*=1.6+.92*leaf.x;
    len*=.52+.25*leaf.w;
    lean=.50+.66*leaf.y;
    shape=.17+(3.25+leaf.z)*h*(1.-h)*(1.+(.46-leaf.x)*(.55-h));
  }
  bool low=false,flower=false,petal=false;
  #ifndef CLOSE
    len*=1.12;
  #else
    low=b>=TALL;
    if(low){
      // Older outer leaves curl out along the ground, bridging the gaps
      // between crowns.
      len*=.49+.29*leaf.x;
      width*=1.63;
      lean=.67+.48*leaf.y;
    }
    flower=e.x<(.009+.034*vigor)*(1.-.72*dry)&&tall>.10&&b<6.5;
    petal=flower&&b<4.5;
    if(flower){
      // Five cupped petals and the stem they share. All parts follow the
      // same wind and boot bend so the flower head never leaves its stalk.
      low=false;
      len=max(.17,tall*1.14);
      lean=.085;
      d=vec2(cos(6.2832*r.y),sin(6.2832*r.y));
      width=.0019;
      shape=.95;
    }
  #endif

  float t=petal?1.:h;
  // Estimate coverage at the actual drawing-buffer resolution, in either
  // orientation. A side-on blade or a fading tip loses contrast and moves
  // less before it becomes narrower than a pixel. Keep the whole flower
  // on one motion curve so its head and stalk never separate.
  float px=max(.0001,pixel*dist);
  float face=min(1.,(abs(dot(d,delta.xz))+abs(delta.y))/max(.001,dist));
  float coverage=face*width*show/px;
  #if LEVEL==0
    float thin=max(.81*smoothstep(.003,.012,px),1.-smoothstep(.21,1.27,coverage));
  #else
    float thin=1.-smoothstep(.09,.82,coverage);
  #endif
  if(!flower){
    t*=1.-.13*thin*smoothstep(.66,1.,h);
    shape*=1.+.42*thin*h;
  }
  float curl=t*(.29+.71*t);
  float gust=texture2D(drift,at/46.+airTime*vec2(.05,.032)).r-.42;
  float flutter=.026*sin(airTime*3.2+dot(at,vec2(2.1,1.6))+e.z*2.+(flower?0.:leaf.z));
  float wave=.063*sin(airTime*1.63+dot(at,vec2(.82,.55))+2.*gust);
  vec2 bend=d*lean+vec2(.8,.6)*((.43*gust+wave)*(1.-.78*thin)+flutter*(1.-.94*thin));
  if(!flower)bend+=vec2(e.x-.35,e.w-.5)*.28+sideway*(leaf.z-.5)*.30;
  float press=0.;
  #ifdef CLOSE
    if(shadowStrength>0.){
      // The shadow pass supplies posed, world-space ankles, even on Low
      // and in replays. Lift a foot and the spring pressure falls away.
      vec3 a=foot-bootLeft,c=foot-bootRight;
      a.y+=.11;c.y+=.11;
      vec2 weight=1.-smoothstep(vec2(.005),vec2(.19),vec2(dot(a,a),dot(c,c)));
      press=clamp(weight.x+weight.y,0.,1.);
      bend=bend*(1.-.58*press)+3.25*(a.xz*weight.x+c.xz*weight.y);
    }
  #endif
  // Stagger the roots across the slope independently of the final lean.
  // Project each offset onto the ground so the outer leaves stay rooted.
  float reach=low?.91:.63;
  vec2 spread=(d*(leaf.w-.40)+sideway*(leaf.x-.5))*min(.26,SPACING*reach);
  if(flower)spread=vec2(0.);
  float twist=flower?0.:(leaf.w-.5)*(weed?2.18:1.48)*t;
  vec2 across=normalize(vec2(-d.y,d.x)+d*twist);
  if(flower&&b>5.5)across=d;
  float lift=1.-.54*press;
  float footprint=min(width*2.15,max(width,(.55+.21*thin)*px));
  vec2 offset=spread+len*curl*bend;
  float up=len*t*(1.-.47*lean*t*t)*lift;
  vec3 v=vec3(offset.x,up+dot(spread,root.yz),offset.y);
  if(!petal)v.xz+=across*side*footprint*shape;
  tip=t*(1.-.48*thin);
  float straw=smoothstep(.53,1.09,.66*dry+.25*e.y+.51*leaf.x);
  vec3 fresh_=mix(vec3(.064,.111,.045),vec3(.126,.141,.053),dry);
  vec3 green=mix(soil,fresh_,.69*open)*mix(.65,1.18,e.w)*mix(.77,1.21,leaf.w);
  vec3 tint=mix(green,vec3(.241,.186,.078)*(.68+.56*leaf.z),straw*open);
  if(weed&&!flower)tint*=mix(vec3(.74,.93,1.24),vec3(1.13,1.05,.79),e.z);
  tint*=mix(vec3(.55,.58,.45),vec3(1.32,1.28,1.08),t);
  if(low)tint*=.86;
  tint*=1.+.15*side*(1.-thin);
  vec3 bank=vec3(-root.y,1.,-root.z);
  float fold=weed&&!flower?.49:.19;
  vec2 blade=d*(.43-.27*t)+across*(fold*side);
  N=normalize(bank+vec3(blade.x,0.,blade.y)*(1.-.74*thin));
  #ifdef CLOSE
    petalUV=vec2(0.,-1.);
    if(petal){
      // Reuse the leaf joints. Shorten the last interval to round the
      // rim, tilt the whole cup and curl its two edges up independently.
      float a=6.2832*r.y+1.256637*b+.14*(leaf.x-.5);
      vec2 radial=vec2(cos(a),sin(a)),edge=vec2(-radial.y,radial.x);
      float size=(.009+.009*e.y)*(.92+.16*leaf.w);
      float reach_=h*(1.57-.57*h);
      float rim=side*(.06+.50*sqrt(max(0.,4.*h*(1.-h))));
      float cup=.32+.38*r.x+.14*leaf.y;
      vec2 disk=radial*reach_+edge*rim;
      v.xz+=size*disk;
      v.y+=size*(.23*h+cup*h*h+.39*dot(disk,d)+.27*rim*rim+.08*rim);
      vec2 slope=radial*(.23+1.7*cup*h)+.39*d+edge*(.59*rim+.08);
      N=normalize(vec3(-slope.x,1.,-slope.y));
      vec3 violet=mix(vec3(.026,.019,.178),vec3(.123,.033,.248),r.z);
      vec3 hue=e.z<.69?violet:e.z<.87?vec3(.49,.249,.018):vec3(.47,.45,.37);
      tint=mix(vec3(.26,.157,.016),hue*(.58+.94*h),smoothstep(.0,.38,h));
      petalUV=vec2(side,h);
    }
  #endif
  // Thin silhouettes tend back to the soil colour before they vanish.
  C=mix(soil,tint,show*(.60+.40*width/footprint)*(1.-(petal?.26:.65)*thin));
  C=mix(C,mark.rgb*.87,mark.a);
  site=light.rgb;
  #if LEVEL==0
    site.x*=mix(1.,light.a,1.-.65*high*smoothstep(.3,.8,site.z));
  #endif
  P=foot+v*show-vec3(0.,.009,0.);
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`

const fragmentShader = /* glsl */ `
varying vec3 P,C,N,site;
varying float tip;
#ifdef CLOSE
  varying vec2 petalUV;
#endif
${airGLSL}
void main(){
  vec3 n=normalize(N),v=cameraPosition-P;
  float dist=max(length(v),.001);
  v/=dist;
  float s=site.x*cloudShade(P)*ridgeShade(P,n,dist);
  float front=.10+.9*max(dot(n,sunDir),0.);
  float back=pow(max(dot(-v,sunDir),0.),3.)*tip;
  vec3 c=C*(sunColor*s*(front+back*vec3(.91,1.,.55))+
    skyColor*(.35+.65*site.y)*(.63+.37*tip)+
    sunColor*vec3(.19,.21,.12)*site.z*(1.-site.x));
  if(late.y>.02)c+=C*lampLight(P,n);
  #ifdef CLOSE
    // Fine radial ridges only resolve within arm's reach.
    if(petalUV.y>=0.&&dist<1.15){
      float u=petalUV.x,h=petalUV.y;
      float rib=cos(17.*u+1.8*h)*.065-.23*exp(-55.*u*u)+.09*abs(u);
      c*=1.+rib*(1.-smoothstep(.44,1.15,dist))*smoothstep(.06,.32,h);
    }
  #endif
  gl_FragColor=vec4(haze(c*bootShade(P),P,cameraPosition),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function addTurf(scene, world, maps, shadows, economy = () => false) {
  const quality = world.quality, [leaf, grid] = terrainGrid[quality],
    drawn = drawnHeight(world, leaf / grid),
    frustum = new T.Frustum(), matrix = new T.Matrix4(),
    range = { value: 1 }, pixel = { value: .002 }, clearance = { value: 0 },
    settings = rings[quality]
  const meshes = settings.map(([spacing, half, blades, short, width], ring) => {
    const g = tuft(blades, short, quality), reach = radius(settings[ring]), origin = new T.Vector2(),
      select = patchList(g, world, maps, drawn, spacing, half, origin, !!ring)
    const mesh = new T.Mesh(g, new T.ShaderMaterial({
      side: T.DoubleSide,
      defines: {
        LEVEL: quality, SPACING: spacing.toFixed(3), WIDTH: width.toFixed(3), REACH: reach.toFixed(3),
        ...(ring ? { INNER: radius(settings[0]).toFixed(3) } : { CLOSE: 1, TALL: blades.toFixed(1) }),
      },
      uniforms: {
        ...air, ...shadows.uniforms, range, pixel, clearance,
        ground: { value: maps.ground }, cover: { value: maps.cover }, ways: { value: maps.ways },
        origin: { value: origin },
      },
      vertexShader,
      fragmentShader: shadows.glsl + fragmentShader,
    }))
    mesh.name = ring ? 'Grass beyond' : 'Grass and wildflowers'
    mesh.frustumCulled = false
    // Let the opaque mountain, rooms and rocks hide the fragments behind
    // them with the depth test, before shading the thin leaves.
    mesh.renderOrder = 2
    mesh.visible = false
    scene.add(mesh)
    return { mesh, reach, select }
  })
  let previous
  return {
    update(camera, time) {
      const eye = camera.position, m = camera.matrixWorld.elements
      const high = eye.y - world.height(eye.x, eye.z)
      clearance.value = high
      pixel.value = 2 / (camera.projectionMatrix.elements[5] * (scene.userData.size?.y ?? 720))
      const target = economy() ? .73 : 1
      // Ease changes in budget. Never change the seed or move a plant.
      const step = previous === undefined ? 1 : Math.min(.07, Math.abs(time - previous)) * .38
      range.value += T.MathUtils.clamp(target - range.value, -step, step)
      previous = time
      // Without an up-to-date view matrix keep the full patch window.
      const ready = eye.x === m[12] && eye.y === m[13] && eye.z === m[14]
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      if (ready) frustum.setFromProjectionMatrix(matrix)
      for (const { mesh, reach, select } of meshes) {
        const radius = reach * range.value
        const near = Math.abs(high) < radius * 1.16
        if (near) select(eye, matrix, ready && frustum, radius)
        mesh.visible = near && mesh.geometry.instanceCount > 0
      }
    },
  }
}
