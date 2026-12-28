// npm run play -- --script tools/rear-view.mjs --site 0 --size phone
// Repeat with --site 31 --size landscape to check snow and a short toolbar.
import assert from 'node:assert/strict'

export default async function glance(g) {
  await g.launchpad()
  const { page } = g, button = page.getByRole('button', { name: 'Hold to look back' })
  const cdp = await page.context().newCDPSession(page)
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const frame = async label => {
    await page.evaluate(() => fallLineTest.step())
    return g.still(label)
  }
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
  await send('touchStart', point)
  await level(true)
  const back = await frame('over the shoulder')
  assert.ok(alignment(back) > 0)
  assert.equal(back.look, start.look)
  if (start.phase === 'walk') assert.equal(back.yaw, start.yaw)
  await send('touchMove', { ...point, y: point.y + 100 })
  await send('touchEnd')
  await level(false)
  const end = await frame('released outside')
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
  const moving = await frame('moving')
  assert.ok(moving.kmh > 0)
  assert.ok(alignment(moving) > 0)
  await g.press('KeyC')
  await frame('helmet')
  await g.release('KeyW', 'KeyL')
  await level(false)
  await frame('helmet released')
}
