import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'

// Leave hosting rules and the browser's worker update mechanism alone.
// Never include the catalog in its own fingerprint.
const exclude = new Set(['_headers', '404.html', 'sw.js', 'offline.json'])
const digest = data => createHash('sha256').update(data).digest('hex')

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
    files.push({ path, bytes: data.length, sha256: digest(data), ...(high ? { high: true } : {}) })
    bytes += data.length
  }
  return { version: digest(JSON.stringify(files)), bytes, files }
}
