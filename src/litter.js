import * as T from 'three'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { surfaceGLSL, terrainGrid, drawnHeight } from './ground.js'
import { fields, mix, rng } from './world.js'

// A handful of windrows along the verge. Root segments, chips of shale,
// leaves and pebbles share a single low-poly spindle and a single draw.
// The ring stores 3 m squares. Revisiting a cell produces identical debris.
const cell = 3, perCell = 56, stride = 15
function stone() {
  const p = [-1, -.1, 0], indices = []
  for (const x of [-.58, .59]) {
    for (let j = 0; j < 6; j++) {
      const a = (j + .15 * x) * Math.PI / 3
      p.push(x, Math.sin(a), Math.cos(a))
    }
  }
  p.push(1, .08, 0)
  for (let i = 1; i <= 6; i++) {
    const j = i % 6 + 1
    indices.push(0, j, i, i, j, j + 6, i, j + 6, i + 6, 13, i + 6, j + 6)
  }
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setIndex(indices)
  return g
}
function onTarget(x, z) {
  for (const f of fields) if ((x - f.x) ** 2 + (z - f.z) ** 2 < 27 ** 2) return true
  return false
}
export function litterPatch(world, floor, i, j, out, start) {
  const rand = rng(Math.imul(i, 83492791) ^ Math.imul(j, 19349663) ^ 0x94e13ae)
  const soil = {}
  let at = start
  const end = start + perCell * stride
  function put(x, y, z, a, l, h, w, dy, r, g, b, kind) {
    if (at === end) return
    out[at++] = x
    out[at++] = y
    out[at++] = z
    out[at++] = a
    out[at++] = l
    out[at++] = h
    out[at++] = w
    out[at++] = dy
    out[at++] = r
    out[at++] = g
    out[at++] = b
    out[at++] = kind
    // Plane through the actual terrain triangle. Keep small foot shadows
    // on the ground, even where the centre sinks into a steep bank.
    const atGround = floor(x, z)
    out[at++] = (floor(x + .06, z) - atGround) / .06
    out[at++] = (floor(x, z + .06) - atGround) / .06
    out[at++] = atGround - y
  }
  function root(x, z, a, w, count, length, tint) {
    let y = floor(x, z)
    for (let k = 0; k < count; k++) {
      a += (rand() - .5) * .83
      const l = length * (.65 + rand() * .6), u = x + Math.cos(a) * l, v = z + Math.sin(a) * l
      const top = floor(u, v)
      if (Math.abs(top - y) > l * .82) break
      put((x + u) / 2, (y + top) / 2 + w * .2, (z + v) / 2, a, l * .75, w, w, (top - y) * .75,
        .115 * tint, .064 * tint, .031 * tint, 1)
      if (count > 3 && k === 1) root(u, v, a + (rand() < .5 ? -.8 : .8), w * .52, 3, length * .68, tint)
      x = u
      z = v
      y = top
      w *= .8
    }
  }
  for (let k = 0; k < 26 && at < end; k++) {
    const x = (i + rand()) * cell, z = (j + rand()) * cell, y = floor(x, z)
    if (y < .12 || onTarget(x, z)) continue
    world.soil(x, z, y, soil)
    const { bare, path, edge, wood, dry, road } = soil
    if (bare < .07 || road > .35 || rand() > bare * (path && edge < -.75 ? .44 : .93)) continue
    if (y <= Math.max(world.water?.(x, z) ?? 0, world.wadeLevel?.(x, z) ?? 0) + .04) continue
    if (wood > .36 && edge > -.75 && rand() < .11 * wood) {
      root(x, z, rand() * 6.28, .014 + rand() * .027, 5, .13 + rand() * .11, .63 + rand() * .75)
      continue
    }
    const twist = 6.283 * rand(), count = 1 + Math.floor(4 * rand())
    const verge = edge > -.6 && edge < .13
    const organic = rand() < .38 * wood + (verge ? .12 : .04)
    const light = (.62 + .65 * rand()) * (.73 + .27 * dry)
    const warm = rand()
    for (let n = 0; n < count; n++) {
      const a = twist + rand() * 1.57, d = rand() * .26
      const u = x + d * Math.sin(a), v = z + d * Math.cos(a), h = floor(u, v)
      if (Math.abs(h - y) > d * .9) continue
      const shade = light * (.6 + .78 * rand())
      if (organic) {
        const l = .026 + .047 * rand()
        const dy = floor(u + l * Math.cos(a), v + l * Math.sin(a)) - h
        put(u, h + .003, v, a, l, .004, l * (.14 + .3 * rand()), dy, .23 * shade, (.087 + .077 * warm) * shade, .031 * shade, 2)
      } else {
        const l = .008 + (verge ? .089 : .057) * rand() ** 2.5
        const height = l * (.21 + .40 * rand())
        put(u, h - height * .14, v, a, l, height, l * (.52 + .43 * rand()), 0,
          mix(.134, .23, warm) * shade, .15 * shade, mix(.154, .088, warm) * shade, 0)
      }
    }
  }
  out.fill(0, at, end)
  return (at - start) / stride
}

