// The jacket and trousers use the original suit UVs. Fit the extra fabric
// before skinning so it also appears in the rider's shadow and all LODs.
import * as T from 'three'

const { cos, sin, PI, min, max, abs } = Math
const ease = (a, b, x) => T.MathUtils.smoothstep(x, a, b)
const vec = () => new T.Vector3()

// The armour, buckles, backpack, boots and cuffs stay pinned. Measurements
// match the 42° sleeve and 7° trouser pattern in tools/pilot/snow.h.
export function loosen(geometry) {
  const { position, normal, skinWeight, skinIndex } = geometry.attributes
  const rolls = new T.BufferAttribute(new Float32Array(position.count * 4), 4)
  const p = vec(), radial = vec(), along = vec(), n = vec()
  for (let i = 0; i < position.count; ++i) {
    p.fromBufferAttribute(position, i)
    const { x, y, z } = p, side = x < 0 ? -1 : 1
    let sleeve = 0, pants = 0, torso = 0
    for (let k = 0; k < 4; ++k) {
      const joint = skinIndex.getComponent(i, k), w = skinWeight.getComponent(i, k)
      if (joint === 4 || joint === 5 || joint === 10 || joint === 11) sleeve += w
      if (joint === 7 || joint === 8 || joint === 13 || joint === 14) pants += w
      if (joint < 2) torso += w
    }
    let loose, radius, u
    if (sleeve > 0.5) {
      const dx = abs(x) - 0.176, dy = y - 0.446
      u = dx * 0.66913 - dy * 0.74314
      const d = dx * 0.74314 + dy * 0.66913
      radial.set(side * d * 0.74314, d * 0.66913, z)
      along.set(side * 0.66913, -0.74314, 0)
      loose = sleeve * ease(0.01, 0.135, u) * (1 - ease(0.46, 0.56, u))
      radius = 0.017
    } else if (pants > 0.5) {
      const dx = abs(x) - 0.088, dy = y + 0.026
      u = dx * 0.12187 - dy * 0.99255
      const d = dx * 0.99255 + dy * 0.12187
      radial.set(side * d * 0.99255, d * 0.12187, z)
      along.set(side * 0.12187, -0.99255, 0)
      loose = pants * ease(0.086, 0.253, u) * (1 - ease(0.69, 0.81, u))
      radius = 0.024 + 0.006 * ease(0.42, 0.68, u)
    } else {
      u = 0.43 - y
      radial.set(x, 0, z * 0.86)
      along.set(0, -1, 0)
      loose = torso * ease(0.02, 0.22, u) * (1 - ease(0.546, 0.599, u))
      radius = 0.027
    }
    if (!loose) continue
    radial.normalize()
    // Pin the front zipper and the cloth underneath the harness. Keep
    // neighbouring vertices identical at UV seams, even on the mirrored side.
    const phase = u * 44 + x * 14 + z * 19 + sin(8 * u + side * 1.6) * 1.4
    const folds = (sin(phase) + 0.38 * sin(phase * 1.61)) * 0.0054
    const slope = (cos(phase) + 0.61 * cos(phase * 1.61)) * 0.238
    if (torso > 0.5) loose *= (0.25 + 0.75 * ease(0, 0.12, abs(x))) * (1 - 0.85 * ease(0.10, 0.16, z))
    p.addScaledVector(radial, loose * (radius + folds))
    n.fromBufferAttribute(normal, i).addScaledVector(along, -slope * loose).normalize()
    position.setXYZ(i, p.x, p.y, p.z)
    normal.setXYZ(i, n.x, n.y, n.z)
    rolls.setXYZW(i, along.x * loose, along.y * loose, along.z * loose, phase * 0.81)
  }
  geometry.setAttribute('drape', rolls)
}

