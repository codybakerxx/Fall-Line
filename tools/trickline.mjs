// npm run play -- --script tools/trickline.mjs --site 31 --size phone
import assert from 'node:assert/strict'

export default async function trickline(g) {
  const { page } = g
  if ((await g.state()).site === 'Terrain park') await g.launchpad()
  else await g.start('Terrain park')
  const ride = async (time, until, label) => {
    const state = await g.run(time, until)
    assert.equal(state.phase, 'board', state.reason)
    if (label) await g.shot(label)
    return state
  }
  const [, start] = await page.evaluate(() => fallLineTest.parkAt(0, 0))
  await ride(6, s => s.z <= -1486)
  assert.equal(start, -1338)
  await g.hold('Space')
  await ride(1, s => s.z <= -1491)
  await g.release('Space')
  await ride(0.24, s => s.board.air > 0)
  await g.hold('KeyD')
  await ride(0.22, null, 'spin in')
  await g.release('KeyD')
  let s = await ride(1.6, s => s.board.rail, 'catch')
  assert.match(s.combo?.names[0] ?? '', /° on/)
  await g.hold('KeyD')
  await ride(0.6, null, 'pivot')
  await ride(3.3, s => s.board.railLeft <= 12, 'rotation')
  await g.hold('Space')
  await ride(0.9, s => s.board.railLeft <= 5)
  await g.release('Space')
  await ride(0.13, null, 'pop')
  await g.hold('ShiftLeft', 'ArrowRight')
  s = await ride(0.2, null, 'grab out')
  assert.equal(s.board.grab, 'Melon')
  await g.release('KeyD', 'ShiftLeft', 'ArrowRight')
  s = await ride(2, s => !s.board.air)
  console.log(s.combo)
  assert.match(s.combo.names.join(' '), /° on .*Rail spin .*° out/)
  await g.shot('ride away')

  // Check a physical thumb circle, including movement across the angle seam.
  await page.evaluate(() => fallLineTest.board({ x: -3409, z: -742, yaw: 0.34, speed: 14 }))
  await ride(0.65)
  if (g.touch) {
    const cdp = await page.context().newCDPSession(page)
    const { x, y, width, height } = await page.locator('#stick').boundingBox()
    for (let k = 0; k <= 14; k++) {
      const a = (k / 14) * Math.PI * 2
      const p = { x: x + width * (0.5 + 0.407 * Math.sin(a)), y: y + height * (0.5 - 0.407 * Math.cos(a)), id: 3 }
      await cdp.send('Input.dispatchTouchEvent', { type: k ? 'touchMove' : 'touchStart', touchPoints: [p] })
      await ride(1 / 30)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else await g.press('KeyZ')
  s = await ride(0.32, s => s.board.revert > 0.48, 'skid')
  assert.ok(s.board.revert > 0.4)
  s = await ride(0.4, s => !s.board.revert, 'switch')
  assert.equal(s.board.switch, true)
  assert.equal(s.combo.names.at(-1), 'Revert 180°')
  await g.press('KeyZ')
  s = await ride(0.78, null, 'forward')
  assert.equal(s.board.switch, false)
}
