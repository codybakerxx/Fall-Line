// npm run play -- --site 54 --size phone --script tools/snow-controls.mjs
import assert from 'node:assert/strict'

export default async function snowControls(g) {
  const { page } = g
  const size = page.viewportSize()
  const frame = async label => {
    await page.evaluate(() => fallLineTest.step())
    await g.still(label)
  }
  const centre = async selector => {
    const box = await page.locator(selector).boundingBox()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, radius: .43 * box.width }
  }
  const tapTwice = async (x = size.width * .5, y = size.height * .58) => {
    await page.touchscreen.tap(x,y)
    await page.touchscreen.tap(x,y)
    return (await g.state()).board.autoCarve
  }
  await g.launchpad()
  await g.run(8, s => s.kmh > 38 && s.phase === 'board' && !s.board.air)
  await frame('rider')
  const original = await g.state()
  console.log('Start', original.site, original.kmh, original.phase, original.board?.gear)
  assert.equal(await tapTwice(size.width * .22, size.height * .36), false)
  assert.equal(await tapTwice(), true, 'double tap the rider')
  let s = await g.run(.35)
  assert.ok(s.board.autoCarve && Math.abs(s.board.edge) > .25, JSON.stringify(s.board))
  await frame('auto carve')
  const input = await page.context().newCDPSession(page)
  const finger = async (x,y) => {
    const stick = await centre('#stick')
    await input.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[
      { id:1, x:stick.x + stick.radius * x, y:stick.y - stick.radius * y },
    ] })
  }
  const lift = () => input.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] })
  await finger(-.95,0)
  s = await g.run(.27)
  assert.ok(s.board.autoCarve && s.board.edge < -.65)
  await lift()
  await finger(0,.8)
  await lift()
  assert.equal((await g.state()).board.autoCarve,false,'quick upward flick')
  await g.click('#menu')
  await g.still('pause')
  await g.click('#pauseGear')
  const changed = await g.state()
  assert.equal(changed.screen,'pause')
  assert.equal(changed.board.gear,'ski')
  assert.equal(changed.x,s.x)
  assert.equal(changed.z,s.z)
  await g.click('#pauseRuns')
  assert.equal(await page.locator('#snowRuns [data-run]').count(),5)
  await g.still('choose run')
  await g.click('#snowRuns [data-run="raven-glades"]')
  await page.waitForFunction(() => fallLineTest.state().screen === 'play')
  s = await g.run(10, s => s.kmh > 36 && s.phase === 'board' && !s.board.air)
  assert.equal(s.site,'Raven Glades')
  assert.equal(s.board.gear,'ski')
  await frame('ski')
  assert.equal(await tapTwice(),true,'double tap skier')
  await g.click('#jump')
  s = await g.run(.15)
  assert.ok(!s.board.autoCarve && s.board.air)
  await g.click('#menu')
  await g.click('#pauseGear')
  await g.click('#buttons button:has-text("Park lines")')
  await g.still('park lines')
  await g.click('#parkLines [data-line="pipe"]')
  await page.waitForFunction(() => fallLineTest.state().screen === 'play')
  s = await g.run(10, s => s.board.air > .12)
  assert.equal(s.board.gear,'board')
  assert.ok(s.board.air > .1)
  await finger(.29,-.95)
  s = await g.run(.55)
  await lift()
  await frame('straight backflip')
  assert.ok(Math.abs(s.board.flip) > 2 && Math.abs(s.board.spin) < .05 && Math.abs(s.board.cork) < .05, JSON.stringify(s.board))
  s = await g.run(3, s => !s.board.air)
  assert.equal(s.phase,'board',s.reason)
  assert.deepEqual(s.combo?.names,['Backflip'])
  console.log('Landed',s.combo)

  // Set up the switch landing from the park, 80 m into the pipe. Climb
  // short of the right lip, then hold the opposite edge across the floor.
  await page.evaluate(() => fallLineTest.board({ x:-3169, z:-1823, yaw:0, speed:11, switched:true }))
  await finger(1,0)
  await g.run(46/60)
  await lift()
  await finger(-1,0)
  s = await g.run(.5)
  console.log('Short climb',s.x,s.board)
  assert.ok(s.x > -3166 && s.board.switch && !s.board.air)
  await frame('short climb')
  s = await g.run(3 - 46/60 - .5)
  await lift()
  console.log('Return',s.x,s.board)
  assert.ok(s.phase === 'board' && s.board.switch && s.x < -3176)
  await frame('opposite wall')
  await input.detach()
}