// Moving folds run down a sleeve rather than crossing the elbow in world
// space. Pressure on the windward side damps the waves. The lee side billows.
export function ripple(shader, flow) {
  shader.uniforms.winterFlow = { value: flow }
  shader.vertexShader = 'attribute vec4 drape; uniform vec4 winterFlow; varying vec4 panel;\n' +
    shader.vertexShader.replace('#include <beginnormal_vertex>', `
      #include <beginnormal_vertex>
      float a=drape.w-winterFlow.w;
      float b=1.53*drape.w-1.32*winterFlow.w;
      float depth=sin(a)+.39*sin(b);
      float slope=cos(a)+.59*cos(b);
      float pressure=length(winterFlow.xyz);
      objectNormal=normalize(objectNormal-.31*pressure*slope*drape.xyz);
      // Bind-pose coordinates across the two sleeves and trouser legs.
      float sleeve=step(.26,abs(drape.x));
      vec2 cut=vec2(abs(position.x),position.y);
      float station=mix(dot(cut-vec2(.088,-.026),vec2(.12187,-.99255)),
                        dot(cut-vec2(.176,.446),vec2(.66913,-.74314)),sleeve);
      panel=vec4(station,position.z,length(drape.xyz)*(2.*sleeve-1.),
                 1.+length(drape.xyz)*(.24+.16*sin(drape.w*1.23)+pressure*depth*.16));
    `).replace('#include <skinning_vertex>', `
      #include <skinning_vertex>
      vec3 fabricNormal=objectNormal*inversesqrt(max(.001,dot(objectNormal,objectNormal)));
      float lee=dot(fabricNormal,winterFlow.xyz);
      transformed+=length(drape.xyz)*(.008*depth*(pressure+.58*lee)*fabricNormal+.011*winterFlow.xyz);
    `)
  shader.fragmentShader = 'varying vec4 panel;\n' + shader.fragmentShader.replace(
    '#include <map_fragment>', `#include <map_fragment>
      // An angled yoke with reflective piping, and a reinforced knee.
      // Fade the narrow piping as it drops below a pixel in size.
      float arm=smoothstep(.51,.86,panel.z);
      float leg=smoothstep(.41,.78,-panel.z);
      float cutline=panel.x+.33*panel.y-.197;
      float px=max(.003,fwidth(cutline));
      float pipe=(1.-smoothstep(0.,px+.004,abs(cutline)))*min(1.,.008/px);
      float yoke=1.-smoothstep(-.006,.006,cutline);
      float knee=abs(panel.x-.433)-.09+panel.y*.19;
      float kneePatch=1.-smoothstep(-.009,.009,knee);
      diffuseColor.rgb*=panel.w*(1.-.29*kneePatch*leg);
      diffuseColor.rgb+=arm*(yoke*vec3(.012,.058,.086)+pipe*vec3(.28,.39,.45));`,
  )
}

// A short wool scarf tucked through a folded gaiter. The chain is simulated
// in world axes around the moving knot. Turning through 180 degrees leaves
// its free end moving in the original direction, even riding switch.
// Shared with the equipment mounting frame. Its right edge is also the
// guide for the scarf when he puts his board or skis on the pack.
export const SLING_HEIGHT = 0.202, SLING_ANGLE = 0.61
const alongX = cos(SLING_ANGLE), alongY = sin(SLING_ANGLE)
const knot = new T.Vector3(0.084, 0.466, 0.131)
const count = 13, link = 0.055, tick = 1 / 120
const row = () => Array.from({ length: count + 1 }, vec)

