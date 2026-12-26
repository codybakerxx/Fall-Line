// Repeat the same turns, edge change, pop and grab for both sets of gear.
// npm run play -- --script tools/carves.mjs --size phone
import assert from 'node:assert/strict'

export default async function carves(g) {
  await g.start('The Bowl')
  for (const gear of ['board', 'ski']) {
    const shot = (name) => g.shot(gear + ' ' + name)
    const ride = async (frames, x, y = 0, jump = false, grab = false) => {
      const s = await g.page.evaluate(([frames, x, y, jump, grab]) => {
        const t = window.fallLineTest
        t.stick(x, y)
        t.load(jump)
        t.grab(grab)
        return t.advance(frames / 60)
      }, [frames, x, y, jump, grab])
      assert.equal(s.phase, 'board', s.reason)
      return s.board
    }
    await g.page.evaluate((kind) => {
      const t = window.fallLineTest
      t.gear(kind)
      t.snow('groomed')
      t.board({ x: -3196, z: -535, yaw: 0.45, speed: 13 })
    }, gear)
    await ride(37, -0.84)
    await shot('left')
    await ride(15, 0.88)
    await shot('transfer')
    await ride(30, 0.88)
    await shot('right')
    await g.page.evaluate(() => fallLineTest.snow('powder'))
    await ride(41, -0.92)
    await shot('powder')
    await ride(60, 0, 0, true)
    await ride(6, 0)
    const spin = await ride(17, 0.8)
    assert.ok(spin.air > 0 && spin.spin > 0.1)
    await shot('spin')
    const grab = await ride(18, -1, 0, false, true)
    assert.ok(grab.spin > spin.spin, 'The grab reversed the spin')
    await shot('grab')
    await ride(1, 0)
    const s = await g.run(4, (s) => !s.board?.air)
    assert.equal(s.phase, 'board', s.reason)
    assert.equal(s.board.air, 0)
    await ride(5, 0)
    await shot('landing')
  }
}
