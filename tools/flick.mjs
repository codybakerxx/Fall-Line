// Touchscreen, including holding the finger down after the pop.
// npm run play -- --script tools/flick.mjs --size phone
import assert from 'node:assert/strict'

export default async function flick(g) {
  const { page } = g
  if ((await g.state()).site === 'The Bowl') await g.launchpad()
  else await g.start('The Bowl')
  await page.evaluate(() => fallLineTest.board({ x: -3409, z: -742, yaw: 0.34, speed: 3 }))
  await page.touchscreen.tap(178, 320)
  await g.run(0.46)
  await g.shot('push')
  const cdp = await page.context().newCDPSession(page)
  const centre = async (selector, id) => {
    const { x, y, width, height } = await page.locator(selector).boundingBox()
    return { id, x: x + width / 2, y: y + height / 2 }
  }
  const grind = await page.locator('#grind').boundingBox()
  const grab = await page.locator('#stunt').boundingBox()
  const jump = await page.locator('#jump').boundingBox()
  for (const [upper, lower] of [[grind, grab], [grab, jump]]) {
    assert.ok(Math.abs(upper.x + upper.width / 2 - lower.x - lower.width / 2) < 1, 'snow buttons out of line')
    assert.ok(lower.y - upper.y - upper.height >= 20, 'snow buttons too close')
  }
  assert.ok(Math.abs((jump.y - grab.y - grab.height) - (grab.y - grind.y - grind.height)) < 1)
  assert.equal(jump.height, jump.width)
  const j = await centre('#jump', 3)
  const send = async (type, ...touchPoints) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    // Chromium can coalesce moves until the next display frame. Let the
    // captured pointer handler run before advancing the simulated clock.
    if (type === 'touchMove') await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  }
  await g.run(0.6)
  await send('touchStart', j)
  await send('touchMove', { ...j, y: j.y + 38 })
  assert.equal((await g.run(0.26)).board.load, 1)
  await g.shot('preload')
  // A long upward flick can finish over Grab without activating it.
  await send('touchMove', { ...j, y: grab.y + grab.height / 2 })
  const popped = (await g.run(0.21)).board
  assert.ok(popped.air > 0)
  assert.ok(!popped.grab)
  await send('touchEnd')
  const l = await centre('#stick', 1), r = await centre('#stunt', 2)
  await send('touchStart', l, r)
  const right = { ...l, x: l.x + 70 }
  await send('touchMove', right, r)
  let b = (await g.run(0.26)).board
  assert.equal(b.grab, 'Indy')
  assert.ok(b.spin > 0.18)
  await g.shot('spin and indy')
  await send('touchMove', right, { ...r, x: r.x + 36 })
  b = (await g.run(0.23)).board
  assert.equal(b.grab, 'Melon')
  assert.ok(b.spin > 1.04)
  await g.shot('change grip')
  await send('touchMove', l, { ...r, x: r.x - 36 })
  assert.equal((await g.run(0.12)).board.grab, 'Mute')
  await g.shot('mute')
  await send('touchMove', l, { ...r, y: r.y - 38 })
  b = (await g.run(0.13)).board
  assert.equal(b.grab, 'Nose grab')
  await g.shot('nose grab')
  await send('touchEnd')
  await cdp.detach()
  const s = await g.run(3, (s) => s.board?.air === 0)
  assert.equal(s.phase, 'board', s.reason)
  assert.ok(Math.abs(s.board.spin - Math.PI) < 0.1)
  await g.shot('land switch')
}
