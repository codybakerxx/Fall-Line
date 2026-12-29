// Inverse of tools/rock-pages.mjs. Short deltas wrap at 16 bits. Decode
// straight into the final attributes before exposing them to any pass.
export function expandRock(bytes, { nv, ni, page }) {
  if (bytes.length !== 10 * nv + 2 * ni) throw new Error('Incomplete rock page ' + page)
  const v = new Int16Array(nv * 3),
    i = new Uint16Array(ni),
    lighting = new Int8Array(nv * 4)
  function shorts(start, count, target, offset, stride) {
    let value = 0
    for (let j = 0; j < count; j++) {
      value = (value + (bytes[start + j] | (bytes[start + count + j] << 8))) & 65535
      target[offset + stride * j] = value
    }
  }
  for (let k = 0; k < 3; k++) shorts(k * 2 * nv, nv, v, k, 3)
  for (let k = 0; k < 4; k++)
    for (let j = 0; j < nv; j++) lighting[j * 4 + k] = bytes[(6 + k) * nv + j]
  shorts(10 * nv, ni, i, 0, 1)
  return { v, i, lighting, byteLength: bytes.byteLength }
}
