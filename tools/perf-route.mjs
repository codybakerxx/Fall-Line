// Use with tools/play.mjs --site 0. Count every render pass, including
// reflections, and leave adjacent frames for checking visibility transitions.
import assert from 'node:assert/strict'
export default async function route(g) {
  const frame = async (label, pair = false) => {
    await g.page.evaluate(() => fallLineTest.step())
    await g.page.waitForFunction(() => fallLineTest.mapReady(), null, { timeout: 120000 })
    const stats = await g.page.evaluate(() => fallLineTest.cost())
    console.log(label, JSON.stringify(stats))
    assert(stats.calls && stats.triangles)
    await g.page.evaluate(() => fallLineTest.refreshHud())
    await g.still(label)
    if (pair) {
      await g.run(1 / 60)
      await g.page.evaluate(() => fallLineTest.step())
      await g.still(label + ' next')
    }
  }
  await g.takeoff()
  await g.run(9)
  await frame('ridge', true)
  for (const [site, label, seconds] of [[31, 'park', 3], [55, 'glades', 5], [28, 'ice', .5], [52, 'trailhead', .5]]) {
    await g.page.evaluate(k => fallLineTest.go(k), site)
    await g.page.waitForFunction(() => fallLineTest.state().screen === 'play', null, { timeout: 60000 })
    await g.page.waitForFunction(() => fallLineTest.dressed(), null, { timeout: 60000 })
    await g.run(seconds)
    await frame(label, site === 55)
  }
}
