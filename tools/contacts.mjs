// npm run play -- --site 51 --script tools/contacts.mjs --size desktop --detail low
// The two approaches use ordinary controls and physics after positioning.
// Capture consecutive live frames without giving scenery time to settle.
import assert from 'node:assert/strict'

export default async function contacts(g) {
  const page = g.page
  await g.launchpad()
  const snap = async label => {
    await page.evaluate(() => {
      fallLineTest.step(true)
      fallLineTest.refreshHud()
    })
    await g.still(label)
  }
  const go = async site => {
    await page.evaluate(i => fallLineTest.go(i), site)
    await page.waitForFunction(() => fallLineTest.state().screen === 'play' && fallLineTest.dressed())
  }
  await page.evaluate(() => {
    const t = fallLineTest
    t.stick(0, 0)
    t.move({ x: 60, z: 7490, y: t.height(60, 7490) + .96, yaw: 0, rig: 0, speed: 0,
      mode: 'walk', f: null, b: null, exploring: true, roaming: true })
  })
  await g.hold('KeyW')
  const ankle = await g.run(3.55)
  assert.ok(ankle.wetDepth > .1 && ankle.wetDepth < .3)
  await snap('shallows')
  const knee = await g.run(1.35)
  assert.ok(knee.wetDepth > .4 && knee.kmh < ankle.kmh * .6)
  await snap('wading')
  await g.release('KeyW')

  for (const gear of ['board', 'ski']) {
    await go(31)
    await page.evaluate(kind => {
      fallLineTest.gear(kind)
      fallLineTest.board({ x: -3173, z: -1573, yaw: Math.PI, speed: 27 })
    }, gear)
    await g.run(.35)
    await snap(gear + ' approach')
    const crash = await g.run(.5, s => s.impact !== null)
    assert.equal(crash.phase, 'crashed')
    assert.equal(crash.board.gear, gear)
    assert.ok(crash.body.height > 0 && crash.body.z < -1561)
    await snap(gear + ' contact')
    const next = await g.run(1 / 60)
    assert.ok(next.body.height > 0 && Math.abs(next.body.y - crash.body.y) < .5)
    await snap(gear + ' next')
    const fall = await g.run(.7)
    assert.ok(fall.body.height > -.12 && fall.recorded < 1)
    await snap(gear + ' fall')
    if (gear === 'board') {
      await g.press('KeyP')
      await g.press('KeyV')
      assert.equal((await g.state()).screen, 'replay')
      await g.press('End')
      await page.evaluate(() => fallLineTest.draw())
      await g.still('board replay')
      await g.press('Escape')
    }
  }
  await go(0)
  await page.evaluate(() => fallLineTest.approach({ x: 0, y: 2304.54, z: -21, yaw: Math.PI, speed: 58 }))
  const at = await g.run(.4, s => s.impact !== null)
  assert.ok(at.body && at.body.z < -11)
  await snap('cliff')
  const next = await g.run(1 / 60)
  assert.ok(next.body.z < -11 && next.body.speed < at.body.speed)
  await snap('cliff next')
  const falling = await g.run(.4)
  assert.ok(falling.body.y < at.body.y)
  await snap('cliff slide')
}
