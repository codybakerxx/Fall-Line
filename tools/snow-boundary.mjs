// npm run play -- --script tools/snow-boundary.mjs --site 55 --size phone
import assert from 'node:assert/strict'

export default async function snowBoundary(g) {
  await g.launchpad()
  // Off the west edge of Raven Glades, then off the east shoulder.
  // Each line used to leave the snow and hit the wall under the board.
  for (const [gear, x, z, yaw] of [['board', -3537, -3348, -0.82], ['ski', -2803, -3146, 0.82]]) {
    await g.page.evaluate(({ gear, x, z, yaw }) => {
      fallLineTest.gear(gear)
      fallLineTest.board({ x, z, yaw, speed: 13 })
      fallLineTest.stick(0, 0)
    }, { gear, x, z, yaw })
    for (const label of ['crossing', 'ride away']) {
      const s = await g.run(0.75, s => s.phase !== 'board' || s.board.air > 0)
      assert.equal(s.phase, 'board', s.reason)
      assert.equal(s.board.air, 0)
      assert.ok((s.x - x) * Math.sign(yaw) > (label === 'crossing' ? 3 : 9))
      await g.shot(gear + ' ' + label)
    }
  }
}
