// A knobby tyre presses a narrow print into the dirt. Lock the rear wheel
// and the tread smears sideways, throwing the loose material into a fan.
import * as T from 'three'
import { axle } from './bikes.js'
import { Track, spray } from './tracks.js'
import { clamp, rng, smooth } from './world.js'

const { abs, cos, hypot, max, min, sin, tan } = Math

function rubber() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `
      attribute vec4 mark;
      varying vec3 print;
      varying float fade;
      void main(){
        print=mark.xyz;
        vec3 eye=cameraPosition-position;
        float d=length(eye);
        fade=1.-smoothstep(32.,70.,d);
        vec3 p=position+normalize(eye)*min(.14,.024+.006*d);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 print;
      varying float fade;
      void main(){
        if(print.z<.01||fade<=0.)discard;
        float x=abs(print.x),s=print.y;
        float edge=x+.075*sin(37.*s)+.03*sin(81.*s);
        float strip=1.-smoothstep(.47,1.,edge);
        // Two rows of shoulder lugs with a staggered centre block.
        float lug=abs(fract(s*9.3+step(.38,x)*.5-.34*x)-.5);
        float block=1.-smoothstep(.16,.32,lug);
        float detail=1.-smoothstep(.018,.055,fwidth(s));
        float tread=mix(.65,.32+.68*block,detail);
        float smear=smoothstep(.28,.82,print.z);
        float density=strip*mix(tread,1.,smear)*fade*print.z;
        gl_FragColor=vec4(.043,.024,.014,.67*density);
      }`,
  })
}

export function createRoost(scene) {
  // Two draw calls and fixed ring buffers, independent of run length.
  const dirt = spray(320, { soil: true })
  const tyre = new Track(384, rubber())
  scene.add(tyre.mesh, dirt.mesh)
  let random, carry, touching
  function clear() {
    tyre.clear()
    tyre.mesh.visible = false
    dirt.clear()
    carry = 0
    touching = false
    random = rng(512)
  }
  clear()
  function step(bike, dt, time) {
    if (!bike || bike.air || bike.crash || bike.stoppie > 0.2 || bike.speed < 0.65 ||
      bike.surface === 'snow' || bike.surface === 'water') {
      touching = false
      carry = 0
      return
    }
    const dx = sin(bike.yaw), dz = cos(bike.yaw), reach = axle * cos(bike.pitch)
    const x = bike.x - reach * dx, z = bike.z - reach * dz
    const y = bike.floor(x, z)
    // Do not draw on the landing while the back wheel still hangs over
    // an edge. Break the strip at every gap, including a teleport.
    if (abs(bike.y + axle * sin(bike.pitch) - y) > 0.22) {
      touching = false
      return
    }
    const speed = smooth(0.6, 12, bike.speed)
    const turn = clamp(bike.rate * bike.speed / 10, -1, 1)
    const skid = clamp(bike.skid + 0.34 * bike.brake + 0.26 * abs(turn))
    const impact = (1 - smooth(0, 0.23, bike.landTime)) * clamp(bike.rear)
    const hard = bike.surface === 'wood' || bike.surface === 'rock'
    const pressure = hard ? 0.45 * skid : min(1, 0.25 + 0.7 * skid + 0.35 * impact)
    const width = 0.113 + 0.11 * skid
    const last = tyre.last
    const length = last ? hypot(x - last[0], y - last[1], z - last[2]) : 0
    const slope = tan(bike.cross)
    const mark = depth => tyre.add(x, y, z, dx, dz, -dz * slope, 1, dx * slope, width, depth)
    if (!touching || length > 1) {
      // Cap the old and new strips at zero opacity to avoid drawing a
      // diagonal line across a jump or from the previous dismount.
      if (last) tyre.add(last[0], last[1], last[2], dx, dz, 0, 1, 0, width, 0)
      mark(0)
      touching = true
    } else if (length > 0.22) mark(pressure)
    else tyre.tip(x, y, z, dx, dz, -dz * slope, 1, dx * slope, width, pressure)
    if (hard) {
      carry = 0
      return
    }
    // Dry dirt forms a veil. The coarser grains rise sharply under load,
    // particularly on the outside of a bend or after a hard landing.
    const power = min(1, skid + impact + 0.33 * abs(turn))
    const rate = speed * (42 + 198 * power) * (bike.surface === 'grass' ? 0.46 : 1)
    carry += rate * dt
    while (carry >= 1) {
      carry--
      const age = carry / rate
      const fine = random() < 0.32 + 0.18 * power
      const size = fine ? 0.45 + random() * (0.18 + power * 0.26) : 0.04 + random() * 0.19
      const kick = (random() * 2 - 1 - turn) * (0.66 + power * 1.78)
      const keep = 0.26 + random() * 0.4
      const up = (0.55 + 1.25 * random()) * (0.65 + 1.4 * power)
      dirt.puff(time - age, x - bike.vx * age, y + 0.055 - bike.vy * age, z - bike.vz * age,
        bike.vx * keep + dz * kick, bike.vy * keep + slope * kick + up, bike.vz * keep - dx * kick, size)
    }
  }
  function draw(time) {
    tyre.flush()
    tyre.mesh.visible = tyre.geometry.drawRange.count > 0
    dirt.update(time)
  }
  return { step, draw, clear }
}
