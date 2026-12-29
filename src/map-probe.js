// Low and Medium discard the RGBA image after upload. Preserve the exact
// channel used by ground cover or sunlight. Each uniform 8 × 8 tile costs
// one short. Codes above 255 point to 64 original samples in row order.
function pack(data, width, height, channel) {
  if (width % 8 || height % 8) return null
  const tiles = new Uint16Array(width * height / 64)
  let next = 256
  for (let y = 0, k = 0; y < height; y += 8)
    for (let x = 0; x < width; x += 8, k++) {
      const first = (y * width + x) * 4 + channel
      const value = data[first]
      tiles[k] = value
      rows: for (let j = 0; j < 8; j++) {
        const row = first + j * width * 4
        for (let i = 0; i < 8; i++)
          if (data[row + i * 4] !== value) {
            if (next > 65535) return null
            tiles[k] = next++
            break rows
          }
      }
    }

  const bytes = (next - 256) * 64
  if (bytes + tiles.byteLength >= width * height) return null
  const values = new Uint8Array(bytes)
  for (let y = 0, k = 0, at = 0; y < height; y += 8)
    for (let x = 0; x < width; x += 8, k++) {
      if (tiles[k] < 256) continue
      for (let j = y; j < y + 8; j++) {
        const row = (j * width + x) * 4 + channel
        for (let i = 0; i < 8; i++) values[at++] = data[row + i * 4]
      }
    }
  return { tiles, values }
}

// The reader only captures the selected storage, never a discarded image.
function reader(width, height, { tiles, values, channel }) {
  const probe = (u, v) => {
    const x = Math.max(0, Math.min(width - 1, Math.floor(u * width)))
    const y = Math.max(0, Math.min(height - 1, Math.floor(v * height)))
    if (!tiles) {
      const i = y * width + x
      return values[channel === undefined ? i : i * 4 + channel] / 255
    }
    const code = tiles[(y >> 3) * (width >> 3) + (x >> 3)]
    return (code < 256 ? code : values[(code - 256) * 64 + (y & 7) * 8 + (x & 7)]) / 255
  }
  probe.extraBytes = channel === undefined ? values.byteLength + (tiles?.byteLength ?? 0) : 0
  return probe
}

export function mapProbe({ data, width, height }, channel, discardImage) {
  // High and Ultra already retain the texture for graphics recovery.
  if (!discardImage) return reader(width, height, { values: data, channel })
  const packed = pack(data, width, height, channel)
  if (packed) return reader(width, height, packed)
  // Unaligned sheets or too many varied tiles still fit in a single plane.
  const values = new Uint8Array(width * height)
  for (let i = 0; i < values.length; i++) values[i] = data[i * 4 + channel]
  return reader(width, height, { values })
}
