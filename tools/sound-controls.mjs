// npm run play -- --script tools/sound-controls.mjs --site 31 --size phone
// Exercise the actual buttons, including activating sound on the first tap.
import assert from 'node:assert/strict'
import { channels } from '../src/mix.js'

export default async function soundControls(g) {
  const { page } = g
  const name = value => page.locator('#mute[aria-label="' + value + '"]').waitFor({ timeout: 8000 })
  const checked = async selector => (await page.getAttribute(selector, 'aria-checked')) === 'true'
  const hit = async selector => {
    const button = page.locator(selector)
    await button.scrollIntoViewIfNeeded()
    const target = await button.evaluate(el => {
      const { x, y, width, height } = el.getBoundingClientRect()
      return width >= 44 && height >= 44 && el.contains(document.elementFromPoint(x + width / 2, y + height / 2))
    })
    assert.ok(target, 'Small or covered target ' + selector + ' at ' + JSON.stringify(page.viewportSize()))
    await g.click(selector)
  }

  await g.shot('title sound')
  await hit('#mute')
  await name('Mute sound')
  await hit('#settings')
  await hit('#soundSettings')
  const music = page.locator('#level-music')
  const wind = page.locator('#level-wind')
  assert.equal(await page.locator('[data-channel]').count(), channels.length)
  assert.equal(await page.locator('#mixChannels input[type=range]').count(), channels.length)
  // Drag the real thumb and then adjust a neighbouring fader by keyboard.
  const rect = await music.boundingBox()
  const x = rect.x + rect.width - 10, y = rect.y + rect.height / 2
  const to = rect.x + rect.width * 0.4
  if (g.touch) {
    await music.tap({ position: { x: rect.width / 2, y: 20 } })
    assert.ok(Math.abs(+await music.inputValue() - 50) <= 1)
    await music.press('End')
    const cdp = await page.context().newCDPSession(page)
    const send = (type, x, top = y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: top, id: 1 }] : [] })
    await send('touchStart', x)
    for (let i = 1; i <= 5; i++) await send('touchMove', x + (to - x) * i / 5)
    await send('touchEnd')
    // Scrolling from the track should never change the channel under a finger.
    const list = page.locator('#mixChannels')
    const w = await wind.boundingBox()
    const cx = w.x + w.width * 0.35, cy = w.y + w.height / 2
    await send('touchStart', cx, cy)
    for (let i = 1; i <= 6; i++) await send('touchMove', cx, cy - 16 * i)
    await send('touchEnd')
    await page.waitForFunction(() => document.getElementById('mixChannels').scrollTop > 10)
    assert.equal(await page.evaluate(() => fallLineTest.sound.level('wind')), 1)
    await list.evaluate(el => el.scrollTop = 0)
    await cdp.detach()
  } else {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(to, y, { steps: 5 })
    await page.mouse.up()
  }
  const value = await music.inputValue()
  assert.ok(+value > 33 && +value < 45, 'Music drag ended at ' + value)
  assert.equal(await wind.inputValue(), '100')
  await wind.press('PageDown')
  await wind.press('ArrowLeft')
  assert.equal(await wind.inputValue(), '89')
  await wind.blur()
  await page.waitForFunction(value => Math.abs(fallLineTest.sound.bus.music.gain.value - (value / 100) ** 1.65) < 0.002, +value)
  await g.still('sound settings')
  for (const [id] of channels) {
    const target = '[data-channel="' + id + '"]'
    const slider = page.locator('#level-' + id)
    const previous = await slider.inputValue()
    assert.ok(await checked(target))
    await hit(target)
    assert.ok(!await checked(target), id)
    assert.equal(await slider.inputValue(), '0')
    if (id !== 'music') {
      await hit(target)
      assert.equal(await slider.inputValue(), previous)
    }
  }
  await hit('#sound')
  assert.ok(!await checked('#sound'))
  await hit('#sound')
  assert.ok(await checked('#sound'))
  const slider = page.locator('#mixVolume')
  if (g.touch) {
    await slider.tap({position: { x: 60, y: 18 }})
    assert.ok(Number(await slider.inputValue()) > 0 && Number(await slider.inputValue()) < 80)
  }
  await slider.focus()
  await g.press('Home')
  assert.ok(!await checked('#sound'))
  await hit('#sound')
  assert.ok(Number(await slider.inputValue()) > 0)
  await slider.focus()
  await g.press('End')
  await g.press('ArrowLeft')
  assert.equal(await slider.inputValue(), '99')

  // Rotating the screen must not cover a switch or reset mixer choices.
  const { width, height } = page.viewportSize()
  await page.setViewportSize({ width: height, height: width })
  await g.still('rotated mixer')
  await hit('[data-channel="music"]')
  assert.ok(await checked('[data-channel="music"]'))
  assert.equal(await music.inputValue(), value)
  await music.press('Home')
  assert.ok(!await checked('[data-channel="music"]'))
  await music.press('ArrowRight')
  assert.ok(await checked('[data-channel="music"]'))
  await hit('[data-channel="music"]')
  await hit('#buttons .hot')
  await g.launchpad()
  await g.shot('playing')
  assert.ok(!await page.locator('#mute').isVisible())
  await g.pause()
  await hit('#pauseSound')
  assert.equal(await page.getAttribute('#pauseSound', 'aria-pressed'), 'false')
  await hit('#buttons .hot')
  assert.equal((await g.state()).screen, 'play')
  await g.press('u')
  assert.equal(await page.getAttribute('#mute','aria-label'), 'Mute sound')
  await g.pause()
  await g.click('#buttons button:has-text("Settings")')
  await hit('#soundSettings')
  assert.ok(!await checked('[data-channel="music"]'))
  assert.equal(await slider.inputValue(), '99')
  assert.equal(await wind.inputValue(), '89')
  await hit('#buttons .hot')
  await hit('#buttons .hot')
  assert.equal((await g.state()).screen, 'play')
  await page.reload()
  await page.waitForFunction(() => window.fallLineTest, null, { timeout: 180000 })
  await hit('#settings')
  await hit('#soundSettings')
  assert.equal(await wind.inputValue(), '89')
  assert.equal(await slider.inputValue(), '99')
  assert.ok(!await checked('[data-channel="music"]'))
}
