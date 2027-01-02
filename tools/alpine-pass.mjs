// npm run play -- --site 3 --script tools/alpine-pass.mjs --size desktop --detail low
// The boot-height and hillside comparisons use the same time, sun, camera
// positions and terrain-relative eye heights on all four detail settings.
import assert from 'node:assert/strict'

const views = [
  ['meadow', 310, -4620, .68, 1, -4, .32],
  ['trail', -228.7, -1528.33, 1.42, -2.65, -1.17, .32],
  ['gravel', -162.57, -2955.43, .45, -1.5, -.54, .03],
  ['climb', -38.88, -3606.77, 1.48, 4.5, -1, .34],
  ['jump', -297.4, -1953.6, 1.42, 2.65, -1.17, .32],
  ['valley', -225, -2300, 98, 115, -250, 90],
]

export default async function alpine(g) {
  await g.launchpad()
  const hide = await g.page.addStyleTag({ content: '#stage> :not(#view){display:none!important}' })
  const only = process.env.VIEWS?.split(',')
  for (const [label, x, z, up, dx, dz, high] of views) {
    if (only && !only.includes(label)) continue
    const [eye, look] = await g.page.evaluate(([x, z, up, dx, dz, high]) => [
      [x, fallLineTest.height(x, z) + up, z],
      [x + dx, fallLineTest.height(x + dx, z + dz) + high, z + dz],
    ], [x, z, up, dx, dz, high])
    const view = time => g.page.evaluate(([a, b, time]) => fallLineTest.view(a, b, 63, time), [eye, look, time])
    await view(5)
    const detail = await g.page.evaluate(() => fallLineTest.settle())
    assert.equal(detail.failures, 0)
    await view(5.1)
    await g.still(label)
    if (label === 'meadow') {
      await view(5.1 + 1 / 60)
      await g.still('meadow next')
      await view(5.7)
      await g.still('meadow gust')
    }
  }
  await hide.evaluate(style => style.remove())
}
