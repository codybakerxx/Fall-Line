// Playwright init script, never imported into the game. Count requested WebGL2
// storage, including mip levels and array layers. Driver padding, framebuffer
// backing owned by the browser and transient decode buffers are not visible.
export function auditStorage() {
  const p = WebGL2RenderingContext.prototype
  const formats = new Map()
  for (const [bytes, names] of [
    [1, 'R8 R8UI R8I'], [2, 'RG8 R16F R16UI R16I DEPTH_COMPONENT16'],
    [3, 'RGB8 SRGB8 DEPTH_COMPONENT24'], [4, 'RGBA8 SRGB8_ALPHA8 RG16F R32F RG16UI RGBA8UI DEPTH_COMPONENT32F DEPTH24_STENCIL8 R11F_G11F_B10F'],
    [8, 'RGBA16F RG32F'], [16, 'RGBA32F'],
  ]) for (const name of names.split(' ')) formats.set(p[name], { bytes, name })
  const state = new WeakMap(), records = new Map()
  let peak = 0, live = 0
  function observe(method, fn) {
    const original = p[method]
    p[method] = function (...args) {
      const value = original.apply(this, args)
      if (!state.has(this)) state.set(this, { unit: p.TEXTURE0, slots: new Map() })
      fn(state.get(this), ...args)
      return value
    }
  }
  function release(key) {
    live -= records.get(key)?.bytes || 0
    records.delete(key)
  }
  function track(key, format, w, h, levels, layers, samples, cube) {
    if (!key) return
    release(key)
    levels = Math.floor(levels)
    const { bytes: stride, name } = formats.get(format) ?? { name: '0x' + format.toString(16), bytes: 0 }
    let bytes = 0
    // ETC2 and ASTC 4x4, including tiny terminal mips.
    const block = [0x9274, 0x9275, 0x83f0, 0x8c4c, 0x83f1, 0x8c4d].includes(format) ? 8 :
      [0x9278, 0x9279, 0x93b0, 0x93d0, 0x83f3, 0x8c4f, 0x8e8c, 0x8e8d].includes(format) ? 16 : 0
    for (let k = 0; k < levels; k++) {
      const x = Math.max(1, w >> k), y = Math.max(1, h >> k)
      bytes += (block ? Math.ceil(x / 4) * Math.ceil(y / 4) * block : x * y * stride) * layers * samples * (cube ? 6 : 1)
    }
    live += bytes
    peak = Math.max(peak, live)
    const stage = document.getElementById('stage')?.dataset.screen
    const purpose = stage === 'loading' ? document.getElementById('progress')?.textContent : stage
    records.set(key, { purpose, format: name, w, h, layers, levels, samples, cube, bytes })
  }
  observe('activeTexture', (s, u) => { s.unit = u })
  observe('bindTexture', (s, t, key) => s.slots.set(s.unit * 65536 + t, key))
  const storage = (s, t, levels, fmt, w, h, layers = 1) => track(s.slots.get(s.unit * 65536 + t), fmt, w, h, levels, layers, 1, t === p.TEXTURE_CUBE_MAP)
  observe('texStorage2D', storage)
  observe('texStorage3D', storage)
  // Three allocates several render targets via texImage with null data.
  // Track those separately from immutable storage and include generated mips.
  const bindings = new WeakMap()
  function image(s, t, level, fmt, w, h, layers) {
    if (level || !(w > 0 && h > 0)) return
    const key = s.slots.get(s.unit * 65536 + t)
    if (!key) return
    bindings.set(key, [fmt, w, h, layers])
    track(key, fmt, w, h, 1, layers, 1, false)
  }
  observe('texImage2D', (s, t, level, fmt, w, h, border, type, unit, pixels) => {
    if (pixels === null) image(s, t, level, fmt, w, h, 1)
  })
  observe('texImage3D', (s, t, level, fmt, w, h, layers, border, type, unit, pixels) => {
    if (pixels === null) image(s, t, level, fmt, w, h, layers)
  })
  observe('generateMipmap', (s, t) => {
    const key = s.slots.get(s.unit * 65536 + t)
    if (!bindings.has(key)) return
    const [fmt, w, h, layers] = bindings.get(key)
    track(key, fmt, w, h, Math.floor(Math.log2(Math.max(w,h))) + 1, layers, 1, false)
  })
  observe('deleteTexture', (s, key) => release(key))
  observe('bindRenderbuffer', (s, t, key) => { s.buffer = key })
  observe('renderbufferStorage', (s, t, fmt, w, h) => track(s.buffer, fmt, w, h, 1, 1, 1, false))
  observe('renderbufferStorageMultisample', (s, t, n, fmt, w, h) => track(s.buffer, fmt, w, h, 1, 1, Math.max(1, n), false))
  observe('deleteRenderbuffer', (s, key) => release(key))
  window.reportStorage = () => ({ live, peak, allocations: [...records.values()] })
}
