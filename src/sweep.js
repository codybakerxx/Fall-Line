// The ends of a single physics tick can straddle a wall. Check the path in
// travel order, excluding the old position and always including the new one.
// Keep the common short walk/ride as one query, with no temporary vectors.
export function sweepBlocked(blocked, x0, y0, z0, x1, y1, z1) {
  const solid = blocked.sweep?.(x0, y0, z0, x1, y1, z1) ?? null
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0
  const length2 = dx * dx + dy * dy + dz * dz
  if (length2 > 0.12 * 0.12) {
    const count = Math.ceil(Math.sqrt(length2) / 0.12)
    for (let i = 1; i < count; i++) {
      const t = i / count
      if (solid !== null && t >= solid) return solid
      if (blocked(x0 + t * dx, y0 + t * dy, z0 + t * dz)) return t
    }
  }
  return solid ?? (blocked(x1, y1, z1) ? 1 : null)
}
