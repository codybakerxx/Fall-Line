import { clamp, DEEP, frostland, highland, mix, redland, smooth, SPAN, X0, Z0 } from './world.js'
import { mapProbe } from './map-probe.js'

// Shared with the contact shadows on the nearest grass.
export const tuftSpacing = [.20, .19, .17, .15]

// The same field for the blade shader, the ground and
// things resting on it. A broad dry bank can still have damp, green tufts.
// x is exposed soil, y dryness, z density of the surrounding sward.
export const soilGLSL = /* glsl */ `
vec3 meadowAt(vec2 p,float y,float canopy,float high){
  vec4 bank=texture2D(drift,p/23.);
  vec4 sod=texture2D(drift,p/5.1);
  vec4 root=texture2D(drift,mat2(.8,-.6,.6,.8)*p/2.47);
  // The long axis follows the contours. Along a bank the erosion can
  // run several metres before turning up or down around a hummock.
  vec2 shelf=vec2(dot(p,vec2(.6,.8))/39.7,(y+.13*p.x-.08*p.y)/7.83);
  float wash=texture2D(drift,shelf+.19*bank.rg).a-.55;
  float up=smoothstep(mix(680.,2300.,high),mix(1820.,3400.,high),y);
  float dry=smoothstep(-.24,.24,.88*(bank.r-.50)+.52*(sod.g-.53)+.16*(up-.5)-.19*canopy);
  float vigor=smoothstep(-.21,.21,sod.b-.53+.72*(root.r-.50)-.14*(dry-.5));
  float worn=.81*wash+.54*(bank.b-.53)+.37*(sod.a-.55)+.43*(root.g-.53)
             +.09*(dry-.5)-.05*(vigor-.5)+.27*canopy;
  return vec3(smoothstep(.095,.285,worn),dry,vigor);
}
vec3 meadowTint(vec3 m){
  return mix(vec3(.81,.97,.86),vec3(1.25,.99,.74),m.y)*(.83+.23*m.z);
}
float trailEdge(float d,float grain,float high,float road){
  return d+grain*mix(mix(1.10,.18,high),.5,road)-mix(mix(1.60,.43,high),2.45,road);
}
`

// An exact copy of the path offsets matters: the high trail is less than a
// metre wide in a five-metre survey. Almost all 8 x 8 blocks are constant.
export function trailProbe(image, discard) {
  // Keep the released RGBA image out of the sampler closure on Low.
  const planes = [mapProbe(image, 0, discard), mapProbe(image, 1, discard), mapProbe(image, 2, discard)]
  const { width, height } = image
  function sample(x, z, high, grain, out) {
    const u = (x - X0) * (width / SPAN) - .5, v = (z - Z0) * (height / DEEP) - .5
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j
    const l = (i + .5) / width, r = (i + 1.5) / width, n = (j + .5) / height, s = (j + 1.5) / height
    let dx = 0, dz = 0, rate = 0, road = 0
    for (let c = 0; c < 3; c++) {
      const at = planes[c], tl = at(l, n), tr = at(r, n), bl = at(l, s), br = at(r, s)
      const value = mix(mix(tl, tr, a), mix(bl, br, a), b)
      if (c === 2) road = +(value >= .5)
      else {
        if (c === 0) dx = value * 24 - 12.05
        else dz = value * 24 - 12.05
        // Between nearby paths the offset can flip and cross zero. The
        // jump is much faster than the real change of a metre per metre.
        const du = mix(tr - tl, br - bl, b), dv = mix(bl - tl, br - tr, a)
        rate += du * du + dv * dv
      }
    }
    const d = Math.sqrt(dx * dx + dz * dz) + 30 * smooth(1.6, 2.4, Math.sqrt(rate) * (24 / 5))
    out.edge = d + grain * (road ? .5 : mix(1.1, .18, high)) - (road ? 2.45 : mix(1.60, .43, high))
    out.path = 1 - smooth(-.14, .14, out.edge)
    out.road = road * out.path
  }
  sample.extraBytes = planes.reduce((total, p) => total + p.extraBytes, 0)
  return sample
}

