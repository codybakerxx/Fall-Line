// npm run build && node tools/offline-check.mjs [--low]
// Test the public build. No harness hooks, network routes or cached HTTP responses.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const outDir = process.env.OFFLINE_DIST ?? 'dist'
const low = process.argv.includes('--low')
const catalog = JSON.parse(await readFile(join(outDir, 'offline.json'), 'utf8'))
const damaged = '/' + catalog.files.find(f => /^world\/stone-core-[a-f0-9]+\.json$/.test(f.path)).path
const corrupt = await readFile(outDir + damaged)
corrupt[0] ^= 1 // Same length, wrong digest. This must never be reported as ready.
const update = structuredClone(catalog)
const digest = data => createHash('sha256').update(data).digest('hex')
const installedVersion = ({ version, files }) => low
  ? digest(JSON.stringify({ release: version, files: files.filter(f => !f.high) })) : version
// An installed client has an older control layout. Give the previous
// HTML a genuine receipt, then publish the new build at the same origin.
const previous = structuredClone(catalog)
const oldPage = (await readFile(join(outDir, 'index.html'), 'utf8')).replace('</head>',
  '<style>.boarding .snowActions {flex-direction:row}</style></head>')
const oldEntry = previous.files.find(f => f.path === 'index.html')
previous.bytes += Buffer.byteLength(oldPage) - oldEntry.bytes
oldEntry.bytes = Buffer.byteLength(oldPage)
oldEntry.sha256 = digest(oldPage)
// Change a real pair across releases. A gzip timestamp and JSON whitespace
// distinguish the bytes while keeping both versions completely usable.
const priorFiles = new Map(), probes = []
for (const path of ['world/riders.bin', 'world/riders.json', 'world/groom.bin']) {
  const current = catalog.files.find(f => f.path === path)
  const prior = previous.files.find(f => f.path === path)
  let data = await readFile(join(outDir, path))
  if (path.endsWith('.bin')) data[4] ^= 1
  else data = Buffer.concat([data, Buffer.from('\n')])
  previous.bytes += data.length - prior.bytes
  prior.bytes = data.length
  prior.sha256 = digest(data)
  // Exercise an older release that didn't record the groomer's input revision.
  delete prior.revision
  priorFiles.set('/' + path, data)
  const revision = current.revision ?? current.sha256.slice(0, 16)
  probes.push([path, current.sha256], [path + '?v=' + revision, current.sha256],
    [path + '?v=' + prior.sha256.slice(0, 16), prior.sha256])
}
const changedTerrain = [...priorFiles.keys()].sort()
// The previous build can still request a hashed page or a lazy script
// after both a release change and upgrading Low to All graphics.
const rock = await readFile(join(outDir, catalog.files.find(f => f.path.startsWith('world/rock-')).path))
rock[4] ^= 1
for (const [path, data] of [
  ['world/rock-' + digest(rock).slice(0, 16) + '.bin', rock],
  ['assets/map-legacy.js', Buffer.from('export const map = "previous"')],
]) {
  priorFiles.set('/' + path, data)
  previous.files.push({ path, bytes: data.length, sha256: digest(data) })
  previous.bytes += data.length
  probes.push([path, digest(data)])
}
previous.version = digest(JSON.stringify(previous.files))
let legacy = true
const replacement = update.files.find(f => '/' + f.path === damaged)
replacement.sha256 = digest(corrupt)
update.version = digest(JSON.stringify(update.files))
let broken = true, offline = false, updating = false, captive = false
const requests = new Map(), leaks = []
const server = await preview({
  logLevel: 'error',
  build: { outDir },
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
        if (captive && catalog.files.some(f => f.high && path === '/' + f.path)) {
          if (path.endsWith('.glb')) {
            res.setHeader('Content-Type', 'application/octet-stream')
            res.setHeader('Cache-Control', 'no-store')
            return res.end('glTF')
          }
          res.statusCode = 503
          return res.end()
        }
        if (legacy && priorFiles.has(path)) {
          res.setHeader('Content-Type', path.endsWith('.json') ? 'application/json' : 'application/octet-stream')
          res.setHeader('Cache-Control', 'no-store')
          return res.end(priorFiles.get(path))
        }
        if (legacy && (path === '/' || path === '/offline.json')) {
          res.setHeader('Content-Type', path === '/' ? 'text/html' : 'application/json')
          res.setHeader('Cache-Control', 'no-store')
          return res.end(path === '/' ? oldPage : JSON.stringify(previous))
        }
        if (updating && path === '/offline.json') {
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Cache-Control', 'no-store')
          return res.end(JSON.stringify(update))
        }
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
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const profile = await mkdtemp(join(tmpdir(), 'fall-line-offline-'))
async function openBrowser() {
  const ctx = await chromium.launchPersistentContext(profile, {
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }),
    args, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  })
  ctx.setDefaultTimeout(120000)
  return ctx
}
let ctx
async function airplaneMode(page) {
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.clearBrowserCache')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  const airplane = { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 }
  await cdp.send('Network.emulateNetworkConditions', airplane)
  // Chromium separates connection state from actual network emulation.
  await cdp.send('Network.overrideNetworkState', airplane).catch(() => {})
  // Headless Shell can reset the online flag on every navigation. Pin just
  // that signal, with real network access still blocked at both ends above.
  await page.addInitScript(() => {
    if (navigator.onLine) Object.defineProperty(navigator, 'onLine', { get: () => false })
  })
}
try {
  ctx = await openBrowser()
  const install = ctx.pages()[0] ?? await ctx.newPage()
  await install.goto(download)
  await install.locator('#downloads[data-state=idle]').waitFor()
  assert.equal(await install.getAttribute('#packFull', 'aria-pressed'), 'true')
  if (low) await install.locator('#packLow').tap()
  if (process.env.OFFLINE_SHOT) await install.screenshot({ path: process.env.OFFLINE_SHOT })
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

  const installed = () => install.evaluate(async () => {
    const record = await caches.match('./offline.json', { cacheName: 'fall-line:state' })
    return record?.headers.get('X-Fall-Line-Version')
  })
  assert.equal(await installed(), installedVersion(previous))
  legacy = false
  requests.clear()
  await install.evaluate(() => new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('No automatic update')), 60000)
    function done(event) {
      if (event.data !== 'fall-line:updated') return
      clearTimeout(timeout)
      navigator.serviceWorker.removeEventListener('message', done)
      resolve()
    }
    navigator.serviceWorker.addEventListener('message', done)
    navigator.serviceWorker.controller.postMessage('fall-line:check')
  }))
  assert.equal(await installed(), installedVersion(catalog))
  await install.locator('#downloads[data-state=ready]').waitFor()
  assert.equal(requests.get('/'), 1)
  assert.deepEqual([...requests.keys()].filter(path => path.startsWith('/world/')).sort(), changedTerrain)
  async function verifyRevisions() {
    const hashes = await install.evaluate(async entries => {
      const output = []
      for (const [url] of entries) {
        const data = await (await fetch(url, { cache: 'no-store' })).arrayBuffer()
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
        output.push([...hash].map(n => n.toString(16).padStart(2, '0')).join(''))
      }
      return output
    }, probes)
    assert.deepEqual(hashes, probes.map(([, hash]) => hash))
  }
  requests.clear()
  await verifyRevisions()
  assert.deepEqual([...requests.keys()].filter(path => path.startsWith('/world/')), [])
  console.log('Auto-update preserved old and current world revisions and reused unchanged terrain.')

  if (low) {
    const extras = catalog.files.filter(f => f.high).map(f => '/' + f.path).sort()
    assert.ok(extras.length > 0)
    const cached = await install.evaluate(async version =>
      (await (await caches.open('fall-line:pack:' + version)).keys()).map(r => new URL(r.url).pathname), await installed())
    assert.deepEqual(extras.filter(path => cached.includes(path)), [])
    // Captive Wi-Fi reports online even when files outside the pack fail.
    // Try Ultra, then verify one automatic Low start without changing the URL
    // or the quality the player had selected before losing connectivity.
    captive = true
    requests.clear()
    const hotspot = await ctx.newPage(), errors = []
    hotspot.on('pageerror', e => errors.push(e.message))
    const url = origin + '/?detail=3&site=31&line=pipe'
    await install.evaluate(() => localStorage.setItem('fall-line.tier', '3'))
    await hotspot.goto(url, { waitUntil: 'commit' })
    await hotspot.locator('#home:visible, #recover:visible').first().waitFor()
    assert.ok(await hotspot.locator('#home').isVisible(), await hotspot.textContent('#progress'))
    assert.ok(await hotspot.evaluate(() => navigator.onLine))
    assert.ok(extras.some(path => requests.has(path)), 'Did not exercise missing High graphics')
    await hotspot.locator('#settings').tap()
    assert.equal(await hotspot.getAttribute('[data-tier="0"]', 'aria-pressed'), 'true')
    assert.equal(await hotspot.evaluate(() => localStorage.getItem('fall-line.tier')), '3')
    assert.equal(hotspot.url(), url)
    assert.deepEqual(errors, [])
    await hotspot.close()
    await install.evaluate(() => localStorage.removeItem('fall-line.tier'))
    captive = false
    console.log('Captive Wi-Fi automatically fell back to the saved Low graphics.')
    offline = true
    await ctx.setOffline(true)
    const game = await ctx.newPage()
    await airplaneMode(game)
    game.on('pageerror', err => console.error(err.message))
    await game.goto(origin + '/?detail=3&site=31&line=pipe')
    assert.equal(await game.evaluate(() => navigator.onLine), false)
    await game.waitForFunction(() => !document.querySelector('#home').hidden || !document.querySelector('#recover').hidden)
    assert.ok(await game.locator('#home').isVisible(), await game.textContent('#progress'))
    await game.locator('#settings').tap()
    assert.equal(await game.getAttribute('[data-tier="0"]', 'aria-pressed'), 'true')
    assert.equal(await game.locator('[data-tier]:disabled').count(), 3)
    console.log('Low graphics locked on offline launch with an Ultra URL.')
    await game.close()
    assert.deepEqual(leaks, [])
    offline = false
    await ctx.setOffline(false)
    await install.reload()
    await install.locator('#downloads[data-state=ready] #packAction').waitFor()
    requests.clear()
    await install.locator('#packAction').tap()
    await install.locator('#downloads[data-state=ready] #packAction').waitFor({ state: 'hidden' })
    await install.locator('#downloads[data-state=ready]').waitFor()
    assert.equal(await installed(), catalog.version)
    await verifyRevisions()
    assert.deepEqual([...requests.keys()].filter(f => !['/offline.json', '/sw.js'].includes(f)).sort(), extras)
    console.log('Low forced offline at Ultra URL and upgraded in place using only %d extra files.', extras.length)
  }

  // Simulate eviction of one cached file and restore just that resource.
  await install.evaluate(async ({ version, path }) => {
    const cache = await caches.open('fall-line:pack:' + version)
    if (!await cache.delete(path)) throw Error('Missing test fixture')
  }, { version: catalog.version, path: damaged })
  await install.reload()
  await install.locator('#downloads[data-state=repair]').waitFor()
  requests.clear()
  await install.locator('#packAction').tap()
  await install.locator('#downloads[data-state=ready]').waitFor()
  assert.deepEqual([...requests.keys()].filter(f => f.startsWith('/world/')), [damaged])
  await verifyRevisions()
  console.log('Detected and repaired a missing terrain file.')

  // Advertise a different release but keep serving the original terrain file.
  // The failed update must leave the previous version playable after a restart.
  updating = true
  await install.reload()
  await install.locator('#downloads[data-state=update]').waitFor()
  requests.clear()
  await install.locator('#packAction').tap()
  await install.locator('#downloads[data-state=error]').waitFor()
  assert.ok(await install.locator('#packPlay').isVisible())
  assert.deepEqual([...requests.keys()].filter(f => f.startsWith('/world/')), [damaged])
  await ctx.close()
  offline = true
  ctx = await openBrowser()
  await ctx.setOffline(true)
  const page = ctx.pages()[0] ?? await ctx.newPage()
  // Meter the signal that actually reaches the device. UI state alone
  // cannot tell us whether a saved copy can decode or silence its audio.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination === this.context.destination) {
        const meter = this.context.createAnalyser()
        connect.call(this, meter)
        const samples = new Float32Array(meter.fftSize)
        window.audioState = () => this.context.state
        window.outputPeak = () => {
          meter.getFloatTimeDomainData(samples)
          return Math.max(...samples) - Math.min(...samples)
        }
      }
      return connect.call(this, destination, ...args)
    }
  })
  await airplaneMode(page)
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
  await page.locator('#downloads[data-state=paused]').waitFor()
  assert.ok(await page.locator('#packPlay').isVisible())
  console.log('Previous version available after failed update and full browser restart.')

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
  const music = page.waitForResponse(r => r.url().endsWith('/audio/first-light.mp3'))
  await page.locator('#mute').tap()
  assert.ok((await music).fromServiceWorker())
  const audible = () => page.waitForFunction(() => window.outputPeak?.() > 0.005)
  const silent = () => page.waitForFunction(() => window.outputPeak?.() < 0.00001)
  await audible()
  await page.locator('#mute').tap()
  await silent()
  await page.waitForFunction(() => window.audioState() === 'suspended')
  await page.locator('#mute').tap()
  await audible()
  console.log('Offline title audio, speaker mute and unmute passed.')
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
  await audible()
  await page.keyboard.press('u')
  await silent()
  await page.keyboard.press('u')
  await audible()
  const controls = await page.locator('.snowActions button').evaluateAll(buttons =>
    buttons.map(b => {
      const { x, width, top, bottom } = b.getBoundingClientRect()
      return { id: b.id, center: x + width / 2, width, top, bottom }
    }))
  assert.deepEqual(controls.map(b => b.id), ['grind', 'stunt', 'jump'])
  const jump = controls[2]
  assert.ok(controls.every(b => Math.abs(b.width - jump.width) < 1),
    'Offline Grind and Grab must be as large as Jump')
  const gap = controls[1].top - controls[0].bottom
  assert.ok(gap >= 20)
  assert.ok(controls.every((b, i) => Math.abs(b.center - controls[0].center) < 1 &&
    Math.abs(b.bottom - b.top - b.width) < 1 &&
    (!i || Math.abs(b.top - controls[i - 1].bottom - gap) < 1)))
  console.log('Cold offline start, Places, Superpipe and moving rider passed.')

  // Open the exact Home Screen start URL without any preset or query string.
  const launch = await page.goto(origin + '/')
  assert.ok(launch.fromServiceWorker())
  for (const pick of ['[data-activity=flight]', '[data-mode=free]', '[data-area=fjord]', '[data-start="0"]'])
    await page.locator('#launch ' + pick).tap()
  await page.locator('#enter').tap()
  await page.locator('#stage:not(.boarding) #hud').waitFor()
  await page.keyboard.down('w')
  await page.waitForFunction(() => Number(document.querySelector('#spd').textContent) > 0)
  await page.keyboard.up('w')
  assert.deepEqual(errors, [])
  assert.deepEqual(leaks, [])
  console.log('Offline Home Screen URL and movement at the summit passed.')
} finally {
  await ctx?.close()
  await server.close()
  await rm(profile, { recursive: true, force: true })
}
