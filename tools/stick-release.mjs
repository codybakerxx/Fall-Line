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
  const stopped = async (label) => {
    const s = await g.run(1.1)
    assert.equal(s.kmh, 0, label + ' kept walking')
    assert.equal(await page.locator('#stick i').evaluate(el => el.style.transform), '')
    const later = await g.run(0.6)
    assert.equal(later.x, s.x)
    assert.equal(later.z, s.z)
  }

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
    await send(end)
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
