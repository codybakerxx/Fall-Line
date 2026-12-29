// npm run play -- --script tools/rail-sweeps.mjs --site 31 --size phone
// Trace two real touch paths in opposite directions on consecutive bars.
import assert from 'node:assert/strict'

export default async function railSweeps(g) {
  const { page } = g
  if ((await g.state()).site !== 'Terrain park') await g.start('Terrain park')
  else await g.launchpad()
  const cdp = await page.context().newCDPSession(page)
  const { x, y, width, height } = await page.locator('#stick').boundingBox()
  const ride = async (seconds, until) => {
    const s = await g.run(seconds, until)
    assert.equal(s.phase, 'board', s.reason)
    assert.equal(s.board.revert, 0)
    return s
  }
  for (const dir of [1, -1]) {
    const on = await ride(14, s => s.board?.rail)
    assert.ok(on.board.rail)
    const label = dir > 0 ? 'clockwise' : 'counterclockwise'
    const move = async (k) => {
      const a = Math.PI * k / 8 * dir
      const p = { id: 3, x: x + width * (0.5 + 0.397 * Math.sin(a)), y: y + height * (0.5 - 0.352 * Math.cos(a)) }
      await cdp.send('Input.dispatchTouchEvent', { type: k ? 'touchMove' : 'touchStart', touchPoints: [p] })
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
    }
    // The first arc crosses both axes before the next physics frame.
    for (let k = 0; k <= 16; k++) {
      await move(k)
      if (k < 8) continue
      const s = await ride(k === 8 ? 0.32 : 0.055)
      if (k === 8) {
        // The thumb already crossed 180°. The board is still easing
        // through the first quarter and the HUD should follow the board.
        const degrees = (s.yaw - on.yaw) * dir * 180 / Math.PI
        assert.ok(degrees > 75 && degrees < 95)
        await g.shot(label + ' quarter turn')
        assert.equal(await page.textContent('#status'), 'Rail spin ' + 5 * Math.round(degrees / 5) + '°')
        assert.ok(Math.abs(s.board.press) < 0.05)
      }
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    const spun = await ride(0.95)
    assert.ok(Math.abs(spun.yaw - on.yaw - dir * 2 * Math.PI) < 0.1)
    assert.equal(spun.board.railSpin, 360)
    assert.ok(Math.abs(spun.board.press) < 0.05)
    await g.shot(label + ' complete')
    assert.equal(await page.textContent('#status'), 'Rail spin 360°')
    const off = await ride(5, s => !s.board?.rail)
    assert.match(off.combo.names.join(' '), /Rail spin 360°/)
    await ride(2, s => !s.board?.air)
  }
  await cdp.detach()
  await g.shot('ride away')
}
