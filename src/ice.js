import * as T from 'three'
import { smooth } from './world.js'
import { ICE } from './hollows.js'
import { ICE_REACH, surfaceGLSL } from './ground.js'
import { uniforms as air, glsl as airGLSL } from './air.js'
import { release } from './thrift.js'

// Year upon year of snow, pressed together: clear bands, cloudy bands, a line of dust.
export const iceGLSL = /* glsl */ `
vec3 iceAt(vec3 p,float dimple){
  float bend=p.y+9.*(texture2D(drift,p.xz/190.).r-.5)+2.5*(texture2D(drift,p.xz/31.).b-.5);
  float slow=texture2D(drift,vec2(bend/71.,.31)).g-.5,quick=texture2D(drift,vec2(bend/17.,.67)+p.xz/4000.).a-.5,cloud=texture2D(drift,p.xz/47.+p.y/61.).r-.5;
  vec3 c=mix(vec3(.045,.235,.400),vec3(.330,.610,.740),clamp(.40+1.3*slow+.72*quick+.65*cloud+(dimple-.5)*.22,0.,1.));
  return mix(c,vec3(.10,.15,.18),.45*smoothstep(.20,.27,quick)*(.5+.5*smoothstep(0.,.2,slow)));
}
`
// The source file and the paged production build have identical values.
// Keep each attribute independent, so uploading a tile can release its
// arrays without retaining an entire region behind a typed view.
export function iceGeometry(bytes, [, , v, nv, i, ni], compact) {
  if (i + ni * 2 > bytes.byteLength) throw new RangeError('Truncated ice geometry')
  const index = new Uint16Array(bytes.buffer, bytes.byteOffset + i, ni).slice()
  let position, facing, day
  if (compact) {
    position = new Uint16Array(bytes.buffer, bytes.byteOffset + v, 3 * nv).slice()
    facing = new Int8Array(bytes.buffer, bytes.byteOffset + v + 6 * nv, 3 * nv).slice()
    day = new Uint8Array(bytes.buffer, bytes.byteOffset + v + 9 * nv, 4 * nv).slice()
    for (let j = 1; j < ni; j++) index[j] += index[j - 1]
  } else {
    position = new Uint16Array(nv * 3)
    facing = new Int8Array(nv * 3)
    day = new Uint8Array(nv * 4)
    const xyz = new Uint16Array(bytes.buffer, bytes.byteOffset + v, 8 * nv)
    for (let j = 0; j < nv; j++) {
      for (let k = 0; k < 3; k++) {
        position[3 * j + k] = xyz[8 * j + k]
        facing[3 * j + k] = bytes[v + 16 * j + k + 8]
      }
      for (let k = 0; k < 4; k++) day[4 * j + k] = bytes[v + 16 * j + k + 12]
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(position, 3, true))
  g.setAttribute('facing', new T.BufferAttribute(facing, 3, true))
  g.setAttribute('day', new T.BufferAttribute(day, 4, true))
  g.setIndex(new T.BufferAttribute(index, 1))
  return release(g)
}

function select(tile) {
  const { levels, want } = tile
  const show = want < 0 ? null : levels[want] ?? levels[1] ?? levels[2] ?? levels[0]
  for (const mesh of levels) if (mesh) mesh.visible = mesh === show
}

// The walls inside the glacier: tunnels, crevasses, snow bridges. Baked by
// tools/mountain/ice.py in tiles of 160 m at three levels, each corner with
// its own share of sun, sky and light from the nearest opening.
export function addIce(scene, world, maps, shadows, stream) {
  const { table } = world.hollows,
    { quality } = world
  const uniforms = {
    ...air,
    ...shadows.uniforms,
    detail: { value: maps.detail },
    relief: { value: maps.relief },
    slopes: { value: null },
    ground: { value: maps.ground },
    low: { value: new T.Vector3(ICE.x + 0.5, table.y[0], ICE.z + 0.5) },
    span: { value: new T.Vector3(ICE.nx, table.y[1], ICE.nz) },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    defines: { LEVEL: quality },
    side: T.DoubleSide,
    vertexShader: `
    attribute vec3 facing;attribute vec4 day;uniform vec3 low,span;varying vec3 P,N;varying vec4 D;
    void main(){P=low+position*span;N=facing;D=day;gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
    fragmentShader: `
    varying vec3 P,N;varying vec4 D;uniform sampler2D ground;
    ${airGLSL}${surfaceGLSL}${iceGLSL}${shadows.glsl}
    void main(){
      vec3 n=normalize(N),flatN=n,v=normalize(cameraPosition-P);float dist=distance(P,cameraPosition),under=D.w*80.;
      if(dist>${ICE_REACH}.)discard;
      // Meltwater and wind leave the walls dimpled like beaten metal.
      vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;float a=.5,b=.5;vec3 m=n;
      wrapStone(7.,P/vec3(17.,12.,17.)+.31,w,m,.85,a);
      #if LEVEL>0
      if(dist<130.){vec3 k=m;wrapStone(7.,P/4.3+.77,w,k,.42,b);m=normalize(mix(m,k,1.-smoothstep(50.,130.,dist)));}
      #endif
      n=m;
      vec3 ice=iceAt(P,a);
      // The top few metres are still snow, and so is what blows in.
      float speck=texture2D(drift,P.xz/7.+P.y/5.).g-.5,firn=1.-smoothstep(1.5,8.,under+speck*7.);
      float laid=smoothstep(.55,.82,flatN.y+speck*.5)*smoothstep(.10,.42,max(D.y*1.4,D.z-.25)+speck*.35);
      float snow=max(firn,laid);
      vec3 albedo=ice,site=siteLight(P.xz);
      float shadow=ridgeShade(P,flatN,dist)*cloudShade(P);
      float sun=D.x*site.x,direct=sun*max(dot(n,sunDir),0.)*shadow;
      // Light that has been through ice arrives blue. The nearer to the snow
      // above, or to an opening, the more of it there is.
      float through=exp(-under/13.),deep=D.z;
      vec3 seep=mix(vec3(.13,.46,1.),vec3(.34,.86,1.08),clamp(1.4*deep+through,0.,1.))*(.40+.95*through+.90*deep*deep+.45*deep)*(.22+.78*skyDim());
      vec3 c=albedo*(sunColor*direct+skyColor*D.y*site.y*(.55+.45*n.y)*1.15+seep*(.52+.30*n.y+.22*(a-.5)));
      // The glow inside a wall, where it is thin or the sun is on the other side.
      c+=(1.-snow)*ice*vec3(.35,.85,1.1)*(.26*sun*(1.-max(dot(flatN,sunDir),0.))+.34*through*(.5+.5*deep)+.22*deep+.10)*(.85+.3*b)*(.15+.85*skyDim());
      // Snow is snow, inside as well as out.
      vec3 white=lit(vec3(.53,.57,.63),n,P,vec3(sun,D.y*site.y,0.),shadow/max(cloudShade(P),.01),.9,cameraPosition,.4)+vec3(.53,.57,.63)*seep*(1.-D.y)*(.6+.3*n.y)+vec3(.02,.05,.09)*D.y;
      c=mix(c,white,snow);
      // A wet shine: the opening at the end of the tunnel lies on every dimple.
      float f=pow(1.-max(dot(n,v),0.),4.)*(1.-snow);
      c+=f*(skyColor*D.y*.55+vec3(.16,.42,.62)*(.20+.75*deep));
      c+=(1.-snow*.8)*sunColor*sun*shadow*pow(max(dot(n,normalize(v+sunDir)),0.),90.)*.55;
      gl_FragColor=vec4(haze(c*bootShade(P),P,cameraPosition),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const tiles = new Map()
  // Use the original fine bounds at every detail level, including the
  // first frame before a streamed tile arrives.
  function tileFor([, id, , , , , x, y, z, r]) {
    if (!tiles.has(id)) tiles.set(id, { ball: new T.Sphere(new T.Vector3(x, y, z), r), levels: [], want: -1 })
    return tiles.get(id)
  }
  function mount(tile, level, geometry) {
    const mesh = new T.Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.renderOrder = 0
    mesh.matrixAutoUpdate = false
    scene.add(mesh)
    tile.levels[level] = mesh
    select(tile)
  }
  const pages = (table.pages ?? []).map(({ file, tiles: rows }) => {
    const members = rows.map(tileFor)
    function evict() {
      for (const tile of members) {
        const mesh = tile.levels[0]
        if (!mesh) continue
        tile.levels[0] = null
        select(tile)
        scene.remove(mesh)
        mesh.geometry.dispose()
      }
    }
    function install(data) {
      // Decode before swapping any meshes. A truncated page cannot leave
      // a partially replaced group, even after a rapid change of location.
      const models = rows.map(row => iceGeometry(data, row, true))
      evict()
      for (let i = 0; i < members.length; i++) mount(members[i], 0, models[i])
    }
    return { file, members, install, evict }
  })
  for (const row of table.tiles) mount(tileFor(row), row[0], iceGeometry(world.hollows.bytes, row, !!table.pages))
  world.hollows.bytes = null
  const frustum = new T.Frustum(),
    m = new T.Matrix4(),
    [fine, middle] = [
      [90, 420],
      [160, 620],
      [240, 850],
      [380, 1200],
    ][quality]
  return {
    collide: world.buried,
    solid: world.buried,
    // 0 in the open, 1 where hardly any daylight gets.
    shade(x, y, z) {
      const { hollows, top } = world
      if (!hollows.depth(x, z)) return 0
      const down = top(x, z) - y
      return smooth(0, 9, down) * (hollows.roofed(x, z) ? 1 : 0.55) * (1 - 0.72 * hollows.glow(x, z))
    },
    update(camera) {
      frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      // A small halo on every side covers hard turns and look-back.
      // The predicted position adds lead time at high speed.
      const reach = fine + 135
      if (stream) for (const page of pages) {
        let priority = Infinity
        for (const { ball } of page.members) {
          const current = ball.distanceToPoint(camera.position), ahead = ball.center.distanceTo(stream.ahead) - ball.radius
          if (current < reach) priority = Math.min(priority, current, ahead)
          else if (ahead < reach) priority = Math.min(priority, ahead + 100)
        }
        if (priority < Infinity) stream.want(page.file, priority, page.install, page.evict)
      }
      for (const tile of tiles.values()) {
        const d = tile.ball.distanceToPoint(camera.position)
        const want = d > ICE_REACH || !frustum.intersectsSphere(tile.ball) ? -1 : d < fine ? 0 : d < middle ? 1 : 2
        if (tile.want === want) continue
        tile.want = want
        select(tile)
      }
    },
  }
}
