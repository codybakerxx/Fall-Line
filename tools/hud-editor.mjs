// npm run play -- --script tools/hud-editor.mjs --site 0 --size portrait2x
// Repeat with --site 31 for the snow layouts and gear transitions.
import assert from 'node:assert/strict'

export default async function hudEditor(g) {
  const { page } = g
  if ((await g.state()).site === 'Terrain park') return snowLayouts(g)
  const open = async () => {
    await g.click('#customizeHud')
    await page.locator('#hudEditor').waitFor()
  }
  const select = async activity => {
    await page.selectOption('#layoutActivity', activity)
    await page.selectOption('#layoutControl', 'jump')
  }
  const set = async (size, opacity) => {
    await page.fill('#layoutSize', String(size))
    await page.fill('#layoutOpacity', String(opacity))
  }
  const values = async () => [
    Number(await page.inputValue('#layoutSize')),
    Number(await page.inputValue('#layoutOpacity')),
  ]
  const jump = () => page.locator('#jump').evaluate(button => {
    const { left, top, width, height } = button.getBoundingClientRect()
    const x = left + width / 2, y = top + height / 2
    if (!button.contains(document.elementFromPoint(x, y))) throw Error('Primary action is blocked')
    return { x, y, width, opacity: Number(getComputedStyle(button).opacity) }
  })
  const check = async (original, size, opacity, dx = 0, dy = 0) => {
    const actual = await jump()
    const expected = { x: original.x + dx, y: original.y + dy, width: original.width * size / 100 }
    for (const [name, value] of Object.entries(expected))
      assert.ok(Math.abs(actual[name] - value) < 3, name + ': expected ' + value + ', got ' + actual[name])
    assert.ok(Math.abs(actual.opacity - opacity / 100) < .01, 'Unexpected opacity ' + actual.opacity)
  }

  await g.click('#settings')
  await open()
  await select('flight')
  const flight = await jump()
  // Start on the real Deploy button. A touch must drag it without firing it.
  const cdp = await page.context().newCDPSession(page)
  const drag = (type, t) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: t == null ? [] : [{ id: 1, x: flight.x - 65 * t, y: flight.y - 32 * t }],
  })
  await drag('touchStart', 0)
  for (let i = 1; i <= 5; i++) await drag('touchMove', i / 5)
  await drag('touchEnd')
  await cdp.detach()
  await set(120, 60)
  await g.still('Deploy preview')
  await check(flight, 120, 60, -65, -32)

  await page.selectOption('#layoutControl', 'tiltPad')
  const pad = page.locator('#tiltPad')
  const neutral = await pad.boundingBox()
  await set(110, 72)
  const checkPad = async () => {
    const box = await pad.boundingBox()
    assert.ok(Math.abs(box.width - 1.1 * neutral.width) < 1)
    assert.equal(await pad.evaluate(p => Number(getComputedStyle(p).opacity)), .72)
  }
  await checkPad()

  // One save must retain all staged profiles, even for the same DOM button.
  await select('walk')
  const walk = await jump()
  assert.deepEqual(await values(), [100, 100])
  await set(90, 80)
  for (const activity of ['board', 'ski']) {
    await select(activity)
    assert.deepEqual(await values(), [100, 100])
  }
  await g.click('#layoutSave')
  await open()
  await select('flight')
  assert.deepEqual(await values(), [120, 60])
  await page.selectOption('#layoutControl', 'tiltPad')
  assert.deepEqual(await values(), [110, 72])
  await select('walk')
  assert.deepEqual(await values(), [90, 80])
  await set(110, 50)
  await g.click('#layoutCancel')
  await g.click('#buttons .hot')

  await g.launchpad()
  await g.shot('Saved Jump')
  await check(walk, 90, 80)
  await g.takeoff()
  await g.run(3.2)
  await g.shot('Saved Deploy')
  await check(flight, 120, 60, -65, -32)
  await g.pause()
  await g.click('#buttons .hot')
  assert.equal((await g.state()).screen, 'play')
  await g.shot('Resumed flight')
  await checkPad()
  await check(flight, 120, 60, -65, -32)
  await g.click('#jump')
  assert.ok((await g.run(.6)).canopy > 0, 'Deploy did not open the canopy')
}

async function snowLayouts(g) {
  const { page } = g
  await g.click('#settings')
  await page.waitForTimeout(500)
  await g.still('Settings')
  await g.click('#customizeHud')
  for (const [key, size, opacity] of [['board', 125, 82], ['ski', 80, 65]]) {
    await page.selectOption('#layoutActivity', key)
    await page.selectOption('#layoutControl', 'stunt')
    await page.fill('#layoutSize', String(size))
    await page.fill('#layoutOpacity', String(opacity))
    await page.waitForTimeout(250)
    await g.still(key + ' editor')
  }
  await g.click('#layoutSave')
  await g.click('#buttons .hot')
  await g.launchpad()
  await g.shot('Saved Grab')
  const check = async (size, opacity) => {
    const values = await page.locator('#stunt').evaluate(el => [el.style.scale, el.style.opacity])
    assert.deepEqual(values, [size, opacity].map(String))
  }
  await check(1.25, .82)
  await g.click('#swap')
  await g.shot('Skiing')
  await check(.8, .65)
  await g.pause()
  await g.click('#buttons button:has-text("Settings")')
  await g.click('#customizeHud')
  assert.equal(await page.inputValue('#layoutActivity'), 'ski')
  await g.click('#layoutReset')
  await g.click('#layoutSave')
  await g.click('#buttons .hot')
  await g.click('#buttons .hot')
  await g.shot('Reset skiing')
  await check('', '')
  await g.click('#swap')
  await g.shot('Back on board')
  await check(1.25, .82)
  // Walk is offered only after standing still for a half second.
  await g.hold('KeyS')
  await g.run(12, s => s.clock > 1.5 && s.kmh < .5)
  await g.run(.85)
  await g.release('KeyS')
  await g.use('Walk')
  assert.equal((await g.run(.45)).phase, 'walk')
  await g.shot('Walking')
  await g.use('Strap in')
  assert.equal((await g.state()).phase, 'board')
  await g.shot('Snowboard')
  await check(1.25, .82)
}
