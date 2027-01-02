// npm run play -- --script tools/thumbs.mjs --site 0 --size phone
// Drive the real touch targets. The harness advances physics only on g.run.
import assert from 'node:assert/strict'

export default async function thumbs(g) {
  const { page } = g
  const cdp = await page.context().newCDPSession(page)
  const frame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const send = async (type, ...touchPoints) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    if (type === 'touchMove') await frame()
  }
  async function press(selector) {
    const box = await page.locator(selector).boundingBox()
    assert.ok(box, selector + ' is missing')
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await send('touchStart', { id: 1, x, y })
    return dy => send('touchMove', { id: 1, x, y: y + dy })
  }
  async function layout(flying, onLeft = false) {
    const boxes = await page.evaluate(() => {
      const buttons = document.querySelectorAll('#stick, #hud .touch button, #tiltPad, #corner, #swap')
      return [...buttons].filter(el => el.getClientRects().length).map(el => ({
        ...el.getBoundingClientRect().toJSON(), id: el.id,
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
    const jump = byId('jump')
    if (jump) assert.equal(jump.height, jump.width, 'Jump must be round')
    const pad = byId('tiltPad')
    if (!flying) return assert.equal(pad, undefined)
    assert.ok(pad && pad.width >= 64 && pad.height >= 88, 'Missing or undersized tilt pad')
    assert.ok(onLeft ? pad.right <= width / 2 : pad.left >= width / 2)
    if (!onLeft) {
      if (jump) assert.ok(pad.top - jump.bottom >= 16, 'Tilt too close to Deploy')
      assert.ok(byId('stunt').top - pad.bottom >= 16, 'Tilt too close to Stunt')
    }
    return byId
  }

  async function swap(onLeft) {
    await g.pause()
    await g.click('#buttons button:has-text("Settings")')
    const selected = () => page.getAttribute('#tiltSide', 'aria-checked')
    assert.equal(await selected(), String(!onLeft))
    await g.click('#tiltSide')
    assert.equal(await selected(), String(onLeft))
    assert.equal(await page.evaluate(() => localStorage.getItem('fall-line.tiltSide')), onLeft ? 'left' : 'right')
    if (onLeft) await g.still('tilt setting')
    await g.click('#buttons .hot')
    await g.click('#buttons .hot')
    assert.equal((await g.state()).screen, 'play')
  }

  // Steering with a second contact must not move the pad or release a tilt.
  const center = (id, box) => ({ id, x: box.x + box.width / 2, y: box.y + box.height / 2 })
  async function steerWhileHolding(held, stick, atRim) {
    const start = center(2, stick)
    const moved = { id: 2, x: start.x + stick.width * .24, y: start.y - stick.height * .21 }
    const follows = async point => {
      const knob = center(2, await page.locator('#stick i').boundingBox())
      assert.ok(Math.hypot(knob.x - point.x, knob.y - point.y) < 1, 'Joystick missed the steering finger')
    }
    await send('touchStart', held, start)
    await send('touchMove', held, moved)
    await follows(moved)
    // Visual travel reaches the rim even after the steering input saturates.
    const rim = { ...start, x: start.x + stick.width * .49 }
    await send('touchMove', held, rim)
    await follows(rim)
    if (atRim) await atRim()
    await send('touchEnd', rim)
    await follows(start)
  }

  await g.launchpad()
  await g.shot('walk')
  await layout(false)
  await press('#jump')
  await send('touchEnd')
  const tap = await g.run(0.5)
  assert.equal(tap.phase, 'hop')
  await g.run(1)
  await press('#jump')
  assert.equal((await g.run(0.8)).phase, 'walk')
  await g.shot('full charge')
  assert.equal(await page.locator('#jump.loading').evaluate(b => b.style.getPropertyValue('--preload')), '100%')
  await send('touchEnd')
  const full = await g.run(0.5)
  assert.equal(full.phase, 'hop')
  assert.ok(full.y - tap.y > 0.6, 'a held jump should take the rider higher')
  await g.run(1)
  await g.hold('Space')
  assert.equal((await g.run(0.35)).phase, 'walk')
  await g.release('Space')
  const half = await g.run(0.5)
  assert.ok(tap.y < half.y && half.y < full.y)
  await g.run(1)
  await press('#jump')
  await g.run(0.7)
  await send('touchCancel')
  assert.equal((await g.run(0.2)).phase, 'walk')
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
  async function checkTilts(mode, onLeft) {
    for (const side of [-1, 1]) {
      const dir = side < 0 ? 'Left' : 'Right'
      await page.setViewportSize(side < 0 ? { width: 390, height: 844 } : { width: 844, height: 390 })
      await frame()
      await page.evaluate(() => fallLineTest.step())
      const byId = await layout(true, onLeft)
      const pad = byId('tiltPad'), origin = center(1, pad)
      const travel = Math.max(28, Math.min(52, pad.width * .36))
      const limit = mode === 'canopy' ? .45 : 1.26
      // A displaced thumb is still neutral. Drag straight up, then halfway
      // right, then reverse across the starting point without lifting.
      const partial = side < 0 && !onLeft
      if (partial) origin.x += 12
      // Begin in the old upper and lower tilt slots, outside the old pill.
      origin.y += side * (pad.height / 2 - 10)
      await send('touchStart', origin)
      if (partial) {
        const up = { ...origin, y: origin.y - pad.height }
        await send('touchMove', up)
        const vertical = await g.run(.35)
        assert.ok(Math.abs(vertical.tilt) < .02 && vertical.tuck < .02, 'Vertical drag changed the flight controls')
        await send('touchMove', { ...up, x: origin.x + (travel + 3) / 2 })
        const half = await g.run(.8)
        assert.ok(Math.abs(half.tilt / limit - .5) < .05, 'Half drag gave ' + half.tilt + ' radians')
      }
      const lean = { ...origin, x: origin.x + side * (travel + 3) }
      await send('touchMove', lean)
      await steerWhileHolding(lean, byId('stick'))
      const held = await g.run(1)
      assert.equal(held.phase, 'air')
      assert.ok(Math.abs(held.tilt * side - limit) < .04, mode + ' ' + dir)
      await g.shot(mode + ' ' + dir + ' tilt' + (onLeft ? ' on left' : ''))
      await send(onLeft && side > 0 ? 'touchCancel' : 'touchEnd')
      await frame()
      assert.ok(Math.abs((await g.run(1)).tilt) < 0.02, 'tilt did not return to level')
    }
  }
  // Keep the pad on the left through deployment, then switch back.
  await checkTilts('wingsuit', false)
  await swap(true)
  await checkTilts('wingsuit', true)
  await g.action()
  assert.equal((await g.run(2)).canopy, 1)
  await checkTilts('canopy', true)
  await swap(false)
  await checkTilts('canopy', false)
  // The bottom slot used to deploy. Holding it and steering must now
  // start a stunt without opening the parachute.
  await page.setViewportSize({ width: 430, height: 725 })
  await g.click('#restart')
  await g.takeoff()
  await g.run(3)
  await page.evaluate(() => fallLineTest.step())
  const byId = await layout(true)
  const stunt = center(1, byId('stunt'))
  await send('touchStart', stunt)
  await steerWhileHolding(stunt, byId('stick'), async () => {
    const roll = await g.run(.3)
    assert.ok(roll.stunt, 'The bottom control failed to start a stunt')
    assert.equal(roll.canopy, 0)
    assert.equal(await page.textContent('#hint'), '')
    await g.shot('stunt while steering')
  })
  await send('touchEnd')
  await cdp.detach()
}
