// node tools/panel-layout.mjs
// Render a fixed Ridge line finish and an in-progress park run with the game's own menus.
// tools/trial-ui.mjs covers the same route in WebGL, including the landing.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const screens = [
  // Width, height, horizontal safe inset, top, bottom.
  [430, 725], [390, 658], [320, 568], [375, 554], [390, 844, 0, 47, 34],
  [568, 320], [568, 320, 0, 0, 20], [667, 375], [844, 320, 47, 0, 21], [844, 390, 47, 0, 21],
  [768, 1024, 0, 24, 20], [1024, 768, 0, 24, 20],
]

const server = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false }, logLevel: 'error',
  plugins: [{
    name: 'panels-only', enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/main.js')) return
      const boot = code.indexOf('\nstart().catch(')
      assert.ok(boot > 0, 'Find the game startup before running the panel fixture')
      return code.slice(0, boot) + `
        controls()
        window.showPanel = panel => {
          stage.classList.toggle('compact', innerWidth < 530)
          tape.duration = 107.4
          course = null
          run = { mode: 'board', start: starts.find(inPark), gear: 'board', ride: { safe: false } }
          screen('play')
          if (panel === 'pause') {
            kit = { reset() {} }
            run.b = { gear: run.gear, circle: new StickCircle() }
            run.speed = 16
            window.pausedRider = () => [run.gear, run.b.gear, activityOf(run), preference('gear', ''), run.speed]
            return pause()
          }
          const names = ['Great arch', 'Needle’s eye', 'Needle’s eye', 'Arch', 'Twin arch', 'Arch', 'Under the horn', 'The Gate']
          course = new Course(courses[0], names.map(name => ({ name })), true)
          course.marks = [17.6, 22.5, 33.6, 38.9, 52.3, 66, 70.1, 77.1].map(time => ({ hit: true, time }))
          course.time = tape.duration
          course.i = course.marks.length
          Object.assign(run, {
            mode: 'landed', start: starts[0], landing: { points: 100, miss: 0, x: 0, z: 0, ring: 0 },
            yaw: 0, f: { time: course.time }, distance: 5094, max: 289, bestClimb: 55, threaded: [],
          })
          result()
        }
      `
    },
  }],
})

async function layout({ panel, side, top, bottom }) {
  window.showPanel(panel)
  await document.fonts.ready
  const $ = selector => document.querySelector(selector)
  const issues = []
  const check = (condition, issue) => { if (!condition) issues.push(innerWidth + '×' + innerHeight + ' ' + panel + ' · ' + issue) }
  const visible = b => {
    const r = b.getBoundingClientRect()
    const x = r.x + r.width / 2
    return r.left >= side && r.right <= innerWidth - side && r.top >= top && r.bottom <= innerHeight - bottom &&
      [r.top + 2, r.y + r.height / 2, r.bottom - 2].every(y => b.contains(document.elementFromPoint(x, y)))
  }
  const actions = [...document.querySelectorAll('#buttons button')]
  const primary = $('#buttons .hot')
  check(visible(primary), 'primary action is hidden on open')
  check(actions.some(b => b.textContent.includes('Main menu')), 'missing Main menu')
  const more = $('#moreStats'), details = $('#details')
  if (panel === 'result') {
    check($('.dialog').clientHeight >= Math.min(innerHeight * .9, 550), 'results sheet too short')
    check($('.splits').children.length === 9, 'missing ring or landing split')
    const scrollable = details.scrollHeight > details.clientHeight + 2
    check(!more.hidden === scrollable, 'incorrect scroll cue')
    if (scrollable) {
      const y = primary.getBoundingClientRect().top
      check(visible(more), 'scroll cue hidden')
      more.click()
      check(details.scrollTop > 0, 'More did not move the stats')
      details.scrollTop = details.scrollHeight
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      check(more.hidden, 'scroll cue still shown at bottom')
      check(primary.getBoundingClientRect().top === y, 'actions moved with stats')
    }
    check(visible($('.tiles').lastElementChild), 'last stat is unreachable')
  } else {
    check(visible($('#back')), 'close button hidden')
    check(more.hidden, 'results cue shown in Pause')
    check($('#pauseView') && $('#pauseSound'), 'missing camera or sound control')
  }
  for (const b of actions) {
    const label = b.textContent.trim()
    check(b.offsetHeight >= 44 && b.offsetWidth >= 44, label + ' too small')
    check(b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1, label + ' overflows')
    check(visible(b), label + ' obstructed or outside safe area')
  }
  return issues
}

async function navigate(page) {
  // A touch player must be able to return without dropping into gameplay.
  const gear = page.locator('#pauseGear')
  assert.equal(await gear.textContent(), 'Switch to skis')
  await gear.tap()
  assert.equal(await page.locator('#stage').getAttribute('data-screen'), 'pause')
  assert.deepEqual(await page.evaluate(() => pausedRider()), ['ski','ski','ski','ski',16])
  assert.match(await page.textContent('#kicker'), /Skiing/)
  assert.equal(await gear.textContent(), 'Switch to board')
  await page.locator('#pauseRuns').tap()
  assert.equal(await page.locator('#snowRuns [data-run]').count(), 5)
  assert.equal(await page.locator('#snowRuns [aria-current]').getAttribute('data-run'), 'terrain-park')
  assert.ok(await page.locator('#kicker').evaluate(el => el.clientHeight >= el.scrollHeight))
  for (const option of await page.locator('#snowRuns button').all()) {
    await option.scrollIntoViewIfNeeded()
    assert.ok(await option.evaluate(el => {
      const r = el.getBoundingClientRect()
      return r.height >= 44 && el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1 &&
        el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    }), 'Snow start not reachable')
  }
  await page.locator('#back').tap()
  assert.equal(await page.locator('#stage').getAttribute('data-screen'), 'pause')
  await gear.focus()
  await page.keyboard.press('Enter')
  assert.ok(await gear.evaluate(b => document.activeElement === b))
  assert.deepEqual(await page.evaluate(() => pausedRider()), ['board','board','board','board',16])
  await page.getByRole('button', { name: 'Controls', exact: true }).tap()
  assert.ok(await page.locator('#details .keys').isVisible())
  await page.locator('#back').tap()
  assert.equal(await page.locator('#stage').getAttribute('data-screen'), 'pause')
  const lines = page.getByRole('button', { name: 'Park lines', exact: true })
  await lines.focus()
  await page.keyboard.press('Enter')
  assert.ok(await page.locator('#parkLines button:focus').isVisible())
  await page.keyboard.press('Escape')
  assert.ok(await lines.evaluate(b => document.activeElement === b))
  await page.locator('#buttons .hot').tap()
  assert.equal(await page.locator('#stage').getAttribute('data-screen'), 'play')
}

let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROME })
  const page = await browser.newPage({ hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  const cdp = await page.context().newCDPSession(page)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => !!window.showPanel)
  for (const [width, height, side = 0, top = 0, bottom = 0] of screens) {
    await page.setViewportSize({ width, height })
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: side, right: side, top, bottom } })
    for (const panel of ['result', 'pause']) errors.push(...await page.evaluate(layout, { panel, side, top, bottom }))
    if (width === 430 || (width === 568 && !bottom)) await navigate(page)
  }
  assert.ok(!errors.length, errors.join('\n'))
  console.log('Pause and results passed at ' + screens.length + ' sizes, including touch and keyboard navigation.')
} finally {
  await browser?.close()
  await server.close()
}
