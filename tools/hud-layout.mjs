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
  [705, 319, 44, 0, 21], [765, 346, 44, 0, 21], [359, 615], [390, 725], [405, 700], [406, 708], [409, 720], [410, 730], [429, 725], [500, 725],
  [480, 640], [512, 720], [768, 1024, 0, 24, 20], [1024, 768, 0, 24, 20],
]
const server = await createServer({
  server: { host: '127.0.0.1', port: 5289, strictPort: true, hmr: false }, logLevel: 'error',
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
        // Use the live bike HUD with a camera for projection but no renderer.
        camera = new T.PerspectiveCamera()
        ice = { shade: () => 0 }
        corner = { trails: levels('bike').map(l => l.start.bike), draw() {}, reset() {} }
        window.bikeHud = (gate, firstPerson) => {
          head = firstPerson
          const bike = {
            route: gate ? 0 : 2, canAuto: true, auto: firstPerson, started: !gate,
            startY: 2145, y: 0, progress: gate ? 0 : .8, score: gate ? 0 : 100000,
            time: gate ? 0 : 647.4, air: !gate && !firstPerson ? .8 : 0,
            trick: !gate && !firstPerson ? 'No-hander' : '',
            landTime: firstPerson ? .5 : Infinity, lastTrick: 'Superman + Tailwhip',
            landing: 'Clean', trickPoints: 735, queued: 'Barspin'
          }
          const start = levels('bike')[bike.route].start
          run = { mode: 'bike', onFoot: false, bike, start, x: start.x, y: bike.y, z: start.z, speed: gate ? 0 : 30 }
          hud(0)
        }
      `
    },
  }],
})

function check({ side, top, bottom }) {
  const $ = id => document.getElementById(id)
  const errors = new Set()
  const stage = $('stage')
  stage.classList.toggle('compact', innerWidth < 530)
  // Exercise the actual startup markup and responsive tips while the
  // mountain is omitted from this fixture.
  $('loading').hidden = false
  const tips = $('loadTips')
  if (!tips.offsetWidth || !tips.innerText.includes('Circle the stick') || tips.innerText.includes('Space'))
    errors.add('Missing or incorrect touch tips')
  if (tips.scrollWidth > tips.clientWidth || $('loading').scrollWidth > innerWidth)
    errors.add('Loading tips overflow')
  $('loading').hidden = true
  const tools = [...document.querySelectorAll('.tools button')].filter(b => b.offsetWidth).map(b => b.id)
  for (const b of ['mute', 'cam', 'chart']) if (tools.includes(b)) errors.add('Unexpected HUD button ' + b)
  for (const b of ['restart', 'lookBack', 'menu']) if (!tools.includes(b)) errors.add('Missing HUD button ' + b)
  const reset = $('restart').getBoundingClientRect(), pause = $('menu').getBoundingClientRect()
  if (pause.left < reset.right || pause.left - reset.right > 18 || Math.abs(pause.top - reset.top) > 1)
    errors.add('Reset should be next to Pause')
  $('corner').hidden = false
  $('spd').textContent = '200'
  $('alt').textContent = '2,145'
  $('runName').textContent = 'Terrain Park'
  $('tally').firstElementChild.textContent = '1:47.4'
  $('tally').lastElementChild.textContent = 'Ring 4 / 9'
  $('swap').lastElementChild.textContent = 'Snowboard'
  const cx = r => r.left + r.width / 2
  const cy = r => r.top + r.height / 2
  const modes = ['flying', 'left tilt setting', 'boarding', 'ski stop', 'on foot', 'Walk', 'Strap in',
    'bike gate', 'bike trick', 'bike landing']
  for (const mode of modes) {
    const bike = mode.startsWith('bike'), gate = mode === 'bike gate', firstPerson = mode === 'bike landing'
    const fail = msg => errors.add(mode + ' · ' + msg)
    const left = mode === 'left tilt setting', stopped = mode === 'ski stop' || mode === 'Walk'
    const snow = stopped || mode === 'boarding', riding = snow || bike
    const walk = mode === 'on foot' || mode === 'Strap in', flight = !riding && !walk
    $('swap').hidden = $('ride').hidden = !stopped && !walk
    const bindings = mode === 'Strap in' || mode === 'Walk'
    stage.classList.remove('cycling')
    $('status').classList.remove('carving')
    $('hint').classList.remove('clear')
    $('grind').lastChild.textContent = 'Grind'
    $('ride').classList.toggle('bindings', bindings)
    $('ride').textContent = bindings ? mode : 'Ride the lift'
    $('thread').hidden = !flight
    $('thread').firstElementChild.textContent = '+5 s'
    $('thread').lastElementChild.textContent = 'ring missed · 7 to go'
    $('hint').classList.toggle('above', walk || stopped)
    $('dive').hidden = !walk
    $('stunt').hidden = document.querySelector('.glide').hidden = walk
    stage.classList.toggle('onFoot', walk)
    stage.classList.toggle('flying', flight)
    stage.classList.toggle('boarding', snow)
    stage.classList.toggle('tiltOnLeft', left)
    $('tally').hidden = snow || mode === 'Strap in'
    $('tiltPad').hidden = !flight
    $('pace').hidden = $('runName').hidden = $('grind').hidden = !snow
    $('status').textContent = walk ? 'Storegg' : snow ? 'Snowboarding' : 'Wingsuit'
    $('heightUnit').textContent = walk ? 'm above sea' : snow ? 'm down' : 'm to ground'
    $('ratio').textContent = snow ? '100,000' : '+12.8'
    $('ratioUnit').textContent = snow ? 'points' : 'm/s up'
    $('jump').lastElementChild.textContent = flight ? 'Deploy' : 'Jump'
    $('stunt').lastElementChild.textContent = snow ? 'Grab' : 'Stunt'
    $('hint').textContent = snow ? 'Melon' : 'Tap Deploy to open your parachute'
    if (bike) {
      window.bikeHud(gate, firstPerson)
      if (!stage.classList.contains('cycling') || !stage.classList.contains('boarding')) fail('Missing bike layout')
      if ($('ride').hidden !== !gate || (gate && ($('ride').textContent !== 'Walk' || !$('ride').classList.contains('bindings'))))
        fail('Unexpected Walk button')
      if ($('swap').hidden !== !(gate || firstPerson) || (!$('swap').hidden && $('swap').innerText !== (gate ? 'Auto' : 'Manual')))
        fail('Unexpected auto ride switch')
      if ($('grind').innerText !== 'Brake' || $('stunt').innerText !== 'Tricks' || $('jump').innerText !== (mode === 'bike trick' ? 'Absorb' : 'Jump'))
        fail('Incorrect bike actions')
      if (gate && !/pedal.*auto/i.test($('hint').textContent)) fail('Missing pedal and auto ride prompt')
      if (firstPerson && !$('hint').textContent.includes('Superman + Tailwhip')) fail('Missing trick feedback')
      if ($('runName').textContent !== (gate ? 'Ridge Runner' : 'Black Timber') ||
          $('status').textContent !== (gate ? '0:00.0' : firstPerson ? '10:47.4' : 'No-hander') ||
          $('ratio').textContent !== (gate ? '0' : '100,000')) fail('Incorrect bike readout')
    }
    const actions = walk ? ['dive', 'jump'] : riding ? ['grind', 'stunt', 'jump'] : ['jump', 'tiltPad', 'stunt']
    const ids = [...tools, ...actions, 'corner', 'stick', 'hint', 'stats']
    if (!$('tally').hidden) ids.push('tally')
    if (riding) {
      ids.push('runName', 'status', 'pace')
      for (const label of bike ? [$('status').textContent] : ['Mute', 'Snowboarding']) {
        $('status').textContent = label
        for (const id of bike ? ['runName', 'status', 'ratio', 'hint'] : ['runName', 'status']) {
          if ($(id).scrollWidth > $(id).clientWidth + 1) errors.add('Clipped ' + id + ' during ' + label)
        }
      }
    }
    if (walk) $('hint').textContent = 'Hold the eye to look back'
    const contextual = ['ride', 'swap'].filter(id => !$(id).hidden)
    ids.push(...contextual)
    if (flight) ids.push('thread')
    for (const map of ['small', 'hidden', 'full']) {
      if ($('corner').dataset.hud !== map) fail('Map did not cycle to ' + map)
      const boxes = Object.fromEntries(ids.map(id => [id, $(id).getBoundingClientRect()]))
      if ($('roll') || $('stick').textContent.trim()) fail('Obsolete touch controls')
      if (riding || walk) for (const id of actions) {
        if (boxes[id].width !== boxes.jump.width || boxes[id].height !== boxes.jump.height)
          fail(id + ' must be as large as Jump')
      }
      if (boxes.jump.width !== boxes.jump.height) fail('Jump or Deploy is not round')
      for (const id of [...actions, ...contextual, 'stick', 'cornerMode', ...(map === 'hidden' ? [] : ['cornerOpen'])]) {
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
            fail(id + ' overlaps ' + other + ' (' + map + ' map)')
        }
      }
      if ((bindings || gate) && (Math.abs(cx(boxes.ride) - cx(boxes.jump)) > 1 || boxes.ride.top < boxes.jump.bottom + 15))
        fail('Binding switch must sit directly below Jump')
      if (flight) {
        const pad = $('tiltPad'), box = boxes.tiltPad, glass = pad.firstElementChild.getBoundingClientRect()
        for (const edge of ['top', 'right', 'bottom', 'left']) {
          if (Math.abs(glass[edge] - box[edge]) > 1) fail('Glass and tilt target differ at ' + edge)
        }
        for (const x of [box.left + 2, box.right - 2]) for (const y of [box.top + 2, box.bottom - 2]) {
          if (!pad.contains(document.elementFromPoint(x, y))) fail('Tilt corner cannot start a drag')
        }
      }
      if (flight && !left && innerWidth === 430 && innerHeight === 725) {
        const pad = boxes.tiltPad
        if (Math.abs(pad.width - 89) > 1 || Math.abs(pad.height - 146) > 1 ||
            Math.abs(cx(pad) - 359) > 1 || Math.abs(cy(pad) - 456) > 1)
          fail('Tilt target must fill the marked rectangle')
        const targets = [288, 456, 593]
        actions.forEach((id, i) => {
          if (Math.abs(cy(boxes[id]) - targets[i]) > 3) fail(id + ' outside its marked position')
        })
      }
      const gaps = []
      const reach = $('stick').querySelector('i').offsetWidth / 2
      for (const [i, id] of actions.entries()) {
        const a = boxes[id]
        if (a.bottom > boxes.stick.top - reach && a.left < boxes.stick.right + reach)
          fail(id + ' touches the extended stick')
        if (left && id.startsWith('tilt') ? a.right > innerWidth / 2 : a.left < innerWidth / 2)
          fail(id + ' on wrong side')
        if (i && !(left && (id === 'tiltPad' || id === 'stunt'))) {
          const prev = boxes[actions[i - 1]]
          if (Math.abs(cx(a) - cx(prev)) > 1) fail(id + ' off center')
          gaps.push(a.top - prev.bottom)
          if (a.top - prev.bottom < (innerHeight > 520 ? 20 : 16)) fail(id + ' too close to ' + actions[i - 1])
        }
      }
      if (riding && Math.max(...gaps) - Math.min(...gaps) > 1) fail('Uneven spacing')
      $('cornerMode').click()
    }
  }
  return [...errors].map(e => innerWidth + '×' + innerHeight + ' · ' + e)
}

// Home and play load different toolbar rules. Check the final paint, including
// the map toggle's small face inside its larger target and the moving handle.
function checkGlass() {
  const stage = document.getElementById('stage')
  const pad = getComputedStyle(document.querySelector('#tiltPad span'))
  const errors = []
  const contrast = matchMedia('(prefers-contrast: more)').matches
  if (contrast !== (pad.backdropFilter === 'none')) errors.push('Glass filter did not follow contrast preference')
  const controls = document.querySelectorAll('.tools button, .touch button, button.glass, #cornerMode, #stick, #stick i')
  for (const screen of ['home', 'play']) {
    stage.dataset.screen = screen
    for (const el of controls) {
      const style = getComputedStyle(el, el.id === 'cornerMode' ? '::before' : null)
      if (style.backgroundColor !== pad.backgroundColor || style.backgroundImage !== pad.backgroundImage)
        errors.push(screen + ' · different glass on ' + (el.id || 'stick handle'))
      // The handle moves over the filtered base. Never blur the terrain twice.
      if (style.backdropFilter !== (el.matches('#stick i') ? 'none' : pad.backdropFilter))
        errors.push(screen + ' · unexpected backdrop on ' + (el.id || 'stick handle'))
    }
  }
  return errors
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
  errors.push(...await page.evaluate(checkGlass))
  await page.emulateMedia({ contrast: 'more', reducedMotion: 'reduce' })
  errors.push(...await page.evaluate(checkGlass))
  await page.emulateMedia({ contrast: 'no-preference', reducedMotion: 'no-preference' })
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
  console.log('HUD geometry passed across ' + screens.length + ' touch screens, 10 action layouts and 3 map sizes.')
} finally {
  await browser?.close()
  await server.close()
}
