// npm run play -- --site 32 --size portrait2x --script tools/snow-hud.mjs --out shots/snow-hud
// The annotated Safari pictures show 430 × 725 CSS pixels of game, excluding browser chrome.
import assert from 'node:assert/strict'

export default async function snowHud(g) {
  const { page } = g
  assert.deepEqual(page.viewportSize(), { width: 430, height: 725 }, 'Use --size portrait2x')
  assert.equal((await g.state()).site, 'The Bowl', 'Use --site 32')
  const draw = () => page.evaluate(() => fallLineTest.draw())
  const mapSize = () => page.getAttribute('#corner', 'data-hud')

  async function checkHud(foot, offer) {
    const boxes = await page.evaluate(() => {
      const controls = document.querySelectorAll(
        '#stick, #hud .touch button, #corner, #swap, #course, #hint, .tools button, #stats, #status, #runName, #pace',
      )
      return Object.fromEntries([...controls].filter(el => el.offsetWidth).map(el => {
        const { left, top, right, bottom } = el.getBoundingClientRect()
        return [el.id, { left, top, right, bottom, x: (left + right) / 2, y: (top + bottom) / 2,
          label: el.innerText.trim() }]
      }))
    })
    const { jump, ride, corner, runName, stats, status, pace, stick } = boxes
    assert.equal(await mapSize(), 'small')
    assert.ok(corner.right - corner.left <= 84 && corner.bottom - corner.top <= 64, 'Map is not minimized')
    assert.ok(status.label && stats.label, 'Missing upper left readouts')
    if (!foot) assert.equal(runName.label, 'Powder Keg')
    const bottom = Math.max(stats.bottom, status.bottom, runName?.bottom ?? 0, pace?.bottom ?? 0)
    assert.ok(bottom <= (foot ? 75 : 98), 'Readouts extend to y=' + bottom)
    assert.doesNotMatch(stick.label, /speed|brake/i)
    // These snapshots are all idle or carving. A grip name during a drag
    // is deliberate feedback, but an unsolicited tip should never be here.
    assert.ok(!boxes.hint, 'Unexpected on-screen coaching: ' + boxes.hint?.label)

    // Include the live map and gear picker when checking for collisions.
    const items = Object.entries(boxes)
    for (const [i, [id, a]] of items.entries()) {
      assert.ok(a.left >= 0 && a.top >= 0 && a.right <= 430 && a.bottom <= 725, id + ' offscreen')
      for (const [other, b] of items.slice(i + 1)) {
        assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
          id + ' overlaps ' + other)
      }
    }
    assert.equal(jump.label, 'Jump')
    assert.equal(ride?.label, offer)
    if (offer) {
      assert.ok(Math.abs(ride.x - jump.x) < 1 && ride.top >= jump.bottom + 8, offer + ' must sit below Jump')
      assert.ok(ride.bottom - ride.top >= 44, offer + ' target too small')
    }
    const sameSize = b => Math.abs((b.right - b.left) - (jump.right - jump.left)) < 1 &&
      Math.abs((b.bottom - b.top) - (jump.bottom - jump.top)) < 1
    if (foot) {
      assert.ok(!boxes.roll && sameSize(boxes.dive), 'Expected only a Jump-sized Dive above Jump')
      return
    }
    const buttons = [boxes.grind, boxes.stunt, jump]
    assert.deepEqual(buttons.map(b => b.label), ['Grind', 'Grab', 'Jump'])
    assert.ok(buttons.every(sameSize), 'Grind and Grab should match Jump on either set of gear')
    // Centres of the three red circles, relative to the top of the game.
    for (const [i, y] of [372, 489, 605].entries()) {
      const b = buttons[i]
      assert.ok(Math.abs(b.x - 365) <= 5 && Math.abs(b.y - y) <= 5, b.label + ' at ' + b.x + ', ' + b.y)
      if (i) assert.ok(b.top - buttons[i - 1].bottom >= 16, 'Too little space above ' + b.label)
    }
    return buttons
  }

  await g.launchpad()
  // Powder Keg is a marked trail below The Bowl, with no separate start number.
  await page.evaluate(() => fallLineTest.board({ x: -3354, z: -893, yaw: -.15, speed: 9 }))
  await g.run(.5)
  await draw()
  await page.waitForFunction(() => fallLineTest.dressed(), null, { timeout: 60000 })
  await g.ride([[-3364, -960], [-3372, -1100]], 5.4)
  await draw()
  // After teleporting and skipping five seconds of rendering, flush
  // queued GPU work before comparing two normal frames at this location.
  for (let i = 0; i < 5 && !(await g.cornerPainted()); i++) {
    await page.screenshot({ clip: await page.locator('#corner').boundingBox(), timeout: 180000 })
    await draw()
  }
  const moving = await g.shot('Powder Keg')
  assert.ok(moving.kmh > 10 && moving.phase === 'board')
  assert.ok(await g.cornerPainted(), 'Missing contours on the small map')
  const first = await checkHud(false)
  await g.run(1 / 60)
  await draw()
  await g.still('Next frame')
  assert.deepEqual(await checkHud(false), first, 'Actions shifted between frames')
  assert.ok(await g.cornerPainted(), 'Map flashed between frames')

  // Brake until Walk appears. Tap the actual buttons for both sets of gear.
  async function brake() {
    await g.hold('KeyS')
    await g.run(8, s => s.kmh < .5)
    await g.run(.85)
    await g.release('KeyS')
    await g.run(.1)
  }
  await brake()
  await g.shot('Snowboard and Walk')
  await checkHud(false, 'Walk')
  await g.click('#ride')
  assert.equal((await g.run(.45)).phase, 'walk')
  await g.shot('Strap in')
  await checkHud(true, 'Strap in')
  await g.click('#ride')
  assert.equal((await g.state()).phase, 'board')
  await brake()
  await draw()
  assert.equal((await page.textContent('#swap')).trim(), 'Skis')
  await g.click('#swap')
  await g.run(.4)
  await g.shot('Skis and Walk')
  assert.equal((await page.textContent('#swap')).trim(), 'Snowboard')
  await checkHud(false, 'Walk')
  await g.click('#ride')
  assert.equal((await g.run(.45)).phase, 'walk')
  await draw()
  await checkHud(true, 'Skis on')

  await g.click('#cornerOpen')
  assert.equal((await g.state()).screen, 'map')
  await g.click('#closeMap')
  assert.equal((await g.state()).screen, 'play')
  await draw()
  for (const size of ['hidden', 'full', 'small']) {
    await g.click('#cornerMode')
    assert.equal(await mapSize(), size)
  }
  await g.click('#ride')
  assert.equal((await g.state()).phase, 'board')
}
