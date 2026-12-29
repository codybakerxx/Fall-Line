// node tools/startup-layout.mjs
// Use the real boot module, fonts and meter. Stand in for the heavy game
// module so the test can stop at individual milestones without WebGL.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--disable-webgl'] })
try {
  const page = await browser.newPage({ isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
  await page.route('**/src/main.js*', route => route.fulfill({
    contentType: 'text/javascript',
    body: "import { reportLoad } from '/src/startup.js'; window.advance = reportLoad",
  }))
  for (const [width, height] of [[320, 460], [430, 725], [480, 320], [568, 260], [844, 390], [1024, 768]]) {
    await page.setViewportSize({ width, height })
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForFunction(() => !!window.advance)
    const states = await page.evaluate(async () => {
      await document.fonts.ready
      const $ = id => document.getElementById(id)
      const bar = $('loadBar')
      const top = bar.getBoundingClientRect().top
      const state = () => ({
        label: $('loadPercent').textContent,
        value: Number(bar.getAttribute('aria-valuenow')),
        fill: Math.round(100 * new DOMMatrix(getComputedStyle(bar, '::before').transform).a),
        stable: bar.getBoundingClientRect().top === top && $('loading').scrollWidth <= innerWidth &&
          $('loading').scrollHeight <= innerHeight &&
          $('progress').getBoundingClientRect().right < $('loadPercent').getBoundingClientRect().left,
      })
      const steps = [state()]
      for (const [n, text] of [[8, 'Loading the fjord'], [46, 'Raising the mountain'], [98, 'Drawing the first view'], [62, 'Late'], [100, 'Ready']]) {
        window.advance(n, text)
        steps.push(state())
      }
      return steps
    })
    assert.deepEqual(states, [2, 8, 46, 98, 98, 100].map(n => ({
      label: n + '%', value: n, fill: n, stable: true,
    })), width + '×' + height)
    assert.ok(await page.locator('#loadTips').isVisible())
  }
  await page.evaluate(() => {
    document.getElementById('recover').hidden = false
    document.getElementById('progress').textContent = 'Restoring graphics'
    window.advance(100, 'Ready')
  })
  assert.equal(await page.locator('#progress').textContent(), 'Restoring graphics')
  assert.equal(await page.locator('#loadBar:visible, #loadPercent:visible, #loadTips:visible').count(), 0)
  await page.route('**/src/offline.js*', route => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.goto(server.resolvedUrls.local[0] + '?download=1')
  assert.equal(await page.locator('#progress').textContent(), 'Opening offline play')
  assert.equal(await page.locator('#loadBar:visible, #loadPercent:visible, #loadTips:visible').count(), 0)
  console.log('Startup percentages and layout passed, including recovery and offline entry.')
} finally {
  await browser.close()
  await server.close()
}
