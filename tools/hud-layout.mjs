// node tools/hud-layout.mjs
// Exercise the actual HUD and fonts without creating a WebGL context.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

// Width, height, horizontal safe inset, top, bottom. Include Safari with its bars open.
const screens = [
  [360, 640], [375, 667], [375, 812, 0, 44, 34], [412, 730], [393, 852, 0, 59, 34], [430, 770],
  [480, 520], [667, 320], [568, 288], [700, 390], [732, 390, 47, 0, 21], [740, 360], [500, 700],
  [530, 630], [540, 720], [540, 560], [760, 420], [640, 400, 44, 0, 21], [812, 305, 44, 0, 21],
  [744, 1133], [810, 1080], [1366, 1024], [320, 510], [344, 572], [360, 511], [420, 600, 0, 0, 34],
  [320, 460], [320, 480], [375, 520], [375, 521], [375, 700], [375, 701], [390, 700], [390, 701], [844, 260, 47, 0, 21],
  [320, 568], [375, 554], [375, 620], [390, 658], [430, 725], [430, 725, 0, 0, 34], [390, 664, 0, 47, 34], [390, 844, 0, 47, 34], [430, 932, 0, 59, 34],
  [568, 260], [667, 280, 0, 0, 21], [568, 320], [568, 320, 0, 0, 20], [667, 375], [812, 375, 44, 0, 21], [844, 390, 47, 0, 21], [932, 430, 59, 0, 21],
  [480, 640], [512, 720], [768, 1024, 0, 24, 20], [1024, 768, 0, 24, 20],
]
const server = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error',
  plugins: [{
    name: 'hud-only', enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/main.js')) return
      // Keep the game's normal screen switch and toolbar visibility.
      const boot = code.indexOf('\nstart().catch(')
      assert.ok(boot > 0, 'Find the game startup before running the HUD fixture')
      return code.slice(0, boot) + `
        run = { mode: 'air' }
        controls()
        screen('play')
      `
    },
  }],
})

