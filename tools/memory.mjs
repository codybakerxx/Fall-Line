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
const routes = process.argv.includes('--routes') ? [0, 31, 33] : [0]
const repeats = Math.max(1, Number(process.env.REPEATS) || 1)
const phases = process.argv.includes('--trace')
async function measure(site, collect, repeat) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  try {
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?site=${site}`)
    let opening = 0, stage = ''
    for (const end = Date.now() + 180000; ; ) {
      const [ready, used, label] = await page.evaluate(clean => {
        if (clean) gc()
        const bar = document.querySelector('#loadBar')
        return [document.querySelector('#loading').hidden, performance.memory.usedJSHeapSize, bar.getAttribute('aria-valuenow')]
      }, collect)
      if (used / 1e6 > opening) {
        opening = used / 1e6
        stage = label
      }
      if (errors.length) throw errors[0]
      if (ready) break
      if (Date.now() > end) throw Error('It never opened')
      await page.waitForTimeout(100)
    }
    await page.waitForTimeout(2000)
    const open = await page.evaluate(clean => {
      if (clean) gc()
      return performance.memory.usedJSHeapSize / 1e6
    }, collect)
    const numbers = collect ? `(limits ${LIMIT.opening} / ${LIMIT.open} MB)` : '(natural, diagnostic only)'
    console.log(`site ${site} #${repeat}: opening ${opening.toFixed(1)} MB at ${stage}%, open ${open.toFixed(1)} MB ${numbers}`)
    if (phases) {
      console.table(await page.evaluate(() => {
        const raised = performance.getEntriesByName('Fall Line / 46 Raising the mountain')[0]?.startTime
        return performance.getEntriesByType('resource').flatMap(entry => {
          const file = new URL(entry.name).pathname.split('/').pop()
          if (!/^(stone(-core-.*)?|rocks|riders|trees|boughs)\.(bin|json)$|^rider(-hi)?\.glb$|^snow(-[ns])?(-low)?\.webp$/.test(file)) return []
          return [{ file, startedMs: Math.round(entry.startTime), beforeConstruction: entry.startTime < raised }]
        })
      }))
      console.table(await page.evaluate(() => performance.getEntriesByType('mark')
        .filter(m => m.name.startsWith('Fall Line / '))
        .map((m, i, all) => ({
          stage: m.name.slice(12),
          ms: Math.round(m.startTime - (all[i-1]?.startTime ?? 0)),
          total: Math.round(m.startTime),
          sampledMB: Math.round(m.detail?.heap / 1e6),
        }))))
    }
    if (collect && (opening > LIMIT.opening || open > LIMIT.open)) process.exitCode = 1
  } finally {
    await page.close()
  }
}
try {
  for (let i = 1; i <= repeats; i++) for (const site of routes) {
    await measure(site, true, i)
    if (process.argv.includes('--natural')) await measure(site, false, i)
  }
} finally {
  await browser.close()
  await server.close()
  await rm(outDir, { recursive: true, force: true })
}
