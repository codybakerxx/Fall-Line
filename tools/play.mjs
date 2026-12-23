// Plays the real game in a headless browser and saves pictures of it.
// Works without a graphics card: flights are simulated without drawing, and
// only the requested pictures are rendered. See docs/playtest.md.
import assert from 'node:assert/strict'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'

const sizes = {
  desktop: { viewport: { width: 960, height: 540 } },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  landscape: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true },
}
const sites = ['Storegg', 'Ridge hut', 'Lift station', 'Fjord village']
const tiers = ['low', 'medium', 'high', 'ultra']

async function crashed(g) {
  let s = await g.run(30, (s) => s.impact !== null)
  assert.notEqual(s.impact, null, 'Never hit anything')
  await g.release('KeyW')
  await g.run(2, (s) => s.impact > 0.12)
  await g.shot('impact')
  await g.run(12, (s) => s.impact > 0.9)
  await g.shot('after impact')
  s = await g.run(30)
  assert.equal(s.screen, 'result', 'The crash never settled')
  await g.shot('result')
}

// Each scene starts from a fresh launch, so any of them can run alone.
const scenes = {
  async menus(g) {
    await g.shot('title')
    await g.click('#choose')
    await g.shot('launch sites')
    await g.click('#back')
    await g.click('#settings')
    await g.shot('graphics')
    await g.click('#back')
    assert.equal((await g.state()).screen, 'home')
  },
  async walk(g) {
    await g.launchpad()
    await g.shot('start')
    await g.hold('KeyW')
    const s = await g.run(8, (s) => s.ready)
    assert.ok(s.ready, 'Never reached the edge')
    await g.release('KeyW')
    await g.run(0.6)
    await g.shot('edge')
    await g.pause()
    await g.shot('paused')
  },
  async glide(g) {
    await g.takeoff()
    await g.run(0.55)
    await g.shot('leap')
    let s = await g.run(9.5)
    assert.equal(s.phase, 'air')
    assert.ok(s.kmh > 100, 'Too slow for a glide: ' + s.kmh)
    await g.shot('gliding')
    await g.press('KeyC')
    await g.shot('helmet view')
  },
  async stunts(g) {
    await g.takeoff()
    await g.run(12)
    await g.hold('KeyW')
    let s = await g.run(3)
    assert.ok(s.tuck > 0.68, 'The dive never tucked')
    await g.shot('tucked dive')
    await g.release('KeyW')
    await g.hold('KeyS')
    s = await g.run(4, (s) => s.climb > 3)
    assert.ok(s.climb > 3, 'Pulling up did not climb')
    await g.shot('climbing')
    await g.release('KeyS')
    await g.run(3)
    await g.hold('ShiftLeft', 'KeyA')
    s = await g.run(0.4)
    assert.equal(s.stunt, 'roll')
    await g.shot('barrel roll')
  },
  async landing(g) {
    await g.takeoff()
    await g.untilLow()
    await g.action()
    let s = await g.run(3)
    assert.equal(s.canopy, 1, 'The canopy did not open')
    await g.shot('canopy')
    s = await g.run(120, (s) => s.phase === 'air' && s.clearance < 6)
    await g.shot('touching down')
    s = await g.run(30)
    assert.equal(s.phase, 'landed', s.reason)
    await g.shot('landed')
  },
  // Glide on without ever opening the canopy, then watch it back.
  async crash(g) {
    await g.takeoff()
    await g.untilLow()
    await g.run(60, (s) => s.clearance < 12)
    await g.shot('before impact')
    await crashed(g)
    await g.press('KeyV')
    const s = await g.state()
    assert.equal(s.screen, 'replay')
    assert.ok(s.recorded > 8, 'The replay is too short')
    // The replay opens 1.35 s before contact. Pause, then step past it.
    await g.press('Space')
    for (let i = 0; i < 60; i++) await g.press('ArrowRight')
    await g.shot('replay')
  },
  // From Eagle Rock a full dive ends in the fjord.
  async dive(g) {
    await g.takeoff()
    await g.run(8)
    await g.hold('KeyW')
    await g.run(60, (s) => s.clearance < 45)
    await g.shot('before impact')
    await crashed(g)
  },
  // Everything above steps the clock by hand. Let the normal loop run too.
  async live(g) {
    await g.launchpad()
    const before = (await g.state()).clock
    await g.live(4)
    const after = (await g.state()).clock
    assert.ok(after > before + 0.1, 'The normal game loop is not running')
  },
}

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    size: { type: 'string', default: 'desktop' },
    detail: { type: 'string', default: 'low' },
    site: { type: 'string', default: '0' },
    out: { type: 'string', default: 'shots' },
    script: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
})
if (opt.help) {
  console.log(
    [
      'npm run play                          every scene',
      'npm run play -- glide crash           only these scenes',
      '  --size ' + Object.keys(sizes).join('|'),
      '  --detail ' + tiers.join('|'),
      '  --site 0|1|2                        ' + sites.join(', '),
      '  --out shots                         folder for the pictures, emptied first',
      '  --script my-scene.mjs               play a file that exports default async (g) => {}',
      '',
      'Scenes: ' + Object.keys(scenes).join(', '),
    ].join('\n'),
  )
  process.exit()
}
const site = Number(opt.site),
  detail = tiers.indexOf(opt.detail)