// On smaller devices the light image goes away after upload. Keep just
// four levels of tree cover per ten metres, in the same space as bedProbe.
export function canopyProbe({ data, width, height }) {
  const w = width >> 1, h = height >> 1
  const packed = new Uint8Array(Math.ceil(w * h / 4))
  for (let z = 0, i = 0; z < h; z++)
    for (let x = 0; x < w; x++, i++) {
      const a = 8 * (z * width + x) + 2, b = a + 4 * width
      const average = data[a] + data[a + 4] + data[b] + data[b + 4]
      packed[i >> 2] |= Math.round(average / 340) << (2 * (i & 3))
    }
  const probe = (u, v) => {
    const i = clamp(Math.floor(v * h), 0, h - 1) * w + clamp(Math.floor(u * w), 0, w - 1)
    return ((packed[i >> 2] >> (2 * (i & 3))) & 3) / 3
  }
  probe.extraBytes = packed.byteLength
  return probe
}

// Normalized RGBA bytes, bilinear at physical texel centres. Only the
// little drift sheet repeats. Reuse a scratch vector on the hot path.
function sample({ data, width, height }, u, v, out, repeat = false) {
  const x = u * width - .5, z = v * height - .5, i = Math.floor(x), j = Math.floor(z)
  const l = repeat ? i & (width - 1) : clamp(i, 0, width - 1)
  const r = repeat ? (i + 1) & (width - 1) : clamp(i + 1, 0, width - 1)
  const n = (repeat ? j & (height - 1) : clamp(j, 0, height - 1)) * width
  const s = (repeat ? (j + 1) & (height - 1) : clamp(j + 1, 0, height - 1)) * width
  for (let c = 0; c < 4; c++) {
    const a = mix(data[4 * (n + l) + c], data[4 * (n + r) + c], x - i)
    const b = mix(data[4 * (s + l) + c], data[4 * (s + r) + c], x - i)
    out[c] = mix(a, b, z - j)
  }
}

export function soilProbe({ cover, light, ways }, drift) {
  const bank = new Float32Array(4), sod = new Float32Array(4), root = new Float32Array(4), mask = new Float32Array(4)
  const trail = ways.probe
  return (x, z, y, out = {}) => {
    const u = (x - X0) / SPAN, v = (z - Z0) / DEEP, high = highland(x, z)
    if (light.image.data) sample(light.image, u, v, mask)
    const canopy = light.image.data ? mask[2] / 255 : light.canopy(u, v)
    sample(drift.image, x / 23, z / 23, bank, true)
    sample(drift.image, x / 5.1, z / 5.1, sod, true)
    sample(drift.image, (.8 * x + .6 * z) / 2.47, (.8 * z - .6 * x) / 2.47, root, true)
    sample(drift.image, (.6 * x + .8 * z) / 39.7 + .19 * bank[0] / 255,
      (y + .13 * x - .08 * z) / 7.83 + .19 * bank[1] / 255, mask, true)
    const wash = mask[3] / 255 - .55
    const up = smooth(mix(680, 2300, high), mix(1820, 3400, high), y)
    const dry = smooth(-.24, .24, .88 * (bank[0] / 255 - .50) + .52 * (sod[1] / 255 - .53) + .16 * (up - .5) - .19 * canopy)
    const vigor = smooth(-.21, .21, sod[2] / 255 - .53 + .72 * (root[0] / 255 - .50) - .14 * (dry - .5))
    const worn = .81 * wash + .54 * (bank[2] / 255 - .53) + .37 * (sod[3] / 255 - .55) + .43 * (root[1] / 255 - .53)
      + .09 * (dry - .5) - .05 * (vigor - .5) + .27 * canopy
    const grain = (bank[2] / 255 - .5) * 1.25 + (sod[3] / 255 - .5) * .9
    trail(x, z, high, grain, out)
    if (cover.image.data) {
      sample(cover.image, u, v, mask)
      out.rock = smooth(.45, .55, mask[0] / 255 + .55 * grain)
      out.scree = smooth(.45, .55, mask[1] / 255 + .5 * grain) * (1 - out.rock)
      out.snow = smooth(.45, .55, mask[2] / 255 + .35 * grain)
    } else {
      const bed = cover.probe.bed(u, v)
      out.rock = +(bed === 'rock')
      out.scree = +(bed === 'gravel')
      out.snow = +(bed === 'snow')
    }
    out.dry = dry
    out.vigor = vigor
    out.wood = smooth(.2, .7, canopy)
    const bare = Math.max(out.path, smooth(.095, .285, worn) * (1 - Math.max(out.scree, out.rock)))
    out.bare = bare > 0 ? bare * (1 - Math.max(out.snow, redland(x, z), frostland(x, z))) : 0
    return out
  }
}
