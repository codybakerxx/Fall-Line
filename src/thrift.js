// A phone gives a page about a gigabyte and shuts it down without a word when
// it wants more. So on Low and Medium nothing is kept twice: once the graphics
// card has its copy of a mesh or a picture, the one in main memory goes. The
// price is that a lost graphics context means loading the page again.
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
  const picture = texture.image,
    { width, height, depth } = picture
  texture.source.data = { width, height, depth }
  putAway(picture)
  return texture
}
// Safari holds on to the unpacked pixels of a picture or a canvas until it
// cleans up, unless it is told that there is nothing left to show.
export function putAway(picture) {
  if (picture.getContext) picture.width = picture.height = 0
  else if (picture.tagName === 'IMG') picture.removeAttribute('src')
}
