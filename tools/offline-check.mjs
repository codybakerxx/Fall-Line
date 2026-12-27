// npm run build && node tools/offline-check.mjs
// Test the public build. No harness hooks, network routes or cached HTTP responses.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const catalog = JSON.parse(await readFile('dist/offline.json', 'utf8'))
const damaged = '/world/stone.json'
const corrupt = await readFile('dist' + damaged)
corrupt[0] ^= 1 // Same length, wrong digest. This must never be reported as ready.
let broken = true, offline = false
const requests = new Map(), leaks = []
const server = await preview({
  logLevel: 'error',
  preview: { port: 0, host: '127.0.0.1' },
  plugins: [{
    name: 'interrupt-download',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = new URL(req.url, 'http://localhost').pathname
        if (offline) {
          // Even a service worker that escapes browser offline emulation
          // can't silently use the network to supply missing files.
          if (path !== '/offline.json' && path !== '/sw.js') leaks.push(path)
          res.statusCode = 503
          return res.end()
        }
        requests.set(path, (requests.get(path) ?? 0) + 1)
        if (broken && path === damaged) {
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Cache-Control', 'no-store')
          return res.end(corrupt)
        }
        next()
      })
    },
  }],
})
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const download = origin + '/?download=1&site=31&line=pipe&detail=0'
const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
let browser
try {
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args } : { channel: 'chromium', args })
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  ctx.setDefaultTimeout(180000)
  const install = await ctx.newPage()
  await install.goto(download)
  await install.locator('#packAction').tap()
  await install.locator('#downloads[data-state=error]').waitFor()
  assert.ok(requests.has(damaged), 'Download failed before the simulated interruption')
  const saved = await install.evaluate(async () => {
    const files = []
    for (const name of await caches.keys()) {
      for (const req of await (await caches.open(name)).keys()) files.push(new URL(req.url).pathname)
    }
    return files.filter(path => path.startsWith('/world/'))
  })
  assert.ok(saved.length > 0, 'Interruption left no files to resume')
  assert.ok(!saved.includes(damaged), 'Saved a damaged resource')
  broken = false
  requests.clear()
  await install.locator('#packAction').tap()
  await install.locator('#downloads[data-state=ready]').waitFor()
  assert.ok(requests.has(damaged), 'Never retried the damaged resource')
  assert.deepEqual(saved.filter(path => requests.has(path)), [], 'Redownloaded completed terrain files')
  console.log('Resumed after a corrupted response, reusing %d terrain files.', saved.length)

  await install.close()
  assert.equal(ctx.pages().length, 0)
  offline = true
  await ctx.setOffline(true)
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.clearBrowserCache')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  const airplane = { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 }
  await cdp.send('Network.emulateNetworkConditions', airplane)
  // Chromium separates connection state from actual network emulation.
  await cdp.send('Network.overrideNetworkState', airplane).catch(() => {})
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => {
    if (msg.type() === 'error' || /No snow gear|Impact effects unavailable/.test(msg.text())) errors.push(msg.text())
  })
  page.on('requestfailed', req => {
    if (new URL(req.url()).pathname !== '/offline.json') errors.push(req.url() + ' ' + req.failure()?.errorText)
  })
  page.on('response', res => {
    if (res.status() >= 400) errors.push(res.status() + ' ' + res.url())
  })
  const response = await page.goto(download)
  assert.ok(response.fromServiceWorker(), 'Offline launch did not use the installed service worker')
  await page.locator('#downloads[data-state=ready]').waitFor()

  // Verify even the high-detail models, workers, fonts and thumbnails that
  // a single run on Low might never ask for. Keep one body at a time.
  await page.evaluate(async files => {
    if (navigator.onLine) throw Error('Browser is still online')
    for (const { path, bytes, sha256 } of files) {
      const res = await fetch(path === 'index.html' ? './' : './' + path)
      if (!res.ok) throw Error(path + ' returned ' + res.status)
      const data = await res.arrayBuffer()
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
      const sum = [...hash].map(n => n.toString(16).padStart(2, '0')).join('')
      if (data.byteLength !== bytes || sum !== sha256) throw Error('Wrong offline file ' + path)
    }
  }, catalog.files)
  console.log('Verified all %d resources offline with HTTP caching disabled.', catalog.files.length)
  await page.locator('#packPlay').tap()
  await page.waitForURL(url => !url.searchParams.has('download'))
  await page.waitForFunction(() => !document.querySelector('#home').hidden || !document.querySelector('#recover').hidden)
  assert.ok(await page.locator('#home').isVisible(), await page.textContent('#progress'))
  assert.equal(await page.getAttribute('[data-lane="pipe"]', 'aria-pressed'), 'true')
  await page.locator('#places').tap()
  await page.locator('#shelf img').first().waitFor()
  await page.locator('#shelf img').evaluateAll(images => Promise.all(images.map(i => {
    i.loading = 'eager'
    return i.decode()
  })))
  await page.locator('#leave').tap()
  await page.locator('#enter').tap()
  await page.locator('#stage.boarding #hud').waitFor()
  await page.waitForFunction(() => Number(document.querySelector('#spd').textContent) > 0)
  assert.deepEqual(errors, [])
  assert.deepEqual(leaks, [])
  console.log('Cold offline start, Places, Superpipe and moving rider passed.')
} finally {
  await browser?.close()
  await server.close()
}
