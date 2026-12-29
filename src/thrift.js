// Low and Medium release immutable arrays and artwork once uploaded. Mobile
// memory pressure can close the page without warning. A lost graphics
// context means loading the page again.
export const thrift = { on: false }
const gone = function () {
  this.array = null
}
// Not for buffers that are written again later.
export function release(geometry, keep = []) {
  if (!thrift.on) return geometry
  // Three asks for this when it sorts, and could not work it out later.
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  for (const [name, a] of [['index', geometry.index], ...Object.entries(geometry.attributes)]) if (a && !keep.includes(name)) (a.isInterleavedBufferAttribute ? a.data : a).onUpload(gone)
  return geometry
}
// Hand a finished picture to the graphics card and forget it.
export function handOver(renderer, texture) {
  if (!thrift.on) return texture
  renderer.initTexture(texture)
  forgetPicture(texture)
  return texture
}
// These prints can wait many frames for the first canopy deployment or
// wardrobe change. They must remain intact until Three actually uploads.
export function releasePrint(texture) {
  if (thrift.on) texture.onUpdate = forgetPicture
  return texture
}
function forgetPicture(texture) {
  texture.onUpdate = null
  const picture = texture.image,
    { width, height, depth } = picture
  texture.source.data = { width, height, depth }
  putAway(picture)
}
// Safari holds on to the unpacked pixels of a picture or a canvas until it
// cleans up, unless it is told that there is nothing left to show.
export function putAway(picture) {
  if (picture.getContext) picture.width = picture.height = 0
  else if (picture.tagName === 'IMG') picture.removeAttribute('src')
}