export function addLitter(scene, world, maps, shadows, economy) {
  const reach = [4.65, 6.9, 9, 10.65][world.quality]
  const radius = Math.ceil((reach + 1.3) / cell), side = 2 * radius + 1
  const [size, n] = terrainGrid[world.quality], floor = drawnHeight(world, size / n)
  const slots = side * side, cache = new Float32Array(slots * perCell * stride)
  const data = new T.InstancedInterleavedBuffer(new Float32Array(cache.length), stride)
  data.setUsage(T.DynamicDrawUsage)
  const patch = stone(), range = { value: reach }
  for (const [k, attr] of ['anchor', 'shape', 'paint'].entries())
    patch.setAttribute(attr, new T.InterleavedBufferAttribute(data, 4, k * 4))
  patch.setAttribute('slope', new T.InterleavedBufferAttribute(data, 3, 12))
  patch.instanceCount = 0
  const scatter = `
    attribute vec4 anchor,shape,paint;
    attribute vec3 slope;
    uniform float range;
    float sizeAt(){
      float dist=distance(cameraPosition,anchor.xyz);
      float reach=range*mix(.46,1.,smoothstep(.008,.055,shape.x));
      return 1.-smoothstep(.64*reach,reach,dist);
    }`
  const material = new T.ShaderMaterial({
    uniforms: { ...air, ...shadows.uniforms, range, detail: { value: maps.detail }, relief: { value: maps.relief }, slopes: { value: null } },
    defines: { LEVEL: world.quality },
    side: T.DoubleSide,
    vertexShader: `
      ${scatter}
      varying vec3 P,C,offset,roundN;
      varying float occlusion;
      void main(){
        float fade=sizeAt();
        if(shape.x<=0.||fade<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec3 q=position;
        bool woody=paint.a>.5;
        float facet=sin(19.3*q.y+7.1*q.z+anchor.w*3.6+q.x*1.7);
        if(!woody){
          q*=1.+.16*facet;
          q.x+=.16*facet*q.z;
          q.y+=.15*sin(anchor.w*11.)*q.x;
          q.z+=.18*q.y*facet;
        }
        else if(paint.a>1.5)q.y+=1.45*q.x*q.x;
        else q.yz*=1.-.16*q.x;
        q*=shape.xyz;
        q.y+=shape.w*position.x;
        float c=cos(anchor.w),s=sin(anchor.w);
        offset=fade*vec3(c*q.x-s*q.z,q.y,s*q.x+c*q.z);
        if(!woody)offset.y+=.63*dot(slope.xy,offset.xz);
        P=anchor.xyz+offset;
        vec3 outward=position/max(shape.xyz,vec3(.002));
        roundN=vec3(c*outward.x-s*outward.z,outward.y,s*outward.x+c*outward.z);
        roundN.xz-=roundN.y*slope.xy*.63;
        roundN=normalize(roundN);
        C=paint.rgb*(.97+.11*facet);
        occlusion=.49+.51*smoothstep(-.08,.64,position.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader: `
      varying vec3 P,C,offset,roundN;
      varying float occlusion;
      ${airGLSL}${surfaceGLSL}${shadows.glsl}
      void main(){
        // World coordinates far from spawn can only resolve fractions
        // of a millimetre. Take the derivatives before adding the anchor.
        vec3 plane=normalize(cross(dFdx(offset),dFdy(offset)));
        vec3 normal=normalize(.52*plane+.48*roundN);
        vec3 site=siteLight(P.xz);
        float shadow=ridgeShade(P,normal,distance(P,cameraPosition));
        float grain=texture2D(drift,P.xz*.84+P.y*.62).g;
        vec3 grit=mix(vec3(.16,.108,.067),C,.31+.69*smoothstep(.48,.93,occlusion));
        vec2 uv=P.xz*vec2(.78,1.21)+P.y*vec2(.29,-.7);
        vec3 flecks=clamp(tone(1.,uv),vec3(.44),vec3(1.56));
        vec3 c=lit(grit*flecks*(.63+.74*grain),normal,P,site,.16+.84*shadow,occlusion,cameraPosition,.88);
        gl_FragColor=vec4(haze(c,P,cameraPosition),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  // A single soft footprint for each piece. Sharing the interleaved
  // instance buffer avoids uploading any positions twice.
  const feet = new T.InstancedBufferGeometry()
  feet.setAttribute('position', new T.Float32BufferAttribute([-1,-1,0, 1,-1,0, -1,1,0, 1,1,0], 3))
  feet.setIndex([0, 2, 1, 2, 3, 1])
  for (const key of ['anchor','shape','slope']) feet.setAttribute(key, patch.getAttribute(key))
  feet.instanceCount = patch.instanceCount
  const foot = new T.Mesh(feet, new T.ShaderMaterial({
    uniforms: { range, sunDir: air.sunDir },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: `
      ${scatter}
      uniform vec3 sunDir;
      varying vec2 uv0;
      void main(){
        float fade=sizeAt();
        if(shape.x<=0.||fade<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
        uv0=position.xy;
        vec2 local=uv0*(shape.xz*1.52+.003);
        float c=cos(anchor.w),s=sin(anchor.w);
        vec2 q=fade*(mat2(c,s,-s,c)*local-sunDir.xz*shape.y*.53);
        vec3 p=anchor.xyz+vec3(q.x,slope.z+dot(slope.xy,q)+.001,q.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 uv0;
      void main(){
        float a=1.-smoothstep(.01,.99,dot(uv0,uv0));
        gl_FragColor=vec4(.026,.018,.012,.52*a);
      }`,
  }))
  const mesh = new T.Mesh(patch, material)
  mesh.name = 'Scree and forest litter'
  foot.name = 'Contact shade'
  mesh.frustumCulled = foot.frustumCulled = mesh.visible = foot.visible = false
  scene.add(mesh, foot)
  const cells = new Float64Array(slots).fill(NaN), counts = new Uint8Array(slots)
  const origin = new T.Vector3(Infinity, 0, 0), orientation = new T.Quaternion()
  const frustum = new T.Frustum(), clip = new T.Matrix4(), spot = new T.Vector3()
  let row, col, last, projectionX, projectionY
  return {
    update(camera, time) {
      const p = camera.position
      const dt = Math.min(.1, Math.abs(time - last) || .016)
      last = time
      range.value = mix(range.value, reach * (economy() ? .66 : 1), 1 - Math.exp(-dt * 4))
      const h = p.y - world.height(p.x, p.z)
      if (Math.abs(h) > reach * 1.65 + 2 || p.y < 0) {
        mesh.visible = foot.visible = false
        return
      }
      const a = Math.floor(p.x / cell), b = Math.floor(p.z / cell)
      const moved = a !== col || b !== row
      if (moved) {
        col = a
        row = b
        for (let i = a - radius; i <= a + radius; i++) for (let j = b - radius; j <= b + radius; j++) {
          const key = 65536 * i + j, k = (i % side + side) % side + side * ((j % side + side) % side)
          if (cells[k] === key) continue
          cells[k] = key
          const offset = k * perCell * stride
          counts[k] = litterPatch(world, floor, i, j, cache, offset)
        }
      }
      // Pack only occupied, nearby records. Reserve a margin wider than
      // the maximum translation + camera arc between updates, so a turn
      // cannot reveal a new row of stones. No uploads on a steady view.
      const lens = camera.projectionMatrix.elements
      if (moved || p.distanceToSquared(origin) > .25 || Math.abs(orientation.dot(camera.quaternion)) < .999 ||
          lens[0] !== projectionX || lens[5] !== projectionY) {
        origin.copy(p)
        orientation.copy(camera.quaternion)
        projectionX = lens[0]
        projectionY = lens[5]
        frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
        const pad = .8 + .1 * reach
        let dst = 0
        for (let k = 0; k < slots; k++) {
          const start = k * perCell * stride, end = start + counts[k] * stride
          entries: for (let src = start; src < end; src += stride) {
            const distance = spot.fromArray(cache, src).distanceToSquared(origin)
            if (distance > (reach + .6) ** 2) continue
            for (const plane of frustum.planes) if (plane.distanceToPoint(spot) < -pad) continue entries
            for (let m = 0; m < stride; m++) data.array[dst++] = cache[src + m]
          }
        }
        patch.instanceCount = feet.instanceCount = dst / stride
        if (dst) {
          data.clearUpdateRanges()
          data.addUpdateRange(0, dst)
          data.needsUpdate = true
        }
      }
      foot.visible = mesh.visible = patch.instanceCount > 0
    },
  }
}
