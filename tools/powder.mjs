// npm run play -- --script tools/powder.mjs --site 32 --size phone
import assert from 'node:assert/strict'

export default async function powder(g) {
  const { page } = g
  await g.launchpad()
  await page.evaluate(() => {
    const t = fallLineTest
    t.snow('powder')
    t.board({ x: -3196, z: -535, yaw: 0.45, speed: 16 })
  })
  const ride = async (frames, x, y, label) => {
    await page.evaluate(([x, y]) => fallLineTest.stick(x, y), [x, y])
    const s = await g.run(frames / 60)
    assert.equal(s.phase, 'board', s.reason)
    assert.ok(s.board.deep > 0.9 && !s.board.air && !s.board.rail)
    await g.shot(label)
  }
  await ride(76, 0, 0, 'straight')
  await ride(37, -0.92, 0, 'left carve')
  await ride(16, 0.94, 0, 'edge change')
  await ride(32, 0.94, 0, 'right carve')
  // Same frozen instant, independently hide the two effects.
  const show = (track, spray) => page.evaluate(([track, spray]) => {
    const layers = []
    for (const obj of fallLineTest.scene.children) {
      const attrs = obj.geometry?.attributes
      if (attrs?.mark && attrs.lie) {
        obj.material.visible = track
        layers.push('track')
      }
      if (obj.isPoints && attrs?.at && attrs.go) {
        obj.material.visible = spray
        layers.push('spray')
      }
    }
    return [...new Set(layers)].sort()
  }, [track, spray])
  assert.deepEqual(await show(true, false), ['spray', 'track'])
  await g.shot('groove only')
  await show(false, true)
  await g.shot('spray only')
  await show(true, true)
  await ride(20, 0, -1, 'braking')
}
