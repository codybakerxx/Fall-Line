// The close tree mesh uses folded cards (tools/mountain/foliage.py).
// Read the spine and width of each bough once, shared by every instance.
// The coarse mesh has six vertices across the top and four on the side.
// The remaining bark vertices have no flex. Use the same contact on all tiers.
import kinds from './trees.json' with { type: 'json' }
import { clamp, smooth } from './world.js'

function branches(cards, { lods }) {
  const { v, nv } = lods[1]
  const a = new Int16Array(cards.buffer, cards.byteOffset + v, nv * 8)
  const scale = 1.2 / 32767, list = []
  let reach = 0, low = 1, high = 0
  for (let i = 0; i + 9 < nv; i += 10) {
    const base = (i + 1) * 8, tip = (i + 4) * 8
    if (!a[tip + 3]) break
    const x = a[base] * scale, y = a[base + 1] * scale, z = a[base + 2] * scale
    const u = a[tip] * scale, h = a[tip + 1] * scale, w = a[tip + 2] * scale
    const width = 0.24 * a[tip + 3] / (2.2 * 32767)
    reach = Math.max(reach, Math.hypot(x, z) + width, Math.hypot(u, w) + width)
    low = Math.min(low, h - width, y - width)
    high = Math.max(high, h + width, y + width)
    list.push({ x, y, z, dx: u - x, dy: h - y, dz: w - z, width })
  }
  return { list, reach, low, high }
}

// Return the closest part of a flexible branch to the rider. Scale the
// vertical axis for a standing rider or a pilot stretched out in flight.
function contact(crown, size, x, y, z, reach, height) {
  const up = reach / height
  let best = 1, hit
  for (const b of crown.list) {
    const u = x - b.x, v = (y - b.y) * up, w = z - b.z, dy = b.dy * up
    const r = reach / size + b.width
    if (Math.abs(v) > Math.abs(dy) + r) continue
    const t = clamp((u * b.dx + v * dy + w * b.dz) / (b.dx ** 2 + dy ** 2 + b.dz ** 2))
    const d = ((u - t * b.dx) ** 2 + (v - t * dy) ** 2 + (w - t * b.dz) ** 2) / (r * r)
    if (d >= best) continue
    best = d
    hit = { x: b.x + t * b.dx, y: b.y + t * b.dy, z: b.z + t * b.dz, depth: 1 - Math.sqrt(d) }
  }
  return hit
}

// A contact bends just the touched side of a tree. Keep a short history of
// impulses so pausing, seeking and replay all use the same spring motion.
export function brushwood(forest, cards) {
  const crowns = kinds.map(k => branches(cards, k))
  const { data, around } = forest
  const strokes = [], recent = new Map(), active = new Map()
  let heard = -Infinity, lastWake = -Infinity
  function clear() {
    strokes.length = 0
    recent.clear()
    active.clear()
    heard = lastWake = -Infinity
  }
  function pass(from, run, time, sound) {
    const { x, y, z, speed } = run
    if (speed < 0.65 || (run.mode !== 'air' && run.mode !== 'board')) return
    const dx = x - from[0], dy = y - from[1], dz = z - from[2]
    const distance = Math.hypot(dx, dy, dz)
    if (distance < 0.001 || distance > 2) return
    const flying = run.mode === 'air', wing = flying ? run.f.spread : 0
    const reach = flying ? 0.42 + 0.48 * wing : 0.51, height = flying ? 0.46 : 0.84
    const draft = smooth(7, 38, speed), margin = draft ? 0.95 + draft + 0.42 * wing : 0
    around(x, z, 14, o => {
      const last = recent.get(o)
      if (last && !last.wake && time - last.start < 0.11) return
      const size = data[o + 3], kind = data[o + 5] & 15, crown = crowns[kind]
      const y0 = y - data[o + 1]
      const above = y0 - clamp(y0, crown.low * size, crown.high * size)
      if (Math.abs(above) > height + margin) return
      const x0 = x - data[o], z0 = z - data[o + 2]
      const wide = kind === 11 ? 0.8 + 0.55 * ((Math.floor(data[o + 7]) * 0.381) % 1) : 1
      const d2 = x0 * x0 + z0 * z0, edge = crown.reach * size * wide + reach
      if (d2 > (edge + margin) ** 2) return
      // The pressure pulse reaches each tree as the rider passes it.
      // Test the larger envelope only at closest approach. It must never
      // consume the cooldown for a real brush on the next physics step.
      const along = x0 * dx + z0 * dz + above * dy
      const passing = margin && along >= 0 && along < distance * distance &&
        (!last || time - last.start > 0.45)
      const touching = d2 <= edge * edge && Math.abs(above) <= height
      if (!touching && !passing) return
      const c = Math.cos(data[o + 4]), s = Math.sin(data[o + 4]), width = size * wide
      const u = (x0 * c - z0 * s) / width, v = y0 / size, w = (x0 * s + z0 * c) / width
      let hit = touching && contact(crown, size, u, v, w, reach / wide, height)
      const wake = !hit
      if (wake && passing) hit = contact(crown, size, u, v, w, (reach + margin) / wide, height + margin)
      if (!hit) return
      const pressure = draft * smooth(0, 0.65, hit.depth)
      if (wake && pressure < 0.025) return
      const strength = wake ? 0.26 * pressure : (0.4 + 0.6 * hit.depth) * (0.34 + 0.85 * smooth(0, 37, speed))
      const move = (forest.buried?.has(o) ? 0.88 : Math.min(1, size * 0.08)) * strength / distance
      const stroke = { o, start: time, wake, x: (hit.x * c + hit.z * s) * width, y: hit.y * size,
        z: (hit.z * c - hit.x * s) * width, dx: dx * move, dy: dy * move - 0.14 * strength, dz: dz * move }
      recent.set(o, stroke)
      strokes.push(stroke)
      if (strokes.length > 512) {
        const old = strokes.shift()
        if (recent.get(old.o) === old) recent.delete(old.o)
      }
      // One rustle per pass. Do not retrigger it on every simulation step.
      const pan = (x0 * dz - z0 * dx) / Math.max(0.01, distance * Math.hypot(x0, z0, above))
      if (wake) {
        if (time - lastWake < 0.1 || time - heard < 0.065) return
        sound.wake?.(speed, pressure, pan)
        lastWake = time
      } else if ((!last || last.wake || time - last.start > 0.34) && time - heard > 0.065) {
        sound.brush(speed, hit.depth, pan)
        heard = time
      }
    })
  }
  function sample(time) {
    active.clear()
    for (let i = strokes.length - 1; i >= 0; i--) {
      const b = strokes[i], t = time - b.start
      if (t > 0.84) break
      if (t < 0) continue
      const age = Math.max(0, t - 0.055)
      const weight = smooth(0, 0.055, t) * Math.exp(-5.6 * age) * Math.cos(16 * age)
      // Blend overlapping touches so the bend moves along the branch
      // instead of jumping to the next contact at the start of a stroke.
      const force = Math.abs(weight)
      if (force < 0.001) continue
      let m = active.get(b.o)
      if (!m) active.set(b.o, m = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, total: 0 })
      m.total += force
      m.x += (b.x - m.x) * force / m.total
      m.y += (b.y - m.y) * force / m.total
      m.z += (b.z - m.z) * force / m.total
      m.dx += b.dx * weight
      m.dy += b.dy * weight
      m.dz += b.dz * weight
    }
    return active
  }
  return { clear, pass, sample }
}
