// npm run play -- --script tools/freestyle.mjs --site 31 --size phone
// Use the actual touch targets. Include one-frame pairs in the contact sheet.
import assert from 'node:assert/strict'

export default async function freestyle(g) {
  const { page } = g
  const cdp = await page.context().newCDPSession(page)
  const touch = async selector => {
    await page.evaluate(() => fallLineTest.draw())
    const box = await page.locator(selector).boundingBox()
    const move = async (x, y, type = 'touchMove') => {
      const p = { id: 1, x: box.x + box.width / 2 + x, y: box.y + box.height / 2 - y }
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [p] })
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    }
    await move(0, 0, 'touchStart')
    return { move, end: () => move(0, 0, 'touchEnd'), radius: box.width * 0.43 }
  }
  const ride = async (seconds, until, label) => {
    const s = await g.run(seconds, until)
    assert.equal(s.phase, 'board', s.reason)
    if (label) await g.shot(label)
    return s.board
  }
  await g.click('[data-lane="pipe"]')
  await g.launchpad()
  await ride(9, s => s.z <= -1750, 'drop')
  await ride(4, s => s.board.air > 0, 'lip')
  for (const side of [-1, 1]) {
    const direction = side < 0 ? 'left' : 'right'
    const tilt = side * 22 * Math.PI / 180
    const stick = await touch('#stick')
    await stick.move(Math.sin(tilt) * stick.radius, Math.cos(tilt) * stick.radius)
    await ride(0.14)
    await stick.end()
    const b = await ride(0.39, null, 'inverted ' + direction)
    assert.ok(b.flip < -1 && b.spin * side > 0.3)
    if (side < 0) await ride(1 / 60, null, 'inverted next frame')
    await ride(3, s => !s.board.air, 'reentry ' + direction)
    await ride(4, s => s.board.air > 0)
  }
  for (const [x, y, key] of [[0, 1, 'flip'], [1, 0, 'spin']]) {
    const samples = []
    for (const power of [0.35, 1]) {
      const stick = await touch('#stick')
      await stick.move(x * stick.radius * power, y * stick.radius * power)
      const b = await ride(0.52, null, (power === 1 ? 'quick ' : 'slow ') + key)
      samples.push(Math.abs(b[key]))
      await stick.end()
      await ride(3, s => !s.board.air)
      await ride(4, s => s.board.air > 0)
    }
    assert.ok(samples[0] > 0.3 && samples[1] > 1.45 * samples[0], key + ' ' + samples)
  }
  const stick = await touch('#stick')
  await stick.move(0.6 * stick.radius, 0.62 * stick.radius)
  await ride(0.4, null, 'cork wind')
  await ride(0.23, null, 'cork apex')
  await ride(1 / 60, null, 'cork next frame')
  await stick.end()
  await ride(3, s => !s.board.air, 'cork reentry')
  // The last wall feathers down into the runout. Compare light inputs
  // on the same pair of full-height walls as the opening flicks.
  await g.click('#restart')
  for (const side of [-1, 1]) {
    await ride(side < 0 ? 14 : 4, s => s.board.air > 0)
    const tilt = side * 22 * Math.PI / 180, light = await touch('#stick')
    await light.move(Math.sin(tilt) * light.radius * .3, Math.cos(tilt) * light.radius * .3)
    const slow = await ride(.68, null, 'slow cork ' + (side > 0 ? 'right' : 'left'))
    assert.ok(Math.abs(slow.axisTilt - 68 * Math.PI / 180) < .04)
    assert.ok(slow.flip < -.8 && slow.spin * side > .3)
    // Release while there is still time to line up the reentry.
    await light.end()
    const landed = await ride(3, s => !s.board.air, 'slow landing')
    assert.ok(Math.abs(landed.spin - side * Math.PI) < .12)
  }
  await g.pause()
  await page.getByText('Start at rails', { exact: true }).click()
  for (const [dx, dy, label] of [[1, 1, 'Nose slide'], [-1, 0, 'Lipslide'], [0, -1, 'Tail press']]) {
    assert.ok((await ride(16, s => s.board?.rail)).rail)
    const button = await touch('#grind')
    await button.move(dx * 34, dy * 34)
    const b = await ride(0.66, null, label)
    assert.equal(b.grind, label)
    if (dy > 0) await ride(1 / 60, null, 'nose next frame')
    await button.end()
    await ride(8, s => !s.board?.rail)
  }
  await cdp.detach()
}
