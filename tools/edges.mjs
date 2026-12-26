// Actual touch pointers and key events for a simultaneous grab and spin.
// npm run play -- --script tools/edges.mjs --size phone
import assert from 'node:assert/strict'

export default async function edges(g) {
  const page = g.page
  await g.start('Resort summit')
  await page.evaluate(() => {
    fallLineTest.board({ x: -3409, z: -742, yaw: 0.34, speed: 12 })
    fallLineTest.stick(-0.58, 0)
  })
  const frames = async (count, label) => {
    const s = await g.run(count / 60)
    assert.equal(s.phase, 'board', s.reason)
    if (label) {
      await page.evaluate(() => fallLineTest.step())
      await g.still(label)
    }
    return s.board
  }
  await frames(34, 'set the edge')
  await page.evaluate(() => fallLineTest.stick(0.61, 0))
  await frames(3, 'release')
  for (let i = 0; i < 5; i++) await frames(1, 'change ' + (i + 1))
  await frames(22, 'new edge')
  await page.evaluate(() => {
    fallLineTest.stick(0, 0)
    fallLineTest.load(true)
  })
  await frames(60)
  await page.evaluate(() => fallLineTest.load(false))
  assert.ok((await frames(10)).air > 0)
  let release
  if (g.touch) {
    const cdp = await page.context().newCDPSession(page)
    const centre = async (selector, id) => {
      const { x, y, width, height } = await page.locator(selector).boundingBox()
      return { id, x: x + width * 0.5, y: y + height * 0.5 }
    }
    const l = await centre('#stick', 1), r = await centre('#stunt', 2)
    const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    await send('touchStart', l, r)
    await send('touchMove', { ...l, x: l.x + 72 }, { ...r, x: r.x - 43 })
    release = async () => {
      await send('touchEnd')
      await cdp.detach()
    }
  } else {
    await g.hold('ShiftLeft', 'KeyD', 'ArrowLeft')
    release = () => g.release('ShiftLeft', 'KeyD', 'ArrowLeft')
  }
  const spin = await frames(26, 'right spin left grab')
  assert.equal(spin.grab, 'Melon')
  assert.ok(spin.spin > 0.65 && Math.abs(spin.flip) < 0.02)
  await release()
  await frames(20, 'let go')
  const s = await g.run(4, (s) => !s.board?.air)
  assert.equal(s.phase, 'board', s.reason)
  assert.equal(s.board.air, 0)
  await frames(3, 'absorb')
  if (!g.touch) await gamepad(g)
}

// Drive the actual gamepad polling loop with standard gamepad axes. Hold
// right on the left stick, left on the right stick, then release LB first.
async function gamepad(g) {
  const result = await g.page.evaluate(async () => {
    const t = fallLineTest
    t.gear('ski')
    t.board({ x: -3409, z: -742, yaw: 0.34, speed: 12 })
    t.stick(0, 0)
    t.load(true)
    t.advance(1)
    t.load(false)
    t.advance(10 / 60)
    const pad = { connected: true, axes: [1, 0, -1, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 4 })) }
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
    try {
      t.hold(false)
      const peak = await new Promise((resolve, reject) => {
        const deadline = performance.now() + 60000
        const tick = () => {
          const { board } = t.state()
          if (!board?.air || board.air >= 0.47) resolve(board)
          else if (performance.now() > deadline) reject(new Error('Gamepad jump stalled in the normal loop'))
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
      pad.buttons[4].pressed = false
      pad.axes[0] = 0
      await new Promise(requestAnimationFrame)
      pad.axes[2] = 0
      await new Promise(requestAnimationFrame)
      return peak
    } finally {
      t.hold(true)
      delete navigator.getGamepads
    }
  })
  assert.equal(result?.grab, 'Mute left')
  assert.ok(result.spin > 0.45 && Math.abs(result.flip) < 0.02)
  await g.shot('ski sticks')
  const s = await g.run(4, (s) => !s.board?.air)
  assert.equal(s.phase, 'board', s.reason)
  assert.equal(s.board.air, 0)
  await g.shot('ski landing')
}
