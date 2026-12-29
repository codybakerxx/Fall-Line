// npm run play -- --site 31 --size phone --script tools/restart-audit.mjs
// Use DevTools for heap collection so production code has no special GC path.
import assert from 'node:assert/strict'
export default async function restarts(g) {
  const { page } = g
  await g.launchpad()
  await g.run(1)
  const session = await page.context().newCDPSession(page)
  const counts = async () => {
    await session.send('HeapProfiler.collectGarbage')
    const { nodes, jsEventListeners } = await session.send('Memory.getDOMCounters')
    const { usedSize, backingStorageSize } = await session.send('Runtime.getHeapUsage')
    return { nodes, jsEventListeners, bytes: usedSize + (backingStorageSize ?? 0) }
  }
  try {
    const results = []
    for (let block = 0; block <= 2; block++) {
      const count = block ? 10 : 2
      for (let i = 0; i < count; i++) {
        await page.keyboard.press('KeyR')
        const state = await g.run(.4)
        assert.equal(state.phase, 'board')
        assert.equal(state.screen, 'play')
        assert.ok(state.clock >= .39 && state.board && !state.board.rail)
      }
      await page.evaluate(() => fallLineTest.step())
      await page.waitForFunction(() => fallLineTest.mapReady())
      results.push(await counts())
    }
    console.table(results)
    assert.ok(results[2].jsEventListeners <= results[0].jsEventListeners + 4)
    assert.ok(results[2].bytes <= results[0].bytes + 4e6)
  } finally {
    await session.detach()
  }
}
