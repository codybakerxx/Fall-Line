// npm run play -- --script tools/venue.mjs --site 31 --size phone
import assert from 'node:assert/strict'

export default async function venue(g) {
  const steer = (x, y = 0) => g.page.evaluate(([x, y]) => fallLineTest.stick(x, y), [x, y])
  const ride = async (time, until, label) => {
    const s = await g.run(time, until)
    assert.equal(s.phase, 'board', s.reason)
    if (label) await g.shot(label)
    return s.board
  }
  await g.click('[data-lane="bigair"]')
  assert.equal((await g.state()).z, -1413)
  await g.shot('big air start')
  await g.click('[data-lane="pipe"]')
  assert.equal((await g.state()).z, -1707)
  await g.shot('pipe start')
  await g.launchpad()
  await ride(10, s => s.z < -1765, 'into pipe')
  for (const dir of [1, -1]) {
    const side = dir > 0 ? 'right' : 'left'
    await steer(dir)
    assert.ok((await ride(3, s => s.board.air > 0)).air)
    await steer(0)
    await ride(0.16, null, side + ' lip')
    const above = await ride(0.8, null, side + ' air')
    assert.ok(above.air > 0.9)
    assert.equal((await ride(2, s => !s.board.air, side + ' re-entry')).air, 0)
  }
  await g.pause()
  await g.page.getByText('Start at big air', { exact: true }).click()
  await steer(0, 1)
  await ride(16, s => s.z < -1525, 'takeoff')
  await g.hold('Space')
  const b = await ride(3, s => s.z < -1556)
  assert.equal(b.air, 0, 'left the ground before the lip')
  await g.release('Space')
  await ride(1, s => s.board.air > 0.12)
  await steer(-0.67)
  await ride(0.18, null, 'spin')
  await steer(0)
  await g.page.evaluate(() => fallLineTest.grab(true))
  const top = await ride(1.12, null, 'apex')
  assert.ok(top.air > 1.3 && Math.abs(top.spin) > 2.8 && top.grab, JSON.stringify(top))
  await g.page.evaluate(() => fallLineTest.grab(false))
  assert.ok((await ride(2.3, null, 'landing zone')).air > 3.6)
  assert.equal((await ride(1.2, s => !s.board.air, 'ride out')).air, 0)
  console.log((await g.state()).combo)
}
