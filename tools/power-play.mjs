// npm run play -- --site 31 --size phone --script tools/power-play.mjs
import assert from 'node:assert/strict'

export default async function powerPlay(g) {
  const p = g.page
  const settings = async () => {
    await g.pause()
    await g.click('#buttons button:has-text("Settings")')
    await p.waitForSelector('#battery')
  }
  await g.launchpad()
  await g.run(1)
  await p.evaluate(() => fallLineTest.step())
  await settings()
  await g.click('#battery')
  assert.equal(await p.getAttribute('#battery', 'aria-checked'), 'true')
  assert.equal(await p.evaluate(() => localStorage.getItem('fall-line.battery')), '1')
  await g.still('picture settings')
  await g.click('#perf')
  await g.press('Escape')
  await g.press('Escape')
  assert.equal((await g.state()).screen, 'play')
  const before = await g.state()
  for (let i = 0; i < 6; i++) {
    await g.live(4)
    if ((await g.state()).clock - before.clock >= .2 && await p.evaluate(() => !!fallLineTest.metrics().frame)) break
  }
  const after = await g.state()
  assert.ok(after.clock > before.clock && Math.hypot(after.x - before.x, after.z - before.z) > 0)
  console.log('Live movement', after.clock - before.clock, await p.evaluate(() => fallLineTest.metrics()))
  await settings()
  await g.click('.timings summary')
  await p.evaluate(() => document.querySelector('.timings').scrollIntoView({ block: 'end' }))
  await g.still('timings')
  // An offline browser can refuse the clipboard. The complete text must
  // remain selectable, and clearing it must leave the active run alone.
  await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: null, configurable: true }))
  await g.click('#copyTimes')
  const report = await p.inputValue('.timings textarea')
  assert.match(report, /Terrain park.*Saver/i)
  assert.match(report, /Median.*P95.*P99/)
  await g.click('#resetTimes')
  assert.deepEqual(await p.evaluate(() => fallLineTest.metrics()), {})
  await p.evaluate(() => { delete navigator.clipboard })
  await g.click('#battery')
  assert.equal(await p.getAttribute('#battery', 'aria-checked'), 'false')
  await g.click('#perf')
  await g.press('Escape')
  await g.press('Escape')
  await g.run(.5)
  const samples = await p.evaluate(async () => {
    // Isolate composition. Animate the same frozen mountain under the HUD
    // and switch only the button material. These are browser frame times.
    const stage = document.querySelector('#stage')
    const canvas = document.querySelector('#stage canvas')
    const rects = () => [...document.querySelectorAll('.snowActions button')].map(b => {
      const r = b.getBoundingClientRect()
      return [r.x, r.y, r.width, r.height]
    })
    const original = canvas.style.transform
    const results = []
    try {
      for (const light of [false, true, true, false]) {
        stage.classList.toggle('testLightGlass', light)
        const times = []
        for (let i=0; i<50; i++) {
          canvas.style.transform = 'scale(1.06) translateX(' + 8 * Math.sin(i / 12) + 'px)'
          times.push(await new Promise(resolve => requestAnimationFrame(resolve)))
        }
        const ms = times.slice(6).map((t,i) => t - times[i+5]).sort((a,b) => a-b)
        results.push({ light, median: ms[21], slow: ms[41], boxes: rects() })
      }
    } finally {
      stage.classList.remove('testLightGlass')
      canvas.style.transform = original
    }
    return results
  })
  for (const s of samples) assert.deepEqual(s.boxes, samples[0].boxes)
  console.table(samples.map(({ light, median, slow }) => ({ light, median, slow })))
}
