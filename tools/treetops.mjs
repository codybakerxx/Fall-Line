// npm run play -- --site 0 --size phone --detail low --script tools/treetops.mjs
import assert from 'node:assert/strict'

export default async function treetops(g) {
  const p = g.page
  await g.takeoff()
  await g.run(37)
  // Move to the forest west of the ravine at cruising speed. Only the
  // entry is placed. Fly the descent and the two adjacent frames normally.
  await g.drop(-760, -2100, 100)
  for (const [dt, name] of [[1.5, 'treeline'], [7, 'canopy'], [1 / 60, 'canopy next'], [1.7, 'low pass']]) {
    const s = await g.run(dt)
    assert.equal(s.phase, 'air')
    const h = await p.evaluate(([x, z]) => fallLineTest.height(x, z), [s.x, s.z])
    if (name === 'low pass') assert.ok(s.y - h < 45, 'missed the close approach')
    await p.evaluate(() => fallLineTest.step(true))
    await p.waitForFunction(() => fallLineTest.mapReady())
    await p.evaluate(() => fallLineTest.refreshHud())
    await g.still(name)
  }
}
