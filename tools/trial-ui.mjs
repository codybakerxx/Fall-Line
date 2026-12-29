// npm run play -- --script tools/trial-ui.mjs --size portrait2x
// Reproduce a timed Ridge line run with Safari's address and tab bars visible.
import assert from 'node:assert/strict'
import { LINE } from './ace.js'

export default async function trialInterface(g) {
  const { page } = g
  const draw = () => page.evaluate(() => fallLineTest.draw())
  const settleMap = async () => {
    for (let i = 0; i < 8 && !(await g.cornerPainted()); i++) {
      await page.evaluate(() => new Promise(requestAnimationFrame))
      await draw()
    }
  }
  // Positions are measured from the game viewport, excluding Safari's bars.
  const buttons = ids => page.evaluate(ids => ids.map(id => {
    const el = document.getElementById(id)
    const { left, top, width, height } = el.getBoundingClientRect()
    const x = left + width / 2, y = top + height / 2
    if (!el.contains(document.elementFromPoint(x, y))) throw Error(id + ' blocked or hidden')
    return { label: el.textContent.trim(), x, y, width, height }
  }), ids)
  const checkPositions = (controls, targets) => {
    for (const [i, b] of controls.entries()) {
      const [label, y] = targets[i]
      assert.equal(b.label, label)
      assert.ok(Math.abs(b.x - 362) <= 9 && Math.abs(b.y - y) <= 10, label + ' at ' + b.x + ', ' + b.y)
      if (i) {
        const above = controls[i - 1]
        assert.ok(Math.abs(b.x - above.x) < 1, label + ' off axis')
        assert.ok(b.y - above.y - (above.height + b.height) / 2 >= 10, label + ' too close to ' + above.label)
      }
    }
  }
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
  await draw()
  await settleMap()
  await g.shot('Storegg launch')
  const pointer = await page.locator('#beacon i').boundingBox()
  assert.ok(pointer && pointer.y + pointer.height < 345, 'Launch arrow covers the pilot')
  assert.ok(await page.locator('#roll').isHidden(), 'Roll is still on the touch HUD')
  assert.ok(await page.locator('#hint').isHidden(), 'Unexpected launch coaching')
  assert.doesNotMatch(await page.innerText('#hud'), /clock starts when you jump/i)
  const walking = await buttons(['dive', 'jump'])
  checkPositions(walking, [['Dive', 454], ['Jump', 566]])
  assert.ok(walking.every(b => b.width === walking[1].width && b.height === b.width), 'Dive should match Jump')
  await g.hold('KeyW')
  assert.ok((await g.run(8, s => s.ready)).ready)
  await g.release('KeyW')
  await g.dive()
  assert.equal((await g.state()).phase, 'air')
  await g.follow(LINE)
  const gate = await g.fly(60, s => s.gates.made === 3)
  assert.equal(gate.gates.made, 3)
  const controls = () => page.evaluate(() => {
    const rect = id => document.getElementById(id).getBoundingClientRect()
    const map = rect('corner'), timer = rect('tally')
    const marker = document.querySelector('#beacon i').getBoundingClientRect()
    const caption = document.querySelector('#beacon small').getBoundingClientRect()
    if (caption.bottom >= marker.top || caption.top <= timer.bottom)
      throw Error('Checkpoint caption covers the pilot or timer')
    return {
      tools: [...document.querySelectorAll('.tools button')].filter(b => b.offsetWidth).map(b => b.id),
      clear: timer.right < map.left && timer.width > 0,
      statsBottom: rect('stats').bottom,
    }
  })
  // The harness skips 38 seconds of rendering to reach the gate.
  // Allow a few normal map updates here before comparing consecutive frames.
  for (let i = 0; i < 4; i++) {
    await g.fly(gate.airtime + i / 16)
    await draw()
  }
  await g.fly(gate.airtime + .25)
  await settleMap()
  await g.shot('Ridge line time trial')
  assert.ok(await g.cornerPainted(), 'Map did not finish painting the contours')
  const flight = ['jump', 'tiltRight', 'tiltLeft', 'stunt']
  const actions = await buttons(flight)
  checkPositions(actions, [['Deploy', 288], ['Right tilt', 416], ['Left tilt', 494], ['Stunt', 593]])
  const a = await controls()
  assert.ok(a.clear, 'Clock covers the map')
  assert.ok(a.statsBottom <= 75, 'Flight readouts extend to y=' + a.statsBottom)
  assert.deepEqual(a.tools, ['restart','lookBack','menu'])
  assert.doesNotMatch(await page.textContent('#thread strong'), /\d:\d\d/)
  await g.fly(gate.airtime + .25 + 1 / 60)
  await draw()
  await g.still('Next frame')
  assert.ok(await g.cornerPainted(), 'Missing map contours on the next frame')
  assert.deepEqual(await buttons(flight), actions)
  assert.equal(await page.getAttribute('#corner', 'data-hud'), 'small')
  await g.click('#cornerOpen')
  assert.equal((await g.state()).screen, 'map')
  await g.click('#closeMap')
  for (const size of ['hidden', 'full', 'small']) {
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
  assert.equal((await g.run(3)).canopy, 1)
  await draw()
  assert.ok(await page.locator('#jump').isHidden(), 'Deploy remained after canopy opening')
  assert.deepEqual(await buttons(flight.slice(1)), actions.slice(1), 'Opening moved the other actions')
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
  await draw()
  await page.waitForFunction(() => fallLineTest.dressed())
  for (let i = 0; i < 4; i++) {
    await g.run(.3)
    await draw()
  }
  await settleMap()
  await g.shot('Terrain park')
  assert.ok(await g.cornerPainted(), 'Missing terrain around the park')
  assert.ok(await page.locator('#hint').isHidden(), 'Unexpected park coaching')
  await g.pause()
  await checkHeader('terrain-park')
  await g.still('Pause park')
  await g.parkLine('rails')
  assert.equal((await g.state()).phase, 'board')
}
