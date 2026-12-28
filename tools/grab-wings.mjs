// npm run play -- --script tools/grab-wings.mjs --site 31 --size phone
// Repeat with --size landscape. Use physical touch coordinates so a button
// covering Grab can't pass by dispatching events straight to its handler.
import assert from 'node:assert/strict'

export default async function grabWings(g) {
  const { page } = g
  await g.click('[data-lane="bigair"]')
  await g.launchpad()
  const { x, z } = await g.state()
  const cdp = await page.context().newCDPSession(page)
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const centre = ({ x, y, width, height }) => ({ id: 3, x: x + width / 2, y: y + height / 2 })
  const ride = async (time, until) => {
    const state = await g.run(time, until)
    assert.equal(state.phase, 'board', 'left snow gear during a trick: ' + state.phase)
    return state.board
  }

  for (const gear of ['board', 'ski']) {
    if (gear === 'ski') {
      await page.evaluate(({ x, z }) => {
        fallLineTest.gear('ski')
        fallLineTest.board({ x, z, yaw: 0, speed: 5 })
      }, { x, z })
    }
    await page.evaluate(() => fallLineTest.stick(0, 1))
    await ride(16, s => s.z < -1525)
    await send('touchStart', centre(await page.locator('#jump').boundingBox()))
    await ride(3, s => s.z < -1556)
    await send('touchEnd')
    await ride(1, s => s.board.air > 0.12)
    await page.evaluate(() => fallLineTest.stick(0, 0))
    await page.evaluate(() => fallLineTest.step())
    const grab = await page.locator('#stunt').boundingBox()
    const thumb = centre(grab)
    assert.equal(await page.locator('#dive').isVisible(), false)
    if (gear === 'ski') await send('touchStart', thumb)
    await ride(1.3)
    const apex = await g.shot(gear + ' above threshold')
    // The shaped snow lies on top of the base terrain at Big Air.
    // Showing elevation here would make a grab look like a 1,000 m drop.
    const metres = Number((await page.textContent('#alt')).replaceAll(',', ''))
    assert.equal(await page.textContent('#heightUnit'), 'm to ground')
    assert.ok(metres >= 14 && metres <= Math.ceil(apex.clearance), 'incorrect Wings height: ' + metres)
    if (gear === 'ski') {
      assert.equal((await ride(0.05)).grab, 'Safety')
      await send('touchEnd')
      await ride(0.12)
    }
    assert.deepEqual(await page.locator('#stunt').boundingBox(), grab)
    const wings = await page.locator('#dive').boundingBox()
    assert.ok(wings, 'Wings unavailable at apex')
    for (const id of ['grind', 'stunt', 'jump', 'corner']) {
      const b = await page.locator('#' + id).boundingBox()
      assert.ok(b.x + b.width <= wings.x || wings.x + wings.width <= b.x ||
        b.y + b.height <= wings.y || wings.y + wings.height <= b.y, 'Wings overlaps #' + id)
    }
    const grip = gear === 'board' ? 'Indy' : 'Safety'
    await send('touchStart', thumb)
    assert.equal((await ride(0.2)).grab, grip)
    for (const [dx, label] of [[-34, 'Mute'], [34, 'Melon']]) {
      await send('touchMove', { ...thumb, x: thumb.x + dx })
      // A CDP move can still be queued when the fixed-step simulation runs.
      // Check delivery independently of the grip selected by the rider.
      await page.waitForFunction(sign => {
        const value = document.getElementById('stunt').style.getPropertyValue('--hand-x')
        return Math.sign(Number(value)) === sign
      }, Math.sign(dx), { timeout: 5000 })
      assert.equal((await ride(0.22)).grab, label, gear + ' ' + label)
      await g.shot(gear + ' ' + label.toLowerCase())
      assert.equal(await page.textContent('#status'), label)
      assert.equal(await page.textContent('#hint'), '')
    }
    // Drag across Wings. Pointer capture must keep this a grab.
    await send('touchMove', centre(wings))
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    const swipe = await ride(0.2)
    assert.ok(swipe.grab && swipe.grab !== grip, 'swipe did not change the grab')
    await g.shot(gear + ' swipe over wings')
    await send('touchEnd')
    await ride(0.14)
    await send('touchStart', thumb)
    assert.equal((await ride(0.2)).grab, grip)
    await send('touchEnd')
    if (gear === 'board') {
      assert.equal((await ride(5, s => !s.board.air)).air, 0)
      await g.shot('ride out')
      assert.equal(await page.locator('#dive').isVisible(), false)
      assert.equal(await page.textContent('#heightUnit'), 'm down')
    } else {
      const flight = centre(wings)
      await page.touchscreen.tap(flight.x, flight.y)
      assert.equal((await g.run(0.15)).phase, 'air')
      await g.shot('intentional wings')
    }
  }
  await cdp.detach()
}
