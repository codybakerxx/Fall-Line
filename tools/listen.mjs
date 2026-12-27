// npm run play -- --script tools/listen.mjs --site 19 --size phone
// Check the real listeners and decoders while advancing the normally frozen
// harness clock. Test the title, walk across Blue Fork, then visit the lodge
// and the railway, with no extra hooks in the public build.
import assert from 'node:assert/strict'

export default async function listen(g) {
  const { page } = g
  await g.click('#mute')
  await page.waitForFunction(() => fallLineTest.sound.ctx?.state === 'running')
  const sample = () => page.evaluate(async () => {
    const { sound } = fallLineTest
    fallLineTest.listen()
    await Promise.all([...sound.recordings.cache.values()].map(item => item.ready))
    fallLineTest.listen()
    const { voices } = sound.recordings
    return { playing: [...voices.keys()], ground: sound.material, audible: sound.on }
  })
  const title = await sample()
  console.log('  Title', title)
  for (const id of ['first-light', 'creek', 'fir', 'songbirds']) assert.ok(title.playing.includes(id), id)
  await g.launchpad()
  await g.hold('KeyW')
  const surfaces = []
  for (const seconds of [0.2, 6, 11.8]) {
    await g.run(seconds)
    const s = await sample()
    console.log('  Blue Fork', s)
    assert.ok(!s.playing.includes('first-light') && s.playing.includes('creek') && s.playing.includes('falls'))
    surfaces.push(s.ground)
    if (seconds === 6) await g.shot('ford')
  }
  await g.release('KeyW')
  assert.notEqual(surfaces[0], 'water')
  assert.equal(surfaces[1], 'water')
  assert.notEqual(surfaces[2], 'water')
  await g.shot('falls')

  const move = (x, y, z, yaw) => page.evaluate(point => {
    fallLineTest.move({ ...point, rig: point.yaw, speed: 0, walk: 0, pace: 0 })
    fallLineTest.draw()
  }, { x, y, z, yaw })
  await page.evaluate(() => fallLineTest.go(33))
  await move(-3210.5, 1019.336, -2264.8, Math.PI / 2)
  await g.run(0.4)
  await g.shot('lodge')
  const swing = async open => {
    await g.press('e')
    await g.run(0.8)
    const doors = await page.evaluate(() => fallLineTest.doors().filter(d => d.house === 87))
    assert.equal(doors.some(d => d.open > 0.9), open)
  }
  await swing(true)
  await move(-3208.5, 1019.336, -2264.8, -Math.PI / 2)
  await swing(false)
  const nearDoor = await sample()
  assert.ok(nearDoor.playing.includes('hearth') && nearDoor.ground === 'wood')
  const fire = () => page.evaluate(async () => {
    await new Promise(r => setTimeout(r, 650))
    return fallLineTest.sound.recordings.voices.get('hearth').gain.gain.value
  })
  const far = await fire()
  await move(-3200, 1019.336, -2264.8, 0)
  await sample()
  const close = await fire()
  console.log('  Fireplace volume', { far, close })
  assert.ok(close > far * 1.45)
  await g.shot('fireplace')
  await page.evaluate(() => fallLineTest.go(50))
  await move(65.36, 1612.61, 6815.564, -0.052)
  await page.evaluate(() => fallLineTest.train(10))
  const rail = await sample()
  console.log('  Train', rail)
  assert.ok(rail.playing.includes('wheels') && !rail.playing.includes('hearth'))
  const files = await page.evaluate(async () => {
    const { sound } = fallLineTest
    sound.recordings.load('lines')
    await Promise.all([...sound.recordings.cache.values()].map(item => item.ready))
    return [...sound.recordings.cache].filter(([, a]) => a.buffer?.duration > 0.1).map(([k]) => k)
  })
  for (const key of ['whistle', 'latch', 'door', 'lines']) assert.ok(files.includes(key), key)
  await g.click('#mute')
  assert.equal((await sample()).audible, false)
  assert.deepEqual((await sample()).playing, [])
}
