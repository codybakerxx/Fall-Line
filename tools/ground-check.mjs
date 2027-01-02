// npm run play -- --site 3 --size landscape --script tools/ground-check.mjs
import assert from 'node:assert/strict'

export default async function ground(g) {
  await g.launchpad()
  const { page } = g
  await page.setViewportSize({ width: 390, height: 658 })
  await page.evaluate(() => {
    const x = 310,
      z = -4620
    fallLineTest.approach({ x, z, y: fallLineTest.height(x, z) + 4.2, yaw: 0, speed: 8, vy: -45 })
  })
  const down = await g.run(24, s => s.body?.settled)
  await page.evaluate(() => fallLineTest.step(true))
  await g.still('recover without pause')
  assert.equal(down.screen, 'play')
  assert.ok(down.body?.settled)
  const rect = id => page.locator(id).boundingBox()
  const reset = await rect('#restart'),
    pause = await rect('#menu')
  assert.ok(await rect('#stand'))
  assert.ok(await rect('#results'))
  const gap = pause.x - reset.x - reset.width
  assert.ok(gap > 0 && gap < 18 && Math.abs(pause.y - reset.y) < 1)
  await g.click('#stand')
  assert.equal((await g.run(0.25)).phase, 'walk')
  assert.equal(await rect('#stand'), null)

  await page.setViewportSize({ width: 896, height: 500 })
  const place = ({ x, y, z, yaw }) => page.evaluate(p => fallLineTest.move(p), { x, y, z, yaw, rig: yaw, speed: 0 })
  const yaw = 1.0932266 - Math.PI,
    x = -355.32,
    z = -1752.58
  const y = await page.evaluate(([x, z]) => fallLineTest.trail(x, z), [x, z])
  await place({ x, y: y + 0.96, z, yaw })
  const lip = await g.run(0.3)
  assert.ok(Math.abs(lip.y - 0.96 - y) < 0.04)
  await g.shot('jump lip')
  const H = await page.evaluate(() => fallLineTest.homes().find(h => h.name === 'Utsikten' && h.theme === 'plants'))
  const c = Math.cos(H.yaw),
    s = Math.sin(H.yaw)
  const at = (u, h, v) => [H.x + u * c + v * s, H.top + h, H.z - u * s + v * c]
  await place({ x: H.x, z: H.z, y: H.top + 0.96, yaw: 1.4 })
  const living = await g.run(0.25)
  await g.shot('living room')
  assert.equal(living.house, H.i)
  const hide = await page.addStyleTag({ content: '#stage> :not(#view){display:none!important}' })
  await g.view(at(0.68, 1.45, -1.16), at(H.A, 1.32, -0.86), 48)
  await g.still('sill')
  await hide.evaluate(h => h.remove())

  // Same charged sprint against the same barn from two different run-ups.
  // Clear the eave in the first case. Hit it and land outside in the second.
  for (const [x, z, clears] of [
    [640.486893, -1242.830285, true],
    [639.64, -1244.07, false],
  ]) {
    await page.evaluate(([x, z]) => fallLineTest.go({ name: 'Barn', x, z, yaw: -0.59920367, foot: true }), [x, z])
    await g.hold('ShiftLeft', 'KeyW', 'Space')
    const sprint = await g.run(1.2)
    assert.ok(sprint.kmh > 26)
    await g.release('Space')
    const first = await g.run(clears ? 0.65 : 0.45)
    const label = clears ? 'touchdown' : 'blocked'
    await g.shot(label)
    const next = await g.run(1 / 60)
    await page.evaluate(() => fallLineTest.step(true))
    await g.still(label + ' next')
    assert.ok(Math.hypot(next.x - first.x, next.z - first.z, next.y - first.y) < 0.19)
    const landed = await g.run((clears ? 0.55 : 0.95) - 1 / 60)
    await g.release('ShiftLeft', 'KeyW')
    await g.shot(clears ? 'roof' : 'eave')
    assert.equal(landed.phase, 'walk')
    if (clears) assert.ok(landed.y > 1467.6 && landed.y < 1468)
    else assert.ok(landed.z > -1252 && landed.y < 1464)
  }
  // At 120 m/s a whole metre passes between physics updates. The middle
  // approach clears the spire with the torso but cuts it with the left arm.
  const church = await page.evaluate(() => fallLineTest.height(-150, -4655))
  for (const [side, label] of [[1.5, 'clear'], [0.5, 'wing'], [0, 'direct']]) {
    await page.evaluate(() => fallLineTest.go(3))
    await page.evaluate(s => fallLineTest.approach(s), {
      x: -150 + 9.4 * Math.sin(0.3) + side, y: church + 23.86,
      z: -4655 + 9.4 * Math.cos(0.3) + 10, yaw: 0, speed: 120,
    })
    await g.run(1 / 30)
    await g.shot('spire ' + label)
    const stop = await g.run(0.18, s => s.phase === 'crashed')
    assert.equal(stop.phase, side > 1 ? 'air' : 'crashed')
    await g.shot('spire ' + label + ' after')
  }
}
