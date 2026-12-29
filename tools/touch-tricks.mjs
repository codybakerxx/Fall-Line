// npm run play -- --site 31 --size phone --script tools/touch-tricks.mjs
// The thumb travels up through a straight sector before reaching a diagonal.
// Test the visible trick and the final score with real touch coordinates.
import assert from 'node:assert/strict'

export default async function touchTricks(g) {
  const { page } = g
  await g.launchpad()
  const input = await page.context().newCDPSession(page)
  const frame = async label => {
    await page.evaluate(() => fallLineTest.step())
    await g.still(label)
  }
  const down = async id => {
    const box = await page.locator(id).boundingBox()
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    const send = async (type, dx, dy) => {
      const touchPoints = type === 'touchEnd' ? [] : [{ x: x + dx, y: y + dy, id: 3 }]
      await input.send('Input.dispatchTouchEvent', { type, touchPoints })
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
    }
    await send('touchStart', 0, 0)
    return { move: (dx, dy) => send('touchMove', dx, dy), lift: () => send('touchEnd') }
  }
  async function diagonal(id, side) {
    const touch = await down(id)
    await g.run(.033)
    await touch.move(0, -22)
    await g.run(.05)
    await touch.move(7 * side, -27)
    const before = await g.run(.033)
    assert.equal(before.board.grab, '')
    assert.notEqual(before.board.grind, 'Nose press')
    assert.equal(await page.locator(id + '.aimed').count(), 0)
    await touch.move(26 * side, -31)
    return touch
  }
  let s = await g.run(14, s => s.board?.rail)
  assert.ok(s.board?.rail)
  await page.evaluate(() => fallLineTest.step())
  const grind = await diagonal('#grind', 1)
  s = await g.run(.6, s => s.board.grind === 'Nose press')
  console.log('Diagonal Grind', s.board.grind)
  assert.equal(s.board.grind, 'Nose slide')
  await frame('nose slide')
  await grind.lift()
  s = await g.run(5, s => !s.board.rail)
  console.log('Rail score', s.combo)
  assert.deepEqual(s.combo.names, ['Nose slide'])
  await g.pause()
  await g.parkLine('bigair')
  await page.waitForFunction(() => fallLineTest.state().screen === 'play')
  await page.evaluate(() => fallLineTest.stick(0, 1))
  await g.run(16, s => s.z < -1525)
  await page.evaluate(() => fallLineTest.step())
  const jump = await down('#jump')
  s = await g.run(.55)
  console.log('Half charge', s.board.load)
  assert.ok(Math.abs(s.board.load - .5) < .01)
  await frame('half load')
  s = await g.run(.57)
  assert.equal(s.board.load, 1)
  await g.run(2, s => s.z < -1556)
  await jump.lift()
  await g.run(1, s => s.board.air > .15)
  await page.evaluate(() => {
    fallLineTest.stick(0, 0)
    fallLineTest.step()
  })
  const grab = await diagonal('#stunt', -1)
  s = await g.run(1.05, s => s.board.grab === 'Nose grab')
  console.log('Diagonal Grab', s.board.grab)
  assert.equal(s.board.grab, 'Method')
  await frame('method')
  await grab.lift()
  s = await g.run(6, s => !s.board?.air)
  console.log('Jump score', s.combo)
  assert.equal(s.phase, 'board', s.reason)
  assert.deepEqual(s.combo.names, ['Method'])
  await frame('ride out')
  await input.detach()
}
