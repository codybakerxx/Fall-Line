// VITE_KTX2=1 npm run build adds a low-memory texture trial to the offline
// catalog. WebPs remain the reference and fallback, including every mask.
// Generate at most one atlas at once. Reuse identical trials between captures.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { REVISION } from 'three'

const run = promisify(execFile)
const cache = fileURLToPath(new URL('../.vite/color-mips/', import.meta.url))
const basis = fileURLToPath(new URL('../node_modules/three/examples/jsm/libs/basis/', import.meta.url))
export const colorMaps = ['ground-low', 'far-ground', 'trees-low', 'boughs-low', 'sky-low']

export async function writeColors(dir) {
  const { default: sharp } = await import('sharp')
  const pkg = fileURLToPath(import.meta.resolve('@gpu-tex-enc/basis'))
  const binary = join(dirname(pkg), 'bin', process.platform + '-' + process.arch, process.platform === 'win32' ? 'basisu.exe' : 'basisu')
  const encoder = createHash('sha256').update(await readFile(binary)).digest()
  await mkdir(cache, { recursive: true })
  const scratch = await mkdtemp(join(cache, 'encode-'))
  try {
    const output = join(dir, 'world')
    for (const name of colorMaps) {
      const input = await readFile(join(output, name + '.webp'))
      const sky = name === 'sky-low', atlas = name === 'trees-low' || name === 'boughs-low'
      // The sky stores radiance for a custom shader. The other maps use
      // standard sRGB. A box kernel avoids ringing across adjacent cells.
      const flags = ['-ktx2', '-mipmap', '-mip_clamp', '-mip_filter', atlas ? 'box' : 'kaiser',
        '-q', sky ? '235' : '205', '-comp_level', '1', '-no_multithreading', '-no_alpha',
        ...(sky ? ['-linear', '-mip_linear'] : ['-mip_srgb'])]
      const id = createHash('sha256').update(input).update(encoder).update(flags.join(' ')).digest('hex')
      const file = name + '.ktx2', saved = join(cache, id + '.ktx2')
      try {
        await copyFile(saved, join(output, file))
      } catch (err) {
        if (err.code !== 'ENOENT') throw err
        const png = join(scratch, name + '.png'), ktx = join(scratch, file)
        await sharp(input).removeAlpha().png({ compressionLevel: 1 }).toFile(png)
        const { stdout } = await run(binary, ['-file', png, '-output_file', ktx, ...flags, '-stats'])
        console.log(name, stdout.split('\n').find(line => line.includes('RGB Avg')) ?? 'mipmaps ready')
        await copyFile(ktx, saved)
        await copyFile(ktx, join(output, file))
      }
    }
    const decoder = join(dir, 'basis-' + REVISION)
    await mkdir(decoder, { recursive: true })
    for (const name of ['basis_transcoder.js', 'basis_transcoder.wasm', 'README.md'])
      await copyFile(join(basis, name), join(decoder, name))
    await copyFile(join(dirname(pkg), 'LICENSE'), join(decoder, 'LICENSE.txt'))
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}
