// How much memory the game takes while it opens on a phone. Safari on an
// iPhone shuts a page down when it wants too much, and that shows up nowhere
// else. `npm run memory` builds the game, opens it on Low in a headless
// browser and fails when it is over the limit. See docs/playtest.md.
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'

// Megabytes of script memory: at the worst moment, and once it is open. It
// cleans up before every look, so the numbers hardly change from run to run.
// What is thrown away between two looks comes on top, up to 200 MB of it.
const LIMIT = { opening: 380, open: 330 }
const outDir = await mkdtemp(join(tmpdir(), 'fall-line-memory-'))
await build({ logLevel: 'error', build: { outDir, emptyOutDir: true } })
const server = await preview({ logLevel: 'error', build: { outDir }, preview: { port: 0, host: '127.0.0.1' } })
const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc']
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args } : { channel: 'chromium', args })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  page.on('pageerror', (e) => console.log(String(e)))
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`)
  let opening = 0
  for (const end = Date.now() + 120000; ; ) {
    const [ready, used] = await page.evaluate(() => (gc(), [document.querySelector('#loading').hidden, performance.memory.usedJSHeapSize]))
    opening = Math.max(opening, used / 1e6)
    if (ready) break
    if (Date.now() > end) throw Error('It never opened')
    await new Promise((done) => setTimeout(done, 100))
  }
  await page.waitForTimeout(2000)
  const open = await page.evaluate(() => (gc(), performance.memory.usedJSHeapSize / 1e6))
  console.log(`opening ${opening.toFixed(0)} MB (limit ${LIMIT.opening}), open ${open.toFixed(0)} MB (limit ${LIMIT.open})`)
  if (opening > LIMIT.opening || open > LIMIT.open) process.exitCode = 1
} finally {
  await browser.close()
  await server.close()
  await rm(outDir, { recursive: true, force: true })
}