export function neckwear(torso, material, flow = new T.Vector4(), high, head) {
  const cloth = scarfMesh(material, high)
  torso.add(cloth.mesh)
  const nodes = row(), old = row(), local = row()
  const q = new T.Quaternion(), previous = q.clone(), facing = q.clone(), inverse = q.clone()
  const wind = vec(), prior = vec(), push = vec(), gravity = vec(), side = vec(), launch = vec()
  const d = vec(), at = vec(), fluid = vec(), air = vec(), cross = vec()
  const helmet = vec(), cap = vec(), priorCap = vec()
  let last = NaN, flutter = 0, carry = 0, loaded = false

  // Inflate the helmet, shoulders and rucksack by the half-width of the
  // scarf. All dimensions here are in the moving torso's frame.
  const clear = (p) => {
    p.applyQuaternion(inverse).add(knot)
    const y = T.MathUtils.clamp(p.y, 0.44, 0.622)
    d.set(p.x, p.y - y, p.z + 0.01)
    const r = d.length()
    if (r < 0.204) p.addScaledVector(d, (0.204 - r) / max(0.0001, r))
    // Centre measured from the shell and goggles in helmet-local space.
    // It follows the gaze as well as the hips through a spin.
    d.subVectors(p, helmet)
    const gap = d.length()
    if (gap < 0.215) p.addScaledVector(d, (0.215 - gap) / max(0.0001, gap))
    if (p.y < 0.48 && p.y > -0.13) {
      d.set(p.x - T.MathUtils.clamp(p.x, -0.118, 0.118),
        p.y - T.MathUtils.clamp(p.y, -0.025, 0.36),
        p.z - T.MathUtils.clamp(p.z, -0.088, 0.235))
      const f = d.length()
      if (f < 0.119) p.addScaledVector(d, (0.119 - f) / max(0.0001, f))
    }
    // When he's on foot route the loose end over the right shoulder
    // outside the slanting edge of the board, away from the bindings.
    if (loaded) {
      // Keep the loose end behind the shoulder when there is no wind.
      p.z = max(0.13, p.z)
      const offset = p.x * alongX + (p.y - SLING_HEIGHT) * alongY
      p.x += max(0, 0.25 - offset) / alongX * ease(0.12, 0.192, p.z)
    }
    p.sub(knot).applyQuaternion(facing)
  }
  const step = (h, phase) => {
    const u = ease(0.5, 16, push.length())
    const force = min(115, 0.32 * push.lengthSq())
    side.set(push.z, 0, -push.x).multiplyScalar(1 / max(2, Math.hypot(push.x, push.z)))
    gravity.set(0, -9.81 - 0.12 * force, 0)
    fluid.copy(push).normalize().multiplyScalar(force).add(gravity)
    launch.set(0.69, 0.1, 0.72).applyQuaternion(facing)
    // Static friction tames the last bit of pendulum motion when stopped.
    const drag = Math.exp(-(8.9 + 1.9 * u) * h)
    for (let i = 1; i <= count; ++i) {
      const p = nodes[i], s = i / count
      const wave = sin(phase - 5 * s) + 0.31 * sin(1.79 * phase - 10 * s)
      at.copy(p)
      d.subVectors(p, old[i]).multiplyScalar(drag).clampLength(0, 9 * h)
      p.add(d).addScaledVector(fluid, h * h)
      p.addScaledVector(launch, (6 + 0.26 * force) * (1 - s) ** 2 * h * h)
      // Air spilling around the shoulder fans the fabric to one side.
      // The tip is free to curl back into the rider's wake.
      const spill = (0.72 - 0.45 * s) * force
      p.addScaledVector(side, (spill + 34 * u * cos(phase * 0.66 - 5 * s)) * h * h)
      p.y += wave * u * s * 52 * h * h
      old[i].copy(at)
    }
    // Projection in both directions transmits tension without stiff springs.
    for (let k = 0; k < 6; ++k) {
      for (let j = 1; j <= count; ++j) {
        const i = k % 2 ? j : count + 1 - j, p = nodes[i], a = nodes[i - 1]
        d.subVectors(p, a)
        const length = d.length()
        d.multiplyScalar((1 - link / max(0.00001, length)) * (i === 1 ? 1 : 0.5))
        p.sub(d)
        if (i > 1) a.add(d)
        if (i > 1 && k < 4) {
          cross.subVectors(p, nodes[i - 2])
          a.lerp(at.copy(nodes[i - 2]).addScaledVector(cross, 0.5), 0.12)
        }
      }
      for (let i = 1; i <= count; i++) clear(nodes[i])
    }
    limit(nodes)
  }
  // Wool gives a little along the bias but the weave limits the stretch.
  function limit(line) {
    for (let i = 1; i <= count; ++i) {
      const node = line[i], parent = line[i - 1]
      d.subVectors(node, parent)
      if (d.lengthSq() > (link * 1.025) ** 2) {
        node.copy(parent).add(d.setLength(link * 1.025))
        clear(node)
      }
    }
  }

  function update(time, motion, root, packed = false) {
    loaded = packed
    torso.getWorldQuaternion(q)
    if (head) cap.set(0, 0.075, 0.005).applyQuaternion(head.quaternion).add(head.position)
    else cap.set(0, 0.575, -0.008)
    wind.set(-(motion?.vx ?? 0), -(motion?.vy ?? 0), -(motion?.vz ?? 0))
    const gap = time - last
    const reset = !Number.isFinite(gap) || gap > 0.21 || gap < 0
    if (reset) {
      priorCap.copy(cap)
      previous.copy(q)
      prior.copy(wind)
      for (let i = 0; i <= count; ++i) {
        nodes[i].set(0.31, -0.72, 0.62).applyQuaternion(q).multiplyScalar(i * link)
        old[i].copy(nodes[i])
      }
      flutter = time * 8.75
      carry = 0
    }
    // The six projections have the same stiffness on every display. Carry
    // fractional ticks across frames and sample the moving torso at each tick.
    const dt = reset ? tick * 56 : gap
    const steps = Math.floor((carry + dt) / tick + 1e-8)
    for (let i = 1; i <= steps; ++i) {
      const amount = min(1, (i * tick - carry) / dt)
      facing.copy(previous).slerp(q, amount)
      inverse.copy(facing).invert()
      push.lerpVectors(prior, wind, amount)
      helmet.lerpVectors(priorCap, cap, amount)
      flutter += tick * (10 + min(28, push.length()) * 0.66)
      step(tick, flutter)
    }
    carry = max(0, carry + dt - steps * tick)
    previous.copy(q)
    priorCap.copy(cap)
    prior.copy(wind)
    last = time
    facing.copy(q)
    helmet.copy(cap)
    inverse.copy(q).invert()
    for (let i = 0; i <= count; ++i) {
      local[i].lerpVectors(old[i], nodes[i], carry / tick)
      if (i) clear(local[i])
    }
    limit(local)
    for (const point of local) point.applyQuaternion(inverse).add(knot)
    const speed = wind.length()
    const phase = flutter + carry * (10 + min(28, speed) * 0.66)
    cloth.shape(local, phase, ease(0.5, 16, speed), dt, reset)
    air.copy(wind).applyQuaternion(inverse.copy(root.quaternion).invert())
      .normalize().multiplyScalar(ease(0, 23, speed))
    flow.set(air.x, air.y, air.z, 1.45 * phase)
  }
  return { mesh: cloth.mesh, update, reset() { last = NaN } }
}

