// Use with tools/play.mjs --site 0. Count every render pass, including
// reflections, and leave adjacent frames for checking visibility transitions.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Named reference views and guard bands. These are regression detectors
// for this route, independent of hardware frame rates.
const budgets = {
  ridge: [172, 1180000], park: [163, 1220000], glades: [115, 960000],
  ice: [184, 1040000], trailhead: [300, 1820000],
}
export default async function route(g) {
  const report = { scenes: {} }
  const frame = async (label, pair = false) => {
    await g.page.evaluate(() => fallLineTest.step())
    await g.page.waitForFunction(() => fallLineTest.mapReady(), null, { timeout: Number(process.env.PLAY_TIMEOUT) || 120000 })
    const detail = await g.page.evaluate(() => fallLineTest.settle())
    assert.equal(detail.failures, 0)
    console.log('detail', JSON.stringify(detail))
    const stats = await g.page.evaluate(() => fallLineTest.cost())
    console.log(label, JSON.stringify(stats))
    assert(stats.calls && stats.triangles)
    const memory = await g.page.evaluate(() => window.reportStorage?.().live)
    report.scenes[label] = { ...stats, detail, memory }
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
    await g.page.waitForFunction(() => fallLineTest.state().screen === 'play', null, { timeout: Number(process.env.PLAY_TIMEOUT) || 60000 })
    await g.page.waitForFunction(() => fallLineTest.dressed(), null, { timeout: Number(process.env.PLAY_TIMEOUT) || 60000 })
    await g.run(seconds)
    await frame(label, site === 55)
  }
  const assets = await g.page.evaluate(async () => {
    const { files, bytes } = await (await fetch('./offline.json')).json()
    const sum = paths => paths.reduce((n, f) => n + f.bytes, 0)
    return {
      full: bytes, low: sum(files.filter(f => !f.high)),
      core: sum(files.filter(f => /^world\/(ice|stone)(-core-[a-f0-9]+)?\.(bin|json)$/.test(f.path))),
      optional: sum(files.filter(f => /^world\/(rock-|ice-fine-)/.test(f.path))),
    }
  })
  const { width, height, dpr } = await g.page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio }))
  const result = { width, height, dpr, detail: new URL(g.url).searchParams.get('detail'), assets, ...report }
  await writeFile(join(g.out, 'performance.json'), JSON.stringify(result, null, 2) + '\n')
  if (process.env.CHECK_ROUTE) {
    assert.deepEqual([width, height, dpr, result.detail], [390, 844, 1, '0'])
    for (const [label, view] of Object.entries(report.scenes)) {
      const [calls, triangles] = budgets[label]
      assert(view.calls <= calls, label + ' exceeded ' + calls + ' draw calls')
      assert(view.triangles <= triangles, label + ' exceeded ' + triangles + ' triangles')
      assert(view.memory > 0 && view.memory < 432 * 1024 ** 2, label + ' texture and renderbuffer budget')
    }
    assert(assets.core > 0 && assets.full < 75e6 && assets.low < 53e6 && assets.core < 5e6, 'Check download sizes')
  }
}
