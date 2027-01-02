// npm run play -- --size phone --script tools/downhill.mjs
import assert from 'node:assert/strict'

export default async function downhill(g) {
  const { page } = g
  const render = async label => {
    await page.evaluate(() => fallLineTest.step())
    return g.still(label)
  }
  const read = () => page.evaluate(() => { fallLineTest.refreshHud(); return fallLineTest.state() })
  const cdp = await page.context().newCDPSession(page)
  async function touch(selector, id = 1) {
    const rect = await page.locator(selector).boundingBox()
    assert.ok(rect, 'not visible ' + selector)
    const event = (type, dx = 0, dy = 0) => cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: rect.x + rect.width * (.5 + dx), y: rect.y + rect.height * (.5 + dy), id }],
    })
    await event('touchStart')
    return {
      async drag(x,y) {
        await event('touchMove',x,y)
        // Chromium dispatches coalesced moves immediately before rendering.
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      },
      end: () => event('touchEnd'),
    }
  }
  await g.still('activities')
  await g.click('[data-activity=bike]')
  await g.still('trails')
  await g.click('[data-start="2"]')
  await g.launchpad()
  assert.equal((await read()).phase,'bike')
  await render('gate')
  const { width, height } = page.viewportSize()
  await page.touchscreen.tap(width/2,height*.575)
  await page.touchscreen.tap(width/2,height*.575)
  const auto = (await read()).bike.auto
  console.log('Double-tap',auto)
  if (!auto) await g.press('KeyZ')
  let s = await g.run(9, s => s.bike.air > .075 || s.phase !== 'bike')
  assert.ok(s.bike.air > 0, s.reason)
  const trick = await touch('#stunt')
  await trick.drag(0,-.7)
  await g.still('trick guide')
  await trick.end()
  s = await g.run(.32)
  console.log('Swipe',s.bike.trick, s.bike.trickPhase)
  assert.equal(s.bike.trick,'Superman')
  for(let i=0;i<3;i++) {
    if(i) await g.run(1/60)
    await render('extension '+i)
  }
  s = await g.run(4,s=> !s.bike.air || s.phase !== 'bike')
  console.log('Touchdown',s.bike.lastTrick,s.bike.landing,s.bike.score)
  assert.ok(s.bike.score>0)
  await render('landing')
  const brake = await touch('#grind')
  await brake.drag(0,.52)
  s = await g.run(.43)
  console.log('Wheelie',s.bike.wheelie)
  assert.ok(s.bike.wheelie>.5 && !s.bike.auto)
  await render('manual')
  await brake.drag(0,-.6)
  s = await g.run(.32)
  console.log('Stoppie',s.bike.stoppie)
  assert.ok(s.bike.stoppie>.5)
  await render('nose press')
  await brake.drag(0,0)
  s = await g.run(4,s=>s.kmh<2 || s.phase!=='bike')
  await brake.end()
  console.log('Stop',s.phase,s.kmh,s.reason)
  assert.equal((await read()).use,'Walk')
  await g.click('#ride')
  assert.equal((await read()).phase,'walk')
  await render('hike')
  await g.click('#ride')
  assert.equal((await read()).phase,'bike')
  const jump = await touch('#jump')
  s = await g.run(.6)
  assert.ok(s.bike.load>.4)
  await jump.end()
  await g.run(.12)
  assert.ok((await read()).bike.air>0)
  await g.run(2)
  await g.press('KeyR')
  await g.hold('KeyW')
  s = await g.run(15, s=>s.bike.air>.1 || s.phase!=='bike')
  await g.release('KeyW')
  await g.press('Shift+ArrowRight')
  s = await g.run(.25)
  console.log('Keyboard',s.bike.trick)
  assert.equal(s.bike.trick,'Tailwhip')
  await render('tailwhip')
  await g.run(3)
  await g.press('KeyC')
  await render('helmet')
  await g.press('KeyC')
  await g.press('KeyR')
  await g.hold('KeyD','KeyW')
  s = await g.run(8,s=>s.phase==='crashed')
  await g.release('KeyD','KeyW')
  console.log('Off line',s.phase,s.bike?.offTrail,s.reason)
  if (s.phase==='crashed') {
    await g.run(.48)
    await render('separation')
    s=await g.run(14,s=>s.body?.settled || s.screen==='result')
    console.log('Stopped',s.body,s.screen)
    await render('recovery')
    if(await page.isVisible('#stand')){
      await g.click('#stand')
      assert.equal((await read()).phase,'walk')
    }
  }
  assert.ok(auto, 'Double tap should start auto ride')
}
