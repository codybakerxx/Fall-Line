import * as T from 'three'
import { clamp } from './world.js'

const { atan2, cos, sin, hypot, PI } = Math

// Contact shade beneath the edges, boots and tyres. The larger shadow maps
// resolve the silhouette, but miss this contact, especially in Low.
export function contactShade(limit) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: T.MultiplyBlending,
    vertexShader: `
      varying vec2 at; varying vec3 mark;
      void main(){
        at=position.xz;
        mark=instanceColor;
        vec4 eye=viewMatrix*instanceMatrix*vec4(position,1.);
        eye.xyz*=1.-.003;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec2 at; varying vec3 mark;
      void main(){
        vec2 p=abs(at);
        float foot=abs(p.x-.155*mark.x);
        float base=(1.-smoothstep(.01,.21-.075*mark.x,foot))*(1.-smoothstep(.36,.87,p.y));
        float body=1.-smoothstep(.0,1.,length(at*mix(vec2(1.62,1.24),vec2(1.9,.85),mark.y)));
        float shade=mark.z*((.33+.25*mark.y)*body+.36*base*(1.-mark.y));
        if(mark.y< -2.5){
          float d=length(at*vec2(1.36,1.));
          shade=mark.z*(.45*(1.-smoothstep(.21,1.,d))+.31*(1.-smoothstep(.02,.54,d)));
        }else if(mark.y<-.5) {
          vec2 size=mark.y<-1.5?vec2(.21,.11):vec2(.11,.63);
          shade=mark.z*.34*(1.-smoothstep(.0,.15,length(max(vec2(0.),p-size))));
        }
        gl_FragColor=vec4(1.-shade*vec3(1.06,1.,.84),1.);
      }`,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(1.58, 2.38).rotateX(-PI / 2), mat, limit)
  const matrix = new T.Matrix4(),
    turn = new T.Matrix4().makeRotationY(PI / 2),
    tilt = new T.Euler(),
    tint = new T.Color()
  const boots = new T.Vector3(1, 1, 0.42),
    tyre = new T.Vector3(0.5, 1, 0.39)
  const spot = new T.Vector3(),
    cushion = new T.Vector3(0.37, 1, 0.205),
    shoe = new T.Vector3(0.18, 1, 0.25)
  mesh.setColorAt(0, tint)
  mesh.count = 0
  mesh.renderOrder = 3
  mesh.frustumCulled = false
  return {
    mesh,
    cabin(car, turn, x, y, z, sitting) {
      spot
        .set(x, y + 0.003, z)
        .applyQuaternion(turn)
        .add(car)
      matrix.compose(spot, turn, sitting ? cushion : shoe)
      mesh.setMatrixAt(mesh.count, matrix)
      mesh.setColorAt(mesh.count++, tint.setRGB(0, -3, clamp((22 - car.away) / 9)))
    },
    wheel(o, ground, along, far) {
      const s = sin(o.yaw),
        c = cos(o.yaw),
        d = along * cos(o.pitch)
      const x = o.x + s * d,
        z = o.z + c * d,
        y = ground(x, z)
      const gap = o.y - o.ridge - along * sin(o.pitch) - y
      const alpha = clamp((32 - far) / 12) * clamp(1 - gap / 0.21)
      if (!alpha) return
      const slope = atan2(ground(x - 0.16 * s, z - 0.16 * c) - ground(x + 0.16 * s, z + 0.16 * c), 0.32)
      const bank = atan2((ground(x + 0.1 * c, z - 0.1 * s) - ground(x - 0.1 * c, z + 0.1 * s)) * cos(slope), 0.2)
      matrix.makeRotationFromEuler(tilt.set(slope, o.yaw, bank, 'YXZ'))
      matrix.scale(tyre).setPosition(x, y + 0.013, z)
      mesh.setMatrixAt(mesh.count, matrix)
      mesh.setColorAt(mesh.count++, tint.setRGB(0, 0, 1.27 * alpha))
    },
    audience(p, far) {
      matrix.makeRotationFromEuler(tilt.set(p.slope, PI - p.yaw, p.bank, 'YXZ'))
      matrix.scale(boots).setPosition(p.x, p.y + 0.011, p.z)
      mesh.setMatrixAt(mesh.count, matrix)
      mesh.setColorAt(mesh.count++, tint.setRGB(1, 0, 0.8 * clamp((42 - far) / 15)))
    },
    gear(group, eye, snow) {
      const {
          crew: [p],
          pack,
          yaw,
        } = group,
        s = sin(yaw),
        c = cos(yaw)
      const far = hypot(eye.x - p.x, eye.z - p.z)
      if (far > 42) return
      for (const [x, z, type] of [
        [p.x + 0.78 * s, p.z - 0.78 * c, -1],
        [pack.x, pack.z, -2],
      ]) {
        const slope = atan2(snow(x - 0.2 * s, z + 0.2 * c) - snow(x + 0.2 * s, z - 0.2 * c), 0.4)
        const bank = atan2((snow(x - 0.2 * c, z - 0.2 * s) - snow(x + 0.2 * c, z + 0.2 * s)) * cos(slope), 0.4)
        matrix.makeRotationFromEuler(tilt.set(slope, PI - yaw, bank, 'YXZ'))
        if (type === -1) matrix.multiply(turn)
        matrix.setPosition(x, snow(x, z) + 0.015, z)
        mesh.setMatrixAt(mesh.count, matrix)
        mesh.setColorAt(mesh.count++, tint.setRGB(0, type, clamp((42 - far) / 15)))
      }
    },
    add(p, c, far, snow) {
      if (far > 42 || c.deep <= 0) return
      const low = p.role === 'patient' ? 1 : p.role === 'medic' ? 0.55 : c.drop
      const alpha = clamp((42 - far) / 15) * clamp(c.deep / 0.25)
      matrix.makeRotationFromEuler(tilt.set(c.pitch, PI - c.yaw, c.cross, 'YXZ'))
      matrix.setPosition(c.x, snow(c.x, c.z) + 0.009, c.z)
      mesh.setMatrixAt(mesh.count, matrix)
      mesh.setColorAt(mesh.count++, tint.setRGB(p.kind === 'ski' ? 1 : 0, low, alpha))
    },
    flush() {
      if (mesh.count) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
    },
  }
}
