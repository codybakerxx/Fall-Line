// npm run play -- --script tools/hold-turn.mjs --site 31 --size phone
// Use separate, captured pointers for the two thumbs.
import assert from 'node:assert/strict'

export default async function holdTurn(g) {
  const { page } = g
  const degrees = angle => Math.round(angle * 180 / Math.PI)
  const cdp = await page.context().newCDPSession(page)
  const send = async (type, ...touchPoints) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    if (type === 'touchMove') await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
  }
  const centre = async (selector, id) => {
    const b = await page.locator(selector).boundingBox()
    return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  const ride = async (time, until) => {
    const s = await g.run(time, until)
    assert.equal(s.phase, 'board', s.reason)
    return s
  }
  await g.click('[data-lane="bigair"]')
  await g.launchpad()
  const { x, z } = await g.state()
  const stick = await centre('#stick', 1)
  const radius = (await page.locator('#stick').boundingBox()).width * 0.43
  const aim = angle => ({ ...stick, x: stick.x + radius * Math.sin(angle), y: stick.y - radius * Math.cos(angle) })
  const launch = async () => {
    await page.evaluate(({ x, z }) => {
      fallLineTest.board({ x, z, yaw: 0, speed: 5 })
      fallLineTest.stick(0, 1)
    }, { x, z })
    await ride(16, s => s.z < -1525)
    await send('touchStart', await centre('#jump', 2))
    await ride(3, s => s.z < -1556)
    await send('touchEnd')
    await ride(1, s => s.board.air > 0.12)
    await page.evaluate(() => fallLineTest.stick(0, 0))
    return ride(0.05)
  }
  // First measure the neutral line. Heading and spin never change the flight path.
  const start = await launch()
  const end = await ride(6, s => !s.board.air)
  const duration = end.clock - start.clock
  assert.ok(duration > 2 && !end.board.air)

  // Keep pushing through the last half-second. Reset before touching
  // down, since a deliberately over-rotated trick need not be landable.
  for (const angle of [25, 90, 0]) {
    await launch()
    await send('touchStart', stick)
    await send('touchMove', aim(angle * Math.PI / 180))
    const a = await ride(duration - 0.45)
    const b = await ride(0.2)
    const c = await ride(0.15)
    assert.ok(c.board.air > a.board.air)
    const pitch = b.board.flip - c.board.flip, spin = c.board.spin - b.board.spin
    console.log('  stick at', angle, 'degrees, 250 to 100 ms before landing', { pitch: degrees(pitch), spin: degrees(spin) })
    if (angle !== 90) assert.ok(pitch > 0.4 && a.board.flip - b.board.flip > 0.5, 'held flip stopped')
    if (angle !== 0) assert.ok(spin > 0.3 && b.board.spin - a.board.spin > 0.35, 'held spin stopped')
    if (angle === 25) await g.shot('still turning on descent')
    await send('touchEnd')
  }

  // On the same jump give the rider time to spot the landing.
  await launch()
  await send('touchStart', stick)
  await send('touchMove', aim(25 * Math.PI / 180))
  const cork = await ride(duration - 1)
  assert.ok(cork.board.flip < -2 * Math.PI && cork.board.spin > Math.PI)
  await g.shot('release the cork')
  await send('touchEnd')
  const level = await ride(0.9)
  assert.ok(level.board.air > 0)
  console.log('  released before landing', { pitch: degrees(level.board.flip), spin: degrees(level.board.spin) })
  assert.ok(Math.cos(level.board.flip) > 0.9 && Math.abs(Math.cos(level.board.spin)) > 0.9)
  const landing = await ride(1, s => !s.board.air)
  assert.equal(landing.board.air, 0)
  await g.shot('ride out')

  await g.pause()
  await page.getByText('Start at rails', { exact: true }).click()
  for (const [dx, dy, name] of [[1, 1, 'Nose slide'], [0, -1, 'Tail press']]) {
    const mount = await ride(16, s => s.board.rail)
    assert.ok(mount.board.rail)
    await page.evaluate(() => fallLineTest.step())
    const grind = await centre('#grind', 2)
    // On the rail, drag Grind down as far as Grab. Capture must keep
    // the tail press active while the steering thumb moves independently.
    const hand = dy < 0 ? await centre('#stunt', 2) : { ...grind, x: grind.x + dx * 32, y: grind.y - dy * 32 }
    await send('touchStart', stick, grind)
    await send('touchMove', stick, hand)
    const a = await ride(0.52)
    assert.equal(a.board.grind, name)
    // Hold the right thumb still and steer with the left on each feature.
    const direction = dy
    await send('touchMove', aim(direction * Math.PI / 2), hand)
    const b = await ride(0.5)
    assert.ok((b.yaw - a.yaw) * direction > 1.5 && b.board.press * dy > 0.8)
    await g.shot('pivot from ' + name)
    await send('touchMove', stick, hand)
    const c = await ride(0.38)
    const d = await ride(0.15)
    assert.ok((d.yaw - a.yaw) * direction > 1.5 && Math.abs(d.yaw - c.yaw) < 0.15)
    assert.ok(Math.abs(Math.sin(2 * d.yaw)) > 0.4, 'pivot snapped to a quarter turn')

    // Reverse with a quarter-circle between simulation ticks. Keep the
    // weight over the same foot even when the stick crosses the nose.
    for (let i = 0; i <= 4; i++) await send('touchMove', aim(-direction * i * Math.PI / 8), hand)
    const e = await ride(0.45)
    console.log('  pivot from', name, { held: degrees(d.yaw - a.yaw), sweep: degrees(e.yaw - d.yaw) })
    assert.equal(e.board.rail, mount.board.rail)
    assert.ok(e.board.press * dy > 0.8)
    assert.ok(Math.abs(e.yaw - d.yaw + direction * Math.PI / 2) < 0.15)
    await send('touchEnd')
    await ride(6, s => !s.board.rail)
  }
  await cdp.detach()
}
