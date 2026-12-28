// npm run play -- --script tools/sound-preview.mjs --site 0 --size phone
import assert from 'node:assert/strict'
import { channels } from '../src/mix.js'

export default async function previews(g) {
  const { page } = g
  // Tap the actual final output after the compressor. During pause the
  // preview is the only thing that should ever reach this meter.
  await page.evaluate(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (destination, ...args) {
      if (destination === this.context.destination) {
        const meter = this.context.createAnalyser()
        connect.call(this, meter)
        const samples = new Float32Array(meter.fftSize)
        window.peak = () => {
          meter.getFloatTimeDomainData(samples)
          return Math.max(...samples) - Math.min(...samples)
        }
        AudioNode.prototype.connect = connect
      }
      return connect.call(this, destination, ...args)
    }
  })
  const audible = () => page.waitForFunction(() => window.peak() > 0.0005, null, { timeout: 5000 })
  const silent = () => page.waitForFunction(() => !fallLineTest.sound.audition && window.peak() < 0.00001, null, { timeout: 4500 })
  const selected = () => page.evaluate(() => document.querySelector('.previewing input')?.dataset.levelKey)
  const tap = async (id, amount = .82) => {
    const slider = page.locator('#level-' + id)
    await slider.scrollIntoViewIfNeeded()
    const { width } = await slider.boundingBox()
    const position = { x: 10 + amount * (width - 20), y: 22 }
    if (g.touch) await slider.tap({ position })
    else await slider.click({ position })
  }

  await g.click('#settings')
  await g.click('#soundSettings')
  await page.evaluate(() => fallLineTest.listen())
  await tap('wind')
  await audible()
  assert.equal(await selected(), 'wind')
  await g.still('title preview')
  await g.click('#gameSettings')
  assert.equal(await selected(), undefined)
  await g.click('#back')
  await g.launchpad()
  await g.pause()
  await g.click('#buttons button:has-text("Settings")')
  await g.click('#soundSettings')
  const paused = await g.state()
  await silent()
  for (const [id] of channels) {
    // Start from silence for each measurement, including short impacts.
    await tap(id, .76)
    assert.equal(await selected(), id)
    await audible()
    if (id === 'doors') await g.still('paused preview')
    await page.locator('#level-' + id).press('Home')
    await silent()
    assert.equal(await selected(), undefined)
  }
  console.log('  All', channels.length, 'previews reached the speakers from pause')
  await tap('wind', .54)
  await tap('snow', .62)
  assert.equal(await selected(), 'snow')
  await page.locator('#level-snow').press('ArrowLeft')
  await audible()
  await g.click('#sound')
  await silent()
  await tap('wind')
  assert.equal(await selected(), undefined)
  await g.click('#sound')
  await page.locator('#mixVolume').press('ArrowLeft')
  await audible()
  await silent()
  await tap('wind', .5)
  await audible()
  await g.click('#back')
  await silent()
  const after = await g.state()
  assert.equal(after.screen, 'pause')
  assert.equal(after.clock, paused.clock)
  await g.click('#buttons .hot')
  assert.equal((await g.state()).screen, 'play')
}
