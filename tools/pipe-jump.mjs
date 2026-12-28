// npm run play -- --script tools/pipe-jump.mjs --site 31 --size landscape
import assert from 'node:assert/strict'

export default async function pipeJump(g) {
  const { page } = g
  const cdp = await page.context().newCDPSession(page)
  for (const gear of ['ski', 'board']) {
    if ((await g.state()).screen === 'play') {
      await g.pause()
      await g.click('#buttons button:has-text("Main menu")')
      await g.click('[data-activity=board]')
      await g.click('#launch button:has-text("Terrain park")')
    }
    await g.click('#launch [data-gear=' + gear + ']')
    await g.click('[data-lane=pipe]')
    await g.launchpad()
    await g.run(.2)
    await g.shot(gear + ' drop-in')
    const jump = await page.locator('#jump').boundingBox()
    assert.equal(jump.height, jump.width)
    const point = { x: jump.x + jump.width / 2, y: jump.y + jump.height / 2, id: 4 }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
    const charge = await g.run(.63)
    assert.ok(charge.board.load > .6)
    await g.shot(gear + ' charged')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    const jumpState = await g.run(.3)
    assert.ok(jumpState.board.air > .15, 'the assisted line absorbed the jump')
    await g.shot(gear + ' in the air')
    const landing = await g.run(2, s => !s.board.air)
    assert.equal(landing.board.air, 0)
    assert.equal(landing.phase, 'board')
  }
  await cdp.detach()
}
