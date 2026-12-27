// npm run play -- --script tools/stick-release.mjs --site 3 --size phone
import assert from 'node:assert/strict'

export default async function release(g) {
  const { page } = g
  await g.launchpad()
  if ((await g.state()).phase === 'board') await g.press('KeyB')
  assert.equal((await g.state()).phase, 'walk')
  const cdp = await page.context().newCDPSession(page)
  const { x, y, width, height } = await page.locator('#stick').boundingBox()
  const up = { x: x + width / 2, y: y + height * 0.07, id: 1 }
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const follows = async point => {
    const knob = await page.locator('#stick i').boundingBox()
    const error = Math.hypot(knob.x + knob.width / 2 - point.x, knob.y + knob.height / 2 - point.y)
    assert.ok(error < 1, 'white knob missed thumb by ' + error + ' px')
    assert.ok(knob.y >= 0 && knob.y + knob.height < page.viewportSize().height)
  }
  const stopped = async (label) => {
    const s = await g.run(1.1)
    assert.equal(s.kmh, 0, label + ' kept walking')
    assert.equal(await page.locator('#stick i').evaluate(el => el.style.transform), '')
    const later = await g.run(0.6)
    assert.equal(later.x, s.x)
    assert.equal(later.z, s.z)
  }

  // The knob tracks both small movements and the full radius, even when
  // the direction reverses. Never measure from the moving knob itself.
  await send('touchStart', up)
  await follows(up)
  for (const [dx, dy] of [[.11, -.14], [.2, .23], [0, .43]]) {
    const point = { id: 1, x: x + width * (.5 + dx), y: y + height * (.5 + dy) }
    await send('touchMove', point)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await follows(point)
  }
  await g.shot('full back')
  await send('touchEnd')
  await stopped('stick travel')

  // Model a browser which drops the capture notification. A finger lift
  // or interruption must still release the stick.
  await page.evaluate(() => {
    window.addEventListener('lostpointercapture', e => e.stopImmediatePropagation(), true)
  })
  for (const end of ['touchEnd', 'touchCancel']) {
    await send('touchStart', up)
    assert.ok((await g.run(0.65)).kmh > 12)
    if (end === 'touchEnd') {
      await g.shot('stick up')
      // Jump or Grab can be released while the first thumb stays down.
      await page.evaluate(() => {
        document.getElementById('jump').dispatchEvent(new PointerEvent('pointerup', { pointerId: 300 }))
      })
      assert.ok((await g.run(1.2)).kmh > 20)
    }
    // CDP acknowledges touchCancel before the browser dispatches it.
    // Do not fast-forward 1.1 seconds of game time ahead of that event.
    if (end === 'touchCancel') await page.evaluate(() => {
      window.sawCancel = false
      window.addEventListener('touchcancel', () => { window.sawCancel = true }, { capture: true, once: true })
    })
    await send(end)
    if (end === 'touchCancel') await page.waitForFunction(() => window.sawCancel)
    assert.equal(await page.locator('#stick i').evaluate(el => el.style.transform), '', end)
    await stopped(end)
    if (end === 'touchEnd') await g.shot('stopped')
  }
  // A system interruption can leave just the touch cancellation.
  await send('touchStart', up)
  await g.run(0.5)
  await page.evaluate(() => window.dispatchEvent(new TouchEvent('touchcancel', { touches: [] })))
  await stopped('interruption')
  await send('touchEnd')

  // A pause while moving must also clear both keyboard and touch.
  await g.hold('KeyW')
  await send('touchStart', up)
  await g.run(0.5)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  assert.equal((await g.state()).screen, 'pause')
  await send('touchEnd')
  await g.press('Escape')
  assert.equal((await g.state()).screen, 'play')
  await stopped('resume')
  await g.release('KeyW')
  await cdp.detach()
}
