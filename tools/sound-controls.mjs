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
  await g.still('sound settings')
  assert.equal(await page.locator('[data-channel]').count(), channels.length)
  for (const [id] of channels) {
    const target = '[data-channel="' + id + '"]'
    assert.ok(await checked(target))
    await hit(target)
    assert.ok(!await checked(target), id)
    if (id !== 'music') await hit(target)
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
  await hit('[data-channel="music"]')
  await hit('#buttons .hot')
  await g.launchpad()
  await g.shot('playing')
  await hit('#mute')
  await name('Unmute sound')
  assert.equal((await g.state()).screen, 'play')
  await g.press('u')
  await name('Mute sound')
  await g.pause()
  await g.click('#buttons button:has-text("Settings")')
  await hit('#soundSettings')
  assert.ok(!await checked('[data-channel="music"]'))
  assert.equal(await slider.inputValue(), '99')
  await hit('#buttons .hot')
  await hit('#buttons .hot')
  assert.equal((await g.state()).screen, 'play')
}