assert.ok(sizes[opt.size], 'Unknown size: ' + opt.size)
assert.ok(detail >= 0, 'Unknown detail: ' + opt.detail)
assert.ok(sites[site], 'Unknown site: ' + opt.site)
for (const name of positionals) assert.ok(scenes[name], 'Unknown scene: ' + name)
const queue = positionals.length
  ? positionals.map((name) => [name, scenes[name]])
  : opt.script
    ? []
    : Object.entries(scenes)
if (opt.script)
  queue.push(['script', (await import(pathToFileURL(resolve(opt.script)).href)).default])

// Only clear pictures from an earlier run, never a folder of something else.
const out = resolve(opt.out)
await mkdir(out, { recursive: true })
try {
  const old = JSON.parse(await readFile(resolve(out, 'shots.json'), 'utf8'))
  for (const { file } of old)
    if (/^[\w-]+\.png$/.test(file)) await rm(resolve(out, file), { force: true })
} catch {}

const outDir = 'node_modules/.cache/fall-line-harness'
await build({
  mode: 'harness',
  base: './',
  logLevel: 'error',
  build: { outDir, emptyOutDir: true, chunkSizeWarningLimit: 4000 },
})
const server = await preview({
  build: { outDir },
  logLevel: 'error',
  preview: { host: '127.0.0.1', port: 4391 },
})
const url = server.resolvedUrls.local[0] + '?detail=' + detail + '&site=' + site

async function browser() {
  const args = [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ]
  let problem
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, args })
    } catch (e) {
      problem ??= e
    }
  }
  throw Error('No browser found. Run: npx playwright-core install chromium\n' + problem.message)
}

