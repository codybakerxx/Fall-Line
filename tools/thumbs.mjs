// npm run play -- --script tools/thumbs.mjs --site 0 --size phone
// Drive the real touch targets. The harness advances physics only on g.run.
import assert from 'node:assert/strict'

export default async function thumbs(g) {
  const { page } = g
  const cdp = await page.context().newCDPSession(page)
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const send = async (type, point) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [{ id: 1, ...point }] : [] })
    if (type === 'touchMove') await frame()
  }
  async function press(selector) {
    const box = await page.locator(selector).boundingBox()
    assert.ok(box, selector + ' is missing')
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await send('touchStart', { x, y })
    return dy => send('touchMove', { x, y: y + dy })
  }
  async function layout(flying) {
    const boxes = await page.evaluate(() => {
      const buttons = document.querySelectorAll('#stick, #hud .touch button, #corner, #swap')
      return [...buttons].filter(el => el.getClientRects().length).map(el => ({
        ...el.getBoundingClientRect().toJSON(), id: el.id, text: el.textContent.trim(),
      }))
    })
    const { width, height } = page.viewportSize()
    for (const [i, a] of boxes.entries()) {
      assert.ok(a.left >= 0 && a.top >= 0 && a.right <= width && a.bottom <= height, a.id + ' out of bounds')
      for (const b of boxes.slice(i + 1)) {
        assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
          a.id + ' overlaps ' + b.id + ' at ' + width + '×' + height)
      }
    }
    const byId = id => boxes.find(b => b.id === id)
    if (!flying) return assert.ok(byId('jump').height > byId('jump').width * 1.4)
    const left = byId('tiltLeft'), right = byId('tiltRight')
    assert.equal(left?.text, 'Left tilt')
    assert.equal(right?.text, 'Right tilt')
    assert.ok(left.left >= width / 2 && left.bottom < right.top && Math.abs(left.left - right.left) < 1)
  }

  await g.launchpad()
  await g.shot('walk')
  await layout(false)
  const pull = await press('#jump')
  await pull(36)
  assert.ok((await g.run(1.35)).kmh > 17, 'pulling Jump did not sprint')
  await g.shot('sprint')
  await send('touchEnd')
  assert.equal((await g.run(0.1)).phase, 'walk', 'lifting after a sprint jumped')
  assert.equal((await g.run(1.2)).kmh, 0, 'sprint stayed latched')

  await g.click('#restart')
  const flick = await press('#jump')
  await flick(36)
  await g.run(0.15)
  await flick(-18)
  assert.equal((await g.run(0.1)).phase, 'hop')
  assert.equal((await g.run(1.2)).phase, 'walk')
  await send('touchEnd')
  assert.equal((await g.run(0.1)).phase, 'walk', 'releasing a consumed flick jumped twice')

  await g.click('#restart')
  await g.takeoff()
  await g.run(2)
  for (const mode of ['wingsuit', 'canopy']) {
    if (mode === 'canopy') {
      await g.action()
      assert.equal((await g.run(2)).canopy, 1)
    }
    for (const side of [-1, 1]) {
      const dir = side < 0 ? 'Left' : 'Right'
      await page.setViewportSize(side < 0 ? { width: 390, height: 844 } : { width: 844, height: 390 })
      await frame()
      await page.evaluate(() => fallLineTest.step())
      await layout(true)
      await press('#tilt' + dir)
      const held = await g.run(1)
      assert.equal(held.phase, 'air')
      assert.ok(Math.abs(held.tilt * side - (mode === 'canopy' ? 0.45 : 1.26)) < 0.04, mode + ' ' + dir)
      await g.shot(mode + ' ' + dir + ' tilt')
      await send('touchEnd')
      assert.ok(Math.abs((await g.run(1)).tilt) < 0.02, 'tilt did not return to level')
    }
  }
  await cdp.detach()
}
