import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, inflateSync } from 'node:zlib'
import { writeIcons } from '../tools/app-icons.mjs'

test('the installed game opens inside its offline scope with opaque home screen icons', async t => {
  const manifest = JSON.parse(await readFile(new URL('../public/manifest.webmanifest', import.meta.url)))
  assert.equal(manifest.start_url, './')
  assert.equal(manifest.scope, './')
  assert.equal(manifest.display, 'standalone')
  const dir = await mkdtemp(join(tmpdir(), 'fall-line-icons-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeIcons(dir)
  for (const n of [180, 192, 512]) {
    const name = 'icon-' + n + '.png'
    if (n !== 180) assert.ok(manifest.icons.some(i => i.src === './' + name && i.sizes === n + 'x' + n))
    const file = await readFile(join(dir, name))
    assert.equal(file.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(file.readUInt32BE(16), n)
    assert.equal(file.readUInt32BE(20), n)
    assert.equal(file[25], 2)
    const chunks = []
    for (let i = 8; i < file.length;) {
      const end = i + 8 + file.readUInt32BE(i)
      assert.equal(crc32(file.subarray(i + 4, end)), file.readUInt32BE(end))
      if (file.toString('ascii', i + 4, i + 8) === 'IDAT') chunks.push(file.subarray(i + 8, end))
      i = end + 4
    }
    const pixels = inflateSync(Buffer.concat(chunks))
    const stride = 1 + n * 3
    assert.equal(pixels.length, stride * n)
    // The white mountain needs to survive circular and squircle crops.
    let mountain = 0
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (pixels[y * stride + x * 3 + 2] < 250) continue
      assert.ok(Math.hypot(x + .5 - n / 2, y + .5 - n / 2) < .4 * n)
      mountain++
    }
    assert.ok(mountain > n * n * .05)
  }
})
