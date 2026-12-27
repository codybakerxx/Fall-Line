// npm run play -- --script tools/branches.mjs --site 55 --size phone
import assert from 'node:assert/strict'
import { launch } from '../src/flight.js'

export default async function branches(g) {
  await g.launchpad()
  const { page } = g
  const x = -3457, z = -3637.75, y = 346.888
  await page.evaluate(({ x, z }) => {
    fallLineTest.stick(0, 0)
    fallLineTest.board({ x: x - 1.15, z: z + 7, yaw: 0, speed: 14 })
  }, { x, z })
  const flex = () => page.evaluate(() => fallLineTest.branches().map(b => Math.hypot(b.dx, b.dy, b.dz)))
  const pose = async label => {
    await page.evaluate(() => fallLineTest.step())
    await g.view([x - 5.5, y + 1.8, z + 1.5], [x - 1, y + 1.5, z], 52)
    await g.still(label)
  }
  await g.run(0.15)
  await pose('before contact')
  let s = await g.run(0.28)
  assert.equal(s.phase, 'board', s.reason)
  assert.ok((await flex()).some(size => size > 0.09))
  await pose('boughs bend')
  await g.shot('through needles')
  s = await g.run(1.4)
  assert.equal(s.phase, 'board', s.reason)
  await pose('springs back')
  await g.shot('ride away')

  // Cross the same tree higher up, at flight speed.
  const flight = offset => page.evaluate(p => fallLineTest.move(p), {
    x: x + offset, y: y + 8, z: z + 8, yaw: 0, rig: 0, speed: 47, mode: 'air', b: null, sole: null,
    f: { ...launch(47), time: 2, spread: 1, flight: 1, vy: -4 },
  })
  await flight(-1.15)
  s = await g.run(0.22)
  assert.equal(s.phase, 'air', s.reason)
  assert.ok((await flex()).some(size => size > 0.05))
  await g.shot('wing brushes tree')
  await flight(0)
  s = await g.run(0.3, s => s.impact !== null)
  assert.equal(s.phase, 'crashed')
  assert.equal(s.reason, 'Clipped an obstacle')
  await g.run(0.3)
  await g.shot('solid trunk')
}