function player(page, scene, shots) {
  const touch = !!sizes[opt.size].hasTouch
  const call = (name, ...args) =>
    page.evaluate(([name, args]) => window.fallLineTest[name](...args), [name, args])
  async function save(label, state) {
    const file =
      String(shots.length + 1).padStart(2, '0') +
      '-' +
      (scene + ' ' + label).toLowerCase().replace(/[^a-z0-9]+/g, '-') +
      '.png'
    // Button transitions run on the real clock. Skip to their end state.
    await page.screenshot({ path: resolve(out, file), animations: 'disabled', timeout: 240000 })
    shots.push({ file, scene, label, state })
    console.log('  ' + file)
    return state
  }
  const g = {
    page,
    state: () => call('state'),
    // Runs game time without drawing. `until` runs in the page, so it can
    // only use the state it is given.
    run: (seconds, until) =>
      page.evaluate(
        ([seconds, until]) =>
          window.fallLineTest.advance(seconds, until && (0, eval)('(' + until + ')')),
        [seconds, until?.toString()],
      ),
    async hold(...keys) {
      for (const k of keys) await page.keyboard.down(k)
    },
    async release(...keys) {
      for (const k of keys) await page.keyboard.up(k)
    },
    press: (key) => page.keyboard.press(key),
    click: (selector) => (touch ? page.tap(selector) : page.click(selector)),
    // Refresh the labels and buttons before touching one of them.
    async action() {
      if (!touch) return g.press('Space')
      await call('draw')
      await page.tap('#jump')
    },
    // Look from anywhere: [x, y, z], [x, y, z], field of view.
    view: (...args) => call('view', ...args),
    async still(label) {
      await page.evaluate(() => new Promise(requestAnimationFrame))
      return save(label, await g.state())
    },
    pause: () => g.click('#menu'),
    async launchpad() {
      if ((await g.state()).screen === 'home') await g.click('#enter')
      assert.equal((await g.state()).screen, 'play')
    },
    async takeoff() {
      await g.launchpad()
      await g.hold('KeyW')
      const s = await g.run(8, (s) => s.ready)
      assert.ok(s.ready, 'Never reached the edge')
      await g.action()
      await g.release('KeyW')
      assert.equal((await g.state()).phase, 'air')
    },
    async untilLow() {
      await g.run(6)
      const s = await g.run(180, (s) => s.clearance < 145)
      assert.equal(s.phase, 'air', s.reason)
      return s
    },
    async live(seconds) {
      await call('hold', false)
      await page.waitForTimeout(seconds * 1000)
      await call('hold', true)
    },
    async shot(label) {
      // Two passes let shadows and streamed detail settle at the new position.
      await call('draw')
      await page.evaluate(() => new Promise(requestAnimationFrame))
      await call('draw')
      return save(label, await g.state())
    },
  }
  return g
}

async function sheet(b, shots) {
  const { width, height } = sizes[opt.size].viewport
  const cell = width > height ? 480 : 260
  const across = Math.min(shots.length, width > height ? 3 : 5)
  const tiles = await Promise.all(
    shots.map(async ({ file, scene, label }) => {
      const data = (await readFile(resolve(out, file))).toString('base64')
      return `<figure><img src="data:image/png;base64,${data}"><figcaption>${scene} · ${label}</figcaption></figure>`
    }),
  )
  const page = await b.newPage({ viewport: { width: across * (cell + 12) + 12, height: 400 } })
  await page.setContent(
    `<style>body{margin:12px;background:#122536;color:#fff;font:15px sans-serif;display:grid;gap:12px;
    grid-template-columns:repeat(${across},${cell}px)}figure{margin:0}img{width:100%;display:block}
    figcaption{padding:6px 2px}</style>${tiles.join('')}`,
  )
  await page.screenshot({ path: resolve(out, 'sheet.png'), fullPage: true })
}

const shots = [],
  failures = []
let b
try {
  b = await browser()
  console.log([sites[site], opt.detail, opt.size].join(' · '))
  for (const [name, play] of queue) {
    const began = performance.now()
    const context = await b.newContext(sizes[opt.size])
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    })
    const g = player(page, name, shots)
    try {
      await page.goto(url)
      await page.waitForFunction(
        () => window.fallLineTest || !document.getElementById('recover').hidden,
        null,
        { timeout: 180000 },
      )
      if (!(await page.evaluate(() => !!window.fallLineTest)))
        throw Error(await page.textContent('#progress'))
      await play(g)
    } catch (e) {
      errors.push(e.message)
      await g.shot('failed').catch(() => {})
    }
    await context.close()
    const took = ((performance.now() - began) / 1000).toFixed(0) + ' s'
    if (errors.length) failures.push(name)
    console.log((errors.length ? 'FAIL ' : 'ok   ') + name + ' (' + took + ')')
    for (const e of new Set(errors)) console.log('     ' + e)
  }
  await writeFile(resolve(out, 'shots.json'), JSON.stringify(shots, null, 2) + '\n')
  if (shots.length) await sheet(b, shots)
} finally {
  await b?.close()
  await server.close()
}
console.log(shots.length + ' pictures in ' + out)
if (failures.length) {
  console.error('Failed: ' + failures.join(', '))
  process.exitCode = 1
}
