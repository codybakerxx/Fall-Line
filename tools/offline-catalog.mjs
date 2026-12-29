import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'

// Leave hosting rules and the browser's worker update mechanism alone.
// Never include the catalog in its own fingerprint.
const exclude = new Set(['_headers', '404.html', 'sw.js', 'offline.json'])
const digest = data => createHash('sha256').update(data).digest('hex')

// The generated file uses its source revision in worldURL. Both the build
// and the independent release check derive that revision from the inputs.
export function groomRevision(placesHash) {
  return digest(placesHash + readFileSync(new URL('../src/groom.js', import.meta.url)) +
    readFileSync(new URL('./bake-groom.mjs', import.meta.url))).slice(0, 16)
}

export async function offlineCatalog(root) {
  const paths = []
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const path = relative(root, join(entry.parentPath, entry.name)).replaceAll('\\', '/')
    if (!exclude.has(path)) paths.push(path)
  }
  let bytes = 0
  const files = []
  const built = new Set(paths)
  // Read one resource at a time and keep the version independent of the
  // order the filesystem returned, the absolute build path and timestamps.
  for (const path of paths.sort()) {
    const data = await readFile(join(root, path))
    // Only omit a high-detail file if its Low counterpart actually ships.
    // Unpaired maps (including the tree normals), chunks and workers survive.
    const high = (/^(pilot|rider)-hi\.glb$/.test(path) && built.has(path.replace('-hi.glb', '.glb'))) ||
      (/^(pilot|world)\/.+\.webp$/.test(path) && built.has(path.replace('.webp', '-low.webp')))
    // The groomer's URL is keyed to its inputs, unlike the other world
    // files whose ?v= value is the first 16 characters of the file digest.
    const file = { path, bytes: data.length, sha256: digest(data), ...(high ? { high: true } : {}) }
    files.push(file)
    bytes += data.length
  }
  const groom = files.find(f => f.path === 'world/groom.bin')
  if (groom) groom.revision = groomRevision(files.find(f => f.path === 'world/places.json').sha256.slice(0, 16))
  return { version: digest(JSON.stringify(files)), bytes, files }
}
