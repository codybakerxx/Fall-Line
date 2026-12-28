// npm run play -- --script tools/trial-ui.mjs --size portrait2x
// Reproduce a timed Ridge line run with Safari's address and tab bars visible.
import assert from 'node:assert/strict'
import { LINE } from './ace.js'

export default async function trialInterface(g) {
  const { page } = g
  const checkHeader = async name => page.evaluate(async name => {
    const background = getComputedStyle(document.querySelector('#overlay .dialog')).backgroundImage
    const image = new Image()
    const url = background.match(/url\("([^"]+)"\)/)?.[1]
    if (!url?.endsWith('/places/' + name + '.webp')) throw Error('Expected photo ' + name + ', found ' + background)
    image.src = url
    await image.decode()
  }, name)
  await page.setViewportSize({ width: 430, height: 725 })
  await g.click('[data-activity=flight]')
  await g.click('[data-mode=clock]')
  await g.click('#launch [data-area=fjord]')
  await g.click('[data-start="0"]')
  await g.launchpad()
  await g.hold('KeyW')
  await g.run(8, s => s.ready)
  await g.release('KeyW')
  await g.dive()
  await g.follow(LINE)
  const gate = await g.fly(60, s => s.gates.made === 3)
  assert.equal(gate.gates.made, 3)
  const controls = async () => page.evaluate(() => {
    const rect = id => document.getElementById(id).getBoundingClientRect()
    const map = rect('corner'), timer = rect('tally')
    const marker = document.querySelector('#beacon i').getBoundingClientRect()
    const caption = document.querySelector('#beacon small').getBoundingClientRect()
    if (caption.bottom >= marker.top || caption.top <= timer.bottom)
      throw Error('Checkpoint caption covers the pilot or timer')
    return {
      actions: ['jump','stunt','tiltLeft','tiltRight'].map(id => rect(id).toJSON()),
      tools: [...document.querySelectorAll('.tools button')].filter(b => b.offsetWidth).map(b => b.id),
      clear: timer.right < map.left && timer.width > 0,
    }
  })
  // At 20 map updates per second even a fast glide should have a
  // continuous sheet of contours. Detect bare canvas after the time skip.
  const checkMap = () => page.evaluate(() => {
    const c = document.querySelector('#cornerOpen canvas')
    const pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let bare = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 223 && pixels[i+1] === 230 && pixels[i+2] === 228) bare++
    }
    return bare < c.width * c.height * .05
  })
  // The harness skips 38 seconds of rendering to reach the gate.
  // Allow a few normal map updates here before comparing consecutive frames.
  for (let i = 0; i < 4; i++) {
    await g.fly(gate.airtime + i / 16)
    await page.evaluate(() => fallLineTest.draw())
  }
  await g.fly(gate.airtime + .25)
  const settleMap = async () => {
    for (let i = 0; i < 8 && !(await checkMap()); i++) {
      await page.evaluate(() => new Promise(requestAnimationFrame))
      await page.evaluate(() => fallLineTest.draw())
    }
  }
  await settleMap()
  await g.shot('Ridge line time trial')
  assert.ok(await checkMap(), 'Map did not finish painting the contours')
  const a = await controls()
  assert.ok(a.clear, 'Clock covers the map')
  assert.deepEqual(a.tools, ['restart','lookBack','menu'])
  assert.doesNotMatch(await page.textContent('#thread strong'), /\d:\d\d/)
  await g.fly(gate.airtime + .25 + 1 / 60)
  await page.evaluate(() => fallLineTest.draw())
  await g.still('Next frame')
  assert.ok(await checkMap(), 'Missing map contours on the next frame')
  assert.deepEqual((await controls()).actions, a.actions)
  await g.click('#cornerMode')
  await g.click('#cornerOpen')
  assert.equal((await g.state()).screen, 'map')
  await g.click('#closeMap')
  for (const size of ['hidden', 'full']) {
    await g.click('#cornerMode')
    assert.equal(await page.getAttribute('#corner', 'data-hud'), size)
  }
  await g.pause()
  await checkHeader('run-ridge-line')
  await g.still('Pause trial')
  for (const id of ['pauseView','pauseSound']) {
    const target = page.locator('#' + id)
    const initial = await target.getAttribute('aria-pressed')
    for (const changed of [true,false]) {
      await target.tap()
      assert.equal(await target.getAttribute('aria-pressed') !== initial, changed)
    }
  }
  await g.click('#buttons .hot')
  assert.equal((await g.state()).screen, 'play')
  await g.fly(110)
  await g.action()
  await g.run(3)
  assert.equal((await g.fly(200)).phase, 'landed')
  assert.equal((await g.run(16, s => s.screen === 'result')).screen, 'result')
  await checkHeader('run-ridge-line')
  await g.shot('Timed results')
  assert.equal(await page.locator('.splits li').count(), 9)
  assert.equal(await page.locator('#buttons button').count(), 5)
  const more = page.locator('#moreStats')
  assert.ok(await more.isHidden())
  await page.setViewportSize({ width: 320, height: 568 })
  await more.tap({ timeout: 3500 })
  await page.waitForFunction(() => document.querySelector('#details').scrollTop > 0, null, { timeout: 2500 })
  await page.setViewportSize({ width: 430, height: 725 })
  await more.waitFor({ state: 'hidden', timeout: 3000 })
  await g.click('#buttons button:has-text("Main menu")')
  await g.click('[data-activity=board]')
  await g.click('#launch [data-gear=board]')
  await g.click('#launch button:has-text("Terrain park")')
  await g.click('[data-lane=jumps]')
  await g.launchpad()
  // In normal play the jacket loads behind the transition. The harness
  // skips that transition, so wait for the real winter model before capture.
  await g.run(1)
  await page.evaluate(() => fallLineTest.draw())
  await page.waitForFunction(() => fallLineTest.dressed())
  for (let i = 0; i < 4; i++) {
    await g.run(.3)
    await page.evaluate(() => fallLineTest.draw())
  }
  await settleMap()
  await g.shot('Terrain park')
  assert.ok(await checkMap(), 'Missing terrain around the park')
  await g.pause()
  await checkHeader('terrain-park')
  await g.still('Pause park')
  await g.parkLine('rails')
  assert.equal((await g.state()).phase, 'board')
}
