// npm run play -- --script tools/bluebird.mjs --size portrait2x --site 31
// Trace the rim on the real scaled touch targets. Check first-frame reset
// separately from the automatic stand-up at the end of the tumble.
import assert from 'node:assert/strict'

export default async function bluebird(g) {
  const { page } = g
  const cdp = await page.context().newCDPSession(page)
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  async function thumb(id) {
    const { x, y, width, height } = await page.locator('#' + id).boundingBox()
    return { id: 4, x: x + width / 2, y: y + height / 2, radius: width * .42 }
  }
  const frame = async label => {
    await page.evaluate(() => fallLineTest.step())
    await g.still(label)
  }
  await g.click('[data-lane="pipe"]')
  await g.shot('Superpipe')
  await g.launchpad()
  const start = await g.state()
  let s = await g.run(8, s => s.z <= -1748)
  assert.ok(s.x < start.x - 9 && !s.board.air)
  await g.shot('climb')
  const y = s.y
  s = await g.run(1, s => s.z <= -1755)
  assert.ok(s.y > y + 1 && !s.board.air)
  await frame('shoulder')
  s = await g.run(1, s => s.z <= -1759)
  assert.ok(s.y < y - 1 && !s.board.air)
  await frame('drop')
  await g.run(1 / 60)
  await frame('drop next')
  s = await g.run(4, s => s.board.air > .12)
  assert.ok(s.x > start.x + 9)
  const hand = await thumb('stunt')
  await send('touchStart', hand)
  await send('touchMove', { ...hand, x: hand.x - 39, y: hand.y - 39 })
  s = await g.run(.94)
  assert.equal(s.board.grab, 'Method')
  await g.shot('Method')
  await g.run(1 / 60)
  await frame('Method next')
  await send('touchEnd')
  s = await g.run(3, s => !s.board.air)
  assert.equal(s.phase, 'board', s.reason)
  await frame('back on edge')

  for (const dir of [1, -1]) {
    s = await g.run(5, s => s.board.air > .1)
    assert.ok(s.board.air)
    const stick = await thumb('stick')
    await send('touchStart', stick)
    for (let i = 0; i <= 16; i++) {
      const a = dir * Math.PI * 2 * i / 16
      await send('touchMove', { id: stick.id, x: stick.x + stick.radius * Math.sin(a), y: stick.y - stick.radius * Math.cos(a) })
      // Test a continuous thumb and a whole circle between simulation ticks.
      if (dir > 0) await g.run(2 / 60)
    }
    await send('touchEnd')
    s = await g.run(.24)
    if (dir > 0) await frame('spin')
    s = await g.run(.46)
    console.log('Aerial turn', dir, s.board.spin, 'air', s.board.air)
    assert.ok(s.board.air && Math.abs(s.board.spin - dir * Math.PI) < .16)
    s = await g.run(3, s => !s.board.air)
    assert.equal(s.phase, 'board', s.reason)
    assert.equal(s.board.switch, dir > 0)
    if (dir > 0) await frame('switch landing')
  }
  await page.evaluate(() => fallLineTest.board({ x: -3458.67, z: -1832, yaw: 0, speed: 15 }))
  s = await g.run(1, s => s.impact !== null)
  assert.equal(s.phase, 'crashed')
  assert.equal(s.impact, 0)
  const reset = await page.locator('#restart').boundingBox()
  assert.ok(reset.y < 50 && reset.width >= 90 && reset.height >= 44)
  await g.run(.36)
  await g.shot('Reset')
  await g.click('#restart')
  s = await g.run(.1)
  assert.equal(s.phase, 'board')
  assert.equal(s.impact, null)
  assert.ok(Math.hypot(s.x - start.x, s.z - start.z) < 1)
  await cdp.detach()
}
