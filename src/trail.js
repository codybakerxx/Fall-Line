// Packed dirt and timber decks are part of the ground. Use the actual triangles (including
// the diagonal the builder chose for each bank), not a second ramp profile.
// Keep only the inverse XZ transform and plane, never the scenery builders.
const CELL = 6
const key = (i, j) => i * 65536 + j
const cell = x => Math.floor(x / CELL)

function inside(t, dx, dz) {
  const u = t.ux * dx + t.uz * dz,
    v = t.vx * dx + t.vz * dz
  return u >= -1e-8 && v >= -1e-8 && u + v <= 1 + 1e-8
}

export function trailSurface() {
  const grid = new Map()
  function sample(x, z, wood, identify) {
    const list = grid.get(key(cell(x), cell(z)))
    let top = -Infinity
    let feature = null
    if (list)
      for (const t of list) {
        if (wood && !t.deck) continue
        const dx = x - t.x,
          dz = z - t.z
        if (!inside(t, dx, dz)) continue
        const y = t.y + t.hx * dx + t.hz * dz
        if (y > top) {
          top = y
          feature = t.deck
        }
      }
    return identify ? feature : top
  }
  const height = (x, z) => sample(x, z, false, false)
  height.wood = (x, z) => sample(x, z, true, false)
  height.feature = (x, z) => sample(x, z, false, true)
  height.add = ({ p, i }, first, deck = null) => {
    for (let k = first; k < i.length; k += 3) {
      const a = i[k] * 3,
        b = i[k + 1] * 3,
        c = i[k + 2] * 3
      const x = p[a],
        y = p[a + 1],
        z = p[a + 2]
      const bx = p[b] - x,
        bz = p[b + 2] - z,
        cx = p[c] - x,
        cz = p[c + 2] - z
      const det = bx * cz - bz * cx
      if (Math.abs(det) < 1e-9) continue
      const ux = cz / det,
        uz = -cx / det,
        vx = -bz / det,
        vz = bx / det
      const by = p[b + 1] - y,
        cy = p[c + 1] - y
      const t = { deck, x, y, z, ux, uz, vx, vz, hx: ux * by + vx * cy, hz: uz * by + vz * cy }
      const right = cell(Math.max(x, p[b], p[c])),
        front = cell(Math.max(z, p[b + 2], p[c + 2]))
      for (let u = cell(Math.min(x, p[b], p[c])); u <= right; u++)
        for (let v = cell(Math.min(z, p[b + 2], p[c + 2])); v <= front; v++) {
          const id = key(u, v)
          if (!grid.has(id)) grid.set(id, [])
          grid.get(id).push(t)
        }
    }
  }
  height.near = (x, z, r) => {
    for (let i = cell(x - r); i <= cell(x + r); i++) for (let j = cell(z - r); j <= cell(z + r); j++) if (grid.has(key(i, j))) return true
    return false
  }
  // A low, fast pass can clear both ends of a tick but catch a lip between.
  height.sweep = (x, y, z, X, Y, Z) => {
    const dx = X - x,
      dy = Y - y,
      dz = Z - z
    let first = Infinity
    for (let i = cell(Math.min(x, X)); i <= cell(Math.max(x, X)); i++)
      for (let j = cell(Math.min(z, Z)); j <= cell(Math.max(z, Z)); j++) {
        const list = grid.get(key(i, j))
        if (!list) continue
        for (const t of list) {
          const fall = t.hx * dx + t.hz * dz - dy
          if (fall <= 0) continue
          const a = x - t.x,
            b = z - t.z
          const f = (y - t.y - t.hx * a - t.hz * b) / fall
          if (f >= 0 && f <= 1 && f < first && inside(t, a + f * dx, b + f * dz)) first = f
        }
      }
    return first
  }
  return height
}
