// npm run play -- --script tools/quickspin.mjs --site 32 --size phone
// Reproduce taps too quick for a frame to see either control held down.
import assert from 'node:assert/strict'

export default async function quickspin(g) {
  await g.launchpad()
  const { page } = g
  const jump = await page.locator('#jump').boundingBox()
  const stick = await page.locator('#stick').boundingBox()
  const tap = (box, dir = 0) =>
    page.touchscreen.tap(box.x + box.width * (0.5 + dir * 0.29), box.y + box.height / 2)
  let filmed = false
  for (const touch of g.touch ? [true, false] : [false])
    for (const gear of ['board', 'ski']) for (const dir of [-1, 1]) for (const wait of [0, 0.13, 0.2]) {
      await page.evaluate(gear => {
        fallLineTest.gear(gear)
        fallLineTest.board({ x: -3409, z: -742, yaw: 0.34, speed: 12 })
      }, gear)
      await g.run(0.15)
      if (touch) await tap(jump)
      else await g.press('Space')
      if (wait) await g.run(wait)
      if (touch) await tap(stick, dir)
      else await g.press(dir < 0 ? 'KeyA' : 'KeyD')
      const label = [touch ? 'touch' : 'key', gear, dir, wait].join(' ')
      const start = await g.run(0.12)
      assert.ok(start.board?.air, label + ' did not jump')
      if (!filmed && wait === 0.13) {
        filmed = true
        for (let i = 1; i <= 3; i++) {
          await g.run(1 / 60)
          await page.evaluate(() => fallLineTest.step())
          await g.still('hop ' + i)
        }
      }
      const s = await g.run(2, s => !s.board?.air)
      assert.equal(s.phase, 'board', label + ' ' + s.reason)
      const turn = s.board.spin * dir
      console.log(label, Math.round(turn * 180 / Math.PI))
      assert.ok(Math.abs(turn - Math.PI) < 0.44 && s.board.switch, label)
    }
}
