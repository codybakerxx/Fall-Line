// npm run play -- --site 0 --size landscape --detail low --script tools/storegg.mjs
import assert from 'node:assert/strict'
import sharp from 'sharp'

export default async function storegg(g) {
  const p = g.page
  await g.takeoff()
  // The normal held test mode fills all scenery in one frame. Use the
  // production update budget here, including when passing a tile boundary.
  const sample = async (name, nextScale = 1) => {
    const result = await p.evaluate(q => {
      const t = fallLineTest, canvas = document.getElementById('view')
      t.step(true)
      const w = canvas.width
      t.setQuality(q)
      return [w, canvas.width, canvas.clientWidth]
    }, nextScale)
    assert.equal(result[0], result[1], 'quality decision cleared a completed frame')
    await p.waitForFunction(() => fallLineTest.mapReady())
    await p.evaluate(() => fallLineTest.refreshHud())
    await g.still(name)
    const frame = await p.locator('#view').screenshot({ animations: 'disabled' })
    const { channels } = await sharp(frame).stats()
    assert.ok(channels[1].mean > 35, 'black frame at ' + name)
    console.log(name, result[0], Math.round(channels[1].mean))
    return result[0]
  }
  const advance = async seconds => assert.equal((await g.run(seconds)).phase, 'air')
  await advance(23)
  await sample('ridge')
  await advance(15)
  const width = await sample('valley')
  await advance(1 / 60)
  await sample('next', .92)
  await advance(1 / 60)
  assert.ok(await sample('reduced') < width)
  await advance(1 / 60)
  assert.equal(await sample('restored'), width)
  await advance(14)
  await sample('fjord')
}
