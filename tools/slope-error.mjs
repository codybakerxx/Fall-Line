// Compare the optional Low RG8 slope codec to the graded survey, including
// border texels. This measures the base normals, before GPU mip filtering or
// fine material relief. Use PLAY_OPTIONS=slopes=rg8 for a visual comparison.
import { slopeLayout } from '../src/ground.js'
import { CELLS, FAR_CELLS, FAR_STEP, NEAR_STEP, ROWS, SPAN } from '../src/world.js'
import { world } from '../test/mountain.js'

const { scale } = slopeLayout(16, 0, 0, 'rg8')
const pack = value => Math.round(Math.max(-127, Math.min(127, value * scale)) + 128)
const decode = code => (code - 128) / scale

function compare(h, width, height, divisor) {
  const count = h.length, histogram = new Uint32Array(1801)
  let worst = 0, squared = 0, clipped = 0
  for (let j = 0; j < height; j++) {
    const up = Math.max(0, j - 1) * width, down = Math.min(height - 1, j + 1) * width
    for (let i = 0; i < width; i++) {
      const p = j * width + i
      const x = (h[i === width - 1 ? p : p + 1] - h[i ? p - 1 : p]) / divisor,
        z = (h[down + i] - h[up + i]) / divisor
      if (Math.max(Math.abs(x), Math.abs(z)) * scale > 127) clipped++
      const a = decode(pack(x)), b = decode(pack(z))
      const dot = (a * x + 1 + b * z) / Math.sqrt((a * a + 1 + b * b) * (x * x + 1 + z * z))
      const error = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI
      worst = Math.max(worst, error)
      squared += error * error
      histogram[Math.round(error * 10)]++
    }
  }
  const percentile = q => {
    let remaining = q * count
    return histogram.findIndex(n => (remaining -= n) <= 0) / 10
  }
  return { count, clipped, rms: Math.sqrt(squared / count), p95: percentile(0.95), p99: percentile(0.99), worst }
}

console.table({
  near: compare(world.near, CELLS, ROWS, 2 * SPAN / CELLS / NEAR_STEP),
  far: compare(world.far, FAR_CELLS, FAR_CELLS, 10 * SPAN / FAR_CELLS / FAR_STEP),
})
