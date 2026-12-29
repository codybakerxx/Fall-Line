// npm run play -- --site 32 --size portrait2x --script tools/bowl-turns.mjs
import assert from 'node:assert/strict'

export default async function bowlTurns(g) {
  const { page } = g
  await g.launchpad()
  const { width, height } = page.viewportSize()
  // Approach the open face on the left at the same speed as a powder run.
  await page.evaluate(() => fallLineTest.stick(-.867, 0))
  await g.run(1)
  await page.evaluate(() => fallLineTest.stick(0, 0))
  const start = await g.run(29, s => s.kmh >= 57 && s.phase === 'board' && !s.board.air)
  console.log(start.site, start.phase, start.x, start.z, start.kmh, start.reason)
  assert.ok(start.kmh >= 57 && start.phase === 'board')
  await page.evaluate(() => fallLineTest.step())
  await g.still('approach')
  await page.touchscreen.tap(width * .5, height * .58)
  await page.touchscreen.tap(width * .5, height * .58)
  assert.ok((await g.state()).board.autoCarve)
  for (const [dt, label] of [[.49,'first edge'], [.68,'change edges'], [.81,'toe'], [.9,'unweight'], [.75,'heel'], [1.68,'toe again']]) {
    const s = await g.run(dt)
    console.log(label, s.kmh.toFixed(1), s.board?.edge.toFixed(2), s.board?.lean.toFixed(2), s.phase, s.reason)
    assert.ok(s.board?.autoCarve && !s.board.air && !s.board.spin)
    if (label.startsWith('toe')) assert.ok(s.board.lean > .65)
    if (label === 'heel') assert.ok(s.board.lean < -.6)
    await page.evaluate(() => fallLineTest.step())
    await g.still(label)
  }
}
