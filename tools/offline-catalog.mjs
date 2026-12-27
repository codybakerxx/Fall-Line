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
  // Read one resource at a time and keep the version independent of the
  // order the filesystem returned, the absolute build path and timestamps.
  for (const path of paths.sort()) {
    const data = await readFile(join(root, path))
    files.push({ path, bytes: data.length, sha256: digest(data) })
    bytes += data.length
  }
  return { version: digest(JSON.stringify(files)), bytes, files }
}