// One double-sided draw for the folded neck and the tail. Black ribbing
// frames the blue wool, with two wide black bands across the loose end.
function scarfMesh(material, high) {
  const across = high ? 8 : 5, around = high ? 36 : 22, loops = 8, rows = count * 2
  const start = around * (loops + 1), n = start + (rows + 1) * (across + 1)
  const geo = new T.BufferGeometry(), vertices = new T.BufferAttribute(new Float32Array(n * 3), 3)
  const color = new T.BufferAttribute(new Float32Array(n * 3), 3)
  const faces = [], blue = new T.Color(0x157cff), black = new T.Color(0x070b13)
  const quad = (a, b, stride) => faces.push(a, b, a + stride, b, b + stride, a + stride)
  const dye = (i, k, c) => color.setXYZ(i, k * c.r, k * c.g, k * c.b)
  for (let j = 0; j <= loops; j++) for (let i = 0; i < around; ++i) {
    const a = i * 2 * PI / around, b = j / loops, k = j * around + i
    const crease = sin(3 * PI * b + 0.75 * cos(a * 2))
    const radius = 0.141 + 0.012 * cos(a) + 0.008 * crease + 0.004 * cos(5 * a) - 0.022 * b
    vertices.setXYZ(k, sin(a) * radius, 0.421 + 0.093 * b + 0.009 * cos(3 * a + 5 * b), cos(a) * radius)
    dye(k, 0.77 + 0.17 * crease, j === loops || j < 2 ? black : blue)
    if (j < loops) quad(k, j * around + (i + 1) % around, around)
  }
  for (let j = 0; j <= rows; ++j) for (let i = 0; i <= across; ++i) {
    const k = start + j * (across + 1) + i
    const band = abs(rows - j - 5) <= 1 || abs(rows - j - 12) <= 1
    dye(k, 1.12 - 0.1 * cos(2 * i), band || !i || i === across || j === rows ? black : blue)
    if (i < across && j < rows) quad(k, k + 1, across + 1)
  }
  vertices.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('position', vertices)
  geo.setAttribute('color', color)
  geo.setIndex(faces)
  const mesh = new T.Mesh(geo, material)
  mesh.name = 'Scarf'
  mesh.frustumCulled = false
  const p = vec(), tangent = vec(), right = vec(), up = vec(), target = vec(), v = vec()
  const widths = Array.from({ length: rows + 1 }, vec)
  function shape(line, phase, strength, dt, reset) {
    const settle = -Math.expm1(-23 * dt)
    right.set(0.76, 0.61, -0.31).normalize()
    for (let j = 0; j <= rows; ++j) {
      const f = j / rows, a = Math.floor(j / 2), b = min(a + 1, count)
      p.lerpVectors(line[a], line[b], j % 2 ? 0.5 : 0)
      tangent.subVectors(line[b], line[j % 2 ? a : max(0, a - 1)]).normalize()
      right.addScaledVector(tangent, -right.dot(tangent)).normalize()
      // Parallel transport across the bends. The wool resists sudden twist,
      // particularly when the character spins through the wind.
      const width = widths[j]
      target.copy(right).applyAxisAngle(tangent, f * (0.35 + strength * 0.55 * sin(phase - f * 6)))
      width.addScaledVector(tangent, -width.dot(tangent))
      if (reset || width.lengthSq() < 0.00001) width.copy(target)
      else {
        const angle = Math.atan2(tangent.dot(up.crossVectors(width, target)), width.dot(target))
        width.normalize().applyAxisAngle(tangent, settle * angle)
      }
      up.crossVectors(tangent, width)
      for (let i = 0; i <= across; ++i) {
        const u = 2 * i / across - 1
        const roll = 0.004 * sin(4.3 * u + 1.7 * f) + 0.009 * u * u
        v.copy(p).addScaledVector(width, u * (0.033 + 0.028 * ease(0, 0.5, f))).addScaledVector(up, roll)
        vertices.setXYZ(start + j * (across + 1) + i, v.x, v.y, v.z)
      }
    }
    vertices.needsUpdate = true
    geo.computeVertexNormals()
  }
  return { mesh, shape }
}
