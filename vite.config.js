import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'vite'
import { writeIcons } from './tools/app-icons.mjs'
import { writeGroom } from './tools/bake-groom.mjs'
import { offlineCatalog } from './tools/offline-catalog.mjs'

export default {
  plugins: [{
    name: 'fall-line-offline',
    apply: 'build',
    // Include public/ and the final hashed chunks, even when the play and
    // memory harnesses build into their own temporary directories.
    async writeBundle({ dir }) {
      await writeGroom(dir)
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
