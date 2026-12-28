// npm run play -- --script tools/rear-view.mjs --site 0 --size phone
// Repeat with --site 31 --size landscape to check snow and a short toolbar.
import assert from 'node:assert/strict'

export default async function glance(g) {
  await g.launchpad()
  const { page } = g, button = page.getByRole('button', { name: 'Hold to look back' })
  const cdp = await page.context().newCDPSession(page)
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const level = async held => {
    await g.run(0.3)
    assert.equal(await button.getAttribute('aria-pressed'), String(held))
  }
  // The boom must move to the other side of the pilot, independently of
  // the pilot's heading. The helmet camera has no boom.
  const alignment = s => (s.eye[0] - s.x) * Math.sin(s.yaw) - (s.eye[2] - s.z) * Math.cos(s.yaw)
  const start = await g.shot('forward')
  assert.ok(alignment(start) < 0)
  const b = await button.boundingBox()
  assert.ok(b.width >= 44 && b.height >= 44)
  const point = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 }
  // A quick tap explains the hold. The existing hint area keeps the cue
  // clear of both steering and the corner map.
  const hint = () => page.textContent('#hint')
  await g.click('#lookBack')
  await g.shot('tap hint')
  assert.match(await hint(), /Hold the eye to look back/)
  assert.equal(await button.getAttribute('aria-pressed'), 'false')
  await send('touchStart', point)
  await level(true)
  const back = await g.shot('over the shoulder')
  assert.doesNotMatch(await hint(), /Hold the eye/)
  assert.ok(alignment(back) > 0)
  assert.equal(back.look, start.look)
  if (start.phase === 'walk') assert.equal(back.yaw, start.yaw)
  await send('touchMove', { ...point, y: point.y + 100 })
  await send('touchEnd')
  await level(false)
  const end = await g.shot('released outside')
  assert.ok(alignment(end) < 0)
  if (start.phase === 'walk') assert.deepEqual(end.eye, start.eye)

  await send('touchStart', point)
  await level(true)
  await page.evaluate(() => {
    window.cancelled = false
    addEventListener('touchcancel', () => { window.cancelled = true }, { once: true })
  })
  await send('touchCancel')
  await page.waitForFunction(() => window.cancelled)
  await level(false)
  if (g.touch) {
    // With the stick already pushed, a second thumb must work even though
    // it will not receive a normal click. Lifting it keeps steering active.
    const pad = await page.locator('#stick').boundingBox()
    const steer = { id: 2, x: pad.x + pad.width / 2, y: pad.y + pad.height * .2 }
    await send('touchStart', steer)
    await send('touchStart', steer, point)
    await level(true)
    const moving = await g.shot('steering and looking back')
    assert.ok(alignment(moving) > 0)
    assert.doesNotMatch(await hint(), /Hold the eye/)
    await send('touchEnd', point)
    await level(false)
    assert.ok(await page.locator('#stick i').evaluate(knob => knob.style.transform !== ''))
    const forward = await g.shot('steering after release')
    assert.ok(alignment(forward) < 0)
    assert.ok(forward.kmh > 0)
    if (start.phase === 'walk') assert.equal(forward.yaw, start.yaw)
    await send('touchEnd')
    await g.press('KeyR')
  }
  await cdp.detach()

  if (start.phase === 'walk') {
    await g.look(80, 30)
    const orbit = await g.run(0.6)
    assert.ok(Math.abs(orbit.look) > 0.1)
    await g.hold('KeyL')
    await level(true)
    await g.run(2)
    await g.release('KeyL')
    await level(false)
    assert.ok(Math.abs((await g.state()).look - orbit.look) < 0.0001)
    await g.press('KeyR')
    await g.takeoff()
    await g.run(4)
  }
  await g.hold('KeyL', 'KeyW')
  await level(true)
  const moving = await g.shot('moving')
  assert.ok(moving.kmh > 0)
  assert.ok(alignment(moving) > 0)
  await g.press('KeyC')
  await g.shot('helmet')
  await g.release('KeyW', 'KeyL')
  await level(false)
  await g.shot('helmet released')
}
