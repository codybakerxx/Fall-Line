import { coreName } from './src/world-url.js'
import { rename, writeFile } from 'node:fs/promises'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { build } from 'vite'
import { writeIcons } from './tools/app-icons.mjs'
import { writeColors } from './tools/bake-colors.mjs'
import { writeRockPages } from './tools/rock-pages.mjs'
import { writeIcePages } from './tools/ice-pages.mjs'
import { writeGroom } from './tools/bake-groom.mjs'
import { offlineCatalog } from './tools/offline-catalog.mjs'

const digest = data => createHash('sha256').update(data).digest('hex').slice(0, 16)
function revisions() {
  const world = 'public/world'
  const files = Object.fromEntries(readdirSync(world, { withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(({ name }) => [name, digest(readFileSync(join(world, name)))]))
  files['groom.bin'] = digest(files['places.json'] + readFileSync('src/groom.js') + readFileSync('tools/bake-groom.mjs'))
  for (const [key, tool] of [['stone', 'rock'], ['ice', 'ice']]) {
    // Both parts describe the same byte offsets. Revise them together.
    const rev = digest(files[key + '.bin'] + files[key + '.json'] +
      readFileSync('tools/' + tool + '-pages.mjs') + process.versions.zlib)
    files[key + '.bin'] = files[key + '.json'] = rev
  }
  return files
}

const versions = revisions()
export default {
  define: { __WORLD_FILES__: JSON.stringify(versions) },
  plugins: [{
    name: 'fall-line-offline',
    apply: 'build',
    // Include public/ and the final hashed chunks, even when the play and
    // memory harnesses build into their own temporary directories.
    async writeBundle({ dir }) {
      await writeGroom(dir)
      await writeRockPages(dir)
      await writeIcePages(dir)
      for (const name of ['ice.bin', 'ice.json', 'stone.bin', 'stone.json']) {
        await rename(join(dir, 'world', name), join(dir, 'world', coreName(name, versions[name])))
      }
      if (process.env.VITE_KTX2 === '1') await writeColors(dir)
      await writeIcons(dir)
      const catalog = await offlineCatalog(dir)
      await writeFile(join(dir, 'offline.json'), JSON.stringify(catalog))
      // Keep the same classic worker URL used by existing installations.
      // Bundle the shared verifier after the catalog to avoid a hash cycle.
      await build({
        configFile: false, publicDir: false, logLevel: 'error',
        define: { __PACK_VERSION__: JSON.stringify(catalog.version) },
        build: {
          outDir: dir, emptyOutDir: false,
          lib: { entry: 'src/sw.js', name: 'FallLine', formats: ['iife'], fileName: () => 'sw.js' },
        },
      })
    },
  }],
}
