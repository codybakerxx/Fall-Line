// npm run play -- --site 31 --size phone --script tools/diorama-touch.mjs
import assert from 'node:assert/strict'

export default async function dioramaTouch(g) {
  const { page } = g
  const { width, height } = page.viewportSize()
  const x = width / 2, y = height / 2
  await g.launchpad()
  await g.run(1)
  // Publish the current pose before pausing the world in the map.
  await page.evaluate(() => fallLineTest.draw())
  const rider = await g.state()
  await g.click('#cornerOpen')
  await g.click('[data-atlas="model"]')
  await g.click('#findMe')

  // A CDP contact pair generates two individual pointer events. Let both
  // reach the map before advancing the harness's otherwise frozen camera.
  const view = () => page.evaluate(async () => {
    await new Promise(requestAnimationFrame)
    fallLineTest.draw()
    return fallLineTest.diorama()
  })
  const fixed = (a, b, tolerance = 0.001) =>
    assert.ok(Math.abs(a - b) < tolerance, 'Unexpected motion from ' + a + ' to ' + b)
  const panOnly = (a, b, direction) => {
    const dx = b.pivot[0] - a.pivot[0], dz = b.pivot[2] - a.pivot[2]
    assert.ok(direction * (dx * Math.cos(a.turn) + dz * Math.sin(a.turn)) < -0.1, 'Drag did not move the map')
    fixed(a.turn, b.turn)
    fixed(a.elevation, b.elevation)
    fixed(a.range, b.range)
  }
  const first = await view()
  await g.still('find me')
  const cdp = await page.context().newCDPSession(page)
  const point = (id, x, y) => ({ id, x, y })
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  let a = point(1, x - 107, y - 23), b = point(2, x + 53, y)
  const pair = async (dx, dy, radius, angle = 0) => {
    const cx = x + dx, cy = y + dy
    const u = radius * Math.cos(angle), v = radius * Math.sin(angle)
    a = point(1, cx - u, cy - v)
    b = point(2, cx + u, cy + v)
    await send('touchMove', a, b)
  }
  try {
    await send('touchStart', a)
    a = point(1, x - 53, y)
    await send('touchMove', a)
    const pan = await view()
    panOnly(first, pan, 1)

    // Add a second finger without lifting the first. Sliding the pair
    // around the terrain should keep the selected point in the centre.
    await send('touchStart', a, b)
    for (let i = 1; i <= 4; i++) await pair(12 * i, 0, 53)
    const orbit = await view()
    assert.equal(orbit.fingers, 2)
    assert.ok(orbit.turn < pan.turn - 0.15, 'Two-finger swipe did not turn')
    fixed(orbit.elevation, pan.elevation)
    fixed(orbit.range, pan.range)
    assert.deepEqual(orbit.pivot, pan.pivot)
    for (let i = 1; i <= 4; i++) await pair(48, 12 * i, 53)
    const tilted = await view()
    assert.ok(tilted.elevation > orbit.elevation + 0.1, 'Two-finger swipe did not tilt')
    fixed(tilted.turn, orbit.turn)
    fixed(tilted.range, orbit.range)
    assert.deepEqual(tilted.pivot, orbit.pivot)
    await g.still('orbit and tilt')

    for (let i = 1; i <= 4; i++) await pair(48, 48, 53 + 6 * i)
    const pinch = await view()
    fixed(pinch.range, tilted.range * 53 / 77, 0.25)
    fixed(pinch.turn, tilted.turn)
    fixed(pinch.elevation, tilted.elevation)
    for (let i = 1; i <= 4; i++) await pair(48, 48, 77, 0.07 * i)
    const twist = await view()
    assert.ok(Math.abs(twist.turn - pinch.turn) > 0.18, 'Twist did not orbit')
    fixed(twist.range, pinch.range, 0.1)
    fixed(twist.elevation, pinch.elevation, 0.01)

    // End only the second contact. A fresh pan must start from the
    // remaining fingertip, without a stray tap or a jump at handoff.
    await send('touchEnd', b)
    await send('touchMove', point(1, a.x - 32, a.y))
    await send('touchEnd')
    const back = await view()
    assert.equal(back.fingers, 0)
    panOnly(twist, back, -1)
    const [u, v] = await page.evaluate(p => fallLineTest.spot(p), [rider.x, rider.y, rider.z])
    await page.touchscreen.tap(u, v)
    await page.waitForFunction(range => fallLineTest.diorama().range < range, back.range)
    const focus = await view()
    assert.ok(focus.range < 0.9 * back.range, 'Tap did not refocus on the terrain')
    assert.ok(Math.hypot(focus.pivot[0] - rider.x, focus.pivot[2] - rider.z) < 2, 'Tap missed the rider')
    await g.still('tap focus')
  } finally {
    await cdp.detach()
  }
  await g.click('#closeMap')
  assert.equal(await page.evaluate(() => fallLineTest.diorama()), null)
  const resumed = await g.state()
  assert.equal(resumed.screen, 'play')
  fixed(resumed.x, rider.x)
  fixed(resumed.z, rider.z)
}
