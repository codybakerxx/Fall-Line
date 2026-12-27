// npm run play -- --script tools/carry.mjs --site 32 --size desktop
import assert from 'node:assert/strict'

export default async function carry(g) {
  if ((await g.state()).site === 'The Bowl') await g.launchpad()
  else await g.start('The Bowl')
  for (const gear of ['board', 'ski']) {
    await g.page.evaluate((kind) => {
      fallLineTest.gear(kind)
      fallLineTest.board({ x: -3409, z: -742, yaw: 0 })
    }, gear)
    await g.press('KeyB')
    const { x, y, z, phase } = await g.run(0.3)
    assert.equal(phase, 'walk')
    await g.page.evaluate(() => fallLineTest.draw())
    for (const [label, angle] of [['back', 0.23], ['side', 1.43]]) {
      const radius = g.touch ? 3.9 : 2.65
      await g.view([x + radius * Math.sin(angle), y + 0.43, z + radius * Math.cos(angle)], [x, y + 0.1, z], 50)
      await g.still(gear + ' ' + label)
    }
    await g.hold('KeyW')
    assert.equal((await g.run(1.4)).phase, 'walk')
    await g.shot(gear + ' moving')
    await g.release('KeyW')
    await g.press('KeyB')
    assert.equal((await g.run(0.2)).phase, 'board')
    await g.shot(gear + ' riding')
  }
}
