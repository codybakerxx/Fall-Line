// npm run play -- --site 31 --script tools/spectators.mjs --size desktop
export default async g => {
  await g.launchpad()
  await g.page.evaluate(() => fallLineTest.step())
  await g.page.addStyleTag({ content: '#hud, .tools, #touch, #chart { visibility: hidden !important }' })
  const height = (x, z) => g.page.evaluate(([x, z]) => fallLineTest.height(x, z), [x, z])
  const x = -3165.4, z = -3037, y = await height(x, z)
  for (const [t, name] of [[1, 'crowd'], [1 + 1/60, 'next frame'], [1.57, 'applause']]) {
    await g.view([x+5, y+3.6, z+2.25], [x, y+1.5, z], 32, t)
    await g.still(name)
  }
  await g.view([-3147, await height(-3147, -3008)+10, -3008], [-3154, await height(-3154, -3073)+2, -3073], 39, 1.57)
  await g.still('approach')
}
