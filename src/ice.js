import * as T from 'three'
import { smooth } from './world.js'
import { ICE } from './hollows.js'
import { ICE_REACH, surfaceGLSL } from './ground.js'
import { uniforms as air, glsl as airGLSL } from './air.js'

// The walls inside the glacier: tunnels, crevasses, snow bridges. Baked by
// tools/mountain/ice.py in tiles of 160 m at three levels, each corner with
// its own share of sun, sky and light from the nearest opening.
export function addIce(scene, world, maps, shadows) {
  const { bytes, table } = world.hollows,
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
    ${airGLSL}${surfaceGLSL}${shadows.glsl}
    void main(){
      vec3 n=normalize(N),flatN=n,v=normalize(cameraPosition-P);float dist=distance(P,cameraPosition),under=D.w*80.;
      if(dist>${ICE_REACH}.)discard;
      // Meltwater and wind leave the walls dimpled like beaten metal.
      vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;float a=.5,b=.5;vec3 m=n;
      wrapStone(7.,P/vec3(9.,6.,9.)+.31,w,m,.75,a);
      #if LEVEL>0
      if(dist<130.){vec3 k=m;wrapStone(7.,P/2.6+.77,w,k,.55,b);m=normalize(mix(m,k,1.-smoothstep(50.,130.,dist)));}
      #endif
      n=m;
      // Year upon year of snow: clear bands, cloudy bands, a line of dust.
      float bend=P.y+9.*(texture2D(drift,P.xz/190.).r-.5)+2.5*(texture2D(drift,P.xz/31.).b-.5);
      float slow=texture2D(drift,vec2(bend/71.,.31)).g-.5,quick=texture2D(drift,vec2(bend/17.,.67)+P.xz/4000.).a-.5,cloud=texture2D(drift,P.xz/23.+P.y/19.).r-.5;
      vec3 clear=vec3(.045,.235,.400),milk=vec3(.330,.610,.740);
      vec3 ice=mix(clear,milk,clamp(.40+1.3*slow+1.0*quick+.55*cloud+(a-.5)*.5,0.,1.));
      ice=mix(ice,vec3(.075,.085,.090),.55*smoothstep(.17,.25,quick)*smoothstep(0.,.2,slow+cloud*.5));
      // The top few metres are still snow, and so is what blows in.
      float speck=texture2D(drift,P.xz/7.+P.y/5.).g-.5,firn=1.-smoothstep(1.5,8.,under+speck*7.);
      float laid=smoothstep(.55,.82,flatN.y+speck*.5)*smoothstep(.10,.42,max(D.y*1.4,D.z-.25)+speck*.35);
      float snow=max(firn,laid);
      vec3 albedo=mix(ice,vec3(.58,.68,.78),snow);
      float shadow=ridgeShade(P,flatN,dist)*cloudShade(P);
      float direct=D.x*D.x*max(dot(n,sunDir),0.)*shadow;
      // Light that has been through ice arrives blue. The nearer to the snow
      // above, or to an opening, the more of it there is.
      float through=exp(-under/13.),deep=D.z;
      vec3 seep=vec3(.20,.62,1.)*(.10+.95*through+.80*deep*deep+.30*deep);
      vec3 c=albedo*(sunColor*direct+skyColor*D.y*(.55+.45*n.y)*1.15+seep*(.42+.30*n.y+.35*a));
      // The glow inside a wall, where it is thin or the sun is on the other side.
      c+=(1.-snow)*ice*vec3(.35,.85,1.1)*(.26*D.x*(1.-max(dot(flatN,sunDir),0.))+.34*through*(.5+.5*deep)+.16*deep)*(.6+.8*b);
      // A wet shine: the opening at the end of the tunnel lies on every dimple.
      float f=pow(1.-max(dot(n,v),0.),4.)*(1.-snow);
      c+=f*(skyColor*D.y*.55+vec3(.16,.42,.62)*(.10+.75*deep));
      c+=(1.-snow*.8)*sunColor*D.x*shadow*pow(max(dot(n,normalize(v+sunDir)),0.),90.)*.55;
      gl_FragColor=vec4(haze(c,P,cameraPosition),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
  const tiles = new Map()
  for (const [level, tile, v, nv, i, ni, x, y, z, r] of table.tiles) {
    const g = new T.BufferGeometry(),
      raw = bytes.slice(v, v + nv * 16).buffer
    const wide = new T.InterleavedBuffer(new Uint16Array(raw), 8),
      small = new T.InterleavedBuffer(new Int8Array(raw), 16),
      day = new T.InterleavedBuffer(new Uint8Array(raw), 16)
    g.setAttribute('position', new T.InterleavedBufferAttribute(wide, 3, 0, true))
    g.setAttribute('facing', new T.InterleavedBufferAttribute(small, 3, 8, true))
    g.setAttribute('day', new T.InterleavedBufferAttribute(day, 4, 12, true))
    g.setIndex(new T.BufferAttribute(new Uint16Array(bytes.slice(i, i + ni * 2).buffer), 1))
    const mesh = new T.Mesh(g, material)
    mesh.frustumCulled = false
    mesh.visible = false
    mesh.renderOrder = 0
    mesh.matrixAutoUpdate = false
    scene.add(mesh)
    if (!tiles.has(tile)) tiles.set(tile, { ball: new T.Sphere(new T.Vector3(x, y, z), r), levels: [] })
    tiles.get(tile).levels[level] = mesh
  }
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
      for (const { ball, levels } of tiles.values()) {
        const d = ball.center.distanceTo(camera.position) - ball.radius,
          want = d > ICE_REACH || !frustum.intersectsSphere(ball) ? -1 : d < fine ? 0 : d < middle ? 1 : 2
        // A tile with little in it may have no coarser copy.
        const show = want < 0 ? null : levels[want] ?? levels[want - 1] ?? levels[0]
        for (const l of levels) if (l) l.visible = l === show
      }
    },
  }
}