function check({ side, top, bottom }) {
  const $ = id => document.getElementById(id)
  const errors = new Set()
  const stage = $('stage')
  stage.classList.toggle('compact', innerWidth < 530)
  const tools = [...document.querySelectorAll('.tools button')].filter(b => b.offsetWidth).map(b => b.id)
  for (const b of ['mute', 'cam', 'chart']) if (tools.includes(b)) errors.add('Unexpected HUD button ' + b)
  for (const b of ['restart', 'lookBack', 'menu']) if (!tools.includes(b)) errors.add('Missing HUD button ' + b)
  $('corner').hidden = false
  $('spd').textContent = '200'
  $('alt').textContent = '2,145'
  $('runName').textContent = 'Terrain park'
  $('tally').firstElementChild.textContent = '1:47.4'
  $('tally').lastElementChild.textContent = 'Ring 4 / 9'
  $('swap').lastElementChild.textContent = 'Snowboard'
  const cx = r => r.left + r.width / 2
  const cy = r => r.top + r.height / 2
  for (const mode of ['flying', 'left tilt setting', 'boarding', 'ski stop', 'on foot', 'Walk', 'Strap in']) {
    const left = mode === 'left tilt setting', stopped = mode === 'ski stop' || mode === 'Walk', snow = stopped || mode === 'boarding'
    const walk = mode === 'on foot' || mode === 'Strap in', flight = !snow && !walk
    $('swap').hidden = $('ride').hidden = !stopped && !walk
    const bindings = mode === 'Strap in' || mode === 'Walk'
    $('ride').classList.toggle('bindings', bindings)
    $('ride').textContent = bindings ? mode : 'Ride the lift'
    $('thread').hidden = !flight
    $('thread').firstElementChild.textContent = '+5 s'
    $('thread').lastElementChild.textContent = 'ring missed · 7 to go'
    $('hint').classList.toggle('above', walk || stopped)
    $('roll').hidden = $('dive').hidden = !walk
    $('stunt').hidden = document.querySelector('.glide').hidden = walk
    stage.classList.toggle('onFoot', walk)
    stage.classList.toggle('flying', flight)
    stage.classList.toggle('boarding', snow)
    stage.classList.toggle('tiltOnLeft', left)
    $('tally').hidden = snow || mode === 'Strap in'
    $('tiltLeft').hidden = $('tiltRight').hidden = !flight
    $('pace').hidden = $('runName').hidden = $('grind').hidden = !snow
    $('status').textContent = walk ? 'Storegg' : snow ? 'Snowboarding' : 'Wingsuit'
    $('heightUnit').textContent = walk ? 'm above sea' : snow ? 'm down' : 'm to ground'
    $('ratio').textContent = snow ? '100,000' : '+12.8'
    $('ratioUnit').textContent = snow ? 'points' : 'm/s up'
    $('jump').lastElementChild.textContent = flight ? 'Deploy' : 'Jump'
    $('stunt').lastElementChild.textContent = snow ? 'Grab' : 'Stunt'
    $('hint').textContent = stopped ? 'Tap the picture to push off' : snow ? 'Hold Jump for height · Release to pop' : '← → Roll · ↑ ↙ ↘ Flips · ↗ Tornado · ↓ Upside down'
    const actions = walk ? ['dive', 'roll', 'jump'] : snow ? ['grind', 'stunt', 'jump'] : ['tiltRight', 'tiltLeft', 'stunt', 'jump']
    const ids = [...tools, ...actions, 'corner', 'stick', 'hint', 'stats']
    if (!$('tally').hidden) ids.push('tally')
    if (snow) ids.push('runName', 'pace')
    if (walk) $('hint').textContent = 'To go up, tap Ride the lift'
    if (stopped || walk) ids.push('swap', 'ride')
    if (flight) ids.push('thread')
    const fail = msg => errors.add(mode + ' · ' + msg)
    for (const map of ['small', 'hidden', 'full']) {
      if ($('corner').dataset.hud !== map) fail('Map did not cycle to ' + map)
      const boxes = Object.fromEntries(ids.map(id => [id, $(id).getBoundingClientRect()]))
      if (boxes.jump.width !== boxes.jump.height) fail('Jump or Deploy is not round')
      for (const id of [...actions, ...(bindings ? ['ride'] : []), 'stick', 'cornerMode', ...(map === 'hidden' ? [] : ['cornerOpen'])]) {
        const a = $(id).getBoundingClientRect()
        if (Math.min(a.width, a.height) < 44) fail(id + ' too small')
        if (!$(id).contains(document.elementFromPoint(cx(a), a.top + a.height / 2))) fail(id + ' blocked')
      }
      for (const [i, id] of ids.entries()) {
        const a = boxes[id]
        if (!a.width || a.left < side || a.top < top || a.right > innerWidth - side || a.bottom > innerHeight - bottom)
          fail(id + ' missing or outside safe area')
        for (const other of ids.slice(i + 1)) {
          const b = boxes[other]
          if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
            fail(id + ' overlaps ' + other)
        }
      }
      if (bindings && (Math.abs(cx(boxes.ride) - cx(boxes.jump)) > 1 || boxes.ride.top < boxes.jump.bottom + 15))
        fail('Binding switch must sit directly below Jump')
      const gaps = []
      const reach = $('stick').querySelector('i').offsetWidth / 2
      for (const [i, id] of actions.entries()) {
        const a = boxes[id]
        if (a.bottom > boxes.stick.top - reach && a.left < boxes.stick.right + reach)
          fail(id + ' touches the extended stick')
        if (left && id.startsWith('tilt') ? a.right > innerWidth / 2 : a.left < innerWidth / 2)
          fail(id + ' on wrong side')
        if (i && !(left && id === 'stunt')) {
          const prev = boxes[actions[i - 1]]
          if (Math.abs(cx(a) - cx(prev)) > 1) fail(id + ' off center')
          gaps.push(snow && (innerHeight > 520 || innerWidth < 480) ? cy(a) - cy(prev) : a.top - prev.bottom)
          if (a.top - prev.bottom < (innerHeight > 520 ? 20 : 16)) fail(id + ' too close to ' + actions[i - 1])
        }
      }
      if (!left && Math.max(...gaps) - Math.min(...gaps) > 1) fail('Uneven spacing')
      $('cornerMode').click()
    }
  }
  return [...errors].map(e => innerWidth + '×' + innerHeight + ' · ' + e)
}

let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROME })
  const page = await browser.newPage({ hasTouch: true, isMobile: true })
  const cdp = await page.context().newCDPSession(page)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('#stage[data-screen=play]')
  const storedMap = () => page.evaluate(() => localStorage.getItem('fall-line.corner'))
  const reloadMap = async expected => {
    await page.reload()
    await page.waitForSelector('#stage[data-screen=play]')
    assert.equal(await page.getAttribute('#corner', 'data-hud'), expected)
  }
  assert.equal(await storedMap(), null)
  assert.equal(await page.getAttribute('#corner', 'data-hud'), 'small')
  await page.evaluate(() => localStorage.setItem('fall-line.corner', '1'))
  await reloadMap('small')
  for (const size of ['hidden', 'full', 'small']) {
    await page.evaluate(() => document.getElementById('cornerMode').click())
    assert.equal(await storedMap(), size)
    await reloadMap(size)
  }
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height, side = 0, top = 0, bottom = 0] of screens) {
    await page.setViewportSize({ width, height })
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: side, right: side, top, bottom } })
    errors.push(...await page.evaluate(check, { side, top, bottom }))
  }
  assert.ok(!errors.length, errors.join('\n'))
  console.log('HUD geometry passed across ' + screens.length + ' touch screens, 7 action layouts and 3 map sizes.')
} finally {
  await browser?.close()
  await server.close()
}
