// npm run play -- --script tools/parkplay.mjs --size phone
import assert from 'node:assert/strict'

export default async function parkplay(g) {
  if ((await g.state()).site === 'Terrain park') {
    await g.still('choose a line')
    await g.click('[data-lane="jumps"]')
    assert.equal((await g.state()).x, -3129)
    await g.still('jump line')
    await g.click('[data-lane="rails"]')
    assert.equal((await g.state()).x, -3150)
    await g.launchpad()
  } else await g.start('Terrain park')
  const point = (x, y = 0) => g.page.evaluate(([x, y]) => fallLineTest.stick(x, y), [x, y])
  const run = async (seconds, until, name) => {
    const s = await g.run(seconds, until || undefined)
    if (name) console.log(name, Math.round(s.z), s.board?.grind, s.board?.air.toFixed(2))
    assert.equal(s.phase, 'board', s.reason)
    if (name) await g.shot(name)
    return s.board
  }
  await run(1.45, null, 'drop in')
  const names = new Set()
  for (let i = 0; i < 11; i++) {
    const { rail } = await run(13, (s) => !!s.board?.rail)
    assert.ok(rail, 'Missed rail ' + (i + 1))
    names.add(Math.round((await g.state()).z))
    if (i === 0 || i === 2) {
      await point(i ? -1 : 1, i ? -1 : 1)
      await run(0.12)
      await point(0, i ? -1 : 1)
      const b = await run(0.24, null, i ? 'tail' : 'nose')
      assert.ok(b.grind && Math.abs(b.press) > 0.3)
      await point(0)
    }
    await run(4, (s) => !s.board?.rail, i === 3 ? 'pop off' : null)
  }
  assert.equal(names.size, 11)
  await g.pause()
  await g.page.getByText('Start at jumps', { exact: true }).click()
  assert.equal((await g.state()).x, -3129)
  await g.page.evaluate(() => fallLineTest.gear('ski'))
  for (let i = 0; i < 5; i++) {
    const takeoff = await run(12, (s) => s.board?.air > 0.15, i === 1 ? 'lip' : null)
    assert.ok(takeoff.air > 0)
    if (i === 2 || i === 3) {
      await point(1)
      await run(0.76)
      await point(0)
      await g.page.evaluate(() => fallLineTest.grab(true))
      await run(0.3, null, i === 2 ? 'safety' : 'xl')
      await g.page.evaluate(() => fallLineTest.grab(false))
    }
    await run(5, (s) => s.board?.air === 0)
    if (i === 3) {
      await run(0.12, null, 'absorb')
      await run(0.4, null, 'ride away')
    }
  }
}
