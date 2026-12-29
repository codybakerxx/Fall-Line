import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { REVISION, NoColorSpace, SRGBColorSpace, RGBAFormat } from 'three'

// ETC1S in KTX2 needs a target capable of decoding sRGB. ETC1 alone and
// PVRTC on a non-square tree sheet must use the original WebP instead.
export function supportsColorMips(extensions) {
  return extensions.has('WEBGL_compressed_texture_etc') ||
    extensions.has('EXT_texture_compression_bptc') ||
    (extensions.has('WEBGL_compressed_texture_s3tc') && extensions.has('WEBGL_compressed_texture_s3tc_srgb'))
}

export function colorDecoder(renderer) {
  if (!supportsColorMips(renderer.extensions) || !globalThis.Worker || !globalThis.WebAssembly) return null
  const loader = new KTX2Loader().detectSupport(renderer).setWorkerLimit(1).setTranscoderPath('./basis-' + REVISION + '/')
  // A device advertising ETC1 and S3TC but no ETC2 can otherwise select
  // ETC1 first. It cannot supply an sRGB ETC1 view through WebGL.
  loader.workerConfig.etc1Supported = false
  return {
    dispose: () => loader.dispose(),
    async load(url, srgb) {
      let timeout, texture
      try {
        // A worker blocked by the browser can leave a transcode unresolved.
        texture = await Promise.race([
          loader.loadAsync(url),
          new Promise((_, reject) => { timeout = setTimeout(() => reject(Error('Transcode timed out')), 20000) }),
        ])
        const { width, height } = texture.image
        const levels = 1 + Math.floor(Math.log2(Math.max(width, height)))
        if (!texture.isCompressedTexture || texture.format === RGBAFormat || texture.mipmaps.length !== levels)
          throw Error('Expected a complete compressed mip chain')
        texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
        return texture
      } catch (err) {
        texture?.dispose()
        console.warn('Using WebP for ' + url, err)
        return null
      } finally {
        clearTimeout(timeout)
      }
    },
  }
}
