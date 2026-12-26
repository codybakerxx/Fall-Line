// npm run play -- --script tools/slopes.mjs --size phone --site 32
import assert from 'node:assert/strict'

export default async function slopes(g) {
  await g.launchpad()
  for (const [name, x, z, yaw, gear] of [
    ['Bowl', -3039.33, -663.66, 0.1, 'ski'],
    ['Summit', -3466.82, -747.33, 0.1, 'board'],
  ]) {
    await g.page.evaluate(({ x, z, yaw, gear }) => {
      fallLineTest.gear(gear)
      fallLineTest.board({ x, z, yaw, speed: 15 })
      fallLineTest.stick(0, 1)
    }, { x, z, yaw, gear })
    await g.run(0.32)
    let last
    for (let i = 0; i < 5; i++) {
      await g.run(1/60)
      await g.page.evaluate(() => fallLineTest.step())
      const s = await g.state()
      assert.equal(s.phase, 'board', s.reason)
      const d = Math.hypot(s.eye[0] - s.x, s.eye[1] - s.y - 0.96, s.eye[2] - s.z)
      assert.ok(d > 4.5, name + ' chase distance ' + d)
      if (last) assert.ok(Math.abs(d - last) < 0.1, name + ' jumped ' + Math.abs(d - last))
      last = d
      await g.still(name + ' ' + (i + 1))
    }
  }
}
