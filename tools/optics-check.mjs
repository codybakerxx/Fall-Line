// Run with GPU_AUDIT=1 npm run play -- --site 31 --size phone --detail high
//   --script tools/optics-check.mjs --out shots/optics
// Each trial starts from the same view. Query switches exist only in the
// test build. A reported 16-slot budget tests the path the game selects,
// without changing the physical graphics driver.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export default async function opticsCheck(g) {
  const page = g.page
  const baseline = new URL(g.url)
  assert.equal(baseline.searchParams.get('detail'), '2')
  assert.equal(baseline.searchParams.get('site'), '31')
  for (const key of ['msaa', 'halfBloom', 'slopes']) assert(!baseline.searchParams.has(key))
  const results = {}
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype
    if (location.search.includes('smallBudget=1')) {
      const limits = gl.getParameter
      gl.getParameter = function (key) {
        const value = limits.call(this, key)
        return key === this.MAX_TEXTURE_IMAGE_UNITS ? Math.min(value, 16) : value
      }
    }
    // A driver may round a two-sample request up to four samples.
    const storage = gl.renderbufferStorageMultisample
    gl.renderbufferStorageMultisample = function (target, n, format, w, h) {
      storage.call(this, target, n, format, w, h)
      if (format === this.RGBA16F)
        window.testHDR = { requested: n, provided: this.getRenderbufferParameter(target, this.RENDERBUFFER_SAMPLES) }
    }
  })
  for (const [key, query] of [['reference'], ['msaa', 'msaa=2'], ['bloom', 'halfBloom=1'], ['limited', 'smallBudget=1']]) {
    if (query) {
      // Release the previous world before beginning the next load.
      await page.goto('about:blank')
      await page.goto(g.url + '&' + query)
      await page.waitForFunction(() => window.fallLineTest || !document.getElementById('recover').hidden,
        null, { timeout: 180000 })
      assert(await page.evaluate(() => !!window.fallLineTest), await page.textContent('#progress'))
    }
    await g.launchpad()
    await page.waitForFunction(() => fallLineTest.dressed(), null, { timeout: 90000 })
    await g.run(2)
    await page.evaluate(() => fallLineTest.step())
    await page.waitForFunction(() => fallLineTest.mapReady(), null, { timeout: 120000 })
    const detail = await page.evaluate(() => fallLineTest.settle())
    assert.equal(detail.failures, 0)
    const stats = await page.evaluate(() => {
      fallLineTest.refreshHud()
      const gl = document.getElementById('view').getContext('webgl2')
      const { live, allocations } = window.reportStorage()
      const hdr = allocations.find(t => t.format === 'RGBA16F' && t.samples > 1)
      return {
        slots: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),
        supported: [...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)],
        samples: window.testHDR || { requested: hdr?.samples },
        requestedBytes: live,
        depthMaps: allocations.filter(t => t.format.startsWith('DEPTH') && t.w === 1536 && t.h === 1536).length,
        ...fallLineTest.cost(),
      }
    })
    console.log(key, JSON.stringify(stats))
    assert.equal(stats.samples.requested, key === 'msaa' ? 2 : 4)
    if (key === 'limited') {
      assert.equal(stats.slots, 16)
      assert.equal(stats.depthMaps, 2)
    }
    await g.still(key)
    results[key] = stats
    await writeFile(join(g.out, 'optics.json'), JSON.stringify(results, null, 2) + '\n')
  }
}
