// Run with --site 0. Hold the glacier download until the diorama has
// stopped drawing, then verify the idle view gets its detail without a tap.
import assert from 'node:assert/strict'

export default async function mapStream(g) {
  const p = g.page
  let release, requested = 0
  const gate = new Promise(resolve => { release = resolve })
  await p.route('**/ice-fine-*', async route => {
    requested++
    await gate
    await route.continue()
  })
  try {
    await p.evaluate(() => fallLineTest.go(28))
    await p.waitForFunction(() => fallLineTest.state().screen === 'play' && fallLineTest.dressed(), null, { timeout: 60000 })
    await g.run(.4)
    await p.evaluate(() => fallLineTest.step())
    await g.press('KeyM')
    await g.click('[data-atlas=model]')
    await g.click('#findMe')
    const start = await p.evaluate(() => {
      fallLineTest.hold(false)
      return fallLineTest.detail()
    })
    await p.waitForFunction(() => fallLineTest.diorama()?.dirty === 0 && fallLineTest.detail().active, null, { timeout: 120000 })
    assert(requested > 0)
    await g.still('waiting for ice')
    release()
    await p.waitForFunction(before => {
      const d = fallLineTest.detail()
      return d.installed > before && !d.active && !d.pending && !fallLineTest.diorama().dirty
    }, start.installed, { timeout: 120000 })
    const end = await p.evaluate(() => fallLineTest.detail())
    console.log({ requested, start, end })
    assert.equal(end.failures, 0)
    const eye = (await g.state()).eye
    assert(eye[1] < 1570 && eye[1] > 1536, "The diorama camera must stay inside Blue Hall")
    await g.still('idle with ice')
    await p.evaluate(() => fallLineTest.hold(true))
    await g.click('#closeMap')
    assert.equal((await g.state()).screen, 'play')
  } finally {
    release()
  }
}
