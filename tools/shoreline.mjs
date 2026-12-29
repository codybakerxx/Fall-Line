// Compare the same land, lake and shadows with GPU_AUDIT=1.
// npm run play -- --site 46 --size phone --detail high --script tools/shoreline.mjs
import assert from 'node:assert/strict'
export default async function shoreline(g) {
  const p = g.page
  for (const [id, label] of [[46, 'meadow'], [51, 'reflection'], [31, 'park']]) {
    await p.evaluate(k => fallLineTest.go(k), id)
    await p.waitForFunction(() => fallLineTest.dressed() && fallLineTest.state().screen === 'play', null, { timeout: 90000 })
    await g.run(.5)
    await p.evaluate(() => fallLineTest.step())
    await p.waitForFunction(() => fallLineTest.mapReady(), null, { timeout: 120000 })
    const detail = await p.evaluate(() => fallLineTest.settle())
    assert.equal(detail.failures, 0)
    console.log(label, await p.evaluate(() => fallLineTest.cost()))
    await p.evaluate(() => fallLineTest.refreshHud())
    await g.still(label)
    if (id !== 51) continue
    for (const [name, dt] of [['next', 1 / 60], ['wave', .8]]) {
      await g.run(dt)
      await p.evaluate(() => fallLineTest.step())
      await g.still(name)
    }
  }
}
